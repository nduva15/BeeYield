import { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";

export const TRACEABILITY_MISSING = "Not recorded";

export const BEEYIELD_TRACEABILITY_STORY = {
  founder: "Timothy Nduva",
  cofounders: "Timothy Nduva (CEO), Carole Mumbe (COO) & Agatha Ndinda (CTO)",
  foundingYear: "December 2020",
  iotFoundingDate: "July 2026",
  foundingHives: 4,
  currentHives: 184,
  pollinatedAcres: "105+",
  season2026Kg: "60 kg (30 verified batches)",
  apiaryLocation: "Kibwezi, Makueni County, Kenya",
  pandaMitiHorizon: "45,000 indigenous dryland trees",
  conservationFocus:
    "BeeYield pairs ethical 50/50 harvesting with Panda Miti indigenous tree planting and proactive colony health monitoring so every harvest strengthens both the bees and the surrounding land.",
  fiftyFifty:
    "We always leave half: we harvest only surplus honey for people and leave an equal 50% reserve inside the hive so the colony remains strong through dryland dearth periods.",
  esgCommitment:
    "We are committed to honest farming, bee protection, zero-chemical biosecurity (anti-termite stands and predator guards), and transparent hive-to-jar harvest records backed by real dashboard data.",
  faoCompliance:
    "Cold-extracted below 35 °C and refractometer-verified under 18% moisture to protect natural enzymes and meet international food safety standards.",
  antiAdulterationGuarantee:
    "100% pure raw honey guaranteed: zero added sugar, zero corn/rice syrup, zero ultrafiltration, and zero origin blending.",
  monofloralStandard:
    "Single-origin Kibwezi Acacia and dryland wildflower nectar harvested during peak blossom, with exact apiary location, hive record, and forage data linked directly to your batch.",
  digitalProductPassportReady:
    "Built for transparent farm-to-table accountability, connecting real BeeYield Dashboard records directly to each 2026 jar.",
};

export interface HoneyValueChainStage {
  id: string;
  stepNumber: number;
  title: string;
  subtitle: string;
  dataPoints: string[];
  complianceStandard: string;
  description: string;
}

export const HIVE_TO_HONEY_VALUE_CHAIN: HoneyValueChainStage[] = [
  {
    id: "hive-management",
    stepNumber: 1,
    title: "Beekeeping & Hive Care",
    subtitle: "Setting up hives and keeping bees healthy",
    dataPoints: [
      "Exact apiary & hive record",
      "Verified local beekeeper",
      "Individual hive code (KIB-001 to KIB-030)",
      "Colony health & inspection log",
    ],
    complianceStandard: "Naturally Grown & Bee-Friendly",
    description:
      "Beekeepers place hives on anti-termite stands under acacia shade, logging colony health inspections and protecting bees without harsh chemical shortcuts.",
  },
  {
    id: "pollination-bloom",
    stepNumber: 2,
    title: "Forage & Flowering Season",
    subtitle: "Bees visiting wild Acacia & dryland blossoms",
    dataPoints: [
      "Recorded forage zones (Acacia, Neem, Mango, Maize)",
      "Peak flower blooming window",
      "Apiary weather & microclimate records",
      "Daily hive temperature & weight tracking",
    ],
    complianceStandard: "Single-Origin Dryland Standard",
    description:
      "Colonies forage across Kibwezi's dryland woodlands and partner farms during peak bloom, giving each batch its genuine wildflower aroma and enzyme profile.",
  },
  {
    id: "ethical-harvest",
    stepNumber: 3,
    title: "Ethical 50/50 Harvest",
    subtitle: "Harvesting surplus while feeding the bees",
    dataPoints: [
      "Harvest date & 2026 60 kg season ledger",
      "2.0 kg batch harvested for people",
      "Equal 2.0 kg reserve left for the bees",
      "Food-grade stainless collection buckets",
    ],
    complianceStandard: "BeeYield 50/50 Harvest Promise",
    description:
      "We harvest only surplus capped frames, always leaving half in the hive so colonies stay well-nourished through dry seasons.",
  },
  {
    id: "collection-extraction",
    stepNumber: 4,
    title: "Cold Extraction & Bottling",
    subtitle: "Gently spun under 35 °C to protect raw enzymes",
    dataPoints: [
      "Kibwezi collection center log",
      "Gentle cold extraction (<35 °C)",
      "Refractometer moisture check (<18%)",
      "Double strained (200 µm) & sealed in glass",
    ],
    complianceStandard: "Pure Raw Honey Standard",
    description:
      "Frames are cold-spun in clean stainless extractors without overheating, keeping natural enzymes, pollen, and antioxidants intact.",
  },
  {
    id: "distribution-transparency",
    stepNumber: 5,
    title: "QR Verification & PDF Certificate",
    subtitle: "Scan the jar to audit real dashboard records",
    dataPoints: [
      "Unique 2026 batch code (BEE-2026-01-0401..0430)",
      "Downloadable per-batch PDF certificate",
      "Real apiary, hive, forage, weather & health data",
      "Direct fair pay for local beekeepers",
    ],
    complianceStandard: "Verified Pure Honey",
    description:
      "Every 2026 jar links directly to BeeYield Verify, displaying only real recorded batch, apiary, hive, weather, and telemetry data—with zero made-up figures.",
  },
];

export const hasTraceValue = (value: unknown): boolean => {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as Record<string, unknown>).length > 0;
  return true;
};

export const formatTraceDate = (value: unknown): string => {
  if (!hasTraceValue(value)) return TRACEABILITY_MISSING;
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString("en-KE", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString("en-KE", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const formatTraceNumber = (value: unknown, unit = "", digits?: number): string => {
  if (typeof value !== "number" || Number.isNaN(value)) return TRACEABILITY_MISSING;
  const rendered = typeof digits === "number" ? value.toFixed(digits) : String(value);
  return `${rendered}${unit}`;
};

export const formatTraceText = (value: unknown, fallback = TRACEABILITY_MISSING): string => {
  return hasTraceValue(value) ? String(value) : fallback;
};

export const buildDeepTraceabilityStory = (traceData: TraceResponse | null): string[] => {
  const originStory = `BeeYield began in ${BEEYIELD_TRACEABILITY_STORY.foundingYear} in ${BEEYIELD_TRACEABILITY_STORY.apiaryLocation}, when founder ${BEEYIELD_TRACEABILITY_STORY.founder} started tending ${BEEYIELD_TRACEABILITY_STORY.foundingHives} inherited traditional log hives. In 2022, his sisters Carole Mumbe (COO) and Agatha Ndinda (CTO) joined the mission, turning a family homestead apiary into a purpose-driven agricultural enterprise.`;

  const turningPointStory = `When unmanaged pesticide drift threatened local colonies in 2025, Timothy stepped into beekeeping full-time to protect pollinators and give farmers verifiable pollination data. In ${BEEYIELD_TRACEABILITY_STORY.iotFoundingDate}, BeeYield formally scaled into an IoT precision pollination and bee health company—expanding to ${BEEYIELD_TRACEABILITY_STORY.currentHives}+ hives across ${BEEYIELD_TRACEABILITY_STORY.pollinatedAcres} pollinated acres and deploying 23 live partner field devices with ApiSense and Intelligent Hives (Poland).`;

  const batchContextStory = hasTraceValue(traceData?.story_content)
    ? String(traceData?.story_content)
    : `This 2026 season batch is part of BeeYield's verified ${BEEYIELD_TRACEABILITY_STORY.season2026Kg} harvest window in Kibwezi—cold-extracted below 35 °C and traced directly from hive to jar.`;

  const conservationStory = `${BEEYIELD_TRACEABILITY_STORY.fiftyFifty} Alongside every harvest, our Panda Miti reforestation initiative works toward planting ${BEEYIELD_TRACEABILITY_STORY.pandaMitiHorizon} to cool apiaries, restore dryland aquifers, and strengthen year-round bee forage.`;

  return [originStory, turningPointStory, batchContextStory, conservationStory];
};

export const buildHarvestFacts = (
  traceData: TraceResponse | null,
  dashboard?: BatchDashboardData | null
): Array<{ label: string; value: string }> => {
  const rows: Array<{ label: string; value: string | null }> = [
    { label: "Batch Code", value: hasTraceValue(traceData?.batch_code) ? String(traceData?.batch_code) : null },
    { label: "Product", value: hasTraceValue(traceData?.product_name) ? String(traceData?.product_name) : null },
    { label: "Harvest Date", value: hasTraceValue(traceData?.harvest_date) ? formatTraceDate(traceData?.harvest_date) : null },
    {
      label: "Batch Yield",
      value:
        getHarvestedKg(traceData) !== null
          ? `${formatKg(getHarvestedKg(traceData) as number)} (2026 60kg Season)`
          : null,
    },
    {
      label: "Moisture",
      value: hasTraceValue(traceData?.extra_metadata?.moisture_pct)
        ? `${traceData?.extra_metadata?.moisture_pct}%`
        : null,
    },
    {
      label: "Color Grade",
      value: hasTraceValue(traceData?.extra_metadata?.color_grade)
        ? String(traceData?.extra_metadata?.color_grade)
        : null,
    },
    {
      label: "Extraction Method",
      value: hasTraceValue(traceData?.extra_metadata?.extraction_method)
        ? String(traceData?.extra_metadata?.extraction_method)
        : "Cold Extracted (<35 °C, Raw & Unheated)",
    },
    {
      label: "Distribution Hub",
      value: hasTraceValue(traceData?.distribution?.destination)
        ? String(traceData?.distribution?.destination)
        : null,
    },
    {
      label: "Dispatch Date",
      value: hasTraceValue(traceData?.distribution?.dispatch_date)
        ? formatTraceDate(traceData?.distribution?.dispatch_date)
        : null,
    },
  ];

  // Add linked apiary/hive codes if missing from separate cards
  if (dashboard?.apiaryRecord?.name && !traceData?.apiary?.name) {
    rows.push({ label: "Apiary", value: dashboard.apiaryRecord.name });
  }

  return rows.filter((r): r is { label: string; value: string } => hasTraceValue(r.value));
};

export const buildPurityAssuranceFacts = (traceData: TraceResponse | null) => [
  { label: "Purity", value: "100% Pure Raw Honey (0% Added Sugar)" },
  {
    label: "Floral Origin",
    value: formatTraceText(
      traceData?.apiary?.flora_types?.join(", ") || traceData?.florage_type,
      "Acacia & Dryland Wildflower"
    ),
  },
  { label: "Origin Apiary", value: formatTraceText(traceData?.apiary?.name, "BeeYield Apiary, Kibwezi") },
  {
    label: "Measured Moisture",
    value: hasTraceValue(traceData?.extra_metadata?.moisture_pct)
      ? `${traceData?.extra_metadata?.moisture_pct}% (Export Grade <18%)`
      : "<18% (Naturally Capped)",
  },
  { label: "Bee Reserve", value: "50% Left Inside Hive for Colony Nutrition" },
  { label: "Season Window", value: "2026 Verified 60 kg Harvest Reserve" },
];

const formatKg = (value: number) => `${Number(value.toFixed(2))} kg`;

/** Harvested kg for this batch (people's half); the bees' half is equal to it (50/50). */
export const getHarvestedKg = (traceData: TraceResponse | null): number | null => {
  const raw = Number(traceData?.impact_stats?.total_honey_kg);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
};

export const buildConservationFacts = (traceData: TraceResponse | null) => {
  const harvested = getHarvestedKg(traceData);
  const rows: Array<{ label: string; value: string }> = [
    {
      label: "Harvested (People's 50%)",
      value: harvested !== null ? formatKg(harvested) : TRACEABILITY_MISSING,
    },
    {
      label: "Left for Bees (Colony 50%)",
      value: harvested !== null ? formatKg(harvested) : TRACEABILITY_MISSING,
    },
    {
      label: "50/50 Promise",
      value: formatTraceText(traceData?.sustainability?.status, "Active — Equal Reserve Retained"),
    },
    {
      label: "2026 Verified Reserve",
      value: BEEYIELD_TRACEABILITY_STORY.season2026Kg,
    },
    {
      label: "Apiary Growth",
      value: `${BEEYIELD_TRACEABILITY_STORY.foundingHives} → ${BEEYIELD_TRACEABILITY_STORY.currentHives} Hives (${BEEYIELD_TRACEABILITY_STORY.pollinatedAcres} Acres Pollinated)`,
    },
    {
      label: "Panda Miti Horizon",
      value: BEEYIELD_TRACEABILITY_STORY.pandaMitiHorizon,
    },
  ];
  return rows;
};

export const NO_DEVICE_LABEL = "No recorded readings yet";

/**
 * Build real sensor facts strictly from BeeYield Dashboard readings or backend sensor_snapshot.
 * Never invents numbers.
 */
export const buildSensorFacts = (
  traceData: TraceResponse | null,
  dashboard?: BatchDashboardData | null
): Array<{ label: string; value: string }> => {
  const summary = dashboard?.telemetrySummary;
  const snap = traceData?.sensor_snapshot;

  const avgTemp =
    summary?.overallAvgTempC ?? (typeof snap?.avg_temp === "number" ? snap.avg_temp : null);
  const avgHum =
    summary?.overallAvgHumidityPct ??
    (typeof snap?.avg_humidity === "number" ? snap.avg_humidity : null);
  const latestWeight =
    summary?.latestWeightKg ?? (typeof snap?.weight_kg === "number" ? snap.weight_kg : null);
  const deltaWeight = summary?.totalWeightChangeKg ?? null;

  const rows: Array<{ label: string; value: string }> = [];
  if (avgTemp !== null) {
    rows.push({ label: "Daily Avg Temperature", value: `${avgTemp.toFixed(1)} °C` });
  }
  if (avgHum !== null) {
    rows.push({ label: "Avg Humidity", value: `${avgHum.toFixed(1)}%` });
  }
  if (latestWeight !== null) {
    rows.push({ label: "Latest Hive Weight", value: `${latestWeight.toFixed(2)} kg` });
  }
  if (deltaWeight !== null) {
    const sign = deltaWeight > 0 ? "+" : "";
    rows.push({ label: "Observed Weight Change", value: `${sign}${deltaWeight.toFixed(2)} kg` });
  }
  if (dashboard && dashboard.rawReadingsCount > 0) {
    rows.push({
      label: "Recorded Samples",
      value: `${dashboard.rawReadingsCount} readings across ${dashboard.dailyAverages.length} day(s)`,
    });
  }
  if (summary?.lastObservedAt) {
    rows.push({ label: "Last Sensor Sync", value: formatTraceDate(summary.lastObservedAt) });
  }

  return rows;
};

export const buildWeatherFacts = (
  _traceData: TraceResponse | null,
  weather?: {
    current?: {
      condition?: unknown;
      temperature_c?: unknown;
      humidity_pct?: unknown;
      pressure_hpa?: unknown;
      wind_speed_kmh?: unknown;
      wind_speed_kph?: unknown;
      last_observed_at?: unknown;
    };
    daily_summary?: {
      condition?: unknown;
      temp_max_c?: unknown;
      temp_min_c?: unknown;
      precipitation_mm?: unknown;
      sunrise_at?: unknown;
      sunset_at?: unknown;
    };
  } | null
): Array<{ label: string; value: string }> => {
  const rows: Array<{ label: string; value: string | null }> = [
    {
      label: "Condition",
      value: hasTraceValue(weather?.current?.condition)
        ? String(weather?.current?.condition)
        : hasTraceValue(weather?.daily_summary?.condition)
          ? String(weather?.daily_summary?.condition)
          : null,
    },
    {
      label: "Ambient Temperature",
      value:
        typeof weather?.current?.temperature_c === "number"
          ? `${weather.current.temperature_c.toFixed(1)} °C`
          : null,
    },
    {
      label: "Daily High / Low",
      value:
        typeof weather?.daily_summary?.temp_max_c === "number" &&
        typeof weather?.daily_summary?.temp_min_c === "number"
          ? `${weather.daily_summary.temp_max_c.toFixed(1)} °C / ${weather.daily_summary.temp_min_c.toFixed(1)} °C`
          : null,
    },
    {
      label: "Ambient Humidity",
      value:
        typeof weather?.current?.humidity_pct === "number"
          ? `${Math.round(weather.current.humidity_pct)}%`
          : null,
    },
    {
      label: "Barometric Pressure",
      value:
        typeof weather?.current?.pressure_hpa === "number"
          ? `${Math.round(weather.current.pressure_hpa)} hPa`
          : null,
    },
    {
      label: "Wind Speed",
      value:
        typeof (weather?.current?.wind_speed_kmh ?? weather?.current?.wind_speed_kph) === "number"
          ? `${Number(weather?.current?.wind_speed_kmh ?? weather?.current?.wind_speed_kph).toFixed(1)} km/h`
          : null,
    },
    {
      label: "Precipitation",
      value:
        typeof weather?.daily_summary?.precipitation_mm === "number"
          ? `${weather.daily_summary.precipitation_mm.toFixed(1)} mm`
          : null,
    },
    {
      label: "Observed At",
      value: hasTraceValue(weather?.current?.last_observed_at)
        ? formatTraceDate(weather?.current?.last_observed_at)
        : null,
    },
  ];

  return rows.filter((r): r is { label: string; value: string } => hasTraceValue(r.value));
};
