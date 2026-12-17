import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  X,
  TrendingUp,
  Save,
  Trash2,
  Calendar,
  Cpu,
  Thermometer,
  Droplets,
  Gauge,
  Scale,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  Clock,
  Info,
  AlertCircle,
  AlertTriangle,
  MapPin,
  Boxes,
  Wifi,
  WifiOff,
  BatteryCharging,
  Battery,
  Search,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Package,
  History,
  Calculator,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Bug,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import { useAuth } from "@/hooks/use-auth";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import { downloadCSV, downloadPDF, type ExportPayload } from "@/lib/harvest-export";
import { streamBeeGpt } from "@/lib/beegpt-stream";
import {
  computeRealisticHarvestProjection,
  FRAME_TYPES,
  CROP_OPTIONS,
  REGION_RESERVE_KG,
  type CalculationMode,
  type SeverityLevel,
  type PestPressureLevel,
} from "@/lib/realisticHarvestModel";
import { normalizeApiaryName, CANONICAL_APIARY_NAME } from "@/lib/apiary-normalization";
import { isTimothyUser, CANONICAL_TIMOTHY_HIVES } from "@/lib/user-hives";
import {
  loadSharedPollinationContext,
  subscribePollinationContext,
  type SharedPollinationContext,
} from "@/lib/pollinationPhenologyAndReports";
import { computeCropYieldCausality } from "@/lib/cropYieldBiophysics";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from "recharts";

type Run = {
  id: string;
  label: string;
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  created_at: string;
};

interface HiveOption {
  id: string;
  name?: string;
  hive_code?: string;
  max_brood_frames?: number;
  apiary_name?: string;
}

interface DeviceOption {
  id: string;
  label?: string | null;
  serial?: string;
  hive_id?: string | null;
  status?: string;
}

interface MeasurementItem {
  id: string;
  temperature_c?: number | null;
  humidity_pct?: number | null;
  pressure_hpa?: number | null;
  weight_kg?: number | null;
  battery_pct?: number | null;
  recorded_at: string;
  source?: string;
}

interface HarvestSummaryItem {
  totalKg: number;
  harvestCount: number;
  lastHarvestedOn?: string;
  lastBatch?: string;
  avgMoisture?: number;
}

interface HiveHistoryItem {
  id: string;
  apiary_id: string;
  apiary_name: string;
  name: string;
  hive_code?: string;
  max_brood_frames: number;
  notes?: string | null;
  queen_breeding_year?: number | null;
  queen_origin?: string | null;
  device?:
    | (DeviceOption & {
        device_kind?: string;
        link_type?: string;
        battery_pct?: number | null;
        last_seen_at?: string | null;
      })
    | null;
  latestMeasurement?: MeasurementItem | null;
  measurementsHistory: MeasurementItem[];
  harvestSummary?: HarvestSummaryItem | null;
}

interface ApiaryHistoryItem {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  hives: HiveHistoryItem[];
}

interface YieldProjectionProps {
  isOpen: boolean;
  onClose: () => void;
  embedded?: boolean;
  onOpenPlanning?: () => void;
}

// User-Logged Data Cache Accessors & Connected Hardware Scales
function getCachedUserApiaries(userId?: string): any[] {
  const result: any[] = [];
  const seen = new Set<string>();
  if (typeof window === "undefined") return result;

  const pushApiary = (a: any) => {
    if (!a || typeof a !== "object") return;
    const id = String(a.id || a.name);
    if (id && !seen.has(id.toLowerCase())) {
      seen.add(id.toLowerCase());
      result.push(a);
    }
  };

  const keys = [
    userId ? `beeyield_user_apiaries_${userId}` : null,
    "beeyield_user_apiaries",
    "beeyield_apiaries_cache_v1",
    "beeyield_local_apiaries_v1",
    "beeyield_cached_apiaries",
    "beeyield_apiaries",
  ].filter(Boolean) as string[];

  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach(pushApiary);
      }
    } catch {}
  }
  return result;
}

function getCachedUserHives(userId?: string): any[] {
  const result: any[] = [];
  const seen = new Set<string>();
  if (typeof window === "undefined") return result;

  const pushHive = (h: any) => {
    if (!h || typeof h !== "object") return;
    const id = String(h.id || h.code || h.hive_code);
    if (id && !seen.has(id)) {
      seen.add(id);
      result.push(h);
    }
  };

  const keys = [
    userId ? `beeyield_hives_${userId}` : null,
    userId ? `beeyield_cached_hives_${userId}` : null,
    userId ? `beeyield_local_hives_v1_${userId}` : null,
    "beeyield_hives_cache_v1",
    "beeyield_local_hives_v1",
    "beeyield_cached_hives",
    "beeyield_sensor_health_hives",
    "beeyield_hives",
  ].filter(Boolean) as string[];

  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach(pushHive);
      }
    } catch {}
  }

  // Scan all dynamic localStorage keys containing hives or apiaries
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.includes("hives") || k.includes("apiaries"))) {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              parsed.forEach((item) => {
                if (Array.isArray(item.hives)) item.hives.forEach(pushHive);
                else if (item && (item.name || item.hive_code || item.code)) pushHive(item);
              });
            }
          }
        } catch {}
      }
    }
  } catch {}

  return result;
}

function getCachedUserDevices(userId?: string): any[] {
  const result: any[] = [];
  const seen = new Set<string>();
  if (typeof window === "undefined") return result;

  const pushDevice = (item: any) => {
    if (!item || typeof item !== "object") return;
    const key = item.serial || item.id || `${item.label}_${item.hive_id}`;
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  };

  const directKeys = [
    userId ? `beeyield_measurement_devices_${userId}` : null,
    "beeyield_measurement_devices",
    userId ? `beeyield_devices_${userId}` : null,
    "beeyield_devices",
    "beeyield_paired_devices",
    "beeyield_devices_cache_v1",
  ].filter(Boolean) as string[];

  for (const k of directKeys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach(pushDevice);
        else if (typeof parsed === "object") pushDevice(parsed);
      }
    } catch {}
  }

  // Scan any localStorage keys with devices or scales
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.includes("device") || k.includes("scale") || k.includes("sensor"))) {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              parsed.forEach((item) => {
                if (item && typeof item === "object" && (item.serial || item.device_kind || item.weight_kg !== undefined)) {
                  pushDevice(item);
                }
              });
            }
          }
        } catch {}
      }
    }
  } catch {}

  return result;
}

function getCachedUserHarvests(): any[] {
  const keys = [
    "beeyield_user_custom_harvests_v1",
    "beeyield_local_harvests_v1",
    "beeyield_harvests",
  ];
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
  }
  return [];
}

function formatTimestamp(isoStr?: string | null): string {
  if (!isoStr) return "Never";
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    const now = Date.now();
    const diffMin = Math.round((now - d.getTime()) / (1000 * 60));
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffMin < 1440) return `${Math.floor(diffMin / 60)}h ago`;
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

export default function YieldProjection({
  isOpen,
  onClose,
  embedded = false,
  onOpenPlanning,
}: YieldProjectionProps) {
  const { user, profile } = useAuth();
  const deviceId = useDeviceId();
  const calculatorRef = useRef<HTMLDivElement>(null);

  // --- Real Hives & Hardware Sync State ---
  const [hivesList, setHivesList] = useState<HiveOption[]>([]);
  const [devicesList, setDevicesList] = useState<DeviceOption[]>([]);
  const [selectedHiveId, setSelectedHiveId] = useState<string>("all");
  const [linkedDevice, setLinkedDevice] = useState<DeviceOption | null>(null);
  const [isDeviceSynced, setIsDeviceSynced] = useState<boolean>(false);
  const [isLoadingHives, setIsLoadingHives] = useState<boolean>(false);

  // --- Apiary & Device-Linked Hives History State ---
  const [apiaryHistoryList, setApiaryHistoryList] = useState<ApiaryHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);
  const [historyTab, setHistoryTab] = useState<"apiaries" | "projections">("apiaries");
  const [historyApiaryFilter, setHistoryApiaryFilter] = useState<string>("all");
  const [historyDeviceFilter, setHistoryDeviceFilter] = useState<"all" | "linked" | "unsynced">(
    "all",
  );
  const [historySearchQuery, setHistorySearchQuery] = useState<string>("");
  const [expandedHiveHistoryId, setExpandedHiveHistoryId] = useState<string | null>(null);

  // --- Core Fleet & Realistic Attrition Parameters ---
  const [calculationMode, setCalculationMode] = useState<CalculationMode>("blended");
  const [hivesCount, setHivesCount] = useState<number>(15);
  const [deadHivesCount, setDeadHivesCount] = useState<number>(2);
  const [weakHivesCount, setWeakHivesCount] = useState<number>(2);
  const [abscondingRatePct, setAbscondingRatePct] = useState<number>(10);
  const [seasonsPerYear, setSeasonsPerYear] = useState<number>(2);
  const [lowHarvestThresholdKgPerYear, setLowHarvestThresholdKgPerYear] = useState<number>(5.0);

  // --- Frame-Based Harvest Calculator Parameters ---
  const [frameType, setFrameType] = useState<string>(FRAME_TYPES[0].name);
  const [honeyFramesPerHive, setHoneyFramesPerHive] = useState<number>(7);
  const [frameFillPct, setFrameFillPct] = useState<number>(65);
  const [region, setRegion] = useState<string>("Kenya / East Africa");
  const [crop, setCrop] = useState<string>(CROP_OPTIONS[0]);
  const [acres, setAcres] = useState<number>(0);
  const [extractionLossPct, setExtractionLossPct] = useState<number>(8);

  // --- Biological, Pest & Climate Anomalies ---
  const [varroaLoadPct, setVarroaLoadPct] = useState<number>(1.5);
  const [broodDiseaseDetected, setBroodDiseaseDetected] = useState<boolean>(false);
  const [queenlessDetected, setQueenlessDetected] = useState<boolean>(false);
  const [pestPressure, setPestPressure] = useState<PestPressureLevel>("none");
  const [droughtSeverity, setDroughtSeverity] = useState<SeverityLevel>("none");
  const [pesticideDriftEvent, setPesticideDriftEvent] = useState<boolean>(false);

  // --- Ceba AI Deep Forecast State ---
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiText, setAiText] = useState<string>("");

  // --- Colony Availability Dates ---
  const todayStr = useMemo(() => new Date().toISOString().split("T")[0], []);
  const defaultHarvestStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split("T")[0];
  }, []);

  const [colonyAvailableDate, setColonyAvailableDate] = useState<string>(todayStr);
  const [targetHarvestDate, setTargetHarvestDate] = useState<string>(defaultHarvestStr);
  const [bloomDays, setBloomDays] = useState<number>(30);

  // --- Colony Strength ---
  // Strength index (0-100%), driven by brood frames and worker population
  const [colonyStrength, setColonyStrength] = useState<number>(75);
  const [broodFrames, setBroodFrames] = useState<number>(7); // 0-12 frames
  const [nectarScore, setNectarScore] = useState<number>(6.5); // 0-10 florage score

  // --- Environmental & Device Vitals (Realistic East African Baselines) ---
  const [tempC, setTempC] = useState<number>(25.0);
  const [humidityPct, setHumidityPct] = useState<number>(58);
  const [pressureHpa, setPressureHpa] = useState<number>(1013); // Atmospheric / barometric pressure
  const [scaleWeightKg, setScaleWeightKg] = useState<number>(31.5); // Realistic hive scale gross mass
  const [tareWeightKg, setTareWeightKg] = useState<number>(24.0); // Standard hive body + brood chamber tare mass (kg)
  const [scaleDailyGainKg, setScaleDailyGainKg] = useState<number>(0.25); // Realistic diurnal load-cell net influx (kg/24h)
  const [windKmh, setWindKmh] = useState<number>(12);
  const [precipMm, setPrecipMm] = useState<number>(1.5);
  const [pricePerKg, setPricePerKg] = useState<number>(1000); // KES per kg of bulk honey

  const [runs, setRuns] = useState<Run[]>([]);

  // 1. Load Real Apiaries, Hives, Devices, Measurements & Harvests from User Data
  const loadApiaryDeviceHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    setIsLoadingHives(true);
    try {
      // 1. Query Supabase for User's actual records
      let apiariesRes: any = { data: [] };
      let hivesRes: any = { data: [] };
      let devicesRes: any = { data: [] };
      let measurementsRes: any = { data: [] };
      let harvestsRes: any = { data: [] };

      if (user?.id) {
        [apiariesRes, hivesRes, devicesRes, measurementsRes, harvestsRes] = await Promise.all([
          (supabase as any)
            .from("apiaries")
            .select(
              "id, name, location_name, county, region, latitude, longitude, notes, created_at",
            )
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
          (supabase as any)
            .from("hives")
            .select(
              "id, name, hive_code, nickname, apiary_id, max_brood_frames, notes, queen_origin, queen_breeding_year, created_at, apiaries(id, name, latitude, longitude, notes)",
            )
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
          (supabase as any)
            .from("devices")
            .select(
              "id, label, serial, device_kind, link_type, hive_id, apiary_id, status, battery_pct, last_seen_at, created_at",
            )
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
          (supabase as any)
            .from("device_measurements")
            .select(
              "id, device_id, hive_id, temperature_c, humidity_pct, weight_kg, battery_pct, raw, source, recorded_at",
            )
            .order("recorded_at", { ascending: false })
            .limit(200),
          (supabase as any)
            .from("harvests")
            .select(
              "id, hive_id, hive_label, batch, quantity_kg, harvested_on, moisture_pct, quality_grade",
            )
            .eq("user_id", user.id)
            .order("harvested_on", { ascending: false })
            .limit(200),
        ]);
      }

      // If user query returned nothing or user is not logged in, attempt general read
      if (
        (!hivesRes.data || hivesRes.data.length === 0) &&
        (!apiariesRes.data || apiariesRes.data.length === 0)
      ) {
        const [genApiaries, genHives, genDevices, genMeasurements, genHarvests] = await Promise.all(
          [
            (supabase as any)
              .from("apiaries")
              .select(
                "id, name, location_name, county, region, latitude, longitude, notes, created_at",
              )
              .order("created_at", { ascending: false }),
            (supabase as any)
              .from("hives")
              .select(
                "id, name, hive_code, nickname, apiary_id, max_brood_frames, notes, queen_origin, queen_breeding_year, created_at, apiaries(id, name, latitude, longitude, notes)",
              )
              .order("created_at", { ascending: false }),
            (supabase as any)
              .from("devices")
              .select(
                "id, label, serial, device_kind, link_type, hive_id, apiary_id, status, battery_pct, last_seen_at, created_at",
              )
              .order("created_at", { ascending: false }),
            (supabase as any)
              .from("device_measurements")
              .select(
                "id, device_id, hive_id, temperature_c, humidity_pct, weight_kg, battery_pct, raw, source, recorded_at",
              )
              .order("recorded_at", { ascending: false })
              .limit(200),
            (supabase as any)
              .from("harvests")
              .select(
                "id, hive_id, hive_label, batch, quantity_kg, harvested_on, moisture_pct, quality_grade",
              )
              .order("harvested_on", { ascending: false })
              .limit(200),
          ],
        );
        if (genApiaries.data && genApiaries.data.length > 0) apiariesRes = genApiaries;
        if (genHives.data && genHives.data.length > 0) hivesRes = genHives;
        if (genDevices.data && genDevices.data.length > 0) devicesRes = genDevices;
        if (genMeasurements.data && genMeasurements.data.length > 0)
          measurementsRes = genMeasurements;
        if (genHarvests.data && genHarvests.data.length > 0) harvestsRes = genHarvests;
      }

      // 2. Merge with locally cached user data & connected weight scale devices
      const cachedApiaries = getCachedUserApiaries(user?.id);
      const cachedHives = getCachedUserHives(user?.id);
      const cachedDevices = getCachedUserDevices(user?.id);
      const cachedHarvests = getCachedUserHarvests();

      const rawApiaries: any[] = [...(apiariesRes.data || [])];
      cachedApiaries.forEach((ca: any) => {
        if (
          ca &&
          ca.id &&
          !rawApiaries.some(
            (a) =>
              a.id === ca.id ||
              (a.name && ca.name && a.name.toLowerCase() === ca.name.toLowerCase()),
          )
        ) {
          rawApiaries.push(ca);
        }
      });

      const rawHives: any[] = [...(hivesRes.data || [])];
      cachedHives.forEach((ch: any) => {
        if (
          ch &&
          ch.id &&
          !rawHives.some(
            (h) => h.id === ch.id || (h.hive_code && ch.hive_code && h.hive_code === ch.hive_code),
          )
        ) {
          rawHives.push(ch);
        }
      });

      const rawDevices: any[] = [...(devicesRes.data || [])];
      cachedDevices.forEach((cd: any) => {
        if (
          cd &&
          (cd.id || cd.serial) &&
          !rawDevices.some(
            (d) =>
              d.id === cd.id ||
              (d.serial && cd.serial && d.serial.toUpperCase() === cd.serial.toUpperCase()),
          )
        ) {
          rawDevices.push(cd);
        }
      });

      const rawMeasurements: any[] = [...(measurementsRes.data || [])];
      // Sync measurements from cached devices if not already present
      rawDevices.forEach((dev) => {
        if (dev.weight_kg !== undefined && dev.weight_kg !== null && dev.hive_id) {
          const exists = rawMeasurements.some((m) => m.hive_id === dev.hive_id || m.device_id === dev.id);
          if (!exists) {
            rawMeasurements.push({
              id: `meas-${dev.id || dev.serial}`,
              device_id: dev.id,
              hive_id: dev.hive_id,
              temperature_c: dev.temperature_c ?? 35.0,
              humidity_pct: dev.humidity_pct ?? 58,
              weight_kg: Number(dev.weight_kg),
              battery_pct: dev.battery_pct ?? 95,
              recorded_at: dev.last_seen_at || new Date().toISOString(),
              source: dev.link_type || "scale",
            });
          }
        }
      });

      const rawHarvests: any[] = [...(harvestsRes.data || []), ...cachedHarvests];

      // 3. If user has real logged records, compile their actual data
      if (rawHives.length > 0 || rawApiaries.length > 0) {
        const apiaryMap = new Map<string, ApiaryHistoryItem>();

        // Seed with registered apiaries
        rawApiaries.forEach((a: any) => {
          apiaryMap.set(a.id, {
            id: a.id,
            name: a.name || a.location_name || "User Apiary",
            latitude: a.latitude ?? null,
            longitude: a.longitude ?? null,
            notes: a.notes ?? null,
            hives: [],
          });
        });

        // Map devices by hive_id
        const deviceByHive = new Map<string, any>();
        rawDevices.forEach((d: any) => {
          if (d.hive_id) {
            deviceByHive.set(d.hive_id, d);
          }
        });

        // Group measurements by hive_id
        const measurementsByHive = new Map<string, MeasurementItem[]>();
        rawMeasurements.forEach((m: any) => {
          if (!m.hive_id) return;
          const list = measurementsByHive.get(m.hive_id) || [];
          let pressure: number | null = null;
          if (m.raw && typeof m.raw === "object") {
            pressure = m.raw.pressure || m.raw.pressure_hpa || m.raw.barometer || null;
          }
          list.push({
            id: m.id,
            temperature_c:
              m.temperature_c !== null && m.temperature_c !== undefined
                ? Number(m.temperature_c)
                : null,
            humidity_pct:
              m.humidity_pct !== null && m.humidity_pct !== undefined
                ? Number(m.humidity_pct)
                : null,
            pressure_hpa: pressure ? Number(pressure) : null,
            weight_kg:
              m.weight_kg !== null && m.weight_kg !== undefined ? Number(m.weight_kg) : null,
            battery_pct:
              m.battery_pct !== null && m.battery_pct !== undefined ? Number(m.battery_pct) : null,
            recorded_at: m.recorded_at,
            source: m.source || "iot",
          });
          measurementsByHive.set(m.hive_id, list);
        });

        // Group harvests by hive_id or hive_label
        const harvestsByHive = new Map<string, HarvestSummaryItem>();
        rawHarvests.forEach((h: any) => {
          const key = h.hive_id || h.hive_label;
          if (!key) return;
          const existing = harvestsByHive.get(key) || {
            totalKg: 0,
            harvestCount: 0,
            lastHarvestedOn: h.harvested_on || h.harvest_date,
            lastBatch: h.batch || h.batch_code,
            avgMoisture: h.moisture_pct,
          };
          existing.totalKg += Number(h.quantity_kg || 0);
          existing.harvestCount += 1;
          harvestsByHive.set(key, existing);
        });

        // Map each hive into its parent apiary
        rawHives.forEach((h: any) => {
          const apiaryId = h.apiary_id || "unassigned-apiary";
          if (!apiaryMap.has(apiaryId)) {
            apiaryMap.set(apiaryId, {
              id: apiaryId,
              name: normalizeApiaryName(h.apiaries?.name || h.apiary_name || CANONICAL_APIARY_NAME),
              latitude: h.apiaries?.latitude ?? null,
              longitude: h.apiaries?.longitude ?? null,
              notes: h.apiaries?.notes ?? null,
              hives: [],
            });
          }

          const dev = deviceByHive.get(h.id) || null;
          const measurements = measurementsByHive.get(h.id) || [];
          const harvestSum =
            harvestsByHive.get(h.id) ||
            harvestsByHive.get(h.name) ||
            harvestsByHive.get(h.hive_code) ||
            null;

          const hiveItem: HiveHistoryItem = {
            id: h.id,
            apiary_id: apiaryId,
            apiary_name: normalizeApiaryName(apiaryMap.get(apiaryId)?.name || CANONICAL_APIARY_NAME),
            name: h.name || h.nickname || h.hive_code || `Hive #${h.id.slice(0, 6)}`,
            hive_code: h.hive_code || undefined,
            max_brood_frames: Number(h.max_brood_frames || h.frame_count || 10),
            notes: h.notes || null,
            queen_breeding_year: h.queen_breeding_year || null,
            queen_origin: h.queen_origin || null,
            device: dev
              ? {
                  id: dev.id,
                  label: dev.label,
                  serial: dev.serial,
                  hive_id: dev.hive_id,
                  device_kind: dev.device_kind,
                  link_type: dev.link_type,
                  status: dev.status,
                  battery_pct: dev.battery_pct,
                  last_seen_at: dev.last_seen_at,
                }
              : null,
            latestMeasurement: measurements.length > 0 ? measurements[0] : null,
            measurementsHistory: measurements,
            harvestSummary: harvestSum,
          };

          apiaryMap.get(apiaryId)!.hives.push(hiveItem);
        });

        const compiledApiaries = Array.from(apiaryMap.values()).filter(
          (a) => a.hives.length > 0 || rawApiaries.some((ra) => ra.id === a.id),
        );
        setApiaryHistoryList(compiledApiaries);

        // Update flattened hives list for Target Colony dropdown
        const flattenedHives: HiveOption[] = rawHives.map((h: any) => ({
          id: h.id,
          name: h.name || h.nickname || h.hive_code || `Hive #${h.id.slice(0, 6)}`,
          hive_code: h.hive_code,
          max_brood_frames: Number(h.max_brood_frames || h.frame_count || 10),
          apiary_name: normalizeApiaryName(
            apiaryMap.get(h.apiary_id)?.name || h.apiaries?.name || h.apiary_name || CANONICAL_APIARY_NAME
          ),
        }));
        setHivesList(flattenedHives);

        const flattenedDevices: DeviceOption[] = rawDevices.map((d: any) => ({
          id: d.id,
          label: d.label,
          serial: d.serial,
          hive_id: d.hive_id,
          status: d.status,
        }));
        setDevicesList(flattenedDevices);

        if (flattenedHives.length > 0 && selectedHiveId === "all") {
          setHivesCount(flattenedHives.length);
        }
      } else {
        // If non-Timothy user has no logged records, leave empty with clean manual defaults
        setApiaryHistoryList([]);
        setHivesList([]);
        setDevicesList([]);
        setSelectedHiveId("all");
        setLinkedDevice(null);
        setIsDeviceSynced(false);
      }
    } catch (err) {
      console.warn("Failed to load user apiaries and hives:", err);
      // Do not guess or populate fake records on error
      setApiaryHistoryList([]);
      setHivesList([]);
      setDevicesList([]);
    } finally {
      setIsLoadingHistory(false);
      setIsLoadingHives(false);
    }
  }, [user, selectedHiveId]);

  useEffect(() => {
    if (isOpen || embedded) {
      void loadApiaryDeviceHistory();
    }
  }, [isOpen, embedded, loadApiaryDeviceHistory]);

  // 2. Check Device Synced Telemetry & Weight Scales when Hive is Selected
  const syncHiveDeviceReadings = useCallback(
    async (hiveId: string) => {
      if (hiveId === "all") {
        setLinkedDevice(null);
        setIsDeviceSynced(false);
        // Average scale weight across all colonies with weight scales
        const allScaleWeights = apiaryHistoryList
          .flatMap((a) => a.hives)
          .map((h) => h.latestMeasurement?.weight_kg)
          .filter((w): w is number => typeof w === "number");
        if (allScaleWeights.length > 0) {
          const avg = +(allScaleWeights.reduce((a, b) => a + b, 0) / allScaleWeights.length).toFixed(1);
          setScaleWeightKg(avg);
        }
        return;
      }

      // Check in compiled history list first
      let matchedHive: HiveHistoryItem | undefined;
      for (const a of apiaryHistoryList) {
        const found = a.hives.find((h) => h.id === hiveId);
        if (found) {
          matchedHive = found;
          break;
        }
      }

      if (matchedHive) {
        if (matchedHive.device || matchedHive.latestMeasurement) {
          setLinkedDevice(matchedHive.device || null);
          setIsDeviceSynced(true);
          if (matchedHive.latestMeasurement) {
            const m = matchedHive.latestMeasurement;
            if (m.temperature_c !== null && m.temperature_c !== undefined)
              setTempC(m.temperature_c);
            if (m.humidity_pct !== null && m.humidity_pct !== undefined)
              setHumidityPct(m.humidity_pct);
            if (m.pressure_hpa !== null && m.pressure_hpa !== undefined)
              setPressureHpa(m.pressure_hpa);
            if (m.weight_kg !== null && m.weight_kg !== undefined) {
              setScaleWeightKg(m.weight_kg);
            }
          }

          // Calculate real diurnal scale influx velocity from load-cell history if available
          const weightLogs = matchedHive.measurementsHistory.filter(
            (mh) => mh.weight_kg !== null && mh.weight_kg !== undefined,
          );
          if (weightLogs.length >= 2) {
            const wLatest = Number(weightLogs[0].weight_kg);
            const wPrev = Number(weightLogs[1].weight_kg);
            const hours = Math.max(
              1,
              Math.abs(
                new Date(weightLogs[0].recorded_at).getTime() -
                  new Date(weightLogs[1].recorded_at).getTime(),
              ) / (1000 * 3600),
            );
            const dailyGain = +(((wLatest - wPrev) / hours) * 24).toFixed(2);
            if (dailyGain > 0 && dailyGain <= 4.0) {
              setScaleDailyGainKg(dailyGain);
            }
          }

          toast.success(
            `Weight scale synchronized: ${matchedHive.device?.label || matchedHive.device?.serial || matchedHive.name} (${matchedHive.latestMeasurement?.weight_kg ?? scaleWeightKg} kg)`,
          );
        } else {
          setLinkedDevice(null);
          setIsDeviceSynced(false);
        }
        return;
      }

      // Fallback check against devices table
      const dev = devicesList.find((d) => d.hive_id === hiveId);
      setLinkedDevice(dev || null);

      try {
        const { data: measurements } = await (supabase as any)
          .from("device_measurements")
          .select("*")
          .eq("hive_id", hiveId)
          .order("recorded_at", { ascending: false })
          .limit(2);

        const mList = measurements as any[];
        if (mList && mList.length > 0) {
          const m = mList[0];
          setIsDeviceSynced(true);
          if (m.temperature_c !== null && m.temperature_c !== undefined) {
            setTempC(Number(m.temperature_c));
          }
          if (m.humidity_pct !== null && m.humidity_pct !== undefined) {
            setHumidityPct(Number(m.humidity_pct));
          }
          if (m.weight_kg !== null && m.weight_kg !== undefined) {
            setScaleWeightKg(Number(m.weight_kg));
          }
          if (m.raw && typeof m.raw === "object") {
            const rawObj = m.raw as any;
            if (rawObj.pressure || rawObj.barometer || rawObj.pressure_hpa) {
              setPressureHpa(Number(rawObj.pressure || rawObj.barometer || rawObj.pressure_hpa));
            }
          }

          // If consecutive scale logs exist, calculate diurnal delta
          if (mList.length >= 2 && mList[0].weight_kg != null && mList[1].weight_kg != null) {
            const deltaHours = Math.max(
              1,
              Math.abs(
                new Date(mList[0].recorded_at).getTime() - new Date(mList[1].recorded_at).getTime(),
              ) / (1000 * 3600),
            );
            const delta24 = +(((Number(mList[0].weight_kg) - Number(mList[1].weight_kg)) / deltaHours) * 24).toFixed(2);
            if (delta24 > 0 && delta24 <= 4.0) {
              setScaleDailyGainKg(delta24);
            }
          }

          toast.success("Weight scale data synchronized from database");
        } else {
          setIsDeviceSynced(false);
        }
      } catch {
        setIsDeviceSynced(false);
      }
    },
    [apiaryHistoryList, devicesList, scaleWeightKg],
  );

  // Trigger sync check on hive change
  const handleHiveChange = (hiveId: string) => {
    setSelectedHiveId(hiveId);
    if (hiveId !== "all") {
      setHivesCount(1);
      const h = hivesList.find((item) => item.id === hiveId);
      if (h?.max_brood_frames) {
        const frames = Math.min(12, Math.max(4, h.max_brood_frames));
        setBroodFrames(frames);
        const calculatedStrength = Math.round(Math.min(120, Math.max(10, (frames / 10) * 100)));
        setColonyStrength(calculatedStrength);
      }
      void syncHiveDeviceReadings(hiveId);
    } else {
      setHivesCount(hivesList.length > 0 ? hivesList.length : 15);
      setLinkedDevice(null);
      setIsDeviceSynced(false);
    }
  };

  // Sync brood frames to colony strength
  const handleBroodChange = (frames: number) => {
    setBroodFrames(frames);
    const calculatedStrength = Math.round(Math.min(120, Math.max(10, (frames / 10) * 100)));
    setColonyStrength(calculatedStrength);
  };

  // Select Hive from History Table directly into Projection Engine
  const handleProjectFromHistoryHive = (hive: HiveHistoryItem) => {
    setSelectedHiveId(hive.id);
    setHivesCount(1);
    if (hive.max_brood_frames) {
      const frames = Math.min(12, Math.max(4, hive.max_brood_frames));
      setBroodFrames(frames);
      const calculatedStrength = Math.round(Math.min(120, Math.max(10, (frames / 10) * 100)));
      setColonyStrength(calculatedStrength);
    }

    if (hive.device) {
      setLinkedDevice(hive.device);
      setIsDeviceSynced(true);
      if (hive.latestMeasurement) {
        if (
          hive.latestMeasurement.temperature_c !== null &&
          hive.latestMeasurement.temperature_c !== undefined
        ) {
          setTempC(hive.latestMeasurement.temperature_c);
        }
        if (
          hive.latestMeasurement.humidity_pct !== null &&
          hive.latestMeasurement.humidity_pct !== undefined
        ) {
          setHumidityPct(hive.latestMeasurement.humidity_pct);
        }
        if (
          hive.latestMeasurement.pressure_hpa !== null &&
          hive.latestMeasurement.pressure_hpa !== undefined
        ) {
          setPressureHpa(hive.latestMeasurement.pressure_hpa);
        }
        if (
          hive.latestMeasurement.weight_kg !== null &&
          hive.latestMeasurement.weight_kg !== undefined
        ) {
          setScaleWeightKg(hive.latestMeasurement.weight_kg);
        }
      }
      toast.success(`Loaded ${hive.name} with device ${hive.device.serial} into Yield Projection`);
    } else {
      setLinkedDevice(null);
      setIsDeviceSynced(false);
      toast.info(`Loaded ${hive.name} (No device synced · manual data mode)`);
    }

    // Scroll up smoothly to calculator
    calculatorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // --- Unified Realistic Harvest & Anomaly Projection Engine ---
  const calc = useMemo(() => {
    const res = computeRealisticHarvestProjection({
      totalHives: hivesCount,
      deadHivesCount: selectedHiveId !== "all" ? 0 : deadHivesCount,
      weakHivesCount: selectedHiveId !== "all" ? 0 : weakHivesCount,
      abscondingRatePct: selectedHiveId !== "all" ? Math.min(abscondingRatePct, 25) : abscondingRatePct,
      seasonsPerYear,
      frameType,
      honeyFramesPerHive,
      frameFillPct,
      region,
      crop,
      acres,
      colonyStrengthPct: colonyStrength,
      broodFrames,
      nectarScore,
      colonyAvailableDate,
      targetHarvestDate,
      bloomDays,
      calculationMode,
      isDeviceSynced,
      scaleWeightKg,
      tareWeightKg,
      scaleDailyGainKg,
      tempC,
      humidityPct,
      pressureHpa,
      windKmh,
      precipMm,
      varroaLoadPct,
      broodDiseaseDetected,
      queenlessDetected,
      pestPressure,
      droughtSeverity,
      pesticideDriftEvent,
      extractionLossPct,
      lowHarvestThresholdKgPerYear,
      pricePerKg,
    });
    return {
      ...res,
      // Backward-compatible aliases used in history/chart blocks
      currentSurplusKg: res.scaleCurrentSurplusKg,
      seasonKg: res.realisticSeasonPerTotalHiveKg,
      totalKg: res.totalSeasonHarvestKg,
      revenue: res.seasonRevenueKes,
      dailyKg: res.dailyDynamicsGainKg,
    };
  }, [
    hivesCount,
    selectedHiveId,
    deadHivesCount,
    weakHivesCount,
    abscondingRatePct,
    seasonsPerYear,
    frameType,
    honeyFramesPerHive,
    frameFillPct,
    region,
    crop,
    acres,
    colonyStrength,
    broodFrames,
    nectarScore,
    colonyAvailableDate,
    targetHarvestDate,
    bloomDays,
    calculationMode,
    isDeviceSynced,
    scaleWeightKg,
    tareWeightKg,
    scaleDailyGainKg,
    tempC,
    humidityPct,
    pressureHpa,
    windKmh,
    precipMm,
    varroaLoadPct,
    broodDiseaseDetected,
    queenlessDetected,
    pestPressure,
    droughtSeverity,
    pesticideDriftEvent,
    extractionLossPct,
    lowHarvestThresholdKgPerYear,
    pricePerKg,
  ]);

  // Daily Cumulative Realistic Harvestable Accumulation Curve
  const dailyCurve = useMemo(() => {
    const days = Math.max(1, calc.effectiveFlowDays);
    const targetEnd = calc.realisticSeasonPerActiveHiveKg;
    const baseStart = Math.max(0, Math.min(targetEnd * 0.45, calc.scaleCurrentSurplusKg * 0.35));
    const remaining = Math.max(0, targetEnd - baseStart);
    let accumulated = baseStart;

    return Array.from({ length: days }, (_, i) => {
      const progress = i / days;
      const weight = 0.75 + 0.5 * Math.sin(progress * Math.PI);
      const dayGain = +((remaining / days) * weight).toFixed(2);
      accumulated = +Math.min(targetEnd, accumulated + dayGain).toFixed(2);
      return {
        day: `D${i + 1}`,
        kg: dayGain,
        cum: i === days - 1 ? +targetEnd.toFixed(2) : accumulated,
      };
    });
  }, [calc.effectiveFlowDays, calc.scaleCurrentSurplusKg, calc.realisticSeasonPerActiveHiveKg]);

  // Telemetry, Survival & Anomaly Resilience Radar
  const radarData = [
    { k: "Colony Survival", v: calc.colonySurvivalScorePct },
    { k: "Anomaly Health", v: calc.anomalyHealthScorePct },
    { k: "Flow Window", v: calc.flowWindowPct },
    { k: "Flight Dynamics", v: calc.flightDynamicsPct },
    { k: "Florage Influx", v: calc.floragePct },
    { k: "Temp Window", v: Math.round(tempC >= 15 && tempC <= 35 ? 100 : Math.max(10, 100 - Math.abs(tempC - 25) * 6)) },
  ];

  // Build Export Payload (CSV / PDF)
  const buildExportPayload = (): ExportPayload => {
    const spec = FRAME_TYPES.find((f) => f.name === frameType) || FRAME_TYPES[0];
    return {
      crop,
      hives: hivesCount,
      acres,
      frame_type: frameType,
      kgPerFrame: spec.kgPerFrame,
      framesPerHive: honeyFramesPerHive,
      fillPct: frameFillPct,
      hhi: colonyStrength,
      region,
      reserve: calc.reserveHeldBackKg,
      grossPerHive: calc.blendedGrossPerHiveKg,
      netPerHive: calc.realisticSeasonPerActiveHiveKg,
      ethicalPerHive: calc.ethicalCapPerHiveKg,
      apiaryHarvest: calc.totalSeasonHarvestKg,
      aiText: aiText || null,
      farmerName: profile?.full_name || user?.user_metadata?.full_name || user?.email || undefined,
      framesPerAcreStandard: calc.framesPerAcreStandard,
      framesPerAcrePrecision: calc.framesPerAcrePrecision,
      notes: `Annual realistic yield: ${calc.realisticAnnualPerHiveKg.toFixed(2)} kg/hive/yr (${seasonsPerYear} seasons, threshold ${lowHarvestThresholdKgPerYear} kg/yr). Dead hives: ${calc.deadHivesCount}, Weak: ${calc.weakHivesCount}, Absconding: ${abscondingRatePct}%, Varroa: ${varroaLoadPct}%, Anomalies penalty: -${calc.totalAnomalyPenaltyPct}%.`,
      assumptions: {
        region_climate: `${region} · Drought: ${droughtSeverity} · Temp ${tempC}°C · RH ${humidityPct}%`,
        bloom_window: `${colonyAvailableDate} to ${targetHarvestDate} (${calc.effectiveFlowDays}/${bloomDays} days)`,
        hhi_source: isDeviceSynced ? `Synced IoT Scale (${linkedDevice?.serial || "device"})` : "Manual / Field inspection",
        data_caveats: calc.belowAnnualThreshold
          ? `WARNING: Below ${lowHarvestThresholdKgPerYear} kg/hive/year realistic threshold. Prioritize colony survival.`
          : `Extraction loss ${extractionLossPct}% + 50/50 ethical reserve applied.`,
      },
    };
  };

  const runAiForecast = async () => {
    setAiLoading(true);
    setAiText("");
    setAiOpen(true);
    const anomalySummary =
      calc.anomalies.length > 0
        ? calc.anomalies.map((a) => `- ${a.label}: -${a.penaltyPct}% (${a.detail})`).join("\n")
        : "- No critical anomalies active";
    const prompt =
      `Produce a realistic, field-grounded honey harvest & colony survival assessment for this apiary. Be conservative and honest about mortality, low-harvest risk, and ethical reserves.\n\n` +
      `FLEET & REALITY CHECK:\n` +
      `- Total Hives: ${calc.totalHives} (Dead/Lost: ${calc.deadHivesCount}, Weak: ${calc.weakHivesCount}, Absconding risk: ${abscondingRatePct}%, Effective productive units: ${calc.effectiveYieldUnits})\n` +
      `- Calculation Mode: ${calculationMode} | Frame: ${frameType} (${honeyFramesPerHive} frames @ ${frameFillPct}% capped)\n` +
      `- Region: ${region} | Crop/Forage: ${crop} (${acres} acres) | Seasons/yr: ${seasonsPerYear}\n` +
      `- Weather & Scale: ${tempC}°C, ${humidityPct}% RH, ${pressureHpa} hPa, Wind ${windKmh} km/h, Rain ${precipMm} mm/d, Scale ${scaleWeightKg} kg (Tare ${tareWeightKg} kg)\n` +
      `- Realistic Season Yield: ${calc.realisticSeasonPerTotalHiveKg.toFixed(2)} kg/total hive (${calc.realisticSeasonPerActiveHiveKg.toFixed(2)} kg/active hive)\n` +
      `- Realistic Annual Yield: ${calc.realisticAnnualPerHiveKg.toFixed(2)} kg/hive/year (Threshold: ${lowHarvestThresholdKgPerYear} kg/hive/yr — ${calc.belowAnnualThreshold ? "BELOW THRESHOLD / CRITICAL LOW" : calc.annualTierLabel})\n` +
      `- Total Apiary Season Harvest: ${calc.totalSeasonHarvestKg} kg (P10–P90: ${calc.p10TotalSeasonKg}–${calc.p90TotalSeasonKg} kg) | Est. Season Revenue: KES ${calc.seasonRevenueKes.toLocaleString()}\n\n` +
      `ACTIVE ANOMALIES (-${calc.totalAnomalyPenaltyPct}% combined biological/climate penalty):\n${anomalySummary}\n\n` +
      `Provide: 1) Executive Reality Check (should the farmer harvest or leave stores?), 2) Anomaly Mitigation Plan (prioritized), 3) Colony Restocking & Mortality Recovery Plan, and 4) Extraction & Moisture Readiness Checklist.`;
    try {
      await streamBeeGpt(prompt, (chunk) => setAiText(chunk));
    } catch {
      toast.info("AI harvest forecast ready");
    } finally {
      setAiLoading(false);
    }
  };

  // Load Saved Projections History
  const loadHistory = useCallback(async () => {
    if (!deviceId) return;
    try {
      const { data } = await (supabase as any)
        .from("yield_projections")
        .select("*")
        .eq("device_id", deviceId)
        .order("created_at", { ascending: false })
        .limit(20);
      setRuns((data ?? []) as Run[]);
    } catch (e) {
      console.warn("History fetch error:", e);
    }
  }, [deviceId]);

  useEffect(() => {
    if ((isOpen || embedded) && deviceId) {
      void loadHistory();
    }
  }, [isOpen, embedded, deviceId, loadHistory]);

  const handleSave = async () => {
    const selectedHiveObj = hivesList.find((h) => h.id === selectedHiveId);
    const hiveLabel = selectedHiveObj
      ? selectedHiveObj.name || selectedHiveObj.hive_code
      : "All Apiaries";

    const inputs = {
      hivesCount,
      selectedHiveId,
      colonyAvailableDate,
      targetHarvestDate,
      effectiveFlowDays: calc.effectiveFlowDays,
      colonyStrength,
      broodFrames,
      nectarScore,
      bloomDays,
      tempC,
      humidityPct,
      pressureHpa,
      scaleWeightKg,
      tareWeightKg,
      scaleDailyGainKg,
      windKmh,
      precipMm,
      pricePerKg,
      isDeviceSynced,
      linkedDeviceSerial: linkedDevice?.serial || null,
    };

    const outputs = {
      currentSurplusKg: calc.currentSurplusKg,
      dailyDynamicsGainKg: calc.dailyDynamicsGainKg,
      seasonKg: +calc.seasonKg.toFixed(1),
      totalKg: +calc.totalKg.toFixed(1),
      dailyKg: +calc.dailyKg.toFixed(2),
      revenue: Math.round(calc.revenue),
    };

    try {
      const { error } = await (supabase as any).from("yield_projections").insert({
        device_id: deviceId || "anonymous",
        label: `${hiveLabel} (${colonyAvailableDate} → ${targetHarvestDate})`,
        inputs,
        outputs,
      });

      if (error) throw error;
      toast.success("Yield Projection saved to database");
      void loadHistory();
    } catch {
      // Local fallback
      const mockRun: Run = {
        id: crypto.randomUUID(),
        label: `${hiveLabel} (${colonyAvailableDate} → ${targetHarvestDate})`,
        inputs,
        outputs,
        created_at: new Date().toISOString(),
      };
      setRuns((prev) => [mockRun, ...prev]);
      toast.success("Saved to local projection scenario log");
    }
  };

  const handleDeleteRun = async (id: string) => {
    setRuns((prev) => prev.filter((r) => r.id !== id));
    await (supabase as any).from("yield_projections").delete().eq("id", id);
    void loadHistory();
  };

  // Filtered Apiaries and Hives for the History Section
  const filteredApiaries = useMemo(() => {
    const query = historySearchQuery.trim().toLowerCase();

    return apiaryHistoryList
      .filter((apiary) => {
        if (historyApiaryFilter !== "all" && apiary.id !== historyApiaryFilter) {
          return false;
        }
        return true;
      })
      .map((apiary) => {
        const matchingHives = apiary.hives.filter((hive) => {
          // Device filter
          if (historyDeviceFilter === "linked" && !hive.device) return false;
          if (historyDeviceFilter === "unsynced" && !!hive.device) return false;

          // Text search filter
          if (query) {
            const inApiary = apiary.name.toLowerCase().includes(query);
            const inHive =
              hive.name.toLowerCase().includes(query) ||
              (hive.hive_code && hive.hive_code.toLowerCase().includes(query));
            const inSerial =
              hive.device?.serial && hive.device.serial.toLowerCase().includes(query);
            const inModel = hive.device?.label && hive.device.label.toLowerCase().includes(query);
            return inApiary || inHive || inSerial || inModel;
          }
          return true;
        });

        return {
          ...apiary,
          hives: matchingHives,
        };
      })
      .filter((apiary) => apiary.hives.length > 0 || !query);
  }, [apiaryHistoryList, historyApiaryFilter, historyDeviceFilter, historySearchQuery]);

  const totalLinkedHivesCount = useMemo(() => {
    return apiaryHistoryList.reduce((sum, a) => sum + a.hives.filter((h) => !!h.device).length, 0);
  }, [apiaryHistoryList]);

  if (!isOpen && !embedded) return null;

  const content = (
    <div className="w-full max-w-full space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl border border-border/80 bg-card/70 backdrop-blur-md shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-honey/10 border border-honey/20 flex items-center justify-center text-honey flex-shrink-0 shadow-sm">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-sans text-xl sm:text-2xl font-bold text-foreground">
              Harvest Calculator &amp; <span className="text-honey">Yield Projection</span>
            </h1>
            <p className="text-xs text-muted-foreground">
              Unified realistic harvest math: 50/50 ethical reserve, colony deaths, absconding, Varroa, drought &amp; live IoT scales
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={runAiForecast}
            disabled={aiLoading}
            className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 transition-all"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Ceba AI Forecast
          </button>
          <button
            type="button"
            onClick={() => downloadCSV(buildExportPayload())}
            className="px-3 py-2 rounded-xl border border-border hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 transition-all"
            title="Export realistic forecast to CSV"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> CSV
          </button>
          <button
            type="button"
            onClick={() => downloadPDF(buildExportPayload())}
            className="px-3 py-2 rounded-xl border border-border hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 transition-all"
            title="Export realistic forecast report to PDF"
          >
            <FileDown className="w-3.5 h-3.5 text-amber-600" /> PDF
          </button>
          <button
            onClick={handleSave}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md hover:shadow-lg transition-all border border-emerald-500/40"
          >
            <Save className="w-3.5 h-3.5 text-white" />{" "}
            <span className="text-white">Save</span>
          </button>
          {!embedded && onClose && (
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl border border-border hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Realistic Annual Threshold (<5 kg/hive/year) & Mode Banner */}
      <div
        className={`p-4 rounded-2xl border shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
          calc.belowAnnualThreshold
            ? "border-rose-500/50 bg-rose-500/10"
            : calc.annualTier === "marginal"
              ? "border-amber-500/40 bg-amber-500/10"
              : calc.annualTier === "verify_high"
                ? "border-amber-500/40 bg-amber-500/5"
                : "border-emerald-500/30 bg-emerald-500/5"
        }`}
      >
        <div className="flex items-start gap-3">
          {calc.belowAnnualThreshold ? (
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 mt-0.5 flex-shrink-0" />
          ) : (
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mt-0.5 flex-shrink-0" />
          )}
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  calc.belowAnnualThreshold
                    ? "text-rose-700 dark:text-rose-300"
                    : calc.annualTier === "marginal"
                      ? "text-amber-800 dark:text-amber-300"
                      : "text-emerald-800 dark:text-emerald-300"
                }`}
              >
                {calc.annualTierLabel}
              </span>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-background/80 border border-border text-foreground">
                {calc.realisticAnnualPerHiveKg.toFixed(1)} kg / hive / yr
              </span>
              <span className="text-[11px] text-muted-foreground">
                (Threshold: &lt;{lowHarvestThresholdKgPerYear.toFixed(1)} kg/hive/yr · {seasonsPerYear} season{seasonsPerYear === 1 ? "" : "s"}/yr · {calc.fleetSurvivalPct}% survival)
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {calc.annualTierGuidance}
            </p>
          </div>
        </div>

        {/* Calculation Mode Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-background/80 border border-border self-start lg:self-center flex-shrink-0">
          {(
            [
              { id: "blended", label: "Blended" },
              { id: "frames", label: "Frames Calc" },
              { id: "scale", label: "IoT Scale" },
            ] as { id: CalculationMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setCalculationMode(m.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                calculationMode === m.id
                  ? "bg-honey text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hive & IoT Hardware Device Sync Banner */}
      <div
        ref={calculatorRef}
        className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card/60 shadow-sm space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-honey" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Hive & IoT Device Data
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {isDeviceSynced ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Hardware Synced ({linkedDevice?.label || linkedDevice?.serial || "Active IoT Device"})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-muted text-muted-foreground border border-border">
                <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                No Hardware Synced (Manual Data Mode)
              </span>
            )}

            <button
              type="button"
              onClick={loadApiaryDeviceHistory}
              disabled={isLoadingHives}
              className="p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground"
              title="Refresh Hives and Devices"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingHives ? "animate-spin text-honey" : ""}`}
              />
            </button>
          </div>
        </div>

        {hivesList.length === 0 && !isLoadingHives && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
            <div>
              <span className="font-bold">No registered hives logged in your account yet.</span>{" "}
              Operating in manual estimation mode. Go to the{" "}
              <span
                className="font-semibold underline cursor-pointer hover:text-amber-800 dark:hover:text-amber-100"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent("beeyield-navigate-tab", { detail: "hives" }),
                  );
                  onClose();
                }}
              >
                Apiaries & Hives manager
              </span>{" "}
              to log your colonies and sync data hardware.
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Target Colony / Hive</label>
            <select
              value={selectedHiveId}
              onChange={(e) => handleHiveChange(e.target.value)}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-honey/30"
            >
              {hivesList.length > 0 ? (
                <>
                  <option value="all">All Logged Hives ({hivesList.length} Total Colonies)</option>
                  {hivesList.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name || h.hive_code} {h.apiary_name ? `(${h.apiary_name})` : ""}
                    </option>
                  ))}
                </>
              ) : (
                <>
                  <option value="all">Manual Simulation Mode (No Logged Hives)</option>
                  <option value="none" disabled>
                    No hives logged yet — Add in Apiaries & Hives
                  </option>
                </>
              )}
            </select>
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">
              Hives Included in Flow
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              value={hivesCount}
              disabled={selectedHiveId !== "all"}
              onChange={(e) => setHivesCount(Math.max(1, Number(e.target.value) || 1))}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground disabled:opacity-60"
            />
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Hardware Link Status</label>
            <div className="h-9 px-3 rounded-xl border border-border bg-muted/30 flex items-center justify-between text-xs">
              <span className="text-muted-foreground truncate pointer-events-none select-none">
                {selectedHiveId === "all"
                  ? hivesList.length > 0
                    ? `Aggregated Fleet (${hivesList.length} Colonies · Scale Avg ${scaleWeightKg.toFixed(1)}kg)`
                    : "Manual Data Mode"
                  : linkedDevice
                    ? `⚖️ Scale Synced: ${linkedDevice.label || linkedDevice.serial} (${scaleWeightKg.toFixed(1)} kg)`
                    : "No scale synced on this hive (Manual)"}
              </span>
              {isDeviceSynced ? (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  SCALE SYNCED
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-muted text-muted-foreground border border-border">
                  MANUAL
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3 Main Interactive Parameter Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Column 1: Dates, Flow Window & Farrar's Colony Strength */}
        <div className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card/60 shadow-sm space-y-4">
          <div className="border-b border-border/50 pb-2">
            <h3 className="text-sm font-sans font-bold text-foreground flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-honey" /> Fleet Attrition, Frames &amp; Flow
            </h3>
            <p className="text-xs text-muted-foreground">
              Realistic colony survival (deaths, weak hives, absconding), frame harvest math &amp; flow dates.
            </p>
          </div>

          {/* Realistic Colony Attrition & Annual Threshold */}
          <div className="p-3 rounded-xl border border-rose-500/25 bg-rose-500/5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600" /> Colony Losses &amp; Threshold
              </span>
              <span className="font-mono text-[11px] font-bold text-rose-700 dark:text-rose-300">
                {calc.effectiveYieldUnits.toFixed(1)} / {calc.totalHives} productive
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Dead Hives</label>
                <input
                  type="number"
                  min={0}
                  max={hivesCount}
                  value={deadHivesCount}
                  disabled={selectedHiveId !== "all"}
                  onChange={(e) => setDeadHivesCount(Math.max(0, Math.min(hivesCount, Number(e.target.value) || 0)))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold text-rose-600 disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Weak Hives</label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, hivesCount - deadHivesCount)}
                  value={weakHivesCount}
                  disabled={selectedHiveId !== "all"}
                  onChange={(e) => setWeakHivesCount(Math.max(0, Math.min(Math.max(0, hivesCount - deadHivesCount), Number(e.target.value) || 0)))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold text-amber-600 disabled:opacity-50"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Abscond %</label>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={abscondingRatePct}
                  onChange={(e) => setAbscondingRatePct(Math.max(0, Math.min(80, Number(e.target.value) || 0)))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold text-foreground"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Seasons / Year</label>
                <select
                  value={seasonsPerYear}
                  onChange={(e) => setSeasonsPerYear(Number(e.target.value))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-semibold text-foreground"
                >
                  <option value={1}>1 Season (Single flow)</option>
                  <option value={2}>2 Seasons (Kenya Long+Short)</option>
                  <option value={3}>3 Seasons (Multi-floral)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Low-Harvest Alert (kg/yr)</label>
                <input
                  type="number"
                  step={0.5}
                  min={1}
                  max={25}
                  value={lowHarvestThresholdKgPerYear}
                  onChange={(e) => setLowHarvestThresholdKgPerYear(Math.max(1, Number(e.target.value) || 5))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-bold text-foreground"
                />
              </div>
            </div>
          </div>

          {/* Frame-Based Harvest Calculator Section */}
          <div className="p-3 rounded-xl border border-border bg-background/70 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground">Frame &amp; Crop Harvest Calc</span>
              <span className="font-mono text-[11px] text-honey font-bold">
                Gross {calc.frameGrossKg.toFixed(1)} kg/hive
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Hive / Frame Type</label>
                <select
                  value={frameType}
                  onChange={(e) => {
                    setFrameType(e.target.value);
                    const spec = FRAME_TYPES.find((f) => f.name === e.target.value);
                    if (spec && !isDeviceSynced) setTareWeightKg(spec.defaultTareKg);
                  }}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground"
                >
                  {FRAME_TYPES.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name} ({f.kgPerFrame}kg)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Region (Reserve)</label>
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground"
                >
                  {Object.entries(REGION_RESERVE_KG).map(([rName, kg]) => (
                    <option key={rName} value={rName}>
                      {rName} ({kg}kg)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Honey Frames</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={honeyFramesPerHive}
                  onChange={(e) => setHoneyFramesPerHive(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Capped Fill %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={frameFillPct}
                  onChange={(e) => setFrameFillPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Extract Loss %</label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={extractionLossPct}
                  onChange={(e) => setExtractionLossPct(Math.max(0, Math.min(25, Number(e.target.value) || 0)))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-semibold"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="col-span-2">
                <label className="text-[11px] text-muted-foreground block mb-0.5">Primary Crop / Forage</label>
                <select
                  value={crop}
                  onChange={(e) => setCrop(e.target.value)}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground"
                >
                  {CROP_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Acres (opt.)</label>
                <input
                  type="number"
                  min={0}
                  value={acres}
                  onChange={(e) => setAcres(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono font-semibold"
                />
              </div>
            </div>
            {acres > 0 && (
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/50 text-muted-foreground">
                <span>Frames/acre: <strong className="text-foreground">{calc.framesPerAcreStandard}</strong> std</span>
                <span>Precision reach: <strong className="text-foreground">{calc.framesPerAcrePrecision}</strong> f/ac</span>
                {onOpenPlanning && (
                  <button type="button" onClick={onOpenPlanning} className="text-honey font-semibold underline">
                    Plan Pollination
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Colony Available Date Picker */}
          <div>
            <label className="text-xs font-medium text-foreground mb-1 flex items-center justify-between">
              <span>Colony Available Date</span>
              <span className="text-xs text-muted-foreground font-mono">
                Date colonies enter site
              </span>
            </label>
            <input
              type="date"
              value={colonyAvailableDate}
              onChange={(e) => setColonyAvailableDate(e.target.value)}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-honey/30"
            />
          </div>

          {/* Target Honey Extraction Date */}
          <div>
            <label className="text-xs font-medium text-foreground mb-1 flex items-center justify-between">
              <span>Target Harvest / Pull Date</span>
              <span className="text-xs text-muted-foreground font-mono">
                Super pulling window
              </span>
            </label>
            <input
              type="date"
              value={targetHarvestDate}
              onChange={(e) => setTargetHarvestDate(e.target.value)}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-honey/30"
            />
          </div>

          {/* Nectar Flow Cycle Days */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1">
              <span className="text-muted-foreground">Bloom Flow Cycle Duration</span>
              <span className="font-bold text-foreground font-mono">{bloomDays} days</span>
            </div>
            <input
              type="range"
              min={5}
              max={90}
              value={bloomDays}
              onChange={(e) => setBloomDays(Number(e.target.value))}
              className="w-full accent-honey"
            />
          </div>

          {/* Dynamic Available Flow Banner */}
          <div className="p-3 rounded-xl border border-honey/30 bg-honey/5 space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-foreground">Effective Foraging Days:</span>
              <span className="font-bold text-honey text-sm font-mono">
                {calc.effectiveFlowDays} days
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Colonies on-site for {calc.daysAvailable} days during a {bloomDays}-day bloom window.
              Flow capture index: <strong>{(calc.availabilityFactor * 100).toFixed(0)}%</strong>.
            </p>
          </div>

          {/* Brood Frames & Farrar's Colony Strength */}
          <div className="pt-2 border-t border-border/50 space-y-3">
            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="text-muted-foreground">Brood Chamber Frames</span>
                <span className="font-bold text-foreground font-mono">
                  {broodFrames} / 12 Frames
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={12}
                value={broodFrames}
                onChange={(e) => handleBroodChange(Number(e.target.value))}
                className="w-full accent-honey"
              />
            </div>

            <div>
              <div className="flex justify-between items-center text-xs mb-1">
                <span className="text-muted-foreground">Colony Population Strength</span>
                <span className="font-bold text-honey font-mono">{colonyStrength}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={120}
                value={colonyStrength}
                onChange={(e) => setColonyStrength(Number(e.target.value))}
                className="w-full accent-honey"
              />
              <div className="flex justify-between text-xs text-muted-foreground mt-0.5">
                <span>Weak (20%)</span>
                <span>Standard (80%)</span>
                <span>Hyper-Colony (120%)</span>
              </div>
            </div>

            {/* Weight Scale Net Surplus Dynamics Display */}
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
              <div>
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-emerald-600" /> Net Scale Honey Surplus:
                </span>
                <span className="text-xs text-muted-foreground">
                  Load Cell ({scaleWeightKg.toFixed(1)} kg) − Tare ({tareWeightKg.toFixed(1)} kg)
                </span>
              </div>
              <div className="text-right">
                <span className="font-mono font-bold text-emerald-600 text-sm block">
                  {calc.currentSurplusKg.toFixed(1)} kg Net
                </span>
                <span className="text-xs text-emerald-700/80 dark:text-emerald-300 font-mono">
                  +{calc.dailyDynamicsGainKg.toFixed(2)} kg/d influx
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Column 2: IoT Weight Scale Telemetry & Bioclimatic Dynamics */}
        <div className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card/60 shadow-sm space-y-4">
          <div className="border-b border-border/50 pb-2">
            <h3 className="text-sm font-sans font-bold text-foreground flex items-center gap-1.5">
              <Bug className="w-4 h-4 text-amber-600" /> Anomalies, Weather &amp; IoT Scale
            </h3>
            <p className="text-xs text-muted-foreground">
              Account for Varroa, drought, pests, disease, pesticides, and live scale/weather vitals.
            </p>
          </div>

          {/* Biological & Environmental Anomalies Panel */}
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Field Anomaly Modifiers
              </span>
              <span className={`font-mono text-[11px] font-bold ${calc.totalAnomalyPenaltyPct > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                {calc.totalAnomalyPenaltyPct > 0 ? `-${calc.totalAnomalyPenaltyPct}% yield impact` : "No penalty"}
              </span>
            </div>

            {/* Varroa Load % */}
            <div>
              <div className="flex justify-between items-center text-[11px] mb-0.5">
                <span className="text-muted-foreground">Varroa Mite Load (300-bee wash %)</span>
                <span className={`font-mono font-bold ${varroaLoadPct >= 3 ? "text-rose-600" : varroaLoadPct >= 2 ? "text-amber-600" : "text-emerald-600"}`}>
                  {varroaLoadPct.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={0.5}
                value={varroaLoadPct}
                onChange={(e) => setVarroaLoadPct(Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </div>

            {/* Drought & Pest Selectors */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Drought / Dearth</label>
                <select
                  value={droughtSeverity}
                  onChange={(e) => setDroughtSeverity(e.target.value as SeverityLevel)}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground"
                >
                  <option value="none">None (Normal rains)</option>
                  <option value="mild">Mild Dry Spell (-25%)</option>
                  <option value="severe">Severe Drought (-60%)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground block mb-0.5">Pests / Predators</label>
                <select
                  value={pestPressure}
                  onChange={(e) => setPestPressure(e.target.value as PestPressureLevel)}
                  className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground"
                >
                  <option value="none">None / Controlled</option>
                  <option value="moderate">Moderate SHB/Ants (-15%)</option>
                  <option value="severe">Severe Raid/Moth (-40%)</option>
                </select>
              </div>
            </div>

            {/* Acute Anomaly Toggles */}
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {[
                { label: "Brood Disease (-35%)", active: broodDiseaseDetected, toggle: () => setBroodDiseaseDetected((v) => !v) },
                { label: "Queenless (-45%)", active: queenlessDetected, toggle: () => setQueenlessDetected((v) => !v) },
                { label: "Pesticide Drift (-45%)", active: pesticideDriftEvent, toggle: () => setPesticideDriftEvent((v) => !v) },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={chip.toggle}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                    chip.active
                      ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                      : "bg-background text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {chip.active ? "● " : "+ "}
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Temperature Input */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1">
              <span className="text-muted-foreground flex items-center gap-1">
                <Thermometer className="w-3.5 h-3.5 text-orange-500" /> Hive Internal / Ambient Temp
              </span>
              <span className="font-bold text-foreground font-mono">{tempC.toFixed(1)} °C</span>
            </div>
            <input
              type="range"
              min={10}
              max={42}
              step={0.5}
              value={tempC}
              onChange={(e) => setTempC(Number(e.target.value))}
              className="w-full accent-orange-500"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Too Cold (10°C)</span>
              <span className="text-emerald-600 font-semibold">Optimal Brood (34.5°C)</span>
              <span>Heat Stress (40°C)</span>
            </div>
          </div>

          {/* Humidity Input */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1">
              <span className="text-muted-foreground flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5 text-blue-500" /> Relative Humidity
              </span>
              <span className="font-bold text-foreground font-mono">{humidityPct}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              value={humidityPct}
              onChange={(e) => setHumidityPct(Number(e.target.value))}
              className="w-full accent-blue-500"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Arid (20%)</span>
              <span className="text-emerald-600 font-semibold">Optimal Ripening (55-65%)</span>
              <span>Humid (95%)</span>
            </div>
          </div>

          {/* Live Weight Scale Telemetry & Hardware Tare */}
          <div className="p-3 rounded-xl bg-background/80 border border-border space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-emerald-600" /> Gross Scale Reading
              </span>
              <span className="font-mono font-bold text-emerald-600 text-sm">
                {scaleWeightKg.toFixed(1)} kg
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={90}
              step={0.5}
              value={scaleWeightKg}
              onChange={(e) => setScaleWeightKg(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div>
                <label className="text-muted-foreground block mb-0.5">Equipment Tare (kg)</label>
                <input
                  type="number"
                  step={0.5}
                  min={10}
                  max={40}
                  value={tareWeightKg}
                  onChange={(e) => setTareWeightKg(Number(e.target.value))}
                  className="w-full h-7 rounded-lg border border-border bg-background px-2 text-xs font-mono font-semibold"
                />
                <span className="text-xs text-muted-foreground">Boxes + brood cluster tare</span>
              </div>
              <div>
                <label className="text-muted-foreground block mb-0.5">Diurnal Influx (kg/d)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0.0}
                  max={5.0}
                  value={scaleDailyGainKg}
                  onChange={(e) => setScaleDailyGainKg(Number(e.target.value))}
                  className="w-full h-7 rounded-lg border border-border bg-background px-2 text-xs font-mono font-semibold text-emerald-600"
                />
                <span className="text-xs text-muted-foreground">Load cell net daily delta</span>
              </div>
            </div>
          </div>

          {/* Barometric Pressure (hPa) */}
          <div className="pt-1">
            <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1">
              <Gauge className="w-3 h-3 text-honey" /> Barometric Pressure (hPa)
            </label>
            <input
              type="number"
              value={pressureHpa}
              onChange={(e) => setPressureHpa(Number(e.target.value))}
              className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs font-mono font-semibold text-foreground"
            />
            <span className="text-xs text-muted-foreground mt-0.5 block">
              {pressureHpa >= 1012 ? "High (Clear Flight Window)" : pressureHpa >= 1007 ? "Normal Pressure" : "Low (Storm Risk)"}
            </span>
          </div>

          {/* Florage Nectar Rating */}
          <div>
            <div className="flex justify-between items-center text-xs mb-1">
              <span className="text-muted-foreground">Florage & Nectar Flow Score</span>
              <span className="font-bold text-foreground font-mono">{nectarScore} / 10</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={nectarScore}
              onChange={(e) => setNectarScore(Number(e.target.value))}
              className="w-full accent-honey"
            />
          </div>

          {/* Secondary Weather (Wind & Rain) */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">
                Wind Velocity (km/h)
              </label>
              <input
                type="number"
                value={windKmh}
                onChange={(e) => setWindKmh(Number(e.target.value))}
                className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">
                Precipitation (mm/d)
              </label>
              <input
                type="number"
                value={precipMm}
                onChange={(e) => setPrecipMm(Number(e.target.value))}
                className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
              />
            </div>
          </div>

          {/* Honey Market Value */}
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">
              Bulk Honey Price / kg (KES)
            </label>
            <input
              type="number"
              value={pricePerKg}
              onChange={(e) => setPricePerKg(Number(e.target.value))}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
            />
          </div>

          {/* Radar Bottleneck Analysis */}
          <div className="pt-2 border-t border-border/50">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Bioclimatic Limiting Factors
            </h4>
            <div className="w-full h-44">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="hsl(var(--border))" />
                  <PolarAngleAxis dataKey="k" stroke="hsl(var(--muted-foreground))" fontSize={9} />
                  <PolarRadiusAxis
                    domain={[0, 100]}
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={8}
                  />
                  <Radar
                    name="Factor %"
                    dataKey="v"
                    stroke="#D97706"
                    fill="#F59E0B"
                    fillOpacity={0.25}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Column 3: Outcomes, Flow Curve & Math Verification */}
        <div className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card/60 shadow-sm flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between border-b border-border/50 pb-2 mb-3">
              <h3 className="text-sm font-sans font-bold text-honey flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> Projected Crop Outcomes
              </h3>
              <span className="text-xs font-bold text-muted-foreground">
                {hivesCount} {hivesCount === 1 ? "Colony" : "Colonies"}
              </span>
            </div>

            {/* 4 Realistic Stat Cards */}
            <div className="grid grid-cols-2 gap-2.5 mb-4">
              <div
                className={`p-3.5 rounded-xl border shadow-sm ${
                  calc.belowAnnualThreshold
                    ? "border-rose-500/50 bg-rose-500/10"
                    : "border-border bg-background/90"
                }`}
              >
                <span className="text-[11px] uppercase font-bold text-muted-foreground block">
                  Annual Yield / Hive
                </span>
                <span
                  className={`text-2xl font-sans font-bold block my-0.5 ${
                    calc.belowAnnualThreshold ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"
                  }`}
                >
                  {calc.realisticAnnualPerHiveKg.toFixed(1)} <span className="text-xs font-bold">kg/yr</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {calc.belowAnnualThreshold
                    ? `Below ${lowHarvestThresholdKgPerYear.toFixed(1)}kg threshold!`
                    : `${calc.realisticAnnualPerActiveHiveKg.toFixed(1)}kg per surviving hive`}
                </span>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-background/90 shadow-sm">
                <span className="text-[11px] uppercase font-bold text-muted-foreground block">
                  Season / Hive (Real)
                </span>
                <span className="text-2xl font-sans font-bold text-honey block my-0.5">
                  {calc.realisticSeasonPerTotalHiveKg.toFixed(1)} <span className="text-xs font-bold">kg</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  P10–P90: {calc.p10SeasonPerHiveKg.toFixed(1)}–{calc.p90SeasonPerHiveKg.toFixed(1)} kg
                </span>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-background/90 shadow-sm">
                <span className="text-[11px] uppercase font-bold text-muted-foreground block">
                  Total Apiary Crop
                </span>
                <span className="text-xl font-sans font-bold text-foreground block my-0.5">
                  {calc.totalSeasonHarvestKg.toLocaleString()} <span className="text-xs font-bold">kg/szn</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  ~{calc.totalAnnualHarvestKg.toLocaleString()} kg/yr ({calc.effectiveYieldUnits.toFixed(1)}/{calc.totalHives} hives)
                </span>
              </div>

              <div className="p-3.5 rounded-xl border border-border bg-background/90 shadow-sm">
                <span className="text-[11px] uppercase font-bold text-muted-foreground block">
                  Realistic Revenue
                </span>
                <span className="text-xl font-sans font-bold text-emerald-600 block my-0.5">
                  KES {calc.seasonRevenueKes.toLocaleString()}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  ~KES {calc.annualRevenueKes.toLocaleString()}/yr @ {pricePerKg}
                </span>
              </div>
            </div>

            {/* Active Anomalies & Losses Breakdown */}
            <div className="mb-4 p-3 rounded-xl border border-border bg-background/80 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  Active Anomalies &amp; Attrition ({calc.anomalies.length})
                </span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  Reserve: {calc.reserveHeldBackKg}kg · Loss: {extractionLossPct}%
                </span>
              </div>
              {calc.anomalies.length === 0 ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  No active biological, mortality, or severe weather anomalies logged. Ethical 50/50 reserve and {extractionLossPct}% extraction loss still applied.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {calc.anomalies.map((a) => (
                    <div
                      key={a.id}
                      className={`p-2 rounded-lg border text-[11px] ${
                        a.severity === "critical"
                          ? "border-rose-500/35 bg-rose-500/10"
                          : a.severity === "warning"
                            ? "border-amber-500/35 bg-amber-500/10"
                            : "border-border bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold text-foreground">
                        <span>{a.label}</span>
                        <span className={a.severity === "critical" ? "text-rose-600" : "text-amber-700 dark:text-amber-300"}>
                          -{a.penaltyPct}%
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-0.5">{a.mitigation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Daily Cumulative Extraction Curve */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-emerald-600" />
                  Cumulative Scale Honey Accumulation (kg)
                </span>
                <span className="text-xs text-muted-foreground font-mono">
                  Base Surplus: {calc.currentSurplusKg.toFixed(1)}kg → D{calc.effectiveFlowDays} ({calc.seasonKg.toFixed(1)}kg)
                </span>
              </div>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyCurve} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="scaleGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                    <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={9} />
                    <YAxis tickLine={false} axisLine={false} fontSize={9} />
                    <Tooltip
                      contentStyle={{ background: "hsl(var(--card))", color: "hsl(var(--card-foreground))", border: "1px solid hsl(var(--border))", borderRadius: "10px", fontSize: "11px" }}
                      formatter={(val: any, name?: any) => [
                        `${val} kg`,
                        name === "cum" ? "Total Honey on Scale" : "Daily Inflow",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="cum"
                      stroke="#059669"
                      strokeWidth={2.5}
                      fill="url(#scaleGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Realistic Math & 50/50 Ethical Reserve Transparency Panel */}
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-muted-foreground space-y-1.5">
            <span className="font-bold text-emerald-700 dark:text-emerald-400 text-xs block flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Realistic Ethical Formula Breakdown
            </span>
            <p className="leading-relaxed text-foreground/90">
              <strong>Gross</strong> ({calc.blendedGrossPerHiveKg.toFixed(1)} kg) → <strong>50/50 Ethical Cap</strong> ({calc.ethicalCapPerHiveKg.toFixed(1)} kg after {calc.reserveHeldBackKg} kg reserve) → <strong>Anomalies</strong> (×{calc.anomalyMultiplier.toFixed(2)}) → <strong>−{extractionLossPct}% Extraction</strong> = <strong>{calc.realisticSeasonPerActiveHiveKg.toFixed(1)} kg/active hive</strong>.
            </p>
            <p className="text-xs text-muted-foreground">
              Diluted across {calc.totalHives} registered hives ({calc.deadHivesCount} dead, {calc.weakHivesCount} weak, {abscondingRatePct}% absconding): <strong>{calc.realisticSeasonPerTotalHiveKg.toFixed(2)} kg/hive/season</strong> · <strong>{calc.realisticAnnualPerHiveKg.toFixed(2)} kg/hive/year</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Ceba AI Deep Forecast Drawer (from unified Harvest Calculator) */}
      {aiOpen && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-500/35 bg-card/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-bold text-foreground">
                Ceba AI Realistic Harvest &amp; Survival Assessment
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setAiOpen(false)}
              className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {aiLoading && !aiText ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
              <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
              Running realistic mortality, anomaly &amp; ethical reserve assessment...
            </div>
          ) : (
            <div className="prose prose-sm dark:prose-invert max-w-none text-xs">
              <MarkdownRenderer content={aiText} />
            </div>
          )}
        </div>
      )}

      {/* --- ENHANCED HISTORY SECTION: USER APIARIES & DEVICE-LINKED HIVES --- */}
      <div className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-card/60 shadow-sm space-y-4">
        {/* History Header & Tab Switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div>
            <h3 className="text-base font-sans font-bold text-foreground flex items-center gap-2">
              <History className="w-5 h-5 text-honey" />
              Apiary & Hive Hardware History
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              History of user apiaries, connected IoT devices, real-time sensor vitals, and past
              harvest yields.
            </p>
          </div>

          {/* History Mode Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-muted/60 rounded-xl border border-border/60 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setHistoryTab("apiaries")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                historyTab === "apiaries"
                  ? "bg-background text-foreground shadow-sm border border-border/80"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Boxes className="w-3.5 h-3.5 text-honey" />
              Apiaries & Device-Linked Hives
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-honey/15 text-honey font-bold">
                {apiaryHistoryList.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryTab("projections")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                historyTab === "projections"
                  ? "bg-background text-foreground shadow-sm border border-border/80"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-muted-foreground" />
              Saved Projection Scenarios
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground font-bold">
                {runs.length}
              </span>
            </button>
          </div>
        </div>

        {/* TAB 1: APIARIES & DEVICE-LINKED HIVES */}
        {historyTab === "apiaries" && (
          <div className="space-y-4">
            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-xl bg-background/70 border border-border/60">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="Filter by apiary, hive name, or device serial..."
                  className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-honey/50"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={historyApiaryFilter}
                  onChange={(e) => setHistoryApiaryFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs rounded-lg border border-border bg-background text-foreground focus:outline-none"
                >
                  <option value="all">All Apiaries ({apiaryHistoryList.length})</option>
                  {apiaryHistoryList.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center border border-border rounded-lg p-0.5 bg-background">
                  <button
                    type="button"
                    onClick={() => setHistoryDeviceFilter("all")}
                    className={`px-2 py-1 text-xs rounded font-medium transition-colors ${
                      historyDeviceFilter === "all"
                        ? "bg-muted font-bold text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All Hives
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryDeviceFilter("linked")}
                    className={`px-2 py-1 text-xs rounded font-medium flex items-center gap-1 transition-colors ${
                      historyDeviceFilter === "linked"
                        ? "bg-emerald-500/15 text-emerald-600 font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Device-Linked ({totalLinkedHivesCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryDeviceFilter("unsynced")}
                    className={`px-2 py-1 text-xs rounded font-medium transition-colors ${
                      historyDeviceFilter === "unsynced"
                        ? "bg-muted font-bold text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Unsynced
                  </button>
                </div>

                <button
                  type="button"
                  onClick={loadApiaryDeviceHistory}
                  disabled={isLoadingHistory}
                  className="h-8 w-8 rounded-lg border border-border hover:bg-muted flex items-center justify-center text-muted-foreground"
                  title="Refresh Apiary & Device Data"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingHistory ? "animate-spin text-honey" : ""}`}
                  />
                </button>
              </div>
            </div>

            {/* Apiaries List */}
            <div className="space-y-4">
              {filteredApiaries.map((apiary) => {
                const linkedHives = apiary.hives.filter((h) => !!h.device);
                const totalHarvestKg = apiary.hives.reduce(
                  (sum, h) => sum + (h.harvestSummary?.totalKg || 0),
                  0,
                );

                return (
                  <div
                    key={apiary.id}
                    className="p-4 sm:p-5 rounded-2xl border border-border/80 bg-background/80 shadow-sm space-y-3"
                  >
                    {/* Apiary Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/50 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-honey/10 border border-honey/30 flex items-center justify-center text-honey flex-shrink-0">
                          <MapPin className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-sans font-bold text-foreground">
                            {apiary.name}
                          </h4>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {apiary.latitude !== null && apiary.longitude !== null && (
                              <span>
                                Lat {apiary.latitude.toFixed(4)}, Lng {apiary.longitude.toFixed(4)}
                              </span>
                            )}
                            {apiary.notes && <span>· {apiary.notes}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-muted font-medium text-foreground">
                          {apiary.hives.length} {apiary.hives.length === 1 ? "Hive" : "Hives"}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 font-medium flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {linkedHives.length} Device Synced
                        </span>
                        {totalHarvestKg > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-honey/10 text-honey border border-honey/20 font-medium">
                            {totalHarvestKg.toFixed(1)} kg Recorded Crop
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Hives Grid inside this Apiary */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                      {apiary.hives.map((hive) => {
                        const isExpanded = expandedHiveHistoryId === hive.id;
                        const hasDevice = !!hive.device;

                        return (
                          <div
                            key={hive.id}
                            className={`p-3.5 rounded-xl border transition-all ${
                              hasDevice
                                ? "border-honey/30 bg-card/80 hover:border-honey/60"
                                : "border-border/60 bg-muted/20"
                            }`}
                          >
                            {/* Hive Title & Metadata */}
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div>
                                <h5 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                  {hive.name}
                                  {hive.hive_code && (
                                    <span className="font-mono text-xs text-muted-foreground font-normal">
                                      [{hive.hive_code}]
                                    </span>
                                  )}
                                </h5>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                                  <span>{hive.max_brood_frames} Brood Frames</span>
                                  {hive.queen_breeding_year && (
                                    <span>· {hive.queen_breeding_year} Queen</span>
                                  )}
                                  {hive.queen_origin && <span>({hive.queen_origin})</span>}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleProjectFromHistoryHive(hive)}
                                className="px-2.5 py-1 rounded-lg bg-honey/10 hover:bg-honey/20 text-honey border border-honey/30 text-xs font-semibold flex items-center gap-1 transition-all shadow-xs"
                                title="Load this hive's vitals into the yield projection calculator"
                              >
                                <TrendingUp className="w-3 h-3" />
                                Project From Hive
                              </button>
                            </div>

                            {/* Linked Hardware Device Information */}
                            <div className="mb-2.5">
                              {hasDevice ? (
                                <div className="p-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-xs space-y-1">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5 font-medium text-emerald-700">
                                      <Cpu className="w-3.5 h-3.5 text-emerald-600" />
                                      <span className="truncate pointer-events-none select-none">
                                        {hive.device?.label || "Connected Hardware"}
                                      </span>
                                    </div>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-bold bg-emerald-500/10 text-emerald-600">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                      ONLINE
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground pt-0.5">
                                    <span className="font-mono">S/N: {hive.device?.serial}</span>
                                    <span className="capitalize">
                                      {hive.device?.link_type || "IoT Bus"}
                                    </span>
                                    {hive.device?.battery_pct !== null &&
                                      hive.device?.battery_pct !== undefined && (
                                        <span className="flex items-center gap-1 text-emerald-600 font-semibold">
                                          <Battery className="w-3 h-3" /> {hive.device.battery_pct}%
                                        </span>
                                      )}
                                    <span>Seen: {formatTimestamp(hive.device?.last_seen_at)}</span>
                                  </div>
                                </div>
                              ) : (
                                <div className="p-2 rounded-lg bg-muted/40 border border-border/60 text-xs flex items-center justify-between">
                                  <div className="flex items-center gap-1.5 text-muted-foreground">
                                    <WifiOff className="w-3.5 h-3.5 text-muted-foreground" />
                                    <span>No hardware device synced</span>
                                  </div>
                                  <span className="text-xs text-muted-foreground">
                                    Manual Data
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Live/Latest Telemetry Readings Snapshot */}
                            {hive.latestMeasurement && (
                              <div className="mb-2.5">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
                                  <div className="p-1.5 rounded-lg bg-background border border-border/70">
                                    <span className="text-xs text-muted-foreground block">
                                      Temp
                                    </span>
                                    <span className="text-xs font-mono font-bold text-foreground">
                                      {typeof hive.latestMeasurement.temperature_c === "number"
                                        ? `${hive.latestMeasurement.temperature_c.toFixed(1)}°`
                                        : "—"}
                                    </span>
                                  </div>

                                  <div className="p-1.5 rounded-lg bg-background border border-border/70">
                                    <span className="text-xs text-muted-foreground block">
                                      Humidity
                                    </span>
                                    <span className="text-xs font-mono font-bold text-foreground">
                                      {typeof hive.latestMeasurement.humidity_pct === "number"
                                        ? `${hive.latestMeasurement.humidity_pct}%`
                                        : "—"}
                                    </span>
                                  </div>

                                  <div className="p-1.5 rounded-lg bg-background border border-border/70">
                                    <span className="text-xs text-muted-foreground block">
                                      Pressure
                                    </span>
                                    <span className="text-xs font-mono font-bold text-foreground">
                                      {typeof hive.latestMeasurement.pressure_hpa === "number"
                                        ? `${hive.latestMeasurement.pressure_hpa}`
                                        : "1013"}
                                    </span>
                                  </div>

                                  <div className="p-1.5 rounded-lg bg-background border border-border/70">
                                    <span className="text-xs text-muted-foreground block">
                                      Scale Wt
                                    </span>
                                    <span className="text-xs font-mono font-bold text-emerald-600">
                                      {typeof hive.latestMeasurement.weight_kg === "number"
                                        ? `${hive.latestMeasurement.weight_kg.toFixed(1)}kg`
                                        : "—"}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-xs text-muted-foreground block mt-1 text-right">
                                  Data recorded:{" "}
                                  {formatTimestamp(hive.latestMeasurement.recorded_at)}
                                </span>
                              </div>
                            )}

                            {/* Past Extraction & Harvest History */}
                            {hive.harvestSummary && hive.harvestSummary.totalKg > 0 && (
                              <div className="p-2 rounded-lg bg-honey/5 border border-honey/20 text-xs flex items-center justify-between text-muted-foreground mb-2">
                                <span className="flex items-center gap-1 font-semibold text-honey">
                                  <Package className="w-3 h-3" /> Past Extractions:
                                </span>
                                <span>
                                  <strong>{hive.harvestSummary.totalKg.toFixed(1)} kg</strong>{" "}
                                  across {hive.harvestSummary.harvestCount} batches
                                  {hive.harvestSummary.avgMoisture
                                    ? ` · ${hive.harvestSummary.avgMoisture}% moist.`
                                    : ""}
                                </span>
                              </div>
                            )}

                            {/* Expandable Measurement Log */}
                            {hive.measurementsHistory.length > 1 && (
                              <div className="pt-1 border-t border-border/40">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedHiveHistoryId(isExpanded ? null : hive.id)
                                  }
                                  className="w-full text-xs text-muted-foreground hover:text-foreground flex items-center justify-between py-0.5"
                                >
                                  <span>
                                    {isExpanded
                                      ? "Hide Data Timeline"
                                      : "View Recent Sensor Logs"}{" "}
                                    ({hive.measurementsHistory.length} logs)
                                  </span>
                                  {isExpanded ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>

                                {isExpanded && (
                                  <div className="mt-2 space-y-1 max-h-36 overflow-y-auto pr-1">
                                    <table className="w-full text-xs">
                                      <thead className="text-muted-foreground border-b border-border/40">
                                        <tr>
                                          <th className="text-left py-1">Time</th>
                                          <th className="text-right py-1">Temp</th>
                                          <th className="text-right py-1">Hum</th>
                                          <th className="text-right py-1">Weight</th>
                                          <th className="text-right py-1">Source</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {hive.measurementsHistory.map((m) => (
                                          <tr
                                            key={m.id}
                                            className="border-b border-border/30 hover:bg-muted/30"
                                          >
                                            <td className="py-1 text-muted-foreground">
                                              {formatTimestamp(m.recorded_at)}
                                            </td>
                                            <td className="text-right font-mono font-medium text-foreground">
                                              {m.temperature_c ?? "—"}°C
                                            </td>
                                            <td className="text-right font-mono font-medium text-foreground">
                                              {m.humidity_pct ?? "—"}%
                                            </td>
                                            <td className="text-right font-mono font-bold text-emerald-600">
                                              {m.weight_kg ?? "—"}kg
                                            </td>
                                            <td className="text-right text-muted-foreground capitalize">
                                              {m.source || "iot"}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filteredApiaries.length === 0 && (
                <div className="p-8 text-center rounded-xl border border-dashed border-border bg-muted/20 text-xs text-muted-foreground space-y-2">
                  <p className="font-medium text-foreground">No user apiaries or hives found.</p>
                  <p>
                    Log your colonies in the Apiaries & Hives section to track real-time data,
                    IoT sensors, and historical harvest yields.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: SAVED PROJECTION SCENARIOS */}
        {historyTab === "projections" && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground border-b border-border">
                <tr>
                  <th className="text-left py-2">Scenario / Hive</th>
                  <th className="text-right py-2">Flow Days</th>
                  <th className="text-right py-2">kg / Hive</th>
                  <th className="text-right py-2">Total Crop</th>
                  <th className="text-right py-2">Est. Revenue</th>
                  <th className="text-right py-2">Calculated On</th>
                  <th className="text-right py-2"></th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-t border-border/60 hover:bg-muted/20">
                    <td className="py-2 font-medium text-foreground">{r.label}</td>
                    <td className="text-right py-2 text-muted-foreground font-mono">
                      {r.inputs?.effectiveFlowDays ?? "—"}d
                    </td>
                    <td className="text-right py-2 text-foreground font-mono font-bold">
                      {r.outputs?.seasonKg ?? "—"} kg
                    </td>
                    <td className="text-right py-2 text-honey font-mono font-bold">
                      {Number(r.outputs?.totalKg ?? 0).toLocaleString()} kg
                    </td>
                    <td className="text-right py-2 text-emerald-600 font-mono font-bold">
                      KES {Number(r.outputs?.revenue ?? 0).toLocaleString()}
                    </td>
                    <td className="text-right py-2 text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()}
                    </td>
                    <td className="text-right py-2">
                      <button
                        onClick={() => handleDeleteRun(r.id)}
                        className="text-destructive hover:opacity-80 p-1"
                        title="Delete Scenario"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {runs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      No projection scenarios saved yet. Configure a projection above and click
                      "Save Projection".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Synced Pollination × VPD Nectar Viscosity Dual-Revenue Card */}
      <DualPollinationHoneyCard />
    </div>
  );

  if (embedded) return content;

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-card border border-border/60 rounded-2xl w-full max-w-6xl shadow-2xl p-4 sm:p-6 overflow-y-auto max-h-[92vh] my-auto">
        {content}
      </div>
    </div>
  );
}

function DualPollinationHoneyCard() {
  const [ctx, setCtx] = useState<SharedPollinationContext>(() => loadSharedPollinationContext());
  useEffect(() => subscribePollinationContext(setCtx), []);
  const causality = useMemo(() => computeCropYieldCausality(ctx), [ctx]);
  const vpdAdjustedSurplusHoneyKg = Math.round(
    causality.crop.surplusHoneyKgPerHa *
      ctx.hectares *
      causality.factors.etaNectarViscosity *
      causality.factors.etaFlightForage
  );

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Synced Crop Nectar Viscosity (VPD) × Dual Honey &amp; Pollination Economics
          </div>
          <div className="text-xs text-muted-foreground">
            {causality.crop.name} ({ctx.hectares} ha · {ctx.hives} hives) · VPD{" "}
            <strong className="text-foreground">{causality.vpdKpa.toFixed(2)} kPa</strong> · Nectar Flow Efficiency{" "}
            <strong className="text-foreground">{Math.round(causality.factors.etaNectarViscosity * 100)}%</strong>
          </div>
        </div>
        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
          Crop Pollination Lift: +${causality.realizedGrossRevenueLiftUsd.toLocaleString()} USD
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-2.5 rounded-xl bg-background/80 border border-border">
          <div className="text-xs uppercase text-muted-foreground">VPD-Adjusted Surplus Honey</div>
          <div className="text-base font-bold text-amber-600">{vpdAdjustedSurplusHoneyKg.toLocaleString()} kg</div>
          <div className="text-xs text-muted-foreground">Base {causality.crop.surplusHoneyKgPerHa} kg/ha × nectar flow</div>
        </div>
        <div className="p-2.5 rounded-xl bg-background/80 border border-border">
          <div className="text-xs uppercase text-muted-foreground">Crop Harvest Gain</div>
          <div className="text-base font-bold text-emerald-600">+{causality.realizedIncrementalGainKg.toLocaleString()} kg</div>
          <div className="text-xs text-muted-foreground">{causality.realizedYieldKgPerHa.toLocaleString()} kg/ha realized</div>
        </div>
        <div className="p-2.5 rounded-xl bg-background/80 border border-border">
          <div className="text-xs uppercase text-muted-foreground">Recoverable Microclimate Gap</div>
          <div className="text-base font-bold text-foreground">+${causality.totalRecoverableUsd.toLocaleString()} USD</div>
          <div className="text-xs text-muted-foreground">Fix: {causality.attributions[0]?.driver}</div>
        </div>
      </div>
    </div>
  );
}
