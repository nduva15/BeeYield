"""
Dual-Track Bayesian Multimodal Fusion Engine (`app.fusion.multimodal_fusion`).

Decouples reproductive swarming (`SWARM_REPRODUCTIVE`) from stress-induced
absconding (`ABSCOND_STRESS`) using two independent bounded log-odds
accumulators parameterized for East African *Apis mellifera scutellata*.

Uses only the Python standard library so it can run inside the RabbitMQ
worker, FastAPI service, or edge gateway without extra numerical dependencies.
"""

from __future__ import annotations

import math
import statistics
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any


# ---------------------------------------------------------------------------
# Enums & Constants
# ---------------------------------------------------------------------------


class RiskTrack(str, Enum):
    NORMAL = "NORMAL"
    SWARM_REPRODUCTIVE = "SWARM_REPRODUCTIVE"
    ABSCOND_STRESS = "ABSCOND_STRESS"


class AlertTier(str, Enum):
    NONE = "NONE"
    WATCH = "WATCH"        # 7-28d -> Morning Apiary Brief
    PREPARE = "PREPARE"    # 3-7d  -> Utility Template + Comb Photo Prompt
    IMMINENT = "IMMINENT"  # 0-72h -> Critical Alert bypassing quiet hours


class ForageSeason(str, Enum):
    NECTAR_FLOW = "NECTAR_FLOW"
    TRANSITION = "TRANSITION"
    DRYLAND_DEARTH = "DRYLAND_DEARTH"


# Base daily priors for East African Apis mellifera scutellata
SEASONAL_PRIORS: dict[ForageSeason, dict[str, float]] = {
    ForageSeason.NECTAR_FLOW: {"swarm": 0.14, "abscond": 0.04},
    ForageSeason.TRANSITION: {"swarm": 0.08, "abscond": 0.08},
    ForageSeason.DRYLAND_DEARTH: {"swarm": 0.03, "abscond": 0.16},
}

# Clamping bounds prevent any single noisy modality from saturating a posterior
MODALITY_LLR_CAP = 3.2
TOTAL_LOGIT_CAP = 5.5
VISION_DECAY_TAU_DAYS = 7.0  # Queen-cell & crowding relevance decay window


# ---------------------------------------------------------------------------
# Math Utilities
# ---------------------------------------------------------------------------


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def sigmoid(x: float) -> float:
    x = clamp(x, -20.0, 20.0)
    return 1.0 / (1.0 + math.exp(-x))


def logit(p: float) -> float:
    p_safe = clamp(p, 1e-5, 1.0 - 1e-5)
    return math.log(p_safe / (1.0 - p_safe))


# ---------------------------------------------------------------------------
# Input Telemetry Contracts
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class AcousticSnapshot:
    """Outputs produced by pipeline_v5.py + multi-horizon acoustic models."""

    timestamp_utc: datetime
    # Multi-horizon swarm classifiers
    stft_14d_slope: float = 0.0            # Normalized upward slope in ~200 Hz STFT band [-1.0, +1.5]
    mel_7d_prob: float | None = None       # Calibrated 3-7d Mel/MFCC swarm classifier probability [0, 1]
    piping_prob: float = 0.0               # GAN-augmented LSTM queen piping probability [0, 1]
    piping_detected: bool = False
    # Circadian-normalized general acoustic health (PCEN / ACI / HNR / flatness)
    circadian_agitation_z: float = 0.0     # Z-score vs hive's own circadian baseline
    spectral_flatness_delta: float = 0.0   # Elevated flatness -> broadband stress/disturbance
    # Hardware quality guard (bee-contact artifact suppression)
    mic_contact_artifact_ratio: float = 0.0  # 0.0 (clean) -> 1.0 (fully corrupted by bees on mic)


@dataclass(frozen=True)
class PlipTelemetryWindow:
    """Hourly PLIP weight and ApiSense brood/ambient thermal arrays (oldest -> newest)."""

    timestamp_utc: datetime
    hourly_weights_kg: list[float] = field(default_factory=list)
    hourly_brood_temps_c: list[float] = field(default_factory=list)
    hourly_ambient_temps_c: list[float] = field(default_factory=list)
    harvest_logged_24h: bool = False  # Suppresses false absconding drop right after honey harvest


@dataclass(frozen=True)
class FrameSenseSnapshot:
    """Latest FrameSense v2 inspection output from /v1/analyze/comb."""

    inspected_at_utc: datetime
    capture_mode: str = "HD_DIAGNOSTIC"    # "STANDARD" | "HD_DIAGNOSTIC"
    adult_bee_count: int = 0
    bee_coverage_pct: float | None = None  # 0-100%
    crowding_index: float | None = None    # 0.0-1.0 normalized colony density
    drone_brood_pct: float = 0.0           # % of visible cells that are drone brood
    food_stores_pct: float | None = None   # (capped_honey + nectar + bee_bread) / visible_cells * 100
    brood_pattern_score: float | None = None  # 0.0 (spotty/failing) -> 1.0 (solid brood slab)
    queen_cups: int = 0
    capped_queen_cells: int = 0
    varroa_per_100_bees: float | None = None
    pest_flags: list[str] = field(default_factory=list)  # e.g. ["wax_moth_gallery", "chalkbrood_mummy"]


@dataclass(frozen=True)
class MeikleWeightMetrics:
    valid: bool
    wcraw_latest_kg: float | None = None
    wcraw_delta_7d_kg: float | None = None
    wa_amplitude_24h_kg: float | None = None
    acute_drop_2h_kg: float | None = None


@dataclass(frozen=True)
class ThermalMetrics:
    valid: bool
    brood_mean_24h_c: float | None = None
    brood_amplitude_ta_c: float | None = None
    thermal_instability_ti: float | None = None
    ambient_max_24h_c: float | None = None
    acute_brood_spike_c: float | None = None


# ---------------------------------------------------------------------------
# Signal Extraction: Meikle 25h Weight Detrending & Brood Thermoregulation
# ---------------------------------------------------------------------------


def compute_meikle_metrics(hourly_weights: list[float]) -> MeikleWeightMetrics:
    """
    Implements Meikle 25-hour running average detrending:
      - WCRAW(t): 25h moving average removing diurnal foraging oscillation
      - Wa: 24h peak-to-trough amplitude of detrended residual (foraging flight pulse)
      - wcraw_delta_7d_kg: multi-day mass gain/loss trend (up to 168h lookback)
      - acute_drop_2h_kg: abrupt short-term mass drop (swarm departure / abscond / theft)
    """
    n = len(hourly_weights)
    if n < 25:
        return MeikleWeightMetrics(valid=False)

    # Trailing 25-hour moving average series (WCRAW)
    wcraw_series: list[float] = []
    for idx in range(24, n):
        window = hourly_weights[idx - 24 : idx + 1]
        wcraw_series.append(sum(window) / 25.0)

    # Detrended residuals over the most recent 24h window
    recent_len = min(24, len(wcraw_series))
    residuals = [
        hourly_weights[n - recent_len + i] - wcraw_series[-recent_len + i]
        for i in range(recent_len)
    ]
    wa_amp = max(residuals) - min(residuals) if residuals else 0.0

    # Multi-day WCRAW trend (ideally 7d = 168h, gracefully adapts to available history >= 24h)
    lookback_idx = max(0, len(wcraw_series) - min(len(wcraw_series), 144))
    wcraw_delta = wcraw_series[-1] - wcraw_series[lookback_idx]

    acute_drop = hourly_weights[-1] - hourly_weights[-3] if n >= 3 else 0.0

    return MeikleWeightMetrics(
        valid=True,
        wcraw_latest_kg=round(wcraw_series[-1], 3),
        wcraw_delta_7d_kg=round(wcraw_delta, 3),
        wa_amplitude_24h_kg=round(wa_amp, 3),
        acute_drop_2h_kg=round(acute_drop, 3),
    )


def compute_thermal_metrics(
    hourly_brood_temps: list[float],
    hourly_ambient_temps: list[float],
) -> ThermalMetrics:
    """Computes brood temperature amplitude (Ta), instability (TI), and pre-takeoff spike."""
    if len(hourly_brood_temps) < 12:
        return ThermalMetrics(valid=False)

    recent = hourly_brood_temps[-24:]
    brood_mean = statistics.fmean(recent)
    brood_ta = max(recent) - min(recent)
    # TI: RMS deviation from optimal 34.5C honeybee brood setpoint
    ti = math.sqrt(sum((t - 34.5) ** 2 for t in recent) / len(recent))

    ambient_max = max(hourly_ambient_temps[-24:]) if hourly_ambient_temps else None

    # Pre-swarm takeoff signature: brief +1.0 to +2.5C brood spike above prior 12h mean
    acute_spike = 0.0
    if len(recent) >= 6:
        baseline = statistics.fmean(recent[:-2])
        acute_spike = max(recent[-2:]) - baseline

    return ThermalMetrics(
        valid=True,
        brood_mean_24h_c=round(brood_mean, 2),
        brood_amplitude_ta_c=round(brood_ta, 2),
        thermal_instability_ti=round(ti, 2),
        ambient_max_24h_c=round(ambient_max, 2) if ambient_max is not None else None,
        acute_brood_spike_c=round(acute_spike, 2),
    )


# ---------------------------------------------------------------------------
# Output Contract (Matches CEBA AI v2 PRD Section 6.2)
# ---------------------------------------------------------------------------


@dataclass
class FusionEvent:
    event_id: str
    timestamp_utc: str
    farmer_id: str
    hive_id: str
    track: RiskTrack
    tier: AlertTier
    shadow_mode: bool
    p_swarm_reproductive: float
    p_abscond_stress: float
    evidence: dict[str, Any]
    llr_breakdown: dict[str, dict[str, float]]
    recommended_action_en: str
    recommended_action_sw: str

    def to_contract_dict(self) -> dict[str, Any]:
        return {
            "event_id": self.event_id,
            "timestamp_utc": self.timestamp_utc,
            "farmer_id": self.farmer_id,
            "hive_id": self.hive_id,
            "track": self.track.value,
            "tier": self.tier.value,
            "shadow_mode": self.shadow_mode,
            "posteriors": {
                "p_swarm_reproductive": round(self.p_swarm_reproductive, 4),
                "p_abscond_stress": round(self.p_abscond_stress, 4),
            },
            "evidence": self.evidence,
            "llr_breakdown": self.llr_breakdown,
            "recommended_action_en": self.recommended_action_en,
            "recommended_action_sw": self.recommended_action_sw,
        }


# ---------------------------------------------------------------------------
# Dual-Track Bayesian Multimodal Fusion Engine
# ---------------------------------------------------------------------------


class DualTrackFusionEngine:
    """
    Computes independent Bayesian log-odds posteriors for:
      1. SWARM_REPRODUCTIVE (strong colony preparing to split)
      2. ABSCOND_STRESS (A. m. scutellata colony abandoning nest under stress)

    Enforces modality reliability weights, temporal decay on FrameSense vision,
    multi-modality corroboration gates, and PRD shadow-mode governance.
    """

    def __init__(self, swarm_shadow_mode: bool = True) -> None:
        # Per PRD v2 release gate: SWARM_REPRODUCTIVE stays in shadow mode
        # until cohort proves >=70% recall at 5-7d lead time and <=1 FP/hive/month.
        self.swarm_shadow_mode = swarm_shadow_mode

    def evaluate(
        self,
        farmer_id: str,
        hive_id: str,
        season: ForageSeason = ForageSeason.TRANSITION,
        acoustics: AcousticSnapshot | None = None,
        plip: PlipTelemetryWindow | None = None,
        framesense: FrameSenseSnapshot | None = None,
        now_utc: datetime | None = None,
    ) -> FusionEvent:
        now = now_utc or datetime.now(timezone.utc)
        priors = SEASONAL_PRIORS[season]

        swarm_prior_logit = logit(priors["swarm"])
        abscond_prior_logit = logit(priors["abscond"])

        # 1. Extract deterministic physical telemetry metrics
        weight_m = compute_meikle_metrics(plip.hourly_weights_kg) if plip else MeikleWeightMetrics(valid=False)
        thermal_m = (
            compute_thermal_metrics(plip.hourly_brood_temps_c, plip.hourly_ambient_temps_c)
            if plip
            else ThermalMetrics(valid=False)
        )

        # 2. Compute per-modality LLRs with reliability / freshness weights
        ac_swarm, ac_abscond, ac_weight = self._score_acoustics(acoustics)
        pl_swarm, pl_abscond, pl_weight = self._score_plip(
            weight_m,
            thermal_m,
            harvest_logged=plip.harvest_logged_24h if plip else False,
        )
        vs_swarm, vs_abscond, vs_weight, photo_age_days = self._score_framesense(framesense, now)

        # 3. Accumulate bounded log-odds posteriors
        swarm_logit = clamp(
            swarm_prior_logit + ac_weight * ac_swarm + pl_weight * pl_swarm + vs_weight * vs_swarm,
            -TOTAL_LOGIT_CAP,
            TOTAL_LOGIT_CAP,
        )
        abscond_logit = clamp(
            abscond_prior_logit + ac_weight * ac_abscond + pl_weight * pl_abscond + vs_weight * vs_abscond,
            -TOTAL_LOGIT_CAP,
            TOTAL_LOGIT_CAP,
        )

        p_swarm = sigmoid(swarm_logit)
        p_abscond = sigmoid(abscond_logit)

        # 4. Count corroborating modalities pushing positive evidence (>= +0.35 weighted LLR)
        swarm_corroborators = sum(
            1
            for val in (ac_weight * ac_swarm, pl_weight * pl_swarm, vs_weight * vs_swarm)
            if val >= 0.35
        )
        abscond_corroborators = sum(
            1
            for val in (ac_weight * ac_abscond, pl_weight * pl_abscond, vs_weight * vs_abscond)
            if val >= 0.35
        )

        # 5. Resolve primary track, alert tier, and shadow-mode governance
        track, tier = self._classify_track_and_tier(
            p_swarm=p_swarm,
            p_abscond=p_abscond,
            swarm_corroborators=swarm_corroborators,
            abscond_corroborators=abscond_corroborators,
            acoustics=acoustics,
            weight_m=weight_m,
            thermal_m=thermal_m,
        )

        shadow_mode = self.swarm_shadow_mode if track == RiskTrack.SWARM_REPRODUCTIVE else False

        evidence = {
            "season": season.value,
            "acoustic_weight": round(ac_weight, 3),
            "acoustic_stft_14d_slope": acoustics.stft_14d_slope if acoustics else None,
            "acoustic_mel_7d_prob": acoustics.mel_7d_prob if acoustics else None,
            "piping_detected": acoustics.piping_detected if acoustics else False,
            "weight_7d_wcraw_delta_kg": weight_m.wcraw_delta_7d_kg,
            "weight_24h_wa_kg": weight_m.wa_amplitude_24h_kg,
            "weight_acute_drop_2h_kg": weight_m.acute_drop_2h_kg,
            "brood_temp_mean_c": thermal_m.brood_mean_24h_c,
            "brood_temp_ta_c": thermal_m.brood_amplitude_ta_c,
            "brood_temp_ti": thermal_m.thermal_instability_ti,
            "framesense_age_days": round(photo_age_days, 2) if photo_age_days is not None else None,
            "framesense_weight": round(vs_weight, 3),
            "latest_framesense_queen_cells": framesense.capped_queen_cells if framesense else 0,
            "latest_framesense_bee_coverage_pct": framesense.bee_coverage_pct if framesense else None,
            "swarm_corroborating_modalities": swarm_corroborators,
            "abscond_corroborating_modalities": abscond_corroborators,
        }

        llr_breakdown = {
            "swarm_reproductive": {
                "prior_logit": round(swarm_prior_logit, 3),
                "acoustics": round(ac_weight * ac_swarm, 3),
                "plip_weight_thermal": round(pl_weight * pl_swarm, 3),
                "framesense_vision": round(vs_weight * vs_swarm, 3),
                "final_logit": round(swarm_logit, 3),
            },
            "abscond_stress": {
                "prior_logit": round(abscond_prior_logit, 3),
                "acoustics": round(ac_weight * ac_abscond, 3),
                "plip_weight_thermal": round(pl_weight * pl_abscond, 3),
                "framesense_vision": round(vs_weight * vs_abscond, 3),
                "final_logit": round(abscond_logit, 3),
            },
        }

        action_en, action_sw = self._build_actions(track, tier, evidence, framesense)

        return FusionEvent(
            event_id=f"fus_{uuid.uuid4().hex[:12].upper()}",
            timestamp_utc=now.isoformat().replace("+00:00", "Z"),
            farmer_id=farmer_id,
            hive_id=hive_id,
            track=track,
            tier=tier,
            shadow_mode=shadow_mode,
            p_swarm_reproductive=p_swarm,
            p_abscond_stress=p_abscond,
            evidence=evidence,
            llr_breakdown=llr_breakdown,
            recommended_action_en=action_en,
            recommended_action_sw=action_sw,
        )

    # -----------------------------------------------------------------------
    # Modality 1: Multi-Horizon Acoustics
    # -----------------------------------------------------------------------

    def _score_acoustics(self, ac: AcousticSnapshot | None) -> tuple[float, float, float]:
        if ac is None:
            return 0.0, 0.0, 0.0

        # Suppress acoustic trust when bees crawl directly on microphone mesh
        reliability = clamp(1.0 - 1.25 * ac.mic_contact_artifact_ratio, 0.0, 1.0)
        if reliability < 0.15:
            return 0.0, 0.0, 0.0

        swarm_llr = 0.0
        abscond_llr = 0.0

        # 14-28d long-horizon STFT ~200 Hz ramp
        if ac.stft_14d_slope >= 0.25:
            swarm_llr += clamp((ac.stft_14d_slope - 0.15) * 2.2, 0.0, 1.3)

        # 3-7d Mel/MFCC calibrated swarm classifier (dampened log-odds)
        if ac.mel_7d_prob is not None:
            mel_llr = clamp(logit(ac.mel_7d_prob) * 0.55, -1.4, 1.8)
            swarm_llr += mel_llr

        # 0-72h GAN-augmented LSTM queen piping / tooting (highly specific to swarming)
        if ac.piping_detected or ac.piping_prob >= 0.75:
            swarm_llr += 2.1
            abscond_llr -= 0.7  # Active queen piping argues against stress abandonment

        # General circadian agitation (PCEN / ACI / HNR anomaly)
        if ac.circadian_agitation_z >= 2.0:
            # Broadband noisy agitation without harmonic swarm progression leans toward stress
            if ac.spectral_flatness_delta >= 0.15 and not ac.piping_detected:
                abscond_llr += clamp((ac.circadian_agitation_z - 1.5) * 0.65, 0.0, 1.6)
            else:
                swarm_llr += 0.35
                abscond_llr += 0.35

        return (
            clamp(swarm_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            clamp(abscond_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            reliability,
        )

    # -----------------------------------------------------------------------
    # Modality 2: PLIP Weight (Meikle 25h) + ApiSense Brood Thermoregulation
    # -----------------------------------------------------------------------

    def _score_plip(
        self,
        w: MeikleWeightMetrics,
        t: ThermalMetrics,
        harvest_logged: bool,
    ) -> tuple[float, float, float]:
        if not w.valid and not t.valid:
            return 0.0, 0.0, 0.0

        swarm_llr = 0.0
        abscond_llr = 0.0
        reliability = 1.0 if (w.valid and t.valid) else 0.75

        if w.valid and w.wcraw_delta_7d_kg is not None and w.wa_amplitude_24h_kg is not None:
            # Strong nectar gain + vigorous foraging pulse -> reproductive capacity
            if w.wcraw_delta_7d_kg >= 1.2:
                swarm_llr += 0.9
                abscond_llr -= 0.8
            elif w.wcraw_delta_7d_kg <= -0.8 and not harvest_logged:
                # Sustained food/mass depletion -> A. m. scutellata absconding pressure
                swarm_llr -= 1.0
                abscond_llr += clamp(abs(w.wcraw_delta_7d_kg) * 0.75, 0.5, 1.8)

            # Active diurnal flight pulse (Wa)
            if w.wa_amplitude_24h_kg >= 0.35:
                swarm_llr += 0.35
            elif w.wa_amplitude_24h_kg <= 0.08:
                # Collapsed foraging activity
                swarm_llr -= 0.45
                abscond_llr += 0.75

            # Acute mass drop over 2h (unlogged by harvest)
            if w.acute_drop_2h_kg is not None and w.acute_drop_2h_kg <= -0.75 and not harvest_logged:
                # Differentiate acute drop using thermal stability below
                if t.valid and t.brood_amplitude_ta_c is not None and t.brood_amplitude_ta_c >= 2.2:
                    abscond_llr += 1.4
                else:
                    swarm_llr += 0.6
                    abscond_llr += 0.6

        if t.valid and t.brood_amplitude_ta_c is not None and t.brood_mean_24h_c is not None:
            # Tight brood thermoregulation (Ta <= 1.2C around 34.5C) -> strong, healthy brood nest
            if t.brood_amplitude_ta_c <= 1.2 and 33.2 <= t.brood_mean_24h_c <= 35.8:
                swarm_llr += 0.45
                abscond_llr -= 0.65
            # Widening Ta or brood chilling -> brood abandonment / queenlessness / absconding
            elif t.brood_amplitude_ta_c >= 2.2 or t.brood_mean_24h_c < 31.8:
                swarm_llr -= 1.2
                abscond_llr += 1.55

            # Brief thermal spike immediately preceding swarm takeoff
            if t.acute_brood_spike_c is not None and t.acute_brood_spike_c >= 1.1:
                swarm_llr += 0.85

            # Severe dryland heat stress on hive
            if t.ambient_max_24h_c is not None and t.ambient_max_24h_c >= 37.5 and t.brood_mean_24h_c >= 36.8:
                abscond_llr += 0.9

        return (
            clamp(swarm_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            clamp(abscond_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            reliability,
        )

    # -----------------------------------------------------------------------
    # Modality 3: FrameSense v2 Visual Priors (With Exponential Age Decay)
    # -----------------------------------------------------------------------

    def _score_framesense(
        self,
        fs: FrameSenseSnapshot | None,
        now_utc: datetime,
    ) -> tuple[float, float, float, float | None]:
        if fs is None:
            return 0.0, 0.0, 0.0, None

        age_seconds = max(0.0, (now_utc - fs.inspected_at_utc).total_seconds())
        age_days = age_seconds / 86400.0
        freshness = math.exp(-age_days / VISION_DECAY_TAU_DAYS)

        if freshness < 0.08:
            return 0.0, 0.0, 0.0, age_days

        swarm_llr = 0.0
        abscond_llr = 0.0

        # Direct visual swarm confirmation: queen cups and capped queen cells
        if fs.capped_queen_cells >= 1:
            swarm_llr += min(2.4, 1.5 + 0.45 * (fs.capped_queen_cells - 1))
            abscond_llr -= 0.6
        elif fs.queen_cups >= 2:
            swarm_llr += 0.85

        # Reproductive build-up: drone brood expansion & high adult bee crowding
        if fs.drone_brood_pct >= 4.0:
            swarm_llr += clamp((fs.drone_brood_pct - 3.0) * 0.22, 0.2, 0.9)

        if fs.bee_coverage_pct is not None:
            if fs.bee_coverage_pct >= 75.0:
                swarm_llr += 0.95
                abscond_llr -= 0.7
            elif fs.bee_coverage_pct <= 25.0:
                swarm_llr -= 1.1
                abscond_llr += 0.95

        # Food store depletion strongly drives dryland absconding
        if fs.food_stores_pct is not None:
            if fs.food_stores_pct <= 15.0:
                swarm_llr -= 0.95
                abscond_llr += 1.35
            elif fs.food_stores_pct >= 45.0:
                swarm_llr += 0.35
                abscond_llr -= 0.5

        # Spotty brood pattern & pest pressure (HD mode only for Varroa)
        if fs.brood_pattern_score is not None and fs.brood_pattern_score <= 0.55:
            swarm_llr -= 0.5
            abscond_llr += 0.85

        if fs.capture_mode == "HD_DIAGNOSTIC" and fs.varroa_per_100_bees is not None:
            if fs.varroa_per_100_bees >= 3.0:
                abscond_llr += clamp((fs.varroa_per_100_bees - 2.0) * 0.35, 0.4, 1.2)

        if fs.pest_flags:
            abscond_llr += min(1.3, 0.65 * len(fs.pest_flags))

        return (
            clamp(swarm_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            clamp(abscond_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            freshness,
            age_days,
        )

    # -----------------------------------------------------------------------
    # Decision Logic: Track Resolution & Corroboration-Gated Tiers
    # -----------------------------------------------------------------------

    def _classify_track_and_tier(
        self,
        p_swarm: float,
        p_abscond: float,
        swarm_corroborators: int,
        abscond_corroborators: int,
        acoustics: AcousticSnapshot | None,
        weight_m: MeikleWeightMetrics,
        thermal_m: ThermalMetrics,
    ) -> tuple[RiskTrack, AlertTier]:
        # Select dominant risk track if either exceeds Watch threshold (0.45)
        if max(p_swarm, p_abscond) < 0.45:
            return RiskTrack.NORMAL, AlertTier.NONE

        if p_swarm >= p_abscond:
            track = RiskTrack.SWARM_REPRODUCTIVE
            piping_active = bool(acoustics and (acoustics.piping_detected or acoustics.piping_prob >= 0.75))
            thermal_spike = bool(
                thermal_m.valid
                and thermal_m.acute_brood_spike_c is not None
                and thermal_m.acute_brood_spike_c >= 1.1
            )

            # IMMINENT requires high posterior + either active queen piping or multi-modality + takeoff cue
            if p_swarm >= 0.85 and (piping_active or (swarm_corroborators >= 2 and thermal_spike)):
                return track, AlertTier.IMMINENT
            # PREPARE requires >=0.70 and at least 2 modalities (or >=0.82 single strong modality)
            if (p_swarm >= 0.70 and swarm_corroborators >= 2) or p_swarm >= 0.82:
                return track, AlertTier.PREPARE
            return track, AlertTier.WATCH

        # ABSCOND_STRESS track
        track = RiskTrack.ABSCOND_STRESS
        acute_chilling_or_drop = bool(
            (thermal_m.valid and thermal_m.brood_mean_24h_c is not None and thermal_m.brood_mean_24h_c < 31.5)
            or (weight_m.valid and weight_m.acute_drop_2h_kg is not None and weight_m.acute_drop_2h_kg <= -0.8)
        )

        if p_abscond >= 0.82 and (abscond_corroborators >= 2 or acute_chilling_or_drop):
            return track, AlertTier.IMMINENT
        if (p_abscond >= 0.68 and abscond_corroborators >= 2) or p_abscond >= 0.80:
            return track, AlertTier.PREPARE
        return track, AlertTier.WATCH

    # -----------------------------------------------------------------------
    # Grounded EN / SW Field Action Generator
    # -----------------------------------------------------------------------

    def _build_actions(
        self,
        track: RiskTrack,
        tier: AlertTier,
        evidence: dict[str, Any],
        fs: FrameSenseSnapshot | None,
    ) -> tuple[str, str]:
        if track == RiskTrack.NORMAL:
            return (
                "Colony metrics look steady. Continue routine weekly checks.",
                "Vipimo vya kundi viko sawa. Endelea na ukaguzi wa kawaida wa kila wiki.",
            )

        if track == RiskTrack.SWARM_REPRODUCTIVE:
            q_cells = evidence["latest_framesense_queen_cells"]
            if tier == AlertTier.IMMINENT:
                return (
                    "Imminent swarm signal (queen piping/takeoff surge). Split colony immediately, remove excess queen cells, or position a bait hive.",
                    "Dalili za karibu za kundi kugawanyika. Gawanya kundi mara moja, punguza seli za ziada za malkia, au weka mzinga wa kunasa kundi.",
                )
            if tier == AlertTier.PREPARE:
                qc_note_en = f" with {q_cells} capped queen cells" if q_cells > 0 else ""
                qc_note_sw = f" na seli {q_cells} za malkia" if q_cells > 0 else ""
                return (
                    f"Strong pre-swarm signal{qc_note_en}. Inspect brood frames today, add a honey super, or plan a controlled split.",
                    f"Dalili kali za kundi kujiandaa kugawanyika{qc_note_sw}. Kagua fremu za watoto leo, ongeza boksi la juu, au panga kugawanya kundi.",
                )
            return (
                "Early swarm buildup detected (rising 200 Hz acoustics/crowding). Send an HD comb photo on your next inspection to check for queen cups.",
                "Dalili za awali za kundi kuongezeka. Tuma picha ya HD ya sega ukikagua ili tuangalie vikombe vya malkia.",
            )

        # ABSCOND_STRESS actions tailored to observed stressors
        stressors_en: list[str] = []
        stressors_sw: list[str] = []
        if evidence["brood_temp_ta_c"] is not None and evidence["brood_temp_ta_c"] >= 2.2:
            stressors_en.append("check brood/queen status and add hive shade")
            stressors_sw.append("kagua hali ya malkia/watoto na ongeza kivuli")
        if (evidence["weight_7d_wcraw_delta_kg"] is not None and evidence["weight_7d_wcraw_delta_kg"] <= -0.8) or (
            fs and fs.food_stores_pct is not None and fs.food_stores_pct <= 15.0
        ):
            stressors_en.append("provide sugar syrup and clean water")
            stressors_sw.append("wape shira ya sukari na maji safi")
        if fs and (fs.pest_flags or (fs.varroa_per_100_bees or 0) >= 3.0):
            stressors_en.append("inspect for safari ants, wax moth, and Varroa")
            stressors_sw.append("kagua siafu, nondo wa nta, na wadudu wa Varroa")

        if not stressors_en:
            stressors_en.append("inspect stand for ants, shade hive, and check food stores")
            stressors_sw.append("kagua siafu kwenye stendi, ongeza kivuli, na angalia chakula")

        urgency_en = "Urgent absconding risk: " if tier == AlertTier.IMMINENT else "Elevated absconding stress: "
        urgency_sw = "Hatari ya haraka ya nyuki kuhama: " if tier == AlertTier.IMMINENT else "Dalili za msongo wa nyuki kuhama: "
        return (
            urgency_en + "; ".join(stressors_en) + ".",
            urgency_sw + "; ".join(stressors_sw) + ".",
        )
