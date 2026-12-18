"""
Comprehensive unit tests for SpatialOptimizer PRD-10 (BV-GEO-v4.0).

Verifies:
1. Complete deletion of synthetic sine/cosine `_bloom_surface` and honest neutral
   0.5 forage baseline when no satellite cells are supplied.
2. 100% hard exclusion mask enforcement (water, spray_buffer, frost_pocket,
   steep_slope polygons, and strict slope_pct <= 18% enforcement).
3. True local metric projection using cos(lat) longitude scaling
   (111320 * cos(lat_rad)) vs naive flat 111.0 degrees.
4. 4-factor MCE scoring (40% satellite, 25% microclimate, 20% topo/aspect,
   15% water <=400m + road <=60m proximity).
5. Anisotropic wind & odor-plume visitation decay V(d) = exp(-d_aniso / lambda_eff),
   downwind shift, Nemhauser-Wolsey submodular cold-spot elimination, and optimal
   entrance bearing balancing downwind shelter + ESE/SE (125 deg) solar warming.
6. 3 km inter-apiary carrying capacity assessment (healthy | caution | overstocked).
7. Grade-A IoT hive-to-pad assignment (bee_frames >= 8, brood_frames >= 4,
   health_score >= 78) + strict No-IoT honesty when hive_units is empty.
8. 100% backwards compatibility of optimize_placement(orchard_geojson, hive_count, target_crop).
"""

from __future__ import annotations

import inspect
import math
from typing import Any, Dict, List, Tuple

import pytest

from app.services import spatial_optimizer as so_mod
from app.services.spatial_optimizer import (
    HiveUnit,
    LocalMetricProjection,
    NeighborApiary,
    OptimizationRequestV4,
    OptimizationResultV4,
    OptimizerConfig,
    PlacementResult,
    SatelliteCell,
    SpatialOptimizer,
    TopographyContext,
    compute_optimal_entrance_bearing,
    haversine_km,
)


# ---------------------------------------------------------------------------
# Test Geometry Helpers
# ---------------------------------------------------------------------------


def _make_square_orchard(
    center_lat: float,
    center_lng: float,
    half_width_m: float,
    half_height_m: float,
) -> Dict[str, Any]:
    """Create a GeoJSON FeatureCollection square orchard sized in exact meters."""
    proj = LocalMetricProjection(center_lat, center_lng)
    sw_lat, sw_lng = proj.to_latlng(-half_width_m, -half_height_m)
    se_lat, se_lng = proj.to_latlng(half_width_m, -half_height_m)
    ne_lat, ne_lng = proj.to_latlng(half_width_m, half_height_m)
    nw_lat, nw_lng = proj.to_latlng(-half_width_m, half_height_m)
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"name": "Test Orchard"},
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [
                        [
                            [sw_lng, sw_lat],
                            [se_lng, se_lat],
                            [ne_lng, ne_lat],
                            [nw_lng, nw_lat],
                            [sw_lng, sw_lat],
                        ]
                    ],
                },
            }
        ],
    }


def _make_rect_polygon_coords(
    proj: LocalMetricProjection,
    min_x: float,
    min_y: float,
    max_x: float,
    max_y: float,
) -> List[List[Tuple[float, float]]]:
    sw_lat, sw_lng = proj.to_latlng(min_x, min_y)
    se_lat, se_lng = proj.to_latlng(max_x, min_y)
    ne_lat, ne_lng = proj.to_latlng(max_x, max_y)
    nw_lat, nw_lng = proj.to_latlng(min_x, max_y)
    return [
        [
            (sw_lng, sw_lat),
            (se_lng, se_lat),
            (ne_lng, ne_lat),
            (nw_lng, nw_lat),
            (sw_lng, sw_lat),
        ]
    ]


def _independent_point_in_ring_lnglat(
    lng: float, lat: float, ring: List[Tuple[float, float]]
) -> bool:
    """Independent ray-casting check in raw (lng, lat) coordinates for test assertions."""
    inside = False
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if ((y1 > lat) != (y2 > lat)) and (
            lng < (x2 - x1) * (lat - y1) / ((y2 - y1) + 1e-30) + x1
        ):
            inside = not inside
    return inside


# ---------------------------------------------------------------------------
# 1. Zero Synthetic _bloom_surface & Honest Neutral Baseline
# ---------------------------------------------------------------------------


def test_no_synthetic_bloom_surface_exists() -> None:
    """Synthetic sine/cosine `_bloom_surface` must be completely deleted."""
    assert not hasattr(SpatialOptimizer, "_bloom_surface")
    source = inspect.getsource(so_mod)
    assert "_bloom_surface" not in source


def test_honest_neutral_forage_baseline_when_no_satellite_cells() -> None:
    """Without satellite_cells, forage_bloom must equal the honest 0.5 (50.0%) baseline."""
    orchard = _make_square_orchard(-1.2921, 36.8219, 500.0, 500.0)
    opt = SpatialOptimizer()
    res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "pad_count": 4,
            "target_crop": "Avocado",
        }
    )

    assert len(res.pads) == 4
    assert res.metadata["satellite_data_available"] is False
    assert res.metadata["forage_baseline_used"] == "neutral_0.5_honest_baseline"
    for pad in res.pads:
        assert pad.mce_breakdown.forage_bloom == pytest.approx(50.0, abs=1e-6)


def test_real_satellite_cells_steer_pad_toward_bloom_hotspot() -> None:
    """Real satellite cells with higher bloom/NDVI on the East must attract placement East."""
    center_lat, center_lng = -1.2921, 36.8219
    proj = LocalMetricProjection(center_lat, center_lng)
    orchard = _make_square_orchard(center_lat, center_lng, 500.0, 500.0)

    west_lat, west_lng = proj.to_latlng(-350.0, 0.0)
    east_lat, east_lng = proj.to_latlng(350.0, 0.0)

    cells = [
        SatelliteCell(lat=west_lat, lng=west_lng, ndvi=0.20, evi=0.15, ndmi=-0.10, bloom_probability=0.15),
        SatelliteCell(lat=east_lat, lng=east_lng, ndvi=0.82, evi=0.68, ndmi=0.38, bloom_probability=0.95),
    ]

    opt = SpatialOptimizer()
    res = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=4,
            pad_count=1,
            target_crop="Macadamia",
            satellite_cells=cells,
        )
    )

    assert res.metadata["satellite_data_available"] is True
    assert len(res.pads) == 1
    assert res.pads[0].lng > center_lng
    assert res.pads[0].mce_breakdown.forage_bloom > 70.0


# ---------------------------------------------------------------------------
# 2. Hard Exclusion Mask Enforcement (Water, Spray Buffer, Frost Pocket, Slope > 18%)
# ---------------------------------------------------------------------------


def test_100_pct_pads_outside_water_and_spray_buffer_exclusions() -> None:
    """100% of selected pads must lie strictly outside water and spray_buffer exclusion polygons."""
    center_lat, center_lng = 38.5449, -121.7405
    proj = LocalMetricProjection(center_lat, center_lng)
    orchard = _make_square_orchard(center_lat, center_lng, 600.0, 600.0)

    # Large central water pond + wide northern spray buffer + western frost pocket
    water_coords = _make_rect_polygon_coords(proj, -280.0, -280.0, 280.0, 280.0)
    spray_coords = _make_rect_polygon_coords(proj, -600.0, 300.0, 600.0, 600.0)
    frost_coords = _make_rect_polygon_coords(proj, -600.0, -600.0, -300.0, 300.0)

    exclusions = [
        {
            "type": "Feature",
            "properties": {"type": "water"},
            "geometry": {"type": "Polygon", "coordinates": water_coords},
        },
        {
            "type": "spray_buffer",
            "geometry": {"type": "Polygon", "coordinates": spray_coords},
        },
        {
            "type": "frost_pocket",
            "coordinates": frost_coords,
        },
    ]

    opt = SpatialOptimizer()
    res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 12,
            "pad_count": 6,
            "target_crop": "Almonds",
            "exclusion_polygons": exclusions,
        }
    )

    assert len(res.pads) == 6
    assert res.exclusions_applied.polygon_count == 3
    assert set(res.exclusions_applied.types_applied) == {"water", "spray_buffer", "frost_pocket"}
    assert res.exclusions_applied.candidates_excluded_polygon > 0

    for pad in res.pads:
        assert not _independent_point_in_ring_lnglat(pad.lng, pad.lat, water_coords[0])
        assert not _independent_point_in_ring_lnglat(pad.lng, pad.lat, spray_coords[0])
        assert not _independent_point_in_ring_lnglat(pad.lng, pad.lat, frost_coords[0])


def test_hard_slope_exclusion_above_18_pct() -> None:
    """Pads must NEVER be placed where slope_pct > 18%."""
    center_lat, center_lng = -0.3031, 36.0800
    proj = LocalMetricProjection(center_lat, center_lng)
    orchard = _make_square_orchard(center_lat, center_lng, 500.0, 500.0)
    opt = SpatialOptimizer()

    # Case A: Entire field > 18% -> 0 pads returned (strict honesty, zero violation)
    steep_res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "target_crop": "Coffee",
            "topography": {
                "elevation_m": 1850.0,
                "slope_pct": 22.5,
                "aspect_deg": 125.0,
                "landform": "ridge",
                "wind_exposure_multiplier": 1.3,
            },
        }
    )
    assert steep_res.pads == []
    assert steep_res.exclusions_applied.candidates_valid == 0
    assert steep_res.exclusions_applied.candidates_excluded_slope > 0
    assert "steep_slope" in steep_res.exclusions_applied.types_applied

    # Case B: West side steep (28%), East side gentle (6%) -> 100% of pads on gentle East side
    west_lat, west_lng = proj.to_latlng(-350.0, 0.0)
    east_lat, east_lng = proj.to_latlng(350.0, 0.0)
    mixed_res = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=4,
            pad_count=3,
            target_crop="Coffee",
            topography=[
                TopographyContext(lat=west_lat, lng=west_lng, slope_pct=28.0, aspect_deg=290.0, landform="ridge"),
                TopographyContext(lat=east_lat, lng=east_lng, slope_pct=6.0, aspect_deg=125.0, landform="mid_slope"),
            ],
        )
    )
    assert len(mixed_res.pads) == 3
    for pad in mixed_res.pads:
        assert pad.metadata["slope_pct"] is not None
        assert pad.metadata["slope_pct"] <= 18.0
        assert pad.lng > center_lng


# ---------------------------------------------------------------------------
# 3. True Local Metric Projection using cos(lat) Longitude Scaling
# ---------------------------------------------------------------------------


def test_cos_lat_metric_projection_accuracy() -> None:
    """Longitude scaling must use 111320 * cos(lat_rad), NOT flat 111.0."""
    proj_eq = LocalMetricProjection(0.0, 36.0)
    proj_45 = LocalMetricProjection(45.0, -120.0)
    proj_60 = LocalMetricProjection(60.0, 10.0)

    assert proj_eq.meters_per_deg_lat == pytest.approx(111320.0, rel=1e-9)
    assert proj_eq.meters_per_deg_lng == pytest.approx(111320.0, rel=1e-9)
    assert proj_45.meters_per_deg_lng == pytest.approx(
        111320.0 * math.cos(math.radians(45.0)), rel=1e-9
    )
    assert proj_60.meters_per_deg_lng == pytest.approx(55660.0, rel=1e-6)

    # Compare 0.02 deg longitude span at 60 deg N against exact Haversine
    d_proj_m = proj_60.distance_m(60.0, 10.0, 60.0, 10.02)
    d_hav_m = haversine_km(60.0, 10.0, 60.0, 10.02) * 1000.0
    rel_err = abs(d_proj_m - d_hav_m) / d_hav_m
    assert rel_err < 0.005  # < 0.5% error vs ~100% error with flat 111.0

    # Round-trip inversion check
    x_m, y_m = proj_45.to_xy(45.01234, -119.98765)
    rt_lat, rt_lng = proj_45.to_latlng(x_m, y_m)
    assert rt_lat == pytest.approx(45.01234, abs=1e-10)
    assert rt_lng == pytest.approx(-119.98765, abs=1e-10)


# ---------------------------------------------------------------------------
# 4. 4-Factor MCE Scoring (Topography/Solar + Water/Road Proximity)
# ---------------------------------------------------------------------------


def test_mce_topography_midslope_se_beats_valley_frost() -> None:
    """Mid-slope with ESE/SE (125 deg) aspect must outscore a cold valley floor."""
    orchard = _make_square_orchard(-1.0, 37.0, 400.0, 400.0)
    opt = SpatialOptimizer()

    midslope_res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 2,
            "pad_count": 1,
            "topography": {
                "elevation_m": 1500.0,
                "slope_pct": 5.0,
                "aspect_deg": 125.0,
                "landform": "mid_slope",
                "wind_exposure_multiplier": 0.9,
            },
        }
    )
    valley_res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 2,
            "pad_count": 1,
            "topography": {
                "elevation_m": 1200.0,
                "slope_pct": 1.0,
                "aspect_deg": 305.0,
                "landform": "valley",
                "wind_exposure_multiplier": 1.0,
            },
        }
    )

    assert midslope_res.pads[0].mce_breakdown.topography_solar > valley_res.pads[0].mce_breakdown.topography_solar + 35.0
    assert midslope_res.pads[0].suitability_score > valley_res.pads[0].suitability_score


def test_mce_water_and_road_proximity_scoring() -> None:
    """Pads within 400m of water and 60m of road must score much higher on proximity."""
    center_lat, center_lng = -1.1, 36.9
    proj = LocalMetricProjection(center_lat, center_lng)
    orchard = _make_square_orchard(center_lat, center_lng, 600.0, 600.0)

    near_water_lat, near_water_lng = proj.to_latlng(450.0, 0.0)
    near_road_lat, near_road_lng = proj.to_latlng(520.0, 0.0)
    far_water_lat, far_water_lng = proj.to_latlng(2500.0, 0.0)
    far_road_lat, far_road_lng = proj.to_latlng(2500.0, 0.0)

    opt = SpatialOptimizer()
    near_res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 2,
            "pad_count": 1,
            "water_points": [{"lat": near_water_lat, "lng": near_water_lng}],
            "road_points": [{"lat": near_road_lat, "lng": near_road_lng}],
        }
    )
    far_res = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 2,
            "pad_count": 1,
            "water_points": [{"lat": far_water_lat, "lng": far_water_lng}],
            "road_points": [{"lat": far_road_lat, "lng": far_road_lng}],
        }
    )

    assert near_res.pads[0].mce_breakdown.water_road_proximity > far_res.pads[0].mce_breakdown.water_road_proximity + 30.0


# ---------------------------------------------------------------------------
# 5. Anisotropic Wind Shift, Entrance Bearing & Submodular Cold-Spot Elimination
# ---------------------------------------------------------------------------


def test_anisotropic_wind_visitation_and_downwind_pad_shift() -> None:
    """
    Strong West wind (270 deg, blowing W->E) must:
    - Produce higher upwind visitation V(d) than downwind at equal Euclidean distance.
    - Shift optimal pad placement East (downwind) compared to calm wind.
    - Shift optimal pad placement West under an East wind (90 deg).
    """
    # Direct visitation formula verification
    v_upwind = SpatialOptimizer._anisotropic_visitation(0.0, 0.0, -300.0, 0.0, 500.0, 22.0, 270.0)
    v_downwind = SpatialOptimizer._anisotropic_visitation(0.0, 0.0, 300.0, 0.0, 500.0, 22.0, 270.0)
    v_calm_w = SpatialOptimizer._anisotropic_visitation(0.0, 0.0, -300.0, 0.0, 500.0, 0.0, None)
    v_calm_e = SpatialOptimizer._anisotropic_visitation(0.0, 0.0, 300.0, 0.0, 500.0, 0.0, None)
    assert v_calm_w == pytest.approx(v_calm_e, abs=1e-12)
    assert v_upwind > v_downwind

    orchard = _make_square_orchard(45.0, -120.0, 600.0, 600.0)
    opt = SpatialOptimizer()

    calm = opt.optimize_placement_v4(
        {"orchard_geojson": orchard, "hive_count": 4, "pad_count": 1, "wind_kmh": 0.0}
    )
    west_wind = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "pad_count": 1,
            "wind_kmh": 24.0,
            "wind_from_deg": 270.0,
        }
    )
    east_wind = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "pad_count": 1,
            "wind_kmh": 24.0,
            "wind_from_deg": 90.0,
        }
    )

    assert west_wind.pads[0].lng > calm.pads[0].lng
    assert east_wind.pads[0].lng < calm.pads[0].lng


def test_optimal_entrance_bearing_solar_and_downwind_balance() -> None:
    """Entrance bearing balances ESE/SE (125 deg) morning solar warming with downwind shelter."""
    # Calm -> pure ESE/SE morning solar warming
    assert compute_optimal_entrance_bearing(0.0, 270.0) == pytest.approx(125.0, abs=0.1)
    assert compute_optimal_entrance_bearing(None, None) == pytest.approx(125.0, abs=0.1)

    # NW wind (305 deg -> downwind 125 deg) aligns with solar optimum
    assert compute_optimal_entrance_bearing(22.0, 305.0) == pytest.approx(125.0, abs=0.5)

    # Moderate West wind (270 deg -> downwind 90 deg) blends between 90 deg and 125 deg
    w_bearing = compute_optimal_entrance_bearing(18.0, 270.0)
    assert 90.0 < w_bearing < 125.0

    # Strong SE headwind (125 deg -> downwind 305 deg) rotates away from oncoming wind to sheltered NW
    headwind_bearing = compute_optimal_entrance_bearing(28.0, 125.0)
    assert 295.0 <= headwind_bearing <= 315.0


def test_submodular_greedy_eliminates_inner_field_cold_spots() -> None:
    """Adding pads via Nemhauser-Wolsey submodular greedy must slash cold spots across large orchards."""
    orchard = _make_square_orchard(38.0, -121.0, 1200.0, 1200.0)  # 2.4 km x 2.4 km
    opt = SpatialOptimizer()

    one_pad = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "pad_count": 1,
            "bee_flight_radius_km": 1.0,
        }
    )
    six_pads = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 24,
            "pad_count": 6,
            "bee_flight_radius_km": 1.0,
        }
    )

    assert six_pads.mean_saturation_pct > one_pad.mean_saturation_pct + 25.0
    assert six_pads.cold_spot_pct < one_pad.cold_spot_pct
    assert six_pads.cold_spot_pct <= 15.0


# ---------------------------------------------------------------------------
# 6. 3 km Inter-Apiary Carrying Capacity Assessment
# ---------------------------------------------------------------------------


def test_3km_carrying_capacity_healthy_caution_and_overstocked() -> None:
    """3 km Haversine carrying capacity must classify healthy, caution, and overstocked accurately."""
    center_lat, center_lng = -1.2921, 36.8219
    proj = LocalMetricProjection(center_lat, center_lng)
    orchard = _make_square_orchard(center_lat, center_lng, 300.0, 300.0)

    near_1_lat, near_1_lng = proj.to_latlng(1200.0, 0.0)   # 1.2 km (inside 3 km)
    near_2_lat, near_2_lng = proj.to_latlng(0.0, -2400.0)  # 2.4 km (inside 3 km)
    far_lat, far_lng = proj.to_latlng(4500.0, 0.0)         # 4.5 km (outside 3 km -> ignored)

    opt = SpatialOptimizer()

    # Healthy: 16 deployed + 20 within 3km = 36 / 80 (45%)
    healthy = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=16,
            neighbor_apiaries=[
                NeighborApiary(name="Valley A", lat=near_1_lat, lng=near_1_lng, hive_count=20),
                NeighborApiary(name="Distant Ridge", lat=far_lat, lng=far_lng, hive_count=200),
            ],
        )
    )
    assert healthy.carrying_capacity.status == "healthy"
    assert healthy.carrying_capacity.neighbor_hives_within_3km == 20
    assert healthy.carrying_capacity.total_hives_3km == 36
    assert len(healthy.carrying_capacity.nearby_apiaries) == 1

    # Caution: 16 deployed + 50 within 3km = 66 / 80 (82.5%)
    caution = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=16,
            neighbor_apiaries=[
                NeighborApiary(name="Valley A", lat=near_1_lat, lng=near_1_lng, hive_count=50),
            ],
        )
    )
    assert caution.carrying_capacity.status == "caution"
    assert caution.carrying_capacity.total_hives_3km == 66

    # Overstocked: 20 deployed + 75 within 3km = 95 / 80 (118.8%)
    overstocked = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=20,
            neighbor_apiaries=[
                NeighborApiary(name="Valley A", lat=near_1_lat, lng=near_1_lng, hive_count=40),
                NeighborApiary(name="River B", lat=near_2_lat, lng=near_2_lng, hive_count=35),
                NeighborApiary(name="Far Out", lat=far_lat, lng=far_lng, hive_count=100),
            ],
        )
    )
    assert overstocked.carrying_capacity.status == "overstocked"
    assert overstocked.carrying_capacity.neighbor_hives_within_3km == 75
    assert overstocked.carrying_capacity.total_hives_3km == 95
    assert overstocked.carrying_capacity.utilization_pct > 100.0
    assert len(overstocked.carrying_capacity.nearby_apiaries) == 2


# ---------------------------------------------------------------------------
# 7. Grade-A IoT Hive Assignment + Strict No-IoT Honesty
# ---------------------------------------------------------------------------


def test_grade_a_iot_hive_assignment_prioritizes_highest_demand_pads() -> None:
    """Strongest Grade-A colonies (bee>=8, brood>=4, health>=78) go to highest-demand pads first."""
    center_lat, center_lng = -1.2921, 36.8219
    proj = LocalMetricProjection(center_lat, center_lng)
    orchard = _make_square_orchard(center_lat, center_lng, 600.0, 600.0)

    east_lat, east_lng = proj.to_latlng(400.0, 0.0)
    west_lat, west_lng = proj.to_latlng(-400.0, 0.0)

    hives = [
        HiveUnit(hive_id="H-WEAK", hive_name="Weak Nuc", bee_frames=5, brood_frames=2, health_score=60, iot_synced=True),
        HiveUnit(hive_id="H-BORDER-BEE", hive_name="7 Frames", bee_frames=7, brood_frames=5, health_score=90, iot_synced=True),
        HiveUnit(hive_id="H-BORDER-BROOD", hive_name="3 Brood", bee_frames=9, brood_frames=3, health_score=92, iot_synced=True),
        HiveUnit(hive_id="H-BORDER-HEALTH", hive_name="77 Health", bee_frames=9, brood_frames=5, health_score=77, iot_synced=True),
        HiveUnit(hive_id="H-ALPHA", hive_name="Alpha Grade-A", bee_frames=10, brood_frames=6, health_score=95, iot_synced=True),
        HiveUnit(hive_id="H-BETA", hive_name="Beta Grade-A", bee_frames=8, brood_frames=4, health_score=78, iot_synced=True),
    ]

    opt = SpatialOptimizer()
    res = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=6,
            pad_count=3,
            target_crop="Avocado",
            satellite_cells=[
                SatelliteCell(lat=east_lat, lng=east_lng, ndvi=0.85, bloom_probability=0.95),
                SatelliteCell(lat=west_lat, lng=west_lng, ndvi=0.25, bloom_probability=0.20),
            ],
            hive_units=hives,
        )
    )

    assert res.iot_synced is True
    assert res.metadata["grade_a_hives_available"] == 2
    assert res.metadata["grade_a_hives_assigned"] == 2

    # Highest-demand pad must receive H-ALPHA and H-BETA (the only two Grade-A colonies)
    highest_demand_pad = max(res.pads, key=lambda p: (p.demand_score, p.suitability_score))
    assigned_ids = [h.hive_id for h in highest_demand_pad.assigned_hives]
    assert assigned_ids == ["H-ALPHA", "H-BETA"]
    assert all(h.is_grade_a and h.grade == "A" for h in highest_demand_pad.assigned_hives)

    # Borderline hives failing any of the 3 Grade-A thresholds must NOT be marked Grade-A
    all_assigned = [h for pad in res.pads for h in pad.assigned_hives]
    by_id = {h.hive_id: h for h in all_assigned}
    assert by_id["H-BORDER-BEE"].is_grade_a is False
    assert by_id["H-BORDER-BROOD"].is_grade_a is False
    assert by_id["H-BORDER-HEALTH"].is_grade_a is False


def test_strict_no_iot_honesty_when_no_hives_or_unsynced_hives() -> None:
    """When hive_units is empty, iot_synced must be False and assigned_hives must be []."""
    orchard = _make_square_orchard(-1.2921, 36.8219, 400.0, 400.0)
    opt = SpatialOptimizer()

    no_hives = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 6,
            "pad_count": 3,
            "target_crop": "Sunflower",
            "hive_units": [],
        }
    )
    assert no_hives.iot_synced is False
    assert len(no_hives.pads) == 3
    for pad in no_hives.pads:
        assert pad.assigned_hives == []

    # Manual-only hives (iot_synced=False on every unit) must still report iot_synced=False
    manual_only = opt.optimize_placement_v4(
        OptimizationRequestV4(
            orchard_geojson=orchard,
            hive_count=2,
            pad_count=1,
            hive_units=[
                HiveUnit(hive_id="M1", hive_name="Manual 1", bee_frames=9, brood_frames=5, health_score=85, iot_synced=False),
                HiveUnit(hive_id="M2", hive_name="Manual 2", bee_frames=8, brood_frames=4, health_score=80, iot_synced=False),
            ],
        )
    )
    assert manual_only.iot_synced is False
    assert len(manual_only.pads[0].assigned_hives) == 2
    assert all(not h.iot_synced for h in manual_only.pads[0].assigned_hives)


# ---------------------------------------------------------------------------
# 8. Backwards Compatibility of optimize_placement(...)
# ---------------------------------------------------------------------------


def test_backwards_compatibility_legacy_optimize_placement() -> None:
    """optimize_placement(orchard_geojson, hive_count, target_crop) stays 100% compatible."""
    orchard = _make_square_orchard(38.5449, -121.7405, 500.0, 500.0)
    cfg = OptimizerConfig(
        bee_flight_radius_km=1.2,
        ahp_weights={"bloom": 0.5, "roads": 0.3, "water": 0.2},
        bloom_intensity=1.0,
        forage_condition=1.0,
    )
    opt = SpatialOptimizer(cfg)
    results = opt.optimize_placement(orchard, 4, "Almonds")

    assert isinstance(results, list)
    assert len(results) == 4
    ring = [
        (pt[0], pt[1])
        for pt in orchard["features"][0]["geometry"]["coordinates"][0]
    ]
    for idx, r in enumerate(results, start=1):
        assert isinstance(r, PlacementResult)
        assert 0.0 <= r.score <= 100.0
        assert r.coverage_radius_km == pytest.approx(1.2)
        assert r.metadata["target_crop"] == "Almonds"
        assert r.metadata["index"] == idx
        assert _independent_point_in_ring_lnglat(r.lng, r.lat, ring)

    # Empty/invalid inputs return [] cleanly
    assert opt.optimize_placement({}, 3, "Almonds") == []
    assert opt.optimize_placement({"type": "FeatureCollection", "features": []}, 3, "Almonds") == []
    assert opt.optimize_placement(orchard, 0, "Almonds") == []


def test_optimize_placement_v4_accepts_both_dict_and_model() -> None:
    """optimize_placement_v4 accepts both dict and OptimizationRequestV4 and returns OptimizationResultV4."""
    orchard = _make_square_orchard(-1.2921, 36.8219, 400.0, 400.0)
    opt = SpatialOptimizer()

    res_dict = opt.optimize_placement_v4(
        {"orchard_geojson": orchard, "hive_count": 4, "target_crop": "Beans"}
    )
    res_model = opt.optimize_placement_v4(
        OptimizationRequestV4(orchard_geojson=orchard, hive_count=4, target_crop="Beans")
    )

    assert isinstance(res_dict, OptimizationResultV4)
    assert isinstance(res_model, OptimizationResultV4)
    assert res_dict.model_dump() == res_model.model_dump()


def test_mce_microclimate_optimal_vs_harsh_weather() -> None:
    """Optimal flight weather (calm, 24 C, 1.0 kPa VPD) must outscore harsh wind/heat/VPD."""
    orchard = _make_square_orchard(-1.2921, 36.8219, 400.0, 400.0)
    opt = SpatialOptimizer()

    optimal = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "pad_count": 1,
            "wind_kmh": 4.0,
            "wind_from_deg": 270.0,
            "ambient_temp_c": 24.0,
            "vpd_kpa": 1.0,
        }
    )
    harsh = opt.optimize_placement_v4(
        {
            "orchard_geojson": orchard,
            "hive_count": 4,
            "pad_count": 1,
            "wind_kmh": 30.0,
            "wind_from_deg": 270.0,
            "ambient_temp_c": 38.0,
            "vpd_kpa": 3.2,
        }
    )

    assert optimal.pads[0].mce_breakdown.wind_microclimate > harsh.pads[0].mce_breakdown.wind_microclimate + 40.0
    assert optimal.pads[0].effective_lambda_m > harsh.pads[0].effective_lambda_m


def test_exclusion_feature_collection_and_multipolygon_orchard() -> None:
    """Nested FeatureCollection exclusions and MultiPolygon orchards work cleanly."""
    center_lat, center_lng = 45.0, -120.0
    proj = LocalMetricProjection(center_lat, center_lng)
    west_block = _make_rect_polygon_coords(proj, -600.0, -300.0, -100.0, 300.0)
    east_block = _make_rect_polygon_coords(proj, 100.0, -300.0, 600.0, 300.0)
    ex_fc_coords = _make_rect_polygon_coords(proj, -600.0, -300.0, -100.0, 300.0)  # excludes entire west block

    multi_orchard = {
        "type": "MultiPolygon",
        "coordinates": [west_block, east_block],
    }
    exclusions = [
        {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": {"type": "spray_buffer"},
                    "geometry": {"type": "Polygon", "coordinates": ex_fc_coords},
                }
            ],
        }
    ]

    opt = SpatialOptimizer()
    res = opt.optimize_placement_v4(
        {
            "orchard_geojson": multi_orchard,
            "hive_count": 4,
            "pad_count": 2,
            "exclusion_polygons": exclusions,
        }
    )

    assert len(res.pads) == 2
    assert res.exclusions_applied.types_applied == ["spray_buffer"]
    for pad in res.pads:
        # All pads must be in the east block (lng > center_lng) and outside west spray buffer
        assert pad.lng > center_lng
        assert not _independent_point_in_ring_lnglat(pad.lng, pad.lat, ex_fc_coords[0])

