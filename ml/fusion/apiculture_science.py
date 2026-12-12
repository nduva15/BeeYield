"""
BeeYield Quantitative Apiculture & Honey Bee Biology Models
===========================================================
Peer-reviewed mechanistic & biophysical models for honey bee colony dynamics,
parasite-virus epidemiology, foraging energetics, brood thermoregulation, and
post-harvest honey fermentation biophysics — calibrated for both European
(Apis mellifera) and East African (Apis mellifera scutellata) colonies.

References:
  1. Khoury, D. S., Myerscough, M. R., & Barron, A. B. (2011, 2013).
     "A Quantitative Model of Honey Bee Colony Population Dynamics." PLOS ONE.
  2. Martin, S. J. (1998, 2001). "A population model for the ectoparasitic mite
     Varroa jacobsoni in honey bee (Apis mellifera) colonies." Ecological Modelling.
  3. Hepburn, H. R., & Radloff, S. E. (1998). "Honeybees of Africa." Springer.
  4. Seeley, T. D. (1995). "The Wisdom of the Hive." Harvard University Press.
  5. Stabentheiner, A., Kovac, H., & Brodschneider, R. (2010). "Honeybee Colony
     Thermoregulation – Regulatory Mechanisms and Contribution of Individuals." PLOS ONE.
  6. Bogdanov, S. (2009). "Honey Composition & Codex Alimentarius Moisture Standards."
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any, Dict, List


# ---------------------------------------------------------------------------
# 1. Khoury-Myerscough-Barron (2011, 2013) Colony Population Dynamics ODE
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ColonyTrajectoryForecast:
    initial_hive_bees: int
    initial_foragers: int
    final_hive_bees: int
    final_foragers: int
    final_total_bees: int
    final_food_kg: float
    collapse_predicted: bool
    days_to_collapse: int | None
    critical_mortality_exceeded: bool
    daily_totals: List[int]


def simulate_khoury_colony_dynamics(
    *,
    hive_bees_0: float = 18000.0,
    foragers_0: float = 7000.0,
    food_kg_0: float = 8.0,
    queen_laying_rate: float = 1500.0,   # L: eggs/day (1000-2000)
    forager_mortality_m: float = 0.15,   # m: daily forager death rate (healthy ~0.10-0.18; critical >0.35)
    nectar_income_per_forager_g: float = 0.08,  # c: net food g/forager/day
    days: int = 60,
    dt: float = 0.25,
) -> ColonyTrajectoryForecast:
    """
    Integrates the Khoury-Myerscough-Barron (2011/2013) coupled ODE system using RK4:
      dH/dt = L * (N / (w + N)) * (f / (b + f)) - H * R(H, F, f)
      dF/dt = H * R(H, F, f) - m * F
      df/dt = c * F - gamma_A * (H + F) - gamma_B * brood
    where R(H, F, f) = alpha_min + alpha_max * (b^2 / (b^2 + f^2)) - sigma_1 * (F / N)
    captures precocious foraging under food dearth and social inhibition by existing foragers.
    """
    h = max(100.0, float(hive_bees_0))
    f_bees = max(50.0, float(foragers_0))
    food_g = max(50.0, float(food_kg_0) * 1000.0)

    w = 27000.0     # half-saturation colony size for brood rearing
    b_g = 500.0     # half-saturation food reserve (g)
    alpha_min = 0.05
    alpha_max = 0.25
    sigma_1 = 0.75
    gamma_adult = 0.007  # g/bee/day metabolic consumption
    collapse_threshold = 2000.0

    def _derivs(hv: float, fr: float, fd: float) -> tuple[float, float, float]:
        n = max(1.0, hv + fr)
        eclosion = queen_laying_rate * (n / (w + n)) * (fd / (b_g + fd))
        recruit_rate = max(
            0.0,
            alpha_min + alpha_max * ((b_g * b_g) / (b_g * b_g + fd * fd)) - sigma_1 * (fr / n),
        )
        recruitment = hv * recruit_rate
        dh = eclosion - recruitment
        df = recruitment - forager_mortality_m * fr
        dfood = nectar_income_per_forager_g * fr - gamma_adult * n
        return dh, df, dfood

    steps = int(round(days / dt))
    daily_totals: List[int] = [int(round(h + f_bees))]
    days_to_collapse: int | None = None

    for step in range(1, steps + 1):
        k1 = _derivs(h, f_bees, food_g)
        k2 = _derivs(h + 0.5 * dt * k1[0], f_bees + 0.5 * dt * k1[1], max(0.0, food_g + 0.5 * dt * k1[2]))
        k3 = _derivs(h + 0.5 * dt * k2[0], f_bees + 0.5 * dt * k2[1], max(0.0, food_g + 0.5 * dt * k2[2]))
        k4 = _derivs(h + dt * k3[0], f_bees + dt * k3[1], max(0.0, food_g + dt * k3[2]))

        h = max(0.0, h + (dt / 6.0) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]))
        f_bees = max(0.0, f_bees + (dt / 6.0) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]))
        food_g = max(0.0, food_g + (dt / 6.0) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]))

        if step % int(round(1.0 / dt)) == 0:
            day_i = step // int(round(1.0 / dt))
            tot = int(round(h + f_bees))
            daily_totals.append(tot)
            if days_to_collapse is None and tot < collapse_threshold:
                days_to_collapse = day_i

    return ColonyTrajectoryForecast(
        initial_hive_bees=int(round(hive_bees_0)),
        initial_foragers=int(round(foragers_0)),
        final_hive_bees=int(round(h)),
        final_foragers=int(round(f_bees)),
        final_total_bees=int(round(h + f_bees)),
        final_food_kg=round(food_g / 1000.0, 2),
        collapse_predicted=(days_to_collapse is not None),
        days_to_collapse=days_to_collapse,
        critical_mortality_exceeded=(forager_mortality_m >= 0.35),
        daily_totals=daily_totals,
    )


def estimate_forager_mortality_from_entrance_flux(
    *,
    daily_out_count: int,
    daily_in_count: int,
    estimated_forager_pool: float = 7000.0,
    hive_bees_0: float = 18000.0,
    food_kg_0: float = 8.0,
    days: int = 60,
) -> Dict[str, Any]:
    """
    PRD-09 Section 5.2 coupling: estimates empirical daily forager mortality `m`
    from dawn-to-dusk entrance flux deficit `(N_out - N_in) / F` and projects
    colony survival via the Khoury-Myerscough-Barron (2011/2013) ODE.
    """
    deficit = max(0, int(daily_out_count) - int(daily_in_count))
    pool = max(200.0, float(estimated_forager_pool))
    empirical_m = min(0.65, max(0.05, deficit / pool))
    forecast = simulate_khoury_colony_dynamics(
        hive_bees_0=hive_bees_0,
        foragers_0=pool,
        food_kg_0=food_kg_0,
        forager_mortality_m=empirical_m,
        days=days,
    )
    return {
        "daily_deficit_bees": deficit,
        "estimated_mortality_m": round(empirical_m, 4),
        "critical_mortality_exceeded": forecast.critical_mortality_exceeded,
        "collapse_predicted": forecast.collapse_predicted,
        "days_to_collapse": forecast.days_to_collapse,
        "final_total_bees": forecast.final_total_bees,
    }


# ---------------------------------------------------------------------------
# 2. Martin (1998, 2001) Subspecies-Calibrated Varroa + DWV Epidemiology
# ---------------------------------------------------------------------------


def project_varroa_dwv_epidemiology(
    *,
    current_mites_per_100_bees: float,
    subspecies: str = "apis_mellifera_scutellata",
    drone_brood_fraction: float = 0.08,
    hygienic_grooming_factor: float = 1.0,
    action_threshold_pct: float = 3.0,
) -> Dict[str, Any]:
    """
    Projects Varroa destructor phoretic load (mites/100 bees) and Deformed Wing
    Virus (DWV) overt-collapse risk accounting for post-capping brood duration:
      - A. m. scutellata: ~11.1d worker post-capping -> lower intrinsic r (~0.014/day)
      - European A. m. ligustica/carnica: ~12.0d post-capping -> higher r (~0.022/day)
    Drone brood (14.5d capped) accelerates mite reproduction ~2.2x per cycle.
    """
    sub = (subspecies or "").strip().lower()
    is_scutellata = "scutellata" in sub or "african" in sub
    base_r = 0.014 if is_scutellata else 0.022
    drone_boost = 1.0 + 1.8 * max(0.0, min(0.30, drone_brood_fraction))
    eff_r = max(0.002, (base_r * drone_boost) / max(0.5, hygienic_grooming_factor))

    m0 = max(0.05, float(current_mites_per_100_bees))
    m30 = round(m0 * math.exp(eff_r * 30.0), 2)
    m60 = round(m0 * math.exp(eff_r * 60.0), 2)
    m90 = round(m0 * math.exp(eff_r * 90.0), 2)

    if m0 >= action_threshold_pct:
        days_to_threshold = 0
    else:
        days_to_threshold = int(math.ceil(math.log(action_threshold_pct / m0) / eff_r))

    # Martin (2001): overt DWV epidemic probability accelerates sharply above 3-5% phoretic load
    dwv_epidemic_prob = round(1.0 / (1.0 + math.exp(-1.15 * (m0 - 3.5))), 4)

    return {
        "subspecies": "Apis mellifera scutellata" if is_scutellata else "Apis mellifera (European)",
        "post_capping_worker_days": 11.1 if is_scutellata else 12.0,
        "daily_intrinsic_growth_r": round(eff_r, 5),
        "doubling_time_days": round(math.log(2.0) / eff_r, 1),
        "projected_mites_per_100_30d": m30,
        "projected_mites_per_100_60d": m60,
        "projected_mites_per_100_90d": m90,
        "days_to_action_threshold": days_to_threshold,
        "dwv_overt_epidemic_prob": dwv_epidemic_prob,
    }


# ---------------------------------------------------------------------------
# 3. Seeley (1995) Foraging Energetics & Net Caloric Efficiency
# ---------------------------------------------------------------------------


def evaluate_foraging_energetics(
    *,
    distance_km: float,
    nectar_sugar_pct: float = 35.0,  # % w/w sucrose equivalent (Brix)
    crop_volume_ul: float = 40.0,
    ambient_temp_c: float = 28.0,
) -> Dict[str, Any]:
    """
    Computes net energetic gain (Joules) and energetic efficiency (Gain/Cost) of
    a single honey bee foraging round trip (Seeley, 1995):
      - Flight speed ~7.5 m/s (27 km/h)
      - Flight metabolic power ~0.045 W (increases above 35 C due to evaporative cooling)
      - Sucrose energy density ~16.5 J/mg
    """
    d_m = max(10.0, float(distance_km) * 1000.0)
    flight_speed_ms = 7.5
    round_trip_s = (2.0 * d_m) / flight_speed_ms

    # Heat-stress metabolic surcharge above 35 C (East African dryland noon)
    heat_factor = 1.0 + max(0.0, (ambient_temp_c - 35.0) * 0.08)
    flight_power_w = 0.045 * heat_factor
    energy_cost_j = flight_power_w * round_trip_s

    # Nectar density approximation: ~1.0 + 0.004 * brix (mg/uL)
    nectar_density_mg_ul = 1.0 + 0.004 * max(5.0, min(70.0, nectar_sugar_pct))
    sugar_mg = crop_volume_ul * nectar_density_mg_ul * (nectar_sugar_pct / 100.0)
    gross_energy_j = sugar_mg * 16.5
    net_energy_j = gross_energy_j - energy_cost_j
    efficiency = net_energy_j / max(1e-6, energy_cost_j)

    return {
        "distance_km": round(distance_km, 2),
        "round_trip_flight_sec": round(round_trip_s, 1),
        "gross_energy_j": round(gross_energy_j, 2),
        "flight_cost_j": round(energy_cost_j, 2),
        "net_energy_j": round(net_energy_j, 2),
        "energetic_efficiency_ratio": round(efficiency, 2),
        "economically_profitable": bool(net_energy_j > 0 and efficiency >= 1.5),
    }


# ---------------------------------------------------------------------------
# 4. Brood Thermoregulation Metabolic Heat Balance (Stabentheiner et al., 2010)
# ---------------------------------------------------------------------------


def compute_brood_thermoregulation_energetics(
    *,
    ambient_temp_c: float,
    brood_target_c: float = 35.0,
    hive_thermal_conductance_w_per_k: float = 0.55,  # Langstroth wood box ~0.50-0.65 W/K
) -> Dict[str, Any]:
    """
    Estimates continuous endothermic heating power (Watts) and honey fuel
    consumption (g/day) required to defend a 35.0 C brood nest, or evaporative
    cooling water demand (mL/day) when ambient exceeds 36.0 C.
    """
    delta_t = brood_target_c - float(ambient_temp_c)
    if delta_t > 0:
        heat_power_w = hive_thermal_conductance_w_per_k * delta_t
        # 1 g honey (~80% sugar) yields ~13,200 J
        honey_g_per_day = (heat_power_w * 86400.0) / 13200.0
        water_cooling_ml_per_day = 0.0
        mode = "endothermic_heating"
    else:
        excess_c = abs(delta_t)
        heat_power_w = 0.0
        honey_g_per_day = 0.0
        # Latent heat of vaporization of water = 2,260 J/g (mL)
        cooling_power_w = hive_thermal_conductance_w_per_k * excess_c * 1.4
        water_cooling_ml_per_day = (cooling_power_w * 86400.0) / 2260.0
        mode = "evaporative_cooling_fanning"

    return {
        "ambient_temp_c": round(ambient_temp_c, 1),
        "thermal_mode": mode,
        "heating_power_w": round(heat_power_w, 2),
        "honey_fuel_g_per_day": round(honey_g_per_day, 1),
        "water_cooling_ml_per_day": round(water_cooling_ml_per_day, 1),
        "heat_stress_absconding_risk": bool(ambient_temp_c >= 37.5),
    }


# ---------------------------------------------------------------------------
# 5. Honey Ripening, Water Activity (a_w) & Fermentation Risk (Codex Alimentarius)
# ---------------------------------------------------------------------------


def evaluate_honey_fermentation_risk(
    *,
    moisture_pct: float,
    storage_temp_c: float = 25.0,
) -> Dict[str, Any]:
    """
    Estimates honey water activity (a_w) from refractometer moisture % using the
    empirical linear-isotherm relation for floral honeys (Zamora & Chirife, 2006):
      a_w ≈ 0.0177 * moisture_pct + 0.266
    Osmophilic yeasts (Zygosaccharomyces rouxii) grow when a_w >= 0.60 (~18.9% moisture)
    and rapidly ferment honey above 20% moisture at 20-30 C.
    """
    m = max(10.0, min(30.0, float(moisture_pct)))
    aw = min(0.95, max(0.40, 0.0177 * m + 0.266))

    if m <= 17.1:
        tier = "safe_export_grade"
        codex_compliant = True
        action = "Safe for long-term ambient storage (<17.1% moisture; osmophilic yeast dormant)."
    elif m <= 18.5:
        tier = "codex_compliant_monitor"
        codex_compliant = True
        action = "Meets premium <18.5% moisture standard; seal airtight in food-grade drums away from humidity."
    elif m <= 20.0:
        tier = "marginal_dehydrate_recommended"
        codex_compliant = True
        action = "Within 20% Codex cap but elevated fermentation risk (a_w >= 0.60); dehumidify frames before jarring."
    else:
        tier = "high_fermentation_risk"
        codex_compliant = False
        action = "Exceeds 20% Codex Alimentarius limit — DO NOT jar raw; dehydrate or divert to baking/mead."

    if storage_temp_c >= 20.0 and storage_temp_c <= 32.0 and m > 18.5:
        temp_note = "Storage temp is in optimal Zygosaccharomyces fermentation window (20-32 C)."
    else:
        temp_note = "Storage temperature outside peak fermentation band."

    return {
        "moisture_pct": round(m, 2),
        "estimated_water_activity_aw": round(aw, 3),
        "codex_compliant": codex_compliant,
        "fermentation_risk_tier": tier,
        "temperature_note": temp_note,
        "recommended_action": action,
    }
