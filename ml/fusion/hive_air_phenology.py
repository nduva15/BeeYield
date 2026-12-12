"""
Apisense Hive-Air Bio-Telemetry Phenology (Chalkbrood & Nosemosis)
==================================================================
Scientific implementation of Stasiowska et al. (Sensors 2026,
DOI: 10.3390/s26227162 — "Detecting chalkbrood and Nosema in honey bees
from hive air"):

  - Chalkbrood (Ascosphaera apis): lab macro-F1 0.961 vs 0.333 baseline;
    driven primarily by lower daily quantiles of in-hive brood temperature
    (T_P5, T_P10, T_P25) + elevated relative humidity (H_P90) + VOC /
    gas-resistance drift. Detects pre-symptomatic pathogen exposure before
    visible mummies appear.
  - Nosemosis (Vairimorpha / Nosema spp.): lab macro-F1 0.762 (AUC 0.962 in
    full cages); driven by VOC / oxidizing-gas / gas-resistance anomalies
    and conditioned on colony strength S in [0.35, 1.0] to control for
    bee-loss confounding.
  - Longitudinal Recovery Tracking (Solu'Nature France 2026 qPCR case):
    7-day rolling risk trajectory distinguishing ESCALATING_ALERT (>=2
    consecutive days above threshold) from RECOVERING and CONFIRMED_RECOVERY
    (>=72h / 3 consecutive days below 0.75 * threshold).
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
import math
from typing import Dict, List, Optional, Sequence

import numpy as np

CHALKBROOD_ALERT_THRESHOLD = 0.65
NOSEMA_ALERT_THRESHOLD = 0.62


class AirTrajectoryState(str, Enum):
    HEALTHY_BASELINE = "HEALTHY_BASELINE"
    WATCH_EARLY_EXPOSURE = "WATCH_EARLY_EXPOSURE"
    ESCALATING_ALERT = "ESCALATING_ALERT"
    RECOVERING = "RECOVERING"
    CONFIRMED_RECOVERY = "CONFIRMED_RECOVERY"


@dataclass(frozen=True)
class HiveAirPhenology:
    available: bool
    quality_score: float
    temp_p5_c: float
    temp_p10_c: float
    temp_p25_c: float
    temp_iqr_c: float
    humidity_p90_pct: float
    dew_point_c: float
    vpd_kpa: float
    condensation_margin_c: float  # T_P10 - T_dew (low margin => fungal germination risk)
    gas_resistance_z: float
    voc_z: float
    colony_strength_factor: float
    chalkbrood_risk: float
    nosema_risk: float
    chalkbrood_trajectory: AirTrajectoryState
    nosema_trajectory: AirTrajectoryState
    confounder_discounted: bool


def compute_magnus_thermodynamics(temp_c: float, rh_pct: float) -> tuple[float, float]:
    """
    Magnus-Tetens biophysical vapor-pressure equations:
      e_s(T) = 0.61078 * exp(17.27 * T / (T + 237.3))  [kPa]
      VPD    = e_s(T) * (1 - RH / 100)                 [kPa]
      T_dew  = 237.3 * gamma / (17.27 - gamma), gamma = ln(RH/100) + 17.27*T/(T+237.3)
    """
    rh = max(1.0, min(100.0, float(rh_pct)))
    t = float(temp_c)
    es_kpa = 0.61078 * math.exp((17.27 * t) / (t + 237.3))
    vpd_kpa = max(0.0, es_kpa * (1.0 - rh / 100.0))
    gamma = math.log(rh / 100.0) + (17.27 * t) / (t + 237.3)
    dew_point_c = (237.3 * gamma) / max(1e-6, 17.27 - gamma)
    return dew_point_c, vpd_kpa


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-20.0, min(20.0, x))))


def classify_air_trajectory(
    daily_risks: Sequence[float],
    alert_threshold: float,
) -> AirTrajectoryState:
    """7-day rolling disease trajectory + 72h (3-day) Confirmed Recovery detector."""
    risks = [float(v) for v in daily_risks if math.isfinite(float(v))]
    if not risks:
        return AirTrajectoryState.HEALTHY_BASELINE

    latest = risks[-1]
    prev = risks[-2] if len(risks) >= 2 else latest
    recent7 = risks[-7:]
    had_prior_alert = any(v >= alert_threshold for v in recent7[:-1])

    # Confirmed recovery: alerted in last 7d, now < 0.75 * threshold for 3 consecutive days (72h)
    if (
        had_prior_alert
        and len(risks) >= 3
        and all(v < alert_threshold * 0.75 for v in risks[-3:])
    ):
        return AirTrajectoryState.CONFIRMED_RECOVERY

    if had_prior_alert and latest < alert_threshold and latest < prev:
        return AirTrajectoryState.RECOVERING

    # Escalating alert: >=2 consecutive days above threshold (suppresses single-day spikes)
    if len(risks) >= 2 and latest >= alert_threshold and prev >= alert_threshold:
        return AirTrajectoryState.ESCALATING_ALERT

    if latest >= alert_threshold * 0.72:
        return AirTrajectoryState.WATCH_EARLY_EXPOSURE

    return AirTrajectoryState.HEALTHY_BASELINE


def compute_hive_air_phenology(
    hourly_temps_c: Sequence[float],
    hourly_humidity_pct: Sequence[float],
    hourly_gas_resistance_ohm: Optional[Sequence[float]] = None,
    hourly_voc_index: Optional[Sequence[float]] = None,
    *,
    baseline_gas_ohm: float = 85000.0,
    baseline_gas_std: float = 18000.0,
    baseline_voc: float = 100.0,
    baseline_voc_std: float = 25.0,
    colony_weight_kg: Optional[float] = None,
    entrance_bees_per_min: Optional[float] = None,
    prior_chalkbrood_daily_risks: Optional[Sequence[float]] = None,
    prior_nosema_daily_risks: Optional[Sequence[float]] = None,
    sensor_quality: float = 1.0,
) -> HiveAirPhenology:
    """
    Compute Stasiowska et al. (Sensors 2026) Chalkbrood & Nosema hive-air phenology.
    """
    temps = np.asarray(hourly_temps_c, dtype=np.float64)
    hums = np.asarray(hourly_humidity_pct, dtype=np.float64)
    if temps.size < 4 or not np.all(np.isfinite(temps)) or sensor_quality <= 0.0:
        return HiveAirPhenology(
            available=False,
            quality_score=0.0,
            temp_p5_c=0.0,
            temp_p10_c=0.0,
            temp_p25_c=0.0,
            temp_iqr_c=0.0,
            humidity_p90_pct=0.0,
            dew_point_c=0.0,
            vpd_kpa=0.0,
            condensation_margin_c=0.0,
            gas_resistance_z=0.0,
            voc_z=0.0,
            colony_strength_factor=1.0,
            chalkbrood_risk=0.0,
            nosema_risk=0.0,
            chalkbrood_trajectory=AirTrajectoryState.HEALTHY_BASELINE,
            nosema_trajectory=AirTrajectoryState.HEALTHY_BASELINE,
            confounder_discounted=False,
        )

    temp_p5 = float(np.quantile(temps, 0.05))
    temp_p10 = float(np.quantile(temps, 0.10))
    temp_p25 = float(np.quantile(temps, 0.25))
    temp_p75 = float(np.quantile(temps, 0.75))
    temp_iqr = max(0.0, temp_p75 - temp_p25)
    hum_p90 = float(np.quantile(hums, 0.90)) if hums.size > 0 and np.all(np.isfinite(hums)) else 55.0

    gas_z = 0.0
    if hourly_gas_resistance_ohm is not None and len(hourly_gas_resistance_ohm) > 0:
        g_arr = np.asarray(hourly_gas_resistance_ohm, dtype=np.float64)
        g_valid = g_arr[np.isfinite(g_arr) & (g_arr > 0)]
        if g_valid.size > 0:
            # Lower BME688 gas resistance => higher VOC/oxidizing-gas concentration
            gas_z = float((baseline_gas_ohm - float(np.mean(g_valid))) / max(1.0, baseline_gas_std))

    voc_z = 0.0
    if hourly_voc_index is not None and len(hourly_voc_index) > 0:
        v_arr = np.asarray(hourly_voc_index, dtype=np.float64)
        v_valid = v_arr[np.isfinite(v_arr)]
        if v_valid.size > 0:
            voc_z = float((float(np.mean(v_valid)) - baseline_voc) / max(1.0, baseline_voc_std))

    # Colony-strength confounder normalizer (full hive >=22 kg or >=30 bees/min => 1.0)
    strength = 1.0
    if colony_weight_kg is not None and colony_weight_kg > 0:
        strength = max(0.35, min(1.0, float(colony_weight_kg) / 22.0))
    elif entrance_bees_per_min is not None and entrance_bees_per_min >= 0:
        strength = max(0.35, min(1.0, float(entrance_bees_per_min) / 30.0))

    # Biophysical Magnus-Tetens dew point & VPD at worst-case chilled-humid window
    dew_point_c, vpd_kpa = compute_magnus_thermodynamics(temp_p10, hum_p90)
    condensation_margin_c = temp_p10 - dew_point_c

    # Chalkbrood risk: lower daily brood temp quantiles (T_P10 < 33.2 C) + low VPD / condensation risk + VOC/gas
    brood_chill = max(0.0, 33.2 - temp_p10) + 0.5 * max(0.0, 32.5 - temp_p5)
    hum_excess = max(0.0, (hum_p90 - 65.0) / 15.0) + max(0.0, (5.5 - condensation_margin_c) / 3.0)
    air_chem = max(0.0, 0.5 * gas_z + 0.5 * voc_z)
    chalkbrood_risk = round(_sigmoid(-2.8 + 1.15 * brood_chill + 0.65 * hum_excess + 0.55 * air_chem), 4)

    # Nosema risk: VOC + gas-resistance shift + thermal variance, discounted for weak colonies
    nosema_raw = _sigmoid(-2.5 + 0.95 * max(0.0, gas_z) + 0.85 * max(0.0, voc_z) + 0.45 * max(0.0, temp_iqr - 2.0))
    nosema_risk = round(nosema_raw * (0.55 + 0.45 * strength), 4)

    cb_series = list(prior_chalkbrood_daily_risks or []) + [chalkbrood_risk]
    ns_series = list(prior_nosema_daily_risks or []) + [nosema_risk]
    cb_traj = classify_air_trajectory(cb_series, CHALKBROOD_ALERT_THRESHOLD)
    ns_traj = classify_air_trajectory(ns_series, NOSEMA_ALERT_THRESHOLD)

    return HiveAirPhenology(
        available=True,
        quality_score=round(min(1.0, max(0.0, float(sensor_quality))), 3),
        temp_p5_c=round(temp_p5, 2),
        temp_p10_c=round(temp_p10, 2),
        temp_p25_c=round(temp_p25, 2),
        temp_iqr_c=round(temp_iqr, 2),
        humidity_p90_pct=round(hum_p90, 1),
        dew_point_c=round(dew_point_c, 2),
        vpd_kpa=round(vpd_kpa, 3),
        condensation_margin_c=round(condensation_margin_c, 2),
        gas_resistance_z=round(gas_z, 2),
        voc_z=round(voc_z, 2),
        colony_strength_factor=round(strength, 2),
        chalkbrood_risk=chalkbrood_risk,
        nosema_risk=nosema_risk,
        chalkbrood_trajectory=cb_traj,
        nosema_trajectory=ns_traj,
        confounder_discounted=(strength < 0.65),
    )
