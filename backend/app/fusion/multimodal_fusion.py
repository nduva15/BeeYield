"""Stdlib-only Dual-Track Multimodal Bayesian Fusion Engine.

Separates reproductive swarming (`SWARM_REPRODUCTIVE`) from stress-driven
absconding (`ABSCOND_STRESS`) by fusing three asynchronous modalities in
log-odds space with seasonal priors, reliability attenuation, exponential
vision decay, and strict non-finite/timezone guards:

1. Acoustics (`AcousticSnapshot`): 14d STFT slope, 7d mel probability,
   queen piping detection, circadian agitation z-score, spectral flatness
   shift, and microphone contact-artifact gating.
2. PLIP telemetry (`PlipTelemetryWindow`): Meikle 25-hour moving-average
   weight detrending (`WCRAW`, diurnal `Wa`, acute 2h drop) and brood
   thermoregulation metrics (`Ta`, RMS instability `TI`, ambient heat ceiling,
   acute pre-swarm brood spike).
3. FrameSense vision (`FrameSenseSnapshot`): capped queen cells, queen cups,
   drone brood share, adult bee coverage, food stores, brood pattern score,
   HD diagnostic varroa gating, and pest flags with exponential freshness decay.

This module intentionally uses ONLY the Python standard library so it can run
in lightweight backend/worker runtimes without numpy or scipy.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
import math
import os
import statistics
from typing import Any, Dict, List, Optional, Sequence, Tuple
import uuid


# ---------------------------------------------------------------------------
# Enums & Constants
# ---------------------------------------------------------------------------


class RiskTrack(str, Enum):
    """Primary colony event track."""

    NORMAL = "NORMAL"
    SWARM_REPRODUCTIVE = "SWARM_REPRODUCTIVE"
    ABSCOND_STRESS = "ABSCOND_STRESS"


class AlertTier(str, Enum):
    """Action urgency tier for an evaluated risk track."""

    NONE = "NONE"
    WATCH = "WATCH"
    PREPARE = "PREPARE"
    IMMINENT = "IMMINENT"


class ForageSeason(str, Enum):
    """Seasonal forage regime governing base-rate priors."""

    NECTAR_FLOW = "NECTAR_FLOW"
    TRANSITION = "TRANSITION"
    DRYLAND_DEARTH = "DRYLAND_DEARTH"


SEASONAL_PRIORS: Dict[ForageSeason, Dict[str, float]] = {
    ForageSeason.NECTAR_FLOW: {"swarm": 0.14, "abscond": 0.04},
    ForageSeason.TRANSITION: {"swarm": 0.08, "abscond": 0.08},
    ForageSeason.DRYLAND_DEARTH: {"swarm": 0.03, "abscond": 0.16},
}

MODALITY_LLR_CAP = 3.2
TOTAL_LOGIT_CAP = 5.5
VISION_DECAY_TAU_DAYS = 7.0

VALID_QUEEN_CELL_TYPES = frozenset(
    {"play_cup", "swarm_margin", "supersedure_or_emergency_face", "unknown"}
)


def normalize_queen_cell_type(raw_type: Optional[str]) -> str:
    """Normalize queen-cell clinical classification to the canonical 4-value enum."""
    val = str(raw_type or "unknown").strip().lower()
    if val in VALID_QUEEN_CELL_TYPES:
        return val
    if any(tok in val for tok in ("supersed", "emergency", "face")):
        return "supersedure_or_emergency_face"
    if "play" in val:
        return "play_cup"
    if any(tok in val for tok in ("swarm", "margin", "bottom")):
        return "swarm_margin"
    return "unknown"


def _default_shadow_mode_from_env() -> bool:
    raw = os.getenv("SWARM_ALERT_SHADOW_MODE", "true").strip().lower()
    return raw not in {"0", "false", "no", "off"}


# ---------------------------------------------------------------------------
# Math & Datetime Utilities
# ---------------------------------------------------------------------------


def clamp(value: float, low: float, high: float) -> float:
    """Clamp `value` to the closed interval `[low, high]`.

    Returns `0.0` for `NaN` when `0.0` lies within `[low, high]`, else `low`.
    """
    if math.isnan(value):
        return 0.0 if low <= 0.0 <= high else low
    return max(low, min(high, value))


def sigmoid(x: float) -> float:
    """Numerically safe logistic sigmoid with input clamped to `[-20, 20]`."""
    if math.isnan(x):
        return 0.5
    clamped = clamp(x, -20.0, 20.0)
    return 1.0 / (1.0 + math.exp(-clamped))


def logit(p: float) -> float:
    """Numerically safe log-odds transform with `p` clamped to `[1e-5, 1-1e-5]`."""
    if math.isnan(p):
        return 0.0
    clamped = clamp(p, 1e-5, 1.0 - 1e-5)
    return math.log(clamped / (1.0 - clamped))


def _ensure_utc(dt: datetime) -> datetime:
    """Normalize naive datetimes to UTC and convert aware datetimes to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _is_finite(value: Optional[float]) -> bool:
    """Return True when `value` is a finite float/int."""
    return value is not None and math.isfinite(value)


# ---------------------------------------------------------------------------
# Frozen Input & Derived Metric Dataclasses
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class AcousticSnapshot:
    """Summarized acoustic features from continuous hive audio."""

    timestamp_utc: datetime
    stft_14d_slope: float = 0.0
    mel_7d_prob: Optional[float] = None
    piping_prob: float = 0.0
    piping_detected: bool = False
    circadian_agitation_z: float = 0.0
    spectral_flatness_delta: float = 0.0
    mic_contact_artifact_ratio: float = 0.0


@dataclass(frozen=True)
class PlipTelemetryWindow:
    """Hourly scale and temperature telemetry window from PLIP sensors."""

    timestamp_utc: datetime
    hourly_weights_kg: List[float] = field(default_factory=list)
    hourly_brood_temps_c: List[float] = field(default_factory=list)
    hourly_ambient_temps_c: List[float] = field(default_factory=list)
    harvest_logged_24h: bool = False


@dataclass(frozen=True)
class FrameSenseSnapshot:
    """Computer-vision frame inspection metrics from FrameSense."""

    inspected_at_utc: datetime
    capture_mode: str = "HD_DIAGNOSTIC"
    adult_bee_count: int = 0
    bee_coverage_pct: Optional[float] = None
    crowding_index: Optional[float] = None
    drone_brood_pct: float = 0.0
    food_stores_pct: Optional[float] = None
    brood_pattern_score: Optional[float] = None
    queen_cups: int = 0
    capped_queen_cells: int = 0
    queen_cell_type: str = "unknown"
    varroa_per_100_bees: Optional[float] = None
    pest_flags: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class MeikleWeightMetrics:
    """Derived Meikle 25-hour moving-average weight features."""

    valid: bool
    wcraw_latest_kg: Optional[float] = None
    wcraw_delta_7d_kg: Optional[float] = None
    wa_amplitude_24h_kg: Optional[float] = None
    acute_drop_2h_kg: Optional[float] = None


@dataclass(frozen=True)
class ThermalMetrics:
    """Derived brood and ambient thermoregulation features."""

    valid: bool
    brood_mean_24h_c: Optional[float] = None
    brood_amplitude_ta_c: Optional[float] = None
    thermal_instability_ti: Optional[float] = None
    ambient_max_24h_c: Optional[float] = None
    acute_brood_spike_c: Optional[float] = None


@dataclass(frozen=True)
class FusionEvent:
    """Evaluated dual-track fusion event emitted by `DualTrackFusionEngine`."""

    event_id: str
    timestamp_utc: str
    farmer_id: str
    hive_id: str
    track: RiskTrack
    tier: AlertTier
    shadow_mode: bool
    p_swarm_reproductive: float
    p_abscond_stress: float
    evidence: Dict[str, Any]
    llr_breakdown: Dict[str, Dict[str, float]]
    recommended_action_en: str
    recommended_action_sw: str

    def to_contract_dict(self) -> Dict[str, Any]:
        """Serialize to the canonical downstream API/event contract dict."""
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
# Signal Extraction
# ---------------------------------------------------------------------------


def compute_meikle_metrics(hourly_weights: Sequence[float]) -> MeikleWeightMetrics:
    """Compute trailing 25-hour Meikle weight metrics from hourly readings.

    Returns `valid=False` when fewer than 25 readings are supplied or when any
    reading is non-finite (`NaN`/`Inf`).
    """
    if len(hourly_weights) < 25 or not all(math.isfinite(w) for w in hourly_weights):
        return MeikleWeightMetrics(valid=False)

    wcraw_series: List[float] = [
        statistics.fmean(hourly_weights[idx - 24 : idx + 1])
        for idx in range(24, len(hourly_weights))
    ]

    start_idx = max(24, len(hourly_weights) - 24)
    residuals = [
        hourly_weights[idx] - wcraw_series[idx - 24]
        for idx in range(start_idx, len(hourly_weights))
    ]
    wa_amp = max(residuals) - min(residuals) if residuals else 0.0

    lookback_idx = max(0, len(wcraw_series) - min(len(wcraw_series), 144))
    wcraw_delta_7d = wcraw_series[-1] - wcraw_series[lookback_idx]

    acute_drop_2h = (
        hourly_weights[-1] - hourly_weights[-3] if len(hourly_weights) >= 3 else 0.0
    )

    return MeikleWeightMetrics(
        valid=True,
        wcraw_latest_kg=round(wcraw_series[-1], 3),
        wcraw_delta_7d_kg=round(wcraw_delta_7d, 3),
        wa_amplitude_24h_kg=round(wa_amp, 3),
        acute_drop_2h_kg=round(acute_drop_2h, 3),
    )


def compute_thermal_metrics(
    hourly_brood_temps: Sequence[float],
    hourly_ambient_temps: Sequence[float],
) -> ThermalMetrics:
    """Compute 24-hour brood thermoregulation metrics from hourly temperatures.

    Returns `valid=False` when fewer than 12 brood temperature readings are
    supplied or when any brood temperature reading is non-finite (`NaN`/`Inf`).
    Non-finite ambient readings are filtered out before computing `ambient_max_24h_c`.
    """
    if len(hourly_brood_temps) < 12 or not all(
        math.isfinite(t) for t in hourly_brood_temps
    ):
        return ThermalMetrics(valid=False)

    recent = hourly_brood_temps[-24:]
    brood_mean = statistics.fmean(recent)
    brood_amp = max(recent) - min(recent)
    ti = math.sqrt(statistics.fmean([(t - 34.5) ** 2 for t in recent]))

    finite_ambient = [t for t in hourly_ambient_temps[-24:] if math.isfinite(t)]
    ambient_max: Optional[float] = max(finite_ambient) if finite_ambient else None

    acute_spike: Optional[float] = None
    if len(recent) >= 6:
        baseline = statistics.fmean(recent[:-2])
        peak_last_2 = max(recent[-2:])
        acute_spike = peak_last_2 - baseline

    return ThermalMetrics(
        valid=True,
        brood_mean_24h_c=round(brood_mean, 2),
        brood_amplitude_ta_c=round(brood_amp, 2),
        thermal_instability_ti=round(ti, 2),
        ambient_max_24h_c=round(ambient_max, 2) if ambient_max is not None else None,
        acute_brood_spike_c=round(acute_spike, 2) if acute_spike is not None else None,
    )


# ---------------------------------------------------------------------------
# Dual-Track Fusion Engine
# ---------------------------------------------------------------------------


class DualTrackFusionEngine:
    """Bayesian log-odds fusion engine separating swarming from absconding."""

    def __init__(self, swarm_shadow_mode: Optional[bool] = None) -> None:
        self.swarm_shadow_mode = (
            _default_shadow_mode_from_env()
            if swarm_shadow_mode is None
            else bool(swarm_shadow_mode)
        )

    def evaluate(
        self,
        farmer_id: str,
        hive_id: str,
        season: ForageSeason = ForageSeason.TRANSITION,
        acoustics: Optional[AcousticSnapshot] = None,
        plip: Optional[PlipTelemetryWindow] = None,
        framesense: Optional[FrameSenseSnapshot] = None,
        now_utc: Optional[datetime] = None,
    ) -> FusionEvent:
        """Fuse available modalities into a dual-track `FusionEvent`."""
        eval_time = _ensure_utc(now_utc) if now_utc is not None else datetime.now(timezone.utc)
        priors = SEASONAL_PRIORS[season]
        prior_swarm_logit = logit(priors["swarm"])
        prior_abscond_logit = logit(priors["abscond"])

        ac_s, ac_a, ac_r = (0.0, 0.0, 0.0)
        if acoustics is not None:
            ac_s, ac_a, ac_r = self._score_acoustics(acoustics)

        weight_metrics = (
            compute_meikle_metrics(plip.hourly_weights_kg)
            if plip is not None
            else MeikleWeightMetrics(valid=False)
        )
        thermal_metrics = (
            compute_thermal_metrics(
                plip.hourly_brood_temps_c,
                plip.hourly_ambient_temps_c,
            )
            if plip is not None
            else ThermalMetrics(valid=False)
        )
        harvest_logged = plip.harvest_logged_24h if plip is not None else False

        pl_s, pl_a, pl_r = (0.0, 0.0, 0.0)
        if plip is not None:
            pl_s, pl_a, pl_r = self._score_plip(
                weight_metrics, thermal_metrics, harvest_logged
            )

        fs_s, fs_a, fs_r, fs_age_days = (0.0, 0.0, 0.0, 0.0)
        if framesense is not None:
            fs_s, fs_a, fs_r, fs_age_days = self._score_framesense(
                framesense, eval_time
            )

        w_ac_s, w_ac_a = ac_s * ac_r, ac_a * ac_r
        w_pl_s, w_pl_a = pl_s * pl_r, pl_a * pl_r
        w_fs_s, w_fs_a = fs_s * fs_r, fs_a * fs_r

        total_swarm_logit = clamp(
            prior_swarm_logit + w_ac_s + w_pl_s + w_fs_s,
            -TOTAL_LOGIT_CAP,
            TOTAL_LOGIT_CAP,
        )
        total_abscond_logit = clamp(
            prior_abscond_logit + w_ac_a + w_pl_a + w_fs_a,
            -TOTAL_LOGIT_CAP,
            TOTAL_LOGIT_CAP,
        )

        p_swarm = sigmoid(total_swarm_logit)
        p_abscond = sigmoid(total_abscond_logit)

        swarm_corroborators = sum(1 for val in (w_ac_s, w_pl_s, w_fs_s) if val >= 0.35)
        abscond_corroborators = sum(1 for val in (w_ac_a, w_pl_a, w_fs_a) if val >= 0.35)

        piping_active = bool(
            acoustics is not None
            and ac_r >= 0.15 - 1e-9
            and (
                acoustics.piping_detected
                or (_is_finite(acoustics.piping_prob) and acoustics.piping_prob >= 0.75)
            )
        )
        thermal_spike = bool(
            thermal_metrics.valid
            and _is_finite(thermal_metrics.acute_brood_spike_c)
            and thermal_metrics.acute_brood_spike_c >= 1.1  # type: ignore[operator]
        )
        acute_drop = bool(
            weight_metrics.valid
            and not harvest_logged
            and _is_finite(weight_metrics.acute_drop_2h_kg)
            and weight_metrics.acute_drop_2h_kg <= -0.75  # type: ignore[operator]
        )
        acute_chilling = bool(
            thermal_metrics.valid
            and _is_finite(thermal_metrics.brood_mean_24h_c)
            and thermal_metrics.brood_mean_24h_c < 31.8  # type: ignore[operator]
        )
        acute_chilling_or_drop = acute_drop or acute_chilling

        track, tier = self._classify_track_and_tier(
            p_swarm=p_swarm,
            p_abscond=p_abscond,
            swarm_corroborators=swarm_corroborators,
            abscond_corroborators=abscond_corroborators,
            piping_active=piping_active,
            thermal_spike=thermal_spike,
            acute_chilling_or_drop=acute_chilling_or_drop,
        )

        shadow_mode = (
            self.swarm_shadow_mode if track == RiskTrack.SWARM_REPRODUCTIVE else False
        )

        stressors = self._collect_stressors(
            weight_metrics=weight_metrics,
            thermal_metrics=thermal_metrics,
            harvest_logged=harvest_logged,
            framesense=framesense,
            fs_r=fs_r,
        )
        queen_cells = framesense.capped_queen_cells if framesense is not None else 0
        queen_cell_type = (
            normalize_queen_cell_type(framesense.queen_cell_type)
            if framesense is not None
            else "unknown"
        )

        action_en, action_sw = self._build_actions(
            track=track,
            tier=tier,
            queen_cells=queen_cells,
            stressors=stressors,
            queen_cell_type=queen_cell_type,
        )

        evidence: Dict[str, Any] = {
            "season": season.value,
            "swarm_corroborators": swarm_corroborators,
            "abscond_corroborators": abscond_corroborators,
            "piping_active": piping_active,
            "thermal_spike": thermal_spike,
            "acute_chilling_or_drop": acute_chilling_or_drop,
            "stressors": stressors,
            "acoustics": (
                {
                    "reliability": round(ac_r, 4),
                    "mic_contact_artifact_ratio": (
                        round(acoustics.mic_contact_artifact_ratio, 4)
                        if math.isfinite(acoustics.mic_contact_artifact_ratio)
                        else None
                    ),
                    "piping_detected": acoustics.piping_detected,
                    "piping_prob": (
                        round(acoustics.piping_prob, 4)
                        if math.isfinite(acoustics.piping_prob)
                        else None
                    ),
                    "stft_14d_slope": (
                        round(acoustics.stft_14d_slope, 4)
                        if math.isfinite(acoustics.stft_14d_slope)
                        else None
                    ),
                    "mel_7d_prob": (
                        round(acoustics.mel_7d_prob, 4)
                        if _is_finite(acoustics.mel_7d_prob)
                        else None
                    ),
                }
                if acoustics is not None
                else None
            ),
            "plip": (
                {
                    "reliability": round(pl_r, 4),
                    "harvest_logged_24h": harvest_logged,
                    "weight": {
                        "valid": weight_metrics.valid,
                        "wcraw_latest_kg": weight_metrics.wcraw_latest_kg,
                        "wcraw_delta_7d_kg": weight_metrics.wcraw_delta_7d_kg,
                        "wa_amplitude_24h_kg": weight_metrics.wa_amplitude_24h_kg,
                        "acute_drop_2h_kg": weight_metrics.acute_drop_2h_kg,
                    },
                    "thermal": {
                        "valid": thermal_metrics.valid,
                        "brood_mean_24h_c": thermal_metrics.brood_mean_24h_c,
                        "brood_amplitude_ta_c": thermal_metrics.brood_amplitude_ta_c,
                        "thermal_instability_ti": thermal_metrics.thermal_instability_ti,
                        "ambient_max_24h_c": thermal_metrics.ambient_max_24h_c,
                        "acute_brood_spike_c": thermal_metrics.acute_brood_spike_c,
                    },
                }
                if plip is not None
                else None
            ),
            "framesense": (
                {
                    "freshness": round(fs_r, 4),
                    "age_days": round(fs_age_days, 2),
                    "capture_mode": framesense.capture_mode,
                    "capped_queen_cells": framesense.capped_queen_cells,
                    "queen_cups": framesense.queen_cups,
                    "queen_cell_type": queen_cell_type,
                    "drone_brood_pct": (
                        round(framesense.drone_brood_pct, 2)
                        if math.isfinite(framesense.drone_brood_pct)
                        else None
                    ),
                    "bee_coverage_pct": (
                        round(framesense.bee_coverage_pct, 2)
                        if _is_finite(framesense.bee_coverage_pct)
                        else None
                    ),
                    "food_stores_pct": (
                        round(framesense.food_stores_pct, 2)
                        if _is_finite(framesense.food_stores_pct)
                        else None
                    ),
                    "varroa_per_100_bees": (
                        round(framesense.varroa_per_100_bees, 2)
                        if _is_finite(framesense.varroa_per_100_bees)
                        else None
                    ),
                    "pest_flags": list(framesense.pest_flags),
                }
                if framesense is not None
                else None
            ),
        }

        llr_breakdown: Dict[str, Dict[str, float]] = {
            "swarm": {
                "prior_logit": round(prior_swarm_logit, 4),
                "acoustics_weighted": round(w_ac_s, 4),
                "plip_weighted": round(w_pl_s, 4),
                "framesense_weighted": round(w_fs_s, 4),
                "total_logit": round(total_swarm_logit, 4),
            },
            "abscond": {
                "prior_logit": round(prior_abscond_logit, 4),
                "acoustics_weighted": round(w_ac_a, 4),
                "plip_weighted": round(w_pl_a, 4),
                "framesense_weighted": round(w_fs_a, 4),
                "total_logit": round(total_abscond_logit, 4),
            },
        }

        return FusionEvent(
            event_id=str(uuid.uuid4()),
            timestamp_utc=eval_time.isoformat(),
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

    def _score_acoustics(
        self, ac: AcousticSnapshot
    ) -> Tuple[float, float, float]:
        if not math.isfinite(ac.mic_contact_artifact_ratio):
            return (0.0, 0.0, 0.0)

        reliability = clamp(1.0 - 1.25 * ac.mic_contact_artifact_ratio, 0.0, 1.0)
        if reliability < 0.15 - 1e-9:
            return (0.0, 0.0, 0.0)

        swarm_llr = 0.0
        abscond_llr = 0.0

        if math.isfinite(ac.stft_14d_slope) and ac.stft_14d_slope >= 0.25:
            swarm_llr += clamp((ac.stft_14d_slope - 0.15) * 1.4, 0.0, 1.2)
            abscond_llr -= 0.15

        if ac.mel_7d_prob is not None and math.isfinite(ac.mel_7d_prob):
            swarm_llr += clamp(logit(ac.mel_7d_prob) * 0.55, -1.4, 1.8)

        if ac.piping_detected or (
            math.isfinite(ac.piping_prob) and ac.piping_prob >= 0.75
        ):
            swarm_llr += 2.1
            abscond_llr -= 0.7

        if math.isfinite(ac.circadian_agitation_z) and ac.circadian_agitation_z >= 2.0:
            flatness_high = (
                math.isfinite(ac.spectral_flatness_delta)
                and ac.spectral_flatness_delta >= 0.15
            )
            if flatness_high and not ac.piping_detected:
                abscond_llr += clamp(
                    (ac.circadian_agitation_z - 1.5) * 0.65, 0.0, 1.6
                )
            else:
                swarm_llr += 0.35
                abscond_llr += 0.35

        return (
            clamp(swarm_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            clamp(abscond_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            reliability,
        )

    def _score_plip(
        self,
        w: MeikleWeightMetrics,
        t: ThermalMetrics,
        harvest_logged: bool,
    ) -> Tuple[float, float, float]:
        if not w.valid and not t.valid:
            return (0.0, 0.0, 0.0)

        reliability = 1.0 if (w.valid and t.valid) else 0.75
        swarm_llr = 0.0
        abscond_llr = 0.0

        if w.valid:
            if w.wcraw_delta_7d_kg is not None and math.isfinite(w.wcraw_delta_7d_kg):
                if w.wcraw_delta_7d_kg >= 1.2:
                    swarm_llr += 0.9
                    abscond_llr -= 0.7
                elif w.wcraw_delta_7d_kg <= -0.8 and not harvest_logged:
                    abscond_llr += 1.25
                    swarm_llr -= 0.7

            if w.wa_amplitude_24h_kg is not None and math.isfinite(w.wa_amplitude_24h_kg):
                if w.wa_amplitude_24h_kg >= 0.35:
                    swarm_llr += 0.45
                    abscond_llr -= 0.25
                elif w.wa_amplitude_24h_kg <= 0.08:
                    abscond_llr += 0.55

            if (
                w.acute_drop_2h_kg is not None
                and math.isfinite(w.acute_drop_2h_kg)
                and w.acute_drop_2h_kg <= -0.75
                and not harvest_logged
            ):
                abscond_llr += 1.4

        if t.valid:
            if (
                t.brood_amplitude_ta_c is not None
                and math.isfinite(t.brood_amplitude_ta_c)
                and t.brood_mean_24h_c is not None
                and math.isfinite(t.brood_mean_24h_c)
            ):
                if t.brood_amplitude_ta_c <= 1.2 and 33.2 <= t.brood_mean_24h_c <= 35.8:
                    swarm_llr += 0.55
                    abscond_llr -= 0.45
                elif t.brood_amplitude_ta_c >= 2.2 or t.brood_mean_24h_c < 31.8:
                    abscond_llr += 1.35
                    swarm_llr -= 0.8

            if (
                t.acute_brood_spike_c is not None
                and math.isfinite(t.acute_brood_spike_c)
                and t.acute_brood_spike_c >= 1.1
            ):
                swarm_llr += 0.9

            if (
                t.ambient_max_24h_c is not None
                and math.isfinite(t.ambient_max_24h_c)
                and t.brood_mean_24h_c is not None
                and math.isfinite(t.brood_mean_24h_c)
                and t.ambient_max_24h_c >= 37.5
                and t.brood_mean_24h_c >= 36.8
            ):
                abscond_llr += 0.75

        return (
            clamp(swarm_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            clamp(abscond_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            reliability,
        )

    def _score_framesense(
        self,
        fs: FrameSenseSnapshot,
        now_utc: datetime,
    ) -> Tuple[float, float, float, float]:
        age_seconds = (_ensure_utc(now_utc) - _ensure_utc(fs.inspected_at_utc)).total_seconds()
        age_days = max(0.0, age_seconds / 86400.0)
        freshness = math.exp(-age_days / VISION_DECAY_TAU_DAYS)
        if freshness < 0.08:
            return (0.0, 0.0, 0.0, age_days)

        swarm_llr = 0.0
        abscond_llr = 0.0

        q_cell_type = normalize_queen_cell_type(fs.queen_cell_type)

        if fs.capped_queen_cells >= 1:
            if q_cell_type == "supersedure_or_emergency_face":
                abscond_llr += 0.4
            elif q_cell_type == "play_cup":
                swarm_llr += 0.45
            else:
                swarm_llr += 1.75
                abscond_llr -= 0.65
        elif fs.queen_cups >= 2:
            swarm_llr += 0.85

        if math.isfinite(fs.drone_brood_pct) and fs.drone_brood_pct >= 4.0:
            swarm_llr += 0.55

        if fs.bee_coverage_pct is not None and math.isfinite(fs.bee_coverage_pct):
            if fs.bee_coverage_pct >= 75.0:
                swarm_llr += 0.65
                abscond_llr -= 0.35
            elif fs.bee_coverage_pct <= 25.0:
                abscond_llr += 0.9
                swarm_llr -= 0.6

        if fs.food_stores_pct is not None and math.isfinite(fs.food_stores_pct):
            if fs.food_stores_pct <= 15.0:
                abscond_llr += 0.95
                swarm_llr -= 0.5
            elif fs.food_stores_pct >= 45.0:
                swarm_llr += 0.35
                abscond_llr -= 0.35

        if (
            fs.brood_pattern_score is not None
            and math.isfinite(fs.brood_pattern_score)
            and fs.brood_pattern_score <= 0.55
        ):
            abscond_llr += 0.65

        if (
            fs.capture_mode.strip().upper() == "HD_DIAGNOSTIC"
            and fs.varroa_per_100_bees is not None
            and math.isfinite(fs.varroa_per_100_bees)
            and fs.varroa_per_100_bees >= 3.0
        ):
            abscond_llr += 0.8

        if fs.pest_flags:
            abscond_llr += min(1.2, 0.5 * len(fs.pest_flags))

        return (
            clamp(swarm_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            clamp(abscond_llr, -MODALITY_LLR_CAP, MODALITY_LLR_CAP),
            freshness,
            age_days,
        )

    def _classify_track_and_tier(
        self,
        p_swarm: float,
        p_abscond: float,
        swarm_corroborators: int,
        abscond_corroborators: int,
        piping_active: bool,
        thermal_spike: bool,
        acute_chilling_or_drop: bool,
    ) -> Tuple[RiskTrack, AlertTier]:
        if max(p_swarm, p_abscond) < 0.45:
            return RiskTrack.NORMAL, AlertTier.NONE

        if p_swarm >= p_abscond:
            if p_swarm >= 0.85 and (
                piping_active or (swarm_corroborators >= 2 and thermal_spike)
            ):
                return RiskTrack.SWARM_REPRODUCTIVE, AlertTier.IMMINENT
            if (p_swarm >= 0.70 and swarm_corroborators >= 2) or p_swarm >= 0.82:
                return RiskTrack.SWARM_REPRODUCTIVE, AlertTier.PREPARE
            return RiskTrack.SWARM_REPRODUCTIVE, AlertTier.WATCH

        if p_abscond >= 0.82 and (abscond_corroborators >= 2 or acute_chilling_or_drop):
            return RiskTrack.ABSCOND_STRESS, AlertTier.IMMINENT
        if (p_abscond >= 0.68 and abscond_corroborators >= 2) or p_abscond >= 0.80:
            return RiskTrack.ABSCOND_STRESS, AlertTier.PREPARE
        return RiskTrack.ABSCOND_STRESS, AlertTier.WATCH

    def _collect_stressors(
        self,
        weight_metrics: MeikleWeightMetrics,
        thermal_metrics: ThermalMetrics,
        harvest_logged: bool,
        framesense: Optional[FrameSenseSnapshot],
        fs_r: float,
    ) -> List[str]:
        stressors: List[str] = []
        if weight_metrics.valid and not harvest_logged:
            if (
                weight_metrics.wcraw_delta_7d_kg is not None
                and weight_metrics.wcraw_delta_7d_kg <= -0.8
            ):
                stressors.append("sustained_weight_loss")
            if (
                weight_metrics.acute_drop_2h_kg is not None
                and weight_metrics.acute_drop_2h_kg <= -0.75
            ):
                stressors.append("acute_weight_drop")

        if thermal_metrics.valid:
            if (
                thermal_metrics.brood_amplitude_ta_c is not None
                and thermal_metrics.brood_amplitude_ta_c >= 2.2
            ) or (
                thermal_metrics.brood_mean_24h_c is not None
                and thermal_metrics.brood_mean_24h_c < 31.8
            ):
                stressors.append("thermal_instability")
            if (
                thermal_metrics.ambient_max_24h_c is not None
                and thermal_metrics.brood_mean_24h_c is not None
                and thermal_metrics.ambient_max_24h_c >= 37.5
                and thermal_metrics.brood_mean_24h_c >= 36.8
            ):
                stressors.append("heat_stress")

        if framesense is not None and fs_r >= 0.08:
            if (
                framesense.food_stores_pct is not None
                and math.isfinite(framesense.food_stores_pct)
                and framesense.food_stores_pct <= 15.0
            ):
                stressors.append("low_food_stores")
            if (
                framesense.capture_mode.strip().upper() == "HD_DIAGNOSTIC"
                and framesense.varroa_per_100_bees is not None
                and math.isfinite(framesense.varroa_per_100_bees)
                and framesense.varroa_per_100_bees >= 3.0
            ):
                stressors.append("high_varroa_load")
            if framesense.pest_flags:
                stressors.append(f"pests:{','.join(framesense.pest_flags)}")

        return stressors

    def _build_actions(
        self,
        track: RiskTrack,
        tier: AlertTier,
        queen_cells: int,
        stressors: Sequence[str],
        queen_cell_type: str = "unknown",
    ) -> Tuple[str, str]:
        if track == RiskTrack.NORMAL:
            if queen_cells >= 1 and queen_cell_type == "supersedure_or_emergency_face":
                return (
                    "Supersedure or emergency queen cells observed. DO NOT destroy/cull queen cells — "
                    "colony may be superseding, requeening, or queenless; verify brood and eggs gently.",
                    "Selu za malkia wa dharura au kubadilisha malkia zimeonekana. USIHARIBU selu za malkia — "
                    "kundi huenda linabadilisha malkia au halina malkia; kagua mayai kwa uangalifu.",
                )
            return (
                "Colony signals are within normal operating bounds. Maintain routine monitoring.",
                "Viashiria vya mzinga viko katika hali ya kawaida. Endelea na ufuatiliaji wa kawaida.",
            )

        if track == RiskTrack.SWARM_REPRODUCTIVE:
            if queen_cell_type == "supersedure_or_emergency_face":
                return (
                    "Supersedure or emergency queen cells detected. DO NOT destroy/cull queen cells — "
                    "colony may be superseding, requeening, or queenless. Confirm queen presence before splitting.",
                    "Selu za dharura au kubadilisha malkia zimegunduliwa. USIHARIBU selu za malkia — "
                    "kundi huenda linabadilisha malkia au halina malkia. Hakikisha malkia yupo kabla ya kugawanya.",
                )
            if queen_cell_type == "play_cup":
                return (
                    "Uncharged play cups noted without mature swarm margin cells. Monitor closely; "
                    "DO NOT destroy/cull queen cells prematurely — expand space only if crowding rises.",
                    "Vikombe vya awali vya malkia vimeonekana bila selu kamili za kuhama. Fuatilia kwa karibu; "
                    "USIHARIBU selu za malkia mapema — ongeza nafasi ikiwa msongamano utaongezeka.",
                )
            cell_note_en = (
                f" ({queen_cells} capped queen cell(s) observed)."
                if queen_cells >= 1
                else "."
            )
            cell_note_sw = (
                f" (selu {queen_cells} za malkia zilizofungwa zimeonekana)."
                if queen_cells >= 1
                else "."
            )
            if tier == AlertTier.IMMINENT:
                return (
                    f"Imminent reproductive swarm risk{cell_note_en} Inspect immediately, "
                    "prepare a bait/catch hive, and split strong brood frames if needed.",
                    f"Hatari kubwa ya nyuki kugawanyika na kuhama kwa uzazi{cell_note_sw} Kagua "
                    "mzinga mara moja, andaa mzinga wa kunasa kundi, na gawanya fremu zenye vifaranga.",
                )
            if tier == AlertTier.PREPARE:
                return (
                    f"Elevated reproductive swarm risk{cell_note_en} Add super space, "
                    "inspect for queen cells within 48 hours, and stage a split plan.",
                    f"Hatari inayoongezeka ya nyuki kugawanyika{cell_note_sw} Ongeza nafasi ya "
                    "sanduku la juu, kagua selu za malkia ndani ya saa 48, na panga kugawanya kundi.",
                )
            return (
                f"Early swarm watch{cell_note_en} Monitor acoustic trend and brood crowding closely.",
                f"Uangalizi wa awali wa mgawanyiko{cell_note_sw} Fuatilia kwa karibu sauti za mzinga na msongamano.",
            )

        # ABSCOND_STRESS
        stressor_str_en = (
            f" Observed stressors: {', '.join(stressors)}." if stressors else ""
        )
        stressor_str_sw = (
            f" Sababu zilizoonekana: {', '.join(stressors)}." if stressors else ""
        )
        if tier == AlertTier.IMMINENT:
            return (
                f"Imminent stress-driven absconding risk.{stressor_str_en} Inspect immediately "
                "for predators/pests, provide shade and water/supplemental feed, and reduce entrance size.",
                f"Hatari kubwa ya nyuki kutoroka kutokana na msongo.{stressor_str_sw} Kagua mara moja "
                "wadudu/maadui, weka kivuli na maji au chakula cha ziada, na punguza ukubwa wa mlango.",
            )
        if tier == AlertTier.PREPARE:
            return (
                f"Elevated absconding stress risk.{stressor_str_en} Stabilize hive shade, verify "
                "food stores, and perform a confirmatory inspection (e.g., Varroa wash or pest check).",
                f"Hatari kubwa ya msongo wa kutoroka.{stressor_str_sw} Imarisha kivuli, hakikisha "
                "akiba ya chakula, na fanya ukaguzi wa kuthibitisha (kama kipimo cha Varroa au wadudu).",
            )
        return (
            f"Early absconding stress watch.{stressor_str_en} Monitor hive weight, brood temperature, "
            "and entrance defense over the next 24-48 hours.",
            f"Uangalizi wa awali wa msongo wa kutoroka.{stressor_str_sw} Fuatilia uzito wa mzinga, "
            "joto la vifaranga, na ulinzi wa mlango kwa saa 24-48 zijazo.",
        )
