"""
PRD-16 / BS-SWARM-v5.1 Shadow Mode Release Gate & Dual-Track Temporal Decay
===========================================================================
Provides:
  1. ``DualTrackTemporalDecay`` — exponential half-life & hard-TTL weighting
     with quality gating and future-skew protection (PRD-16 §4.3 contract).
  2. ``ShadowGateInputs``, ``ShadowGateVerdict``, and
     ``ShadowReleaseGateEvaluator`` — fail-closed 6-gate evaluator governing
     promotion from ``shadow_field_officer`` to ``production_farmer_sms``.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Dict, Mapping, Optional, Tuple

ROLLOUT_SHADOW = "shadow_field_officer"
ROLLOUT_PRODUCTION_SMS = "production_farmer_sms"

MIN_SIGNAL_QUALITY = 0.35


@dataclass(frozen=True)
class DecaySpec:
    """Exponential decay parameters for a single multimodal evidence signal."""

    half_life_h: float
    ttl_h: float

    def __post_init__(self) -> None:
        if not math.isfinite(self.half_life_h) or self.half_life_h <= 0.0:
            raise ValueError(f"half_life_h must be finite and > 0, got {self.half_life_h!r}")
        if not math.isfinite(self.ttl_h) or self.ttl_h < 0.0:
            raise ValueError(f"ttl_h must be finite and >= 0, got {self.ttl_h!r}")


DEFAULT_DECAY_SPECS: Dict[str, DecaySpec] = {
    "acoustic_14_28d": DecaySpec(half_life_h=72.0, ttl_h=336.0),
    "acoustic_3_7d": DecaySpec(half_life_h=24.0, ttl_h=120.0),
    "acoustic_0_72h_piping": DecaySpec(half_life_h=6.0, ttl_h=48.0),
    "vision_queen_cells": DecaySpec(half_life_h=72.0, ttl_h=168.0),
    "vision_comb_metrics": DecaySpec(half_life_h=96.0, ttl_h=240.0),
    "plip_weight": DecaySpec(half_life_h=6.0, ttl_h=36.0),
    "apisense_env": DecaySpec(half_life_h=6.0, ttl_h=36.0),
}


class DualTrackTemporalDecay:
    """
    Computes quality-weighted exponential decay weights for multimodal evidence.

    Weight rule:
        ``w = clamp(quality, 0, 1) * 2 ** (-dt_hours / half_life_h)``
    Fail-closed guards returning ``0.0``:
      - ``dt_hours`` or ``quality`` is non-finite (NaN / Inf)
      - ``quality < min_quality`` (default ``0.35``)
      - ``dt_hours < 0.0`` (future clock-skew guard)
      - ``dt_hours > ttl_h`` (hard staleness expiry)
    Raises ``KeyError`` when ``signal_key`` is unknown.
    """

    SPECS: Mapping[str, DecaySpec] = DEFAULT_DECAY_SPECS

    def __init__(
        self,
        specs: Optional[Mapping[str, DecaySpec]] = None,
        *,
        min_quality: float = MIN_SIGNAL_QUALITY,
    ) -> None:
        if not math.isfinite(min_quality) or not (0.0 <= min_quality <= 1.0):
            raise ValueError(f"min_quality must be finite in [0.0, 1.0], got {min_quality!r}")
        self.specs: Dict[str, DecaySpec] = dict(DEFAULT_DECAY_SPECS if specs is None else specs)
        self.min_quality = float(min_quality)

    def decay_spec(self, signal_key: str) -> DecaySpec:
        """Return the ``DecaySpec`` for ``signal_key``, raising ``KeyError`` if unknown."""
        return self.specs[signal_key]

    def weight(self, signal_key: str, dt_hours: float, quality: float = 1.0) -> float:
        """Compute exponential temporal-decay weight for an observation age and quality."""
        spec = self.specs[signal_key]  # Intentionally raises KeyError on unknown signal_key.
        if isinstance(dt_hours, bool) or isinstance(quality, bool):
            return 0.0
        dt = float(dt_hours)
        q = float(quality)
        if not math.isfinite(dt) or not math.isfinite(q):
            return 0.0
        if q < self.min_quality:
            return 0.0
        if dt < 0.0 or dt > spec.ttl_h:
            return 0.0
        q_clamped = min(1.0, max(0.0, q))
        return float(q_clamped * (2.0 ** (-dt / spec.half_life_h)))


@dataclass(frozen=True)
class ShadowGateInputs:
    """Aggregated held-out evaluation inputs required for the 6 Shadow Mode release gates."""

    verified_episodes: int
    disjoint_apiaries: int
    hive_types: int
    swarm_recall_5_7d: float
    false_alerts_per_hive_month: float
    critical_false_sms_per_hive_month: float
    swarm_abscond_f1: float
    track_confusion_rate: float
    ece_10bin: float
    brier_cal: float
    brier_raw: float
    clock_sync_valid_pct: Optional[float] = None


@dataclass(frozen=True)
class ShadowGateVerdict:
    """Immutable decision output from ``ShadowReleaseGateEvaluator``."""

    gate_passed: bool
    recommended_rollout_mode: str
    checks: Dict[str, bool]
    failed_reasons: Tuple[str, ...]
    evaluated_at_utc: str

    def to_dict(self) -> Dict[str, Any]:
        """Serialize verdict to a JSON-safe dictionary."""
        return {
            "gate_passed": self.gate_passed,
            "recommended_rollout_mode": self.recommended_rollout_mode,
            "checks": dict(self.checks),
            "failed_reasons": list(self.failed_reasons),
            "evaluated_at_utc": self.evaluated_at_utc,
        }


def _is_valid_int_ge(value: Any, minimum: int) -> bool:
    if isinstance(value, bool) or not isinstance(value, int):
        return False
    return value >= minimum


def _is_finite_in_range(value: Any, low: float, high: Optional[float] = None) -> bool:
    if isinstance(value, bool):
        return False
    try:
        num = float(value)
    except (TypeError, ValueError):
        return False
    if not math.isfinite(num) or num < low:
        return False
    if high is not None and num > high:
        return False
    return True


class ShadowReleaseGateEvaluator:
    """
    Fail-closed evaluator enforcing all 6 PRD-16 §6.3 Shadow Mode graduation gates.

    Any missing metric, NaN/Inf, negative count, empty cohort, or violated threshold
    causes ``gate_passed=False`` and locks ``recommended_rollout_mode`` to
    ``"shadow_field_officer"``.
    """

    def __init__(
        self,
        *,
        min_verified_episodes: int = 30,
        min_disjoint_apiaries: int = 2,
        min_hive_types: int = 2,
        min_swarm_recall_5_7d: float = 0.70,
        max_false_alerts_per_hive_month: float = 1.0,
        max_critical_false_sms_per_hive_month: float = 0.5,
        min_swarm_abscond_f1: float = 0.85,
        max_track_confusion_rate: float = 0.10,
        max_ece_10bin: float = 0.04,
        min_clock_sync_valid_pct: float = 0.98,
    ) -> None:
        self.min_verified_episodes = int(min_verified_episodes)
        self.min_disjoint_apiaries = int(min_disjoint_apiaries)
        self.min_hive_types = int(min_hive_types)
        self.min_swarm_recall_5_7d = float(min_swarm_recall_5_7d)
        self.max_false_alerts_per_hive_month = float(max_false_alerts_per_hive_month)
        self.max_critical_false_sms_per_hive_month = float(max_critical_false_sms_per_hive_month)
        self.min_swarm_abscond_f1 = float(min_swarm_abscond_f1)
        self.max_track_confusion_rate = float(max_track_confusion_rate)
        self.max_ece_10bin = float(max_ece_10bin)
        self.min_clock_sync_valid_pct = float(min_clock_sync_valid_pct)

    def evaluate(
        self,
        inputs: ShadowGateInputs,
        *,
        require_clock_sync: bool = True,
        evaluated_at_utc: Optional[str] = None,
    ) -> ShadowGateVerdict:
        """Evaluate all 6 Shadow Mode graduation gates simultaneously (fail-closed)."""
        failed_reasons: list[str] = []

        # Gate 1: Cohort coverage & diversity
        g1_reasons: list[str] = []
        if not _is_valid_int_ge(inputs.verified_episodes, self.min_verified_episodes):
            g1_reasons.append(
                f"verified_episodes={inputs.verified_episodes!r} must be an integer >= {self.min_verified_episodes}"
            )
        if not _is_valid_int_ge(inputs.disjoint_apiaries, self.min_disjoint_apiaries):
            g1_reasons.append(
                f"disjoint_apiaries={inputs.disjoint_apiaries!r} must be an integer >= {self.min_disjoint_apiaries}"
            )
        if not _is_valid_int_ge(inputs.hive_types, self.min_hive_types):
            g1_reasons.append(
                f"hive_types={inputs.hive_types!r} must be an integer >= {self.min_hive_types}"
            )
        g1_ok = len(g1_reasons) == 0
        failed_reasons.extend(g1_reasons)

        # Gate 2: 5-7d swarm lead-time recall
        g2_ok = _is_finite_in_range(inputs.swarm_recall_5_7d, 0.0, 1.0) and (
            float(inputs.swarm_recall_5_7d) >= self.min_swarm_recall_5_7d
        )
        if not g2_ok:
            failed_reasons.append(
                f"swarm_recall_5_7d={inputs.swarm_recall_5_7d!r} must be finite in "
                f"[{self.min_swarm_recall_5_7d}, 1.0]"
            )

        # Gate 3: False-alarm SLA (total & critical SMS)
        g3_reasons: list[str] = []
        if not (
            _is_finite_in_range(inputs.false_alerts_per_hive_month, 0.0)
            and float(inputs.false_alerts_per_hive_month) <= self.max_false_alerts_per_hive_month
        ):
            g3_reasons.append(
                f"false_alerts_per_hive_month={inputs.false_alerts_per_hive_month!r} must be finite "
                f"and in [0.0, {self.max_false_alerts_per_hive_month}]"
            )
        if not (
            _is_finite_in_range(inputs.critical_false_sms_per_hive_month, 0.0)
            and float(inputs.critical_false_sms_per_hive_month) <= self.max_critical_false_sms_per_hive_month
        ):
            g3_reasons.append(
                f"critical_false_sms_per_hive_month={inputs.critical_false_sms_per_hive_month!r} must be finite "
                f"and in [0.0, {self.max_critical_false_sms_per_hive_month}]"
            )
        g3_ok = len(g3_reasons) == 0
        failed_reasons.extend(g3_reasons)

        # Gate 4: Track separation (Macro-F1 & cross-track confusion)
        g4_reasons: list[str] = []
        if not (
            _is_finite_in_range(inputs.swarm_abscond_f1, 0.0, 1.0)
            and float(inputs.swarm_abscond_f1) >= self.min_swarm_abscond_f1
        ):
            g4_reasons.append(
                f"swarm_abscond_f1={inputs.swarm_abscond_f1!r} must be finite in "
                f"[{self.min_swarm_abscond_f1}, 1.0]"
            )
        if not (
            _is_finite_in_range(inputs.track_confusion_rate, 0.0, 1.0)
            and float(inputs.track_confusion_rate) < self.max_track_confusion_rate
        ):
            g4_reasons.append(
                f"track_confusion_rate={inputs.track_confusion_rate!r} must be finite in "
                f"[0.0, {self.max_track_confusion_rate})"
            )
        g4_ok = len(g4_reasons) == 0
        failed_reasons.extend(g4_reasons)

        # Gate 5: Calibration (10-bin ECE & strict Brier improvement)
        g5_reasons: list[str] = []
        if not (
            _is_finite_in_range(inputs.ece_10bin, 0.0, 1.0)
            and float(inputs.ece_10bin) <= self.max_ece_10bin
        ):
            g5_reasons.append(
                f"ece_10bin={inputs.ece_10bin!r} must be finite in [0.0, {self.max_ece_10bin}]"
            )
        brier_cal_valid = _is_finite_in_range(inputs.brier_cal, 0.0)
        brier_raw_valid = _is_finite_in_range(inputs.brier_raw, 0.0)
        if not (brier_cal_valid and brier_raw_valid and float(inputs.brier_cal) < float(inputs.brier_raw)):
            g5_reasons.append(
                f"brier_cal={inputs.brier_cal!r} must be finite, non-negative, and strictly < "
                f"brier_raw={inputs.brier_raw!r}"
            )
        g5_ok = len(g5_reasons) == 0
        failed_reasons.extend(g5_reasons)

        # Gate 6: Zero-drift hardware clock synchronization
        if inputs.clock_sync_valid_pct is None:
            if require_clock_sync:
                g6_ok = False
                failed_reasons.append(
                    "clock_sync_valid_pct is None (fail-closed; pass require_clock_sync=False to waive)"
                )
            else:
                g6_ok = True
        else:
            g6_ok = _is_finite_in_range(inputs.clock_sync_valid_pct, 0.0, 1.0) and (
                float(inputs.clock_sync_valid_pct) >= self.min_clock_sync_valid_pct
            )
            if not g6_ok:
                failed_reasons.append(
                    f"clock_sync_valid_pct={inputs.clock_sync_valid_pct!r} must be finite in "
                    f"[{self.min_clock_sync_valid_pct}, 1.0]"
                )

        checks = {
            "gate_1_cohort_coverage": g1_ok,
            "gate_2_swarm_recall_5_7d": g2_ok,
            "gate_3_false_alarm_sla": g3_ok,
            "gate_4_track_separation": g4_ok,
            "gate_5_calibration_brier": g5_ok,
            "gate_6_clock_sync": g6_ok,
        }
        gate_passed = bool(all(checks.values()) and len(failed_reasons) == 0)
        mode = ROLLOUT_PRODUCTION_SMS if gate_passed else ROLLOUT_SHADOW
        ts = evaluated_at_utc if evaluated_at_utc is not None else datetime.now(timezone.utc).isoformat()

        return ShadowGateVerdict(
            gate_passed=gate_passed,
            recommended_rollout_mode=mode,
            checks=checks,
            failed_reasons=tuple(failed_reasons),
            evaluated_at_utc=ts,
        )
