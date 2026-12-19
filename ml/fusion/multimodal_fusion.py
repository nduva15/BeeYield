"""
BeeYield Multimodal Bayesian Fusion & Telemetry Phenology Engine (PRD-05 v3.1).

Implements:
1. Meikle et al. (2008, 2018) 25-hour weight detrending: WCRAW, diurnal
   detrended weight amplitude (Wa), sudden exodus & robbing spikes.
2. ApiSense brood thermoregulation phenology: 24h detrended temperature
   amplitude (Ta), Thermoregulation Index (TI), Meikle brood mass proxy,
   Ferrari et al. (2008) pre-swarm thermal drop, and heat-stress ceiling.
3. Calibrated Bayesian log-odds fusion with quality-weighted pooling and
   graceful degradation when sensors are offline or night-sleeping.
4. Asymmetric visual queen rules:
   - `queen_confirmed_visual` suppresses acoustic queenless roaring alerts
     for 7 days (604,800 s); `not_visible_in_frame` is strictly neutral.
   - `queen_cell_count` adds decayed 5-day swarm risk weighting to both
     Prime Swarm (Ferrari 500-600 Hz) and Cast Swarm (Michelsen piping) pools.
5. Corroborated decision policies including dual-pathway Apis mellifera
   scutellata absconding logic (McNally & Schneider, 1992) and
   disagreement-driven active learning routing.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from enum import Enum
import math
import os
from typing import Dict, List, Optional, Sequence, Tuple
import numpy as np

try:
    from fusion.hive_air_phenology import (  # type: ignore
        AirTrajectoryState,
        HiveAirPhenology,
    )
    from fusion.thermal_phenology import (  # type: ignore
        compute_detrended_temp_amplitude,
    )
except ImportError:
    from ml.fusion.hive_air_phenology import (  # type: ignore
        AirTrajectoryState,
        HiveAirPhenology,
    )
    from ml.fusion.thermal_phenology import (  # type: ignore
        compute_detrended_temp_amplitude,
    )


# ---------------------------------------------------------------------------
# Constants & Clinical Disclosures
# ---------------------------------------------------------------------------

EPSILON = 1e-6
SECONDS_PER_DAY = 86400.0
QUEEN_CONFIRMED_SUPPRESSION_S = 7.0 * SECONDS_PER_DAY  # 7-day suppression window
QUEEN_CELL_SWARM_WINDOW_S = 5.0 * SECONDS_PER_DAY  # 5-day active swarm-cell persistence
QUEEN_VISUAL_MIN_QUALITY = 0.65
QUEEN_VISUAL_MIN_PROB = 0.78

VALID_QUEEN_CELL_TYPES = frozenset(
    {"play_cup", "swarm_margin", "supersedure_or_emergency_face", "unknown"}
)
NO_REQUEEN_DESTROY_WARNING = (
    "DO NOT destroy/cull queen cells — colony may be superseding, "
    "requeening, or queenless."
)


def _get_swarm_alert_shadow_mode() -> bool:
    raw = os.environ.get("SWARM_ALERT_SHADOW_MODE", "true")
    return str(raw).strip().lower() not in {"0", "false", "no", "off"}


def _normalize_queen_cell_type(raw: Optional[str]) -> str:
    val = str(raw or "unknown").strip().lower()
    return val if val in VALID_QUEEN_CELL_TYPES else "unknown"

CLINICAL_DISCLOSURE = (
    "Screening alert only: BeeVision and Edge Sound do not replace confirmatory "
    "physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa "
    "treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or "
    "refractometer <18.5% honey moisture testing)."
)


class AlertSeverity(str, Enum):
    NONE = "none"
    WATCH_LIST = "watch_list"
    ACTIVE_LEARNING = "active_learning_queue"
    ADVISORY = "advisory"
    URGENT_SMS = "urgent_sms"
    CRITICAL_SMS = "critical_sms"


class EventDecisionStatus(str, Enum):
    HEALTHY = "healthy"
    SWARM_URGENT = "swarm_urgent"
    SWARM_DEPARTED = "swarm_departed"
    CAST_SWARM_ALERT = "cast_swarm_alert"
    QUEENLESS_ALERT = "queenless_alert"
    DEARTH_ABSCONDING_RISK = "dearth_absconding_risk"
    DISTURBANCE_URGENT = "disturbance_urgent"
    ROBBING_CRITICAL = "robbing_critical"
    VARROA_ACTION = "varroa_action"
    CHALKBROOD_ALERT = "chalkbrood_alert"
    NOSEMA_ALERT = "nosema_alert"
    CONFIRMED_RECOVERY = "confirmed_recovery"
    WATCH_LIST = "watch_list"
    ACTIVE_LEARNING_QUEUE = "active_learning_queue"


class TrackStage(str, Enum):
    NONE = "none"
    WATCH = "watch"
    PREPARE = "prepare"
    IMMINENT = "imminent"
    DEPARTED = "departed"


@dataclass
class TrackAssessment:
    """Independent parallel risk-tier assessment for swarm or absconding track."""

    track: str  # "swarm" or "absconding"
    stage: TrackStage
    probability: float
    pathway: str  # "prime_swarm" | "cast_swarm" | "dearth_absconding" | "disturbance_absconding" | "none"
    active_modalities: List[str]
    corroborated: bool
    reasons: List[str]
    action_playbook: str


# ---------------------------------------------------------------------------
# Input Signal Schemas (Calibrated Modalities & Raw Telemetry)
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class VisionObservation:
    """Calibrated output from BeeVision v3.0 (PRD-01 & PRD-02)."""

    available: bool = False
    quality_score: float = 0.0  # Optical + OOD gate score in [0.0, 1.0]
    varroa_prob: float = 0.0
    dwv_prob: float = 0.0
    mites_per_100_bees_ile: float = 0.0
    varroa_confirmed_bursts: int = 0  # Out of last 5 entrance bursts
    ant_intrusion_prob: float = 0.0
    shb_prob: float = 0.0
    predator_wasp_prob: float = 0.0
    robbing_fighting_prob: float = 0.0
    bearding_turbulence_prob: float = 0.0
    pollen_return_ratio: Optional[float] = None  # Fraction of baseline [0..2+]
    forager_flux_ratio: Optional[float] = None  # Fraction of 7-day baseline
    brood_solidity_pct: Optional[float] = None  # From comb segmentation [0..100]
    # Queen Spotter & Queen Cells (asymmetric evidence: absence is neutral)
    queen_status: Optional[str] = None  # "queen_confirmed_visual" | "queen_cells_spotted" | "not_visible_in_frame"
    queen_confirmed_prob: Optional[float] = None
    queen_cell_count: int = 0
    # Layer-2 comb composition & adult coverage metrics (optional, backward-compatible)
    capped_brood_pct: Optional[float] = None
    open_brood_pct: Optional[float] = None
    nectar_cell_pct: Optional[float] = None
    pollen_cell_pct: Optional[float] = None
    bee_coverage_pct: Optional[float] = None
    drone_brood_pct: Optional[float] = None
    readable_comb_pct: Optional[float] = None
    queen_cell_type: str = "unknown"  # "play_cup" | "swarm_margin" | "supersedure_or_emergency_face" | "unknown"
    missing_queen_prob: float = 0.0


@dataclass(frozen=True)
class SoundObservation:
    """Calibrated output from Edge Sound Analysis v5.0 (PRD-04)."""

    available: bool = False
    quality_score: float = 0.0  # SNR / HNR / Flatness gate score in [0.0, 1.0]
    prime_swarm_500_600hz_prob: float = 0.0
    queen_tooting_prob: float = 0.0
    queen_quacking_prob: float = 0.0
    queenless_roaring_prob: float = 0.0
    robbing_agitation_600_2000hz_prob: float = 0.0
    robbing_z_score: float = 0.0
    absconding_agitation_prob: float = 0.0
    low_freq_200hz_prob: float = 0.0  # 0..1 acoustic energy/probability rise near ~200 Hz
    is_daytime: bool = True


@dataclass(frozen=True)
class EntranceTrafficObservation:
    """Calibrated output from PRD-09 BeeTrack v2.0 Entrance Video Tracker."""

    available: bool = False
    quality_score: float = 0.0  # Optical + Nyquist FPS gate score in [0.0, 1.0]
    in_rate_bpm: float = 0.0
    out_rate_bpm: float = 0.0
    net_flux: int = 0
    fai: Optional[float] = None  # Circadian-normalized Foraging Activity Index
    pollen_foraging_ratio: Optional[float] = None  # [0.0, 1.0]
    swarm_outflow_prob: float = 0.0
    predator_prob: float = 0.0  # k-of-n verified wasp/hornet/ant/SHB
    undertaker_rate_bpm: float = 0.0
    behavior_state: str = "low_activity"  # active_foraging | orientation_flight | swarm_or_absconding_outflow | predator_defense | guarding_or_fanning | low_activity


@dataclass(frozen=True)
class WeightPhenology:
    """Meikle et al. (2008, 2018) weight decomposition metrics from PLIP Scale."""

    available: bool
    quality_score: float
    current_weight_kg: float
    running_avg_25h_kg: float
    wcraw_g_per_day: float  # Weekly Change in Running Average Weight (g/day)
    wcraw_kg_per_week: float
    negative_wcraw_days: int  # Consecutive days with net negative running avg
    wa_amplitude_kg: float  # 3-day diurnal sine amplitude (foraging mass proxy)
    wa_r2: float  # Goodness-of-fit for 24h diurnal sine model
    delta_60m_kg: float  # Weight change over trailing 60 minutes
    sudden_exodus_detected: bool  # -0.8 kg to -6.0 kg drop within 60 min
    robbing_weight_rate_g_per_hr: float  # Negative hourly drop rate


@dataclass(frozen=True)
class ThermalPhenology:
    """ApiSense brood thermoregulation phenology (Meikle 2016; Ferrari 2008)."""

    available: bool
    quality_score: float
    current_brood_temp_c: float
    mean_brood_temp_24h_c: float
    ta_internal_c: float  # 24h detrended internal diurnal amplitude (C)
    ta_external_c: float  # 24h detrended external diurnal amplitude (C)
    thermoregulation_index: Optional[float]  # TI = 1 - Ta / Text
    brood_mass_proxy: float  # exp(4.122 - 0.0134 * Ta) relative index
    ferrari_swarm_temp_drop_c: float  # Sharp drop from ~35C warming peak
    ferrari_swarm_signature: bool  # Peak >= 34.5C followed by >= 1.5C drop
    heat_stress_active: bool  # Brood interior >= 37.5C


@dataclass
class HivePersistenceState:
    """
    Lightweight per-hive rolling persistence state stored on edge SQLite/JSON.
    Prevents single-window noise from triggering high-disruption SMS alerts and
    persists periodic visual comb sightings across continuous acoustic/thermal cycles.
    """

    consecutive_piping_windows: int = 0
    queenless_roaring_hours: float = 0.0
    low_ti_hours: float = 0.0
    absconding_agitation_hours: float = 0.0
    consecutive_varroa_alerts: int = 0
    last_eval_epoch_s: Optional[float] = None
    # Visual queenright confirmation & comb queen-cell memory
    last_queen_confirmed_epoch_s: Optional[float] = None
    last_queen_cell_epoch_s: Optional[float] = None
    recent_queen_cell_count: int = 0
    recent_queen_cell_quality: float = 0.0
    recent_queen_cell_type: str = "unknown"


@dataclass(frozen=True)
class FusionDecision:
    """Final corroborated decision emitted by MultimodalFusionEngine."""

    hive_id: str
    timestamp_s: float
    status: EventDecisionStatus
    severity: AlertSeverity
    fused_probability: float
    active_modalities: Tuple[str, ...]
    disagreement_score: float
    corroborated: bool
    route_to_active_learning: bool
    recommended_action: str
    evidence: Dict[str, object] = field(default_factory=dict)
    clinical_disclosure: Optional[str] = None
    swarm_track: Optional[TrackAssessment] = None
    absconding_track: Optional[TrackAssessment] = None
    p_nominal: Optional[float] = None
    p_swarm_reproductive: Optional[float] = None
    p_abscond_stress: Optional[float] = None
    primary_event_type: Optional[str] = None
    shadow_mode: Optional[bool] = None

    def __post_init__(self) -> None:
        if self.shadow_mode is None:
            object.__setattr__(self, "shadow_mode", _get_swarm_alert_shadow_mode())
        if (
            self.p_nominal is None
            or self.p_swarm_reproductive is None
            or self.p_abscond_stress is None
        ):
            p_s = (
                float(self.swarm_track.probability)
                if self.swarm_track is not None
                else 0.0
            )
            p_a = (
                float(self.absconding_track.probability)
                if self.absconding_track is not None
                else 0.0
            )
            p_s = min(max(p_s, 0.0), 1.0)
            p_a = min(max(p_a, 0.0), 1.0)
            if p_s + p_a > 1.0:
                scale = 1.0 / (p_s + p_a)
                p_s *= scale
                p_a *= scale
            p_n = max(0.0, 1.0 - p_s - p_a)
            if self.p_swarm_reproductive is None:
                object.__setattr__(self, "p_swarm_reproductive", p_s)
            if self.p_abscond_stress is None:
                object.__setattr__(self, "p_abscond_stress", p_a)
            if self.p_nominal is None:
                object.__setattr__(self, "p_nominal", p_n)


# ---------------------------------------------------------------------------
# 1. Meikle 25-Hour Weight Detrending (PLIP Scale)
# ---------------------------------------------------------------------------


def _centered_moving_average_25h(hourly_weights: np.ndarray) -> np.ndarray:
    n = len(hourly_weights)
    avg = np.empty(n, dtype=np.float64)
    half = 12
    for i in range(n):
        if i >= half and i + half < n:
            avg[i] = float(np.mean(hourly_weights[i - half : i + half + 1]))
        else:
            start = max(0, i - 24) if i >= n - half else 0
            end = min(n, i + 1) if i >= n - half else min(n, i + half + 1)
            avg[i] = float(np.mean(hourly_weights[start:end]))
    return avg


def _fit_diurnal_sine_amplitude(
    detrended_hourly: np.ndarray,
) -> Tuple[float, float]:
    n = len(detrended_hourly)
    if n < 24:
        return 0.0, 0.0

    t = np.arange(n, dtype=np.float64)
    omega = 2.0 * math.pi / 24.0
    design = np.column_stack([np.sin(omega * t), np.cos(omega * t), np.ones(n)])
    coeffs, _, _, _ = np.linalg.lstsq(design, detrended_hourly, rcond=None)
    b1, b2, _ = coeffs

    amplitude = float(math.hypot(b1, b2))
    preds = design @ coeffs
    ss_res = float(np.sum((detrended_hourly - preds) ** 2))
    ss_tot = float(np.sum((detrended_hourly - np.mean(detrended_hourly)) ** 2))
    r2 = 0.0 if ss_tot <= EPSILON else max(0.0, 1.0 - ss_res / ss_tot)
    return amplitude, r2


def compute_weight_phenology(
    hourly_weights_kg: Sequence[float],
    recent_subhourly_kg: Optional[Sequence[Tuple[float, float]]] = None,
    sensor_quality: float = 1.0,
) -> WeightPhenology:
    """Computes Meikle et al. (2008, 2018) hive weight phenology features."""
    arr = np.asarray(hourly_weights_kg, dtype=np.float64)
    if arr.size < 25 or not np.all(np.isfinite(arr)) or sensor_quality <= 0.0:
        return WeightPhenology(
            available=False,
            quality_score=0.0,
            current_weight_kg=float(arr[-1]) if arr.size else 0.0,
            running_avg_25h_kg=0.0,
            wcraw_g_per_day=0.0,
            wcraw_kg_per_week=0.0,
            negative_wcraw_days=0,
            wa_amplitude_kg=0.0,
            wa_r2=0.0,
            delta_60m_kg=0.0,
            sudden_exodus_detected=False,
            robbing_weight_rate_g_per_hr=0.0,
        )

    running_avg = _centered_moving_average_25h(arr)
    detrended = arr - running_avg

    window_72h = detrended[-min(72, len(detrended)) :]
    wa_amp, wa_r2 = _fit_diurnal_sine_amplitude(window_72h)

    span_hours = min(168, len(running_avg) - 1)
    span_days = span_hours / 24.0
    delta_kg = float(running_avg[-1] - running_avg[-1 - span_hours])
    wcraw_g_per_day = (delta_kg * 1000.0) / max(span_days, EPSILON)
    wcraw_kg_per_week = (wcraw_g_per_day * 7.0) / 1000.0

    neg_days = 0
    idx = len(running_avg) - 1
    while idx >= 24:
        if running_avg[idx] < running_avg[idx - 24]:
            neg_days += 1
            idx -= 24
        else:
            break

    if recent_subhourly_kg and len(recent_subhourly_kg) >= 2:
        t_now, w_now = recent_subhourly_kg[-1]
        window_60m = [
            w for t, w in recent_subhourly_kg if (t_now - 3600.0) <= t <= t_now
        ]
        peak_60m = max(window_60m) if window_60m else w_now
        delta_60m_kg = float(w_now - peak_60m)
        hourly_rate_g = float((w_now - window_60m[0]) * 1000.0) if window_60m else 0.0
    else:
        w_now = float(arr[-1])
        delta_60m_kg = float(arr[-1] - arr[-2])
        hourly_rate_g = delta_60m_kg * 1000.0

    sudden_exodus = -6.0 <= delta_60m_kg <= -0.8

    return WeightPhenology(
        available=True,
        quality_score=float(np.clip(sensor_quality, 0.0, 1.0)),
        current_weight_kg=w_now,
        running_avg_25h_kg=float(running_avg[-1]),
        wcraw_g_per_day=wcraw_g_per_day,
        wcraw_kg_per_week=wcraw_kg_per_week,
        negative_wcraw_days=neg_days,
        wa_amplitude_kg=wa_amp,
        wa_r2=wa_r2,
        delta_60m_kg=delta_60m_kg,
        sudden_exodus_detected=sudden_exodus,
        robbing_weight_rate_g_per_hr=hourly_rate_g,
    )


# ---------------------------------------------------------------------------
# 2. ApiSense Brood Thermoregulation Engine
# ---------------------------------------------------------------------------


def compute_thermal_phenology(
    hourly_internal_c: Sequence[float],
    hourly_external_c: Sequence[float],
    recent_internal_5min_c: Optional[Sequence[float]] = None,
    sensor_quality: float = 1.0,
) -> ThermalPhenology:
    """Computes ApiSense brood thermoregulation phenology."""
    int_arr = np.asarray(hourly_internal_c, dtype=np.float64)
    ext_arr = np.asarray(hourly_external_c, dtype=np.float64)

    if (
        int_arr.size < 24
        or ext_arr.size < 24
        or not np.all(np.isfinite(int_arr))
        or not np.all(np.isfinite(ext_arr))
        or sensor_quality <= 0.0
    ):
        return ThermalPhenology(
            available=False,
            quality_score=0.0,
            current_brood_temp_c=float(int_arr[-1]) if int_arr.size else 0.0,
            mean_brood_temp_24h_c=0.0,
            ta_internal_c=0.0,
            ta_external_c=0.0,
            thermoregulation_index=None,
            brood_mass_proxy=0.0,
            ferrari_swarm_temp_drop_c=0.0,
            ferrari_swarm_signature=False,
            heat_stress_active=False,
        )

    int_24 = int_arr[-24:]
    ext_24 = ext_arr[-24:]

    ta_internal = (
        float(compute_detrended_temp_amplitude(int_24, window_hours=24))
        if int_24.size >= 12
        else float(np.ptp(int_24))
    )
    ta_external = (
        float(compute_detrended_temp_amplitude(ext_24, window_hours=24))
        if ext_24.size >= 12
        else float(np.ptp(ext_24))
    )

    if ta_external >= 1.5:
        ti = float(np.clip(1.0 - (ta_internal / ta_external), 0.0, 1.0))
    else:
        ti = None

    brood_mass_proxy = float(math.exp(4.122 - 0.0134 * ta_internal))

    if recent_internal_5min_c and len(recent_internal_5min_c) >= 6:
        sub = np.asarray(recent_internal_5min_c[-24:], dtype=np.float64)
        peak_idx = int(np.argmax(sub))
        peak_temp = float(sub[peak_idx])
        post_peak_min = float(np.min(sub[peak_idx:]))
        swarm_drop = peak_temp - post_peak_min
        current_temp = float(sub[-1])
        heat_stress = bool(np.mean(sub[-6:]) >= 37.5)
    else:
        recent_3h = int_arr[-3:]
        peak_idx = int(np.argmax(recent_3h))
        peak_temp = float(recent_3h[peak_idx])
        post_peak_min = float(np.min(recent_3h[peak_idx:]))
        swarm_drop = peak_temp - post_peak_min
        current_temp = float(int_arr[-1])
        heat_stress = bool(current_temp >= 37.5)

    ferrari_signature = (peak_temp >= 34.5) and (swarm_drop >= 1.5)

    return ThermalPhenology(
        available=True,
        quality_score=float(np.clip(sensor_quality, 0.0, 1.0)),
        current_brood_temp_c=current_temp,
        mean_brood_temp_24h_c=float(np.mean(int_24)),
        ta_internal_c=ta_internal,
        ta_external_c=ta_external,
        thermoregulation_index=ti,
        brood_mass_proxy=brood_mass_proxy,
        ferrari_swarm_temp_drop_c=swarm_drop,
        ferrari_swarm_signature=ferrari_signature,
        heat_stress_active=heat_stress,
    )


# ---------------------------------------------------------------------------
# 3. Calibrated Bayesian Log-Odds Fuser
# ---------------------------------------------------------------------------


def _logit(p: float) -> float:
    p_clamped = min(max(p, EPSILON), 1.0 - EPSILON)
    return math.log(p_clamped / (1.0 - p_clamped))


def _sigmoid(x: float) -> float:
    if x >= 0:
        z = math.exp(-x)
        return 1.0 / (1.0 + z)
    z = math.exp(x)
    return z / (1.0 + z)


@dataclass(frozen=True)
class ModalityEvidence:
    name: str
    probability: float
    quality: float  # Real-time quality gate score [0.0, 1.0]
    weight: float = 1.0  # Domain-calibrated reliability weight
    training_prior: Optional[float] = None
    source_prior: Optional[float] = None
    block: Optional[str] = None
    llr_cap: Optional[float] = None


@dataclass(frozen=True)
class BayesianFusionResult:
    fused_prob: float
    active_modalities: Tuple[str, ...]
    disagreement_score: float
    effective_weight_ratio: float


class BayesianLogOddsFuser:
    """Log-odds Bayesian opinion pool with real-time quality weighting."""

    def __init__(self, min_quality_threshold: float = 0.35) -> None:
        self.min_quality_threshold = min_quality_threshold

    def fuse(
        self,
        prior: float,
        evidences: Sequence[ModalityEvidence],
        block_tempering: Optional[Dict[str, Tuple[float, float]]] = None,
    ) -> BayesianFusionResult:
        safe_prior = prior if math.isfinite(prior) else 0.5
        prior_logit = _logit(safe_prior)
        total_possible_weight = sum(
            max(e.weight, 0.0)
            for e in evidences
            if math.isfinite(e.weight)
            and math.isfinite(e.quality)
            and math.isfinite(e.probability)
        )
        fused_logit = prior_logit
        active: List[ModalityEvidence] = []
        active_llrs: List[float] = []
        effective_weight = 0.0
        block_llrs: Dict[str, float] = {}
        unblocked_llr = 0.0

        for ev in evidences:
            if (
                not math.isfinite(ev.probability)
                or not math.isfinite(ev.quality)
                or not math.isfinite(ev.weight)
            ):
                continue
            if ev.quality < self.min_quality_threshold or ev.weight <= 0.0:
                continue
            p = min(max(ev.probability, 0.0), 1.0)
            q = min(max(ev.quality, 0.0), 1.0)
            raw_source_prior = (
                ev.source_prior if ev.source_prior is not None else ev.training_prior
            )
            eff_source_prior = (
                float(raw_source_prior)
                if (
                    raw_source_prior is not None
                    and math.isfinite(raw_source_prior)
                    and 0.0 <= raw_source_prior <= 1.0
                )
                else safe_prior
            )
            llr_raw = _logit(p) - _logit(eff_source_prior)
            if ev.llr_cap is not None and math.isfinite(ev.llr_cap) and ev.llr_cap >= 0.0:
                llr_raw = max(-ev.llr_cap, min(ev.llr_cap, llr_raw))
            delta_llr = ev.weight * q * llr_raw
            if ev.block is not None and block_tempering is not None and ev.block in block_tempering:
                block_llrs[ev.block] = block_llrs.get(ev.block, 0.0) + delta_llr
            else:
                unblocked_llr += delta_llr
            effective_weight += ev.weight * q
            active.append(ev)
            active_llrs.append(llr_raw)

        if block_tempering is not None:
            for blk, (tau_g, max_abs_llr_g) in block_tempering.items():
                if (
                    not math.isfinite(tau_g)
                    or tau_g < 0.0
                    or not math.isfinite(max_abs_llr_g)
                    or max_abs_llr_g < 0.0
                ):
                    raise ValueError(
                        f"Invalid block_tempering for block {blk!r}: {(tau_g, max_abs_llr_g)}"
                    )
            for blk, blk_sum in block_llrs.items():
                if not math.isfinite(blk_sum):
                    continue
                tau_g, max_abs_llr_g = block_tempering[blk]
                tempered = max(-max_abs_llr_g, min(max_abs_llr_g, tau_g * blk_sum))
                fused_logit += tempered
        fused_logit += unblocked_llr

        fused_prob = _sigmoid(fused_logit)

        has_calibrated_prior = any(
            (e.source_prior is not None or e.training_prior is not None)
            for e in active
        )
        if len(active) >= 2:
            if (not has_calibrated_prior) or any(val > 0.25 for val in active_llrs):
                probs = [min(max(e.probability, 0.0), 1.0) for e in active]
                disagreement = float(max(probs) - min(probs))
            else:
                implied_probs = [_sigmoid(prior_logit + val) for val in active_llrs]
                disagreement = float(max(implied_probs) - min(implied_probs))
        else:
            disagreement = 0.0

        weight_ratio = (
            effective_weight / total_possible_weight
            if total_possible_weight > EPSILON
            else 0.0
        )

        return BayesianFusionResult(
            fused_prob=fused_prob,
            active_modalities=tuple(e.name for e in active),
            disagreement_score=disagreement,
            effective_weight_ratio=float(min(weight_ratio, 1.0)),
        )


# ---------------------------------------------------------------------------
# 4. Cross-Modal Policy & Dual-Pathway A. m. scutellata Fusion Engine
# ---------------------------------------------------------------------------


class MultimodalFusionEngine:
    """
    Executes PRD-05 corroboration rules across Vision v3.0 (including Queen
    Spotter & Queen Cells), Edge Sound v5.0, ApiSense Thermal Phenology, and
    PLIP Scale Weight Phenology.
    """

    EVENT_PRIORS: Dict[str, float] = {
        "prime_swarm": 0.05,
        "cast_swarm": 0.04,
        "queenless": 0.06,
        "dearth_absconding": 0.08,
        "disturbance_absconding": 0.05,
        "robbing": 0.05,
        "varroa": 0.12,
    }

    DEFAULT_BLOCK_TEMPERING: Dict[str, Tuple[float, float]] = {
        "acoustic": (0.65, 2.8),
        "vision": (0.60, 3.0),
        "plip_weight": (0.85, 2.6),
        "apisense_env": (0.80, 2.4),
        "entrance": (0.75, 2.2),
    }

    DISAGREEMENT_THRESHOLD = 0.35
    BORDERLINE_LOW = 0.55
    BORDERLINE_HIGH = 0.85

    def __init__(
        self,
        fuser: Optional[BayesianLogOddsFuser] = None,
        block_tempering: Optional[Dict[str, Tuple[float, float]]] = None,
    ) -> None:
        self.fuser = fuser or BayesianLogOddsFuser()
        self.block_tempering: Optional[Dict[str, Tuple[float, float]]] = (
            dict(block_tempering) if block_tempering is not None else None
        )

    def _update_persistence(
        self,
        state: HivePersistenceState,
        timestamp_s: float,
        vision: VisionObservation,
        sound: SoundObservation,
        thermal: ThermalPhenology,
    ) -> None:
        if not math.isfinite(timestamp_s):
            return
        if state.last_eval_epoch_s is not None and timestamp_s < state.last_eval_epoch_s:
            # Guard out-of-order / replayed telemetry so persistence clocks never rewind
            return
        dt_hours = 0.0
        if state.last_eval_epoch_s is not None and timestamp_s > state.last_eval_epoch_s:
            dt_hours = min((timestamp_s - state.last_eval_epoch_s) / 3600.0, 2.0)
        state.last_eval_epoch_s = timestamp_s

        if (
            vision.available
            and vision.quality_score >= QUEEN_VISUAL_MIN_QUALITY
            and vision.queen_status == "queen_confirmed_visual"
            and (
                vision.queen_confirmed_prob is None
                or vision.queen_confirmed_prob >= QUEEN_VISUAL_MIN_PROB
            )
        ):
            state.last_queen_confirmed_epoch_s = timestamp_s

        if (
            vision.available
            and vision.quality_score >= QUEEN_VISUAL_MIN_QUALITY
            and vision.queen_cell_count > 0
        ):
            state.last_queen_cell_epoch_s = timestamp_s
            state.recent_queen_cell_count = int(vision.queen_cell_count)
            state.recent_queen_cell_quality = float(vision.quality_score)
            state.recent_queen_cell_type = _normalize_queen_cell_type(
                vision.queen_cell_type
            )

        if sound.available and (
            sound.queen_tooting_prob >= 0.80 or sound.queen_quacking_prob >= 0.80
        ):
            state.consecutive_piping_windows += 1
        else:
            state.consecutive_piping_windows = 0

        if sound.available and sound.queenless_roaring_prob >= 0.82:
            state.queenless_roaring_hours += dt_hours
        else:
            state.queenless_roaring_hours = max(
                0.0, state.queenless_roaring_hours - 2.0 * dt_hours
            )

        if (
            thermal.available
            and thermal.thermoregulation_index is not None
            and thermal.thermoregulation_index < 0.65
        ):
            state.low_ti_hours += dt_hours
        else:
            state.low_ti_hours = max(0.0, state.low_ti_hours - 2.0 * dt_hours)

        if sound.available and sound.absconding_agitation_prob >= 0.75:
            state.absconding_agitation_hours += dt_hours
        else:
            state.absconding_agitation_hours = max(
                0.0, state.absconding_agitation_hours - 2.0 * dt_hours
            )

    @staticmethod
    def _queen_suppression_window(
        state: HivePersistenceState, timestamp_s: float
    ) -> Tuple[bool, Optional[float]]:
        if state.last_queen_confirmed_epoch_s is None:
            return False, None
        elapsed_s = timestamp_s - state.last_queen_confirmed_epoch_s
        if 0.0 <= elapsed_s < QUEEN_CONFIRMED_SUPPRESSION_S:
            days_rem = (QUEEN_CONFIRMED_SUPPRESSION_S - elapsed_s) / SECONDS_PER_DAY
            return True, round(days_rem, 2)
        return False, None

    @staticmethod
    def _queen_cell_swarm_evidence(
        state: HivePersistenceState, timestamp_s: float
    ) -> Tuple[int, Optional[ModalityEvidence]]:
        if (
            state.last_queen_cell_epoch_s is None
            or state.recent_queen_cell_count <= 0
        ):
            return 0, None

        elapsed_s = timestamp_s - state.last_queen_cell_epoch_s
        if elapsed_s < 0.0 or elapsed_s >= QUEEN_CELL_SWARM_WINDOW_S:
            return 0, None

        count = state.recent_queen_cell_count
        age_days = elapsed_s / SECONDS_PER_DAY
        decay = max(0.50, 1.0 - 0.10 * age_days)
        eff_quality = float(
            np.clip(state.recent_queen_cell_quality * decay, 0.0, 1.0)
        )

        if count == 1:
            prob, weight = 0.72, 0.75
        elif count <= 3:
            prob, weight = 0.86, 0.95
        else:
            prob, weight = 0.94, 1.15

        qct = _normalize_queen_cell_type(state.recent_queen_cell_type)
        if qct in {"play_cup", "supersedure_or_emergency_face"}:
            return count, None

        return count, ModalityEvidence(
            name="vision_queen_cells",
            probability=prob,
            quality=eff_quality,
            weight=weight,
            training_prior=0.05,
            source_prior=0.05,
            block="vision",
        )

    @staticmethod
    def _evaluate_queen_cell_culling_safety(
        vision: VisionObservation,
        sound: SoundObservation,
        thermal: ThermalPhenology,
        weight: WeightPhenology,
        state: HivePersistenceState,
        active_queen_cells: int,
        queen_suppressed: bool,
    ) -> Tuple[str, bool, bool]:
        """
        Clinical safety gate for queen-cell management:
        ONLY allows suggesting swarm split/culling surplus queen cells when
        `queen_cell_type == "swarm_margin"` AND (`wcraw_kg_per_day >= 0.0` AND
        `ti_score >= 0.85`, or corroborated tooting + quacking) AND NOT
        `missing_queen_prob >= 0.45`.
        """
        if vision.available and vision.queen_cell_count > 0:
            eff_qct = _normalize_queen_cell_type(vision.queen_cell_type)
        elif active_queen_cells > 0:
            eff_qct = _normalize_queen_cell_type(state.recent_queen_cell_type)
        else:
            eff_qct = _normalize_queen_cell_type(vision.queen_cell_type)

        wcraw_kg_per_day = (
            weight.wcraw_g_per_day / 1000.0 if weight.available else None
        )
        ti_score = (
            thermal.thermoregulation_index
            if (thermal.available and thermal.thermoregulation_index is not None)
            else None
        )
        healthy_flow_and_brood = (
            wcraw_kg_per_day is not None
            and wcraw_kg_per_day >= 0.0
            and ti_score is not None
            and ti_score >= 0.85
        )
        corroborated_tooting_quacking = (
            sound.available
            and sound.queen_tooting_prob >= 0.70
            and sound.queen_quacking_prob >= 0.70
        )
        missing_queen_signal = (
            (vision.available and vision.missing_queen_prob >= 0.45)
            or (
                sound.available
                and sound.queenless_roaring_prob >= 0.45
                and not queen_suppressed
            )
        )

        allow_cull_and_split = (
            eff_qct == "swarm_margin"
            and (healthy_flow_and_brood or corroborated_tooting_quacking)
            and not missing_queen_signal
        )
        warn_no_destroy = (
            eff_qct in {"supersedure_or_emergency_face", "play_cup"}
            or (eff_qct == "unknown" and not healthy_flow_and_brood)
            or missing_queen_signal
            or (eff_qct == "swarm_margin" and not allow_cull_and_split)
        )
        return eff_qct, allow_cull_and_split, warn_no_destroy

    @staticmethod
    def _thermal_queenless_prob(thermal: ThermalPhenology) -> float:
        if not thermal.available or thermal.thermoregulation_index is None:
            return 0.0
        ti = thermal.thermoregulation_index
        if ti >= 0.85:
            return 0.05
        if ti <= 0.45:
            return 0.92
        return float(0.05 + (0.85 - ti) / 0.40 * 0.87)

    @staticmethod
    def _classify_swarm_track(
        vision: VisionObservation,
        sound: SoundObservation,
        thermal: ThermalPhenology,
        weight: WeightPhenology,
        swarm_fusion: BayesianFusionResult,
        cast_fusion: BayesianFusionResult,
        active_queen_cells: int,
        decision_status: Optional[EventDecisionStatus] = None,
        entrance: Optional[EntranceTrafficObservation] = None,
        queen_cell_safety: Optional[Tuple[str, bool, bool]] = None,
    ) -> TrackAssessment:
        """
        Classifies the independent reproductive Swarm track into
        NONE / WATCH / PREPARE / IMMINENT / DEPARTED.
        """
        prime_prob = float(swarm_fusion.fused_prob)
        cast_prob = float(cast_fusion.fused_prob)
        if cast_prob > prime_prob:
            best_prob = cast_prob
            best_pathway = "cast_swarm"
            active_mods = list(cast_fusion.active_modalities)
        else:
            best_prob = prime_prob
            best_pathway = "prime_swarm"
            active_mods = list(swarm_fusion.active_modalities)

        def _add_mod(name: str) -> None:
            if name not in active_mods:
                active_mods.append(name)

        reasons: List[str] = []

        piping_prob = (
            max(sound.queen_tooting_prob, sound.queen_quacking_prob)
            if sound.available
            else 0.0
        )
        low_200hz = sound.low_freq_200hz_prob if sound.available else 0.0
        swarm_500_600 = sound.prime_swarm_500_600hz_prob if sound.available else 0.0
        ferrari_drop = thermal.available and thermal.ferrari_swarm_signature
        bee_cov = (
            vision.bee_coverage_pct
            if (vision.available and vision.bee_coverage_pct is not None)
            else None
        )
        exodus = weight.available and weight.sudden_exodus_detected
        entrance_swarm = (
            entrance is not None
            and entrance.available
            and (
                entrance.behavior_state == "swarm_or_absconding_outflow"
                or entrance.swarm_outflow_prob >= 0.70
            )
        )

        eff_qct, allow_cull_and_split, warn_no_destroy = (
            queen_cell_safety
            if queen_cell_safety is not None
            else (
                _normalize_queen_cell_type(vision.queen_cell_type),
                False,
                True,
            )
        )
        swarm_cells_active = (
            active_queen_cells
            if eff_qct in {"swarm_margin", "unknown"}
            else 0
        )

        # Collect descriptive reasons and supplemental active modalities
        if low_200hz >= 0.55:
            _add_mod("sound_200hz")
            reasons.append(f"Pre-swarm ~200 Hz acoustic rise ({low_200hz:.2f})")
        if swarm_500_600 >= 0.55:
            _add_mod("sound")
            reasons.append(f"Elevated 500-600 Hz swarm buzz ({swarm_500_600:.2f})")
        if piping_prob >= 0.70:
            _add_mod("sound")
            reasons.append(f"Queen piping/tooting detected ({piping_prob:.2f})")
            best_pathway = "cast_swarm"
            best_prob = max(best_prob, piping_prob)
        if ferrari_drop:
            _add_mod("thermal")
            reasons.append(
                f"Ferrari thermal pre-swarm drop ({thermal.ferrari_swarm_temp_drop_c:.1f} C)"
            )
        if swarm_cells_active >= 1:
            _add_mod("vision_queen_cells")
            reasons.append(f"{swarm_cells_active} active queen cell(s) on comb ({eff_qct})")
        if bee_cov is not None and bee_cov >= 80.0:
            _add_mod("vision")
            reasons.append(f"High adult bee coverage / crowding ({bee_cov:.1f}%)")
        if entrance_swarm:
            _add_mod("entrance_traffic")
            reasons.append("Elevated entrance swarm outflow")
        if exodus:
            _add_mod("weight")
            reasons.append(
                f"Sudden biomass drop ({weight.delta_60m_kg:.2f} kg / 60m)"
            )

        distinct_mod_count = len(active_mods)
        corroborated = distinct_mod_count >= 2

        # Stage precedence: DEPARTED > IMMINENT > PREPARE > WATCH > NONE
        if exodus and (
            decision_status == EventDecisionStatus.SWARM_DEPARTED
            or best_prob >= 0.55
            or swarm_500_600 >= 0.65
            or ferrari_drop
            or swarm_cells_active >= 1
            or entrance_swarm
        ):
            stage = TrackStage.DEPARTED
            corroborated = True
            playbook = (
                "Swarm departed: inspect nearby branches and bait hives immediately, "
                "then verify remaining queen cells and brood coverage."
            )
        elif (
            piping_prob >= 0.70
            or ferrari_drop
            or (best_prob >= 0.80 and distinct_mod_count >= 2)
        ):
            stage = TrackStage.IMMINENT
            corroborated = distinct_mod_count >= 2 or ferrari_drop or piping_prob >= 0.80
            if allow_cull_and_split:
                playbook = (
                    "Swarm imminent (swarm-margin cells confirmed): split colony or add "
                    "super immediately; if cast-swarm piping is active, cull surplus "
                    "swarm-margin queen cells within 24-48h."
                )
            elif warn_no_destroy:
                playbook = (
                    f"Swarm/piping alert: {NO_REQUEEN_DESTROY_WARNING} "
                    "Inspect comb gently to verify queen presence and cell placement before any split."
                )
            else:
                playbook = (
                    "Swarm imminent: inspect queen cell placement (margin vs. comb face) "
                    "before splitting or adding super; do not destroy supersedure/face cells."
                )
        elif (
            best_prob >= 0.55
            or (
                swarm_cells_active >= 1
                and (low_200hz >= 0.55 or swarm_500_600 >= 0.55 or (bee_cov is not None and bee_cov >= 75.0))
            )
        ):
            stage = TrackStage.PREPARE
            if allow_cull_and_split:
                playbook = (
                    "Swarm preparation underway: schedule daytime frame inspection, "
                    "prepare nucleus split equipment, and expand brood/super space."
                )
            elif warn_no_destroy:
                playbook = (
                    f"Queen cell preparation observed ({eff_qct}): {NO_REQUEEN_DESTROY_WARNING} "
                    "Verify queen presence and brood solidity before intervening."
                )
            else:
                playbook = (
                    "Swarm preparation underway: schedule daytime frame inspection and "
                    "expand brood/super space."
                )
        elif (
            low_200hz >= 0.55
            or swarm_500_600 >= 0.55
            or (bee_cov is not None and bee_cov >= 80.0)
            or best_prob >= 0.25
        ):
            stage = TrackStage.WATCH
            playbook = (
                "Early swarm watch: monitor ~200 Hz / 500-600 Hz acoustics and "
                "comb crowding closely over the next 48-72h; avoid unnecessary openings."
            )
        else:
            stage = TrackStage.NONE
            best_pathway = "none"
            corroborated = False
            playbook = "No swarm-track intervention required."

        return TrackAssessment(
            track="swarm",
            stage=stage,
            probability=round(float(min(max(best_prob, 0.0), 1.0)), 4),
            pathway=best_pathway,
            active_modalities=active_mods,
            corroborated=corroborated,
            reasons=reasons,
            action_playbook=playbook,
        )

    @staticmethod
    def _classify_absconding_track(
        vision: VisionObservation,
        sound: SoundObservation,
        thermal: ThermalPhenology,
        weight: WeightPhenology,
        state: HivePersistenceState,
        dearth_fusion: BayesianFusionResult,
        dist_fusion: BayesianFusionResult,
        pest_trigger: bool,
        entrance: Optional[EntranceTrafficObservation] = None,
    ) -> TrackAssessment:
        """
        Classifies the independent Absconding (A. m. scutellata dearth or
        disturbance migration) track into NONE / WATCH / PREPARE / IMMINENT / DEPARTED.
        """
        dearth_prob = float(dearth_fusion.fused_prob)
        dist_prob = float(dist_fusion.fused_prob)
        if dist_prob > dearth_prob:
            best_prob = dist_prob
            best_pathway = "disturbance_absconding"
            active_mods = list(dist_fusion.active_modalities)
        else:
            best_prob = dearth_prob
            best_pathway = "dearth_absconding"
            active_mods = list(dearth_fusion.active_modalities)

        def _add_mod(name: str) -> None:
            if name not in active_mods:
                active_mods.append(name)

        reasons: List[str] = []

        neg_days = weight.negative_wcraw_days if weight.available else 0
        exodus = weight.available and weight.sudden_exodus_detected
        nectar_pct = (
            vision.nectar_cell_pct
            if (vision.available and vision.nectar_cell_pct is not None)
            else None
        )
        open_brood_pct = (
            vision.open_brood_pct
            if (vision.available and vision.open_brood_pct is not None)
            else None
        )
        nectar_low = nectar_pct is not None and nectar_pct < 15.0
        open_brood_low = open_brood_pct is not None and open_brood_pct < 10.0

        heat_stress = thermal.available and thermal.heat_stress_active
        widening_ta = (
            thermal.available
            and (
                (thermal.ta_internal_c >= 3.5)
                or (
                    thermal.thermoregulation_index is not None
                    and thermal.thermoregulation_index < 0.72
                )
            )
        )
        thermal_abandonment = (
            thermal.available
            and thermal.thermoregulation_index is not None
            and thermal.thermoregulation_index < 0.50
            and state.low_ti_hours >= 24.0
        )
        abs_agitation = sound.absconding_agitation_prob if sound.available else 0.0
        sustained_agitation = (
            abs_agitation >= 0.70 or state.absconding_agitation_hours >= 24.0
        )

        # Collect reasons & active modalities
        if neg_days >= 7:
            _add_mod("weight_wcraw")
            reasons.append(f"Negative WCRAW streak ({neg_days} days)")
        if nectar_low:
            _add_mod("vision")
            reasons.append(f"Declining nectar stores ({nectar_pct:.1f}%)")
        if open_brood_low:
            _add_mod("vision")
            reasons.append(f"Declining open brood ({open_brood_pct:.1f}%)")
        if widening_ta:
            _add_mod("thermal")
            if thermal.thermoregulation_index is not None:
                reasons.append(
                    f"Weakened brood thermoregulation (TI={thermal.thermoregulation_index:.2f}, Ta={thermal.ta_internal_c:.1f} C)"
                )
            else:
                reasons.append(
                    f"Widening internal thermal amplitude (Ta={thermal.ta_internal_c:.1f} C)"
                )
        if heat_stress:
            _add_mod("thermal_heat")
            reasons.append(
                f"Interior heat stress ({thermal.current_brood_temp_c:.1f} C >= 37.5 C)"
            )
            best_pathway = "disturbance_absconding"
        if pest_trigger:
            _add_mod("vision_pest")
            reasons.append("Predator/ant/SHB disturbance detected")
            best_pathway = "disturbance_absconding"
        if sustained_agitation:
            _add_mod("sound_restless")
            reasons.append(
                f"Sustained absconding agitation (prob={abs_agitation:.2f}, hrs={state.absconding_agitation_hours:.1f})"
            )
        if exodus:
            _add_mod("weight")
            reasons.append(
                f"Sudden biomass drop ({weight.delta_60m_kg:.2f} kg / 60m)"
            )

        distinct_mod_count = len(active_mods)
        corroborated = distinct_mod_count >= 2
        dearth_stress_context = (
            neg_days >= 7 or nectar_low or open_brood_low or sustained_agitation
        )
        disturbance_context = pest_trigger or heat_stress or thermal_abandonment

        # Stage precedence: DEPARTED > IMMINENT > PREPARE > WATCH > NONE
        if exodus and (dearth_stress_context or disturbance_context or best_prob >= 0.55):
            stage = TrackStage.DEPARTED
            corroborated = True
            if disturbance_context:
                best_pathway = "disturbance_absconding"
            else:
                best_pathway = "dearth_absconding"
            playbook = (
                "Colony absconding departure detected: secure empty comb against wax moth/SHB, "
                "remediate predators/heat exposure, and log cause for apiary mitigation."
            )
        elif (
            (best_prob >= 0.80 and distinct_mod_count >= 2)
            or pest_trigger
            or (heat_stress and abs_agitation >= 0.65)
            or thermal_abandonment
        ):
            stage = TrackStage.IMMINENT
            corroborated = distinct_mod_count >= 2 or pest_trigger or heat_stress
            if dist_prob >= dearth_prob or pest_trigger or heat_stress:
                best_pathway = "disturbance_absconding"
            else:
                best_pathway = "dearth_absconding"
            playbook = (
                "Absconding imminent: do NOT open the brood box unnecessarily. "
                "Grease ant guards, add canopy shade and clean water, and narrow entrance."
            )
        elif (
            best_prob >= 0.55
            or (neg_days >= 14 and (nectar_low or open_brood_low))
            or (sustained_agitation and (neg_days >= 7 or widening_ta or nectar_low))
        ):
            stage = TrackStage.PREPARE
            if dist_prob > dearth_prob:
                best_pathway = "disturbance_absconding"
            else:
                best_pathway = "dearth_absconding"
            playbook = (
                "Elevated absconding risk: provide clean water source, shade, and "
                "supplemental carbohydrate/protein feeding while checking stand barriers."
            )
        elif (
            widening_ta
            or nectar_low
            or open_brood_low
            or neg_days >= 7
            or best_prob >= 0.25
        ):
            stage = TrackStage.WATCH
            playbook = (
                "Early absconding watch: track WCRAW trend, nectar/open-brood reserves, "
                "and thermal amplitude over the next 7 days; plan preventative water/shade."
            )
        else:
            stage = TrackStage.NONE
            best_pathway = "none"
            corroborated = False
            playbook = "No absconding-track intervention required."

        return TrackAssessment(
            track="absconding",
            stage=stage,
            probability=round(float(min(max(best_prob, 0.0), 1.0)), 4),
            pathway=best_pathway,
            active_modalities=active_mods,
            corroborated=corroborated,
            reasons=reasons,
            action_playbook=playbook,
        )

    @staticmethod
    def _softmax3(
        z_nom: float, z_swarm: float, z_abscond: float
    ) -> Tuple[float, float, float]:
        m = max(z_nom, z_swarm, z_abscond)
        e_nom = math.exp(z_nom - m)
        e_swarm = math.exp(z_swarm - m)
        e_abs = math.exp(z_abscond - m)
        denom = e_nom + e_swarm + e_abs
        if denom <= 0.0 or not math.isfinite(denom):
            return 1.0, 0.0, 0.0
        p_swarm = e_swarm / denom
        p_abs = e_abs / denom
        p_nom = max(0.0, 1.0 - p_swarm - p_abs)
        return p_nom, p_swarm, p_abs

    @classmethod
    def _compute_competing_risk(
        cls,
        *,
        vision: VisionObservation,
        sound: SoundObservation,
        thermal: ThermalPhenology,
        weight: WeightPhenology,
        state: HivePersistenceState,
        swarm_fusion: BayesianFusionResult,
        cast_fusion: BayesianFusionResult,
        dearth_fusion: BayesianFusionResult,
        dist_fusion: BayesianFusionResult,
        active_queen_cells: int,
        eff_qct: str,
        pest_trigger: bool,
        queen_suppressed: bool,
    ) -> Tuple[float, float, float]:
        """
        Coupled 3-class competing-risk softmax over
        `(z_nominal=0.0, z_swarm_reproductive, z_abscond_stress)` yielding
        `(p_nominal, p_swarm_reproductive, p_abscond_stress)` with sum == 1.0.
        """
        z_nom = 0.0
        z_swarm = _logit(max(swarm_fusion.fused_prob, cast_fusion.fused_prob))
        z_abscond = _logit(max(dearth_fusion.fused_prob, dist_fusion.fused_prob))

        ti = (
            thermal.thermoregulation_index
            if (thermal.available and thermal.thermoregulation_index is not None)
            else None
        )
        brood_ok = (
            (
                vision.available
                and vision.brood_solidity_pct is not None
                and vision.brood_solidity_pct >= 65.0
            )
            or (ti is not None and ti >= 0.85)
        )
        brood_failing = (
            (
                vision.available
                and vision.brood_solidity_pct is not None
                and vision.brood_solidity_pct < 65.0
            )
            or (ti is not None and ti < 0.65)
            or (thermal.available and thermal.ta_internal_c >= 3.5)
            or (state.low_ti_hours >= 24.0)
        )
        neg_wcraw = weight.available and (
            weight.negative_wcraw_days >= 7 or weight.wcraw_g_per_day < -20.0
        )
        pos_wcraw = (
            weight.available
            and weight.wcraw_g_per_day >= 0.0
            and weight.negative_wcraw_days < 3
        )

        swarm_acoustic = sound.available and (
            sound.prime_swarm_500_600hz_prob >= 0.55
            or sound.queen_tooting_prob >= 0.55
            or sound.queen_quacking_prob >= 0.55
        )
        ferrari_drop = thermal.available and thermal.ferrari_swarm_signature
        swarm_margin_cells = active_queen_cells >= 1 and eff_qct == "swarm_margin"
        supersedure_cells = (
            active_queen_cells >= 1 and eff_qct == "supersedure_or_emergency_face"
        )
        high_varroa = vision.available and (
            vision.mites_per_100_bees_ile >= 2.0
            or vision.dwv_prob >= 0.65
            or vision.varroa_prob >= 0.70
        )
        missing_queen_sig = (
            vision.available and vision.missing_queen_prob >= 0.45
        ) or (
            sound.available
            and sound.queenless_roaring_prob >= 0.65
            and not queen_suppressed
        )
        low_freq_200 = sound.low_freq_200hz_prob if sound.available else 0.0

        stress_context = (
            brood_failing
            or neg_wcraw
            or high_varroa
            or pest_trigger
            or (thermal.available and thermal.heat_stress_active)
            or missing_queen_sig
            or supersedure_cells
            or (vision.available and vision.robbing_fighting_prob >= 0.70)
            or (sound.available and sound.absconding_agitation_prob >= 0.65)
        )
        swarm_context = ferrari_drop or swarm_acoustic or swarm_margin_cells

        if swarm_context and not brood_failing and not neg_wcraw:
            if brood_ok or pos_wcraw:
                z_swarm += 0.9
                z_abscond -= 1.0
            if ferrari_drop:
                z_swarm += 1.4
                z_abscond -= 0.8
            if swarm_margin_cells:
                z_swarm += 1.2
                z_abscond -= 0.9

        if brood_failing:
            z_abscond += 1.1
            z_swarm -= 1.2
        if neg_wcraw:
            z_abscond += (
                1.5 if (weight.available and weight.negative_wcraw_days >= 14) else 0.9
            )
            z_swarm -= 1.0
        if high_varroa:
            z_abscond += 1.1
            z_swarm -= 0.8
        if (
            pest_trigger
            or (thermal.available and thermal.heat_stress_active)
            or (vision.available and vision.robbing_fighting_prob >= 0.70)
        ):
            z_abscond += 1.3
            z_swarm -= 1.2
        if missing_queen_sig or supersedure_cells:
            z_abscond += 0.9
            z_swarm -= 1.1

        if low_freq_200 >= 0.55:
            if stress_context and not (
                ferrari_drop
                or (sound.available and sound.prime_swarm_500_600hz_prob >= 0.65)
            ):
                z_abscond += 1.3 * (low_freq_200 - 0.35)
                z_swarm -= 0.5
            elif swarm_context:
                z_swarm += 0.5 * (low_freq_200 - 0.35)

        if weight.available and weight.sudden_exodus_detected:
            if swarm_context and not stress_context:
                z_swarm += 2.6
                z_abscond -= 0.6
            elif stress_context and not swarm_context:
                z_abscond += 2.6
                z_swarm -= 0.6
            elif swarm_context and stress_context:
                if brood_ok and pos_wcraw:
                    z_swarm += 2.2
                else:
                    z_abscond += 2.2
            else:
                z_swarm += 1.1
                z_abscond += 1.1

        return cls._softmax3(z_nom, z_swarm, z_abscond)

    def evaluate(
        self,
        hive_id: str,
        timestamp_s: float,
        vision: VisionObservation,
        sound: SoundObservation,
        thermal: ThermalPhenology,
        weight: WeightPhenology,
        state: HivePersistenceState,
        hive_air: Optional[HiveAirPhenology] = None,
        entrance: Optional[EntranceTrafficObservation] = None,
    ) -> FusionDecision:
        self._update_persistence(state, timestamp_s, vision, sound, thermal)

        queen_suppressed, queen_suppression_days_left = self._queen_suppression_window(
            state, timestamp_s
        )
        active_queen_cells, queen_cell_ev = self._queen_cell_swarm_evidence(
            state, timestamp_s
        )
        queen_cell_safety = self._evaluate_queen_cell_culling_safety(
            vision=vision,
            sound=sound,
            thermal=thermal,
            weight=weight,
            state=state,
            active_queen_cells=active_queen_cells,
            queen_suppressed=queen_suppressed,
        )
        eff_qct, allow_cull_and_split, warn_no_destroy = queen_cell_safety

        candidates: List[Tuple[int, FusionDecision]] = []
        active_learning_flags: List[Tuple[str, BayesianFusionResult]] = []
        silent_retrain_on_queen_suppression = False

        # 1. Robbing / Predator Attack
        robbing_prior = self.EVENT_PRIORS["robbing"]
        rob_weight_prob = (
            0.88
            if (weight.available and weight.robbing_weight_rate_g_per_hr <= -150.0)
            else robbing_prior
        )
        rob_fusion = self.fuser.fuse(
            prior=robbing_prior,
            evidences=[
                ModalityEvidence(
                    "sound",
                    sound.robbing_agitation_600_2000hz_prob,
                    sound.quality_score if sound.available else 0.0,
                    weight=1.0,
                    training_prior=0.5,
                    source_prior=0.5,
                    block="acoustic",
                ),
                ModalityEvidence(
                    "vision",
                    vision.robbing_fighting_prob,
                    vision.quality_score if vision.available else 0.0,
                    weight=1.0,
                    training_prior=0.5,
                    source_prior=0.5,
                    block="vision",
                ),
                ModalityEvidence(
                    "weight",
                    rob_weight_prob,
                    weight.quality_score if weight.available else 0.0,
                    weight=0.8,
                    training_prior=robbing_prior,
                    source_prior=robbing_prior,
                    block="plip_weight",
                ),
            ],
            block_tempering=self.block_tempering,
        )
        sound_robbing_hit = (
            sound.available
            and sound.is_daytime
            and sound.robbing_z_score >= 3.0
            and sound.robbing_agitation_600_2000hz_prob >= 0.75
        )
        vision_robbing_hit = vision.available and vision.robbing_fighting_prob >= 0.80
        weight_robbing_hit = (
            weight.available and weight.robbing_weight_rate_g_per_hr <= -150.0
        )

        if sound_robbing_hit and (vision_robbing_hit or weight_robbing_hit):
            candidates.append(
                (
                    100,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.ROBBING_CRITICAL,
                        severity=AlertSeverity.CRITICAL_SMS,
                        fused_probability=rob_fusion.fused_prob,
                        active_modalities=rob_fusion.active_modalities,
                        disagreement_score=rob_fusion.disagreement_score,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=(
                            "Immediate action: reduce hive entrance to 2-3 cm, "
                            "inspect ant guards and honey-badger straps."
                        ),
                        evidence={
                            "robbing_z_score": sound.robbing_z_score,
                            "vision_fighting_prob": vision.robbing_fighting_prob,
                            "weight_rate_g_per_hr": weight.robbing_weight_rate_g_per_hr,
                        },
                    ),
                )
            )
        elif rob_fusion.disagreement_score >= self.DISAGREEMENT_THRESHOLD:
            active_learning_flags.append(("robbing", rob_fusion))

        # 2. Absconding — Pathway B: Disturbance (includes PRD-09 k-of-n entrance predators)
        entrance_pred_prob = (
            entrance.predator_prob
            if (entrance is not None and entrance.available)
            else 0.0
        )
        pest_prob = max(
            vision.ant_intrusion_prob,
            vision.shb_prob,
            vision.predator_wasp_prob,
            entrance_pred_prob,
        )
        dist_prior = self.EVENT_PRIORS["disturbance_absconding"]
        heat_prob = 0.90 if (thermal.available and thermal.heat_stress_active) else dist_prior
        dist_evidences = [
            ModalityEvidence(
                "vision_pest",
                max(vision.ant_intrusion_prob, vision.shb_prob, vision.predator_wasp_prob),
                vision.quality_score if vision.available else 0.0,
                weight=1.1,
                training_prior=0.5,
                source_prior=0.5,
                block="vision",
            ),
            ModalityEvidence(
                "thermal_heat",
                heat_prob,
                thermal.quality_score if thermal.available else 0.0,
                weight=1.0,
                training_prior=dist_prior,
                source_prior=dist_prior,
                block="apisense_env",
            ),
            ModalityEvidence(
                "sound_agitation",
                sound.robbing_agitation_600_2000hz_prob,
                sound.quality_score if sound.available else 0.0,
                weight=0.9,
                training_prior=0.5,
                source_prior=0.5,
                block="acoustic",
            ),
        ]
        if entrance is not None and entrance.available and entrance.quality_score > 0.0:
            dist_evidences.append(
                ModalityEvidence(
                    "entrance_predator",
                    entrance.predator_prob,
                    entrance.quality_score,
                    weight=1.1,
                    training_prior=0.5,
                    source_prior=0.5,
                    block="entrance",
                )
            )
        dist_fusion = self.fuser.fuse(
            prior=dist_prior,
            evidences=dist_evidences,
            block_tempering=self.block_tempering,
        )
        pest_trigger = (vision.available and max(vision.ant_intrusion_prob, vision.shb_prob, vision.predator_wasp_prob) >= 0.80) or (
            entrance is not None
            and entrance.available
            and entrance.quality_score >= 0.50
            and entrance.predator_prob >= 0.80
        )
        thermal_agitation_trigger = (
            thermal.available
            and thermal.heat_stress_active
            and sound.available
            and sound.robbing_agitation_600_2000hz_prob >= 0.75
        )
        if pest_trigger or thermal_agitation_trigger:
            candidates.append(
                (
                    95,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.DISTURBANCE_URGENT,
                        severity=AlertSeverity.URGENT_SMS,
                        fused_probability=dist_fusion.fused_prob,
                        active_modalities=dist_fusion.active_modalities,
                        disagreement_score=dist_fusion.disagreement_score,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=(
                            "Disturbance absconding risk (A. m. scutellata): "
                            "re-grease ant guards, add canopy shade/water, "
                            "and narrow entrance without opening brood box."
                        ),
                        evidence={
                            "pest_prob": pest_prob,
                            "brood_temp_c": thermal.current_brood_temp_c,
                            "sound_agitation_prob": sound.robbing_agitation_600_2000hz_prob,
                        },
                    ),
                )
            )

        # 3. Prime Swarm Imminent / Departed (Ferrari + Queen-Cell Weighting)
        prime_swarm_prior = self.EVENT_PRIORS["prime_swarm"]
        swarm_thermal_prob = (
            0.90
            if (thermal.available and thermal.ferrari_swarm_signature)
            else prime_swarm_prior
        )
        swarm_evidences: List[ModalityEvidence] = [
            ModalityEvidence(
                "sound",
                sound.prime_swarm_500_600hz_prob,
                sound.quality_score if sound.available else 0.0,
                weight=1.1,
                training_prior=0.5,
                source_prior=0.5,
                block="acoustic",
            ),
            ModalityEvidence(
                "thermal",
                swarm_thermal_prob,
                thermal.quality_score if thermal.available else 0.0,
                weight=1.0,
                training_prior=prime_swarm_prior,
                source_prior=prime_swarm_prior,
                block="apisense_env",
            ),
            ModalityEvidence(
                "vision",
                vision.bearding_turbulence_prob,
                vision.quality_score if vision.available else 0.0,
                weight=0.8,
                training_prior=0.5,
                source_prior=0.5,
                block="vision",
            ),
        ]
        if queen_cell_ev is not None:
            swarm_evidences.append(queen_cell_ev)

        entrance_swarm_hit = False
        entrance_orientation_benign = False
        if entrance is not None and entrance.available and entrance.quality_score >= 0.50:
            if entrance.behavior_state == "orientation_flight":
                entrance_orientation_benign = True
                swarm_evidences.append(
                    ModalityEvidence(
                        "entrance_traffic",
                        0.08,
                        entrance.quality_score,
                        weight=1.0,
                        training_prior=0.5,
                        source_prior=0.5,
                        block="entrance",
                    )
                )
            elif (
                entrance.behavior_state == "swarm_or_absconding_outflow"
                or entrance.swarm_outflow_prob >= 0.70
            ):
                entrance_swarm_hit = True
                swarm_evidences.append(
                    ModalityEvidence(
                        "entrance_traffic",
                        entrance.swarm_outflow_prob if entrance.swarm_outflow_prob > 0.0 else 0.75,
                        entrance.quality_score,
                        weight=1.05,
                        training_prior=0.5,
                        source_prior=0.5,
                        block="entrance",
                    )
                )

        swarm_fusion = self.fuser.fuse(
            prior=prime_swarm_prior,
            evidences=swarm_evidences,
            block_tempering=self.block_tempering,
        )

        swarm_cells_active = (
            active_queen_cells if eff_qct in {"swarm_margin", "unknown"} else 0
        )
        queen_cell_swarm_hit = swarm_cells_active >= 2
        sound_swarm_strong = sound.available and sound.prime_swarm_500_600hz_prob >= 0.85
        sound_swarm_elevated = (
            sound.available
            and sound.prime_swarm_500_600hz_prob >= 0.75
            and (queen_cell_swarm_hit or entrance_swarm_hit)
            and swarm_fusion.fused_prob >= 0.85
        )
        corroborated_swarm = (
            not entrance_orientation_benign
            and (
                (
                    sound_swarm_strong
                    and (
                        (thermal.available and thermal.ferrari_swarm_signature)
                        or (vision.available and vision.bearding_turbulence_prob >= 0.75)
                        or (swarm_cells_active >= 1)
                        or entrance_swarm_hit
                    )
                )
                or sound_swarm_elevated
            )
        )

        if weight.available and weight.sudden_exodus_detected and (
            corroborated_swarm or sound_swarm_strong
        ):
            candidates.append(
                (
                    92,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.SWARM_DEPARTED,
                        severity=AlertSeverity.URGENT_SMS,
                        fused_probability=swarm_fusion.fused_prob,
                        active_modalities=swarm_fusion.active_modalities + ("weight",),
                        disagreement_score=swarm_fusion.disagreement_score,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=(
                            "Swarm/exodus departed (rapid weight drop detected). "
                            "Check nearby branches/bait hives and monitor remaining brood."
                        ),
                        evidence={
                            "delta_60m_kg": weight.delta_60m_kg,
                            "ferrari_temp_drop_c": thermal.ferrari_swarm_temp_drop_c,
                            "sound_500_600hz_prob": sound.prime_swarm_500_600hz_prob,
                            "active_queen_cells": active_queen_cells,
                        },
                    ),
                )
            )
        elif corroborated_swarm:
            swarm_action = (
                "Prime swarm imminent (swarm-margin cells confirmed): split colony or add "
                "honey super immediately."
                if allow_cull_and_split
                else (
                    f"Prime swarm alert: {NO_REQUEEN_DESTROY_WARNING} "
                    "Inspect comb gently before splitting or modifying queen cells."
                    if (active_queen_cells > 0 or vision.queen_cell_count > 0 or (vision.available and vision.missing_queen_prob >= 0.45)) and warn_no_destroy
                    else "Prime swarm imminent: split colony or add honey super immediately."
                )
            )
            if active_queen_cells > 0:
                swarm_action += f" ({active_queen_cells} queen cell(s) confirmed on comb, type={eff_qct}.)"
            candidates.append(
                (
                    90,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.SWARM_URGENT,
                        severity=AlertSeverity.URGENT_SMS,
                        fused_probability=swarm_fusion.fused_prob,
                        active_modalities=swarm_fusion.active_modalities,
                        disagreement_score=swarm_fusion.disagreement_score,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=swarm_action,
                        evidence={
                            "sound_500_600hz_prob": sound.prime_swarm_500_600hz_prob,
                            "ferrari_temp_drop_c": thermal.ferrari_swarm_temp_drop_c,
                            "bearding_prob": vision.bearding_turbulence_prob,
                            "active_queen_cells": active_queen_cells,
                            "queen_cell_type": eff_qct,
                        },
                    ),
                )
            )
        elif sound_swarm_strong:
            candidates.append(
                (
                    30,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.WATCH_LIST,
                        severity=AlertSeverity.WATCH_LIST,
                        fused_probability=swarm_fusion.fused_prob,
                        active_modalities=swarm_fusion.active_modalities,
                        disagreement_score=swarm_fusion.disagreement_score,
                        corroborated=False,
                        route_to_active_learning=True,
                        recommended_action=(
                            "Single-sensor 500-600 Hz surge logged to watch_list; "
                            "awaiting thermal, queen-cell, or visual corroboration."
                        ),
                        evidence={
                            "sound_500_600hz_prob": sound.prime_swarm_500_600hz_prob,
                            "active_queen_cells": active_queen_cells,
                        },
                    ),
                )
            )
        elif queen_cell_swarm_hit:
            qc_watch_action = (
                f"{active_queen_cells} swarm-margin queen cell(s) detected on comb — "
                "elevated swarm preparation risk logged to watch_list; "
                "monitor 500-600 Hz / piping and plan split within 48-72h."
                if allow_cull_and_split
                else (
                    f"{active_queen_cells} queen cell(s) detected on comb (type={eff_qct}) — "
                    f"{NO_REQUEEN_DESTROY_WARNING} "
                    "Logged to watch_list; verify queen presence and brood health."
                    if warn_no_destroy
                    else f"{active_queen_cells} queen cell(s) detected on comb — "
                    "elevated swarm preparation risk logged to watch_list; "
                    "monitor 500-600 Hz / piping before splitting."
                )
            )
            candidates.append(
                (
                    28,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.WATCH_LIST,
                        severity=AlertSeverity.WATCH_LIST,
                        fused_probability=swarm_fusion.fused_prob,
                        active_modalities=swarm_fusion.active_modalities,
                        disagreement_score=swarm_fusion.disagreement_score,
                        corroborated=False,
                        route_to_active_learning=False,
                        recommended_action=qc_watch_action,
                        evidence={
                            "active_queen_cells": active_queen_cells,
                            "queen_cell_type": eff_qct,
                        },
                    ),
                )
            )

        # 4. Cast Swarm / Afterswarm (Michelsen Piping + Queen-Cell Weighting)
        piping_prob = max(sound.queen_tooting_prob, sound.queen_quacking_prob)
        cast_evidences: List[ModalityEvidence] = [
            ModalityEvidence(
                "sound",
                piping_prob,
                sound.quality_score if sound.available else 0.0,
                weight=1.15,
                training_prior=0.5,
                source_prior=0.5,
                block="acoustic",
            )
        ]
        if queen_cell_ev is not None:
            cast_evidences.append(queen_cell_ev)
        cast_fusion = self.fuser.fuse(
            prior=self.EVENT_PRIORS["cast_swarm"],
            evidences=cast_evidences,
            block_tempering=self.block_tempering,
        )

        piping_temporal_hit = (
            sound.available
            and piping_prob >= 0.85
            and state.consecutive_piping_windows >= 2
        )
        piping_queen_cell_corroborated = (
            sound.available
            and piping_prob >= 0.78
            and swarm_cells_active >= 1
            and cast_fusion.fused_prob >= 0.85
        )
        if piping_temporal_hit or piping_queen_cell_corroborated:
            if allow_cull_and_split:
                cast_action = (
                    "Virgin queen tooting/quacking with swarm-margin queen cells confirmed: "
                    "inspect and cull surplus swarm-margin queen cells within 24-48 hours "
                    "to prevent cast swarms."
                )
            elif warn_no_destroy:
                cast_action = (
                    f"Virgin queen piping detected: {NO_REQUEEN_DESTROY_WARNING} "
                    "Inspect comb calmly to confirm queen presence and cell placement "
                    "(margin vs. face) before intervening."
                )
            else:
                cast_action = (
                    "Virgin queen tooting/quacking confirmed: inspect queen cell placement "
                    "(margin vs. comb face) before deciding whether to split or leave cells intact."
                )
            candidates.append(
                (
                    82,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.CAST_SWARM_ALERT,
                        severity=AlertSeverity.URGENT_SMS,
                        fused_probability=max(piping_prob, cast_fusion.fused_prob),
                        active_modalities=cast_fusion.active_modalities or ("sound",),
                        disagreement_score=cast_fusion.disagreement_score,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=cast_action,
                        evidence={
                            "tooting_prob": sound.queen_tooting_prob,
                            "quacking_prob": sound.queen_quacking_prob,
                            "consecutive_windows": state.consecutive_piping_windows,
                            "active_queen_cells": active_queen_cells,
                            "queen_cell_type": eff_qct,
                            "no_requeen_destroy_warning": warn_no_destroy,
                        },
                    ),
                )
            )
        elif (
            sound.available
            and sound.quality_score >= self.fuser.min_quality_threshold
            and (
                (self.BORDERLINE_LOW <= piping_prob < self.BORDERLINE_HIGH)
                or (cast_fusion.disagreement_score >= self.DISAGREEMENT_THRESHOLD)
            )
        ):
            active_learning_flags.append(("cast_swarm", cast_fusion))

        # 5. Critical Varroa / DWV
        varroa_score = max(vision.varroa_prob, vision.dwv_prob)
        if (
            vision.available
            and vision.quality_score >= 0.65
            and varroa_score >= 0.85
            and vision.mites_per_100_bees_ile >= 2.0
            and vision.varroa_confirmed_bursts >= 3
        ):
            candidates.append(
                (
                    80,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.VARROA_ACTION,
                        severity=AlertSeverity.ADVISORY,
                        fused_probability=varroa_score,
                        active_modalities=("vision",),
                        disagreement_score=0.0,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=(
                            "Elevated visual Varroa/DWV confirmed across entrance "
                            "bursts: review cropped bee evidence and schedule a "
                            "COLOSS 300-bee alcohol/soap wash before treatment."
                        ),
                        evidence={
                            "varroa_prob": vision.varroa_prob,
                            "dwv_prob": vision.dwv_prob,
                            "ile_mites_per_100_bees": vision.mites_per_100_bees_ile,
                            "confirmed_bursts": vision.varroa_confirmed_bursts,
                        },
                        clinical_disclosure=CLINICAL_DISCLOSURE,
                    ),
                )
            )

        # 6. Absconding — Pathway A: Seasonal Dearth
        dearth_weight_hit = weight.available and weight.negative_wcraw_days >= 14
        falling_ti_hit = (
            thermal.available
            and thermal.thermoregulation_index is not None
            and thermal.thermoregulation_index < 0.72
            and state.low_ti_hours >= 24.0
        )
        low_flux_hit = (
            vision.available
            and vision.forager_flux_ratio is not None
            and vision.forager_flux_ratio < 0.40
        )
        sustained_restlessness = state.absconding_agitation_hours >= 48.0

        dearth_prior = self.EVENT_PRIORS["dearth_absconding"]
        dearth_fusion = self.fuser.fuse(
            prior=dearth_prior,
            evidences=[
                ModalityEvidence(
                    "weight_wcraw",
                    0.88 if dearth_weight_hit else dearth_prior,
                    weight.quality_score if weight.available else 0.0,
                    weight=1.1,
                    training_prior=dearth_prior,
                    source_prior=dearth_prior,
                    block="plip_weight",
                ),
                ModalityEvidence(
                    "thermal_ti",
                    self._thermal_queenless_prob(thermal),
                    thermal.quality_score if thermal.available else 0.0,
                    weight=0.9,
                    training_prior=0.06,
                    source_prior=0.06,
                    block="apisense_env",
                ),
                ModalityEvidence(
                    "sound_restless",
                    sound.absconding_agitation_prob,
                    sound.quality_score if sound.available else 0.0,
                    weight=0.9,
                    training_prior=0.5,
                    source_prior=0.5,
                    block="acoustic",
                ),
                ModalityEvidence(
                    "vision_flux",
                    0.82 if low_flux_hit else dearth_prior,
                    vision.quality_score
                    if (vision.available and vision.forager_flux_ratio is not None)
                    else 0.0,
                    weight=0.8,
                    training_prior=dearth_prior,
                    source_prior=dearth_prior,
                    block="vision",
                ),
            ],
            block_tempering=self.block_tempering,
        )
        dearth_corroborators = sum(
            [int(falling_ti_hit), int(low_flux_hit), int(sustained_restlessness)]
        )
        if dearth_weight_hit and dearth_corroborators >= 2:
            candidates.append(
                (
                    78,
                    FusionDecision(
                        hive_id=hive_id,
                        timestamp_s=timestamp_s,
                        status=EventDecisionStatus.DEARTH_ABSCONDING_RISK,
                        severity=AlertSeverity.ADVISORY,
                        fused_probability=dearth_fusion.fused_prob,
                        active_modalities=dearth_fusion.active_modalities,
                        disagreement_score=dearth_fusion.disagreement_score,
                        corroborated=True,
                        route_to_active_learning=False,
                        recommended_action=(
                            "Seasonal dearth absconding risk: provide clean water "
                            "source, shade, and supplemental feeding."
                        ),
                        evidence={
                            "negative_wcraw_days": weight.negative_wcraw_days,
                            "wcraw_g_per_day": round(weight.wcraw_g_per_day, 1),
                            "thermoregulation_index": thermal.thermoregulation_index,
                            "forager_flux_ratio": vision.forager_flux_ratio,
                            "agitation_hours": round(
                                state.absconding_agitation_hours, 1
                            ),
                        },
                    ),
                )
            )

        # 7. Queenless / Brood Break (With 7-Day Visual Queen Suppression)
        queenless_prior = self.EVENT_PRIORS["queenless"]
        vision_queen_cue_prob = queenless_prior
        vision_queen_cue_hit = False
        if vision.available:
            if (
                vision.pollen_return_ratio is not None
                and vision.pollen_return_ratio < 0.10
            ) or (
                vision.brood_solidity_pct is not None
                and vision.brood_solidity_pct < 70.0
            ):
                vision_queen_cue_prob = 0.80
                vision_queen_cue_hit = True

        thermal_queen_prob = self._thermal_queenless_prob(thermal)
        thermal_queen_hit = (
            thermal.available
            and thermal.thermoregulation_index is not None
            and thermal.thermoregulation_index < 0.65
            and state.low_ti_hours >= 48.0
        )
        sound_queen_hit = (
            sound.available
            and sound.queenless_roaring_prob >= 0.82
            and state.queenless_roaring_hours >= 24.0
        )

        queen_evidences: List[ModalityEvidence] = [
            ModalityEvidence(
                "sound",
                sound.queenless_roaring_prob,
                sound.quality_score if sound.available else 0.0,
                weight=1.0,
                training_prior=0.5,
                source_prior=0.5,
                block="acoustic",
            ),
            ModalityEvidence(
                "thermal",
                thermal_queen_prob,
                thermal.quality_score
                if (thermal.available and thermal.thermoregulation_index is not None)
                else 0.0,
                weight=1.1,
                training_prior=queenless_prior,
                source_prior=queenless_prior,
                block="apisense_env",
            ),
            ModalityEvidence(
                "vision",
                vision_queen_cue_prob,
                vision.quality_score if vision.available else 0.0,
                weight=0.7,
                training_prior=queenless_prior,
                source_prior=queenless_prior,
                block="vision",
            ),
        ]
        if queen_suppressed:
            queen_evidences.append(
                ModalityEvidence(
                    "vision_queen_confirmed",
                    0.02,
                    quality=0.95,
                    weight=1.35,
                    training_prior=0.5,
                    source_prior=0.5,
                    block="vision",
                )
            )

        queen_fusion = self.fuser.fuse(
            prior=queenless_prior,
            evidences=queen_evidences,
            block_tempering=self.block_tempering,
        )

        if queen_suppressed:
            if sound_queen_hit and thermal_queen_hit:
                candidates.append(
                    (
                        22,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.WATCH_LIST,
                            severity=AlertSeverity.WATCH_LIST,
                            fused_probability=queen_fusion.fused_prob,
                            active_modalities=queen_fusion.active_modalities,
                            disagreement_score=queen_fusion.disagreement_score,
                            corroborated=False,
                            route_to_active_learning=True,
                            recommended_action=(
                                "Acoustic queenless roaring alert suppressed by "
                                "recent visual queen confirmation "
                                f"({queen_suppression_days_left:.1f} days remaining), "
                                "but ApiSense TI fell below 0.65 — logged silently "
                                "to watch_list."
                            ),
                            evidence={
                                "queenless_suppressed_by_visual_queen": True,
                                "suppression_days_remaining": queen_suppression_days_left,
                                "roaring_hours": round(
                                    state.queenless_roaring_hours, 1
                                ),
                                "thermoregulation_index": thermal.thermoregulation_index,
                            },
                        ),
                    )
                )
            elif sound_queen_hit:
                silent_retrain_on_queen_suppression = True
        else:
            if sound_queen_hit and (thermal_queen_hit or vision_queen_cue_hit):
                candidates.append(
                    (
                        75,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.QUEENLESS_ALERT,
                            severity=AlertSeverity.ADVISORY,
                            fused_probability=queen_fusion.fused_prob,
                            active_modalities=queen_fusion.active_modalities,
                            disagreement_score=queen_fusion.disagreement_score,
                            corroborated=True,
                            route_to_active_learning=False,
                            recommended_action=(
                                "Suspected brood break / queenlessness corroborated "
                                "across sensors: schedule calm daytime inspection for "
                                "fresh eggs before considering requeening."
                            ),
                            evidence={
                                "roaring_hours": round(
                                    state.queenless_roaring_hours, 1
                                ),
                                "thermoregulation_index": thermal.thermoregulation_index,
                                "brood_solidity_pct": vision.brood_solidity_pct,
                                "pollen_return_ratio": vision.pollen_return_ratio,
                            },
                            clinical_disclosure=CLINICAL_DISCLOSURE,
                        ),
                    )
                )
            elif sound_queen_hit or thermal_queen_hit or vision_queen_cue_hit:
                candidates.append(
                    (
                        25,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.WATCH_LIST,
                            severity=AlertSeverity.WATCH_LIST,
                            fused_probability=queen_fusion.fused_prob,
                            active_modalities=queen_fusion.active_modalities,
                            disagreement_score=queen_fusion.disagreement_score,
                            corroborated=False,
                            route_to_active_learning=True,
                            recommended_action=(
                                "Single-sensor brood/queen anomaly logged to watch_list "
                                "(SMS suppressed to avoid unnecessary hive opening)."
                            ),
                            evidence={
                                "sound_queen_hit": sound_queen_hit,
                                "thermal_queen_hit": thermal_queen_hit,
                                "vision_queen_cue_hit": vision_queen_cue_hit,
                            },
                        ),
                    )
                )
            elif queen_fusion.disagreement_score >= self.DISAGREEMENT_THRESHOLD:
                active_learning_flags.append(("queenless", queen_fusion))

        # 8. Apisense Hive-Air Bio-Telemetry (Stasiowska et al., Sensors 2026: Chalkbrood & Nosema)
        if hive_air is not None and hive_air.available:
            air_ev: Dict[str, object] = {
                "temp_p5_c": hive_air.temp_p5_c,
                "temp_p10_c": hive_air.temp_p10_c,
                "temp_p25_c": hive_air.temp_p25_c,
                "humidity_p90_pct": hive_air.humidity_p90_pct,
                "gas_resistance_z": hive_air.gas_resistance_z,
                "voc_z": hive_air.voc_z,
                "colony_strength_factor": hive_air.colony_strength_factor,
                "confounder_discounted": hive_air.confounder_discounted,
                "chalkbrood_trajectory": hive_air.chalkbrood_trajectory.value,
                "nosema_trajectory": hive_air.nosema_trajectory.value,
            }
            if hive_air.chalkbrood_trajectory == AirTrajectoryState.ESCALATING_ALERT:
                candidates.append(
                    (
                        55,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.CHALKBROOD_ALERT,
                            severity=AlertSeverity.ADVISORY,
                            fused_probability=hive_air.chalkbrood_risk,
                            active_modalities=("hive_air",),
                            disagreement_score=0.0,
                            corroborated=True,
                            route_to_active_learning=False,
                            recommended_action=(
                                f"Chalkbrood early warning (T_P10={hive_air.temp_p10_c}C, H_P90={hive_air.humidity_p90_pct}%): "
                                "inspect bottom board for mummies, improve hive ventilation/sunlight, and reduce empty supers."
                            ),
                            clinical_disclosure=CLINICAL_DISCLOSURE,
                            evidence=air_ev,
                        ),
                    )
                )
            elif hive_air.nosema_trajectory == AirTrajectoryState.ESCALATING_ALERT:
                candidates.append(
                    (
                        54,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.NOSEMA_ALERT,
                            severity=AlertSeverity.ADVISORY,
                            fused_probability=hive_air.nosema_risk,
                            active_modalities=("hive_air",),
                            disagreement_score=0.0,
                            corroborated=True,
                            route_to_active_learning=False,
                            recommended_action=(
                                f"Nosemosis hive-air alert (VOC z={hive_air.voc_z}, Gas z={hive_air.gas_resistance_z}): "
                                "confirm via microscopy/qPCR on 30-60 foragers and provide clean nutritional support."
                            ),
                            clinical_disclosure=CLINICAL_DISCLOSURE,
                            evidence=air_ev,
                        ),
                    )
                )
            elif hive_air.chalkbrood_trajectory == AirTrajectoryState.WATCH_EARLY_EXPOSURE or (
                hive_air.nosema_trajectory == AirTrajectoryState.WATCH_EARLY_EXPOSURE
            ):
                candidates.append(
                    (
                        25,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.WATCH_LIST,
                            severity=AlertSeverity.WATCH_LIST,
                            fused_probability=max(hive_air.chalkbrood_risk, hive_air.nosema_risk),
                            active_modalities=("hive_air",),
                            disagreement_score=0.0,
                            corroborated=False,
                            route_to_active_learning=True,
                            recommended_action=(
                                "Pre-symptomatic hive-air drift logged to Watch List; awaiting >=2-day persistence before alerting."
                            ),
                            evidence=air_ev,
                        ),
                    )
                )
            elif hive_air.chalkbrood_trajectory == AirTrajectoryState.CONFIRMED_RECOVERY or (
                hive_air.nosema_trajectory == AirTrajectoryState.CONFIRMED_RECOVERY
            ):
                candidates.append(
                    (
                        15,
                        FusionDecision(
                            hive_id=hive_id,
                            timestamp_s=timestamp_s,
                            status=EventDecisionStatus.CONFIRMED_RECOVERY,
                            severity=AlertSeverity.NONE,
                            fused_probability=max(hive_air.chalkbrood_risk, hive_air.nosema_risk),
                            active_modalities=("hive_air",),
                            disagreement_score=0.0,
                            corroborated=True,
                            route_to_active_learning=False,
                            recommended_action=(
                                "Hive-air disease signal has remained below threshold for >=72h (confirmed recovery); "
                                "avoid unnecessary follow-up treatments."
                            ),
                            evidence=air_ev,
                        ),
                    )
                )

        p_nom, p_swarm_cr, p_abscond_cr = self._compute_competing_risk(
            vision=vision,
            sound=sound,
            thermal=thermal,
            weight=weight,
            state=state,
            swarm_fusion=swarm_fusion,
            cast_fusion=cast_fusion,
            dearth_fusion=dearth_fusion,
            dist_fusion=dist_fusion,
            active_queen_cells=active_queen_cells,
            eff_qct=eff_qct,
            pest_trigger=pest_trigger,
            queen_suppressed=queen_suppressed,
        )
        shadow_mode = _get_swarm_alert_shadow_mode()

        def _finalize(decision: FusionDecision) -> FusionDecision:
            swarm_trk = self._classify_swarm_track(
                vision=vision,
                sound=sound,
                thermal=thermal,
                weight=weight,
                swarm_fusion=swarm_fusion,
                cast_fusion=cast_fusion,
                active_queen_cells=active_queen_cells,
                decision_status=decision.status,
                entrance=entrance,
                queen_cell_safety=queen_cell_safety,
            )
            abs_trk = self._classify_absconding_track(
                vision=vision,
                sound=sound,
                thermal=thermal,
                weight=weight,
                state=state,
                dearth_fusion=dearth_fusion,
                dist_fusion=dist_fusion,
                pest_trigger=pest_trigger,
                entrance=entrance,
            )
            if decision.status in {
                EventDecisionStatus.SWARM_URGENT,
                EventDecisionStatus.SWARM_DEPARTED,
                EventDecisionStatus.CAST_SWARM_ALERT,
            }:
                prim_evt: Optional[str] = "SWARM_REPRODUCTIVE"
            elif decision.status in {
                EventDecisionStatus.DEARTH_ABSCONDING_RISK,
                EventDecisionStatus.DISTURBANCE_URGENT,
            }:
                prim_evt = "ABSCOND_STRESS"
            elif (
                p_swarm_cr > p_abscond_cr
                and p_swarm_cr > p_nom
                and p_swarm_cr >= 0.50
            ):
                prim_evt = "SWARM_REPRODUCTIVE"
            elif (
                p_abscond_cr > p_swarm_cr
                and p_abscond_cr > p_nom
                and p_abscond_cr >= 0.50
            ):
                prim_evt = "ABSCOND_STRESS"
            elif (
                swarm_trk.stage in {TrackStage.IMMINENT, TrackStage.DEPARTED}
                and p_swarm_cr >= p_abscond_cr
                and p_swarm_cr >= 0.35
            ):
                prim_evt = "SWARM_REPRODUCTIVE"
            elif (
                abs_trk.stage in {TrackStage.IMMINENT, TrackStage.DEPARTED}
                and p_abscond_cr > p_swarm_cr
                and p_abscond_cr >= 0.35
            ):
                prim_evt = "ABSCOND_STRESS"
            else:
                prim_evt = None

            ev_copy = dict(decision.evidence)
            if (
                active_queen_cells > 0
                or vision.queen_cell_count > 0
                or (vision.available and vision.missing_queen_prob >= 0.45)
            ):
                ev_copy.setdefault("queen_cell_type", eff_qct)
                ev_copy.setdefault("no_requeen_destroy_warning", warn_no_destroy)

            return replace(
                decision,
                evidence=ev_copy,
                swarm_track=swarm_trk,
                absconding_track=abs_trk,
                p_nominal=p_nom,
                p_swarm_reproductive=p_swarm_cr,
                p_abscond_stress=p_abscond_cr,
                primary_event_type=prim_evt,
                shadow_mode=shadow_mode,
            )

        if candidates:
            candidates.sort(key=lambda pair: pair[0], reverse=True)
            chosen = candidates[0][1]
            return _finalize(chosen)

        all_fusions = [
            ("robbing", rob_fusion),
            ("disturbance", dist_fusion),
            ("prime_swarm", swarm_fusion),
            ("cast_swarm", cast_fusion),
            ("dearth_absconding", dearth_fusion),
        ]
        if not queen_suppressed:
            all_fusions.append(("queenless", queen_fusion))

        borderline = [
            (name, res)
            for name, res in all_fusions
            if (self.BORDERLINE_LOW <= res.fused_prob < self.BORDERLINE_HIGH)
            or (res.disagreement_score >= self.DISAGREEMENT_THRESHOLD)
        ]
        if borderline or active_learning_flags:
            target_name, target_res = max(
                borderline or active_learning_flags,
                key=lambda item: max(item[1].fused_prob, item[1].disagreement_score),
            )
            chosen = FusionDecision(
                hive_id=hive_id,
                timestamp_s=timestamp_s,
                status=EventDecisionStatus.ACTIVE_LEARNING_QUEUE,
                severity=AlertSeverity.ACTIVE_LEARNING,
                fused_probability=target_res.fused_prob,
                active_modalities=target_res.active_modalities,
                disagreement_score=target_res.disagreement_score,
                corroborated=False,
                route_to_active_learning=True,
                recommended_action=(
                    f"Alarm suppressed ({target_name}): paired image and 15s audio "
                    "queued for 1-tap farmer ground-truth verification."
                ),
                evidence={
                    "flagged_pathway": target_name,
                    "disagreement_score": round(target_res.disagreement_score, 3),
                },
            )
            return _finalize(chosen)

        nominal_modalities = tuple(
            m
            for m, ok in (
                ("vision", vision.available),
                ("sound", sound.available),
                ("thermal", thermal.available),
                ("weight", weight.available),
            )
            if ok
        )
        healthy_evidence: Dict[str, object] = {
            "wcraw_g_per_day": round(weight.wcraw_g_per_day, 1)
            if weight.available
            else None,
            "wa_amplitude_kg": round(weight.wa_amplitude_kg, 3)
            if weight.available
            else None,
            "thermoregulation_index": round(thermal.thermoregulation_index, 3)
            if (thermal.available and thermal.thermoregulation_index is not None)
            else None,
            "active_queen_cells": active_queen_cells,
        }
        if queen_suppressed:
            healthy_evidence["queenless_suppressed_by_visual_queen"] = True
            healthy_evidence["suppression_days_remaining"] = queen_suppression_days_left
        if (
            active_queen_cells > 0 or vision.queen_cell_count > 0 or (vision.available and vision.missing_queen_prob >= 0.45)
        ) and warn_no_destroy:
            healthy_action = (
                f"Nominal telemetry with queen cell/queen status caution: {NO_REQUEEN_DESTROY_WARNING}"
            )
        elif silent_retrain_on_queen_suppression:
            healthy_action = (
                "Acoustic queenless roaring suppressed by recent visual queen "
                f"confirmation ({queen_suppression_days_left:.1f} days remaining); "
                "clip queued silently for retraining."
            )
        else:
            healthy_action = "Nominal colony telemetry logged."

        chosen = FusionDecision(
            hive_id=hive_id,
            timestamp_s=timestamp_s,
            status=EventDecisionStatus.HEALTHY,
            severity=AlertSeverity.NONE,
            fused_probability=0.0,
            active_modalities=nominal_modalities,
            disagreement_score=0.0,
            corroborated=True,
            route_to_active_learning=silent_retrain_on_queen_suppression,
            recommended_action=healthy_action,
            evidence=healthy_evidence,
        )
        return _finalize(chosen)
