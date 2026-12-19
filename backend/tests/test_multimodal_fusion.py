"""Unit tests for the stdlib-only dual-track multimodal fusion engine."""

from __future__ import annotations

import ast
from datetime import datetime, timedelta, timezone
import math
from pathlib import Path
import sys

from app.fusion import (
    AcousticSnapshot,
    AlertTier,
    DualTrackFusionEngine,
    ForageSeason,
    FrameSenseSnapshot,
    PlipTelemetryWindow,
    RiskTrack,
    clamp,
    compute_meikle_metrics,
    compute_thermal_metrics,
    logit,
    sigmoid,
)


NOW = datetime(2026, 6, 15, 12, 0, 0, tzinfo=timezone.utc)


def _growing_weights(hours: int = 168, start: float = 30.0, total_gain: float = 2.4) -> list[float]:
    """Generate hourly weights rising steadily with diurnal +/-0.25 kg swing."""
    return [
        start + (total_gain * i / max(1, hours - 1)) + 0.25 * math.sin(2.0 * math.pi * i / 24.0)
        for i in range(hours)
    ]


def _declining_weights(hours: int = 168, start: float = 32.0, total_loss: float = 2.2) -> list[float]:
    """Generate hourly weights declining steadily with flat diurnal swing."""
    return [
        start - (total_loss * i / max(1, hours - 1)) + 0.02 * math.sin(2.0 * math.pi * i / 24.0)
        for i in range(hours)
    ]


def _stable_brood_temps(hours: int = 24, mean: float = 34.6, amp: float = 0.4) -> list[float]:
    return [mean + (amp / 2.0) * math.sin(2.0 * math.pi * i / 24.0) for i in range(hours)]


def _unstable_brood_temps(hours: int = 24, mean: float = 31.2, amp: float = 2.8) -> list[float]:
    return [mean + (amp / 2.0) * math.sin(2.0 * math.pi * i / 24.0) for i in range(hours)]


def test_reproductive_swarm_separation_and_shadow_mode() -> None:
    engine = DualTrackFusionEngine(swarm_shadow_mode=True)
    event = engine.evaluate(
        farmer_id="farmer-1",
        hive_id="hive-swarm",
        season=ForageSeason.NECTAR_FLOW,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            stft_14d_slope=0.55,
            mel_7d_prob=0.88,
            piping_prob=0.2,
            piping_detected=False,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=_growing_weights(),
            hourly_brood_temps_c=_stable_brood_temps(),
            hourly_ambient_temps_c=[26.0] * 24,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW - timedelta(hours=6),
            capture_mode="HD_DIAGNOSTIC",
            bee_coverage_pct=88.0,
            drone_brood_pct=6.5,
            food_stores_pct=58.0,
            capped_queen_cells=2,
        ),
        now_utc=NOW,
    )

    assert event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert event.shadow_mode is True
    assert event.p_swarm_reproductive > 0.85
    assert event.p_abscond_stress < 0.15
    assert event.tier == AlertTier.PREPARE
    assert "capped queen cell" in event.recommended_action_en.lower()
    assert "malkia" in event.recommended_action_sw.lower()


def test_absconding_stress_separates_cleanly_from_swarm() -> None:
    engine = DualTrackFusionEngine(swarm_shadow_mode=True)
    event = engine.evaluate(
        farmer_id="farmer-2",
        hive_id="hive-abscond",
        season=ForageSeason.DRYLAND_DEARTH,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            circadian_agitation_z=3.4,
            spectral_flatness_delta=0.28,
            piping_detected=False,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=_declining_weights(),
            hourly_brood_temps_c=_unstable_brood_temps(),
            hourly_ambient_temps_c=[34.0] * 24,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW - timedelta(days=1),
            capture_mode="HD_DIAGNOSTIC",
            bee_coverage_pct=18.0,
            food_stores_pct=9.0,
            brood_pattern_score=0.4,
            varroa_per_100_bees=4.5,
            pest_flags=["wax_moth", "small_hive_beetle"],
        ),
        now_utc=NOW,
    )

    assert event.track == RiskTrack.ABSCOND_STRESS
    assert event.shadow_mode is False
    assert event.tier == AlertTier.IMMINENT
    assert event.p_abscond_stress > 0.90
    assert event.p_swarm_reproductive < 0.10
    assert "absconding" in event.recommended_action_en.lower()
    assert "kutoroka" in event.recommended_action_sw.lower()


def test_stale_framesense_and_mic_contact_artifacts_are_attenuated() -> None:
    engine = DualTrackFusionEngine(swarm_shadow_mode=True)
    event = engine.evaluate(
        farmer_id="farmer-3",
        hive_id="hive-noisy",
        season=ForageSeason.TRANSITION,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            stft_14d_slope=0.9,
            mel_7d_prob=0.99,
            piping_detected=True,
            piping_prob=0.99,
            mic_contact_artifact_ratio=0.72,  # reliability = 0.10 < 0.15
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW - timedelta(days=25),  # freshness = exp(-25/7) < 0.08
            capped_queen_cells=4,
            bee_coverage_pct=95.0,
            drone_brood_pct=10.0,
        ),
        now_utc=NOW,
    )

    assert event.track == RiskTrack.NORMAL
    assert event.tier == AlertTier.NONE
    assert event.llr_breakdown["swarm"]["acoustics_weighted"] == 0.0
    assert event.llr_breakdown["swarm"]["framesense_weighted"] == 0.0
    assert event.evidence["acoustics"]["reliability"] == 0.0
    assert event.evidence["framesense"]["freshness"] == 0.0
    assert event.evidence["piping_active"] is False


def test_imminent_swarm_via_queen_piping() -> None:
    engine = DualTrackFusionEngine(swarm_shadow_mode=False)
    event = engine.evaluate(
        farmer_id="farmer-4",
        hive_id="hive-piping",
        season=ForageSeason.NECTAR_FLOW,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            stft_14d_slope=0.45,
            mel_7d_prob=0.85,
            piping_prob=0.82,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=_growing_weights(),
            hourly_brood_temps_c=_stable_brood_temps(),
            hourly_ambient_temps_c=[25.0] * 24,
        ),
        now_utc=NOW,
    )

    assert event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert event.tier == AlertTier.IMMINENT
    assert event.shadow_mode is False
    assert event.evidence["piping_active"] is True
    assert event.p_swarm_reproductive >= 0.85


def test_imminent_swarm_via_corroborators_and_acute_thermal_spike() -> None:
    engine = DualTrackFusionEngine()
    temps = [34.2] * 22 + [35.5, 35.8]  # acute_brood_spike_c = 1.6 >= 1.1
    event = engine.evaluate(
        farmer_id="farmer-5",
        hive_id="hive-thermal-spike",
        season=ForageSeason.NECTAR_FLOW,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            stft_14d_slope=0.5,
            mel_7d_prob=0.82,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=_growing_weights(),
            hourly_brood_temps_c=temps,
            hourly_ambient_temps_c=[27.0] * 24,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capped_queen_cells=2,
            bee_coverage_pct=82.0,
        ),
        now_utc=NOW,
    )

    assert event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert event.tier == AlertTier.IMMINENT
    assert event.evidence["piping_active"] is False
    assert event.evidence["thermal_spike"] is True
    assert event.evidence["swarm_corroborators"] >= 2


def test_harvest_logged_suppresses_false_absconding_drop() -> None:
    engine = DualTrackFusionEngine()
    weights = _declining_weights(total_loss=2.5)
    weights[-1] = weights[-3] - 1.5  # acute 2h drop during harvest

    event_harvest = engine.evaluate(
        farmer_id="farmer-6",
        hive_id="hive-harvest",
        season=ForageSeason.TRANSITION,
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=weights,
            hourly_brood_temps_c=_stable_brood_temps(),
            hourly_ambient_temps_c=[26.0] * 24,
            harvest_logged_24h=True,
        ),
        now_utc=NOW,
    )
    event_unlogged = engine.evaluate(
        farmer_id="farmer-6",
        hive_id="hive-harvest",
        season=ForageSeason.TRANSITION,
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=weights,
            hourly_brood_temps_c=_stable_brood_temps(),
            hourly_ambient_temps_c=[26.0] * 24,
            harvest_logged_24h=False,
        ),
        now_utc=NOW,
    )

    assert event_harvest.p_abscond_stress < event_unlogged.p_abscond_stress
    assert event_harvest.evidence["acute_chilling_or_drop"] is False
    assert event_unlogged.evidence["acute_chilling_or_drop"] is True
    assert event_harvest.track == RiskTrack.NORMAL


def test_standard_vs_hd_diagnostic_varroa_gating() -> None:
    engine = DualTrackFusionEngine()
    std_event = engine.evaluate(
        farmer_id="farmer-7",
        hive_id="hive-varroa",
        season=ForageSeason.TRANSITION,
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capture_mode="STANDARD",
            varroa_per_100_bees=6.0,
        ),
        now_utc=NOW,
    )
    hd_event = engine.evaluate(
        farmer_id="farmer-7",
        hive_id="hive-varroa",
        season=ForageSeason.TRANSITION,
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capture_mode="HD_DIAGNOSTIC",
            varroa_per_100_bees=6.0,
        ),
        now_utc=NOW,
    )

    assert std_event.llr_breakdown["abscond"]["framesense_weighted"] == 0.0
    assert hd_event.llr_breakdown["abscond"]["framesense_weighted"] == 0.8
    assert "high_varroa_load" not in std_event.evidence["stressors"]
    assert "high_varroa_load" in hd_event.evidence["stressors"]


def test_corroboration_tier_gating_watch_vs_prepare_vs_imminent() -> None:
    engine = DualTrackFusionEngine()

    # Single-modality moderate swarm signal -> WATCH
    watch_event = engine.evaluate(
        farmer_id="farmer-8",
        hive_id="hive-tier",
        season=ForageSeason.NECTAR_FLOW,
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capped_queen_cells=1,  # +1.75 -> total logit -1.815 + 1.75 = -0.065 -> p ~ 0.484
        ),
        now_utc=NOW,
    )
    assert watch_event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert watch_event.tier == AlertTier.WATCH
    assert watch_event.evidence["swarm_corroborators"] == 1

    # Two corroborating modalities >= 0.70 -> PREPARE
    prepare_event = engine.evaluate(
        farmer_id="farmer-8",
        hive_id="hive-tier",
        season=ForageSeason.NECTAR_FLOW,
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=_growing_weights(),
            hourly_brood_temps_c=_stable_brood_temps(),
            hourly_ambient_temps_c=[25.0] * 24,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capped_queen_cells=1,
        ),
        now_utc=NOW,
    )
    assert prepare_event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert prepare_event.tier == AlertTier.PREPARE
    assert prepare_event.evidence["swarm_corroborators"] == 2

    # Two corroborating modalities + piping -> IMMINENT
    imminent_event = engine.evaluate(
        farmer_id="farmer-8",
        hive_id="hive-tier",
        season=ForageSeason.NECTAR_FLOW,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            piping_detected=True,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=_growing_weights(),
            hourly_brood_temps_c=_stable_brood_temps(),
            hourly_ambient_temps_c=[25.0] * 24,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capped_queen_cells=1,
        ),
        now_utc=NOW,
    )
    assert imminent_event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert imminent_event.tier == AlertTier.IMMINENT


def test_non_finite_telemetry_handled_safely() -> None:
    nan_weights = _growing_weights()
    nan_weights[10] = float("nan")
    assert compute_meikle_metrics(nan_weights).valid is False

    inf_weights = _growing_weights()
    inf_weights[-1] = float("inf")
    assert compute_meikle_metrics(inf_weights).valid is False

    nan_temps = _stable_brood_temps()
    nan_temps[5] = float("nan")
    assert compute_thermal_metrics(nan_temps, [25.0] * 24).valid is False

    # Non-finite ambient readings should be filtered without invalidating brood metrics
    mixed_ambient = [float("nan"), 24.0, float("inf"), 31.5, float("-inf")]
    thermal = compute_thermal_metrics(_stable_brood_temps(), mixed_ambient)
    assert thermal.valid is True
    assert thermal.ambient_max_24h_c == 31.5

    # NaN mic ratio and NaN mel_7d_prob must not crash or corrupt posteriors
    engine = DualTrackFusionEngine()
    event_bad_mic = engine.evaluate(
        farmer_id="farmer-9",
        hive_id="hive-nan",
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            mic_contact_artifact_ratio=float("nan"),
            mel_7d_prob=float("nan"),
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=NOW,
            hourly_weights_kg=nan_weights,
            hourly_brood_temps_c=nan_temps,
            hourly_ambient_temps_c=mixed_ambient,
        ),
        now_utc=NOW,
    )
    assert math.isfinite(event_bad_mic.p_swarm_reproductive)
    assert math.isfinite(event_bad_mic.p_abscond_stress)
    assert event_bad_mic.evidence["acoustics"]["reliability"] == 0.0
    assert event_bad_mic.evidence["plip"]["reliability"] == 0.0

    event_bad_mel = engine.evaluate(
        farmer_id="farmer-9",
        hive_id="hive-nan-mel",
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            mel_7d_prob=float("nan"),
            stft_14d_slope=float("inf"),
            piping_prob=float("nan"),
            circadian_agitation_z=float("nan"),
            spectral_flatness_delta=float("nan"),
        ),
        now_utc=NOW,
    )
    assert math.isfinite(event_bad_mel.p_swarm_reproductive)
    assert event_bad_mel.llr_breakdown["swarm"]["acoustics_weighted"] == 0.0
    assert sigmoid(float("nan")) == 0.5
    assert logit(float("nan")) == 0.0


def test_naive_datetime_normalized_to_utc() -> None:
    naive_now = datetime(2026, 6, 15, 12, 0, 0)
    aware_inspected = datetime(2026, 6, 14, 12, 0, 0, tzinfo=timezone.utc)
    naive_inspected = datetime(2026, 6, 14, 12, 0, 0)

    engine = DualTrackFusionEngine()
    event_mixed_1 = engine.evaluate(
        farmer_id="farmer-10",
        hive_id="hive-tz",
        framesense=FrameSenseSnapshot(inspected_at_utc=aware_inspected, queen_cups=3),
        now_utc=naive_now,
    )
    event_mixed_2 = engine.evaluate(
        farmer_id="farmer-10",
        hive_id="hive-tz",
        framesense=FrameSenseSnapshot(inspected_at_utc=naive_inspected, queen_cups=3),
        now_utc=NOW,
    )

    assert event_mixed_1.evidence["framesense"]["age_days"] == 1.0
    assert event_mixed_2.evidence["framesense"]["age_days"] == 1.0
    assert event_mixed_1.timestamp_utc.endswith("+00:00")


def test_to_contract_dict_schema_and_stdlib_only() -> None:
    engine = DualTrackFusionEngine()
    event = engine.evaluate(
        farmer_id="farmer-11",
        hive_id="hive-contract",
        now_utc=NOW,
    )
    payload = event.to_contract_dict()

    expected_keys = {
        "event_id",
        "timestamp_utc",
        "farmer_id",
        "hive_id",
        "track",
        "tier",
        "shadow_mode",
        "posteriors",
        "evidence",
        "llr_breakdown",
        "recommended_action_en",
        "recommended_action_sw",
    }
    assert set(payload.keys()) == expected_keys
    assert set(payload["posteriors"].keys()) == {"p_swarm_reproductive", "p_abscond_stress"}
    assert isinstance(payload["track"], str)
    assert isinstance(payload["tier"], str)

    # Verify multimodal_fusion.py imports ONLY Python standard library modules
    module_path = Path(__file__).resolve().parents[1] / "app" / "fusion" / "multimodal_fusion.py"
    tree = ast.parse(module_path.read_text(encoding="utf-8"))
    stdlib_modules = sys.stdlib_module_names
    imported_roots: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imported_roots.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            imported_roots.add(node.module.split(".")[0])

    non_stdlib = imported_roots - stdlib_modules
    assert non_stdlib == set(), f"Non-stdlib imports detected: {sorted(non_stdlib)}"


def test_clamp_nan_safety() -> None:
    assert clamp(float("nan"), 0.0, 1.0) == 0.0
    assert clamp(float("nan"), -1.4, 1.8) == 0.0
    assert clamp(float("nan"), 1.0, 2.0) == 1.0
    assert clamp(float("nan"), -3.0, -1.0) == -3.0
    assert clamp(float("inf"), -20.0, 20.0) == 20.0
    assert clamp(float("-inf"), -20.0, 20.0) == -20.0


def test_mic_contact_artifact_ratio_ieee754_boundary() -> None:
    engine = DualTrackFusionEngine()

    # Exact boundary: 1.0 - 1.25 * 0.68 == 0.1499999999999999 in float64
    at_boundary = engine.evaluate(
        farmer_id="farmer-12",
        hive_id="hive-boundary",
        season=ForageSeason.TRANSITION,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            piping_detected=True,
            piping_prob=0.95,
            mic_contact_artifact_ratio=0.68,
        ),
        now_utc=NOW,
    )
    assert math.isclose(at_boundary.evidence["acoustics"]["reliability"], 0.15, abs_tol=1e-4)
    assert at_boundary.llr_breakdown["swarm"]["acoustics_weighted"] > 0.0
    assert at_boundary.evidence["piping_active"] is True

    # Just past boundary: 1.0 - 1.25 * 0.69 == 0.1375 < 0.15 - 1e-9 -> dropped
    past_boundary = engine.evaluate(
        farmer_id="farmer-12",
        hive_id="hive-boundary",
        season=ForageSeason.TRANSITION,
        acoustics=AcousticSnapshot(
            timestamp_utc=NOW,
            piping_detected=True,
            piping_prob=0.95,
            mic_contact_artifact_ratio=0.69,
        ),
        now_utc=NOW,
    )
    assert past_boundary.evidence["acoustics"]["reliability"] == 0.0
    assert past_boundary.llr_breakdown["swarm"]["acoustics_weighted"] == 0.0
    assert past_boundary.evidence["piping_active"] is False


def test_capture_mode_case_insensitive_hd_diagnostic() -> None:
    engine = DualTrackFusionEngine()
    event = engine.evaluate(
        farmer_id="farmer-13",
        hive_id="hive-hd-case",
        season=ForageSeason.TRANSITION,
        framesense=FrameSenseSnapshot(
            inspected_at_utc=NOW,
            capture_mode=" hd_diagnostic ",
            varroa_per_100_bees=4.2,
        ),
        now_utc=NOW,
    )
    assert event.llr_breakdown["abscond"]["framesense_weighted"] == 0.8
    assert "high_varroa_load" in event.evidence["stressors"]
