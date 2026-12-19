"""Verification suite for the stdlib-only Dual-Track Bayesian Fusion Engine."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

from app.fusion.multimodal_fusion import (
    AcousticSnapshot,
    AlertTier,
    DualTrackFusionEngine,
    ForageSeason,
    FrameSenseSnapshot,
    PlipTelemetryWindow,
    RiskTrack,
)


def _healthy_weights(start_kg: float = 28.0, slope_per_h: float = 0.015, hours: int = 168) -> list[float]:
    """Synthetic weight series with diurnal foraging oscillation (+/-0.35 kg)."""
    return [
        start_kg + slope_per_h * h + 0.35 * math.sin(2 * math.pi * h / 24.0)
        for h in range(hours)
    ]


def _declining_weights(start_kg: float = 24.0, slope_per_h: float = -0.014, hours: int = 168) -> list[float]:
    """Synthetic dearth/stressed weight series with collapsed diurnal amplitude."""
    return [
        start_kg + slope_per_h * h + 0.03 * math.sin(2 * math.pi * h / 24.0)
        for h in range(hours)
    ]


def test_reproductive_swarm_separation_and_shadow_mode() -> None:
    now = datetime(2026, 12, 19, 6, 15, tzinfo=timezone.utc)
    engine = DualTrackFusionEngine(swarm_shadow_mode=True)

    event = engine.evaluate(
        farmer_id="frm_104",
        hive_id="KIB-H12",
        season=ForageSeason.NECTAR_FLOW,
        acoustics=AcousticSnapshot(
            timestamp_utc=now,
            stft_14d_slope=0.45,
            mel_7d_prob=0.84,
            piping_detected=False,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=now,
            hourly_weights_kg=_healthy_weights(),
            hourly_brood_temps_c=[34.6 + (0.2 if h % 2 == 0 else -0.2) for h in range(48)],
            hourly_ambient_temps_c=[26.0] * 48,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=now - timedelta(days=1),
            bee_coverage_pct=84.0,
            drone_brood_pct=6.2,
            food_stores_pct=52.0,
            capped_queen_cells=2,
        ),
        now_utc=now,
    )

    assert event.track == RiskTrack.SWARM_REPRODUCTIVE
    assert event.tier == AlertTier.PREPARE
    assert event.shadow_mode is True
    assert event.p_swarm_reproductive > 0.85
    assert event.p_abscond_stress < 0.15


def test_absconding_stress_separates_cleanly_from_swarm() -> None:
    now = datetime(2026, 12, 19, 6, 15, tzinfo=timezone.utc)
    engine = DualTrackFusionEngine(swarm_shadow_mode=True)

    # Widening brood temp amplitude (Ta = 4.2C) + chilling + weight loss + low food
    brood_temps = [30.2 if h % 6 == 0 else 34.4 for h in range(48)]

    event = engine.evaluate(
        farmer_id="frm_104",
        hive_id="KIB-H19",
        season=ForageSeason.DRYLAND_DEARTH,
        acoustics=AcousticSnapshot(
            timestamp_utc=now,
            stft_14d_slope=0.0,
            mel_7d_prob=0.12,
            circadian_agitation_z=2.9,
            spectral_flatness_delta=0.28,
        ),
        plip=PlipTelemetryWindow(
            timestamp_utc=now,
            hourly_weights_kg=_declining_weights(),
            hourly_brood_temps_c=brood_temps,
            hourly_ambient_temps_c=[38.5] * 48,
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=now - timedelta(days=2),
            bee_coverage_pct=22.0,
            food_stores_pct=11.0,
            brood_pattern_score=0.45,
            pest_flags=["wax_moth_gallery"],
        ),
        now_utc=now,
    )

    assert event.track == RiskTrack.ABSCOND_STRESS
    assert event.tier in (AlertTier.PREPARE, AlertTier.IMMINENT)
    assert event.shadow_mode is False  # Absconding alerts remain live
    assert event.p_abscond_stress > 0.85
    assert event.p_swarm_reproductive < 0.10


def test_stale_framesense_and_mic_contact_artifacts_are_attenuated() -> None:
    now = datetime(2026, 12, 19, 6, 15, tzinfo=timezone.utc)
    engine = DualTrackFusionEngine(swarm_shadow_mode=True)

    event = engine.evaluate(
        farmer_id="frm_104",
        hive_id="KIB-H04",
        season=ForageSeason.TRANSITION,
        acoustics=AcousticSnapshot(
            timestamp_utc=now,
            mel_7d_prob=0.95,
            piping_detected=True,
            mic_contact_artifact_ratio=0.90,  # Bees crawling on mic -> trust drops to 0
        ),
        framesense=FrameSenseSnapshot(
            inspected_at_utc=now - timedelta(days=25),  # Too old to trigger fresh alert
            capped_queen_cells=3,
        ),
        now_utc=now,
    )

    assert event.evidence["acoustic_weight"] == 0.0
    assert event.evidence["framesense_weight"] == 0.0
    assert event.track == RiskTrack.NORMAL
    assert event.tier == AlertTier.NONE
