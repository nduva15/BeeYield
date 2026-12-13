/**
 * BeeYield Realistic Flight Physics, Anomaly Detection & Field Observation Engine
 * ===============================================================================
 * Scientifically grounded for East African Apis mellifera scutellata & universal
 * honeybee pollination telemetry. Zero mock data — computes realistic effective
 * foraging radius, detects meteorological/topographic/behavioral/biosecurity
 * anomalies, validates field entrance observations, and reliably persists logs
 * to Supabase (with schema-safe fallback + offline localStorage sync).
 */

import { supabase } from '@/integrations/supabase/client';
import { computeThermalFlightFactor, computeWindFlightFactor } from '@/lib/pollinationScience';
import { computeVpdKpa, type SiteMicroclimateSnapshot } from '@/lib/site-microclimate-topography';
import { getForagingZone, projectPoint } from '@/lib/pollination';

export type AnomalySeverity = 'critical' | 'warning' | 'advisory';

export type AnomalyCategory =
  | 'meteorological'
  | 'topographic'
  | 'biological'
  | 'behavioral'
  | 'pesticide'
  | 'data_quality';

export interface FlightAnomaly {
  code: string;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  title: string;
  metric: string;
  impact: string;
  action: string;
}

export type EntranceBehaviorTag =
  | 'normal_foraging'
  | 'orientation_flight'
  | 'bearding_fanning'
  | 'robbing_fighting'
  | 'swarm_absconding'
  | 'pesticide_trembling'
  | 'dead_bees_entrance'
  | 'clustered_grounded';

export const ENTRANCE_BEHAVIOR_OPTIONS: Array<{
  id: EntranceBehaviorTag;
  label: string;
  shortLabel: string;
  description: string;
  tone: 'emerald' | 'sky' | 'amber' | 'orange' | 'red';
}> = [
  {
    id: 'normal_foraging',
    label: 'Normal Foraging',
    shortLabel: 'Normal',
    description: 'Steady directional takeoffs & landings; workers returning with nectar/pollen.',
    tone: 'emerald',
  },
  {
    id: 'orientation_flight',
    label: 'Orientation / Play Flight',
    shortLabel: 'Orientation',
    description: 'Young bees hovering facing the entrance in afternoon loops (low pollen; not swarming).',
    tone: 'sky',
  },
  {
    id: 'bearding_fanning',
    label: 'Bearding / Heat Fanning',
    shortLabel: 'Bearding',
    description: 'Bees clustered on landing board or fanning wings to cool brood during heat.',
    tone: 'amber',
  },
  {
    id: 'robbing_fighting',
    label: 'Robbing / Fighting',
    shortLabel: 'Robbing',
    description: 'Wrestling bees on landing board, jagged flight, scouts probing box seams.',
    tone: 'red',
  },
  {
    id: 'swarm_absconding',
    label: 'Swarm / Absconding Outflow',
    shortLabel: 'Swarm/Abscond',
    description: 'Massive one-way exit cloud, loud roar, very few returning bees.',
    tone: 'red',
  },
  {
    id: 'pesticide_trembling',
    label: 'Crawling / Trembling (Pesticide)',
    shortLabel: 'Pesticide Suspect',
    description: 'Disoriented, spinning, trembling bees unable to fly; extended tongues.',
    tone: 'red',
  },
  {
    id: 'dead_bees_entrance',
    label: 'Dead Bees at Entrance',
    shortLabel: 'Dead Bees',
    description: 'Abnormal pile (>25 freshly dead or moribund bees) below landing board.',
    tone: 'red',
  },
  {
    id: 'clustered_grounded',
    label: 'Grounded / Inactive',
    shortLabel: 'Grounded',
    description: 'Colony inside hive with minimal or zero flight (weather, night, or weak colony).',
    tone: 'orange',
  },
];

export interface LiveFlightWeatherContext {
  temperatureC?: number | null;
  relativeHumidityPct?: number | null;
  vpdKpa?: number | null;
  windKmh?: number | null;
  windGustsKmh?: number | null;
  precipMm?: number | null;
  cloudPct?: number | null;
  pressureHpa?: number | null;
  pressureDelta3hHpa?: number | null;
  uvIndex?: number | null;
  condition?: string | null;
  /** Local clock hour 0..23.99 (defaults to browser local hour) */
  localHour?: number;
  /** Optional site topography / microclimate snapshot from Open-Meteo DEM */
  siteMicroclimate?: SiteMicroclimateSnapshot | null;
  /** Optional colony health gate multiplier (0.2..1.0) & IoT brood temp */
  colonyHealthMultiplier?: number | null;
  broodTempC?: number | null;
  /** Optional nearby active pesticide spray warning */
  sprayLockoutActive?: boolean;
}

export interface RealisticFlightEnvelope {
  nominalRadiusM: number;
  effectiveRadiusM: number;
  maxReachRadiusM: number;
  coreZoneRadiusM: number;
  flightEfficiencyPct: number;
  status: 'Optimal' | 'Constrained' | 'Restricted' | 'Grounded';
  factors: {
    thermal: number;
    wind: number;
    precipitation: number;
    humidityVpd: number;
    barometric: number;
    daylight: number;
    colonyHealth: number;
  };
  anomalies: FlightAnomaly[];
  summary: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes realistic, physics-gated bee flight radius and every active environmental,
 * topographic, and biological anomaly at an apiary location.
 */
export function computeRealisticFlightEnvelope(params: {
  nominalRadiusM?: number;
  maxNominalRadiusM?: number;
  weather: LiveFlightWeatherContext;
}): RealisticFlightEnvelope {
  const nominalRadiusM = clamp(params.nominalRadiusM ?? 2000, 300, 3500);
  const maxNominalRadiusM = clamp(params.maxNominalRadiusM ?? 4500, nominalRadiusM, 5500);
  const w = params.weather;
  const site = w.siteMicroclimate ?? null;
  const anomalies: FlightAnomaly[] = [];

  const now = new Date();
  const localHour =
    typeof w.localHour === 'number' && Number.isFinite(w.localHour)
      ? w.localHour
      : now.getHours() + now.getMinutes() / 60;

  const tempC = w.temperatureC ?? site?.temperatureC ?? null;
  const rhPct = w.relativeHumidityPct ?? site?.relativeHumidityPct ?? null;
  const vpdKpa =
    w.vpdKpa ??
    site?.vpdKpa ??
    (tempC != null && rhPct != null ? computeVpdKpa(tempC, rhPct) : null);
  const rawWindKmh = w.windKmh ?? site?.windKmh ?? null;
  const rawGustsKmh = w.windGustsKmh ?? site?.windGustsKmh ?? null;
  const precipMm = w.precipMm ?? site?.precipMmToday ?? null;
  const cloudPct = w.cloudPct ?? site?.cloudPct ?? null;
  const pressureDelta = w.pressureDelta3hHpa ?? null;
  const windExposure = site?.topography?.windExposureMultiplier ?? 1.0;

  const effectiveWindKmh = rawWindKmh != null ? rawWindKmh * windExposure : null;
  const effectiveGustsKmh = rawGustsKmh != null ? rawGustsKmh * windExposure : null;

  // 1. Daylight / Photoperiod Gate (honeybees rely on polarized UV sunlight)
  let daylightFactor = 1.0;
  if (localHour < 5.75 || localHour >= 19.25) {
    daylightFactor = 0.0;
    anomalies.push({
      code: 'nighttime_no_foraging',
      category: 'meteorological',
      severity: 'advisory',
      title: 'Nighttime — Colonies Resting (Zero Foraging Flight)',
      metric: `Local time ${String(Math.floor(localHour)).padStart(2, '0')}:${String(Math.round((localHour % 1) * 60)).padStart(2, '0')}`,
      impact:
        'Honeybees do not forage in darkness. Active flight radius contracts to 0 m until sunrise (~06:00).',
      action:
        'Use evening/night for hive relocation, entrance reduction, or safe dusk/nighttime orchard spray windows.',
    });
  } else if (localHour < 6.75 || localHour >= 18.0) {
    daylightFactor = 0.35;
    anomalies.push({
      code: 'twilight_low_light',
      category: 'meteorological',
      severity: 'advisory',
      title: 'Dawn / Dusk Low-Light Transition',
      metric: `Local time ${String(Math.floor(localHour)).padStart(2, '0')}:${String(Math.round((localHour % 1) * 60)).padStart(2, '0')}`,
      impact:
        'Low solar angle limits polarized-light navigation; foragers stay close (<500 m) or return to hive.',
      action:
        'Schedule entrance counts between 08:30–11:30 or 14:30–16:30 for representative colony baselines.',
    });
  }

  // 2. Thermal Factor (Vicens & Bosch + A. m. scutellata dryland heat ceiling)
  let thermalFactor = 1.0;
  if (tempC != null && Number.isFinite(tempC)) {
    thermalFactor = computeThermalFlightFactor(tempC);
    if (tempC < 12) {
      thermalFactor = 0.0;
      anomalies.push({
        code: 'cold_chill_grounding',
        category: 'meteorological',
        severity: 'critical',
        title: 'Cold Chill Flight Grounding',
        metric: `${tempC.toFixed(1)}°C (below 12°C flight muscle threshold)`,
        impact:
          'Flight muscles cannot sustain thoracic heat; bees remain tightly clustered over brood.',
        action:
          'Do not open brood boxes. Expect flight resumption only once ambient air exceeds 14–15°C.',
      });
    } else if (tempC < 15.5) {
      thermalFactor = Math.min(thermalFactor, 0.35);
      anomalies.push({
        code: 'cool_morning_constriction',
        category: 'meteorological',
        severity: 'warning',
        title: 'Cool-Air Range Constriction',
        metric: `${tempC.toFixed(1)}°C`,
        impact:
          'East African A. m. scutellata colonies significantly restrict foraging distance below 15.5°C to conserve brood heat.',
        action:
          'Delay manual VPM audits until air warms above 18°C; face entrances East for early solar warming.',
      });
    } else if (tempC >= 38) {
      thermalFactor = Math.min(thermalFactor, 0.32);
      anomalies.push({
        code: 'extreme_heat_water_diversion',
        category: 'meteorological',
        severity: 'critical',
        title: 'Extreme Dryland Heat & Water-Cooling Diversion',
        metric: `${tempC.toFixed(1)}°C`,
        impact:
          'Severe heat (>38°C) diverts foragers from crops to water collection & evaporative fanning; pollen viability drops sharply.',
        action:
          'Ensure shaded hives and clean floating-raft water stations within 20 m; verify morning 07:00–10:30 flight instead.',
      });
    } else if (tempC >= 35) {
      thermalFactor = Math.min(thermalFactor, 0.65);
      anomalies.push({
        code: 'heatwave_stress',
        category: 'meteorological',
        severity: 'warning',
        title: 'Heatwave Flight Compression',
        metric: `${tempC.toFixed(1)}°C`,
        impact:
          'High afternoon temperatures shorten outward flight radius and increase bearding/fanning at the entrance.',
        action:
          'Improve roof ventilation/shade cloth and replenish nearby water troughs.',
      });
    }
  }

  // 3. Wind & Ridge-Amplified Gusts
  let windFactor = 1.0;
  if (effectiveWindKmh != null && Number.isFinite(effectiveWindKmh)) {
    windFactor = computeWindFlightFactor(effectiveWindKmh);
    const gustPenalty =
      effectiveGustsKmh != null && effectiveGustsKmh >= 38
        ? 0.25
        : effectiveGustsKmh != null && effectiveGustsKmh >= 30
        ? 0.65
        : 1.0;
    windFactor = Math.min(windFactor, gustPenalty);

    if (effectiveWindKmh >= 32 || (effectiveGustsKmh != null && effectiveGustsKmh >= 38)) {
      windFactor = 0.08;
      anomalies.push({
        code: 'wind_shear_grounding',
        category: site?.topography?.landform === 'exposed_ridge' ? 'topographic' : 'meteorological',
        severity: 'critical',
        title:
          site?.topography?.landform === 'exposed_ridge'
            ? 'Ridge Wind-Gust Flight Grounding'
            : 'Severe Wind Shear — Flight Grounded',
        metric: `Wind ${Math.round(effectiveWindKmh)} km/h${effectiveGustsKmh ? ` · Gusts ${Math.round(effectiveGustsKmh)} km/h` : ''}`,
        impact:
          'Wind speed exceeds loaded-forager airspeed (~24–29 km/h), preventing safe return flights and exhausting bees.',
        action:
          'Shelter apiary behind leeward windbreaks and avoid opening hives during gust peaks.',
      });
    } else if (effectiveWindKmh >= 20 || (effectiveGustsKmh != null && effectiveGustsKmh >= 28)) {
      anomalies.push({
        code: 'moderate_wind_drag',
        category: site?.topography?.landform === 'exposed_ridge' ? 'topographic' : 'meteorological',
        severity: 'warning',
        title: 'High Wind Limiting Outbound Flight Radius',
        metric: `Wind ${Math.round(effectiveWindKmh)} km/h${effectiveGustsKmh ? ` · Gusts ${Math.round(effectiveGustsKmh)} km/h` : ''}`,
        impact:
          'Foragers stay low along hedgerows and cut flight range by 35–60%, favoring upwind sheltered blooms.',
        action:
          'Position pollination hives closer (<400 m) to downwind crop edges or shelter entrances from prevailing gusts.',
      });
    }
  }

  // 4. Precipitation / Rain Washout
  let precipFactor = 1.0;
  if (precipMm != null && Number.isFinite(precipMm)) {
    if (precipMm >= 2.0) {
      precipFactor = 0.0;
      anomalies.push({
        code: 'rain_grounding',
        category: 'meteorological',
        severity: 'critical',
        title: 'Active Rain — Flight Grounded & Nectar Washout',
        metric: `${precipMm.toFixed(1)} mm`,
        impact:
          'Rain droplets physically ground honeybees and wash away pollen/nectar from open blossoms.',
        action:
          'Expect zero foraging until rain clears and foliage dries; ensure hive covers shed water cleanly.',
      });
    } else if (precipMm >= 0.3) {
      precipFactor = 0.45;
      anomalies.push({
        code: 'light_rain_suppression',
        category: 'meteorological',
        severity: 'warning',
        title: 'Light Rain / Drizzle Suppressing Flights',
        metric: `${precipMm.toFixed(1)} mm`,
        impact:
          'Light rain cuts flight density by >50% and keeps foragers within immediate canopy proximity.',
        action:
          'Re-run activity counts after rainfall clears for accurate colony strength measurements.',
      });
    }
  }

  // 5. VPD (Nectar Desiccation) & High RH (Anther Lockout)
  let humidityVpdFactor = 1.0;
  if (vpdKpa != null && Number.isFinite(vpdKpa) && vpdKpa >= 2.5) {
    humidityVpdFactor *= vpdKpa >= 3.2 ? 0.68 : 0.82;
    anomalies.push({
      code: 'vpd_nectar_desiccation',
      category: 'meteorological',
      severity: vpdKpa >= 3.2 ? 'critical' : 'warning',
      title: 'High VPD — Dryland Nectar Desiccation',
      metric: `VPD ${vpdKpa.toFixed(2)} kPa${rhPct != null ? ` (RH ${Math.round(rhPct)}%)` : ''}`,
      impact:
        'Dry evaporative air thickens floral nectar too rapidly for bees to ingest, shrinking afternoon forage value.',
      action:
        'Focus pollination verification on 07:00–10:30 morning flights; provide clean apiary water.',
    });
  }
  if (rhPct != null && Number.isFinite(rhPct) && rhPct >= 85) {
    humidityVpdFactor *= rhPct >= 92 ? 0.72 : 0.86;
    anomalies.push({
      code: 'high_rh_anther_lock',
      category: 'meteorological',
      severity: rhPct >= 92 ? 'warning' : 'advisory',
      title: 'High Humidity — Delayed Pollen Release',
      metric: `RH ${Math.round(rhPct)}%`,
      impact:
        'Anthers delay dehiscence above 85% RH and damp pollen clumps on foragers, reducing pollen return ratio.',
      action:
        'Wait until late morning sunshine drops RH below 80% before diagnosing low pollen collection as queenlessness.',
    });
  }

  // 6. Barometric Pressure Drop (Storm Front Anomaly) & Heavy Overcast
  let barometricFactor = 1.0;
  if (pressureDelta != null && Number.isFinite(pressureDelta) && pressureDelta <= -2.0) {
    barometricFactor = pressureDelta <= -3.5 ? 0.55 : 0.8;
    anomalies.push({
      code: 'barometric_storm_drop',
      category: 'meteorological',
      severity: pressureDelta <= -3.5 ? 'critical' : 'warning',
      title: 'Rapid Barometric Drop — Pre-Storm Return Surge',
      metric: `Δ3h ${pressureDelta.toFixed(1)} hPa`,
      impact:
        'Honeybees sense falling pressure ahead of squalls, causing a brief frantic return spike followed by abrupt grounding and heightened defensiveness.',
      action:
        'Postpone hive inspections (A. m. scutellata defensiveness spikes before storms) and expect temporary entrance bursts.',
    });
  }

  if (cloudPct != null && cloudPct >= 85 && tempC != null && tempC < 20) {
    barometricFactor *= 0.85;
    anomalies.push({
      code: 'overcast_low_radiation',
      category: 'meteorological',
      severity: 'advisory',
      title: 'Dense Cloud Cover Reducing Solar Navigation',
      metric: `Cloud ${Math.round(cloudPct)}% · ${tempC.toFixed(1)}°C`,
      impact:
        'Heavy overcast combined with cool air lowers flight departure rates and shortens outward foraging trips.',
      action: 'Expect lower baseline BPM than sunny days; avoid misclassifying as colony weakness.',
    });
  }

  // 7. Topographic Cold-Air Drainage (from DEM if available)
  if (
    site?.topography?.landform === 'valley_basin' &&
    (site.tempMinTodayC <= 11 || (tempC != null && tempC <= 14))
  ) {
    anomalies.push({
      code: 'cold_air_drainage_basin',
      category: 'topographic',
      severity: 'warning',
      title: 'Valley Cold-Air Drainage Pocket',
      metric: `Elev ${site.topography.elevationM} m · T_min ${site.tempMinTodayC.toFixed(1)}°C`,
      impact:
        'Dense cool air settles overnight in valley basins, delaying morning foraging takeoffs by 1–2 hours.',
      action:
        'Elevate stands off damp ground or shift hives upslope to the mid-slope thermal belt.',
    });
  }

  // 8. Colony Health Gate / IoT Brood Temp / Spray Lockout
  let colonyHealthFactor = clamp(w.colonyHealthMultiplier ?? 1.0, 0.2, 1.0);
  if (w.broodTempC != null && Number.isFinite(w.broodTempC)) {
    if (w.broodTempC < 32.5 || w.broodTempC > 36.8) {
      colonyHealthFactor = Math.min(colonyHealthFactor, 0.65);
      anomalies.push({
        code: 'iot_brood_thermoregulation_anomaly',
        category: 'biological',
        severity: w.broodTempC < 31 || w.broodTempC > 37.5 ? 'critical' : 'warning',
        title: 'IoT Brood Thermoregulation Anomaly',
        metric: `Brood ${w.broodTempC.toFixed(1)}°C (target 34.0–36.0°C)`,
        impact:
          w.broodTempC < 32.5
            ? 'Chilled brood or broodless/queenless collapse reduces workforce available for foraging.'
            : 'Overheating brood forces field foragers back into the hive to collect water and fan.',
        action:
          'Inspect brood nest, queen presence, Varroa load, and roof shading immediately.',
      });
    }
  } else if (colonyHealthFactor < 0.75) {
    anomalies.push({
      code: 'colony_health_gate_degraded',
      category: 'biological',
      severity: colonyHealthFactor < 0.5 ? 'critical' : 'warning',
      title: 'Colony Health Gate Reducing Effective Pollination Reach',
      metric: `Health Factor ${Math.round(colonyHealthFactor * 100)}%`,
      impact:
        'Reduced adult bee population or pest stress shrinks effective foraging coverage below nominal radius.',
      action:
        'Run physical hive inspection & Varroa check before committing hives to pollination quotas.',
    });
  }

  if (w.sprayLockoutActive) {
    anomalies.push({
      code: 'active_pesticide_spray_hazard',
      category: 'pesticide',
      severity: 'critical',
      title: 'Pesticide Spray Hazard Active in Foraging Radius',
      metric: 'Nearby spray event reported',
      impact:
        'Active foragers risk acute neurotoxic knockdown or contaminated pollen return.',
      action:
        'Coordinate with farm managers to halt daytime spraying; provide internal water and confine only with screened ventilation if imminent.',
    });
  }

  const combined =
    daylightFactor *
    thermalFactor *
    windFactor *
    precipFactor *
    humidityVpdFactor *
    barometricFactor *
    colonyHealthFactor;

  const flightEfficiencyPct = Math.round(clamp(combined, 0, 1) * 100);

  // Realistic radius contraction: bees don't fly 2km when efficiency is 0% (grounded) or 20%
  const effectiveRadiusM =
    flightEfficiencyPct <= 5
      ? 0
      : Math.round(nominalRadiusM * (0.2 + 0.8 * Math.sqrt(flightEfficiencyPct / 100)));
  const maxReachRadiusM =
    flightEfficiencyPct <= 5
      ? 0
      : Math.round(maxNominalRadiusM * (0.25 + 0.75 * Math.sqrt(flightEfficiencyPct / 100)));
  const coreZoneRadiusM = effectiveRadiusM === 0 ? 0 : Math.min(effectiveRadiusM, 500);

  let status: RealisticFlightEnvelope['status'] = 'Optimal';
  if (flightEfficiencyPct <= 10 || effectiveRadiusM === 0) {
    status = 'Grounded';
  } else if (flightEfficiencyPct < 45) {
    status = 'Restricted';
  } else if (flightEfficiencyPct < 78 || anomalies.some((a) => a.severity === 'warning' || a.severity === 'critical')) {
    status = 'Constrained';
  }

  const criticalCount = anomalies.filter((a) => a.severity === 'critical').length;
  const warningCount = anomalies.filter((a) => a.severity === 'warning').length;

  const summary =
    status === 'Grounded'
      ? `Flight grounded (${flightEfficiencyPct}% efficiency) — ${anomalies[0]?.title || 'non-foraging conditions'}.`
      : criticalCount > 0 || warningCount > 0
      ? `${status} flight envelope (${flightEfficiencyPct}% · ${(effectiveRadiusM / 1000).toFixed(2)} km effective radius) with ${criticalCount + warningCount} active anomaly alert(s).`
      : `Optimal foraging envelope (${flightEfficiencyPct}% · ${(effectiveRadiusM / 1000).toFixed(2)} km effective radius) with zero active anomalies.`;

  return {
    nominalRadiusM,
    effectiveRadiusM,
    maxReachRadiusM,
    coreZoneRadiusM,
    flightEfficiencyPct,
    status,
    factors: {
      thermal: Number(thermalFactor.toFixed(2)),
      wind: Number(windFactor.toFixed(2)),
      precipitation: Number(precipFactor.toFixed(2)),
      humidityVpd: Number(humidityVpdFactor.toFixed(2)),
      barometric: Number(barometricFactor.toFixed(2)),
      daylight: Number(daylightFactor.toFixed(2)),
      colonyHealth: Number(colonyHealthFactor.toFixed(2)),
    },
    anomalies,
    summary,
  };
}

// =============================================================================
// Field Observation Validation & Anomaly Detection
// =============================================================================

export interface FlightObservationInput {
  hiveLabel: string;
  apiaryName?: string;
  beesPerMinute: number;
  pollenLoads: number;
  exitingPerMinute?: number | null;
  sampleDurationSec?: number;
  targetWindowSec?: number;
  isManualEntry?: boolean;
  behaviorTag: EntranceBehaviorTag;
  flightDistanceM: number;
  flightBearingDeg?: number;
  florageSource?: string;
  weatherSummary?: string;
  weather?: LiveFlightWeatherContext;
  hiveLat?: number | null;
  hiveLng?: number | null;
  notes?: string;
  observedAt?: string;
  /** Optional median recent BPM for the same hive to detect sudden crashes */
  previousBaselineBpm?: number | null;
}

export interface ObservationEvaluation {
  isPlausible: boolean;
  blockingErrors: string[];
  pollenForagingRatioPct: number;
  foragingZone: string;
  activityBand: {
    label: string;
    tone: string;
    guidance: string;
  };
  anomalies: FlightAnomaly[];
  summaryInsight: string;
}

export function evaluateFlightObservation(input: FlightObservationInput): ObservationEvaluation {
  const blockingErrors: string[] = [];
  const anomalies: FlightAnomaly[] = [];

  const bpm = Number(input.beesPerMinute);
  const pollen = Number(input.pollenLoads);
  const exiting =
    input.exitingPerMinute != null && Number.isFinite(Number(input.exitingPerMinute))
      ? Number(input.exitingPerMinute)
      : null;
  const distM = Number(input.flightDistanceM);

  // 1. Hard Physical Plausibility Guardrails (prevent corrupt/impossible logs)
  if (!input.hiveLabel?.trim()) {
    blockingErrors.push('Select or enter a target hive name before saving.');
  }
  if (!Number.isFinite(bpm) || bpm < 0) {
    blockingErrors.push('Returning bees per minute cannot be negative.');
  } else if (bpm > 600) {
    blockingErrors.push(
      `Entering ${bpm} bees/min exceeds realistic single-entrance visual counting limits (>600/min). Verify your count or timer duration.`
    );
  }
  if (!Number.isFinite(pollen) || pollen < 0) {
    blockingErrors.push('Pollen-carrying bees per minute cannot be negative.');
  }
  if (Number.isFinite(bpm) && Number.isFinite(pollen) && pollen > bpm) {
    blockingErrors.push(
      `Impossible observation: pollen loads (${pollen}/min) cannot exceed total returning bees (${bpm}/min).`
    );
  }
  if (!Number.isFinite(distM) || distM < 0 || distM > 6000) {
    blockingErrors.push(
      'Estimated forage distance must be between 0 m and 6,000 m (realistic honeybee maximum).'
    );
  }

  const safeBpm = Math.max(0, Number.isFinite(bpm) ? bpm : 0);
  const safePollen = clamp(Number.isFinite(pollen) ? pollen : 0, 0, safeBpm);
  const pollenForagingRatioPct =
    safeBpm > 0 ? Math.round((safePollen / safeBpm) * 100) : 0;

  const obsDate = input.observedAt ? new Date(input.observedAt) : new Date();
  const localHour = obsDate.getHours() + obsDate.getMinutes() / 60;
  const isNight = localHour < 5.75 || localHour >= 19.25;
  const isAfternoonOrientationWindow = localHour >= 12.5 && localHour <= 16.5;

  const tempC = input.weather?.temperatureC ?? null;
  const windKmh = input.weather?.windKmh ?? null;
  const precipMm = input.weather?.precipMm ?? null;
  const rhPct = input.weather?.relativeHumidityPct ?? null;
  const isOptimalWeather =
    !isNight &&
    (tempC == null || (tempC >= 19 && tempC <= 33)) &&
    (windKmh == null || windKmh < 20) &&
    (precipMm == null || precipMm < 0.2);

  // 2. Behavioral & Biosecurity Anomalies
  if (input.behaviorTag === 'pesticide_trembling' || input.behaviorTag === 'dead_bees_entrance') {
    anomalies.push({
      code: 'pesticide_poisoning_suspect',
      category: 'pesticide',
      severity: 'critical',
      title:
        input.behaviorTag === 'pesticide_trembling'
          ? 'Suspected Acute Pesticide Exposure (Neurotoxic Signs)'
          : 'Abnormal Entrance Mortality Detected',
      metric: `${safeBpm} bees/min · ${input.behaviorTag === 'pesticide_trembling' ? 'Crawling/Trembling' : 'Dead bees pile'}`,
      impact:
        'Trembling/spinning bees or >25 dead workers at the entrance strongly indicate agrochemical spray drift, contaminated water, or acute viral/poisoning event.',
      action:
        'Collect 30–50 sample bees in a clean jar (freeze if testing), document nearby farm sprays, replace water sources, and inspect brood for chilled/abandoned larvae.',
    });
  }

  if (input.behaviorTag === 'robbing_fighting') {
    anomalies.push({
      code: 'robbing_fighting_alert',
      category: 'behavioral',
      severity: 'critical',
      title: 'Active Robbing & Entrance Fighting',
      metric: `${safeBpm} bees/min · PFR ${pollenForagingRatioPct}%`,
      impact:
        'Robbing can destroy a weak colony within hours and rapidly spread Varroa mites and brood disease across the apiary.',
      action:
        'Immediately reduce entrance to 1–2 cm (or drape a damp cloth over the front), seal all hive cracks, and stop open feeding.',
    });
  } else if (safeBpm >= 220 && pollenForagingRatioPct < 10 && input.behaviorTag === 'normal_foraging') {
    anomalies.push({
      code: 'suspected_robbing_or_swarm_surge',
      category: 'behavioral',
      severity: 'warning',
      title: 'Extreme Entrance Traffic with Near-Zero Pollen',
      metric: `${safeBpm} bees/min · Only ${pollenForagingRatioPct}% pollen`,
      impact:
        'Traffic ≥220 bees/min with <10% pollen is rarely normal foraging — commonly indicates robbing frenzy, swarm preparation, or heavy afternoon orientation flight.',
      action:
        'Check for wrestling bees at the landing board (robbing), bees hovering facing the hive (orientation), or queen cells inside (swarming).',
    });
  }

  if (
    input.behaviorTag === 'swarm_absconding' ||
    (exiting != null && exiting >= 80 && exiting > Math.max(10, safeBpm) * 2.2 && pollenForagingRatioPct < 10)
  ) {
    anomalies.push({
      code: 'swarm_absconding_surge',
      category: 'behavioral',
      severity: 'critical',
      title: 'Swarming / Absconding Outflow Anomaly',
      metric: exiting != null ? `Out ${exiting}/min vs In ${safeBpm}/min` : `${safeBpm} bees/min (one-way outflow)`,
      impact:
        'East African A. m. scutellata absconds rapidly under ant/SHB intrusion, heat, or dearth — or casts reproductive swarms when congested.',
      action:
        'Watch nearby tree branches within 30–100 m to bait/capture cluster; check hive for ants, wax moth, empty stores, or capped queen cells.',
    });
  }

  if (
    input.behaviorTag === 'orientation_flight' ||
    (isAfternoonOrientationWindow &&
      safeBpm >= 110 &&
      pollenForagingRatioPct < 8 &&
      input.behaviorTag === 'normal_foraging')
  ) {
    anomalies.push({
      code: 'orientation_flight_notice',
      category: 'behavioral',
      severity: 'advisory',
      title: 'Likely Afternoon Orientation Flight (Not True Foraging Rate)',
      metric: `${safeBpm} bees/min · ${pollenForagingRatioPct}% pollen (${String(obsDate.getHours()).padStart(2, '0')}:00)`,
      impact:
        'Nurse bees taking 15–30 minute orientation loops inflate BPM counts without representing pollination foraging.',
      action:
        'Re-count 45 minutes later or tomorrow morning (09:00–11:00) before using this BPM for pollination contract audits.',
    });
  }

  if (input.behaviorTag === 'bearding_fanning') {
    anomalies.push({
      code: 'bearding_heat_ventilation',
      category: 'behavioral',
      severity: 'warning',
      title: 'Entrance Bearding / Thermal Fanning',
      metric: `${tempC != null ? `${tempC.toFixed(1)}°C · ` : ''}${safeBpm} bees/min`,
      impact:
        'Colony is diverting workers to cool the brood nest or experiencing internal overcrowding.',
      action:
        'Add roof shade, widen upper ventilation / add super space, and verify clean water within 20 m.',
    });
  }

  // 3. Queenless / Brood Break Detection (Low Pollen Foraging Ratio in Good Weather)
  if (
    input.behaviorTag === 'normal_foraging' &&
    isOptimalWeather &&
    safeBpm >= 35 &&
    pollenForagingRatioPct < 12 &&
    (rhPct == null || rhPct < 85) &&
    !isAfternoonOrientationWindow
  ) {
    anomalies.push({
      code: 'low_pollen_ratio_queenless_or_dearth',
      category: 'biological',
      severity: 'warning',
      title: 'Low Pollen Foraging Ratio (<12%) — Brood Break or Pollen Dearth',
      metric: `PFR ${pollenForagingRatioPct}% (${safePollen}/${safeBpm} bees/min)`,
      impact:
        'Healthy brood-rearing colonies typically return 20–45% pollen loads in good morning weather. Persistent <12% PFR signals queenlessness, brood break, or local pollen dearth.',
      action:
        'Inspect central brood frames for eggs/young larvae; if queenright with empty pollen stores, supplement with pollen patty or relocate near flowering flora.',
    });
  }

  // 4. Sudden Traffic Collapse / Zero Flight During Optimal Weather
  if (isOptimalWeather && safeBpm < 8 && input.behaviorTag !== 'pesticide_trembling' && input.behaviorTag !== 'dead_bees_entrance') {
    anomalies.push({
      code: 'unexpected_low_flight_optimal_weather',
      category: 'biological',
      severity: safeBpm === 0 ? 'critical' : 'warning',
      title:
        safeBpm === 0
          ? 'Zero Flight During Optimal Foraging Weather'
          : 'Abnormally Low Flight in Good Weather',
      metric: `${safeBpm} bees/min${tempC != null ? ` at ${tempC.toFixed(1)}°C` : ''}`,
      impact:
        'Under warm, calm daytime weather, <8 bees/min indicates an absconded hive, severe colony collapse, blocked entrance, or acute pesticide kill.',
      action:
        'Check entrance obstruction, knock gently & listen for hum (or run Sound Analysis), and inspect brood box immediately.',
    });
  } else if (
    input.previousBaselineBpm != null &&
    input.previousBaselineBpm >= 45 &&
    isOptimalWeather &&
    safeBpm < input.previousBaselineBpm * 0.4
  ) {
    anomalies.push({
      code: 'sudden_bpm_drop_vs_baseline',
      category: 'biological',
      severity: 'warning',
      title: 'Sudden >60% Activity Drop vs. Hive Baseline',
      metric: `${safeBpm} vs ${Math.round(input.previousBaselineBpm)} baseline bees/min`,
      impact:
        'Sharp traffic decline despite favorable weather often follows a swarm departure, pesticide hit, or bloom end.',
      action:
        'Check surrounding crop bloom and inspect colony population & stores.',
    });
  }

  // 5. Weather / Time-of-Day Mismatch & Data Quality Checks
  if (isNight && safeBpm >= 15) {
    anomalies.push({
      code: 'nighttime_traffic_mismatch',
      category: 'data_quality',
      severity: 'warning',
      title: 'High Flight Logged During Nighttime Hours',
      metric: `${safeBpm} bees/min at ${String(obsDate.getHours()).padStart(2, '0')}:${String(obsDate.getMinutes()).padStart(2, '0')}`,
      impact:
        'Bees do not forage in darkness unless disturbed by artificial lights, predators (honey badger/ants), or an earlier daytime observation is being back-entered.',
      action:
        'Confirm observation time or inspect hive immediately for nocturnal disturbance/ant raid.',
    });
  }
  if (precipMm != null && precipMm >= 2.0 && safeBpm >= 50) {
    anomalies.push({
      code: 'rain_traffic_mismatch',
      category: 'data_quality',
      severity: 'advisory',
      title: 'High Traffic Logged During Heavy Rain',
      metric: `${safeBpm} bees/min · Rain ${precipMm.toFixed(1)} mm`,
      impact:
        'Traffic during rain is usually a sudden returning cloud seeking shelter, or indicates localized dry weather differing from regional forecast.',
      action: 'Add a short field note confirming whether it was dry at the apiary or a pre-rain return rush.',
    });
  }

  if (
    !input.isManualEntry &&
    input.sampleDurationSec != null &&
    input.targetWindowSec != null &&
    input.sampleDurationSec > 0 &&
    input.sampleDurationSec < Math.min(15, input.targetWindowSec) &&
    safeBpm > 0
  ) {
    anomalies.push({
      code: 'short_sample_window',
      category: 'data_quality',
      severity: 'advisory',
      title: `Short Count Window (${input.sampleDurationSec}s of ${input.targetWindowSec}s)`,
      metric: `Scaled from ${input.sampleDurationSec}s`,
      impact:
        'Stopping the timer before 15 seconds can over- or under-estimate bees per minute due to random arrival bursts.',
      action: 'Let the timer complete at least 15s (or full 60s) for a reliable field count.',
    });
  }

  // 6. Energy-Drain Forage Distance Check
  if (distM > 2500) {
    anomalies.push({
      code: 'excessive_forage_distance',
      category: 'biological',
      severity: 'warning',
      title: 'High-Energy-Cost Forage Distance (>2.5 km)',
      metric: `${distM} m (${(distM / 1000).toFixed(2)} km)`,
      impact:
        'Trips beyond 2.5 km consume a large fraction of collected nectar in flight fuel and increase predator/wind attrition.',
      action:
        'Relocate hives closer (<800 m) to primary target bloom or plant perimeter forage corridors.',
    });
  } else if (distM > 1500) {
    anomalies.push({
      code: 'tertiary_forage_distance',
      category: 'biological',
      severity: 'advisory',
      title: 'Extended Tertiary Forage Range (>1.5 km)',
      metric: `${distM} m`,
      impact:
        'Pollination density drops exponentially with distance (Cunningham decay); closer placement improves crop set.',
      action: 'Target ≤500–800 m for high-value pollination contracts.',
    });
  }

  // 7. Context-Aware Activity Band
  let activityBand: ObservationEvaluation['activityBand'];
  if (isNight || input.behaviorTag === 'clustered_grounded') {
    activityBand = {
      label: isNight ? 'Nighttime Rest' : 'Weather / Grounded',
      tone: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
      guidance: isNight
        ? 'Colonies rest at night — log foraging counts during daytime (08:30–16:30).'
        : 'Colony grounded; re-check once temperature, wind, and rain normalize.',
    };
  } else if (
    input.behaviorTag === 'pesticide_trembling' ||
    input.behaviorTag === 'dead_bees_entrance' ||
    input.behaviorTag === 'robbing_fighting' ||
    input.behaviorTag === 'swarm_absconding'
  ) {
    activityBand = {
      label: 'Biosecurity / Urgent Alert',
      tone: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
      guidance: anomalies[0]?.action || 'Immediate physical hive inspection advised.',
    };
  } else if (input.behaviorTag === 'orientation_flight') {
    activityBand = {
      label: 'Orientation Flight',
      tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
      guidance: 'Healthy sign of emerging young workers — do not treat as foraging rate.',
    };
  } else if (safeBpm < 15) {
    activityBand = {
      label: isOptimalWeather ? 'Weak / Investigate' : 'Weather-Suppressed',
      tone: isOptimalWeather
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      guidance: isOptimalWeather
        ? 'Very low traffic in good weather — inspect queen, stores, and entrance.'
        : 'Low count likely caused by weather constraints rather than weak colony.',
    };
  } else if (safeBpm < 55) {
    activityBand = {
      label: 'Baseline Foraging',
      tone: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      guidance: 'Steady maintenance foraging; monitor pollen ratio (target 20–45%).',
    };
  } else if (safeBpm < 120) {
    activityBand = {
      label: 'Healthy Active Flow',
      tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      guidance: 'Strong brood-rearing and active pollination coverage.',
    };
  } else if (safeBpm < 220) {
    activityBand = {
      label: 'Strong Nectar Flow',
      tone: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
      guidance: 'Heavy foraging surge — ensure adequate super space so brood nest stays open.',
    };
  } else {
    activityBand = {
      label: pollenForagingRatioPct >= 15 ? 'Peak Flow Surge' : 'Extreme Surge (Verify)',
      tone:
        pollenForagingRatioPct >= 15
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
          : 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
      guidance:
        pollenForagingRatioPct >= 15
          ? 'Peak nectar & pollen mobilization.'
          : 'Verify peak flow vs. robbing frenzy or orientation cloud.',
    };
  }

  const foragingZone =
    safeBpm === 0 && (isNight || input.behaviorTag === 'clustered_grounded')
      ? 'grounded'
      : getForagingZone(distM);

  const anomalyTags = anomalies.map((a) => `${a.severity.toUpperCase()}: ${a.title}`);
  const summaryInsight =
    anomalyTags.length > 0
      ? `${activityBand.label} (${safeBpm} bpm, ${pollenForagingRatioPct}% pollen) · ${anomalyTags.join(' | ')}`
      : `${activityBand.label} (${safeBpm} bpm, ${pollenForagingRatioPct}% pollen, ${foragingZone} zone ${distM}m) · No anomalies detected.`;

  return {
    isPlausible: blockingErrors.length === 0,
    blockingErrors,
    pollenForagingRatioPct,
    foragingZone,
    activityBand,
    anomalies,
    summaryInsight,
  };
}

// =============================================================================
// Reliable Observation Persistence (Supabase + Schema Fallback + Local Sync)
// =============================================================================

export interface SavedFlightObservation {
  id: string;
  device_id: string;
  hive_label: string;
  observed_at: string;
  bees_per_minute: number;
  pollen_loads: number;
  exiting_per_minute?: number | null;
  behavior_tag?: EntranceBehaviorTag;
  weather: string | null;
  florage_source: string | null;
  flight_distance_m: number | null;
  flight_bearing_deg?: number | null;
  foraging_zone?: string | null;
  hive_lat?: number | null;
  hive_lng?: number | null;
  notes: string | null;
  ai_insights: string | null;
  anomalies?: FlightAnomaly[];
  syncStatus?: 'synced' | 'synced_core' | 'local_only';
}

const LOCAL_OBS_KEY_PREFIX = 'beeyield_flight_observations_v2_';
export const FLIGHT_OBS_UPDATED_EVENT = 'beeyield:flight-observation-saved';

function readLocalObservations(deviceId: string): SavedFlightObservation[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_OBS_KEY_PREFIX}${deviceId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalObservations(deviceId: string, list: SavedFlightObservation[]) {
  try {
    localStorage.setItem(`${LOCAL_OBS_KEY_PREFIX}${deviceId}`, JSON.stringify(list.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadFlightObservations(
  deviceId: string,
  limit = 40
): Promise<SavedFlightObservation[]> {
  const local = readLocalObservations(deviceId);
  try {
    const { data, error } = await supabase
      .from('bee_flight_logs')
      .select('*')
      .eq('device_id', deviceId)
      .order('observed_at', { ascending: false })
      .limit(limit);

    if (error || !Array.isArray(data)) {
      return local.slice(0, limit);
    }

    const remoteMap = new Map<string, SavedFlightObservation>();
    for (const row of data as any[]) {
      remoteMap.set(row.id, {
        id: row.id,
        device_id: row.device_id,
        hive_label: row.hive_label || 'Hive',
        observed_at: row.observed_at || row.created_at || new Date().toISOString(),
        bees_per_minute: Number(row.bees_per_minute ?? 0),
        pollen_loads: Number(row.pollen_loads ?? 0),
        weather: row.weather ?? null,
        florage_source: row.florage_source ?? null,
        flight_distance_m: row.flight_distance_m != null ? Number(row.flight_distance_m) : null,
        flight_bearing_deg: row.flight_bearing_deg != null ? Number(row.flight_bearing_deg) : null,
        foraging_zone: row.foraging_zone ?? getForagingZone(row.flight_distance_m),
        hive_lat: row.hive_lat != null ? Number(row.hive_lat) : null,
        hive_lng: row.hive_lng != null ? Number(row.hive_lng) : null,
        notes: row.notes ?? null,
        ai_insights: row.ai_insights ?? null,
        syncStatus: 'synced',
      });
    }

    // Merge local-only records (and preserve rich client fields like behavior_tag/anomalies)
    const merged: SavedFlightObservation[] = [];
    for (const l of local) {
      const existing = remoteMap.get(l.id);
      if (existing) {
        merged.push({
          ...existing,
          behavior_tag: l.behavior_tag,
          exiting_per_minute: l.exiting_per_minute,
          anomalies: l.anomalies,
          hive_lat: existing.hive_lat ?? l.hive_lat,
          hive_lng: existing.hive_lng ?? l.hive_lng,
          flight_bearing_deg: existing.flight_bearing_deg ?? l.flight_bearing_deg,
        });
        remoteMap.delete(l.id);
      } else if (l.syncStatus === 'local_only') {
        merged.push(l);
      }
    }
    for (const r of remoteMap.values()) {
      merged.push(r);
    }

    merged.sort(
      (a, b) => new Date(b.observed_at).getTime() - new Date(a.observed_at).getTime()
    );
    return merged.slice(0, limit);
  } catch {
    return local.slice(0, limit);
  }
}

export async function persistFlightObservation(params: {
  deviceId: string;
  input: FlightObservationInput;
  evaluation: ObservationEvaluation;
}): Promise<{ record: SavedFlightObservation; errorMessage?: string }> {
  const { deviceId, input, evaluation } = params;
  const observedAt = input.observedAt || new Date().toISOString();
  const hasCoords =
    input.hiveLat != null &&
    input.hiveLng != null &&
    Number.isFinite(input.hiveLat) &&
    Number.isFinite(input.hiveLng) &&
    !(input.hiveLat === 0 && input.hiveLng === 0);

  const bearing = Number.isFinite(input.flightBearingDeg)
    ? ((Number(input.flightBearingDeg) % 360) + 360) % 360
    : 90;

  const flightPath = hasCoords
    ? [
        { lat: input.hiveLat!, lng: input.hiveLng! },
        projectPoint({ lat: input.hiveLat!, lng: input.hiveLng! }, bearing, Math.max(50, input.flightDistanceM)),
      ]
    : null;

  const behaviorMeta = ENTRANCE_BEHAVIOR_OPTIONS.find((b) => b.id === input.behaviorTag);
  const structuredNotes = [
    input.notes?.trim() || '',
    `[Behavior: ${behaviorMeta?.shortLabel || input.behaviorTag}]`,
    input.exitingPerMinute != null ? `[Exiting: ${input.exitingPerMinute}/min]` : '',
    input.sampleDurationSec ? `[Sample: ${input.sampleDurationSec}s]` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const corePayload = {
    device_id: deviceId,
    hive_label: input.hiveLabel.trim(),
    observed_at: observedAt,
    bees_per_minute: Math.round(input.beesPerMinute),
    pollen_loads: Math.min(Math.round(input.pollenLoads), Math.round(input.beesPerMinute)),
    weather: input.weatherSummary?.trim() || null,
    florage_source: input.florageSource?.trim() || null,
    flight_distance_m: Math.round(input.flightDistanceM),
    notes: structuredNotes || null,
    ai_insights: evaluation.summaryInsight,
  };

  const extendedPayload = {
    ...corePayload,
    ...(hasCoords ? { hive_lat: input.hiveLat, hive_lng: input.hiveLng } : {}),
    flight_bearing_deg: Math.round(bearing),
    flight_path: flightPath,
    foraging_zone: evaluation.foragingZone,
  };

  let savedId = `local-${Date.now()}`;
  let syncStatus: SavedFlightObservation['syncStatus'] = 'local_only';
  let errorMessage: string | undefined;

  try {
    const firstTry = await supabase
      .from('bee_flight_logs')
      .insert(extendedPayload as any)
      .select('id')
      .single();

    if (!firstTry.error && firstTry.data?.id) {
      savedId = firstTry.data.id;
      syncStatus = 'synced';
    } else {
      // Retry with guaranteed base columns in case optional migration columns are absent
      const fallbackTry = await supabase
        .from('bee_flight_logs')
        .insert(corePayload as any)
        .select('id')
        .single();

      if (!fallbackTry.error && fallbackTry.data?.id) {
        savedId = fallbackTry.data.id;
        syncStatus = 'synced_core';
      } else {
        errorMessage = fallbackTry.error?.message || firstTry.error?.message;
      }
    }
  } catch (err: any) {
    errorMessage = err?.message || 'Offline — saved locally on this device.';
  }

  const record: SavedFlightObservation = {
    id: savedId,
    device_id: deviceId,
    hive_label: corePayload.hive_label,
    observed_at: observedAt,
    bees_per_minute: corePayload.bees_per_minute,
    pollen_loads: corePayload.pollen_loads,
    exiting_per_minute: input.exitingPerMinute ?? null,
    behavior_tag: input.behaviorTag,
    weather: corePayload.weather,
    florage_source: corePayload.florage_source,
    flight_distance_m: corePayload.flight_distance_m,
    flight_bearing_deg: Math.round(bearing),
    foraging_zone: evaluation.foragingZone,
    hive_lat: hasCoords ? input.hiveLat : null,
    hive_lng: hasCoords ? input.hiveLng : null,
    notes: corePayload.notes,
    ai_insights: corePayload.ai_insights,
    anomalies: evaluation.anomalies,
    syncStatus,
  };

  const existingLocal = readLocalObservations(deviceId).filter((r) => r.id !== record.id);
  writeLocalObservations(deviceId, [record, ...existingLocal]);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FLIGHT_OBS_UPDATED_EVENT, { detail: record }));
  }

  return { record, errorMessage };
}

/**
 * Deletes an observation cleanly from both Supabase (when remote) and localStorage,
 * then broadcasts an update so Flight Map and Activity Tracker refresh immediately.
 */
export async function deleteFlightObservation(
  deviceId: string,
  observationId: string
): Promise<{ ok: boolean; errorMessage?: string }> {
  let errorMessage: string | undefined;

  if (observationId && !observationId.startsWith('local-')) {
    try {
      const { error } = await supabase
        .from('bee_flight_logs')
        .delete()
        .eq('id', observationId);
      if (error) {
        errorMessage = error.message;
      }
    } catch (err: any) {
      errorMessage = err?.message || 'Could not reach database';
    }
  }

  const remaining = readLocalObservations(deviceId).filter((r) => r.id !== observationId);
  writeLocalObservations(deviceId, remaining);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FLIGHT_OBS_UPDATED_EVENT, { detail: { deletedId: observationId } }));
  }

  return { ok: !errorMessage, errorMessage };
}

// =============================================================================
// Plain-Language Client Benefit & Action Translator
// =============================================================================

export interface ClientFlightBrief {
  headline: string;
  subheadline: string;
  verdictTone: 'emerald' | 'amber' | 'orange' | 'red' | 'slate';
  doToday: string[];
  avoidToday: string[];
  beekeeperBenefit: string;
  farmerBenefit: string;
  buyerProofBenefit: string;
  estimatedCoverageAcres: number;
}

export function buildClientFlightBrief(
  envelope: RealisticFlightEnvelope,
  observations: SavedFlightObservation[]
): ClientFlightBrief {
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const recentObs = observations.filter(
    (o) => new Date(o.observed_at).getTime() >= cutoff24h
  );
  const obsCritical = recentObs.flatMap((o) => o.anomalies || []).filter((a) => a.severity === 'critical');
  const envCritical = envelope.anomalies.filter((a) => a.severity === 'critical');
  const isNight = envelope.anomalies.some((a) => a.code === 'nighttime_no_foraging');
  const hasSpray = envelope.anomalies.some((a) => a.code === 'active_pesticide_spray_hazard');
  const hasRain = envelope.anomalies.some((a) => a.code === 'rain_grounding' || a.code === 'light_rain_suppression');
  const hasHeat = envelope.anomalies.some((a) => a.code === 'extreme_heat_water_diversion' || a.code === 'heatwave_stress');
  const hasWind = envelope.anomalies.some((a) => a.code === 'wind_shear_grounding' || a.code === 'moderate_wind_drag');
  const hasStorm = envelope.anomalies.some((a) => a.code === 'barometric_storm_drop');

  // Effective area in acres: pi * r^2 / 4046.86
  const estimatedCoverageAcres =
    envelope.effectiveRadiusM > 0
      ? Math.round((Math.PI * envelope.effectiveRadiusM * envelope.effectiveRadiusM) / 4046.86)
      : 0;

  let headline = 'Strong Pollination Window — Bees Working Full Range';
  let subheadline = `Colonies can actively pollinate up to ${(envelope.effectiveRadiusM / 1000).toFixed(2)} km (~${estimatedCoverageAcres.toLocaleString()} acres) right now.`;
  let verdictTone: ClientFlightBrief['verdictTone'] = 'emerald';

  if (hasSpray || obsCritical.length > 0) {
    headline = 'Urgent Field Action Needed — Protect Colonies Now';
    subheadline = hasSpray
      ? 'Nearby pesticide spraying is flagged inside the foraging zone.'
      : obsCritical[0]?.title || 'A critical entrance anomaly was logged in the last 24 hours.';
    verdictTone = 'red';
  } else if (isNight) {
    headline = 'Nighttime Rest — Zero Flight Until Sunrise';
    subheadline = 'Bees are safely inside the hive. This is the safest window for orchard spraying or moving hives.';
    verdictTone = 'slate';
  } else if (envelope.status === 'Grounded' || envCritical.length > 0) {
    headline = 'Bees Grounded by Weather — Hold Inspections & Audits';
    subheadline = envCritical[0]?.title || 'Current weather prevents safe flight; counts taken now will look artificially low.';
    verdictTone = 'red';
  } else if (envelope.status === 'Restricted') {
    headline = 'Short-Range Flight Only — Weather Stress Limiting Bees';
    subheadline = `Flight range contracted to ${(envelope.effectiveRadiusM / 1000).toFixed(2)} km (${envelope.flightEfficiencyPct}% efficiency). Only crops near hives are getting regular visits.`;
    verdictTone = 'orange';
  } else if (envelope.status === 'Constrained') {
    headline = 'Moderate Flight — Watch Weather & Midday Stress';
    subheadline = `Bees are flying at ${envelope.flightEfficiencyPct}% efficiency (${(envelope.effectiveRadiusM / 1000).toFixed(2)} km radius), with ${envelope.anomalies.length} condition(s) to monitor.`;
    verdictTone = 'amber';
  }

  const doToday: string[] = [];
  const avoidToday: string[] = [];

  if (hasSpray) {
    doToday.push('Contact neighboring farms immediately to halt daytime spraying until dusk.');
    avoidToday.push('Do not move bees into freshly sprayed blocks or open hives during drift.');
  }
  if (obsCritical.length > 0) {
    doToday.push(obsCritical[0].action);
  }
  if (isNight) {
    doToday.push('Use tonight for any needed hive relocation, entrance reduction, or safe orchard spraying.');
    avoidToday.push('Do not log nighttime entrance counts as "weak colony" activity.');
  } else if (envelope.status === 'Optimal') {
    doToday.push('Best time to run a quick 60-second entrance count (target ≥55 bees/min & 20–45% pollen).');
    doToday.push('Check strong hives for honey super space if nectar flow is active.');
    avoidToday.push('Do not spray crops while honeybees are actively foraging in the canopy.');
  } else {
    if (hasHeat) {
      doToday.push('Refill shaded water troughs with floating sticks/stones within 20 m of hives.');
      avoidToday.push('Avoid opening hives during peak midday heat (>35°C) to prevent comb melt.');
    }
    if (hasWind || hasStorm) {
      doToday.push('Check hive lids/weights and keep entrances sheltered from gusts.');
      avoidToday.push('Postpone brood inspections — A. m. scutellata becomes defensive before storms and in high wind.');
    }
    if (hasRain) {
      doToday.push('Wait for rain to clear and leaves to dry before counting hive traffic.');
      avoidToday.push('Do not mistake rain-grounded hives for colony collapse.');
    }
  }

  if (doToday.length === 0) {
    doToday.push('Log one quick 15s–60s entrance count today to build your hive’s normal baseline.');
  }
  if (avoidToday.length === 0) {
    avoidToday.push('Never stand directly in front of the hive entrance while counting — stand to the side.');
  }

  const beekeeperBenefit =
    obsCritical.length > 0 || envCritical.length > 0
      ? 'Saves colonies from silent losses (robbing, absconding, heat stress, or spray kills) by flagging problems days before a full frame inspection.'
      : 'Prevents unnecessary hive openings (reducing sting/absconding stress) and spots queenlessness early when pollen return drops below 12%.';

  const farmerBenefit =
    envelope.effectiveRadiusM > 0
      ? `Shows true crop coverage right now (${(envelope.effectiveRadiusM / 1000).toFixed(2)} km radius ≈ ${estimatedCoverageAcres.toLocaleString()} acres) so you know if bees are actually reaching your blossoms and when it is safe to spray.`
      : 'Protects pollinators and crop yield by clearly showing when bees are grounded (safe spray/maintenance window) vs. actively pollinating.';

  const avgRecentBpm =
    observations.length > 0
      ? Math.round(
          observations.slice(0, 10).reduce((s, o) => s + o.bees_per_minute, 0) /
            Math.min(10, observations.length)
        )
      : null;

  const buyerProofBenefit =
    observations.length > 0
      ? `${observations.length} timestamped, weather-verified field observation(s) logged (avg ${avgRecentBpm} bees/min) — ready as transparent proof of pollination strength for farm contracts & buyers.`
      : 'Each verified entrance count builds a timestamped, GPS- & weather-backed audit trail proving colony strength to pollination clients and honey buyers.';

  return {
    headline,
    subheadline,
    verdictTone,
    doToday: doToday.slice(0, 3),
    avoidToday: avoidToday.slice(0, 2),
    beekeeperBenefit,
    farmerBenefit,
    buyerProofBenefit,
    estimatedCoverageAcres,
  };
}

/**
 * Fetches live Open-Meteo current conditions including temperature, RH, VPD,
 * wind, gusts, precipitation, cloud cover, and 3-hour barometric pressure delta.
 */
export async function fetchLiveFlightWeather(
  latitude: number,
  longitude: number
): Promise<LiveFlightWeatherContext & { summaryText: string }> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(latitude.toFixed(5))}` +
    `&longitude=${encodeURIComponent(longitude.toFixed(5))}` +
    `&current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,surface_pressure,wind_speed_10m,wind_gusts_10m,weather_code` +
    `&hourly=surface_pressure,uv_index&past_hours=4&forecast_hours=2&timezone=auto`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather API error (${res.status})`);
  const json = await res.json();
  const cur = json?.current || {};

  const tempC = Number.isFinite(Number(cur.temperature_2m)) ? Number(cur.temperature_2m) : null;
  const rhPct = Number.isFinite(Number(cur.relative_humidity_2m)) ? Number(cur.relative_humidity_2m) : null;
  const windKmh = Number.isFinite(Number(cur.wind_speed_10m)) ? Number(cur.wind_speed_10m) : null;
  const gustsKmh = Number.isFinite(Number(cur.wind_gusts_10m)) ? Number(cur.wind_gusts_10m) : null;
  const precipMm = Number.isFinite(Number(cur.precipitation)) ? Number(cur.precipitation) : 0;
  const cloudPct = Number.isFinite(Number(cur.cloud_cover)) ? Number(cur.cloud_cover) : null;
  const pressureHpa = Number.isFinite(Number(cur.surface_pressure)) ? Number(cur.surface_pressure) : null;

  // Compute 3-hour barometric delta from hourly surface_pressure array
  const pressures: number[] = Array.isArray(json?.hourly?.surface_pressure)
    ? json.hourly.surface_pressure.map(Number).filter(Number.isFinite)
    : [];
  const pressureDelta3hHpa =
    pressures.length >= 4 && pressureHpa != null
      ? Number((pressureHpa - pressures[Math.max(0, pressures.length - 5)]).toFixed(1))
      : null;

  const uvs: number[] = Array.isArray(json?.hourly?.uv_index)
    ? json.hourly.uv_index.map(Number).filter(Number.isFinite)
    : [];
  const uvIndex = uvs.length > 0 ? uvs[uvs.length - 1] : null;

  const vpdKpa = tempC != null && rhPct != null ? computeVpdKpa(tempC, rhPct) : null;
  const code = Number(cur.weather_code ?? 0);
  const condition =
    code >= 95
      ? 'Thunderstorm'
      : code >= 61
      ? 'Rain'
      : code >= 51
      ? 'Drizzle'
      : code >= 45
      ? 'Fog'
      : code >= 2
      ? 'Cloudy'
      : code === 1
      ? 'Partly Clear'
      : 'Clear';

  const parts = [
    condition,
    tempC != null ? `${Math.round(tempC)}°C` : null,
    windKmh != null ? `Wind ${Math.round(windKmh)} km/h` : null,
    rhPct != null ? `RH ${Math.round(rhPct)}%` : null,
    precipMm > 0 ? `Rain ${precipMm.toFixed(1)}mm` : null,
  ].filter(Boolean);

  return {
    temperatureC: tempC,
    relativeHumidityPct: rhPct,
    vpdKpa,
    windKmh,
    windGustsKmh: gustsKmh,
    precipMm,
    cloudPct,
    pressureHpa,
    pressureDelta3hHpa,
    uvIndex,
    condition,
    summaryText: parts.join(', '),
  };
}
