"""
Spatial Optimization Engine for Precision Pollination (PRD-10 / BV-GEO-v4.0)
===========================================================================
Genuine data-driven spatial optimizer replacing legacy flat-degree and synthetic
sine-wave heuristics with:
- True local metric tangent-plane projection using cos(lat) longitude scaling
  (111320 * cos(lat_rad) m/deg) and exact Haversine great-circle distances.
- Hard exclusion masking (water, steep_slope, frost_pocket, spray_buffer, and
  strict slope_pct <= 18% enforcement).
- 4-factor Multi-Criteria Evaluation (MCE) pad suitability (0-100):
    * 40% satellite forage/bloom (honest 0.5 neutral baseline when absent)
    * 25% wind/microclimate shelter (wind, ambient temp, VPD, exposure)
    * 20% topography/solar aspect (mid-slope + ESE/SE bonus, valley frost penalty)
    * 15% water (<= 400 m) + road (<= 60 m) proximity
- Anisotropic wind & odor-plume visitation decay V(d) = exp(-d_aniso / lambda_eff)
  with Nemhauser-Wolsey monotone submodular greedy pad placement eliminating
  inner-field cold spots.
- Optimal hive entrance bearing balancing downwind shelter and ESE/SE (125 deg)
  morning solar warming.
- 3 km inter-apiary carrying capacity assessment (healthy | caution | overstocked).
- Grade-A IoT hive-to-pad assignment with strict No-IoT honesty.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple, Union

from pydantic import BaseModel, Field

try:
    from shapely.geometry import shape as _shapely_shape
except ImportError:  # pragma: no cover - pure-Python metric geometry handles all ops
    _shapely_shape = None


# ---------------------------------------------------------------------------
# Geodesic & Metric Projection Constants
# ---------------------------------------------------------------------------

EARTH_RADIUS_KM = 6371.0088
METERS_PER_DEG_LAT = 111320.0
SOLAR_OPTIMAL_ENTRANCE_DEG = 125.0  # ESE / SE morning sun warming optimum
DEFAULT_MAX_SLOPE_PCT = 18.0
DEFAULT_WATER_IDEAL_M = 400.0
DEFAULT_ROAD_IDEAL_M = 60.0
DEFAULT_CARRYING_CAPACITY_RADIUS_KM = 3.0
DEFAULT_MAX_RECOMMENDED_HIVES_3KM = 80
COLD_SPOT_SATURATION_THRESHOLD = 0.35

GRADE_A_MIN_BEE_FRAMES = 8.0
GRADE_A_MIN_BROOD_FRAMES = 4.0
GRADE_A_MIN_HEALTH_SCORE = 78.0

_COMPASS_16 = (
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
)

_EXCLUSION_TYPE_ALIASES = {
    "water": "water",
    "water_body": "water",
    "pond": "water",
    "river": "water",
    "wetland": "water",
    "steep_slope": "steep_slope",
    "steep": "steep_slope",
    "slope": "steep_slope",
    "frost_pocket": "frost_pocket",
    "frost": "frost_pocket",
    "cold_air_drainage": "frost_pocket",
    "spray_buffer": "spray_buffer",
    "pesticide_buffer": "spray_buffer",
    "spray": "spray_buffer",
}


# ---------------------------------------------------------------------------
# Geodesic & Projection Utilities
# ---------------------------------------------------------------------------


def _clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute exact great-circle Haversine distance in kilometers."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)

    sin_dphi = math.sin(dphi / 2.0)
    sin_dlam = math.sin(dlambda / 2.0)
    a = sin_dphi * sin_dphi + math.cos(phi1) * math.cos(phi2) * sin_dlam * sin_dlam
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_KM * c


class LocalMetricProjection:
    """
    Local tangent-plane metric projection anchored at (ref_lat, ref_lng).

    Uses true cos(lat) longitude scaling:
        meters_per_deg_lat = 111320.0
        meters_per_deg_lng = 111320.0 * cos(radians(ref_lat))
    """

    def __init__(self, ref_lat: float, ref_lng: float) -> None:
        self.ref_lat = float(ref_lat)
        self.ref_lng = float(ref_lng)
        self.meters_per_deg_lat = METERS_PER_DEG_LAT
        cos_lat = max(1e-6, math.cos(math.radians(self.ref_lat)))
        self.meters_per_deg_lng = METERS_PER_DEG_LAT * cos_lat

    def to_xy(self, lat: float, lng: float) -> Tuple[float, float]:
        """Project (lat, lng) to local metric (east_m, north_m)."""
        x_m = (lng - self.ref_lng) * self.meters_per_deg_lng
        y_m = (lat - self.ref_lat) * self.meters_per_deg_lat
        return x_m, y_m

    def to_latlng(self, x_m: float, y_m: float) -> Tuple[float, float]:
        """Unproject local metric (east_m, north_m) back to (lat, lng)."""
        lat = self.ref_lat + (y_m / self.meters_per_deg_lat)
        lng = self.ref_lng + (x_m / self.meters_per_deg_lng)
        return lat, lng

    def distance_m(self, lat1: float, lng1: float, lat2: float, lng2: float) -> float:
        """Metric Euclidean distance in meters within the local tangent plane."""
        x1, y1 = self.to_xy(lat1, lng1)
        x2, y2 = self.to_xy(lat2, lng2)
        return math.hypot(x2 - x1, y2 - y1)


def bearing_to_compass(bearing_deg: float) -> str:
    """Convert azimuth degrees [0, 360) to 16-point compass label."""
    norm = bearing_deg % 360.0
    idx = int((norm + 11.25) // 22.5) % 16
    return _COMPASS_16[idx]


def compute_optimal_entrance_bearing(
    wind_kmh: Optional[float],
    wind_from_deg: Optional[float],
    solar_target_deg: float = SOLAR_OPTIMAL_ENTRANCE_DEG,
) -> float:
    """
    Compute optimal hive entrance azimuth (degrees clockwise from true North)
    balancing ESE/SE morning solar warming (default 125 deg) with downwind shelter.

    - In calm conditions (wind_kmh <= 3 or missing wind direction), returns 125.0 deg.
    - As wind intensifies, blends the solar unit vector with the downwind shelter
      vector ((wind_from_deg + 180) % 360) up to 70% shelter weight.
    """
    solar_norm = solar_target_deg % 360.0
    if wind_kmh is None or wind_from_deg is None or wind_kmh <= 3.0:
        return round(solar_norm, 1)

    downwind_deg = (wind_from_deg + 180.0) % 360.0
    w_wind = _clamp((wind_kmh - 3.0) / 27.0, 0.0, 0.70)
    w_solar = 1.0 - w_wind

    sx = math.sin(math.radians(solar_norm))
    sy = math.cos(math.radians(solar_norm))
    dx = math.sin(math.radians(downwind_deg))
    dy = math.cos(math.radians(downwind_deg))

    vx = w_solar * sx + w_wind * dx
    vy = w_solar * sy + w_wind * dy

    # Guard exact antipodal cancellation when w_wind == 0.5 and downwind opposes solar.
    if math.hypot(vx, vy) < 1e-6:
        biased_downwind = (downwind_deg + 5.0) % 360.0
        vx = math.sin(math.radians(biased_downwind))
        vy = math.cos(math.radians(biased_downwind))

    bearing = (math.degrees(math.atan2(vx, vy)) + 360.0) % 360.0
    return round(bearing, 1)


# ---------------------------------------------------------------------------
# Pure-Python Local Metric Polygon Engine (with optional Shapely repair)
# ---------------------------------------------------------------------------


def _ensure_closed_ring(ring: Sequence[Tuple[float, float]]) -> List[Tuple[float, float]]:
    pts = [(float(p[0]), float(p[1])) for p in ring]
    if len(pts) >= 3 and pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts


def _point_to_segment_distance_sq(
    px: float,
    py: float,
    x1: float,
    y1: float,
    x2: float,
    y2: float,
) -> float:
    dx = x2 - x1
    dy = y2 - y1
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq <= 1e-18:
        return (px - x1) ** 2 + (py - y1) ** 2
    t = ((px - x1) * dx + (py - y1) * dy) / seg_len_sq
    t = _clamp(t, 0.0, 1.0)
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return (px - proj_x) ** 2 + (py - proj_y) ** 2


def _point_on_ring_boundary(
    px: float,
    py: float,
    ring: Sequence[Tuple[float, float]],
    eps: float = 1e-7,
) -> bool:
    eps_sq = eps * eps
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if _point_to_segment_distance_sq(px, py, x1, y1, x2, y2) <= eps_sq:
            return True
    return False


def _point_in_ring(px: float, py: float, ring: Sequence[Tuple[float, float]]) -> bool:
    """Ray-casting point-in-ring test (strictly interior unless checked separately)."""
    inside = False
    n = len(ring)
    if n < 4:
        return False
    for i in range(n - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        intersects = ((y1 > py) != (y2 > py)) and (
            px < (x2 - x1) * (py - y1) / ((y2 - y1) + 1e-30) + x1
        )
        if intersects:
            inside = not inside
    return inside


def _ring_signed_area_and_centroid(
    ring: Sequence[Tuple[float, float]],
) -> Tuple[float, float, float]:
    """Return (signed_area, cx, cy) using the Shoelace formula."""
    if len(ring) < 4:
        return 0.0, 0.0, 0.0
    double_area = 0.0
    cx_acc = 0.0
    cy_acc = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        cross = x1 * y2 - x2 * y1
        double_area += cross
        cx_acc += (x1 + x2) * cross
        cy_acc += (y1 + y2) * cross
    area = 0.5 * double_area
    if abs(area) < 1e-12:
        xs = [p[0] for p in ring[:-1]]
        ys = [p[1] for p in ring[:-1]]
        return 0.0, sum(xs) / max(1, len(xs)), sum(ys) / max(1, len(ys))
    factor = 1.0 / (6.0 * area)
    return area, cx_acc * factor, cy_acc * factor


class _MetricPolygon:
    """Single polygon (exterior + optional holes) in local metric coordinates."""

    def __init__(
        self,
        exterior: Sequence[Tuple[float, float]],
        holes: Optional[Sequence[Sequence[Tuple[float, float]]]] = None,
    ) -> None:
        self.exterior = _ensure_closed_ring(exterior)
        self.holes = [_ensure_closed_ring(h) for h in (holes or []) if len(h) >= 3]
        xs = [p[0] for p in self.exterior]
        ys = [p[1] for p in self.exterior]
        self.bounds = (min(xs), min(ys), max(xs), max(ys))

    def _in_bbox(self, x: float, y: float, pad: float = 0.0) -> bool:
        minx, miny, maxx, maxy = self.bounds
        return (minx - pad) <= x <= (maxx + pad) and (miny - pad) <= y <= (maxy + pad)

    def contains(self, x: float, y: float) -> bool:
        """True if point lies strictly inside polygon (excluding holes)."""
        if not self._in_bbox(x, y):
            return False
        if not _point_in_ring(x, y, self.exterior):
            return False
        for hole in self.holes:
            if _point_in_ring(x, y, hole) or _point_on_ring_boundary(x, y, hole):
                return False
        return True

    def covers(self, x: float, y: float, margin_m: float = 1e-6) -> bool:
        """True if point is inside OR on/within margin_m of polygon boundary."""
        if not self._in_bbox(x, y, pad=margin_m):
            return False
        on_ext = _point_on_ring_boundary(x, y, self.exterior, eps=margin_m)
        if not (on_ext or _point_in_ring(x, y, self.exterior)):
            return False
        for hole in self.holes:
            if _point_in_ring(x, y, hole) and not _point_on_ring_boundary(
                x, y, hole, eps=margin_m
            ):
                return False
        return True

    def distance_to_boundary_m(self, x: float, y: float) -> float:
        min_sq = float("inf")
        for ring in [self.exterior, *self.holes]:
            for i in range(len(ring) - 1):
                x1, y1 = ring[i]
                x2, y2 = ring[i + 1]
                d_sq = _point_to_segment_distance_sq(x, y, x1, y1, x2, y2)
                if d_sq < min_sq:
                    min_sq = d_sq
        return math.sqrt(min_sq) if math.isfinite(min_sq) else 0.0

    def area_m2(self) -> float:
        ext_area, _, _ = _ring_signed_area_and_centroid(self.exterior)
        hole_area = sum(abs(_ring_signed_area_and_centroid(h)[0]) for h in self.holes)
        return max(0.0, abs(ext_area) - hole_area)

    def centroid_xy(self) -> Tuple[float, float]:
        ext_area, cx, cy = _ring_signed_area_and_centroid(self.exterior)
        if not self.holes or abs(ext_area) < 1e-9:
            return cx, cy
        total_w = abs(ext_area)
        wx = total_w * cx
        wy = total_w * cy
        for hole in self.holes:
            h_area, hcx, hcy = _ring_signed_area_and_centroid(hole)
            hw = abs(h_area)
            total_w -= hw
            wx -= hw * hcx
            wy -= hw * hcy
        if total_w <= 1e-9:
            return cx, cy
        return wx / total_w, wy / total_w


class _MetricMultiPolygon:
    """Collection of one or more metric polygons."""

    def __init__(self, polygons: Sequence[_MetricPolygon]) -> None:
        self.polygons = list(polygons)
        minx = min(p.bounds[0] for p in self.polygons)
        miny = min(p.bounds[1] for p in self.polygons)
        maxx = max(p.bounds[2] for p in self.polygons)
        maxy = max(p.bounds[3] for p in self.polygons)
        self.bounds = (minx, miny, maxx, maxy)

    def contains(self, x: float, y: float) -> bool:
        return any(p.contains(x, y) for p in self.polygons)

    def covers(self, x: float, y: float, margin_m: float = 1e-6) -> bool:
        return any(p.covers(x, y, margin_m=margin_m) for p in self.polygons)

    def distance_to_boundary_m(self, x: float, y: float) -> float:
        return min(p.distance_to_boundary_m(x, y) for p in self.polygons)

    def area_m2(self) -> float:
        return sum(p.area_m2() for p in self.polygons)

    def centroid_xy(self) -> Tuple[float, float]:
        total_area = 0.0
        wx = 0.0
        wy = 0.0
        for p in self.polygons:
            a = p.area_m2()
            cx, cy = p.centroid_xy()
            total_area += a
            wx += a * cx
            wy += a * cy
        if total_area <= 1e-9:
            return self.polygons[0].centroid_xy()
        return wx / total_area, wy / total_area


def _extract_polygon_rings_from_geometry(
    geometry: Dict[str, Any],
) -> List[Tuple[List[Tuple[float, float]], List[List[Tuple[float, float]]]]]:
    """
    Extract polygon rings as lists of (lng, lat) tuples from a GeoJSON Polygon
    or MultiPolygon geometry. Optionally repairs invalid rings when shapely is installed.
    """
    if not isinstance(geometry, dict):
        return []

    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    if gtype not in ("Polygon", "MultiPolygon") or not coords:
        return []

    # Optional self-intersection repair when shapely is present in the runtime.
    if _shapely_shape is not None:
        try:
            shp = _shapely_shape(geometry)
            if not shp.is_valid:
                repaired = shp.buffer(0)
                if not repaired.is_empty:
                    geom_dict = repaired.__geo_interface__
                    gtype = geom_dict.get("type", gtype)
                    coords = geom_dict.get("coordinates", coords)
        except Exception:
            pass

    polygons_lnglat: List[
        Tuple[List[Tuple[float, float]], List[List[Tuple[float, float]]]]
    ] = []
    raw_polys = [coords] if gtype == "Polygon" else list(coords)
    for poly in raw_polys:
        if not poly or not poly[0] or len(poly[0]) < 3:
            continue
        exterior = [(float(pt[0]), float(pt[1])) for pt in poly[0]]
        holes = [
            [(float(pt[0]), float(pt[1])) for pt in ring]
            for ring in poly[1:]
            if len(ring) >= 3
        ]
        polygons_lnglat.append((exterior, holes))
    return polygons_lnglat


def _extract_orchard_rings(
    orchard_geojson: Dict[str, Any],
) -> List[Tuple[List[Tuple[float, float]], List[List[Tuple[float, float]]]]]:
    """Parse FeatureCollection, Feature, or raw Polygon/MultiPolygon GeoJSON."""
    if not isinstance(orchard_geojson, dict):
        return []

    gtype = orchard_geojson.get("type")
    if gtype in ("Polygon", "MultiPolygon"):
        return _extract_polygon_rings_from_geometry(orchard_geojson)

    if gtype == "Feature":
        return _extract_polygon_rings_from_geometry(orchard_geojson.get("geometry") or {})

    features = orchard_geojson.get("features")
    if not isinstance(features, list) or not features:
        return []

    for feature in features:
        if not isinstance(feature, dict):
            continue
        geom = feature.get("geometry")
        if isinstance(geom, dict) and geom.get("type") in ("Polygon", "MultiPolygon"):
            rings = _extract_polygon_rings_from_geometry(geom)
            if rings:
                return rings
    return []


def _project_rings_to_multipolygon(
    rings_lnglat: Sequence[
        Tuple[List[Tuple[float, float]], List[List[Tuple[float, float]]]]
    ],
    proj: LocalMetricProjection,
) -> Optional[_MetricMultiPolygon]:
    metric_polys: List[_MetricPolygon] = []
    for exterior, holes in rings_lnglat:
        ext_xy = [proj.to_xy(lat, lng) for lng, lat in exterior]
        holes_xy = [[proj.to_xy(lat, lng) for lng, lat in h] for h in holes]
        if len(ext_xy) >= 3:
            metric_polys.append(_MetricPolygon(ext_xy, holes_xy))
    if not metric_polys:
        return None
    return _MetricMultiPolygon(metric_polys)


def _compute_ref_lat_lng(
    rings_lnglat: Sequence[
        Tuple[List[Tuple[float, float]], List[List[Tuple[float, float]]]]
    ],
) -> Tuple[float, float]:
    """Compute reference (lat, lng) from exterior vertices for projection anchor."""
    lats: List[float] = []
    lngs: List[float] = []
    for exterior, _ in rings_lnglat:
        pts = exterior[:-1] if len(exterior) > 3 and exterior[0] == exterior[-1] else exterior
        for lng, lat in pts:
            lngs.append(lng)
            lats.append(lat)
    if not lats:
        return 0.0, 0.0
    return sum(lats) / len(lats), sum(lngs) / len(lngs)


def _parse_geo_points(raw_points: Optional[Sequence[Any]]) -> List[Tuple[float, float]]:
    """
    Normalize water_points / road_points into a list of (lat, lng) tuples.
    Supports {lat, lng}, GeoJSON Point / Feature / LineString, or [lng, lat] pairs.
    """
    if not raw_points:
        return []
    result: List[Tuple[float, float]] = []
    for item in raw_points:
        if isinstance(item, BaseModel):
            item = item.model_dump()
        if isinstance(item, dict):
            if "lat" in item and "lng" in item:
                result.append((float(item["lat"]), float(item["lng"])))
            elif "lat" in item and "lon" in item:
                result.append((float(item["lat"]), float(item["lon"])))
            elif item.get("type") == "Feature":
                geom = item.get("geometry") or {}
                result.extend(_parse_geo_points([geom]))
            elif item.get("type") == "Point":
                coords = item.get("coordinates") or []
                if len(coords) >= 2:
                    result.append((float(coords[1]), float(coords[0])))
            elif item.get("type") == "LineString":
                for c in item.get("coordinates") or []:
                    if len(c) >= 2:
                        result.append((float(c[1]), float(c[0])))
            elif item.get("type") == "MultiPoint":
                for c in item.get("coordinates") or []:
                    if len(c) >= 2:
                        result.append((float(c[1]), float(c[0])))
        elif isinstance(item, (list, tuple)) and len(item) >= 2:
            # GeoJSON coordinate convention [lng, lat]
            result.append((float(item[1]), float(item[0])))
    return result


def _normalize_exclusion_type(raw_type: Optional[str]) -> str:
    if not raw_type:
        return "exclusion"
    key = str(raw_type).strip().lower().replace("-", "_").replace(" ", "_")
    return _EXCLUSION_TYPE_ALIASES.get(key, key)


def _parse_exclusion_polygons(
    raw_exclusions: Optional[Sequence[Any]],
    proj: LocalMetricProjection,
) -> List[Tuple[str, _MetricMultiPolygon]]:
    """
    Parse exclusion_polygons into (normalized_type, _MetricMultiPolygon) pairs.
    Accepts GeoJSON Features, dicts with {type, geometry}, raw Polygon dicts with
    exclusion_type/properties, or ExclusionPolygonInput models.
    """
    if not raw_exclusions:
        return []

    parsed: List[Tuple[str, _MetricMultiPolygon]] = []
    for item in raw_exclusions:
        if isinstance(item, BaseModel):
            item = item.model_dump()
        if not isinstance(item, dict):
            continue

        item_type = item.get("type")

        # Expand nested FeatureCollection inside exclusion_polygons
        if item_type == "FeatureCollection" and isinstance(item.get("features"), list):
            parsed.extend(_parse_exclusion_polygons(item["features"], proj))
            continue

        props = item.get("properties") if isinstance(item.get("properties"), dict) else {}

        # Determine exclusion semantic type
        raw_ex_type = (
            item.get("exclusion_type")
            or props.get("type")
            or props.get("exclusion_type")
            or props.get("category")
            or item.get("category")
            or (
                item_type
                if isinstance(item_type, str)
                and item_type not in ("Feature", "FeatureCollection", "Polygon", "MultiPolygon")
                else None
            )
        )
        ex_type = _normalize_exclusion_type(raw_ex_type)

        # Extract geometry dict
        geometry: Optional[Dict[str, Any]] = None
        if isinstance(item.get("geometry"), dict):
            geometry = item["geometry"]
        elif isinstance(item.get("polygon"), dict):
            geometry = item["polygon"]
        elif isinstance(item.get("geojson"), dict):
            g = item["geojson"]
            geometry = g.get("geometry") if g.get("type") == "Feature" else g
        elif item_type in ("Polygon", "MultiPolygon"):
            geometry = item
        elif "coordinates" in item and isinstance(item["coordinates"], list):
            # Shorthand {"type": "water", "coordinates": [[[lng, lat], ...]]}
            coords = item["coordinates"]
            inferred_geom_type = (
                "MultiPolygon"
                if coords
                and isinstance(coords[0], list)
                and coords[0]
                and isinstance(coords[0][0], list)
                and coords[0][0]
                and isinstance(coords[0][0][0], list)
                else "Polygon"
            )
            geometry = {"type": inferred_geom_type, "coordinates": coords}

        if not geometry:
            continue

        rings = _extract_polygon_rings_from_geometry(geometry)
        if not rings:
            continue
        mp = _project_rings_to_multipolygon(rings, proj)
        if mp is not None:
            parsed.append((ex_type, mp))

    return parsed


# ---------------------------------------------------------------------------
# Public Pydantic Schemas (Backwards-Compatible + PRD-10 v4.0)
# ---------------------------------------------------------------------------


class OptimizerConfig(BaseModel):
    """Configuration for SpatialOptimizer (v3 backwards-compatible + v4 defaults)."""

    bee_flight_radius_km: float = 1.5
    ahp_weights: Dict[str, float] = Field(
        default_factory=lambda: {"bloom": 0.5, "roads": 0.3, "water": 0.2}
    )
    bloom_intensity: float = 1.0
    forage_condition: float = 1.0
    max_slope_pct: float = DEFAULT_MAX_SLOPE_PCT
    min_pad_spacing_m: float = 50.0
    water_ideal_distance_m: float = DEFAULT_WATER_IDEAL_M
    road_ideal_distance_m: float = DEFAULT_ROAD_IDEAL_M
    carrying_capacity_radius_km: float = DEFAULT_CARRYING_CAPACITY_RADIUS_KM
    carrying_capacity_max_hives_3km: int = DEFAULT_MAX_RECOMMENDED_HIVES_3KM
    solar_optimal_bearing_deg: float = SOLAR_OPTIMAL_ENTRANCE_DEG


class PlacementResult(BaseModel):
    """Backwards-compatible placement result returned by optimize_placement(...)."""

    lat: float
    lng: float
    score: float
    coverage_radius_km: float
    metadata: Dict[str, Any]


class SatelliteCell(BaseModel):
    """Observed multispectral satellite cell (no synthetic fabrication)."""

    lat: float
    lng: float
    ndvi: Optional[float] = None
    evi: Optional[float] = None
    ndmi: Optional[float] = None
    bloom_probability: Optional[float] = None


class TopographyContext(BaseModel):
    """Terrain/DEM summary (field-wide or point-referenced when lat/lng supplied)."""

    lat: Optional[float] = None
    lng: Optional[float] = None
    elevation_m: Optional[float] = None
    slope_pct: Optional[float] = None
    aspect_deg: Optional[float] = None
    landform: Optional[str] = None
    wind_exposure_multiplier: Optional[float] = None


class NeighborApiary(BaseModel):
    """Neighboring apiary used for 3 km carrying capacity assessment."""

    name: str
    lat: float
    lng: float
    hive_count: int = Field(..., ge=0)


class HiveUnit(BaseModel):
    """Individual colony unit for Grade-A IoT hive-to-pad assignment."""

    hive_id: str
    hive_name: str
    bee_frames: float = Field(..., ge=0.0)
    brood_frames: float = Field(..., ge=0.0)
    health_score: float = Field(..., ge=0.0, le=100.0)
    iot_synced: bool = False


class OptimizationRequestV4(BaseModel):
    """Structured input contract for SpatialOptimizer.optimize_placement_v4."""

    orchard_geojson: Dict[str, Any]
    hive_count: int = Field(..., gt=0)
    target_crop: str = "general"
    pad_count: Optional[int] = Field(default=None, gt=0)
    max_hives_per_pad: Optional[int] = Field(default=None, gt=0)
    bee_flight_radius_km: Optional[float] = Field(default=None, gt=0.0)
    satellite_cells: Optional[List[SatelliteCell]] = None
    topography: Optional[Union[TopographyContext, List[TopographyContext]]] = None
    exclusion_polygons: List[Dict[str, Any]] = Field(default_factory=list)
    wind_kmh: Optional[float] = Field(default=None, ge=0.0)
    wind_from_deg: Optional[float] = None
    ambient_temp_c: Optional[float] = None
    vpd_kpa: Optional[float] = Field(default=None, ge=0.0)
    water_points: List[Any] = Field(default_factory=list)
    road_points: List[Any] = Field(default_factory=list)
    neighbor_apiaries: List[NeighborApiary] = Field(default_factory=list)
    hive_units: List[HiveUnit] = Field(default_factory=list)
    carrying_capacity_max_hives_3km: Optional[int] = Field(default=None, gt=0)


class MCEBreakdown(BaseModel):
    """4-factor MCE suitability breakdown (each sub-score 0-100)."""

    forage_bloom: float
    wind_microclimate: float
    topography_solar: float
    water_road_proximity: float


class AssignedHive(BaseModel):
    """Colony assigned to a specific optimized pad."""

    hive_id: str
    hive_name: str
    bee_frames: float
    brood_frames: float
    health_score: float
    grade: Literal["A", "B", "C"]
    is_grade_a: bool
    iot_synced: bool
    strength_index: float


class PadPlacementV4(BaseModel):
    """Optimized apiary pad with MCE breakdown, wind bearing, and hive assignments."""

    pad_index: int
    lat: float
    lng: float
    suitability_score: float
    demand_score: float
    marginal_coverage_gain_pct: float
    hive_count: int
    coverage_radius_km: float
    effective_lambda_m: float
    entrance_bearing_deg: float
    entrance_compass: str
    mce_breakdown: MCEBreakdown
    assigned_hives: List[AssignedHive] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class NearbyApiarySummary(BaseModel):
    """Neighbor apiary falling inside the 3 km forage overlap zone."""

    name: str
    lat: float
    lng: float
    distance_km: float
    hive_count: int


class CarryingCapacityAssessment(BaseModel):
    """3 km inter-apiary carrying capacity status."""

    status: Literal["healthy", "caution", "overstocked"]
    radius_km: float = DEFAULT_CARRYING_CAPACITY_RADIUS_KM
    deployed_hives: int
    neighbor_hives_within_3km: int
    total_hives_3km: int
    max_recommended_hives_3km: int
    utilization_pct: float
    nearby_apiaries: List[NearbyApiarySummary] = Field(default_factory=list)
    advisory: str


class ExclusionSummary(BaseModel):
    """Audit summary of hard exclusion rules enforced during optimization."""

    polygon_count: int
    types_applied: List[str] = Field(default_factory=list)
    excluded_by_type: Dict[str, int] = Field(default_factory=dict)
    candidates_total: int
    candidates_excluded_polygon: int
    candidates_excluded_slope: int
    candidates_valid: int
    slope_threshold_pct: float = DEFAULT_MAX_SLOPE_PCT


class OptimizationResultV4(BaseModel):
    """Complete PRD-10 v4.0 spatial optimization response."""

    pads: List[PadPlacementV4]
    mean_saturation_pct: float
    cold_spot_pct: float
    carrying_capacity: CarryingCapacityAssessment
    exclusions_applied: ExclusionSummary
    entrance_bearing_deg: float
    iot_synced: bool
    metadata: Dict[str, Any] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# Internal Candidate Representation
# ---------------------------------------------------------------------------


class _ScoredCandidate:
    __slots__ = (
        "x_m",
        "y_m",
        "lat",
        "lng",
        "suitability_score",
        "forage_score",
        "microclimate_score",
        "topography_score",
        "proximity_score",
        "water_dist_m",
        "road_dist_m",
        "slope_pct",
    )

    def __init__(
        self,
        x_m: float,
        y_m: float,
        lat: float,
        lng: float,
        suitability_score: float,
        forage_score: float,
        microclimate_score: float,
        topography_score: float,
        proximity_score: float,
        water_dist_m: Optional[float],
        road_dist_m: Optional[float],
        slope_pct: Optional[float],
    ) -> None:
        self.x_m = x_m
        self.y_m = y_m
        self.lat = lat
        self.lng = lng
        self.suitability_score = suitability_score
        self.forage_score = forage_score
        self.microclimate_score = microclimate_score
        self.topography_score = topography_score
        self.proximity_score = proximity_score
        self.water_dist_m = water_dist_m
        self.road_dist_m = road_dist_m
        self.slope_pct = slope_pct


# ---------------------------------------------------------------------------
# SpatialOptimizer v4.0
# ---------------------------------------------------------------------------


class SpatialOptimizer:
    """
    Precision pollination spatial optimizer (BV-GEO-v4.0).

    - `optimize_placement_v4(...)` exposes the full PRD-10 Pillar B engine.
    - `optimize_placement(orchard_geojson, hive_count, target_crop)` maintains
      100% backwards compatibility with legacy callers while running on true
      cos(lat) metric projection and zero synthetic sine waves.
    """

    def __init__(self, config: Optional[OptimizerConfig] = None) -> None:
        self.config = config if config is not None else OptimizerConfig()

    @staticmethod
    def _clamp(value: float, minimum: float, maximum: float) -> float:
        return max(minimum, min(maximum, value))

    # ------------------------------------------------------------------
    # Satellite Forage / Bloom Factor (40% MCE Weight)
    # ------------------------------------------------------------------

    @staticmethod
    def _score_satellite_cell(cell: SatelliteCell) -> float:
        """Compute [0, 1] forage/bloom quality from real observed spectral bands."""
        weighted_sum = 0.0
        total_weight = 0.0

        if cell.bloom_probability is not None:
            weighted_sum += 0.50 * _clamp(cell.bloom_probability, 0.0, 1.0)
            total_weight += 0.50
        if cell.ndvi is not None:
            ndvi_norm = _clamp((cell.ndvi - 0.15) / 0.70, 0.0, 1.0)
            weighted_sum += 0.25 * ndvi_norm
            total_weight += 0.25
        if cell.evi is not None:
            evi_norm = _clamp((cell.evi - 0.10) / 0.60, 0.0, 1.0)
            weighted_sum += 0.15 * evi_norm
            total_weight += 0.15
        if cell.ndmi is not None:
            ndmi_norm = _clamp((cell.ndmi + 0.20) / 0.65, 0.0, 1.0)
            weighted_sum += 0.10 * ndmi_norm
            total_weight += 0.10

        if total_weight <= 1e-9:
            return 0.5
        return _clamp(weighted_sum / total_weight, 0.0, 1.0)

    def _forage_bloom_score(
        self,
        x_m: float,
        y_m: float,
        projected_sat_cells: Sequence[Tuple[float, float, float]],
    ) -> float:
        """
        IDW-interpolated satellite forage/bloom score in [0, 1].
        Returns honest neutral baseline 0.5 when no satellite cells are supplied.
        """
        if not projected_sat_cells:
            return 0.5

        num = 0.0
        den = 0.0
        for sx, sy, s_val in projected_sat_cells:
            d_sq = (x_m - sx) ** 2 + (y_m - sy) ** 2
            if d_sq < 1.0:
                return s_val
            w = 1.0 / d_sq
            num += w * s_val
            den += w
        return _clamp(num / den, 0.0, 1.0) if den > 0.0 else 0.5

    # ------------------------------------------------------------------
    # Topography & Solar Aspect Factor (20% MCE Weight)
    # ------------------------------------------------------------------

    @staticmethod
    def _resolve_local_topography(
        x_m: float,
        y_m: float,
        field_topo: Optional[TopographyContext],
        projected_topo_cells: Sequence[Tuple[float, float, TopographyContext]],
    ) -> Optional[TopographyContext]:
        """Resolve local topography via nearest/IDW point cells or field summary."""
        if not projected_topo_cells:
            return field_topo

        nearest_topo = projected_topo_cells[0][2]
        nearest_d_sq = float("inf")
        slope_num = 0.0
        slope_den = 0.0
        elev_num = 0.0
        elev_den = 0.0
        exp_num = 0.0
        exp_den = 0.0
        aspect_sin = 0.0
        aspect_cos = 0.0
        aspect_den = 0.0

        for tx, ty, topo in projected_topo_cells:
            d_sq = (x_m - tx) ** 2 + (y_m - ty) ** 2
            if d_sq < nearest_d_sq:
                nearest_d_sq = d_sq
                nearest_topo = topo
            w = 1.0 / max(1.0, d_sq)
            if topo.slope_pct is not None:
                slope_num += w * topo.slope_pct
                slope_den += w
            if topo.elevation_m is not None:
                elev_num += w * topo.elevation_m
                elev_den += w
            if topo.wind_exposure_multiplier is not None:
                exp_num += w * topo.wind_exposure_multiplier
                exp_den += w
            if topo.aspect_deg is not None:
                aspect_sin += w * math.sin(math.radians(topo.aspect_deg))
                aspect_cos += w * math.cos(math.radians(topo.aspect_deg))
                aspect_den += w

        aspect_interp: Optional[float] = None
        if aspect_den > 0.0 and math.hypot(aspect_sin, aspect_cos) > 1e-6:
            aspect_interp = (
                math.degrees(math.atan2(aspect_sin, aspect_cos)) + 360.0
            ) % 360.0

        return TopographyContext(
            elevation_m=(elev_num / elev_den) if elev_den > 0.0 else nearest_topo.elevation_m,
            slope_pct=(slope_num / slope_den) if slope_den > 0.0 else nearest_topo.slope_pct,
            aspect_deg=aspect_interp if aspect_interp is not None else nearest_topo.aspect_deg,
            landform=nearest_topo.landform,
            wind_exposure_multiplier=(
                (exp_num / exp_den)
                if exp_den > 0.0
                else nearest_topo.wind_exposure_multiplier
            ),
        )

    def _topography_solar_score(self, topo: Optional[TopographyContext]) -> float:
        """
        Score topography & solar aspect in [0, 1]:
        - Mid-slope thermal belt bonus
        - Valley / frost pocket strong penalty
        - ESE/SE (125 deg) morning solar warming bonus
        - Gentle walkable slope (2-8%) preferred; >18% hard-excluded upstream.
        """
        if topo is None:
            return 0.5

        # Landform score
        landform_key = (topo.landform or "").strip().lower().replace("-", "_").replace(" ", "_")
        if landform_key in ("mid_slope", "midslope", "gentle_slope", "bench", "terrace"):
            landform_score = 1.0
        elif landform_key in ("upper_slope", "footslope", "flat", "plain", "plateau"):
            landform_score = 0.72
        elif landform_key in ("ridge", "summit", "crest", "peak"):
            landform_score = 0.52
        elif landform_key in (
            "valley",
            "valley_floor",
            "depression",
            "basin",
            "frost_pocket",
            "hollow",
            "gully",
        ):
            landform_score = 0.18
        else:
            landform_score = 0.60

        # Solar aspect score peaking at ESE/SE (125 deg)
        if topo.aspect_deg is not None:
            delta = abs(((topo.aspect_deg - self.config.solar_optimal_bearing_deg + 180.0) % 360.0) - 180.0)
            aspect_score = 0.25 + 0.75 * ((1.0 + math.cos(math.radians(delta))) / 2.0)
        else:
            aspect_score = 0.50

        # Slope score (0-18% valid range)
        if topo.slope_pct is not None:
            s = max(0.0, topo.slope_pct)
            if 2.0 <= s <= 8.0:
                slope_score = 1.0
            elif s < 2.0:
                slope_score = 0.85 + 0.075 * s
            else:
                slope_score = _clamp(1.0 - (s - 8.0) / 16.0, 0.35, 1.0)
        else:
            slope_score = 0.60

        return _clamp(
            0.45 * landform_score + 0.35 * aspect_score + 0.20 * slope_score,
            0.0,
            1.0,
        )

    # ------------------------------------------------------------------
    # Wind & Microclimate Shelter Factor (25% MCE Weight)
    # ------------------------------------------------------------------

    def _wind_microclimate_score(
        self,
        x_m: float,
        y_m: float,
        wind_kmh: Optional[float],
        wind_from_deg: Optional[float],
        ambient_temp_c: Optional[float],
        vpd_kpa: Optional[float],
        topo: Optional[TopographyContext],
        downwind_span: Optional[Tuple[float, float, float, float]],
    ) -> float:
        """
        Score wind/microclimate shelter in [0, 1] using wind speed, topographic wind
        exposure multiplier, leeward canopy shelter, ambient temperature, and VPD.
        """
        exposure = (
            max(0.4, topo.wind_exposure_multiplier)
            if topo is not None and topo.wind_exposure_multiplier is not None
            else 1.0
        )

        # Wind component
        if wind_kmh is not None:
            canopy_shelter = 1.0
            if wind_kmh > 2.0 and wind_from_deg is not None and downwind_span is not None:
                ux_down, uy_down, proj_min, proj_max = downwind_span
                span = max(1.0, proj_max - proj_min)
                # Position along downwind axis: 0 = windward edge, 1 = leeward edge
                pos_rel = _clamp(((x_m * ux_down + y_m * uy_down) - proj_min) / span, 0.0, 1.0)
                # Leeward interior (pos_rel 0.35..0.95) enjoys up to 22% canopy windbreak shelter
                canopy_shelter = 1.0 - 0.22 * _clamp(pos_rel, 0.0, 1.0)

            eff_wind = wind_kmh * exposure * canopy_shelter
            wind_score = _clamp(1.0 - max(0.0, eff_wind - 6.0) / 28.0, 0.05, 1.0)
        else:
            # Neutral baseline modulated only if explicit exposure multiplier supplied
            if topo is not None and topo.wind_exposure_multiplier is not None:
                wind_score = _clamp(0.70 / exposure, 0.20, 0.95)
            else:
                wind_score = 0.50

        # Ambient temperature component (optimal foraging 18-30 C)
        if ambient_temp_c is not None:
            if 18.0 <= ambient_temp_c <= 30.0:
                temp_score = 1.0
            elif ambient_temp_c < 18.0:
                temp_score = _clamp((ambient_temp_c - 8.0) / 10.0, 0.05, 1.0)
            else:
                temp_score = _clamp(1.0 - (ambient_temp_c - 30.0) / 12.0, 0.10, 1.0)
        else:
            temp_score = 0.50

        # Vapor pressure deficit component (optimal nectar & flight 0.5-1.5 kPa)
        if vpd_kpa is not None:
            if 0.5 <= vpd_kpa <= 1.5:
                vpd_score = 1.0
            elif vpd_kpa < 0.5:
                vpd_score = _clamp(0.60 + 0.80 * vpd_kpa, 0.50, 1.0)
            else:
                vpd_score = _clamp(1.0 - (vpd_kpa - 1.5) / 2.5, 0.15, 1.0)
        else:
            vpd_score = 0.50

        return _clamp(0.50 * wind_score + 0.30 * temp_score + 0.20 * vpd_score, 0.0, 1.0)

    # ------------------------------------------------------------------
    # Water (<=400m) + Road (<=60m) Proximity Factor (15% MCE Weight)
    # ------------------------------------------------------------------

    def _proximity_score(
        self,
        x_m: float,
        y_m: float,
        water_xy: Sequence[Tuple[float, float]],
        road_xy: Sequence[Tuple[float, float]],
    ) -> Tuple[float, Optional[float], Optional[float]]:
        """
        Score proximity to clean water (<=400m ideal) and truck-accessible farm roads
        (<=60m ideal) in true metric meters.
        """
        water_dist_m: Optional[float] = None
        if water_xy:
            water_dist_m = min(math.hypot(x_m - wx, y_m - wy) for wx, wy in water_xy)
            limit_w = self.config.water_ideal_distance_m
            if water_dist_m <= limit_w:
                water_score = 1.0 - 0.15 * (water_dist_m / max(1.0, limit_w))
            else:
                water_score = 0.85 * math.exp(-(water_dist_m - limit_w) / max(1.0, limit_w))
        else:
            water_score = 0.50

        road_dist_m: Optional[float] = None
        if road_xy:
            road_dist_m = min(math.hypot(x_m - rx, y_m - ry) for rx, ry in road_xy)
            limit_r = self.config.road_ideal_distance_m
            if road_dist_m <= limit_r:
                road_score = 1.0 - 0.15 * (road_dist_m / max(1.0, limit_r))
            else:
                road_score = 0.85 * math.exp(-(road_dist_m - limit_r) / max(1.0, limit_r * 2.0))
        else:
            road_score = 0.50

        combined = _clamp(0.50 * water_score + 0.50 * road_score, 0.0, 1.0)
        return combined, water_dist_m, road_dist_m

    # ------------------------------------------------------------------
    # Anisotropic Wind & Odor-Plume Visitation Decay
    # ------------------------------------------------------------------

    @staticmethod
    def _effective_lambda_m(
        flight_radius_km: float,
        wind_kmh: Optional[float],
        ambient_temp_c: Optional[float],
        wind_exposure_multiplier: float = 1.0,
    ) -> float:
        """
        Compute effective pollination decay length scale lambda_eff (meters).
        At d = 3 * lambda_base = flight_radius_m, V(d) = exp(-3) ~ 0.05.
        """
        lambda_base = max(120.0, (flight_radius_km * 1000.0) / 3.0)

        wind_factor = 1.0
        if wind_kmh is not None:
            eff_wind = wind_kmh * max(0.5, wind_exposure_multiplier)
            wind_factor = _clamp(1.0 - max(0.0, eff_wind - 10.0) / 45.0, 0.40, 1.0)

        temp_factor = 1.0
        if ambient_temp_c is not None:
            if ambient_temp_c < 18.0:
                temp_factor = _clamp(0.45 + 0.55 * ((ambient_temp_c - 10.0) / 8.0), 0.40, 1.0)
            elif ambient_temp_c > 30.0:
                temp_factor = _clamp(1.0 - (ambient_temp_c - 30.0) / 18.0, 0.45, 1.0)

        return max(80.0, lambda_base * wind_factor * temp_factor)

    @staticmethod
    def _anisotropic_visitation(
        pad_x: float,
        pad_y: float,
        target_x: float,
        target_y: float,
        lambda_eff_m: float,
        wind_kmh: Optional[float],
        wind_from_deg: Optional[float],
    ) -> float:
        """
        Anisotropic wind & odor-plume visitation decay:
            V(d) = exp(-d_aniso / lambda_eff)

        Floral odor plumes drift downwind from upwind blossoms into the hive pad,
        driving stronger upwind foraging flights (outbound empty, return loaded with
        tailwind). Thus d_aniso is shorter in the upwind direction and longer in the
        downwind direction when wind blows. Under calm/missing wind, d_aniso == d.
        """
        dx = target_x - pad_x
        dy = target_y - pad_y
        if dx == 0.0 and dy == 0.0:
            return 1.0

        if wind_kmh is None or wind_from_deg is None or wind_kmh <= 1.0:
            d_aniso = math.hypot(dx, dy)
        else:
            # Upwind unit vector points toward wind_from_deg
            up_rad = math.radians(wind_from_deg % 360.0)
            ux_up = math.sin(up_rad)
            uy_up = math.cos(up_rad)

            d_parallel = dx * ux_up + dy * uy_up
            d_perp = abs(dx * (-uy_up) + dy * ux_up)

            alpha = _clamp((wind_kmh / 30.0) * 0.45, 0.0, 0.45)
            scale_parallel = (1.0 - alpha) if d_parallel >= 0.0 else (1.0 + alpha)
            scale_perp = 1.0 + 0.15 * alpha

            d_aniso = math.hypot(d_parallel * scale_parallel, d_perp * scale_perp)

        return math.exp(-d_aniso / max(1.0, lambda_eff_m))

    # ------------------------------------------------------------------
    # 3 km Inter-Apiary Carrying Capacity Assessment
    # ------------------------------------------------------------------

    def _assess_carrying_capacity(
        self,
        orchard_lat: float,
        orchard_lng: float,
        deployed_hives: int,
        neighbor_apiaries: Sequence[NeighborApiary],
        max_recommended_override: Optional[int] = None,
    ) -> CarryingCapacityAssessment:
        radius_km = self.config.carrying_capacity_radius_km
        max_rec = max_recommended_override or self.config.carrying_capacity_max_hives_3km

        nearby: List[NearbyApiarySummary] = []
        neighbor_hives = 0
        for apiary in neighbor_apiaries:
            dist = haversine_km(orchard_lat, orchard_lng, apiary.lat, apiary.lng)
            if dist <= radius_km:
                neighbor_hives += apiary.hive_count
                nearby.append(
                    NearbyApiarySummary(
                        name=apiary.name,
                        lat=apiary.lat,
                        lng=apiary.lng,
                        distance_km=round(dist, 3),
                        hive_count=apiary.hive_count,
                    )
                )

        nearby.sort(key=lambda item: item.distance_km)
        total_hives = deployed_hives + neighbor_hives
        utilization_pct = round(100.0 * total_hives / max(1, max_rec), 1)

        if utilization_pct > 100.0:
            status: Literal["healthy", "caution", "overstocked"] = "overstocked"
            advisory = (
                f"Overstocked 3 km forage zone ({total_hives}/{max_rec} hives, "
                f"{utilization_pct}%). High competition and pathogen spillover risk; "
                "reduce hive density or coordinate staggered placement with neighbors."
            )
        elif utilization_pct >= 75.0:
            status = "caution"
            advisory = (
                f"Approaching 3 km carrying capacity ({total_hives}/{max_rec} hives, "
                f"{utilization_pct}%). Monitor nectar flow and weight gain closely."
            )
        else:
            status = "healthy"
            advisory = (
                f"Healthy 3 km forage density ({total_hives}/{max_rec} hives, "
                f"{utilization_pct}%). Sufficient floral carrying capacity."
            )

        return CarryingCapacityAssessment(
            status=status,
            radius_km=radius_km,
            deployed_hives=deployed_hives,
            neighbor_hives_within_3km=neighbor_hives,
            total_hives_3km=total_hives,
            max_recommended_hives_3km=max_rec,
            utilization_pct=utilization_pct,
            nearby_apiaries=nearby,
            advisory=advisory,
        )

    # ------------------------------------------------------------------
    # Grade-A IoT Hive-to-Pad Assignment (Strict No-IoT Honesty)
    # ------------------------------------------------------------------

    @staticmethod
    def _classify_and_rank_hives(hive_units: Sequence[HiveUnit]) -> List[AssignedHive]:
        ranked: List[AssignedHive] = []
        for h in hive_units:
            is_grade_a = (
                h.bee_frames >= GRADE_A_MIN_BEE_FRAMES
                and h.brood_frames >= GRADE_A_MIN_BROOD_FRAMES
                and h.health_score >= GRADE_A_MIN_HEALTH_SCORE
            )
            if is_grade_a:
                grade: Literal["A", "B", "C"] = "A"
            elif h.bee_frames >= 6.0 and h.brood_frames >= 3.0 and h.health_score >= 65.0:
                grade = "B"
            else:
                grade = "C"

            strength = round(
                min(h.bee_frames, 12.0) / 10.0 * 40.0
                + min(h.brood_frames, 8.0) / 6.0 * 35.0
                + (h.health_score / 100.0) * 25.0,
                2,
            )
            ranked.append(
                AssignedHive(
                    hive_id=h.hive_id,
                    hive_name=h.hive_name,
                    bee_frames=h.bee_frames,
                    brood_frames=h.brood_frames,
                    health_score=h.health_score,
                    grade=grade,
                    is_grade_a=is_grade_a,
                    iot_synced=h.iot_synced,
                    strength_index=strength,
                )
            )

        # Strongest Grade-A colonies strictly first, then by strength_index descending
        ranked.sort(
            key=lambda item: (
                item.is_grade_a,
                item.strength_index,
                item.health_score,
                item.bee_frames,
                item.brood_frames,
            ),
            reverse=True,
        )
        return ranked

    # ------------------------------------------------------------------
    # Grid Generation Helper (True Metric Spacing)
    # ------------------------------------------------------------------

    @staticmethod
    def _generate_metric_grid_points(
        orchard: _MetricMultiPolygon,
    ) -> Tuple[List[Tuple[float, float]], float]:
        """Generate interior candidate points on a true metric grid."""
        minx, miny, maxx, maxy = orchard.bounds
        width_m = max(1.0, maxx - minx)
        height_m = max(1.0, maxy - miny)
        longest_m = max(width_m, height_m)

        # Adaptive metric cell size yielding ~200-450 candidates across any orchard scale
        cell_m = _clamp(longest_m / 18.0, 10.0, 150.0)

        points: List[Tuple[float, float]] = []
        x = minx + 0.5 * cell_m
        while x <= maxx:
            y = miny + 0.5 * cell_m
            while y <= maxy:
                if orchard.contains(x, y):
                    points.append((x, y))
                y += cell_m
            x += cell_m

        # Fine fallback sub-grid for very small or narrow parcels (still strictly inside orchard)
        if len(points) < 9:
            fine_step_x = max(1.0, width_m / 10.0)
            fine_step_y = max(1.0, height_m / 10.0)
            points = []
            for ix in range(1, 10):
                px = minx + ix * fine_step_x
                for iy in range(1, 10):
                    py = miny + iy * fine_step_y
                    if orchard.contains(px, py):
                        points.append((px, py))
            cx, cy = orchard.centroid_xy()
            if orchard.contains(cx, cy):
                points.append((cx, cy))
            cell_m = min(fine_step_x, fine_step_y)

        return points, cell_m

    # ------------------------------------------------------------------
    # Primary PRD-10 v4.0 Optimization Engine
    # ------------------------------------------------------------------

    def optimize_placement_v4(
        self,
        request: Union[OptimizationRequestV4, Dict[str, Any], BaseModel],
    ) -> OptimizationResultV4:
        """
        Execute PRD-10 Pillar B (BV-GEO-v4.0) spatial optimization.

        Accepts either an `OptimizationRequestV4`, any Pydantic BaseModel, or a raw dict.
        """
        if isinstance(request, OptimizationRequestV4):
            req = request
        elif isinstance(request, BaseModel):
            req = OptimizationRequestV4.model_validate(request.model_dump())
        else:
            req = OptimizationRequestV4.model_validate(request)

        rings_lnglat = _extract_orchard_rings(req.orchard_geojson)
        entrance_bearing = compute_optimal_entrance_bearing(
            req.wind_kmh,
            req.wind_from_deg,
            solar_target_deg=self.config.solar_optimal_bearing_deg,
        )
        iot_synced = bool(req.hive_units) and any(h.iot_synced for h in req.hive_units)

        if not rings_lnglat:
            empty_cc = self._assess_carrying_capacity(
                0.0,
                0.0,
                req.hive_count,
                req.neighbor_apiaries,
                req.carrying_capacity_max_hives_3km,
            )
            return OptimizationResultV4(
                pads=[],
                mean_saturation_pct=0.0,
                cold_spot_pct=100.0,
                carrying_capacity=empty_cc,
                exclusions_applied=ExclusionSummary(
                    polygon_count=len(req.exclusion_polygons),
                    types_applied=[],
                    excluded_by_type={},
                    candidates_total=0,
                    candidates_excluded_polygon=0,
                    candidates_excluded_slope=0,
                    candidates_valid=0,
                    slope_threshold_pct=self.config.max_slope_pct,
                ),
                entrance_bearing_deg=entrance_bearing,
                iot_synced=iot_synced,
                metadata={
                    "engine_version": "4.0",
                    "target_crop": req.target_crop,
                    "warnings": ["No valid Polygon or MultiPolygon found in orchard_geojson."],
                },
            )

        # 1. Local metric projection with true cos(lat) longitude scaling
        ref_lat, ref_lng = _compute_ref_lat_lng(rings_lnglat)
        proj = LocalMetricProjection(ref_lat, ref_lng)
        orchard = _project_rings_to_multipolygon(rings_lnglat, proj)
        assert orchard is not None

        cx_m, cy_m = orchard.centroid_xy()
        orchard_lat, orchard_lng = proj.to_latlng(cx_m, cy_m)
        area_m2 = orchard.area_m2()
        area_ha = area_m2 / 10000.0

        # 2. Parse exclusions, satellite cells, topography, water & road points
        exclusion_polys = _parse_exclusion_polygons(req.exclusion_polygons, proj)
        water_exclusion_polys = [mp for ex_type, mp in exclusion_polys if ex_type == "water"]

        projected_sat_cells: List[Tuple[float, float, float]] = []
        if req.satellite_cells:
            for cell in req.satellite_cells:
                sx, sy = proj.to_xy(cell.lat, cell.lng)
                projected_sat_cells.append((sx, sy, self._score_satellite_cell(cell)))

        field_topo: Optional[TopographyContext] = None
        projected_topo_cells: List[Tuple[float, float, TopographyContext]] = []
        if isinstance(req.topography, TopographyContext):
            field_topo = req.topography
        elif isinstance(req.topography, list):
            for t in req.topography:
                if t.lat is not None and t.lng is not None:
                    tx, ty = proj.to_xy(t.lat, t.lng)
                    projected_topo_cells.append((tx, ty, t))
                elif field_topo is None:
                    field_topo = t

        water_xy = [proj.to_xy(lat, lng) for lat, lng in _parse_geo_points(req.water_points)]
        road_xy = [proj.to_xy(lat, lng) for lat, lng in _parse_geo_points(req.road_points)]

        # 3. Generate interior metric grid
        raw_grid_pts, grid_cell_m = self._generate_metric_grid_points(orchard)

        # Compute downwind projection span for canopy windbreak shelter calculation
        downwind_span: Optional[Tuple[float, float, float, float]] = None
        if req.wind_from_deg is not None and raw_grid_pts:
            down_rad = math.radians((req.wind_from_deg + 180.0) % 360.0)
            ux_down = math.sin(down_rad)
            uy_down = math.cos(down_rad)
            projs = [px * ux_down + py * uy_down for px, py in raw_grid_pts]
            downwind_span = (ux_down, uy_down, min(projs), max(projs))

        # 4. Hard exclusion filtering + 4-factor MCE scoring
        valid_candidates: List[_ScoredCandidate] = []
        demand_points: List[Tuple[float, float, float]] = []
        excluded_polygon_count = 0
        excluded_slope_count = 0
        excluded_by_type: Dict[str, int] = {}
        types_seen = sorted({ex_type for ex_type, _ in exclusion_polys})

        for px, py in raw_grid_pts:
            # Build orchard blossom demand cells (excluding standing water)
            in_water = any(wmp.covers(px, py) for wmp in water_exclusion_polys)
            if not in_water:
                forage_w = self._forage_bloom_score(px, py, projected_sat_cells)
                demand_points.append((px, py, max(0.15, forage_w)))

            # Hard polygon exclusion mask (100% strict)
            hit_types = [
                ex_type
                for ex_type, mp in exclusion_polys
                if mp.covers(px, py, margin_m=1e-4)
            ]
            if hit_types:
                excluded_polygon_count += 1
                for ht in hit_types:
                    excluded_by_type[ht] = excluded_by_type.get(ht, 0) + 1
                continue

            # Hard slope exclusion mask (> 18%)
            local_topo = self._resolve_local_topography(
                px, py, field_topo, projected_topo_cells
            )
            local_slope = local_topo.slope_pct if local_topo is not None else None
            if local_slope is not None and local_slope > self.config.max_slope_pct:
                excluded_slope_count += 1
                excluded_by_type["steep_slope"] = excluded_by_type.get("steep_slope", 0) + 1
                if "steep_slope" not in types_seen:
                    types_seen.append("steep_slope")
                continue

            # 4-factor MCE Suitability Score (0-100)
            f_forage = self._forage_bloom_score(px, py, projected_sat_cells)
            f_micro = self._wind_microclimate_score(
                px,
                py,
                req.wind_kmh,
                req.wind_from_deg,
                req.ambient_temp_c,
                req.vpd_kpa,
                local_topo,
                downwind_span,
            )
            f_topo = self._topography_solar_score(local_topo)
            f_prox, d_water, d_road = self._proximity_score(px, py, water_xy, road_xy)

            mce_score = round(
                100.0 * (0.40 * f_forage + 0.25 * f_micro + 0.20 * f_topo + 0.15 * f_prox),
                2,
            )

            lat, lng = proj.to_latlng(px, py)
            valid_candidates.append(
                _ScoredCandidate(
                    x_m=px,
                    y_m=py,
                    lat=lat,
                    lng=lng,
                    suitability_score=mce_score,
                    forage_score=round(f_forage * 100.0, 2),
                    microclimate_score=round(f_micro * 100.0, 2),
                    topography_score=round(f_topo * 100.0, 2),
                    proximity_score=round(f_prox * 100.0, 2),
                    water_dist_m=round(d_water, 1) if d_water is not None else None,
                    road_dist_m=round(d_road, 1) if d_road is not None else None,
                    slope_pct=round(local_slope, 2) if local_slope is not None else None,
                )
            )

        if not demand_points:
            demand_points = [(px, py, 0.5) for px, py in raw_grid_pts]

        exclusions_summary = ExclusionSummary(
            polygon_count=len(exclusion_polys),
            types_applied=sorted(set(types_seen)),
            excluded_by_type=excluded_by_type,
            candidates_total=len(raw_grid_pts),
            candidates_excluded_polygon=excluded_polygon_count,
            candidates_excluded_slope=excluded_slope_count,
            candidates_valid=len(valid_candidates),
            slope_threshold_pct=self.config.max_slope_pct,
        )

        carrying_capacity = self._assess_carrying_capacity(
            orchard_lat,
            orchard_lng,
            req.hive_count,
            req.neighbor_apiaries,
            req.carrying_capacity_max_hives_3km,
        )

        # If 100% of orchard is excluded (e.g. slope > 18% or covered by exclusion masks),
        # honestly return 0 pads rather than violating hard exclusion constraints.
        if not valid_candidates:
            return OptimizationResultV4(
                pads=[],
                mean_saturation_pct=0.0,
                cold_spot_pct=100.0,
                carrying_capacity=carrying_capacity,
                exclusions_applied=exclusions_summary,
                entrance_bearing_deg=entrance_bearing,
                iot_synced=iot_synced,
                metadata={
                    "engine_version": "4.0",
                    "target_crop": req.target_crop,
                    "orchard_area_ha": round(area_ha, 3),
                    "projection": {
                        "ref_lat": round(ref_lat, 6),
                        "ref_lng": round(ref_lng, 6),
                        "meters_per_deg_lat": proj.meters_per_deg_lat,
                        "meters_per_deg_lng": round(proj.meters_per_deg_lng, 3),
                    },
                    "satellite_data_available": bool(projected_sat_cells),
                    "warnings": [
                        "No valid pad candidates remain after enforcing hard exclusion polygons and <=18% slope constraint."
                    ],
                },
            )

        # 5. Determine target pad count
        flight_radius_km = req.bee_flight_radius_km or self.config.bee_flight_radius_km
        if req.pad_count is not None:
            target_pads = min(req.pad_count, req.hive_count, len(valid_candidates))
        elif req.max_hives_per_pad is not None:
            target_pads = min(
                math.ceil(req.hive_count / req.max_hives_per_pad),
                req.hive_count,
                len(valid_candidates),
            )
        elif req.hive_count <= 4:
            target_pads = min(req.hive_count, len(valid_candidates))
        else:
            # Commercial apiary grouping (~4 hives/pad default)
            target_pads = min(
                max(2, math.ceil(req.hive_count / 4)),
                req.hive_count,
                len(valid_candidates),
            )
        target_pads = max(1, target_pads)

        # Effective pollination decay constant lambda_eff (meters)
        field_exposure = (
            field_topo.wind_exposure_multiplier
            if field_topo is not None and field_topo.wind_exposure_multiplier is not None
            else 1.0
        )
        lambda_eff_m = self._effective_lambda_m(
            flight_radius_km=flight_radius_km,
            wind_kmh=req.wind_kmh,
            ambient_temp_c=req.ambient_temp_c,
            wind_exposure_multiplier=field_exposure,
        )

        # 6. Precompute anisotropic visitation matrix V(candidate -> demand_cell)
        n_cand = len(valid_candidates)
        n_dem = len(demand_points)
        total_demand_weight = sum(w for _, _, w in demand_points) or 1.0
        est_hives_per_pad = max(1.0, req.hive_count / target_pads)
        k_pad_greedy = 0.65 * est_hives_per_pad

        vis_matrix: List[List[float]] = []
        for cand in valid_candidates:
            row = [
                self._anisotropic_visitation(
                    cand.x_m,
                    cand.y_m,
                    qx,
                    qy,
                    lambda_eff_m,
                    req.wind_kmh,
                    req.wind_from_deg,
                )
                for qx, qy, _ in demand_points
            ]
            vis_matrix.append(row)

        # 7. Nemhauser-Wolsey Monotone Submodular Greedy Pad Selection
        # Objective F(S) = F_cov(S) + beta * sum_{p in S} (mce_p / 100)
        # where F_cov(S) = sum_q w_q * (1 - exp(-sum_{p in S} k * V(p->q))) / sum_q w_q.
        # Both terms are monotone submodular -> guarantees (1 - 1/e) optimality and
        # naturally targets inner-field cold spots where residual exp(-I_q) is largest.
        beta_mce = 0.35 / max(1, target_pads)
        min_spacing_m = min(
            self.config.min_pad_spacing_m,
            max(5.0, math.sqrt(max(1.0, area_m2) / max(1, target_pads)) * 0.35),
        )

        intensity = [0.0] * n_dem
        current_sat = [0.0] * n_dem
        selected_indices: List[int] = []
        selected_marginal_gains: List[float] = []
        available = [True] * n_cand

        for _ in range(target_pads):
            best_idx = -1
            best_obj_gain = -1.0
            best_cov_gain = 0.0

            for ci in range(n_cand):
                if not available[ci]:
                    continue
                v_row = vis_matrix[ci]
                cov_gain_num = 0.0
                for qi in range(n_dem):
                    new_sat = 1.0 - math.exp(-(intensity[qi] + k_pad_greedy * v_row[qi]))
                    cov_gain_num += demand_points[qi][2] * (new_sat - current_sat[qi])
                delta_cov = cov_gain_num / total_demand_weight
                obj_gain = delta_cov + beta_mce * (valid_candidates[ci].suitability_score / 100.0)
                if obj_gain > best_obj_gain:
                    best_obj_gain = obj_gain
                    best_cov_gain = delta_cov
                    best_idx = ci

            if best_idx < 0:
                break

            selected_indices.append(best_idx)
            selected_marginal_gains.append(best_cov_gain)

            # Update cumulative visitation intensity & saturation
            chosen = valid_candidates[best_idx]
            chosen_vis = vis_matrix[best_idx]
            for qi in range(n_dem):
                intensity[qi] += k_pad_greedy * chosen_vis[qi]
                current_sat[qi] = 1.0 - math.exp(-intensity[qi])

            # Enforce minimum metric spacing between pads
            available[best_idx] = False
            for ci in range(n_cand):
                if available[ci]:
                    other = valid_candidates[ci]
                    if math.hypot(other.x_m - chosen.x_m, other.y_m - chosen.y_m) < min_spacing_m:
                        available[ci] = False

        # 8. Compute pad demand scores & allocate hives across selected pads
        num_selected = len(selected_indices)
        pad_demands: List[float] = []
        for pos, ci in enumerate(selected_indices):
            v_row = vis_matrix[ci]
            # Weighted floral demand within pad's anisotropic catchment
            catchment_demand = sum(
                demand_points[qi][2] * v_row[qi] for qi in range(n_dem)
            ) / total_demand_weight
            # Blend catchment floral demand with marginal coverage contribution
            demand_score = round(
                100.0 * _clamp(0.65 * catchment_demand + 0.35 * selected_marginal_gains[pos], 0.0, 1.0),
                2,
            )
            pad_demands.append(demand_score)

        # Allocate req.hive_count across selected pads (every pad >= 1 hive; highest-demand pads get extra)
        base_hives = req.hive_count // num_selected
        remainder = req.hive_count % num_selected
        order_by_demand = sorted(
            range(num_selected),
            key=lambda i: (pad_demands[i], valid_candidates[selected_indices[i]].suitability_score),
            reverse=True,
        )
        pad_hive_counts = [base_hives] * num_selected
        for rank_pos in range(remainder):
            pad_hive_counts[order_by_demand[rank_pos]] += 1

        # 9. Recompute exact final saturation & cold-spot percentage using actual allocated hives
        final_intensity = [0.0] * n_dem
        for pos, ci in enumerate(selected_indices):
            k_actual = 0.65 * pad_hive_counts[pos]
            v_row = vis_matrix[ci]
            for qi in range(n_dem):
                final_intensity[qi] += k_actual * v_row[qi]

        final_sats = [1.0 - math.exp(-val) for val in final_intensity]
        mean_saturation_pct = round(
            100.0 * (sum(final_sats) / max(1, len(final_sats))),
            2,
        )
        cold_spots = sum(1 for s in final_sats if s < COLD_SPOT_SATURATION_THRESHOLD)
        cold_spot_pct = round(100.0 * cold_spots / max(1, len(final_sats)), 2)

        # 10. Grade-A IoT hive-to-pad assignment (highest-demand pads get strongest Grade-A colonies first)
        pad_assigned_hives: List[List[AssignedHive]] = [[] for _ in range(num_selected)]
        ranked_hives: List[AssignedHive] = []
        unassigned_hive_ids: List[str] = []

        if req.hive_units:
            ranked_hives = self._classify_and_rank_hives(req.hive_units)
            hive_cursor = 0
            for pad_pos in order_by_demand:
                slots = pad_hive_counts[pad_pos]
                assigned_slice = ranked_hives[hive_cursor : hive_cursor + slots]
                pad_assigned_hives[pad_pos] = assigned_slice
                hive_cursor += len(assigned_slice)
            unassigned_hive_ids = [h.hive_id for h in ranked_hives[hive_cursor:]]

        # 11. Build structured PadPlacementV4 list
        entrance_compass = bearing_to_compass(entrance_bearing)
        pads: List[PadPlacementV4] = []
        for pos, ci in enumerate(selected_indices):
            cand = valid_candidates[ci]
            pads.append(
                PadPlacementV4(
                    pad_index=pos + 1,
                    lat=round(cand.lat, 6),
                    lng=round(cand.lng, 6),
                    suitability_score=cand.suitability_score,
                    demand_score=pad_demands[pos],
                    marginal_coverage_gain_pct=round(selected_marginal_gains[pos] * 100.0, 2),
                    hive_count=pad_hive_counts[pos],
                    coverage_radius_km=flight_radius_km,
                    effective_lambda_m=round(lambda_eff_m, 1),
                    entrance_bearing_deg=entrance_bearing,
                    entrance_compass=entrance_compass,
                    mce_breakdown=MCEBreakdown(
                        forage_bloom=cand.forage_score,
                        wind_microclimate=cand.microclimate_score,
                        topography_solar=cand.topography_score,
                        water_road_proximity=cand.proximity_score,
                    ),
                    assigned_hives=pad_assigned_hives[pos],
                    metadata={
                        "target_crop": req.target_crop,
                        "water_distance_m": cand.water_dist_m,
                        "road_distance_m": cand.road_dist_m,
                        "slope_pct": cand.slope_pct,
                        "grade_a_assigned_count": sum(
                            1 for h in pad_assigned_hives[pos] if h.is_grade_a
                        ),
                    },
                )
            )

        grade_a_available = sum(1 for h in ranked_hives if h.is_grade_a)
        grade_a_assigned = sum(
            1 for pad in pads for h in pad.assigned_hives if h.is_grade_a
        )

        return OptimizationResultV4(
            pads=pads,
            mean_saturation_pct=mean_saturation_pct,
            cold_spot_pct=cold_spot_pct,
            carrying_capacity=carrying_capacity,
            exclusions_applied=exclusions_summary,
            entrance_bearing_deg=entrance_bearing,
            iot_synced=iot_synced,
            metadata={
                "engine_version": "4.0",
                "algorithm": "nemhauser_wolsey_submodular_greedy",
                "target_crop": req.target_crop,
                "orchard_area_ha": round(area_ha, 3),
                "grid_cell_m": round(grid_cell_m, 2),
                "effective_lambda_m": round(lambda_eff_m, 1),
                "entrance_compass": entrance_compass,
                "projection": {
                    "type": "local_metric_cos_lat",
                    "ref_lat": round(ref_lat, 6),
                    "ref_lng": round(ref_lng, 6),
                    "meters_per_deg_lat": proj.meters_per_deg_lat,
                    "meters_per_deg_lng": round(proj.meters_per_deg_lng, 3),
                },
                "satellite_data_available": bool(projected_sat_cells),
                "forage_baseline_used": (
                    "satellite_idw" if projected_sat_cells else "neutral_0.5_honest_baseline"
                ),
                "total_hive_units_provided": len(req.hive_units),
                "grade_a_hives_available": grade_a_available,
                "grade_a_hives_assigned": grade_a_assigned,
                "unassigned_hive_ids": unassigned_hive_ids,
                "cold_spot_threshold_pct": round(COLD_SPOT_SATURATION_THRESHOLD * 100.0, 1),
            },
        )

    # ------------------------------------------------------------------
    # Backwards-Compatible v3 Wrapper (Zero Synthetic Sine Wave!)
    # ------------------------------------------------------------------

    def optimize_placement(
        self,
        orchard_geojson: Dict[str, Any],
        hive_count: int,
        target_crop: str,
    ) -> List[PlacementResult]:
        """
        Backwards-compatible placement entry point returning List[PlacementResult].

        Powered by the v4.0 local metric projection (cos(lat) scaling) and
        Nemhauser-Wolsey submodular greedy placement with zero synthetic sine waves.
        """
        if hive_count <= 0:
            return []
        if not isinstance(orchard_geojson, dict):
            return []

        rings = _extract_orchard_rings(orchard_geojson)
        if not rings:
            return []

        v4_result = self.optimize_placement_v4(
            OptimizationRequestV4(
                orchard_geojson=orchard_geojson,
                hive_count=hive_count,
                pad_count=hive_count,
                target_crop=target_crop,
                bee_flight_radius_km=self.config.bee_flight_radius_km,
            )
        )

        return [
            PlacementResult(
                lat=pad.lat,
                lng=pad.lng,
                score=pad.suitability_score,
                coverage_radius_km=pad.coverage_radius_km,
                metadata={
                    "target_crop": target_crop,
                    "index": pad.pad_index,
                    "engine_version": "4.0",
                    "entrance_bearing_deg": pad.entrance_bearing_deg,
                    "marginal_coverage_gain_pct": pad.marginal_coverage_gain_pct,
                    "mce_breakdown": pad.mce_breakdown.model_dump(),
                },
            )
            for pad in v4_result.pads
        ]
