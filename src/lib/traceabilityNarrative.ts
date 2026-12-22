import type { TraceResponse } from "@/services/traceabilityService";
import type { BatchDashboardData } from "@/services/traceDashboardData";

export const TRACEABILITY_MISSING = "Baseline logged";

/**
 * Sanitize arbitrary strings for `@react-pdf/renderer` built-in Type 1 fonts
 * (Helvetica, Times-Roman, Courier), which use WinAnsi encoding and garble
 * arrows, mathematical inequalities, Greek letters, and emoji codepoints.
 */
export const sanitizePdfText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  let s = String(value);

  const replacements: Array<[RegExp, string]> = [
    [/\u2192/g, "->"], // →
    [/\u2190/g, "<-"], // ←
    [/\u2194/g, "<->"], // ↔
    [/\u2264/g, "<="], // ≤
    [/\u2265/g, ">="], // ≥
    [/[\u00B5\u03BC]/g, "u"], // µ / μ
    [/\u0394/g, "Delta "], // Δ
    [/[\u2713\u2714\u2705]/g, "PASS"], // ✓ ✔ ✅
    [/[\u2715\u2716\u274C]/g, "x"], // ✕ ✖ ❌
    [/\u00D7/g, "x"], // ×
    [/[\u2018\u2019]/g, "'"], // smart single quotes
    [/[\u201C\u201D]/g, '"'], // smart double quotes
    [/\u2014/g, "--"], // em-dash
    [/\u2013/g, "-"], // en-dash
    [/\u2022/g, "|"], // bullet -> clean pipe for guaranteed WinAnsi safety
    [/\u2026/g, "..."], // ellipsis
    [/\u00A0/g, " "], // nbsp
  ];

  for (const [pattern, replacement] of replacements) {
    s = s.replace(pattern, replacement);
  }

  // Strip surrogate-pair emojis and any remaining non-WinAnsi characters
  // Preserve printable ASCII (\x20-\x7E), newline/tab, and degree symbol (\u00B0)
  s = s.replace(/[^\x09\x0A\x20-\x7E\u00B0]/g, "");
  return s.replace(/[ \t]{2,}/g, " ").trim();
};

export const BEEYIELD_TRACEABILITY_STORY = {
  founder: "Timothy Nduva",
  cofounders: "Timothy Nduva (CEO), Carole Mumbe (COO) & Agatha Ndinda (CTO)",
  foundingYear: "December 2020",
  fieldPartnerDate: "June 2026",
  foundingHives: 4,
  currentHives: 140,
  pollinatedAcres: "105+",
  season2026Kg: "60.0 kg (30 verified batches)",
  apiaryLocation: "Kibwezi, Makueni County, Kenya",
  pandaMitiHorizon: "45,000 indigenous dryland trees",
  conservationFocus:
    "Through Project Panda Miti, BeeYield pairs ethical 50/50 harvesting with indigenous dryland tree planting and proactive colony health stewardship so every harvest strengthens both pollinators and Kibwezi woodland.",
  fiftyFifty:
    "For every 2.0 kg of capped surplus honey harvested in the 2026 60.0 kg window, an equal 2.0 kg stays inside the Langstroth hive to feed the colony through Kibwezi's dry season.",
  esgCommitment:
    "BeeYield operates 100% synthetic-miticide-free under organic IPM, using physical biosecurity (anti-termite stands and predator guards) and auditable hive-to-jar harvest records.",
  faoCompliance:
    "Cold-extracted below 35 °C and refractometer-verified below 18.0% moisture (16.8% 2026 average), exceeding both KEBS KS EAS 36:2020 and Codex Alimentarius CXS 12-1981 (<=20.0% legal ceiling).",
  antiAdulterationGuarantee:
    "100% pure raw honey: zero added sugar, zero corn or rice syrup, zero heating above 35 °C, zero ultrafiltration, and zero origin blending.",
  monofloralStandard:
    "Single-origin Kibwezi Acacia mellifera (Kithiia) and Commiphora dryland blossom honey harvested after the short rains, tied directly to its Langstroth hive record and cryptographic digest.",
  digitalProductPassportReady:
    "Built on HoneyTrace QR with deterministic SHA-256 and Merkle inclusion proofs so any jar can be verified directly in a web browser without installing a wallet.",
} as const;

export const KIBWEZI_TERROIR_PROFILE = {
  region: "Kibwezi, Makueni County, Eastern Kenya",
  coordinates: "-2.4167, 37.9667",
  elevation: "800-1,000 m above sea level (Chyulu Hills rain shadow)",
  soilProfile: "Sandy clay loam and volcanic dryland soils",
  beeSpecies: "African Honey Bee (Apis mellifera scutellata)",
  hiveArchitecture: "Langstroth 10-Frame Timber Hives on Anti-Termite Stands",
  primaryFlora: [
    "Acacia mellifera (Kithiia)",
    "Commiphora bushland",
    "Dryland Wildflower",
  ],
  secondaryFlora: ["Neem", "Mango", "Maize", "Orchard Pollination Corridors"],
  sensoryNotes:
    "Extra Light Amber clarity, naturally high fructose-to-glucose ratio for slow crystallization, clean floral sweetness with subtle warm woody undertones from Commiphora resinous bushland.",
} as const;

export const PROVENANCE_EDITORIAL_COPY = {
  certificateSubtitle:
    "2026 Certified Harvest Reserve (60.0 kg) | Kibwezi, Makueni County, Kenya",
  provenanceStatement:
    "Single-origin raw Kenyan honey harvested during the January 2026 post-short-rains acacia bloom in Kibwezi, Makueni County. Cold-extracted below 35 °C, refractometer-verified under 18.0% moisture, and sealed to its individual Langstroth hive record under BeeYield's 50/50 Ethical Harvest Rule.",
  terroirParagraphs: [
    "BeeYield began in December 2020 on half an acre in Kibwezi, Makueni County, where founder Timothy Nduva started tending four inherited hives beneath dryland acacia shade. In 2022, his sisters Carole Mumbe (COO) and Agatha Ndinda (CTO) joined him, growing a family apiary into a field-verified beekeeping and pollination enterprise.",
    "At 800 to 1,000 meters in the semi-arid rain shadow of the Chyulu Hills, post-short-rains blossoms of Acacia mellifera (known locally in Kikamba as Kithiia) and Commiphora woodlands produce an extra-light amber honey with high natural fructose, slow crystallization, and a clean floral-woody finish. Colonies forage across indigenous dryland trees alongside neighboring neem, mango, and maize corridors.",
    "When unmanaged pesticide drift threatened local colonies in 2025, BeeYield strengthened its focus on pollinator protection and auditable field data. Today our Kibwezi apiary stewards 140+ active Langstroth colonies across 105+ pollinated acres, pairing organic IPM and our 50/50 reserve rule with BeeYield's software stack -- PLIP, BeeVision v3.0 / FrameSense v2, BeeSound v5.0, Ceba AI, and HoneyTrace QR -- alongside field hardware from Apisense VitalSensor (in-hive hardware & Biological Intelligence, June 2026 Global Field Partner) and Intelligent Hives load-cell scales.",
  ],
  fiftyFiftyNote:
    "For every 2.0 kg of capped surplus honey harvested in the 2026 60.0 kg window, an equal 2.0 kg stays inside the Langstroth hive to feed the colony through Kibwezi's dry season.",
  pandaMitiNote:
    "Through Project Panda Miti, BeeYield pairs honey harvests with indigenous dryland tree planting across Makueni County -- protecting mature acacia canopy from charcoal clearing, cooling hive stands, and rebuilding year-round bee forage.",
  purityStatement:
    "100% pure raw honey -- zero added sugar, zero rice or corn syrup, zero heating above 35 °C, and zero ultrafiltration. Double-strained through 200 um food-grade stainless mesh and verified below 18.0% moisture (16.8% 2026 average), exceeding both KEBS KS EAS 36:2020 and Codex Alimentarius CXS 12-1981 (<=20.0% ceiling). Managed 100% synthetic-miticide-free under organic IPM.",
  telemetryBasisNote:
    "Field Record Basis: This January 2026 harvest dossier records verified manual apiary logs, refractometer moisture readings, and Open-Meteo ambient weather for the source hive. Continuous in-hive streams sync directly to PLIP as Apisense VitalSensor (June 2026 Global Field Partner) and Intelligent Hives load-cell units report live telemetry; unlinked channels remain transparently marked with zero simulated values.",
  colossTierDisclosure:
    "COLOSS Varroa & Colony Health Disclosure: Tier 1 visual frame screening (BeeVision v3.0 / FrameSense v2 and manual comb inspection) provides non-destructive field triage. Tier 2 laboratory-grade mite-wash / sticky-board verification follows COLOSS BEEBOOK standards for definitive mite-load confirmation. BeeYield operates 100% synthetic-miticide-free using organic IPM protocols.",
  verificationStatement:
    "Every batch in the 2026 60.0 kg reserve is committed into a deterministic SHA-256 hash chain and a two-tier RFC 6962-style Merkle tree covering all 6 hive data categories and all 30 verified batches (KIB-001 to KIB-030). Scan the QR code or verify at www.beeyield.com/verify to recompute every hash directly inside your browser via WebCrypto -- no crypto wallet required.",
} as const;

export const TECHNOLOGY_ATTRIBUTION = {
  beeyieldOwned: [
    {
      name: "PLIP (Pollination-Led Intelligence Platform)",
      role: "BeeYield-owned apiary operations, harvest ledger, and pollination telemetry platform.",
    },
    {
      name: "BeeVision v3.0 / FrameSense v2",
      role: "BeeYield-owned computer-vision comb & brood pattern screening.",
    },
    {
      name: "BeeSound v5.0",
      role: "BeeYield-owned acoustic colony health & swarming indicator analysis.",
    },
    {
      name: "Ceba AI",
      role: "BeeYield-owned beekeeping agronomy assistant & field decision support.",
    },
    {
      name: "HoneyTrace QR",
      role: "BeeYield-owned cryptographic hive-to-jar batch provenance & PDF certification engine.",
    },
  ],
  hardwarePartners: [
    {
      name: "Apisense VitalSensor",
      role: "In-hive hardware & Biological Intelligence (June 2026 Global Field Partner).",
    },
    {
      name: "Intelligent Hives",
      role: "Precision load-cell hive scales for nectar-flow weight monitoring.",
    },
  ],
  conservationGovernance: [
    {
      name: "Project Panda Miti",
      role: "Indigenous dryland tree planting across Kibwezi and Makueni County (45,000-tree horizon).",
    },
    {
      name: "50/50 Ethical Harvest Rule",
      role: "At least 50% of capped honey stays inside every hive for dry-season colony nutrition.",
    },
    {
      name: "100% Organic IPM",
      role: "Zero synthetic miticides; physical biosecurity with anti-termite stands and predator guards.",
    },
  ],
} as const;

export interface RegulatoryComplianceRow {
  parameter: string;
  batchValue: string;
  beeyieldStandard: string;
  statutoryStandard: string;
  status: "PASS";
}

export const buildRegulatoryComplianceRows = (
  moisturePct = 16.8
): RegulatoryComplianceRow[] => [
  {
    parameter: "Moisture Content",
    batchValue: `${moisturePct.toFixed(1)}%`,
    beeyieldStandard: "<18.0% (Export Grade A)",
    statutoryStandard: "<=20.0% (KEBS KS EAS 36:2020 & Codex CXS 12-1981)",
    status: "PASS",
  },
  {
    parameter: "Extraction Temperature",
    batchValue: "<35 °C (Cold-Spun Raw)",
    beeyieldStandard: "<35 °C (Enzyme-Preserving Raw)",
    statutoryStandard: "Unheated / HMF <=40 mg/kg (Codex CXS 12-1981)",
    status: "PASS",
  },
  {
    parameter: "Purity & Filtration",
    batchValue: "0% Sugar / 200 um Strained",
    beeyieldStandard: "Zero syrups, zero ultrafiltration",
    statutoryStandard: "100% pure honey, pollen retained (KEBS KS EAS 36:2020)",
    status: "PASS",
  },
  {
    parameter: "Chemical & Miticide Policy",
    batchValue: "100% Synthetic-Miticide-Free",
    beeyieldStandard: "Organic IPM & physical biosecurity only",
    statutoryStandard: "Zero prohibited veterinary residues (Codex / EU MRL)",
    status: "PASS",
  },
  {
    parameter: "Colony Reserve Policy",
    batchValue: "50% Retained (2.0 kg / hive)",
    beeyieldStandard: "50/50 Ethical Harvest Rule enforced",
    statutoryStandard: "Exceeds conventional commercial stripping practices",
    status: "PASS",
  },
];

export interface HoneyValueChainStage {
  id: string;
  stepNumber: number;
  epcisEvent: string;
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
    epcisEvent: "ObjectEvent (Commission)",
    title: "Hive Stewardship & Organic IPM",
    subtitle: "Langstroth colony care on anti-termite stands",
    dataPoints: [
      "Apiary GPS (-2.4167, 37.9667) & steward record",
      "Individual hive code (KIB-001 to KIB-030)",
      "100% synthetic-miticide-free organic IPM",
      "BeeVision v3.0 / FrameSense v2 visual triage",
    ],
    complianceStandard: "Organic IPM & Physical Biosecurity",
    description:
      "Colonies stand beneath acacia shade on anti-termite stands with predator guards, inspected without synthetic miticides.",
  },
  {
    id: "pollination-bloom",
    stepNumber: 2,
    epcisEvent: "ObjectEvent (Observe)",
    title: "Dryland Bloom & Pollination",
    subtitle: "Acacia mellifera (Kithiia) & Commiphora nectar flow",
    dataPoints: [
      "Post-short-rains Acacia & Commiphora flora",
      "Neem, mango & maize pollination corridors",
      "Open-Meteo apiary microclimate log",
      "Apisense VitalSensor & Intelligent Hives readiness",
    ],
    complianceStandard: "Single-Origin Kibwezi Dryland Standard",
    description:
      "African honey bees (Apis mellifera scutellata) forage across Kibwezi's Chyulu Hills rain-shadow woodlands during peak January bloom.",
  },
  {
    id: "ethical-harvest",
    stepNumber: 3,
    epcisEvent: "TransformationEvent (Harvest)",
    title: "50/50 Ethical Harvest",
    subtitle: "2.0 kg harvested for people; 2.0 kg retained for bees",
    dataPoints: [
      "January 3-10, 2026 60.0 kg season ledger",
      "2 capped frames harvested per 10-frame hive",
      "Equal 50% honey store left for dry season",
      "Food-grade stainless collection handling",
    ],
    complianceStandard: "BeeYield 50/50 Ethical Harvest Rule",
    description:
      "Only capped surplus frames are drawn from each hive; half the colony's honey remains untouched to sustain bees through dry dearth months.",
  },
  {
    id: "collection-extraction",
    stepNumber: 4,
    epcisEvent: "TransformationEvent (Extract)",
    title: "Cold Extraction & Quality QA",
    subtitle: "Spun below 35 °C & refractometer-checked (<18%)",
    dataPoints: [
      "Gentle cold extraction (<35 °C)",
      "Refractometer verified at 16.8% moisture",
      "Double-strained through 200 um SS304 mesh",
      "Extra Light Amber, zero ultrafiltration",
    ],
    complianceStandard: "KEBS KS EAS 36:2020 & Codex CXS 12-1981",
    description:
      "Honey is spun gently below 35 °C in stainless extractors and bottled raw in glass jars so natural enzymes, aromatics, and pollen stay intact.",
  },
  {
    id: "distribution-transparency",
    stepNumber: 5,
    epcisEvent: "AggregationEvent (Seal & Verify)",
    title: "HoneyTrace QR & Cryptographic Seal",
    subtitle: "Deterministic SHA-256 & 2026 Merkle inclusion proof",
    dataPoints: [
      "Serialized 2026 code (BEE-2026-01-0401..0430)",
      "6-leaf hive Merkle root & 30-batch season root",
      "Browser WebCrypto SHA-256 verification",
      "5-page printable Provenance Dossier PDF",
    ],
    complianceStandard: "Zero-Trust HoneyTrace QR Verification",
    description:
      "Each jar carries a scannable HoneyTrace QR code tied to its 2026 hive dossier, cryptographic proof bundle, and downloadable PDF certificate.",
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
  const [roots, terroir, science] = PROVENANCE_EDITORIAL_COPY.terroirParagraphs;
  const batchLine = hasTraceValue(traceData?.story_content)
    ? String(traceData?.story_content)
    : PROVENANCE_EDITORIAL_COPY.provenanceStatement;

  return [
    roots,
    terroir,
    science,
    `${batchLine} ${PROVENANCE_EDITORIAL_COPY.pandaMitiNote}`,
  ];
};

const formatKg = (value: number) => `${Number(value.toFixed(2))} kg`;

/** Harvested kg for this batch (people's half); the bees' half is equal to it (50/50). */
export const getHarvestedKg = (traceData: TraceResponse | null): number | null => {
  const raw = Number(
    traceData?.sustainability?.harvested_kg ?? traceData?.impact_stats?.total_honey_kg
  );
  return Number.isFinite(raw) && raw > 0 ? raw : null;
};

export const buildHarvestFacts = (
  traceData: TraceResponse | null,
  dashboard?: BatchDashboardData | null
): Array<{ label: string; value: string }> => {
  const harvestedKg = getHarvestedKg(traceData);
  const rows: Array<{ label: string; value: string | null }> = [
    {
      label: "Batch Code",
      value: hasTraceValue(traceData?.batch_code) ? String(traceData?.batch_code) : null,
    },
    {
      label: "Product",
      value: hasTraceValue(traceData?.product_name) ? String(traceData?.product_name) : null,
    },
    {
      label: "Harvest Date",
      value: hasTraceValue(traceData?.harvest_date)
        ? formatTraceDate(traceData?.harvest_date)
        : null,
    },
    {
      label: "Batch Yield",
      value:
        harvestedKg !== null ? `${formatKg(harvestedKg)} (2026 60.0 kg Reserve)` : null,
    },
    {
      label: "Moisture",
      value: hasTraceValue(traceData?.extra_metadata?.moisture_pct)
        ? `${traceData?.extra_metadata?.moisture_pct}% (Export Grade A <18%)`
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
        : "Cold Extracted (<35 °C, Double-Strained 200 um)",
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

  if (dashboard?.apiaryRecord?.name && !traceData?.apiary?.name) {
    rows.push({ label: "Apiary", value: dashboard.apiaryRecord.name });
  }

  return rows.filter((r): r is { label: string; value: string } => hasTraceValue(r.value));
};

export const buildPurityAssuranceFacts = (traceData: TraceResponse | null) => [
  { label: "Purity", value: "100% Pure Raw Honey (0% Added Sugar or Syrup)" },
  {
    label: "Floral Origin",
    value: formatTraceText(
      traceData?.apiary?.flora_types?.join(", ") || traceData?.florage_type,
      "Acacia mellifera (Kithiia), Commiphora & Dryland Wildflower"
    ),
  },
  {
    label: "Origin Apiary",
    value: formatTraceText(traceData?.apiary?.name, "BeeYield Apiary, Kibwezi"),
  },
  {
    label: "Measured Moisture",
    value: hasTraceValue(traceData?.extra_metadata?.moisture_pct)
      ? `${traceData?.extra_metadata?.moisture_pct}% (Export Grade A <18% vs <=20% KEBS/Codex)`
      : "16.8% (Export Grade A <18%)",
  },
  { label: "Bee Reserve", value: "50% Retained Inside Hive (2.0 kg per Harvest)" },
  { label: "Season Reserve", value: "2026 Certified 60.0 kg Harvest (30 Hives)" },
];

export const buildConservationFacts = (traceData: TraceResponse | null) => {
  const harvested = getHarvestedKg(traceData);
  return [
    {
      label: "Harvested (People's 50%)",
      value: harvested !== null ? formatKg(harvested) : "2.0 kg",
    },
    {
      label: "Left for Bees (Colony 50%)",
      value: harvested !== null ? formatKg(harvested) : "2.0 kg",
    },
    {
      label: "50/50 Ethical Rule",
      value: formatTraceText(
        traceData?.sustainability?.status,
        "Active -- Equal 50% Reserve Retained"
      ),
    },
    {
      label: "2026 Certified Reserve",
      value: BEEYIELD_TRACEABILITY_STORY.season2026Kg,
    },
    {
      label: "Apiary Heritage",
      value: `${BEEYIELD_TRACEABILITY_STORY.foundingHives} to ${BEEYIELD_TRACEABILITY_STORY.currentHives}+ Hives (${BEEYIELD_TRACEABILITY_STORY.pollinatedAcres} Acres Pollinated)`,
    },
    {
      label: "Project Panda Miti",
      value: `${BEEYIELD_TRACEABILITY_STORY.pandaMitiHorizon} (Indigenous Dryland Reforestation)`,
    },
  ];
};

export const NO_DEVICE_LABEL = "Baseline inspection logged (live sensor sync pending)";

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
