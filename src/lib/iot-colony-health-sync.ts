/**
 * BeeYield IoT Colony Health Sync & Strict "No IoT, No Data" Gate
 *
 * Core biological & telemetry rules:
 * 1. Healthy bees = healthy colonies = effective pollination force (Hives/Acre & FPA).
 * 2. Strict No-IoT, No-Data policy: if zero IoT devices are connected or zero real
 *    sensor readings exist for those devices, ALL live telemetry fields return null
 *    and hiveUnits is empty ([]). Never fabricate synthetic colony health or readings.
 */

import {
  beeyieldService,
  type Hive,
  type IoTDevice,
  type SensorReading,
} from "@/services/beeyieldService";
import type { HiveUnit } from "@/lib/pollinationCalculations";

export interface SyncedDeviceHealth {
  deviceId: string;
  deviceCode: string;
  hiveId: string | null;
  status: string;
  lastReadingAt: string | null;
  temperatureC: number | null;
  humidityPct: number | null;
  weightKg: number | null;
  batteryPct: number | null;
  signalDbm: number | null;
  colonyHealthScore: number | null; // 0..100 derived strictly from real readings
  healthTier: "optimal" | "watch" | "stressed" | "no_data";
}

export interface IoTColonyHealthSummary {
  /** True ONLY when >=1 IoT device is connected AND has >=1 real sensor reading */
  hasConnectedIoT: boolean;
  /** Number of registered IoT devices */
  registeredDeviceCount: number;
  /** Number of devices with real telemetry readings */
  connectedDeviceCount: number;
  /** Mean colony health score (0..100) across connected IoT devices, or null if no IoT */
  meanColonyHealthPct: number | null;
  /** Biophysical pollination force multiplier (0.35..1.10), or null if no IoT */
  colonyHealthMultiplier: number | null;
  /** Live averages strictly from real sensor readings, or null when no IoT data */
  avgBroodTempC: number | null;
  avgHumidityPct: number | null;
  avgWeightKg: number | null;
  avgBatteryPct: number | null;
  /** Latest reading timestamp across connected devices, or null */
  lastSyncedAt: string | null;
  /** Per-device health breakdown */
  devices: SyncedDeviceHealth[];
  /** Real IoT-verified HiveUnit array for Hives-per-Acre / FPA calculations ([] if no IoT) */
  hiveUnits: HiveUnit[];
  statusLabel: string;
  statusMessage: string;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function extractNumericMetric(reading: SensorReading, keys: string[]): number | null {
  const flat = reading as unknown as Record<string, unknown>;
  const nested = (reading.readings || {}) as unknown as Record<string, unknown>;
  for (const key of keys) {
    const v1 = flat[key];
    if (typeof v1 === "number" && Number.isFinite(v1)) return v1;
    const v2 = nested[key];
    if (typeof v2 === "number" && Number.isFinite(v2)) return v2;
  }
  return null;
}

function scoreSingleReadingHealth(reading: SensorReading): number | null {
  const scores: number[] = [];

  // 1. Brood nest thermoregulation (Meikle et al. 2016: healthy brood core 33.5–36.0°C)
  const t = extractNumericMetric(reading, ["temperature", "brood_temp", "internal_temp", "temp_c"]);
  if (t !== null) {
    if (t >= 33.5 && t <= 36.2) scores.push(100);
    else if (t >= 31.0 && t <= 37.5) scores.push(80);
    else if (t >= 27.0 && t <= 39.0) scores.push(60);
    else scores.push(38);
  }

  // 2. In-hive relative humidity (optimal 45–68% RH for brood & nectar ripening)
  const rh = extractNumericMetric(reading, ["humidity", "internal_humidity", "humidity_pct"]);
  if (rh !== null) {
    if (rh >= 45 && rh <= 68) scores.push(100);
    else if (rh >= 35 && rh <= 78) scores.push(82);
    else scores.push(55);
  }

  // 3. Colony biomass / hive weight (kg) when load cell is present
  const w = extractNumericMetric(reading, ["weight", "weight_kg", "hive_weight"]);
  if (w !== null && w > 0) {
    if (w >= 22) scores.push(100);
    else if (w >= 16) scores.push(84);
    else if (w >= 11) scores.push(66);
    else scores.push(45);
  }

  if (scores.length === 0) return null;
  return Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length);
}

/**
 * Pure deterministic summary from real IoT devices and sensor readings.
 * Enforces strict "No IoT, No Data": returns null metrics and empty hiveUnits
 * whenever no connected IoT devices with real telemetry exist.
 */
export function summarizeIoTColonyHealth(
  devices: IoTDevice[],
  readings: SensorReading[],
  defaultFramesPerHive = 8,
  hives: Hive[] = [],
): IoTColonyHealthSummary {
  const safeDevices = Array.isArray(devices) ? devices : [];
  const safeReadings = Array.isArray(readings) ? readings : [];
  const hiveById = new Map<string, Hive>();
  for (const h of Array.isArray(hives) ? hives : []) {
    if (h?.id) hiveById.set(h.id, h);
  }

  if (safeDevices.length === 0) {
    return {
      hasConnectedIoT: false,
      registeredDeviceCount: 0,
      connectedDeviceCount: 0,
      meanColonyHealthPct: null,
      colonyHealthMultiplier: null,
      avgBroodTempC: null,
      avgHumidityPct: null,
      avgWeightKg: null,
      avgBatteryPct: null,
      lastSyncedAt: null,
      devices: [],
      hiveUnits: [],
      statusLabel: "No IoT Device Connected",
      statusMessage:
        "No IoT device is connected. Connect an ApiSense or PLIP hive sensor to stream live colony health and Hives-per-Acre telemetry.",
    };
  }

  // Index latest reading per device_id
  const latestByDevice = new Map<string, SensorReading>();
  for (const r of safeReadings) {
    if (!r?.device_id) continue;
    const prev = latestByDevice.get(r.device_id);
    if (!prev || new Date(r.timestamp).getTime() > new Date(prev.timestamp).getTime()) {
      latestByDevice.set(r.device_id, r);
    }
  }

  const syncedDevices: SyncedDeviceHealth[] = safeDevices.map((d) => {
    const latest = latestByDevice.get(d.id) || null;
    const score = latest ? scoreSingleReadingHealth(latest) : null;
    const healthTier: SyncedDeviceHealth["healthTier"] =
      score === null
        ? "no_data"
        : score >= 82
          ? "optimal"
          : score >= 65
            ? "watch"
            : "stressed";
    const tempVal = latest
      ? extractNumericMetric(latest, ["temperature", "brood_temp", "internal_temp", "temp_c"])
      : null;
    const rhVal = latest
      ? extractNumericMetric(latest, ["humidity", "internal_humidity", "humidity_pct"])
      : null;
    const weightVal = latest
      ? extractNumericMetric(latest, ["weight", "weight_kg", "hive_weight"])
      : null;
    const battVal = latest
      ? extractNumericMetric(latest, ["battery_level", "battery_pct"])
      : typeof d.battery_level === "number" && Number.isFinite(d.battery_level)
        ? d.battery_level
        : null;
    const sigVal = latest
      ? extractNumericMetric(latest, ["signal_strength", "signal_dbm"])
      : typeof d.signal_strength === "number"
        ? d.signal_strength
        : typeof d.signal_dbm === "number"
          ? d.signal_dbm
          : null;

    return {
      deviceId: d.id,
      deviceCode: d.device_code || d.id.slice(0, 8),
      hiveId: d.hive_id ?? null,
      status: d.status || "inactive",
      lastReadingAt: latest?.timestamp ?? d.last_ping ?? null,
      temperatureC: tempVal !== null ? Number(tempVal.toFixed(1)) : null,
      humidityPct: rhVal !== null ? Math.round(rhVal) : null,
      weightKg: weightVal !== null ? Number(weightVal.toFixed(1)) : null,
      batteryPct: battVal !== null ? Math.round(battVal) : null,
      signalDbm: sigVal !== null ? Math.round(sigVal) : null,
      colonyHealthScore: score,
      healthTier,
    };
  });

  const withData = syncedDevices.filter((d) => d.colonyHealthScore !== null);

  if (withData.length === 0) {
    return {
      hasConnectedIoT: false,
      registeredDeviceCount: safeDevices.length,
      connectedDeviceCount: 0,
      meanColonyHealthPct: null,
      colonyHealthMultiplier: null,
      avgBroodTempC: null,
      avgHumidityPct: null,
      avgWeightKg: null,
      avgBatteryPct: null,
      lastSyncedAt: null,
      devices: syncedDevices,
      hiveUnits: [],
      statusLabel: "Awaiting IoT Telemetry",
      statusMessage: `${safeDevices.length} IoT device(s) registered, but no live sensor readings have been received yet. No telemetry data is available.`,
    };
  }

  const avgOf = (vals: Array<number | null>): number | null => {
    const valid = vals.filter((v): v is number => v !== null && Number.isFinite(v));
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  };

  const meanHealth = Math.round(avgOf(withData.map((d) => d.colonyHealthScore)) ?? 0);
  // Healthy colonies (>=90%) deliver 1.0–1.08x effective foraging force; stressed colonies scale down proportionally
  const healthMultiplier = Number(
    clamp(meanHealth >= 90 ? 1.0 + ((meanHealth - 90) / 10) * 0.08 : meanHealth / 90, 0.35, 1.08).toFixed(2),
  );

  const avgTemp = avgOf(withData.map((d) => d.temperatureC));
  const avgRh = avgOf(withData.map((d) => d.humidityPct));
  const avgWeight = avgOf(withData.map((d) => d.weightKg));
  const avgBatt = avgOf(withData.map((d) => d.batteryPct));

  const latestTimestamps = withData
    .map((d) => d.lastReadingAt)
    .filter((t): t is string => Boolean(t))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

  const hiveUnits: HiveUnit[] = withData.map((d) => {
    const score = d.colonyHealthScore ?? 0;
    const linkedHive = d.hiveId ? hiveById.get(d.hiveId) : undefined;
    const boxCapacity = Math.max(8, Number((linkedHive as { frame_count?: number } | undefined)?.frame_count) || 10);
    const beeFrames = Math.min(boxCapacity, Math.max(4, defaultFramesPerHive));
    const broodFrames = Math.min(beeFrames, Math.max(1, Math.round(beeFrames * (score >= 82 ? 0.55 : score >= 65 ? 0.42 : 0.28))));
    const foodFrames = Math.min(Math.max(0, boxCapacity - broodFrames), Math.max(1, Math.round(boxCapacity * 0.2)));
    const emptyFrames = Math.max(0, boxCapacity - Math.min(boxCapacity, beeFrames + Math.max(0, foodFrames - (beeFrames - broodFrames))));

    return {
      hiveId: d.hiveId || d.deviceId,
      hiveName:
        (linkedHive as { hive_code?: string; name?: string } | undefined)?.hive_code ||
        (linkedHive as { hive_code?: string; name?: string } | undefined)?.name ||
        d.deviceCode,
      boxCapacityFrames: boxCapacity,
      frameCount: beeFrames,
      broodFrames,
      foodFrames,
      emptyFrames,
      isStrong: score >= 82 && beeFrames >= 8,
      isLarge: (d.weightKg ?? 0) >= 24 || boxCapacity >= 10,
      healthScore: score,
      iotSynced: true,
    };
  });

  return {
    hasConnectedIoT: true,
    registeredDeviceCount: safeDevices.length,
    connectedDeviceCount: withData.length,
    meanColonyHealthPct: meanHealth,
    colonyHealthMultiplier: healthMultiplier,
    avgBroodTempC: avgTemp !== null ? Number(avgTemp.toFixed(1)) : null,
    avgHumidityPct: avgRh !== null ? Math.round(avgRh) : null,
    avgWeightKg: avgWeight !== null ? Number(avgWeight.toFixed(1)) : null,
    avgBatteryPct: avgBatt !== null ? Math.round(avgBatt) : null,
    lastSyncedAt: latestTimestamps[0] ?? null,
    devices: syncedDevices,
    hiveUnits,
    statusLabel:
      meanHealth >= 82
        ? "IoT Synced · Healthy Colonies"
        : meanHealth >= 65
          ? "IoT Synced · Moderate Colony Health"
          : "IoT Synced · Colony Stress Detected",
    statusMessage: `Synced with ${withData.length} live IoT hive sensor(s). Healthy bees drive ${Math.round(healthMultiplier * 100)}% effective Hives-per-Acre pollination strength.`,
  };
}

/**
 * Fetches live user IoT devices and sensor readings from Supabase via beeyieldService.
 * Returns a strict No-IoT, No-Data summary if offline, unauthenticated, or no devices exist.
 */
export async function fetchLiveIoTColonyHealth(
  defaultFramesPerHive = 8,
): Promise<IoTColonyHealthSummary> {
  try {
    const [devices, readings, hives] = await Promise.all([
      beeyieldService.getDevices(),
      beeyieldService.getSensorReadings(undefined, 48),
      beeyieldService.getHives().catch(() => [] as Hive[]),
    ]);
    return summarizeIoTColonyHealth(devices || [], readings || [], defaultFramesPerHive, hives || []);
  } catch {
    return summarizeIoTColonyHealth([], [], defaultFramesPerHive, []);
  }
}
