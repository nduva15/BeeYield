"""
ApiSense Brood Thermoregulation Phenology Engine (PRD-05 / BF-FUSION-v3.0)
==========================================================================
Implements Meikle et al. (2016, 2018) brood thermoregulation decomposition and
Ferrari et al. (2008) swarming thermo-acoustic temperature drop detection:
  1. 24-hour detrended internal temperature amplitude (T_a) vs. external ambient
     amplitude (T_ext).
  2. Sealed brood mass inverse regression (R^2 = 0.952):
       log(brood_mass) = 4.122 - 0.0134 * T_a
  3. Thermoregulation Index: TI = 1 - (T_a / T_ext)
       - TI >= 0.85 confirms active capped brood rearing.
       - TI < 0.65 sustained over 48 hours indicates brood break / queenlessness.
  4. Swarming Thermal Coupling: rise to >= 35.0 C followed by >= 1.5 C drop.
  5. Heat-Stress Ceiling: interior brood core >= 37.5 C flags lethal overheating.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional, Sequence

import numpy as np


@dataclass
class ThermalPhenologySummary:
    latest_brood_temp_c: float
    mean_brood_temp_24h_c: float
    t_a_internal_c: float
    t_a_external_c: float
    thermoregulation_index: float
    active_capped_brood: bool
    ti_below_065_hours: float
    brood_break_48h: bool
    ti_falling: bool
    estimated_log_brood_mass: float
    heat_stress_ceiling_exceeded: bool
    swarm_thermal_signature: bool
    swarm_temp_drop_from_peak_c: float


def compute_detrended_temp_amplitude(
    hourly_temps_c: Sequence[float],
    window_hours: int = 24,
) -> float:
    """Computes 24-hour detrended peak-to-peak temperature amplitude (T_a, in deg C)."""
    arr = np.asarray(hourly_temps_c, dtype=np.float64).ravel()
    if arr.size == 0 or window_hours <= 0:
        return 0.0
    seg = arr[-min(arr.size, int(window_hours)) :]
    valid_mask = np.isfinite(seg)
    valid_count = int(np.sum(valid_mask))
    if valid_count < 4:
        return 0.0
    seg_valid = seg[valid_mask]
    span = float(np.ptp(seg_valid))
    if span <= 1e-12:
        return 0.0
    if valid_count < 12:
        # Insufficient points for stable 24h diurnal harmonic fit; fall back to peak-to-peak span
        return round(span, 4)
    detrended = seg_valid - float(np.mean(seg_valid))
    t = np.arange(seg.size, dtype=np.float64)[valid_mask]
    omega = 2.0 * np.pi / 24.0
    design = np.column_stack([np.ones_like(t), np.cos(omega * t), np.sin(omega * t)])
    coeffs, _, _, _ = np.linalg.lstsq(design, detrended, rcond=None)
    amp = float(2.0 * np.hypot(coeffs[1], coeffs[2]))
    if not np.isfinite(amp):
        return 0.0
    return round(max(0.0, amp), 4)


def estimate_log_brood_mass(t_a_internal_c: float) -> float:
    """Meikle et al. (2016) inverse regression (R^2 = 0.952) for sealed brood mass."""
    return round(4.122 - 0.0134 * max(0.0, float(t_a_internal_c)), 4)


def compute_thermoregulation_index(t_a_internal_c: float, t_a_external_c: float) -> float:
    """Computes TI = 1 - T_a / T_ext clamped to [0.0, 1.0]."""
    denom = max(float(t_a_external_c), 0.5)
    ti = 1.0 - (max(0.0, float(t_a_internal_c)) / denom)
    return round(float(np.clip(ti, 0.0, 1.0)), 4)


def detect_swarm_thermal_signature(
    hourly_internal_c: Sequence[float],
    peak_threshold_c: float = 35.0,
    min_drop_c: float = 1.5,
    lookback_hours: int = 6,
) -> Dict[str, Any]:
    """Detects Ferrari et al. (2008) pre-swarm rise (>= 35 C) followed by >= 1.5 C ventilation drop."""
    arr = np.asarray(hourly_internal_c, dtype=np.float64).ravel()
    arr = arr[np.isfinite(arr)]
    if arr.size < 2:
        return {"detected": False, "peak_c": 0.0, "drop_from_peak_c": 0.0}

    recent = arr[-min(arr.size, lookback_hours) :]
    peak_idx = int(np.argmax(recent))
    peak_val = float(recent[peak_idx])
    current_val = float(recent[-1])
    drop = max(0.0, peak_val - current_val)
    detected = (peak_val >= peak_threshold_c) and (peak_idx < recent.size - 1) and (drop >= min_drop_c)
    return {
        "detected": bool(detected),
        "peak_c": round(peak_val, 2),
        "drop_from_peak_c": round(drop, 2),
    }


def analyze_thermal_phenology(
    hourly_internal_c: Sequence[float],
    hourly_external_c: Optional[Sequence[float]] = None,
    default_external_amp_c: float = 14.0,
) -> ThermalPhenologySummary:
    """Runs full ApiSense brood thermoregulation analysis per PRD-05."""
    internal = np.asarray(hourly_internal_c, dtype=np.float64)
    if internal.size == 0:
        return ThermalPhenologySummary(
            latest_brood_temp_c=0.0,
            mean_brood_temp_24h_c=0.0,
            t_a_internal_c=0.0,
            t_a_external_c=default_external_amp_c,
            thermoregulation_index=1.0,
            active_capped_brood=False,
            ti_below_065_hours=0.0,
            brood_break_48h=False,
            ti_falling=False,
            estimated_log_brood_mass=estimate_log_brood_mass(0.0),
            heat_stress_ceiling_exceeded=False,
            swarm_thermal_signature=False,
            swarm_temp_drop_from_peak_c=0.0,
        )

    external = (
        np.asarray(hourly_external_c, dtype=np.float64)
        if hourly_external_c is not None and len(hourly_external_c) >= 4
        else None
    )

    t_a_int = compute_detrended_temp_amplitude(internal, window_hours=24)
    t_a_ext = (
        compute_detrended_temp_amplitude(external, window_hours=24)
        if external is not None
        else float(default_external_amp_c)
    )
    ti_now = compute_thermoregulation_index(t_a_int, t_a_ext)

    # Evaluate trailing rolling 24h TI windows to measure sustained TI < 0.65 duration & trend
    ti_below_hours = 0.0
    if internal.size >= 24:
        n_steps = internal.size - 24 + 1
        for offset in range(n_steps - 1, -1, -1):
            win_int = internal[offset : offset + 24]
            win_ext = (
                external[offset : offset + 24]
                if external is not None and external.size >= offset + 24
                else None
            )
            a_i = compute_detrended_temp_amplitude(win_int, window_hours=24)
            a_e = (
                compute_detrended_temp_amplitude(win_ext, window_hours=24)
                if win_ext is not None
                else float(default_external_amp_c)
            )
            if compute_thermoregulation_index(a_i, a_e) < 0.65:
                ti_below_hours += 1.0
            else:
                break
        # Include the initial 24h window when the streak spans at least 24 step transitions
        if ti_below_hours >= 25.0:
            ti_below_hours += 23.0
    elif ti_now < 0.65:
        ti_below_hours = float(internal.size)

    ti_falling = False
    if internal.size >= 48:
        prev_int = internal[-48:-24]
        prev_ext = external[-48:-24] if external is not None and external.size >= 48 else None
        prev_ti = compute_thermoregulation_index(
            compute_detrended_temp_amplitude(prev_int, window_hours=24),
            compute_detrended_temp_amplitude(prev_ext, window_hours=24)
            if prev_ext is not None
            else float(default_external_amp_c),
        )
        ti_falling = (prev_ti - ti_now) >= 0.08

    swarm_sig = detect_swarm_thermal_signature(internal)
    finite_int = internal[np.isfinite(internal)]
    latest_c = float(finite_int[-1]) if finite_int.size > 0 else 0.0
    recent_24 = internal[-min(internal.size, 24) :]
    recent_24_finite = recent_24[np.isfinite(recent_24)]
    mean_24h = float(np.mean(recent_24_finite)) if recent_24_finite.size > 0 else 0.0

    return ThermalPhenologySummary(
        latest_brood_temp_c=round(latest_c, 2),
        mean_brood_temp_24h_c=round(mean_24h, 2),
        t_a_internal_c=t_a_int,
        t_a_external_c=t_a_ext,
        thermoregulation_index=ti_now,
        active_capped_brood=ti_now >= 0.85,
        ti_below_065_hours=round(ti_below_hours, 1),
        brood_break_48h=ti_below_hours >= 48.0,
        ti_falling=ti_falling,
        estimated_log_brood_mass=estimate_log_brood_mass(t_a_int),
        heat_stress_ceiling_exceeded=latest_c >= 37.5,
        swarm_thermal_signature=bool(swarm_sig["detected"]),
        swarm_temp_drop_from_peak_c=float(swarm_sig["drop_from_peak_c"]),
    )
