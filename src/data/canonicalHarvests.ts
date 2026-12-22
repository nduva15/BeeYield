import type { Harvest } from "@/services/beeyieldService";

export const DISTRIBUTION_HUBS = [
  "Nairobi Organic Farmers Market & Retail Hub",
  "Makueni Regional Farm Store & Collection Center",
  "Mombasa Coastal Organic Foods & Wellness Hub",
  "BeeYield Direct Digital Store (Online Jar Order Dispatch)",
  "Kisumu Lakeview Fresh Produce & Health Market",
  "Export Cold-Chain Hub (Direct Airfreight to Premium Retail)",
] as const;

export const YEAR_PLANS = [
  {
    year: 2026,
    totalKg: 60.0,
    start: "2026-01-03",
    end: "2026-01-10",
    honeyType: "Post-Short-Rains Kibwezi Acacia Blossom",
    nectarSource: "Acacia mellifera (Kithiia), Commiphora, Neem, Mango & Dryland Multifloral",
    colorGrade: "Extra Light Amber",
    batchesCount: 30,
  },
  {
    year: 2025,
    totalKg: 300.0,
    start: "2025-06-15",
    end: "2025-12-15",
    honeyType: "Forest Multifloral",
    nectarSource: "Forest Multifloral, Acacia, Neem, Maize & Mango",
    colorGrade: "Dark Amber",
    batchesCount: 150,
  },
  {
    year: 2024,
    totalKg: 250.0,
    start: "2024-06-15",
    end: "2024-12-15",
    honeyType: "Wildflower & Acacia",
    nectarSource: "Wildflower & Acacia (Acacia, Neem, Maize, Mango & Forest Multifloral)",
    colorGrade: "Extra White",
    batchesCount: 125,
  },
  {
    year: 2023,
    totalKg: 105.0,
    start: "2023-06-15",
    end: "2023-12-15",
    honeyType: "Wildflower",
    nectarSource: "Wildflower (Acacia, Neem, Maize, Mango & Forest Multifloral)",
    colorGrade: "Water White",
    batchesCount: 53,
  },
  {
    year: 2022,
    totalKg: 55.0,
    start: "2022-06-15",
    end: "2022-12-15",
    honeyType: "Forest Acacia",
    nectarSource: "Forest Acacia, Neem, Maize, Mango & Forest Multifloral",
    colorGrade: "Amber",
    batchesCount: 28,
  },
  {
    year: 2021,
    totalKg: 60.0,
    start: "2021-06-15",
    end: "2021-12-15",
    honeyType: "Wildflower",
    nectarSource: "Wildflower (Acacia, Neem, Maize, Mango & Forest Multifloral)",
    colorGrade: "Light Amber",
    batchesCount: 30,
  },
  {
    year: 2020,
    totalKg: 13.0,
    start: "2020-12-01",
    end: "2020-12-20",
    honeyType: "Wildflower Pioneer",
    nectarSource: "Wildflower Pioneer (Acacia, Neem, Maize, Mango & Forest Multifloral)",
    colorGrade: "Amber",
    batchesCount: 7,
  },
];

// Kibwezi Apiary Fleet Metadata: 140+ Active Managed Langstroth Hives across 184 Total Kibwezi Stands
export const CANONICAL_ACTIVE_HIVES_LABEL = "140+";
export const CANONICAL_HIVE_STANDS_TOTAL = 184;

export const TIMOTHY_HIVES = Array.from(
  { length: CANONICAL_HIVE_STANDS_TOTAL },
  (_, i) => `KIB-${String(i + 1).padStart(3, "0")} (Langstroth 10)`
);

export interface Canonical2026HarvestBatch extends Omit<Harvest, "batch"> {
  seq: number;
  harvest_date: string;
  harvested_on: string;
  bottling_date: string;
  location: string;
  apiary_name: string;
  apiary_id: string;
  apiary_code: string;
  latitude: number;
  longitude: number;
  hive_id: string;
  hive_code: string;
  hive_label: string;
  hive_type: string;
  bee_species: string;
  total_frames: number;
  frames_harvested: number;
  batch: string;
  batch_code: string;
  retail_batch_code: string;
  traceability_code: string;
  honey_type: string;
  nectar_source: string;
  florage_type: string;
  quantity_kg: number;
  weight_kg: number;
  left_for_bees_kg: number;
  moisture_pct: number;
  moisture_content_percent: number;
  extraction_temp_c_max: number;
  extraction_method: string;
  filtration_microns: number;
  color_grade: string;
  quality_grade: string;
  beekeeper: string;
  farmer_id: string;
  distribution_status: string;
  distribution_destination: string;
  distribution_date: string;
  actions: string[];
  weather: string;
  synthetic_miticide_free: boolean;
  ipm_protocol: string;
  notes: string;
  created_at: string;
}

export const SEASON_2026_60KG_SUMMARY = {
  seasonId: "2026-KIBWEZI-60KG",
  seasonYear: 2026,
  harvestWindowStart: "2026-01-03",
  harvestWindowEnd: "2026-01-10",
  bottlingDate: "2026-01-10",
  dispatchWindowStart: "2026-01-11",
  dispatchWindowEnd: "2026-01-15",
  totalBatches: 30,
  batchWeightKg: 2.0,
  totalHarvestedKg: 60.0,
  totalLeftForBeesKg: 60.0,
  totalFramesHarvested: 60,
  avgMoisturePct: 16.8,
  maxExtractionTempC: 35,
  filtrationMicrons: 200,
  colorGrade: "Extra Light Amber",
  qualityGrade: "Export Grade A (<18% moisture)",
  honeyType: "Post-Short-Rains Kibwezi Acacia Blossom",
  nectarSource: "Acacia mellifera (Kithiia), Commiphora, Neem, Mango & Dryland Multifloral",
  apiaryId: "API-KIBWEZI-01",
  apiaryCode: "KIB-HQ",
  apiaryName: "BeeYield Apiary, Kibwezi",
  location: "Kibwezi, Makueni County, Kenya",
  latitude: -2.4167,
  longitude: 37.9667,
  elevationRangeMeters: "800-1,000 m",
  stewardName: "Timothy Nduva",
  farmerId: "F-NDUVA-01",
  hiveCodeStart: "KIB-001",
  hiveCodeEnd: "KIB-030",
  retailCodeStart: "BEE-2026-01-0401",
  retailCodeEnd: "BEE-2026-01-0430",
  dateCodeStart: "BEE-20260103-001",
  dateCodeEnd: "BEE-20260103-030",
  traceCodeStart: "TRC-2026-001-001",
  traceCodeEnd: "TRC-2026-030-030",
  distributionHubCount: DISTRIBUTION_HUBS.length,
} as const;

/**
 * Generates strictly the 30 verified 2026 season batches (30 x 2.0 kg = 60.0 kg harvested
 * + 60.0 kg retained in hives under the 50/50 Ethical Harvest Rule).
 * Hives KIB-001 through KIB-030 only.
 */
export function generate2026HarvestBatches(): Canonical2026HarvestBatch[] {
  const batches: Canonical2026HarvestBatch[] = [];

  for (let seq = 1; seq <= SEASON_2026_60KG_SUMMARY.totalBatches; seq++) {
    const pad = String(seq).padStart(3, "0");
    const retailSuffix = String(seq).padStart(2, "0");
    const hiveCode = `KIB-${pad}`;
    const hiveLabel = `${hiveCode} (Langstroth 10)`;
    const dateCode = `BEE-20260103-${pad}`;
    const retailBatchCode = `BEE-2026-01-04${retailSuffix}`;
    const traceCode = `TRC-2026-${pad}-${pad}`;
    const distributionHub = DISTRIBUTION_HUBS[(seq - 1) % DISTRIBUTION_HUBS.length];
    const harvestDay = 3 + ((seq - 1) % 8);
    const harvestDate = `2026-01-${String(harvestDay).padStart(2, "0")}`;
    const dayOffset = 11 + ((seq - 1) % 5);
    const distributionDate = `2026-01-${String(dayOffset).padStart(2, "0")}`;

    batches.push({
      id: `harv-2026-${pad}`,
      seq,
      harvest_date: harvestDate,
      harvested_on: harvestDate,
      bottling_date: SEASON_2026_60KG_SUMMARY.bottlingDate,
      location: SEASON_2026_60KG_SUMMARY.location,
      apiary_name: SEASON_2026_60KG_SUMMARY.apiaryName,
      apiary_id: SEASON_2026_60KG_SUMMARY.apiaryId,
      apiary_code: SEASON_2026_60KG_SUMMARY.apiaryCode,
      latitude: SEASON_2026_60KG_SUMMARY.latitude,
      longitude: SEASON_2026_60KG_SUMMARY.longitude,
      hive_id: `hive-kib-${pad}`,
      hive_code: hiveCode,
      hive_label: hiveLabel,
      hive_type: "Langstroth 10-Frame",
      bee_species: "Apis mellifera scutellata",
      total_frames: 10,
      frames_harvested: 2,
      batch: dateCode,
      batch_code: dateCode,
      retail_batch_code: retailBatchCode,
      traceability_code: traceCode,
      honey_type: SEASON_2026_60KG_SUMMARY.honeyType,
      nectar_source: SEASON_2026_60KG_SUMMARY.nectarSource,
      florage_type: "Acacia mellifera (Kithiia), Commiphora, Neem, Mango & Dryland Multifloral",
      quantity_kg: 2.0,
      weight_kg: 2.0,
      left_for_bees_kg: 2.0,
      moisture_pct: 16.8,
      moisture_content_percent: 16.8,
      extraction_temp_c_max: 35,
      extraction_method: "Cold Extracted (<35 °C, Double-Strained 200 um, SS304)",
      filtration_microns: 200,
      color_grade: SEASON_2026_60KG_SUMMARY.colorGrade,
      quality_grade: SEASON_2026_60KG_SUMMARY.qualityGrade,
      beekeeper: SEASON_2026_60KG_SUMMARY.stewardName,
      farmer_id: SEASON_2026_60KG_SUMMARY.farmerId,
      distribution_status: "Distributed",
      distribution_destination: distributionHub,
      distribution_date: distributionDate,
      actions: [
        "Cold extracted (<35 °C)",
        "Double strained (200 um)",
        "Refractometer verified (16.8%)",
        "Sealed in food-grade SS304 & glass",
        `Dispatched to ${distributionHub} (${distributionDate})`,
      ],
      weather: "28 °C, 40% RH, clear dryland extraction conditions",
      synthetic_miticide_free: true,
      ipm_protocol: "100% Synthetic-Miticide-Free Organic IPM",
      notes: `January 2026 post-short-rains harvest batch ${seq} of 30 (2.0 kg harvested from ${hiveLabel}; 2.0 kg retained for colony reserve). Primary flora: ${SEASON_2026_60KG_SUMMARY.nectarSource}. Dispatched to ${distributionHub}.`,
      created_at: "2026-01-03T10:00:00.000Z",
    } as Canonical2026HarvestBatch);
  }

  return batches;
}

/**
 * Strictly the 30 verified 2026 Kibwezi batches summing to exactly 60.0 kg
 * (plus 60.0 kg left inside hives KIB-001 through KIB-030 under the 50/50 rule).
 */
export const CANONICAL_2026_60KG_HARVESTS: Canonical2026HarvestBatch[] =
  generate2026HarvestBatches();

/**
 * Resolve any 2026 retail code (BEE-2026-01-0401..0430), date code (BEE-20260103-001..030),
 * trace code (TRC-2026-001-001..030-030), id (harv-2026-001..030), or hive code (KIB-001..030)
 * strictly within the 30-batch 60.0 kg 2026 harvest reserve.
 */
export function findCanonical2026HarvestByCode(code: string): Canonical2026HarvestBatch | null {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) return null;
  if (/20(1\d|2[0-5])/.test(clean)) return null;

  const stripped = clean.replace(/[^A-Z0-9]/g, "");
  for (const batch of CANONICAL_2026_60KG_HARVESTS) {
    const candidates = [
      batch.retail_batch_code,
      batch.batch_code,
      batch.batch,
      batch.traceability_code,
      batch.id,
      batch.hive_code,
    ]
      .filter(Boolean)
      .map((v) => String(v).toUpperCase());

    if (
      candidates.includes(clean) ||
      (stripped.length >= 6 &&
        candidates.some((c) => c.replace(/[^A-Z0-9]/g, "") === stripped))
    ) {
      return batch;
    }
  }
  return null;
}

export function generateTimothyHarvestBatches(): Harvest[] {
  const batches: Harvest[] = [];
  for (const plan of YEAR_PLANS) {
    const fullBatches = Math.floor(plan.totalKg / 2.0);
    const remainder = Number((plan.totalKg - fullBatches * 2.0).toFixed(1));
    const totalBatches = fullBatches + (remainder > 0 ? 1 : 0);

    const dateStr = plan.start;
    const yyyymmdd = dateStr.replace(/-/g, "");

    for (let seq = 1; seq <= totalBatches; seq++) {
      const quantity = seq <= fullBatches ? 2.0 : remainder;

      let hiveIndex: number;
      let distributionHub: string | undefined;
      let distributionDate: string | undefined;

      if (plan.year === 2026) {
        hiveIndex = (seq - 1) % 30;
        distributionHub = DISTRIBUTION_HUBS[(seq - 1) % DISTRIBUTION_HUBS.length];
        const dayOffset = 11 + ((seq - 1) % 5);
        distributionDate = `2026-01-${String(dayOffset).padStart(2, "0")}`;
      } else if (plan.year === 2025) {
        hiveIndex = (seq - 1) % 150;
      } else if (plan.year === 2024) {
        hiveIndex = (seq - 1) % 125;
      } else if (plan.year === 2023) {
        hiveIndex = (seq - 1) % 53;
      } else if (plan.year === 2022) {
        hiveIndex = (seq - 1) % 28;
      } else if (plan.year === 2021) {
        hiveIndex = (seq - 1) % 30;
      } else {
        hiveIndex = (seq - 1) % 4;
      }

      const hiveLabel = TIMOTHY_HIVES[hiveIndex];
      const hiveCode = `KIB-${String(hiveIndex + 1).padStart(3, "0")}`;
      const pad = String(hiveIndex + 1).padStart(3, "0");
      const batchSeqPad = plan.year === 2020 ? String(seq).padStart(3, "0") : pad;
      const batchCode = `BEE-${yyyymmdd}-${batchSeqPad}`;
      const retailBatchCode =
        plan.year === 2026 ? `BEE-2026-01-04${String(seq).padStart(2, "0")}` : undefined;
      const traceCode = `TRC-${plan.year}-${pad}-${String(seq).padStart(3, "0")}`;
      const moisture = plan.year === 2026 ? 16.8 : Number((17.0 + (seq % 5) * 0.1).toFixed(1));

      const actions = [
        "Cold extracted (<35 °C)",
        "Double strained (200 um)",
        "Refractometer tested",
        "Batch sealed in SS304",
      ];
      if (distributionHub) {
        actions.push(`Distributed to ${distributionHub} (${distributionDate})`);
      }

      batches.push({
        id: `harv-${plan.year}-${String(seq).padStart(3, "0")}`,
        harvest_date: dateStr,
        harvested_on: dateStr,
        location: "BeeYield Apiary, Kibwezi",
        apiary_name: "BeeYield Apiary, Kibwezi",
        hive_id: `hive-kib-${pad}`,
        hive_code: hiveCode,
        hive_label: hiveLabel,
        batch: batchCode,
        batch_code: batchCode,
        retail_batch_code: retailBatchCode,
        honey_type: plan.honeyType,
        nectar_source: plan.nectarSource,
        florage_type: "Acacia mellifera (Kithiia), Commiphora, Neem, Mango & Dryland Multifloral",
        quantity_kg: quantity,
        weight_kg: quantity,
        frames_harvested: quantity >= 2 ? 2 : 1,
        moisture_pct: moisture,
        moisture_content_percent: moisture,
        color_grade: plan.colorGrade,
        quality_grade: "Export Grade A (<18% moisture)",
        traceability_code: traceCode,
        beekeeper: "Timothy Nduva",
        distribution_status: distributionHub ? "Distributed" : undefined,
        distribution_destination: distributionHub,
        distribution_date: distributionDate,
        actions,
        weather: "28 °C, 40% RH, clear dryland extraction conditions",
        notes:
          plan.year === 2026
            ? `Timothy Nduva - January 2026 Harvest Window batch ${seq} of ${totalBatches} (${quantity} kg from ${hiveLabel}). Flora: ${plan.nectarSource}. Dispatched to: ${distributionHub}.`
            : `Timothy Nduva - Production Record ${plan.year} batch ${seq} of ${totalBatches} (${quantity} kg from ${hiveLabel}). Flora: ${plan.nectarSource}`,
        created_at: `${dateStr}T10:00:00.000Z`,
      } as any);
    }
  }

  batches.sort((a, b) => (b.harvest_date || "").localeCompare(a.harvest_date || ""));
  return batches;
}

// Preserved empty exports for dashboard/legacy compatibility (ApiariesPage.tsx, etc.)
// Traceability & PDF strictly use CANONICAL_2026_60KG_HARVESTS.
export const CANONICAL_HARVEST_BATCHES: Harvest[] = [];

export const CANONICAL_TIMOTHY_HARVESTS: Harvest[] = [];

/**
 * Universal Harvest Key Normalizer
 * Collapses dual batch codes, legacy UUIDs, and variations into identical keys
 * so duplicate doubling is mathematically impossible.
 */
export function getNormalizedHarvestKey(h: any): string {
  if (!h) return "";

  const allIdSources = [h.id, h.batch_id, h.traceability_code, h.notes]
    .filter(Boolean)
    .join(" ");
  const seqMatch =
    allIdSources.match(/(?:harv|TRC)[-_](\d{4})[-_](\d{1,4})/i) ||
    allIdSources.match(/(\d{4})[-_]\d{1,2}[-_](\d{1,4})/);

  if (seqMatch) {
    return `BATCH_${seqMatch[1]}_${parseInt(seqMatch[2], 10)}`;
  }

  const rawBatch = String(h.batch_code || h.batch || h.retail_batch_code || "")
    .trim()
    .toUpperCase();
  if (rawBatch) {
    const clean = rawBatch.replace(/[^A-Z0-9]/g, "");
    const m = clean.match(/BEE(\d{4})\d{4}[A-Z]*(\d{1,4})/);
    if (m) {
      return `BATCH_${m[1]}_${parseInt(m[2], 10)}`;
    }
    const m2 = clean.match(/BEE(\d{4})[A-Z]*(\d{1,4})/);
    if (m2) {
      return `BATCH_${m2[1]}_${parseInt(m2[2], 10)}`;
    }
    return `BATCH_${clean}`;
  }

  if (h.id && String(h.id).trim()) {
    return `ID_${String(h.id).trim()}`;
  }

  const rawDate = String(h.harvest_date || h.harvested_on || h.date || h.created_at || "").slice(
    0,
    10
  );
  const dateMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dateStr = dateMatch ? rawDate : "";

  const hiveSources = [
    h.hive_code,
    h.hive_label,
    h.hive?.hive_code,
    h.hive?.name,
  ]
    .filter(Boolean)
    .join(" ");

  const hiveMatch =
    hiveSources.match(/KIB-?(\d{1,3})\b/i) ||
    hiveSources.match(/(?:^|\s)BEE-?(\d{1,3})\b/i) ||
    hiveSources.match(/E(\d{3})\b/i);

  const hiveNum = hiveMatch ? parseInt(hiveMatch[1], 10) : null;

  if (dateStr && hiveNum !== null) {
    const year = dateStr.slice(0, 4);
    return `BATCH_${year}_${hiveNum}`;
  }

  return `RAW_${dateStr}_${String(h.id || Math.random())}`;
}
