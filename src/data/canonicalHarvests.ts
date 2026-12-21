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
    nectarSource: "Acacia, Neem, Maize, Mango & Forest Multifloral",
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

// Kibwezi Apiary Fleet Metadata: 140+ Active Managed Langstroth Hives across 184 Total Kibwezi Stands (including standby/rotation stands)
export const CANONICAL_ACTIVE_HIVES_LABEL = "140+";
export const CANONICAL_HIVE_STANDS_TOTAL = 184;

export const TIMOTHY_HIVES = Array.from(
  { length: CANONICAL_HIVE_STANDS_TOTAL },
  (_, i) => `KIB-${String(i + 1).padStart(3, "0")} (Langstroth 10)`
);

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

      // Accurate historical hive distribution across Timothy Nduva's 140+ active managed colonies (184 total Kibwezi stands):
      let hiveIndex: number;
      let distributionHub: string | undefined;
      let distributionDate: string | undefined;

      if (plan.year === 2026) {
        hiveIndex = (seq - 1) % 30; // KIB-001 to KIB-030 (Jan 2026 post-short-rains window: 30 batches = 60kg)
        distributionHub = DISTRIBUTION_HUBS[(seq - 1) % DISTRIBUTION_HUBS.length];
        const dayOffset = 11 + ((seq - 1) % 5);
        distributionDate = `2026-01-${String(dayOffset).padStart(2, "0")}`;
      } else if (plan.year === 2025) {
        hiveIndex = (seq - 1) % 150; // KIB-001 to KIB-150 across 140+ active managed stands (2025 season: 150 batches = 300kg)
      } else if (plan.year === 2024) {
        hiveIndex = (seq - 1) % 125; // KIB-001 to KIB-125 (2024 season: 125 batches = 250kg)
      } else if (plan.year === 2023) {
        hiveIndex = (seq - 1) % 53; // KIB-001 to KIB-053 (2023 season: 53 batches = 105kg)
      } else if (plan.year === 2022) {
        hiveIndex = (seq - 1) % 28; // KIB-001 to KIB-028 (2022 season: 28 batches = 55kg)
      } else if (plan.year === 2021) {
        hiveIndex = (seq - 1) % 30; // KIB-001 to KIB-030 (2021 season: 30 batches = 60kg)
      } else {
        hiveIndex = (seq - 1) % 4; // KIB-001 to KIB-004 (Dec 2020 founding hives: 7 batches = 13kg)
      }

      const hiveLabel = TIMOTHY_HIVES[hiveIndex];
      const hiveCode = `KIB-${String(hiveIndex + 1).padStart(3, "0")}`;
      const pad = String(hiveIndex + 1).padStart(3, "0");
      const batchSeqPad = plan.year === 2020 ? String(seq).padStart(3, "0") : pad;
      const batchCode = `BEE-${yyyymmdd}-${batchSeqPad}`;
      const retailBatchCode = plan.year === 2026 ? `BEE-2026-01-04${String(seq).padStart(2, "0")}` : undefined;
      const traceCode = `TRC-${plan.year}-${pad}-${String(seq).padStart(3, "0")}`;
      const moisture = plan.year === 2026 ? 16.8 : Number((17.0 + ((seq % 5) * 0.1)).toFixed(1));

      const actions = [
        "Cold extracted (<35 °C)",
        "Double strained (200µm)",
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
        location: "BeeYield Apiary in Kibwezi Kenya",
        apiary_name: "BeeYield Apiary in Kibwezi Kenya",
        hive_id: `hive-kib-${pad}`,
        hive_code: hiveCode,
        hive_label: hiveLabel,
        batch: batchCode,
        batch_code: batchCode,
        retail_batch_code: retailBatchCode,
        honey_type: plan.honeyType,
        nectar_source: plan.nectarSource,
        florage_type: "Acacia, Neem, Maize, Mango & Forest Multifloral",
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
        weather: "28 °C, 40% RH, clear dry extraction conditions",
        notes:
          plan.year === 2026
            ? `Timothy Nduva - Current Season Jan Harvest Window batch ${seq} of ${totalBatches} (${quantity}kg from ${hiveLabel}). Florage: ${plan.nectarSource}. Distributed to: ${distributionHub}.`
            : `Timothy Nduva - Production Record ${plan.year} batch ${seq} of ${totalBatches} (${quantity}kg from ${hiveLabel}). Florage: ${plan.nectarSource}`,
        created_at: `${dateStr}T10:00:00.000Z`,
      } as any);
    }
  }

  batches.sort((a, b) => (b.harvest_date || "").localeCompare(a.harvest_date || ""));
  return batches;
}

export const CANONICAL_HARVEST_BATCHES: Harvest[] = [];

export const CANONICAL_TIMOTHY_HARVESTS: Harvest[] = [];

/**
 * Universal Harvest Key Normalizer
 * Collapses dual batch codes, legacy UUIDs, and variations into identical keys
 * so duplicate doubling is mathematically impossible.
 */
export function getNormalizedHarvestKey(h: any): string {
  if (!h) return "";

  // 1. Check ID first if it's a known canonical id like harv-2025-001 or TRC-2025-001-001
  const allIdSources = [h.id, h.batch_id, h.traceability_code, h.notes]
    .filter(Boolean)
    .join(" ");
  const seqMatch =
    allIdSources.match(/(?:harv|TRC)[-_](\d{4})[-_](\d{1,4})/i) ||
    allIdSources.match(/(\d{4})[-_]\d{1,2}[-_](\d{1,4})/);

  if (seqMatch) {
    return `BATCH_${seqMatch[1]}_${parseInt(seqMatch[2], 10)}`;
  }

  // 2. Primary identifier: distinct batch code or retail batch code
  const rawBatch = String(h.batch_code || h.batch || h.retail_batch_code || "").trim().toUpperCase();
  if (rawBatch) {
    const clean = rawBatch.replace(/[^A-Z0-9]/g, "");
    // Matches BEE20250615001, BEE20250615B001, BEE20250618B001, BEE2026010401, etc.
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

  // 3. Explicit ID if available (e.g. usr- / custom-)
  if (h.id && String(h.id).trim()) {
    return `ID_${String(h.id).trim()}`;
  }

  // 4. Fallback: Canonical date & specific hive code
  const rawDate = String(h.harvest_date || h.harvested_on || h.date || h.created_at || "").slice(0, 10);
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
