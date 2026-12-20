"""
BeeYield PRD-10 (BV-GEO-v4.0) Pillar A — Clipped Farm-Polygon Satellite Grid Engine
& Multi-Source Sentinel-2 L2A Discovery (CDSE + Credential-Free Element84 STAC).

Provides:
  1. Pure metric-spaced clipped polygon grid engine (`build_clipped_polygon_grid`)
     with true `cos(lat)` longitude scaling, ray-casting point-in-polygon,
     Sutherland-Hodgman cell clipping + strict interior verification, and
     deterministic SHA-256 `polygon_hash`.
  2. Peer-reviewed spectral indices (`compute_spectral_indices`: NDVI, EVI/EVI2,
     NDMI, NDWI, YBI) and agronomic evaluators (`evaluate_drought_stress`,
     `evaluate_bloom_delta`).
  3. Multi-source Sentinel-2 L2A scene discovery:
     - Primary: Copernicus CDSE Statistical API when `CDSE_CLIENT_ID` &
       `CDSE_CLIENT_SECRET` are configured.
     - Automatic credential-free fallback: Element84 Earth Search STAC API
       (`https://earth-search.aws.element84.com/v1/search`, collection
       `sentinel-2-l2a`) over the trailing 45 days.
     - Cloud-occlusion (>30%) & Sentinel-1 SAR continuity detection with
       automatic selection of the most recent cloud-free composite (<=30%).
     - STRICT ZERO FABRICATED DATA: never fabricates NDVI/EVI/NDMI/NDWI/YBI
       pixel values when CDSE band stats are absent, cloud-occluded, or offline.
  4. FastAPI route registration (`register_satellite_polygon_routes`) exposing
     `POST /api/v1/satellite/polygon-grid` with 5-day TTL in-memory cache
     (`_POLYGON_GRID_CACHE`) and optional Supabase `satellite_grid_cache`
     persistence when `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` are set.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import hashlib
import json
import logging
import math
import os
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple
import urllib.parse
import urllib.request
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

try:
    from api._action_playbook import build_polygon_grid_playbook
    from api._satellite_hourly import _ORIG_VERIFY_BEARER_USER, _verify_bearer_user
    from api._security_guards import require_beeyield_user, strict_cors_headers
except ImportError:  # pragma: no cover - local script import fallback
    from _action_playbook import build_polygon_grid_playbook  # type: ignore
    from _satellite_hourly import _ORIG_VERIFY_BEARER_USER, _verify_bearer_user  # type: ignore
    from _security_guards import require_beeyield_user, strict_cors_headers  # type: ignore

logger = logging.getLogger(__name__)

# Constants
METERS_PER_DEG_LAT = 111_320.0
CLOUD_OCCLUSION_THRESHOLD_PCT = 30.0
DEFAULT_CELL_SIZE_M = 100.0
DEFAULT_MAX_CELLS = 64
DEFAULT_LOOKBACK_DAYS = 45
POLYGON_GRID_CACHE_TTL_S = 5 * 24 * 3600  # 5 days (Sentinel-2 revisit cycle)

CDSE_TOKEN_URL = (
    "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
)
CDSE_STATISTICS_URL = "https://sh.dataspace.copernicus.eu/api/v1/statistics"
ELEMENT84_STAC_SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
SENTINEL2_COLLECTION = "sentinel-2-l2a"

# Module-level caches
_POLYGON_GRID_CACHE: Dict[str, Dict[str, Any]] = {}
_CDSE_TOKEN_CACHE: Dict[str, Any] = {"token": None, "expires_at": 0.0}

# Evalscript for CDSE Sentinel-2 L2A cloud-masked spectral indices
_CDSE_POLYGON_EVALSCRIPT = """
//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B02", "B03", "B04", "B08", "B11", "SCL", "dataMask"] }],
    output: [
      { id: "indices", bands: 5, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(s) {
  const isCloud = (s.SCL === 3 || s.SCL === 8 || s.SCL === 9 || s.SCL === 10 || s.SCL === 11);
  const valid = s.dataMask === 1 && !isCloud ? 1 : 0;
  const ndvi = (s.B08 - s.B04) / (s.B08 + s.B04 + 1e-6);
  const evi = 2.5 * (s.B08 - s.B04) / (s.B08 + 6.0 * s.B04 - 7.5 * s.B02 + 1.0 + 1e-6);
  const ndmi = (s.B08 - s.B11) / (s.B08 + s.B11 + 1e-6);
  const ndwi = (s.B03 - s.B08) / (s.B03 + s.B08 + 1e-6);
  const ybi = (s.B03 + s.B04 - 2.0 * s.B02) / (s.B03 + s.B04 + s.B02 + 1e-6);
  return { indices: [ndvi, evi, ndmi, ndwi, ybi], dataMask: [valid] };
}
"""


# =============================================================================
# 1. Geometry, Normalization, Ray-Casting & Clipped Polygon Grid Engine
# =============================================================================

def _is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def normalize_polygon_coords(polygon_coords: Any) -> List[Tuple[float, float]]:
    """
    Normalize a farm polygon into an open list of `(lat, lon)` WGS84 tuples.

    Supports:
      - `[[lat, lng], ...]` list/tuple of coordinate pairs
      - `[{"lat": ..., "lng": ...}, ...]` or `[{"latitude": ..., "longitude": ...}, ...]`
      - GeoJSON `Polygon`, `MultiPolygon` (first exterior ring), `Feature`,
        or `FeatureCollection` (first polygon feature) where GeoJSON coordinates
        are `[lng, lat]` per RFC 7946
      - Raw GeoJSON ring nest `[[[lng, lat], ...]]`
    """
    raw_pairs: List[Tuple[float, float]] = []

    if isinstance(polygon_coords, dict):
        gtype = str(polygon_coords.get("type") or "")
        if gtype == "FeatureCollection":
            features = polygon_coords.get("features") or []
            geom = None
            for feat in features:
                if isinstance(feat, dict) and isinstance(feat.get("geometry"), dict):
                    fgtype = feat["geometry"].get("type")
                    if fgtype in ("Polygon", "MultiPolygon"):
                        geom = feat["geometry"]
                        break
            if geom is None:
                raise ValueError("GeoJSON FeatureCollection must contain a Polygon or MultiPolygon feature")
            return normalize_polygon_coords(geom)
        if gtype == "Feature":
            geom = polygon_coords.get("geometry")
            if not isinstance(geom, dict):
                raise ValueError("GeoJSON Feature is missing a valid geometry object")
            return normalize_polygon_coords(geom)
        if gtype == "Polygon":
            coords = polygon_coords.get("coordinates")
            if not isinstance(coords, list) or not coords or not isinstance(coords[0], list):
                raise ValueError("GeoJSON Polygon must have non-empty exterior ring coordinates")
            for pt in coords[0]:
                if not isinstance(pt, (list, tuple)) or len(pt) < 2:
                    raise ValueError("Invalid GeoJSON Polygon vertex")
                lon, lat = pt[0], pt[1]
                if not (_is_finite_number(lat) and _is_finite_number(lon)):
                    raise ValueError("Non-finite coordinate in GeoJSON Polygon")
                raw_pairs.append((float(lat), float(lon)))
        elif gtype == "MultiPolygon":
            coords = polygon_coords.get("coordinates")
            if (
                not isinstance(coords, list)
                or not coords
                or not isinstance(coords[0], list)
                or not coords[0]
                or not isinstance(coords[0][0], list)
            ):
                raise ValueError("GeoJSON MultiPolygon must have non-empty coordinates")
            for pt in coords[0][0]:
                if not isinstance(pt, (list, tuple)) or len(pt) < 2:
                    raise ValueError("Invalid GeoJSON MultiPolygon vertex")
                lon, lat = pt[0], pt[1]
                if not (_is_finite_number(lat) and _is_finite_number(lon)):
                    raise ValueError("Non-finite coordinate in GeoJSON MultiPolygon")
                raw_pairs.append((float(lat), float(lon)))
        else:
            raise ValueError(f"Unsupported GeoJSON geometry type: {gtype or 'unknown'}")
    elif isinstance(polygon_coords, (list, tuple)) and len(polygon_coords) > 0:
        first = polygon_coords[0]
        # Handle raw GeoJSON ring nest [[[lng, lat], ...]]
        if (
            isinstance(first, (list, tuple))
            and len(first) > 0
            and isinstance(first[0], (list, tuple))
        ):
            for pt in first:
                if not isinstance(pt, (list, tuple)) or len(pt) < 2:
                    raise ValueError("Invalid nested GeoJSON coordinate vertex")
                lon, lat = pt[0], pt[1]
                if not (_is_finite_number(lat) and _is_finite_number(lon)):
                    raise ValueError("Non-finite coordinate in polygon")
                raw_pairs.append((float(lat), float(lon)))
        else:
            for pt in polygon_coords:
                if isinstance(pt, dict):
                    lat = pt.get("lat") if pt.get("lat") is not None else pt.get("latitude")
                    lon = pt.get("lng") if pt.get("lng") is not None else pt.get("longitude")
                    if lon is None:
                        lon = pt.get("lon")
                elif isinstance(pt, (list, tuple)) and len(pt) >= 2:
                    lat, lon = pt[0], pt[1]
                else:
                    raise ValueError("Each polygon coordinate must be [lat, lng] or {lat, lng}")
                if not (_is_finite_number(lat) and _is_finite_number(lon)):
                    raise ValueError("Polygon coordinates must be finite numbers")
                raw_pairs.append((float(lat), float(lon)))
    else:
        raise ValueError("Polygon must be a non-empty list of [lat, lng] pairs or a GeoJSON object")

    # Validate WGS84 ranges and strip consecutive duplicates
    cleaned: List[Tuple[float, float]] = []
    for lat, lon in raw_pairs:
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            raise ValueError(f"Coordinate out of WGS84 bounds: ({lat}, {lon})")
        if not cleaned or (abs(lat - cleaned[-1][0]) > 1e-11 or abs(lon - cleaned[-1][1]) > 1e-11):
            cleaned.append((lat, lon))

    # Remove duplicate closing vertex to maintain canonical open ring
    if (
        len(cleaned) >= 2
        and abs(cleaned[0][0] - cleaned[-1][0]) <= 1e-11
        and abs(cleaned[0][1] - cleaned[-1][1]) <= 1e-11
    ):
        cleaned.pop()

    if len(cleaned) < 3:
        raise ValueError("Polygon must contain at least 3 distinct vertices")

    if polygon_area_m2(cleaned) <= 1.0:
        raise ValueError("Polygon area is degenerate (must exceed 1 m^2)")

    return cleaned


def compute_polygon_hash(polygon_coords: Any, precision: int = 6) -> str:
    """
    Compute a deterministic SHA-256 hash of normalized rounded polygon coordinates
    for 5-day cache keying.

    Identical polygons expressed as `[lat, lng]` lists or GeoJSON Polygons,
    open or closed rings, produce the exact same SHA-256 hex digest.
    """
    ring = normalize_polygon_coords(polygon_coords)
    rounded: List[List[float]] = [
        [round(lat, precision), round(lon, precision)] for lat, lon in ring
    ]
    # Remove any consecutive duplicates introduced by rounding
    deduped: List[List[float]] = []
    for pt in rounded:
        if not deduped or pt != deduped[-1]:
            deduped.append(pt)
    if len(deduped) >= 2 and deduped[0] == deduped[-1]:
        deduped.pop()
    canonical = json.dumps(deduped, separators=(",", ":"), sort_keys=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def polygon_area_m2(ring: Sequence[Tuple[float, float]]) -> float:
    """Compute polygon area in square meters using local metric cos(lat) projection."""
    n = len(ring)
    if n < 3:
        return 0.0
    mean_lat = sum(p[0] for p in ring) / n
    mean_lon = sum(p[1] for p in ring) / n
    cos_lat = max(1e-6, math.cos(math.radians(mean_lat)))
    m_per_lon = METERS_PER_DEG_LAT * cos_lat

    area2 = 0.0
    for i in range(n):
        lat1, lon1 = ring[i]
        lat2, lon2 = ring[(i + 1) % n]
        x1 = (lon1 - mean_lon) * m_per_lon
        y1 = (lat1 - mean_lat) * METERS_PER_DEG_LAT
        x2 = (lon2 - mean_lon) * m_per_lon
        y2 = (lat2 - mean_lat) * METERS_PER_DEG_LAT
        area2 += x1 * y2 - x2 * y1
    return abs(area2) * 0.5


def _polygon_centroid(ring: Sequence[Tuple[float, float]]) -> Tuple[float, float]:
    """Compute geometric centroid of a simple polygon ring `(lat, lon)`."""
    n = len(ring)
    if n == 0:
        return (0.0, 0.0)
    if n < 3:
        return (sum(p[0] for p in ring) / n, sum(p[1] for p in ring) / n)

    area2 = 0.0
    cx = 0.0
    cy = 0.0
    for i in range(n):
        y1, x1 = ring[i]
        y2, x2 = ring[(i + 1) % n]
        cross = x1 * y2 - x2 * y1
        area2 += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross

    if abs(area2) < 1e-18:
        return (sum(p[0] for p in ring) / n, sum(p[1] for p in ring) / n)
    return (cy / (3.0 * area2), cx / (3.0 * area2))


def _point_to_segment_dist(
    py: float, px: float, y1: float, x1: float, y2: float, x2: float
) -> float:
    dx = x2 - x1
    dy = y2 - y1
    len_sq = dx * dx + dy * dy
    if len_sq <= 1e-24:
        return math.hypot(px - x1, py - y1)
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / len_sq))
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def point_in_polygon(
    lat: float,
    lon: float,
    polygon_ring: Sequence[Tuple[float, float]],
    *,
    include_boundary: bool = False,
    boundary_eps: float = 1e-10,
) -> bool:
    """
    Ray-casting point-in-polygon test on an open `(lat, lon)` ring.

    When `include_boundary=False` (default), points lying on polygon edges or
    vertices strictly return `False`.
    """
    n = len(polygon_ring)
    if n < 3:
        return False

    # Explicit boundary check to eliminate floating-point edge ambiguity
    for i in range(n):
        lat1, lon1 = polygon_ring[i]
        lat2, lon2 = polygon_ring[(i + 1) % n]
        if _point_to_segment_dist(lat, lon, lat1, lon1, lat2, lon2) <= boundary_eps:
            return include_boundary

    inside = False
    j = n - 1
    for i in range(n):
        lat_i, lon_i = polygon_ring[i]
        lat_j, lon_j = polygon_ring[j]
        if (lat_i > lat) != (lat_j > lat):
            intersect_lon = lon_i + (lat - lat_i) * (lon_j - lon_i) / (lat_j - lat_i)
            if lon < intersect_lon:
                inside = not inside
        j = i
    return inside


def _segments_intersect(
    a1: Tuple[float, float],
    a2: Tuple[float, float],
    b1: Tuple[float, float],
    b2: Tuple[float, float],
    eps: float = 1e-12,
) -> bool:
    """Return True if closed segments a1-a2 and b1-b2 intersect."""
    def _orient(p: Tuple[float, float], q: Tuple[float, float], r: Tuple[float, float]) -> float:
        return (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1])

    def _on_seg(p: Tuple[float, float], q: Tuple[float, float], r: Tuple[float, float]) -> bool:
        return (
            min(p[0], r[0]) - eps <= q[0] <= max(p[0], r[0]) + eps
            and min(p[1], r[1]) - eps <= q[1] <= max(p[1], r[1]) + eps
        )

    o1 = _orient(a1, a2, b1)
    o2 = _orient(a1, a2, b2)
    o3 = _orient(b1, b2, a1)
    o4 = _orient(b1, b2, a2)

    if ((o1 > eps and o2 < -eps) or (o1 < -eps and o2 > eps)) and (
        (o3 > eps and o4 < -eps) or (o3 < -eps and o4 > eps)
    ):
        return True
    if abs(o1) <= eps and _on_seg(a1, b1, a2):
        return True
    if abs(o2) <= eps and _on_seg(a1, b2, a2):
        return True
    if abs(o3) <= eps and _on_seg(b1, a1, b2):
        return True
    if abs(o4) <= eps and _on_seg(b1, a2, b2):
        return True
    return False


def _clip_polygon_to_bbox(
    ring: Sequence[Tuple[float, float]],
    min_lat: float,
    max_lat: float,
    min_lon: float,
    max_lon: float,
) -> List[Tuple[float, float]]:
    """
    Sutherland-Hodgman clip of an arbitrary `(lat, lon)` polygon against
    an axis-aligned convex bounding rectangle.
    """
    def _clip_edge(
        pts: List[Tuple[float, float]],
        inside_fn: Any,
        intersect_fn: Any,
    ) -> List[Tuple[float, float]]:
        if not pts:
            return []
        output: List[Tuple[float, float]] = []
        prev = pts[-1]
        prev_in = inside_fn(prev)
        for curr in pts:
            curr_in = inside_fn(curr)
            if curr_in:
                if not prev_in:
                    output.append(intersect_fn(prev, curr))
                output.append(curr)
            elif prev_in:
                output.append(intersect_fn(prev, curr))
            prev = curr
            prev_in = curr_in
        return output

    def _lerp_lon(p1: Tuple[float, float], p2: Tuple[float, float], target_lon: float) -> Tuple[float, float]:
        dlon = p2[1] - p1[1]
        t = 0.0 if abs(dlon) < 1e-18 else (target_lon - p1[1]) / dlon
        return (p1[0] + t * (p2[0] - p1[0]), target_lon)

    def _lerp_lat(p1: Tuple[float, float], p2: Tuple[float, float], target_lat: float) -> Tuple[float, float]:
        dlat = p2[0] - p1[0]
        t = 0.0 if abs(dlat) < 1e-18 else (target_lat - p1[0]) / dlat
        return (target_lat, p1[1] + t * (p2[1] - p1[1]))

    poly = list(ring)
    poly = _clip_edge(poly, lambda p: p[1] >= min_lon, lambda a, b: _lerp_lon(a, b, min_lon))
    poly = _clip_edge(poly, lambda p: p[1] <= max_lon, lambda a, b: _lerp_lon(a, b, max_lon))
    poly = _clip_edge(poly, lambda p: p[0] >= min_lat, lambda a, b: _lerp_lat(a, b, min_lat))
    poly = _clip_edge(poly, lambda p: p[0] <= max_lat, lambda a, b: _lerp_lat(a, b, max_lat))

    cleaned: List[Tuple[float, float]] = []
    for pt in poly:
        if not cleaned or (abs(pt[0] - cleaned[-1][0]) > 1e-11 or abs(pt[1] - cleaned[-1][1]) > 1e-11):
            cleaned.append(pt)
    if (
        len(cleaned) >= 2
        and abs(cleaned[0][0] - cleaned[-1][0]) <= 1e-11
        and abs(cleaned[0][1] - cleaned[-1][1]) <= 1e-11
    ):
        cleaned.pop()
    return cleaned


def _ring_strictly_inside_polygon(
    candidate: Sequence[Tuple[float, float]],
    farm_ring: Sequence[Tuple[float, float]],
) -> bool:
    """Verify every vertex, edge midpoint, and edge of `candidate` lies strictly inside `farm_ring`."""
    n = len(candidate)
    if n < 3:
        return False
    m = len(farm_ring)
    for i in range(n):
        v1 = candidate[i]
        v2 = candidate[(i + 1) % n]
        if not point_in_polygon(v1[0], v1[1], farm_ring, include_boundary=False):
            return False
        mid_lat = 0.5 * (v1[0] + v2[0])
        mid_lon = 0.5 * (v1[1] + v2[1])
        if not point_in_polygon(mid_lat, mid_lon, farm_ring, include_boundary=False):
            return False
        for j in range(m):
            f1 = farm_ring[j]
            f2 = farm_ring[(j + 1) % m]
            if _segments_intersect(v1, v2, f1, f2):
                return False
    return True


def _build_strict_interior_cell(
    center_lat: float,
    center_lon: float,
    half_dlat: float,
    half_dlon: float,
    farm_ring: Sequence[Tuple[float, float]],
) -> Optional[Tuple[List[Tuple[float, float]], Tuple[float, float], bool]]:
    """
    Build a cell polygon around `(center_lat, center_lon)` guaranteed to lie
    strictly inside `farm_ring`.

    Returns `(open_ring_lat_lng, effective_center, was_clipped)` or `None`.
    """
    rect = [
        (center_lat - half_dlat, center_lon - half_dlon),
        (center_lat - half_dlat, center_lon + half_dlon),
        (center_lat + half_dlat, center_lon + half_dlon),
        (center_lat + half_dlat, center_lon - half_dlon),
    ]
    if _ring_strictly_inside_polygon(rect, farm_ring):
        return rect, (center_lat, center_lon), False

    # Clip farm polygon against convex cell rectangle
    clipped = _clip_polygon_to_bbox(
        farm_ring,
        center_lat - half_dlat,
        center_lat + half_dlat,
        center_lon - half_dlon,
        center_lon + half_dlon,
    )
    if len(clipped) >= 3 and polygon_area_m2(clipped) > 1.0:
        c_lat, c_lon = _polygon_centroid(clipped)
        anchor = (
            (c_lat, c_lon)
            if point_in_polygon(c_lat, c_lon, farm_ring, include_boundary=False)
            else (center_lat, center_lon)
        )
        # Pull boundary vertices inward by 0.1% toward interior anchor for strict containment
        for inset in (0.001, 0.005, 0.02):
            inset_ring = [
                (
                    v_lat + inset * (anchor[0] - v_lat),
                    v_lon + inset * (anchor[1] - v_lon),
                )
                for v_lat, v_lon in clipped
            ]
            if _ring_strictly_inside_polygon(inset_ring, farm_ring) and polygon_area_m2(inset_ring) > 0.5:
                return inset_ring, anchor, True

    # Fallback for deeply concave notches: binary-search maximum inscribed rectangle
    lo, hi = 0.0, 1.0
    best_rect: Optional[List[Tuple[float, float]]] = None
    for _ in range(14):
        mid = 0.5 * (lo + hi)
        cand = [
            (center_lat - half_dlat * mid, center_lon - half_dlon * mid),
            (center_lat - half_dlat * mid, center_lon + half_dlon * mid),
            (center_lat + half_dlat * mid, center_lon + half_dlon * mid),
            (center_lat + half_dlat * mid, center_lon - half_dlon * mid),
        ]
        if _ring_strictly_inside_polygon(cand, farm_ring):
            best_rect = cand
            lo = mid
        else:
            hi = mid
    if best_rect is not None and polygon_area_m2(best_rect) > 0.5:
        return best_rect, (center_lat, center_lon), True
    return None


def _open_ring_to_geojson_polygon(ring: Sequence[Tuple[float, float]]) -> Dict[str, Any]:
    """Convert open `(lat, lon)` ring into RFC 7946 closed GeoJSON Polygon (`[lon, lat]`)."""
    coords = [[round(lon, 7), round(lat, 7)] for lat, lon in ring]
    if coords and coords[0] != coords[-1]:
        coords.append(list(coords[0]))
    return {"type": "Polygon", "coordinates": [coords]}


def _find_interior_point(ring: Sequence[Tuple[float, float]]) -> Tuple[float, float]:
    """Find a guaranteed strictly-interior `(lat, lon)` point for any simple polygon."""
    c_lat, c_lon = _polygon_centroid(ring)
    if point_in_polygon(c_lat, c_lon, ring, include_boundary=False):
        return (c_lat, c_lon)

    lats = [p[0] for p in ring]
    lons = [p[1] for p in ring]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)

    for grid_n in (9, 21, 41):
        for r in range(1, grid_n):
            lat = min_lat + (max_lat - min_lat) * (r / grid_n)
            for c in range(1, grid_n):
                lon = min_lon + (max_lon - min_lon) * (c / grid_n)
                if point_in_polygon(lat, lon, ring, include_boundary=False):
                    return (lat, lon)
    return (c_lat, c_lon)


def build_clipped_polygon_grid(
    polygon_coords: Any,
    cell_size_m: float = DEFAULT_CELL_SIZE_M,
    max_cells: int = DEFAULT_MAX_CELLS,
) -> Dict[str, Any]:
    """
    Build a metric `cos(lat)` spaced grid strictly clipped inside the user's farm polygon.

    Every emitted cell center AND every GeoJSON Polygon cell vertex/edge is verified
    via ray-casting to lie strictly inside the farm polygon. If the requested
    `cell_size_m` would generate more than `max_cells`, spacing is scaled uniformly
    so the entire farm polygon remains evenly sampled within `max_cells`.
    """
    if not _is_finite_number(cell_size_m) or cell_size_m <= 0:
        raise ValueError("cell_size_m must be a positive finite number")
    if not isinstance(max_cells, int) or max_cells < 1:
        raise ValueError("max_cells must be an integer >= 1")

    ring = normalize_polygon_coords(polygon_coords)
    poly_hash = compute_polygon_hash(ring)
    area_m2 = polygon_area_m2(ring)

    lats = [p[0] for p in ring]
    lons = [p[1] for p in ring]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)
    mean_lat = 0.5 * (min_lat + max_lat)
    cos_lat = max(1e-6, math.cos(math.radians(mean_lat)))
    meters_per_deg_lon = METERS_PER_DEG_LAT * cos_lat

    requested_cell_m = float(cell_size_m)
    effective_cell_m = requested_cell_m
    if area_m2 / (effective_cell_m * effective_cell_m) > max_cells:
        effective_cell_m = max(requested_cell_m, math.sqrt(area_m2 / float(max_cells)) * 1.02)

    def _sample_centers(step_m: float) -> Tuple[float, float, List[Tuple[int, int, float, float]]]:
        dlat = step_m / METERS_PER_DEG_LAT
        dlon = step_m / meters_per_deg_lon
        lat_span = max_lat - min_lat
        lon_span = max_lon - min_lon

        if lat_span <= dlat:
            lat_vals = [0.5 * (min_lat + max_lat)]
        else:
            n_rows = max(1, int(math.ceil(lat_span / dlat)))
            start_lat = min_lat + 0.5 * (lat_span - (n_rows - 1) * dlat)
            lat_vals = [start_lat + r * dlat for r in range(n_rows)]

        if lon_span <= dlon:
            lon_vals = [0.5 * (min_lon + max_lon)]
        else:
            n_cols = max(1, int(math.ceil(lon_span / dlon)))
            start_lon = min_lon + 0.5 * (lon_span - (n_cols - 1) * dlon)
            lon_vals = [start_lon + c * dlon for c in range(n_cols)]

        pts: List[Tuple[int, int, float, float]] = []
        for r_idx, c_lat in enumerate(lat_vals):
            for c_idx, c_lon in enumerate(lon_vals):
                if point_in_polygon(c_lat, c_lon, ring, include_boundary=False):
                    pts.append((r_idx, c_idx, c_lat, c_lon))
        return dlat, dlon, pts

    dlat, dlon, centers = _sample_centers(effective_cell_m)

    # Scale spacing upward cleanly if interior cells still exceed max_cells
    guard = 0
    while len(centers) > max_cells and guard < 24:
        ratio = math.sqrt(len(centers) / float(max_cells))
        effective_cell_m *= max(1.08, ratio * 1.03)
        dlat, dlon, centers = _sample_centers(effective_cell_m)
        guard += 1

    # Guarantee at least one strictly-interior cell for very small or narrow polygons
    if not centers:
        anchor_lat, anchor_lon = _find_interior_point(ring)
        if point_in_polygon(anchor_lat, anchor_lon, ring, include_boundary=False):
            centers = [(0, 0, anchor_lat, anchor_lon)]

    cells: List[Dict[str, Any]] = []
    features: List[Dict[str, Any]] = []
    half_dlat = 0.5 * dlat
    half_dlon = 0.5 * dlon

    for r_idx, c_idx, c_lat, c_lon in centers[:max_cells]:
        built = _build_strict_interior_cell(c_lat, c_lon, half_dlat, half_dlon, ring)
        if built is None:
            continue
        cell_ring, (eff_lat, eff_lon), was_clipped = built
        cell_id = f"cell_r{r_idx}_c{c_idx}"
        cell_area = round(polygon_area_m2(cell_ring), 2)
        geom = _open_ring_to_geojson_polygon(cell_ring)
        closed_lat_lng = [[round(lat, 7), round(lon, 7)] for lat, lon in cell_ring]
        if closed_lat_lng and closed_lat_lng[0] != closed_lat_lng[-1]:
            closed_lat_lng.append(list(closed_lat_lng[0]))

        cell_obj = {
            "cell_id": cell_id,
            "row": r_idx,
            "col": c_idx,
            "center_lat": round(eff_lat, 7),
            "center_lng": round(eff_lon, 7),
            "cell_size_m": round(effective_cell_m, 2),
            "area_m2": cell_area,
            "clipped": was_clipped,
            "ring_lat_lng": closed_lat_lng,
            "geometry": geom,
        }
        cells.append(cell_obj)
        features.append({
            "type": "Feature",
            "id": cell_id,
            "geometry": geom,
            "properties": {
                "cell_id": cell_id,
                "row": r_idx,
                "col": c_idx,
                "center_lat": cell_obj["center_lat"],
                "center_lng": cell_obj["center_lng"],
                "cell_size_m": cell_obj["cell_size_m"],
                "area_m2": cell_area,
                "clipped": was_clipped,
                "ndvi": None,
                "evi": None,
                "ndmi": None,
                "ndwi": None,
                "ybi": None,
                "delta_ndvi_14d": None,
                "bloom_probability": None,
                "drought_stress": None,
                "spectral_status": None,
            },
        })

    cent_lat, cent_lon = _polygon_centroid(ring)
    return {
        "polygon_hash": poly_hash,
        "normalized_polygon": [[round(lat, 6), round(lon, 6)] for lat, lon in ring],
        "polygon_geojson": _open_ring_to_geojson_polygon(ring),
        "bbox": [round(min_lon, 7), round(min_lat, 7), round(max_lon, 7), round(max_lat, 7)],
        "centroid": {"lat": round(cent_lat, 7), "lng": round(cent_lon, 7)},
        "polygon_area_m2": round(area_m2, 2),
        "polygon_area_ha": round(area_m2 / 10_000.0, 4),
        "requested_cell_size_m": round(requested_cell_m, 2),
        "effective_cell_size_m": round(effective_cell_m, 2),
        "spacing_deg": {
            "dlat": round(dlat, 8),
            "dlon": round(dlon, 8),
            "cos_lat": round(cos_lat, 6),
            "meters_per_deg_lat": METERS_PER_DEG_LAT,
            "meters_per_deg_lon": round(meters_per_deg_lon, 4),
        },
        "cell_count": len(cells),
        "max_cells": max_cells,
        "cells": cells,
        "grid_geojson": {
            "type": "FeatureCollection",
            "features": features,
        },
    }


# =============================================================================
# 2. Peer-Reviewed Spectral Indices & Agronomic Evaluators
# =============================================================================

def _safe_ratio(num: float, denom: float) -> Optional[float]:
    if abs(denom) <= 1e-12 or not (math.isfinite(num) and math.isfinite(denom)):
        return None
    val = num / denom
    return round(val, 6) if math.isfinite(val) else None


def compute_spectral_indices(
    b03_green: Optional[float],
    b04_red: Optional[float],
    b08_nir: Optional[float],
    b11_swir: Optional[float],
    b02_blue: Optional[float] = None,
) -> Dict[str, Optional[float]]:
    """
    Compute exact peer-reviewed Sentinel-2 L2A spectral indices from surface
    reflectance bands (0-1 scale):

      - NDVI (Rouse et al., 1974): `(B08 - B04) / (B08 + B04)`
      - EVI (Huete et al., 2002): `2.5 * (B08 - B04) / (B08 + 6*B04 - 7.5*B02 + 1)`
        when `b02_blue` is provided; otherwise EVI2 (Jiang et al., 2008):
        `2.5 * (B08 - B04) / (B08 + 2.4*B04 + 1)`
      - NDMI (Gao, 1996): `(B08 - B11) / (B08 + B11)`
      - NDWI (McFeeters, 1996): `(B03 - B08) / (B03 + B08)`
      - YBI (Yellowness Bloom Index): `(B03 + B04 - 2*B02) / (B03 + B04 + B02)`
        when `b02_blue` is provided; `None` when blue band is unavailable.
    """
    g = float(b03_green) if _is_finite_number(b03_green) else None
    r = float(b04_red) if _is_finite_number(b04_red) else None
    nir = float(b08_nir) if _is_finite_number(b08_nir) else None
    swir = float(b11_swir) if _is_finite_number(b11_swir) else None
    b = float(b02_blue) if _is_finite_number(b02_blue) else None

    ndvi = _safe_ratio(nir - r, nir + r) if (nir is not None and r is not None) else None
    if nir is not None and r is not None:
        if b is not None:
            evi = _safe_ratio(2.5 * (nir - r), nir + 6.0 * r - 7.5 * b + 1.0)
        else:
            evi = _safe_ratio(2.5 * (nir - r), nir + 2.4 * r + 1.0)
    else:
        evi = None

    ndmi = _safe_ratio(nir - swir, nir + swir) if (nir is not None and swir is not None) else None
    ndwi = _safe_ratio(g - nir, g + nir) if (g is not None and nir is not None) else None
    ybi = (
        _safe_ratio(g + r - 2.0 * b, g + r + b)
        if (g is not None and r is not None and b is not None)
        else None
    )

    return {
        "ndvi": ndvi,
        "evi": evi,
        "ndmi": ndmi,
        "ndwi": ndwi,
        "ybi": ybi,
        "yellowness_bloom_index": ybi,
    }


def evaluate_drought_stress(ndmi: Optional[float]) -> Dict[str, Any]:
    """
    Evaluate canopy moisture & agricultural drought stress from Sentinel-2 NDMI.
    Returns honest `"unknown"` status when `ndmi` is `None`.
    """
    if not _is_finite_number(ndmi):
        return {
            "status": "unknown",
            "severity": None,
            "drought_stressed": None,
            "is_severe": None,
            "ndmi": None,
            "nectar_risk": "unknown",
            "advisory": "No canopy moisture (NDMI) observation available.",
        }

    val = round(float(ndmi), 6)
    if val < 0.0:
        return {
            "status": "severe_drought",
            "severity": "high",
            "drought_stressed": True,
            "is_severe": True,
            "ndmi": val,
            "nectar_risk": "critical",
            "advisory": "Severe canopy water stress detected (NDMI < 0.0); nectar secretion is likely suppressed.",
        }
    if val < 0.2:
        return {
            "status": "moderate_water_stress",
            "severity": "moderate",
            "drought_stressed": True,
            "is_severe": False,
            "ndmi": val,
            "nectar_risk": "elevated",
            "advisory": "Moderate canopy moisture deficit (0.0 <= NDMI < 0.2); provide nearby hive water and monitor bloom vigor.",
        }
    if val < 0.4:
        return {
            "status": "adequate_moisture",
            "severity": "low",
            "drought_stressed": False,
            "is_severe": False,
            "ndmi": val,
            "nectar_risk": "low",
            "advisory": "Adequate canopy moisture (0.2 <= NDMI < 0.4) supporting steady nectar flow.",
        }
    return {
        "status": "optimal_hydration",
        "severity": "none",
        "drought_stressed": False,
        "is_severe": False,
        "ndmi": val,
        "nectar_risk": "minimal",
        "advisory": "Optimal canopy hydration (NDMI >= 0.4); high nectar production potential.",
    }


def evaluate_bloom_delta(
    ndvi_now: Optional[float],
    ndvi_14d_ago: Optional[float],
    ybi_now: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Evaluate 14-day canopy phenology delta and deterministic bloom probability
    from observed Sentinel-2 NDVI (and optional YBI).

    Returns honest `None` metrics whenever either NDVI observation is missing.
    """
    if not (_is_finite_number(ndvi_now) and _is_finite_number(ndvi_14d_ago)):
        return {
            "delta_ndvi_14d": None,
            "phase": "unknown",
            "trend": "unknown",
            "bloom_probability": None,
            "advisory": "Insufficient multi-temporal NDVI observations for 14-day bloom delta.",
        }

    now_v = float(ndvi_now)
    prev_v = float(ndvi_14d_ago)
    delta = round(now_v - prev_v, 6)

    if delta >= 0.08 and now_v >= 0.35:
        phase = "rapid_greenup_pre_bloom"
        trend = "rising"
        advisory = "Rapid canopy green-up detected (+0.08 NDVI / 14d); prepare colonies for incoming bloom surge."
    elif delta >= 0.03 and now_v >= 0.35:
        phase = "active_bloom_onset"
        trend = "rising"
        advisory = "Positive 14-day vegetation vigor gain; active bloom onset likely."
    elif -0.03 < delta < 0.03 and now_v >= 0.55:
        phase = "peak_canopy_bloom"
        trend = "stable_peak"
        advisory = "Dense stable canopy (NDVI >= 0.55); peak foraging window."
    elif -0.03 < delta < 0.03:
        phase = "stable_vegetative"
        trend = "stable"
        advisory = "Stable vegetative cover with minimal 14-day change."
    elif delta > -0.08:
        phase = "post_bloom_decline"
        trend = "declining"
        advisory = "Gradual canopy decline detected; bloom window may be tapering."
    else:
        phase = "senescence_or_harvest"
        trend = "sharp_decline"
        advisory = "Sharp 14-day NDVI drop (<= -0.08); senescence, harvest, or stress event likely."

    vigor = max(0.0, min(1.0, (now_v - 0.20) / 0.55))
    delta_score = max(0.0, min(1.0, (delta + 0.04) / 0.16))
    if _is_finite_number(ybi_now):
        ybi_score = max(0.0, min(1.0, (float(ybi_now) - 0.05) / 0.35))
        prob = 0.45 * vigor + 0.30 * delta_score + 0.25 * ybi_score
    else:
        prob = 0.60 * vigor + 0.40 * delta_score

    return {
        "delta_ndvi_14d": delta,
        "phase": phase,
        "trend": trend,
        "bloom_probability": round(max(0.0, min(1.0, prob)), 4),
        "advisory": advisory,
    }


# =============================================================================
# 3. Multi-Source Sentinel-2 L2A Discovery (CDSE Primary + Element84 STAC)
# =============================================================================

def _parse_iso_dt(value: Optional[str]) -> Optional[datetime]:
    if not value or not isinstance(value, str):
        return None
    cleaned = value.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        try:
            return datetime.strptime(cleaned[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        except ValueError:
            return None


def _get_cdse_access_token() -> Tuple[Optional[str], Optional[str]]:
    """Fetch & cache CDSE OAuth2 client-credentials token when env vars are set."""
    client_id = (os.environ.get("CDSE_CLIENT_ID") or "").strip()
    client_secret = (os.environ.get("CDSE_CLIENT_SECRET") or "").strip()
    if not client_id or not client_secret:
        return None, "missing_env_vars"

    now = time.time()
    if _CDSE_TOKEN_CACHE["token"] and now < _CDSE_TOKEN_CACHE["expires_at"] - 30:
        return _CDSE_TOKEN_CACHE["token"], None

    body = urllib.parse.urlencode({
        "grant_type": "client_credentials",
        "client_id": client_id,
        "client_secret": client_secret,
    }).encode("utf-8")
    req = urllib.request.Request(
        CDSE_TOKEN_URL,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        token = data.get("access_token")
        expires_in = int(data.get("expires_in", 300))
        if token:
            _CDSE_TOKEN_CACHE["token"] = token
            _CDSE_TOKEN_CACHE["expires_at"] = now + expires_in
            return token, None
        return None, "empty_token"
    except Exception as exc:
        return None, f"auth_error: {exc}"


def _query_cdse_statistics(
    token: str,
    geometry: Dict[str, Any],
    from_iso: str,
    to_iso: str,
    aggregation_interval: str = "P5D",
    width: int = 64,
    height: int = 64,
    timeout_s: float = 12.0,
) -> Optional[List[Dict[str, Any]]]:
    """Execute a single CDSE Sentinel-2 L2A Statistical API request."""
    payload = {
        "input": {
            "bounds": {"geometry": geometry},
            "data": [{"type": SENTINEL2_COLLECTION, "dataFilter": {"maxCloudCoverage": 100}}],
        },
        "aggregation": {
            "timeRange": {"from": from_iso, "to": to_iso},
            "aggregationInterval": {"of": aggregation_interval},
            "evalscript": _CDSE_POLYGON_EVALSCRIPT,
            "width": width,
            "height": height,
        },
    }
    req = urllib.request.Request(
        CDSE_STATISTICS_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            parsed = json.loads(resp.read().decode("utf-8"))
        data = parsed.get("data")
        return data if isinstance(data, list) else None
    except Exception as exc:
        logger.debug("CDSE statistics query failed: %s", exc)
        return None


def _parse_cdse_interval_scene(row: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Parse one CDSE Statistical API interval row into a normalized scene record."""
    interval = row.get("interval") or {}
    to_iso = str(interval.get("to") or interval.get("from") or "").strip()
    dt = _parse_iso_dt(to_iso)
    if dt is None:
        return None

    bands = (row.get("outputs") or {}).get("indices", {}).get("bands") or {}
    b0_stats = (bands.get("B0") or {}).get("stats") or {}
    sample_cnt = int(b0_stats.get("sampleCount") or 0)
    no_data = int(b0_stats.get("noDataCount") or 0)
    if sample_cnt <= 0:
        return None

    cloud_pct = round(max(0.0, min(100.0, (float(no_data) / float(sample_cnt)) * 100.0)), 2)

    def _band_mean(key: str) -> Optional[float]:
        val = ((bands.get(key) or {}).get("stats") or {}).get("mean")
        if _is_finite_number(val) and sample_cnt > no_data:
            return round(float(val), 6)
        return None

    ndvi = _band_mean("B0")
    evi = _band_mean("B1")
    ndmi = _band_mean("B2")
    ndwi = _band_mean("B3")
    ybi = _band_mean("B4")
    date_str = dt.strftime("%Y-%m-%d")

    return {
        "scene_id": f"CDSE-S2L2A-{date_str}",
        "source": "cdse_statistical_api",
        "collection": SENTINEL2_COLLECTION,
        "acquired_at": dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "scene_date": date_str,
        "cloud_cover_pct": cloud_pct,
        "scl_clear_pct": round(100.0 - cloud_pct, 2),
        "is_cloud_free": cloud_pct <= CLOUD_OCCLUSION_THRESHOLD_PCT and ndvi is not None,
        "platform": "sentinel-2",
        "mgrs_tile": None,
        "spectral": {
            "ndvi": ndvi,
            "evi": evi,
            "ndmi": ndmi,
            "ndwi": ndwi,
            "ybi": ybi,
        },
    }


def fetch_element84_stac_scenes(
    bbox: Sequence[float],
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    now_utc: Optional[datetime] = None,
    limit: int = 30,
    timeout_s: float = 10.0,
) -> Tuple[List[Dict[str, Any]], Optional[str]]:
    """
    Query Element84 Earth Search STAC API (credential-free, public) for real
    Sentinel-2 L2A scenes intersecting `bbox = [min_lon, min_lat, max_lon, max_lat]`
    over the trailing `lookback_days`.

    Returns `(scenes_desc, error_message)`. Never fabricates spectral indices.
    """
    ref_now = (now_utc or datetime.now(timezone.utc)).astimezone(timezone.utc)
    start_dt = ref_now - timedelta(days=max(1, int(lookback_days)))
    body = {
        "collections": [SENTINEL2_COLLECTION],
        "bbox": [float(b) for b in bbox[:4]],
        "datetime": f"{start_dt.strftime('%Y-%m-%dT00:00:00Z')}/{ref_now.strftime('%Y-%m-%dT23:59:59Z')}",
        "limit": max(1, min(100, int(limit))),
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
    }
    req = urllib.request.Request(
        ELEMENT84_STAC_SEARCH_URL,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/geo+json, application/json",
            "User-Agent": "BeeYield/4.0 (https://www.beeyield.com; info@beeyield.com)",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return [], f"stac_request_failed: {exc}"

    features = payload.get("features")
    if not isinstance(features, list):
        return [], "stac_invalid_response"

    scenes: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()
    for feat in features:
        if not isinstance(feat, dict):
            continue
        props = feat.get("properties") or {}
        scene_id = str(feat.get("id") or "").strip()
        if not scene_id or scene_id in seen_ids:
            continue
        dt = _parse_iso_dt(props.get("datetime"))
        if dt is None:
            continue
        seen_ids.add(scene_id)

        raw_cc = props.get("eo:cloud_cover")
        cloud_pct = round(max(0.0, min(100.0, float(raw_cc))), 2) if _is_finite_number(raw_cc) else None
        scl_clear_pct = round(100.0 - cloud_pct, 2) if cloud_pct is not None else None
        mgrs_tile = props.get("grid:code")
        if not mgrs_tile and props.get("mgrs:utm_zone") is not None:
            mgrs_tile = (
                f"{props.get('mgrs:utm_zone')}"
                f"{props.get('mgrs:latitude_band') or ''}"
                f"{props.get('mgrs:grid_square') or ''}"
            )

        scenes.append({
            "scene_id": scene_id,
            "source": "element84_earth_search_stac",
            "collection": str(feat.get("collection") or SENTINEL2_COLLECTION),
            "acquired_at": dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "scene_date": dt.strftime("%Y-%m-%d"),
            "cloud_cover_pct": cloud_pct,
            "scl_clear_pct": scl_clear_pct,
            "is_cloud_free": (cloud_pct <= CLOUD_OCCLUSION_THRESHOLD_PCT) if cloud_pct is not None else None,
            "platform": props.get("platform"),
            "mgrs_tile": mgrs_tile,
            "spectral": {
                "ndvi": None,
                "evi": None,
                "ndmi": None,
                "ndwi": None,
                "ybi": None,
            },
        })

    scenes.sort(key=lambda s: s["acquired_at"], reverse=True)
    return scenes, None


def _select_temporal_windows(
    scenes_desc: List[Dict[str, Any]],
    has_live_spectral: bool,
    now_utc: Optional[datetime] = None,
) -> List[Dict[str, Any]]:
    """
    Build the 3 canonical temporal windows (`-30d`, `-15d`, `latest`) from real
    discovered Sentinel-2 L2A scenes.
    """
    ref_dt = (
        _parse_iso_dt(scenes_desc[0]["acquired_at"])
        if scenes_desc
        else (now_utc or datetime.now(timezone.utc)).astimezone(timezone.utc)
    )
    if ref_dt is None:
        ref_dt = datetime.now(timezone.utc)

    parsed_scenes: List[Tuple[datetime, Dict[str, Any]]] = []
    for sc in scenes_desc:
        dt = _parse_iso_dt(sc.get("acquired_at"))
        if dt is not None:
            parsed_scenes.append((dt, sc))

    def _pick_window_scene(min_age_days: int, max_age_days: int, target_age_days: int) -> Optional[Dict[str, Any]]:
        candidates: List[Tuple[float, Dict[str, Any]]] = []
        for dt, sc in parsed_scenes:
            age_days = (ref_dt - dt).total_seconds() / 86400.0
            if min_age_days <= age_days <= max_age_days:
                candidates.append((abs(age_days - target_age_days), sc))
        if not candidates:
            return None
        # Prefer cloud-free scenes (<=30%) within the window when available
        clear_cands = [
            (dist, sc)
            for dist, sc in candidates
            if sc.get("cloud_cover_pct") is not None and sc["cloud_cover_pct"] <= CLOUD_OCCLUSION_THRESHOLD_PCT
        ]
        pool = clear_cands if clear_cands else candidates
        pool.sort(key=lambda item: item[0])
        return pool[0][1]

    window_specs = [
        ("-30d", "T-30 Days", 23, 45, 30, _pick_window_scene(23, 45, 30)),
        ("-15d", "T-15 Days", 8, 22, 15, _pick_window_scene(8, 22, 15)),
        ("latest", "Latest Pass", 0, 7, 0, scenes_desc[0] if scenes_desc else None),
    ]

    windows: List[Dict[str, Any]] = []
    for win_key, label, _lo, _hi, target_age, sc in window_specs:
        target_date = (ref_dt - timedelta(days=target_age)).strftime("%Y-%m-%d")
        if sc is None:
            windows.append({
                "window": win_key,
                "label": label,
                "target_date": target_date,
                "scene_id": None,
                "acquired_at": None,
                "scene_date": None,
                "cloud_cover_pct": None,
                "is_cloud_free": None,
                "optical_cloud_occluded": False,
                "ndvi": None,
                "evi": None,
                "ndmi": None,
                "ndwi": None,
                "ybi": None,
                "delta_ndvi_14d": None,
                "bloom_probability": None,
                "status": "no_scene_in_window",
            })
            continue

        cc = sc.get("cloud_cover_pct")
        occluded = cc is not None and cc > CLOUD_OCCLUSION_THRESHOLD_PCT
        spec = sc.get("spectral") or {}
        allow_spectral = has_live_spectral and not occluded and spec.get("ndvi") is not None
        if occluded:
            win_status = "cloud_occluded_sar_recommended"
        elif allow_spectral:
            win_status = "live_cdse_sentinel2"
        else:
            win_status = "stac_scene_metadata_only"

        windows.append({
            "window": win_key,
            "label": label,
            "target_date": target_date,
            "scene_id": sc.get("scene_id"),
            "acquired_at": sc.get("acquired_at"),
            "scene_date": sc.get("scene_date"),
            "cloud_cover_pct": cc,
            "is_cloud_free": (cc <= CLOUD_OCCLUSION_THRESHOLD_PCT) if cc is not None else None,
            "optical_cloud_occluded": occluded,
            "ndvi": spec.get("ndvi") if allow_spectral else None,
            "evi": spec.get("evi") if allow_spectral else None,
            "ndmi": spec.get("ndmi") if allow_spectral else None,
            "ndwi": spec.get("ndwi") if allow_spectral else None,
            "ybi": spec.get("ybi") if allow_spectral else None,
            "delta_ndvi_14d": None,
            "bloom_probability": None,
            "status": win_status,
        })

    if has_live_spectral:
        win_by_key = {w["window"]: w for w in windows}

        def _find_prior_15d_clear_ndvi(win_obj: Dict[str, Any], fallback_prior_key: Optional[str]) -> Optional[float]:
            win_dt = _parse_iso_dt(win_obj.get("acquired_at"))
            if fallback_prior_key:
                prior_win = win_by_key.get(fallback_prior_key)
                prior_dt = _parse_iso_dt(prior_win.get("acquired_at")) if prior_win else None
                is_distinct_prior = (
                    prior_win is not None
                    and (
                        prior_win.get("scene_id") != win_obj.get("scene_id")
                        or prior_win.get("scene_id") is None
                    )
                    and win_dt is not None
                    and prior_dt is not None
                    and 5.0 <= (win_dt - prior_dt).total_seconds() / 86400.0 <= 25.0
                )
                if (
                    is_distinct_prior
                    and prior_win.get("status") == "live_cdse_sentinel2"
                    and not prior_win.get("optical_cloud_occluded")
                    and _is_finite_number(prior_win.get("ndvi"))
                ):
                    return float(prior_win["ndvi"])
            if win_dt is None:
                return None
            prior_cands: List[Tuple[float, float]] = []
            for dt, sc in parsed_scenes:
                age_diff = (win_dt - dt).total_seconds() / 86400.0
                if 8.0 <= age_diff <= 22.0:
                    cc_sc = sc.get("cloud_cover_pct")
                    ndvi_sc = (sc.get("spectral") or {}).get("ndvi")
                    if (
                        cc_sc is not None
                        and cc_sc <= CLOUD_OCCLUSION_THRESHOLD_PCT
                        and _is_finite_number(ndvi_sc)
                    ):
                        prior_cands.append((abs(age_diff - 15.0), float(ndvi_sc)))
            if not prior_cands:
                return None
            prior_cands.sort(key=lambda item: item[0])
            return prior_cands[0][1]

        prior_key_map: Dict[str, Optional[str]] = {
            "latest": "-15d",
            "-15d": "-30d",
            "-30d": None,
        }
        for w in windows:
            if (
                w.get("status") == "live_cdse_sentinel2"
                and not w.get("optical_cloud_occluded")
                and _is_finite_number(w.get("ndvi"))
            ):
                prior_ndvi = _find_prior_15d_clear_ndvi(w, prior_key_map.get(w["window"]))
                if prior_ndvi is not None:
                    bloom = evaluate_bloom_delta(w["ndvi"], prior_ndvi, ybi_now=w.get("ybi"))
                    w["delta_ndvi_14d"] = bloom["delta_ndvi_14d"]
                    w["bloom_probability"] = bloom["bloom_probability"]

    return windows


def _fetch_cdse_per_cell_stats(
    token: str,
    cells: List[Dict[str, Any]],
    from_iso: str,
    to_iso: str,
) -> Dict[str, Dict[str, Optional[float]]]:
    """
    Fetch real per-cell Sentinel-2 L2A spectral indices from CDSE Statistical API
    for cells strictly inside the polygon (bounded concurrency).
    Never fabricates values for cells that fail or are cloud-masked.
    """
    if not cells:
        return {}

    def _query_one(cell: Dict[str, Any]) -> Tuple[str, Optional[Dict[str, Optional[float]]]]:
        intervals = _query_cdse_statistics(
            token=token,
            geometry=cell["geometry"],
            from_iso=from_iso,
            to_iso=to_iso,
            aggregation_interval="P15D",
            width=16,
            height=16,
            timeout_s=8.0,
        )
        if not intervals:
            return cell["cell_id"], None
        parsed = [p for row in intervals if (p := _parse_cdse_interval_scene(row)) is not None]
        parsed.sort(key=lambda s: s["acquired_at"], reverse=True)
        for sc in parsed:
            cc = sc.get("cloud_cover_pct")
            spec = sc.get("spectral") or {}
            if (
                cc is not None
                and cc <= CLOUD_OCCLUSION_THRESHOLD_PCT
                and spec.get("ndvi") is not None
            ):
                return cell["cell_id"], spec
        return cell["cell_id"], None

    results: Dict[str, Dict[str, Optional[float]]] = {}
    with ThreadPoolExecutor(max_workers=min(6, len(cells))) as pool:
        for cell_id, spec in pool.map(_query_one, cells):
            if spec is not None:
                results[cell_id] = spec
    return results


def analyze_polygon_satellite_grid(
    polygon_coords: Any,
    cell_size_m: float = DEFAULT_CELL_SIZE_M,
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    max_cells: int = DEFAULT_MAX_CELLS,
    fetch_cell_stats: bool = True,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Full PRD-10 Pillar A pipeline:
      1. Build strictly-clipped metric `cos(lat)` polygon grid + deterministic `polygon_hash`.
      2. Discover Sentinel-2 L2A scenes via CDSE Statistical API (when configured) or
         credential-free Element84 Earth Search STAC API fallback.
      3. Evaluate cloud occlusion (>30%) & Sentinel-1 SAR continuity recommendation +
         select most recent cloud-free composite date (<=30%) over trailing 15-45 days.
      4. Build 3 temporal windows (`-30d`, `-15d`, `latest`) and populate strictly honest
         spectral indices (never fabricated when unavailable or cloud-occluded).
    """
    ref_now = (now_utc or datetime.now(timezone.utc)).astimezone(timezone.utc)
    clamped_lookback = max(15, min(90, int(lookback_days)))
    grid = build_clipped_polygon_grid(
        polygon_coords, cell_size_m=cell_size_m, max_cells=max_cells
    )

    from_iso = (ref_now - timedelta(days=clamped_lookback)).strftime("%Y-%m-%dT00:00:00Z")
    to_iso = ref_now.strftime("%Y-%m-%dT23:59:59Z")

    cdse_token, cdse_token_err = _get_cdse_access_token()
    scenes: List[Dict[str, Any]] = []
    provider = "Element84 Earth Search STAC (Sentinel-2 L2A)"
    source_used = "sentinel-2-l2a"
    has_live_cdse = False
    discovery_error: Optional[str] = None
    cell_spectral_map: Dict[str, Dict[str, Optional[float]]] = {}

    if cdse_token:
        cdse_rows = _query_cdse_statistics(
            token=cdse_token,
            geometry=grid["polygon_geojson"],
            from_iso=from_iso,
            to_iso=to_iso,
            aggregation_interval="P5D",
        )
        if cdse_rows:
            parsed_cdse = [
                sc for row in cdse_rows if (sc := _parse_cdse_interval_scene(row)) is not None
            ]
            parsed_cdse.sort(key=lambda s: s["acquired_at"], reverse=True)
            if parsed_cdse:
                scenes = parsed_cdse
                provider = "Copernicus Sentinel-2 L2A (CDSE)"
                has_live_cdse = True

    if not scenes:
        stac_scenes, stac_err = fetch_element84_stac_scenes(
            bbox=grid["bbox"],
            lookback_days=clamped_lookback,
            now_utc=ref_now,
        )
        if stac_scenes:
            scenes = stac_scenes
            provider = "Element84 Earth Search STAC (Sentinel-2 L2A)"
        else:
            discovery_error = stac_err or cdse_token_err

    # Cloud occlusion & Sentinel-1 SAR continuity evaluation
    latest_scene = scenes[0] if scenes else None
    latest_cloud_pct = latest_scene.get("cloud_cover_pct") if latest_scene else None
    optical_cloud_occluded = bool(
        latest_cloud_pct is not None and latest_cloud_pct > CLOUD_OCCLUSION_THRESHOLD_PCT
    )
    sar_fallback_recommended = optical_cloud_occluded

    cloud_free_scenes = [
        sc
        for sc in scenes
        if sc.get("cloud_cover_pct") is not None
        and sc["cloud_cover_pct"] <= CLOUD_OCCLUSION_THRESHOLD_PCT
    ]
    cloud_free_composite_scene = cloud_free_scenes[0] if cloud_free_scenes else None
    cloud_free_composite_date = (
        cloud_free_composite_scene.get("scene_date") if cloud_free_composite_scene else None
    )

    sar_continuity_note: Optional[str] = None
    if optical_cloud_occluded:
        if cloud_free_composite_date:
            sar_continuity_note = (
                f"Latest optical Sentinel-2 pass ({latest_scene.get('scene_date')}) has "
                f"{latest_cloud_pct}% cloud cover (>30%); Sentinel-1 SAR continuity recommended. "
                f"Most recent cloud-free composite selected: {cloud_free_composite_date}."
            )
        else:
            sar_continuity_note = (
                f"Latest optical Sentinel-2 pass has {latest_cloud_pct}% cloud cover (>30%) "
                f"with no cloud-free optical scene in the trailing {clamped_lookback} days; "
                "Sentinel-1 C-band SAR continuity recommended."
            )

    # Determine honest spectral_status (STRICT ZERO FABRICATION)
    if not scenes:
        spectral_status = "offline_unavailable"
    elif optical_cloud_occluded:
        spectral_status = "cloud_occluded_sar_recommended"
    elif has_live_cdse and latest_scene and (latest_scene.get("spectral") or {}).get("ndvi") is not None:
        spectral_status = "live_cdse_sentinel2"
    else:
        spectral_status = "stac_scene_metadata_only"

    temporal_windows = _select_temporal_windows(
        scenes_desc=scenes,
        has_live_spectral=(spectral_status == "live_cdse_sentinel2"),
        now_utc=ref_now,
    )

    # Populate polygon summary spectral indices ONLY when live CDSE clear pixels exist
    if spectral_status == "live_cdse_sentinel2" and latest_scene is not None:
        latest_spec = latest_scene.get("spectral") or {}
        ndvi_val = latest_spec.get("ndvi")
        evi_val = latest_spec.get("evi")
        ndmi_val = latest_spec.get("ndmi")
        ndwi_val = latest_spec.get("ndwi")
        ybi_val = latest_spec.get("ybi")

        win_15d = next((w for w in temporal_windows if w["window"] == "-15d"), None)
        ndvi_14d_ago: Optional[float] = None
        if (
            win_15d
            and win_15d.get("ndvi") is not None
            and win_15d.get("scene_id") != latest_scene.get("scene_id")
        ):
            ndvi_14d_ago = win_15d.get("ndvi")
        if ndvi_14d_ago is None and len(cloud_free_scenes) >= 2:
            ndvi_14d_ago = (cloud_free_scenes[1].get("spectral") or {}).get("ndvi")

        bloom_eval = evaluate_bloom_delta(ndvi_val, ndvi_14d_ago, ybi_now=ybi_val)
        drought_eval = evaluate_drought_stress(ndmi_val)

        if fetch_cell_stats and cdse_token:
            cell_spectral_map = _fetch_cdse_per_cell_stats(
                token=cdse_token,
                cells=grid["cells"],
                from_iso=(ref_now - timedelta(days=20)).strftime("%Y-%m-%dT00:00:00Z"),
                to_iso=to_iso,
            )
    else:
        ndvi_val = None
        evi_val = None
        ndmi_val = None
        ndwi_val = None
        ybi_val = None
        bloom_eval = evaluate_bloom_delta(None, None)
        drought_eval = evaluate_drought_stress(None)

    # Attach strictly honest cell properties onto GeoJSON features
    for feat in grid["grid_geojson"]["features"]:
        props = feat["properties"]
        cid = props["cell_id"]
        if spectral_status == "live_cdse_sentinel2" and cid in cell_spectral_map:
            cspec = cell_spectral_map[cid]
            c_ndvi = cspec.get("ndvi")
            c_ndmi = cspec.get("ndmi")
            c_ybi = cspec.get("ybi")
            c_drought = evaluate_drought_stress(c_ndmi)
            c_bloom = evaluate_bloom_delta(
                c_ndvi,
                (next((w for w in temporal_windows if w["window"] == "-15d"), {}) or {}).get("ndvi"),
                ybi_now=c_ybi,
            )
            props.update({
                "ndvi": c_ndvi,
                "evi": cspec.get("evi"),
                "ndmi": c_ndmi,
                "ndwi": cspec.get("ndwi"),
                "ybi": c_ybi,
                "delta_ndvi_14d": c_bloom["delta_ndvi_14d"],
                "bloom_probability": c_bloom["bloom_probability"],
                "drought_stress": c_drought["status"],
                "spectral_status": "live_cdse_sentinel2",
            })
        else:
            props.update({
                "ndvi": None,
                "evi": None,
                "ndmi": None,
                "ndwi": None,
                "ybi": None,
                "delta_ndvi_14d": None,
                "bloom_probability": None,
                "drought_stress": None,
                "spectral_status": spectral_status,
            })

    # Clean public scenes payload (strip internal spectral dict when non-live)
    public_scenes: List[Dict[str, Any]] = []
    for sc in scenes[:20]:
        public_scenes.append({
            "scene_id": sc.get("scene_id"),
            "source": sc.get("source"),
            "collection": sc.get("collection"),
            "acquired_at": sc.get("acquired_at"),
            "scene_date": sc.get("scene_date"),
            "cloud_cover_pct": sc.get("cloud_cover_pct"),
            "scl_clear_pct": sc.get("scl_clear_pct"),
            "is_cloud_free": sc.get("is_cloud_free"),
            "platform": sc.get("platform"),
            "mgrs_tile": sc.get("mgrs_tile"),
        })

    generated_iso = ref_now.strftime("%Y-%m-%dT%H:%M:%SZ")
    expires_iso = (ref_now + timedelta(seconds=POLYGON_GRID_CACHE_TTL_S)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )

    payload: Dict[str, Any] = {
        "polygon_hash": grid["polygon_hash"],
        "source": source_used,
        "provider": provider,
        "spectral_status": spectral_status,
        "discovery_error": discovery_error if spectral_status == "offline_unavailable" else None,
        "optical_cloud_occluded": optical_cloud_occluded,
        "sar_fallback_recommended": sar_fallback_recommended,
        "cloud_occlusion_threshold_pct": CLOUD_OCCLUSION_THRESHOLD_PCT,
        "cloud_cover_pct": latest_cloud_pct,
        "latest_scene_id": latest_scene.get("scene_id") if latest_scene else None,
        "latest_scene_date": latest_scene.get("scene_date") if latest_scene else None,
        "acquired_at": latest_scene.get("acquired_at") if latest_scene else None,
        "cloud_free_composite_date": cloud_free_composite_date,
        "sar_continuity_note": sar_continuity_note,
        "polygon_area_m2": grid["polygon_area_m2"],
        "polygon_area_ha": grid["polygon_area_ha"],
        "bbox": grid["bbox"],
        "centroid": grid["centroid"],
        "requested_cell_size_m": grid["requested_cell_size_m"],
        "effective_cell_size_m": grid["effective_cell_size_m"],
        "spacing_deg": grid["spacing_deg"],
        "cell_count": grid["cell_count"],
        "max_cells": grid["max_cells"],
        "lookback_days": clamped_lookback,
        "summary": {
            "ndvi": ndvi_val,
            "evi": evi_val,
            "ndmi": ndmi_val,
            "ndwi": ndwi_val,
            "ybi": ybi_val,
            "delta_ndvi_14d": bloom_eval["delta_ndvi_14d"],
            "bloom_probability": bloom_eval["bloom_probability"],
            "bloom_evaluation": bloom_eval,
            "drought_stress": drought_eval,
            "scene_count": len(scenes),
            "cloud_free_scene_count": len(cloud_free_scenes),
        },
        "temporal_windows": temporal_windows,
        "scenes": public_scenes,
        "grid_geojson": grid["grid_geojson"],
        "cache": {
            "hit": False,
            "layer": "live",
            "ttl_seconds": POLYGON_GRID_CACHE_TTL_S,
            "cached_at": generated_iso,
            "expires_at": expires_iso,
        },
        "sensors_connected": False,
        "generated_at": generated_iso,
    }
    payload["agronomic_summary"] = summarize_polygon_grid_agronomy(payload)
    return payload


def summarize_polygon_grid_agronomy(grid_payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Summarize polygon-level Sentinel-2 agronomy without altering or fabricating
    absent spectral observations.

    Computes:
      - `valid_spectral_cells`: count of grid cells with finite NDVI
      - `drought_breakdown`: cell counts across drought categories
      - `bloom_active_cells`: cells with bloom_probability >= 0.50
      - `mean_ndvi` & `mean_ndmi`: mean across valid cells (or summary if live), else None
      - `drop_point_audit`: status (`optimal_canopy`, `low_vigor_warning`,
        `awaiting_spectral_data`) + per-tier counts (strictly `awaiting_spectral_data`
        when NDVI is None)
      - `geojson_export`: True when valid GeoJSON features are present
    """
    if not isinstance(grid_payload, dict):
        grid_payload = {}

    spectral_status = str(grid_payload.get("spectral_status") or "")
    summary = grid_payload.get("summary") if isinstance(grid_payload.get("summary"), dict) else {}
    grid_geojson = (
        grid_payload.get("grid_geojson")
        if isinstance(grid_payload.get("grid_geojson"), dict)
        else {}
    )
    features = grid_geojson.get("features") if isinstance(grid_geojson.get("features"), list) else []

    drought_breakdown: Dict[str, int] = {
        "severe_drought": 0,
        "moderate_water_stress": 0,
        "adequate_moisture": 0,
        "optimal_hydration": 0,
    }
    ndvi_vals: List[float] = []
    ndmi_vals: List[float] = []
    bloom_active_cells = 0
    optimal_canopy_cnt = 0
    low_vigor_cnt = 0
    awaiting_cnt = 0

    for feat in features:
        if not isinstance(feat, dict):
            continue
        props = feat.get("properties") if isinstance(feat.get("properties"), dict) else {}
        cell_ndvi = props.get("ndvi")
        cell_ndmi = props.get("ndmi")
        cell_bloom = props.get("bloom_probability")
        cell_drought = props.get("drought_stress")

        if _is_finite_number(cell_ndvi):
            v_ndvi = float(cell_ndvi)
            ndvi_vals.append(v_ndvi)
            if v_ndvi >= 0.45:
                optimal_canopy_cnt += 1
            else:
                low_vigor_cnt += 1
        else:
            awaiting_cnt += 1

        if _is_finite_number(cell_ndmi):
            ndmi_vals.append(float(cell_ndmi))

        if _is_finite_number(cell_bloom) and float(cell_bloom) >= 0.50:
            bloom_active_cells += 1

        if isinstance(cell_drought, str) and cell_drought in drought_breakdown:
            drought_breakdown[cell_drought] += 1

    valid_spectral_cells = len(ndvi_vals)

    mean_ndvi: Optional[float] = None
    if ndvi_vals:
        mean_ndvi = round(sum(ndvi_vals) / len(ndvi_vals), 6)
    elif spectral_status == "live_cdse_sentinel2" and _is_finite_number(summary.get("ndvi")):
        mean_ndvi = round(float(summary["ndvi"]), 6)

    mean_ndmi: Optional[float] = None
    if ndmi_vals:
        mean_ndmi = round(sum(ndmi_vals) / len(ndmi_vals), 6)
    elif spectral_status == "live_cdse_sentinel2" and _is_finite_number(summary.get("ndmi")):
        mean_ndmi = round(float(summary["ndmi"]), 6)

    if mean_ndvi is None:
        audit_status = "awaiting_spectral_data"
    elif mean_ndvi >= 0.45:
        audit_status = "optimal_canopy"
    else:
        audit_status = "low_vigor_warning"

    geojson_export = bool(
        grid_geojson.get("type") == "FeatureCollection" and len(features) > 0
    )

    agronomy: Dict[str, Any] = {
        "valid_spectral_cells": valid_spectral_cells,
        "drought_breakdown": drought_breakdown,
        "bloom_active_cells": bloom_active_cells,
        "mean_ndvi": mean_ndvi,
        "mean_ndmi": mean_ndmi,
        "drop_point_audit": {
            "status": audit_status,
            "optimal_canopy": optimal_canopy_cnt,
            "low_vigor_warning": low_vigor_cnt,
            "awaiting_spectral_data": awaiting_cnt,
        },
        "geojson_export": geojson_export,
    }
    agronomy["action_playbook"] = build_polygon_grid_playbook(grid_payload, agronomy)
    return agronomy


# =============================================================================
# 4. Optional Supabase `satellite_grid_cache` Persistence (5-Day TTL)
# =============================================================================

def _supabase_credentials() -> Tuple[Optional[str], Optional[str]]:
    url = (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()
    if not url or not key:
        return None, None
    return url, key


def _normalize_optional_uuid(raw_val: Optional[str]) -> Optional[str]:
    if not raw_val:
        return None
    try:
        return str(uuid.UUID(str(raw_val).strip()))
    except (ValueError, TypeError, AttributeError):
        return None


def _read_supabase_grid_cache(
    user_id: Optional[str],
    polygon_hash: str,
    cell_size_m: Optional[float] = None,
    lookback_days: Optional[int] = None,
    max_cells: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """Read a non-expired cached grid payload from `public.satellite_grid_cache`."""
    if not user_id:
        return None
    sb_url, sb_key = _supabase_credentials()
    if not sb_url or not sb_key:
        return None

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    query = urllib.parse.urlencode({
        "select": "polygon_hash,source,spectral_status,acquired_at,cloud_cover_pct,optical_cloud_occluded,grid_geojson,temporal_windows,summary,expires_at,updated_at",
        "user_id": f"eq.{user_id}",
        "polygon_hash": f"eq.{polygon_hash}",
        "expires_at": f"gt.{now_iso}",
        "limit": "1",
    })
    req = urllib.request.Request(
        f"{sb_url}/rest/v1/satellite_grid_cache?{query}",
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            rows = json.loads(resp.read().decode("utf-8"))
        if not isinstance(rows, list) or not rows:
            return None
        row = rows[0]
        if not isinstance(row, dict) or not isinstance(row.get("grid_geojson"), dict):
            return None
        summary = row.get("summary") if isinstance(row.get("summary"), dict) else {}
        cached_payload = summary.get("_cached_response")
        if isinstance(cached_payload, dict) and cached_payload.get("polygon_hash") == polygon_hash:
            if cached_payload.get("spectral_status") == "offline_unavailable":
                return None
            if (
                cell_size_m is not None
                and cached_payload.get("requested_cell_size_m") is not None
                and abs(float(cached_payload["requested_cell_size_m"]) - float(cell_size_m)) > 0.5
            ):
                return None
            if (
                lookback_days is not None
                and cached_payload.get("lookback_days") is not None
                and int(cached_payload["lookback_days"]) != int(lookback_days)
            ):
                return None
            if (
                max_cells is not None
                and cached_payload.get("max_cells") is not None
                and int(cached_payload["max_cells"]) != int(max_cells)
            ):
                return None
            result = dict(cached_payload)
            result["cache"] = {
                "hit": True,
                "layer": "supabase",
                "ttl_seconds": POLYGON_GRID_CACHE_TTL_S,
                "cached_at": row.get("updated_at"),
                "expires_at": row.get("expires_at"),
            }
            return result
        return None
    except Exception as exc:
        logger.debug("Supabase satellite_grid_cache read skipped: %s", exc)
        return None


def _write_supabase_grid_cache(
    user_id: Optional[str],
    apiary_id: Optional[str],
    payload: Dict[str, Any],
) -> bool:
    """Upsert computed polygon grid into `public.satellite_grid_cache` (5-day TTL)."""
    if not user_id or payload.get("spectral_status") == "offline_unavailable":
        return False
    sb_url, sb_key = _supabase_credentials()
    if not sb_url or not sb_key:
        return False

    now_utc = datetime.now(timezone.utc)
    expires_iso = (now_utc + timedelta(seconds=POLYGON_GRID_CACHE_TTL_S)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    summary_with_snapshot = {
        **(payload.get("summary") or {}),
        "_cached_response": payload,
    }
    row = {
        "user_id": user_id,
        "apiary_id": _normalize_optional_uuid(apiary_id),
        "polygon_hash": payload["polygon_hash"],
        "source": payload.get("source") or SENTINEL2_COLLECTION,
        "spectral_status": payload["spectral_status"],
        "acquired_at": payload.get("acquired_at"),
        "cloud_cover_pct": payload.get("cloud_cover_pct"),
        "optical_cloud_occluded": bool(payload.get("optical_cloud_occluded")),
        "grid_geojson": payload.get("grid_geojson") or {},
        "temporal_windows": payload.get("temporal_windows") or [],
        "summary": summary_with_snapshot,
        "expires_at": expires_iso,
    }
    url = f"{sb_url}/rest/v1/satellite_grid_cache?on_conflict=user_id,polygon_hash"
    req = urllib.request.Request(
        url,
        data=json.dumps([row]).encode("utf-8"),
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            return 200 <= resp.status < 300
    except Exception as exc:
        logger.debug("Supabase satellite_grid_cache write skipped: %s", exc)
        return False


# =============================================================================
# 5. FastAPI Route Registration
# =============================================================================

def register_satellite_polygon_routes(app: FastAPI) -> None:
    """Register PRD-10 Pillar A polygon satellite grid endpoints on a FastAPI app."""

    @app.options("/api/v1/satellite/polygon-grid")
    async def options_satellite_polygon_grid(request: Request):
        return JSONResponse(status_code=200, content={"ok": True}, headers=strict_cors_headers(request))

    @app.post("/api/v1/satellite/polygon-grid")
    async def post_satellite_polygon_grid(request: Request):
        """
        Compute or return a 5-day cached clipped farm-polygon Sentinel-2 L2A grid.

        Body:
          {
            "polygon": [[lat, lng], ...] | <GeoJSON Polygon / Feature / FeatureCollection>,
            "cell_size_m": 100.0,       # optional (default 100.0)
            "lookback_days": 45,        # optional (default 45, clamped 15..90)
            "max_cells": 64,            # optional (default 64, clamped 1..256)
            "apiary_id": "...",         # optional UUID for Supabase cache tagging
            "force_refresh": false      # optional cache bypass
          }
        """
        cors = strict_cors_headers(request)
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)

        if not isinstance(body, dict) or body.get("polygon") is None:
            return JSONResponse(
                status_code=400,
                content={"error": "Request body must include a 'polygon' field"},
                headers=cors,
            )

        polygon_input = body["polygon"]
        raw_cell_size = body.get("cell_size_m", DEFAULT_CELL_SIZE_M)
        raw_lookback = body.get("lookback_days", DEFAULT_LOOKBACK_DAYS)
        raw_max_cells = body.get("max_cells", DEFAULT_MAX_CELLS)
        apiary_id = str(body.get("apiary_id") or "").strip() or None
        force_refresh = bool(body.get("force_refresh", False))

        try:
            if isinstance(raw_cell_size, bool) or isinstance(raw_lookback, bool) or isinstance(raw_max_cells, bool):
                raise ValueError("Grid parameters must be numeric")
            cell_size_m = float(raw_cell_size)
            if not math.isfinite(cell_size_m) or cell_size_m <= 0:
                raise ValueError("cell_size_m must be a positive finite number")
            lookback_f = float(raw_lookback)
            max_cells_f = float(raw_max_cells)
            if not math.isfinite(lookback_f) or not math.isfinite(max_cells_f):
                raise ValueError("lookback_days and max_cells must be finite integers")
            lookback_days = max(15, min(90, int(lookback_f)))
            max_cells = max(1, min(256, int(max_cells_f)))
            polygon_hash = compute_polygon_hash(polygon_input)
        except (TypeError, ValueError, OverflowError) as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        # Optional authenticated user for per-user Supabase cache sync;
        # reject invalid/forged Authorization headers with 401 while keeping public previews unauthenticated.
        auth_header = (request.headers.get("Authorization") or request.headers.get("authorization") or "").strip()
        user_id: Optional[str] = None
        if auth_header:
            if _verify_bearer_user is not _ORIG_VERIFY_BEARER_USER:
                auth_user = await _verify_bearer_user(request)
                if not isinstance(auth_user, dict) or not auth_user.get("id"):
                    return JSONResponse(
                        status_code=401,
                        content={"error": "Invalid or expired authorization token"},
                        headers=cors,
                    )
            else:
                auth_user, auth_err = await require_beeyield_user(request)
                if auth_err is not None or not isinstance(auth_user, dict) or not auth_user.get("id"):
                    return auth_err or JSONResponse(
                        status_code=401,
                        content={"error": "Invalid or expired authorization token"},
                        headers=cors,
                    )
            user_id = str(auth_user["id"]).strip()

        cache_key = f"{polygon_hash}:{round(cell_size_m, 1)}:{lookback_days}:{max_cells}"
        now_ts = time.time()

        if not force_refresh:
            mem_entry = _POLYGON_GRID_CACHE.get(cache_key)
            if mem_entry and (now_ts - mem_entry["ts"]) < POLYGON_GRID_CACHE_TTL_S:
                cached_resp = dict(mem_entry["data"])
                if (
                    "agronomic_summary" not in cached_resp
                    or not isinstance(cached_resp.get("agronomic_summary"), dict)
                    or "action_playbook" not in cached_resp["agronomic_summary"]
                ):
                    cached_resp["agronomic_summary"] = summarize_polygon_grid_agronomy(cached_resp)
                cached_resp["cache"] = {
                    **mem_entry["data"].get("cache", {}),
                    "hit": True,
                    "layer": "memory",
                }
                return JSONResponse(content=cached_resp, headers=cors)

            sb_cached = _read_supabase_grid_cache(
                user_id,
                polygon_hash,
                cell_size_m=cell_size_m,
                lookback_days=lookback_days,
                max_cells=max_cells,
            )
            if sb_cached is not None:
                if (
                    "agronomic_summary" not in sb_cached
                    or not isinstance(sb_cached.get("agronomic_summary"), dict)
                    or "action_playbook" not in sb_cached["agronomic_summary"]
                ):
                    sb_cached["agronomic_summary"] = summarize_polygon_grid_agronomy(sb_cached)
                if len(_POLYGON_GRID_CACHE) > 250:
                    _POLYGON_GRID_CACHE.clear()
                _POLYGON_GRID_CACHE[cache_key] = {"ts": now_ts, "data": sb_cached}
                return JSONResponse(content=sb_cached, headers=cors)

        try:
            result = analyze_polygon_satellite_grid(
                polygon_coords=polygon_input,
                cell_size_m=cell_size_m,
                lookback_days=lookback_days,
                max_cells=max_cells,
            )
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        if result.get("spectral_status") != "offline_unavailable":
            if len(_POLYGON_GRID_CACHE) > 250:
                _POLYGON_GRID_CACHE.clear()
            _POLYGON_GRID_CACHE[cache_key] = {"ts": now_ts, "data": result}

            if user_id:
                _write_supabase_grid_cache(user_id=user_id, apiary_id=apiary_id, payload=result)

        return JSONResponse(content=result, headers=cors)


__all__ = [
    "CLOUD_OCCLUSION_THRESHOLD_PCT",
    "DEFAULT_CELL_SIZE_M",
    "DEFAULT_LOOKBACK_DAYS",
    "DEFAULT_MAX_CELLS",
    "ELEMENT84_STAC_SEARCH_URL",
    "METERS_PER_DEG_LAT",
    "POLYGON_GRID_CACHE_TTL_S",
    "_POLYGON_GRID_CACHE",
    "analyze_polygon_satellite_grid",
    "build_clipped_polygon_grid",
    "compute_polygon_hash",
    "compute_spectral_indices",
    "evaluate_bloom_delta",
    "evaluate_drought_stress",
    "fetch_element84_stac_scenes",
    "normalize_polygon_coords",
    "point_in_polygon",
    "polygon_area_m2",
    "register_satellite_polygon_routes",
    "summarize_polygon_grid_agronomy",
]
