"""
PLIP Scale Continuous Weight Phenology Engine (PRD-05 / BF-FUSION-v3.0)
=======================================================================
Implements Meikle et al. (2008, 2016, 2018) continuous hive weight decomposition:
  1. 25-hour centered running average removing diurnal foraging oscillation.
  2. WCRAW (Weekly Change in Running Average Weight, g/day) for net nectar flow
     vs. seasonal dearth tracking (>= 14 days negative WCRAW flags Pathway A absconding).
  3. Hourly detrended weight amplitude (W_a) via 3-day (72h) sine-curve fitting
     as a non-invasive proxy for active adult foraging workforce mass.
  4. Sudden Biomass Loss detector (-0.8 kg to -2.5 kg in <= 60 min) separating
     swarm/absconding departure from normal midday forager egress (-0.15 to -0.40 kg).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Sequence

import numpy as np


@dataclass
class WeightPhenologySummary:
    latest_weight_kg: float
    running_avg_25h_kg: float
    wcraw_g_per_day: float
    negative_wcraw_days: int
    sustained_dearth_14d: bool
    detrended_amplitude_kg: float
    detrended_amplitude_g: float
    sine_fit_r2: float
    weight_delta_1h_kg: float
    sudden_biomass_loss: bool
    biomass_event_type: str


def compute_25h_running_average(hourly_weights_kg: Sequence[float]) -> np.ndarray:
    """Computes a centered 25-hour running average (Meikle et al.) without edge NaNs."""
    arr = np.asarray(hourly_weights_kg, dtype=np.float64)
    if arr.size == 0:
        return np.array([], dtype=np.float64)
    if arr.size == 1:
        return arr.copy()
    kernel = np.ones(25, dtype=np.float64) / 25.0
    padded = np.pad(arr, pad_width=12, mode="edge")
    return np.convolve(padded, kernel, mode="valid")


def compute_wcraw_g_per_day(hourly_weights_kg: Sequence[float]) -> Dict[str, Any]:
    """Computes Weekly Change in Running Average Weight (WCRAW, g/day) and dearth streak."""
    arr = np.asarray(hourly_weights_kg, dtype=np.float64)
    if arr.size < 2:
        return {
            "wcraw_g_per_day": 0.0,
            "negative_wcraw_days": 0,
            "sustained_dearth_14d": False,
        }

    ra = compute_25h_running_average(arr)
    if ra.size >= 169:
        wcraw = float((ra[-1] - ra[-169]) * 1000.0 / 7.0)
    else:
        span_days = max((ra.size - 1) / 24.0, 1.0 / 24.0)
        wcraw = float((ra[-1] - ra[0]) * 1000.0 / span_days)

    # Count consecutive trailing 24-hour periods with net negative running-average change
    negative_days = 0
    idx = ra.size - 1
    while idx >= 24:
        daily_delta_g = float((ra[idx] - ra[idx - 24]) * 1000.0)
        if daily_delta_g < -1.0:
            negative_days += 1
            idx -= 24
        else:
            break

    return {
        "wcraw_g_per_day": round(wcraw, 2),
        "negative_wcraw_days": negative_days,
        "sustained_dearth_14d": negative_days >= 14 and wcraw < 0.0,
    }


def compute_detrended_weight_amplitude(
    hourly_weights_kg: Sequence[float],
    window_hours: int = 72,
) -> Dict[str, float]:
    """Fits a 24h sine wave to the 3-day (72h) detrended weight series to estimate W_a."""
    arr = np.asarray(hourly_weights_kg, dtype=np.float64)
    if arr.size < 12:
        return {"amplitude_kg": 0.0, "amplitude_g": 0.0, "r2": 0.0}

    ra = compute_25h_running_average(arr)
    detrended = arr - ra
    seg = detrended[-min(detrended.size, window_hours) :]
    t = np.arange(seg.size, dtype=np.float64)
    omega = 2.0 * np.pi / 24.0
    design = np.column_stack([np.ones_like(t), np.cos(omega * t), np.sin(omega * t)])
    coeffs, _, _, _ = np.linalg.lstsq(design, seg, rcond=None)
    pred = design @ coeffs
    amp_kg = float(np.hypot(coeffs[1], coeffs[2]))

    ss_res = float(np.sum((seg - pred) ** 2))
    ss_tot = float(np.sum((seg - np.mean(seg)) ** 2))
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 1e-12 else 0.0
    r2 = float(np.clip(r2, 0.0, 1.0))

    return {
        "amplitude_kg": round(amp_kg, 4),
        "amplitude_g": round(amp_kg * 1000.0, 1),
        "r2": round(r2, 4),
    }


def detect_sudden_biomass_loss(
    hourly_weights_kg: Sequence[float],
    swarm_min_drop_kg: float = 0.8,
    swarm_max_drop_kg: float = 2.5,
) -> Dict[str, Any]:
    """Separates sudden swarm/absconding biomass loss (-0.8 to -2.5 kg/hr) from normal egress."""
    arr = np.asarray(hourly_weights_kg, dtype=np.float64)
    if arr.size < 2:
        return {
            "weight_delta_1h_kg": 0.0,
            "sudden_biomass_loss": False,
            "biomass_event_type": "nominal",
        }

    delta_1h = float(arr[-1] - arr[-2])
    if -swarm_max_drop_kg <= delta_1h <= -swarm_min_drop_kg or delta_1h < -swarm_max_drop_kg:
        return {
            "weight_delta_1h_kg": round(delta_1h, 3),
            "sudden_biomass_loss": True,
            "biomass_event_type": "swarm_or_absconding_departure",
        }
    if -0.45 <= delta_1h <= -0.15:
        return {
            "weight_delta_1h_kg": round(delta_1h, 3),
            "sudden_biomass_loss": False,
            "biomass_event_type": "normal_midday_forager_egress",
        }
    return {
        "weight_delta_1h_kg": round(delta_1h, 3),
        "sudden_biomass_loss": False,
        "biomass_event_type": "nominal",
    }


def analyze_weight_phenology(hourly_weights_kg: Sequence[float]) -> WeightPhenologySummary:
    """Runs the complete PRD-05 PLIP Scale weight phenology decomposition."""
    arr = np.asarray(hourly_weights_kg, dtype=np.float64)
    if arr.size == 0:
        return WeightPhenologySummary(
            latest_weight_kg=0.0,
            running_avg_25h_kg=0.0,
            wcraw_g_per_day=0.0,
            negative_wcraw_days=0,
            sustained_dearth_14d=False,
            detrended_amplitude_kg=0.0,
            detrended_amplitude_g=0.0,
            sine_fit_r2=0.0,
            weight_delta_1h_kg=0.0,
            sudden_biomass_loss=False,
            biomass_event_type="nominal",
        )

    ra = compute_25h_running_average(arr)
    wcraw_info = compute_wcraw_g_per_day(arr)
    amp_info = compute_detrended_weight_amplitude(arr)
    loss_info = detect_sudden_biomass_loss(arr)

    return WeightPhenologySummary(
        latest_weight_kg=round(float(arr[-1]), 3),
        running_avg_25h_kg=round(float(ra[-1]), 3),
        wcraw_g_per_day=float(wcraw_info["wcraw_g_per_day"]),
        negative_wcraw_days=int(wcraw_info["negative_wcraw_days"]),
        sustained_dearth_14d=bool(wcraw_info["sustained_dearth_14d"]),
        detrended_amplitude_kg=float(amp_info["amplitude_kg"]),
        detrended_amplitude_g=float(amp_info["amplitude_g"]),
        sine_fit_r2=float(amp_info["r2"]),
        weight_delta_1h_kg=float(loss_info["weight_delta_1h_kg"]),
        sudden_biomass_loss=bool(loss_info["sudden_biomass_loss"]),
        biomass_event_type=str(loss_info["biomass_event_type"]),
    )
