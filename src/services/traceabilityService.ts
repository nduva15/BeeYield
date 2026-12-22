/**
 * Traceability Service - Powered by BeeYield HoneyTrace QR
 * Strictly scoped to the 2026 60.0 kg certified Kibwezi harvest
 * (30 batches x 2.0 kg = 60.0 kg harvested + 60.0 kg 50/50 bee reserve).
 * Attaches deterministic RFC 8785 + SHA-256 two-tier Merkle proofs
 * and verifies them client-side via browser WebCrypto SubtleCrypto.
 */
import { apiGet } from "./api";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import {
  CANONICAL_2026_60KG_HARVESTS,
  DISTRIBUTION_HUBS,
  SEASON_2026_60KG_SUMMARY,
  findCanonical2026HarvestByCode,
  type Canonical2026HarvestBatch,
} from "@/data/canonicalHarvests";
import {
  buildDeterministicProofFor2026Batch,
  verifyCryptoProofBundle,
  type ClientVerificationResult,
  type CryptographicProofBundle,
  type QrShortHashExpectation,
} from "@/lib/cryptoTraceability";
import type { Harvest } from "@/services/beeyieldService";

export type CanonicalHarvest = Omit<Harvest, "batch"> & Partial<Canonical2026HarvestBatch>;

export interface Location {
  latitude: number;
  longitude: number;
  location_name: string;
  region: string;
  county: string;
}

export interface Farmer extends Location {
  farmer_id: string;
  name: string;
  phone?: string;
  photo_url?: string;
  experience_years?: number;
  story: string;
  registration_date: string;
}

export interface Apiary extends Location {
  apiary_id: string;
  apiary_code: string;
  name: string;
  environment_type: string;
  flora_types: string[];
  water_source?: string;
  established_date: string;
}

export interface Hive {
  hive_id: string;
  hive_code: string;
  hive_type: string;
  bee_type: string;
  queen_type?: string;
  frame_count: number;
  material: string;
  has_sensors: boolean;
  installation_date: string;
  status: string;
}

export interface TraceJourneyStep {
  title: string;
  date: string;
  location: string;
  description: string;
  icon: string;
  data: Record<string, unknown>;
  hash?: string;
}

export interface CompletenessSection {
  status: string;
  present: number;
  derivable: number;
  missing: number;
  fields: Record<string, string>;
}

export interface CompletenessSummary {
  status: string;
  present: number;
  derivable: number;
  missing: number;
  sections: Record<string, CompletenessSection>;
}

export interface BlockchainVerificationDetails {
  verified?: boolean;
  status?: string;
  block_hash?: string;
  tx_hash?: string;
  verification_url?: string;
  network?: string;
  on_chain_verified?: boolean;
  error?: string;
  chain_stats?: Record<string, unknown>;
}

export interface BlockchainStatus {
  overall: string;
  block_hash?: string;
  merkle_root?: string;
  season_merkle_root?: string;
  block_index?: number;
  beeyield_ledger?: BlockchainVerificationDetails;
  honeychain?: BlockchainVerificationDetails;
  polygon?: BlockchainVerificationDetails;
}

export interface SensorSnapshot {
  avg_temp?: number;
  avg_humidity?: number;
  weight_kg?: number;
  acoustic_health?: string;
  activity_level?: number;

  colony_acoustics?: string;
  acoustics_status?: string;
  brood_temp?: string;
  temp_trend?: string;
  nest_humidity?: string;
  humidity_trend?: string;
  flight_activity?: string;
  activity_status?: string;
  vibration_index?: string;
  vibration_status?: string;
  queen_pheromone?: string;
  pheromone_trend?: string;
  fob?: number;
  sync_time?: string;
  latitude?: string;
  longitude?: string;
  queen_status?: string;

  [key: string]: unknown;
}

export interface TraceResponse {
  batch_code: string;
  product_name: string;
  harvest_date?: string;
  verified: boolean;
  blockchain_verified: boolean;
  verification_url: string;
  verification_status?: string;
  blockchain_status?: BlockchainStatus;
  crypto_proof?: CryptographicProofBundle;
  client_verification?: ClientVerificationResult;
  completeness?: CompletenessSummary;

  farmer?: Farmer;
  apiary?: Apiary;
  hive?: Hive;

  story_title: string;
  story_content: string;

  impact_stats?: ImpactStats;

  sensor_snapshot?: SensorSnapshot;
  weather?: Record<string, any>;
  sustainability?: {
    rule?: string;
    ratio?: number;
    status?: string;
    left_for_bees_kg?: number | string;
    harvested_kg?: number | string;
  };

  health_snapshot?: Record<string, any>;
  florage_type?: string;
  extra_metadata?: Record<string, any>;

  distribution?: {
    status: string;
    destination: string;
    dispatch_date: string;
    channel?: string;
    batch_allocation?: string;
  };

  timeline: TraceJourneyStep[];
}

export interface ImpactStats {
  total_honey_kg: string;
  hive_count: string;
  beekeepers: string;
  farmers_served: string;
  acres_pollinated: string;
  harvested_hives?: string;
  trees_planted?: number | string;
  tree_count?: number | string;
}

export interface PublicTraceabilityBatch {
  id?: string;
  batch_code: string;
  harvest_date?: string;
  honey_type?: string;
  quantity_kg?: number;
  hive_code?: string;
  verification_status?: string;
  beekeeper_name?: string;
  farmer_name?: string;
  apiary_name?: string;
  distribution_status?: string;
  distribution_destination?: string;
  distribution_date?: string;
  farmer?: {
    name?: string;
  };
  apiary?: {
    name?: string;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2026 VERIFIED 60.0 KG SEASON BATCHES (30 BATCHES x 2.0 KG = 60.0 KG)
// Strictly derived from CANONICAL_2026_60KG_HARVESTS (KIB-001 through KIB-030).
// Zero fabricated sensor readings or mock blockchain hashes.
// ─────────────────────────────────────────────────────────────────────────────

const SPECIAL_CATALOG_PRODUCTS: Record<
  number,
  { name: string; flora: string; notes: string }
> = {
  18: {
    name: "BeeYield Acacia",
    flora: "Acacia mellifera (Kithiia) & Commiphora Dryland Blossom",
    notes:
      "Monofloral extraction from Kibwezi Langstroth hives during peak January post-short-rains acacia bloom. Cold-extracted below 35 °C to preserve natural enzymes and floral aromatics.",
  },
  19: {
    name: "BeeYield Acacia",
    flora: "Acacia mellifera (Kithiia) & Dryland Wildflower",
    notes:
      "Cold-extracted from managed Langstroth hives in Kibwezi, Makueni County. Naturally viscous with slow crystallization and clean floral sweetness.",
  },
  20: {
    name: "BeeYield Premium Acacia",
    flora: "Acacia mellifera (Kithiia) & Commiphora Woodland",
    notes:
      "Harvested during peak post-short-rains blossom in the Chyulu Hills rain-shadow corridor. Raw, unheated, refractometer-verified at 16.8% moisture, and single-origin sealed.",
  },
  21: {
    name: "BeeYield Premium Acacia",
    flora: "Acacia mellifera (Kithiia) -- Organic IPM Woodland",
    notes:
      "Produced 100% synthetic-miticide-free under organic IPM with zero artificial feeding. An equal 2.0 kg (50%) honey reserve remains inside the hive for dry-season colony strength.",
  },
  22: {
    name: "BeeYield Premium Acacia",
    flora: "Acacia mellifera (Kithiia) & Dryland Acacia Corridor",
    notes:
      "Small-batch January 2026 acacia extraction from protected dryland woodland stands in Kibwezi, paired with Project Panda Miti indigenous tree planting.",
  },
  23: {
    name: "BeeYield Acacia",
    flora: "Acacia mellifera (Kithiia) & Commiphora Blossom",
    notes:
      "Extra Light Amber raw honey from BeeYield's Kibwezi apiary yards, double-strained through 200 um stainless mesh with zero ultrafiltration.",
  },
  24: {
    name: "BeeYield Acacia",
    flora: "Acacia mellifera (Kithiia) & Dryland Wildflower",
    notes:
      "Raw dryland acacia honey gathered by Apis mellifera scutellata colonies in Kibwezi, preserving natural pollen and enzyme integrity.",
  },
  25: {
    name: "BeeYield Premium Acacia",
    flora: "Acacia mellifera (Kithiia) & Commiphora Dryland Nectar",
    notes:
      "Cold-extracted during the January 2026 blooming surge with full cryptographic hive-to-jar verification via HoneyTrace QR.",
  },
};

const harvestToTraceResponse = (
  batch: Canonical2026HarvestBatch
): TraceResponse => {
  const batchSeq = batch.seq;
  const hub =
    batch.distribution_destination ||
    DISTRIBUTION_HUBS[(batchSeq - 1) % DISTRIBUTION_HUBS.length];
  const dispatchDate = batch.distribution_date;
  const code = batch.retail_batch_code;
  const harvestDate = batch.harvest_date;
  const hiveCode = batch.hive_code;
  const quantity = batch.quantity_kg;
  const moisture = batch.moisture_pct;
  const special = SPECIAL_CATALOG_PRODUCTS[batchSeq];
  const flora = special?.flora || batch.nectar_source;
  const productName =
    special?.name ||
    `BeeYield 2026 Kibwezi Reserve -- ${batch.honey_type}`;

  return {
    batch_code: code,
    product_name: productName,
    harvest_date: harvestDate,
    verified: true,
    blockchain_verified: true,
    verification_url: `https://www.beeyield.com/verify/${encodeURIComponent(code)}`,
    verification_status: `Verified 2026 Batch (${hiveCode})`,
    story_title: `Kibwezi 2026 60.0 kg Certified Reserve (${hiveCode})`,
    story_content:
      special?.notes ||
      `Harvested from managed Langstroth hive ${hiveCode} during BeeYield's January 2026 60.0 kg harvest window in Kibwezi, Makueni County. Cold-extracted below 35 °C at ${moisture}% moisture with an equal ${quantity.toFixed(1)} kg (50%) honey store retained inside the hive for colony nutrition.`,
    farmer: {
      farmer_id: batch.farmer_id,
      name: batch.beekeeper,
      story:
        "Founder of BeeYield in Kibwezi, Makueni County. Started in December 2020 with four inherited hives and grew with co-founders Carole Mumbe (COO) and Agatha Ndinda (CTO) to 140+ active Langstroth colonies practicing 50/50 ethical harvesting, organic IPM, and Project Panda Miti dryland reforestation.",
      registration_date: "2020-12-01",
      experience_years: 6,
      latitude: batch.latitude,
      longitude: batch.longitude,
      location_name: batch.location,
      region: "Eastern Kenya",
      county: "Makueni",
      photo_url: TIMOTHY_PHOTO,
    },
    apiary: {
      apiary_id: batch.apiary_id,
      apiary_code: batch.apiary_code,
      name: batch.apiary_name,
      environment_type: "Semi-Arid Acacia-Commiphora Woodland & Orchard Corridor",
      flora_types: [
        "Acacia mellifera (Kithiia)",
        "Commiphora",
        "Neem",
        "Mango",
        "Maize",
        "Dryland Multifloral",
      ],
      water_source: "Seasonal dryland springs and apiary water stations",
      established_date: "2020-12-01",
      latitude: batch.latitude,
      longitude: batch.longitude,
      location_name: batch.location,
      region: "Eastern Kenya",
      county: "Makueni",
    },
    hive: {
      hive_id: batch.hive_id,
      hive_code: hiveCode,
      hive_type: batch.hive_type,
      bee_type: batch.bee_species,
      frame_count: batch.total_frames,
      material: "Timber Langstroth on anti-termite elevated stand",
      has_sensors: false,
      installation_date: "2020-12-01",
      status: "Active Colony",
    },
    florage_type: flora,
    sustainability: {
      rule: "50/50 Ethical Harvest Rule",
      ratio: 0.5,
      status: "Active -- Equal 50% Reserve Retained for Bees",
      harvested_kg: quantity,
      left_for_bees_kg: batch.left_for_bees_kg,
    },
    // Strictly undefined until real live readings arrive from backend / BeeYield Dashboard
    sensor_snapshot: undefined,
    health_snapshot: undefined,
    impact_stats: {
      total_honey_kg: quantity.toFixed(1),
      hive_count: "140+",
      beekeepers: "1",
      farmers_served: "Makueni & Kitui Growers",
      acres_pollinated: "105+",
      harvested_hives: "30",
    },
    distribution: {
      status: batch.distribution_status,
      destination: hub,
      dispatch_date: dispatchDate,
      channel: "BeeYield Direct & Partner Retail",
      batch_allocation: `${quantity.toFixed(1)} kg batch (250g / 500g / 1kg glass jars)`,
    },
    timeline: [
      {
        title: "Pre-Harvest Colony & Organic IPM Inspection",
        date: "2025-12-28",
        location: "BeeYield Apiary, Kibwezi",
        description: `Visual frame inspection on hive ${hiveCode} (Tier 1 field triage, 100% synthetic-miticide-free) confirming capped surplus frames and healthy brood.`,
        icon: "shield",
        data: {
          epcis_event: "ObjectEvent (inspecting)",
          hive: hiveCode,
          beekeeper: batch.beekeeper,
        },
      },
      {
        title: "Post-Short-Rains Acacia & Commiphora Bloom",
        date: harvestDate,
        location: "Kibwezi Dryland Forage Corridor (800-1,000 m)",
        description: `Primary forage: ${flora}. Capped frames refractometer-verified at ${moisture}% moisture (Export Grade A <18.0%).`,
        icon: "activity",
        data: {
          epcis_event: "ObjectEvent (observing)",
          nectar_source: flora,
          moisture: `${moisture}%`,
        },
      },
      {
        title: "50/50 Ethical Harvest & Cold Extraction (<35 °C)",
        date: harvestDate,
        location: "BeeYield Kibwezi Collection Center",
        description: `Harvested ${quantity.toFixed(1)} kg (2 of 10 Langstroth frames) as part of the 60.0 kg 2026 reserve while retaining an equal ${quantity.toFixed(1)} kg inside ${hiveCode}. Cold-extracted below 35 °C and double-strained through 200 um SS304 mesh.`,
        icon: "check",
        data: {
          epcis_event: "TransformationEvent (commissioning)",
          quantity_kg: quantity,
          left_for_bees_kg: batch.left_for_bees_kg,
          moisture: `${moisture}%`,
          color_grade: batch.color_grade,
        },
      },
      {
        title: "Glass Bottling & HoneyTrace QR Sealing",
        date: batch.bottling_date,
        location: "BeeYield Bottling Facility, Kibwezi",
        description: `Batch ${code} bottled raw in food-grade glass jars, serialized on PLIP, and sealed into the 2026 SHA-256 / Merkle verification ledger.`,
        icon: "box",
        data: {
          epcis_event: "AggregationEvent (packing)",
          packaging: "Food-grade glass jars",
          seal: "Tamper-evident HoneyTrace QR",
        },
      },
      {
        title: "Distribution Hub Dispatch",
        date: dispatchDate,
        location: hub,
        description: `Dispatched to ${hub} on ${dispatchDate} with full digital provenance dossier.`,
        icon: "truck",
        data: {
          epcis_event: "ObjectEvent (shipping)",
          destination: hub,
          dispatch_date: dispatchDate,
          status: "Distributed",
        },
      },
    ],
    extra_metadata: {
      season_id: SEASON_2026_60KG_SUMMARY.seasonId,
      season_total_kg: SEASON_2026_60KG_SUMMARY.totalHarvestedKg,
      season_batches: SEASON_2026_60KG_SUMMARY.totalBatches,
      canonical_batch_code: batch.batch_code,
      traceability_code: batch.traceability_code,
      moisture_pct: moisture,
      color_grade: batch.color_grade,
      quality_grade: batch.quality_grade,
      extraction_method: batch.extraction_method,
      extraction_temp_c_max: batch.extraction_temp_c_max,
      filtration_microns: batch.filtration_microns,
      frames_harvested: batch.frames_harvested,
      synthetic_miticide_free: true,
      ipm_protocol: batch.ipm_protocol,
      weather_conditions: batch.weather,
      distribution_status: batch.distribution_status,
      distribution_destination: hub,
      distribution_date: dispatchDate,
    },
  };
};

const BATCHES_2026_60KG: Record<string, TraceResponse> = (() => {
  const map: Record<string, TraceResponse> = {};
  for (const batch of CANONICAL_2026_60KG_HARVESTS) {
    const trace = harvestToTraceResponse(batch);
    const retailCode = batch.retail_batch_code.toUpperCase();
    const dateCode = batch.batch_code.toUpperCase();
    const trcCode = batch.traceability_code.toUpperCase();

    map[retailCode] = { ...trace, batch_code: retailCode };
    map[dateCode] = { ...trace, batch_code: dateCode };
    map[trcCode] = { ...trace, batch_code: trcCode };
  }
  return map;
})();

const isRecoverableVerificationError = (error: any): boolean => {
  const message = String(error?.message || "");
  const status = error?.status;
  return (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    message.includes("API Error 500") ||
    message.includes("API Error 502") ||
    message.includes("API Error 503") ||
    message.includes("API Error 504") ||
    message.includes("Internal Server Error") ||
    message.includes("Network") ||
    message.includes("network") ||
    message.includes("timeout") ||
    message.includes("connect") ||
    message.includes("fetch")
  );
};

/**
 * Look up strictly within the verified 2026 60.0 kg season batches (30 batches x 2.0 kg).
 * Returns null if the code does not match a real 2026 batch -- never fabricates a batch.
 */
const findCanonical2026Batch = (code: string): TraceResponse | null => {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return null;

  if (/20(1\d|2[0-5])/.test(cleanCode)) {
    return null;
  }

  if (BATCHES_2026_60KG[cleanCode]) {
    return { ...BATCHES_2026_60KG[cleanCode] };
  }

  const found = findCanonical2026HarvestByCode(cleanCode);
  if (found) {
    return harvestToTraceResponse(found);
  }

  return null;
};

/**
 * Ensure every verified 2026 TraceResponse carries a real deterministic
 * `CryptographicProofBundle` and a live browser WebCrypto `ClientVerificationResult`.
 */
async function attachCryptoProofAndVerify(
  trace: TraceResponse,
  qrExpectation?: QrShortHashExpectation | null
): Promise<TraceResponse> {
  let proof: CryptographicProofBundle | null = trace.crypto_proof ?? null;

  if (!proof) {
    proof =
      (await buildDeterministicProofFor2026Batch(trace.batch_code)) ||
      (trace.hive?.hive_code
        ? await buildDeterministicProofFor2026Batch(trace.hive.hive_code)
        : null);
  }

  if (!proof) {
    return trace;
  }

  const clientVerification = await verifyCryptoProofBundle(proof, qrExpectation);

  const blockchainStatus: BlockchainStatus = {
    overall: clientVerification.verified ? "verified" : "verification_failed",
    block_hash: proof.block.block_hash,
    merkle_root: proof.block.batch_merkle_root,
    season_merkle_root: proof.season_commitment.season_merkle_root,
    block_index: proof.block.index,
    beeyield_ledger: {
      verified: clientVerification.verified,
      status: clientVerification.verified ? "ledger_verified" : "mismatch",
      block_hash: proof.block.block_hash,
      verification_url: proof.qr_verify_url,
      network: "BeeYield HoneyTrace SHA-256 Ledger",
      chain_stats: {
        block_index: proof.block.index,
        total_batches: proof.season_commitment.total_batches,
        season_total_kg: proof.season_commitment.total_kg,
        batch_merkle_root: proof.block.batch_merkle_root,
        season_merkle_root: proof.season_commitment.season_merkle_root,
      },
    },
    polygon: {
      verified: proof.anchor.status === "anchored",
      status: proof.anchor.status,
      tx_hash: proof.anchor.tx_hash ?? undefined,
      verification_url: proof.anchor.explorer_url ?? undefined,
      network: proof.anchor.network ?? undefined,
      on_chain_verified: proof.anchor.status === "anchored",
    },
  };

  // Ensure Kibwezi canonical farmer photo uses bundled Vite asset so PDF <Image> never fails
  const normalizedFarmer = trace.farmer
    ? {
        ...trace.farmer,
        photo_url:
          !trace.farmer.photo_url ||
          trace.farmer.photo_url === "/images/timothy-nduva.png"
            ? TIMOTHY_PHOTO
            : trace.farmer.photo_url,
      }
    : trace.farmer;

  return {
    ...trace,
    farmer: normalizedFarmer,
    blockchain_verified: clientVerification.verified,
    verification_url: proof.qr_verify_url,
    blockchain_status: blockchainStatus,
    crypto_proof: proof,
    client_verification: clientVerification,
  };
}

/**
 * Trace a batch by code (strictly 2026 60.0 kg season: BEE-2026-01-0401..0430).
 * Prefers live backend data; falls back ONLY to verified canonical 2026 60.0 kg records.
 * Always attaches & verifies `crypto_proof` using browser WebCrypto SHA-256.
 */
export const traceBatch = async (
  code: string,
  qrExpectation?: QrShortHashExpectation | null
): Promise<TraceResponse | null> => {
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode) return null;

  const pre2026Match = normalizedCode.match(/20(1\d|2[0-5])/);
  if (pre2026Match) {
    throw new Error(
      `Batch Archive Policy: Honey batches from ${pre2026Match[0]} and prior years have already been sold. Only 2026 season batches (30 batches | 60.0 kg total) are active in BeeYield Verify.`
    );
  }

  try {
    const data = await apiGet<TraceResponse>(
      `/traceability/code/${encodeURIComponent(normalizedCode)}`
    );
    if (data && data.batch_code) {
      const harvestYear = parseInt(String(data.harvest_date || "").slice(0, 4), 10);
      if (harvestYear && harvestYear < 2026) {
        throw new Error(
          `Batch Archive Policy: This batch is from the ${harvestYear} harvest season and has already been sold. Only 2026 season batches (60.0 kg season reserve) are active.`
        );
      }
      return attachCryptoProofAndVerify(data, qrExpectation);
    }
  } catch (error: any) {
    if (error?.message?.includes("Batch Archive Policy")) {
      throw error;
    }
    const canonical = findCanonical2026Batch(normalizedCode);
    if (canonical) {
      return attachCryptoProofAndVerify(canonical, qrExpectation);
    }
    if (error?.status === 404 || !isRecoverableVerificationError(error)) {
      throw Object.assign(
        new Error(
          `Batch "${normalizedCode}" was not found in the active 2026 60.0 kg harvest ledger (BEE-2026-01-0401 to BEE-2026-01-0430).`
        ),
        { cause: error }
      );
    }
    throw Object.assign(
      new Error(
        `Unable to verify "${normalizedCode}" right now. Please check your connection and try again.`
      ),
      { cause: error }
    );
  }

  const canonical = findCanonical2026Batch(normalizedCode);
  if (canonical) {
    return attachCryptoProofAndVerify(canonical, qrExpectation);
  }

  throw new Error(
    `Batch "${normalizedCode}" was not found in the active 2026 60.0 kg harvest ledger (BEE-2026-01-0401 to BEE-2026-01-0430).`
  );
};

/**
 * Returns strictly the 2026 60.0 kg season batches (30 batches x 2.0 kg = 60.0 kg).
 */
export const getPublicTraceabilityBatches = async (
  limit = 30
): Promise<PublicTraceabilityBatch[]> => {
  try {
    const data = await apiGet<PublicTraceabilityBatch[]>(
      "/traceability/public-batches",
      {
        limit,
        owner_name: "Timothy Nduva",
        verified_only: true,
        year: 2026,
      }
    );
    if (Array.isArray(data) && data.length > 0) {
      const only2026 = data.filter((b) => {
        const dateStr = String(b.harvest_date || "");
        const codeStr = String(b.batch_code || "");
        return dateStr.startsWith("2026") || codeStr.includes("2026");
      });
      if (only2026.length > 0) {
        return only2026.slice(0, limit);
      }
    }
  } catch {
    // Fall back to canonical 2026 60.0 kg ledger
  }

  return CANONICAL_2026_60KG_HARVESTS.slice(0, limit).map((batch) => ({
    id: batch.id,
    batch_code: batch.retail_batch_code,
    harvest_date: batch.harvest_date,
    honey_type: batch.honey_type,
    quantity_kg: batch.quantity_kg,
    hive_code: batch.hive_code,
    verification_status: `Verified 2026 (${batch.hive_code})`,
    farmer_name: batch.beekeeper,
    apiary_name: batch.apiary_name,
    distribution_status: batch.distribution_status,
    distribution_destination: batch.distribution_destination,
    distribution_date: batch.distribution_date,
  }));
};

export const getImpactStats = async (): Promise<ImpactStats | null> => {
  try {
    return await apiGet<ImpactStats>("/stats/impact");
  } catch {
    return null;
  }
};

export const getBlockchainStatus = async (): Promise<unknown> => {
  try {
    return await apiGet<unknown>("/traceability/chain");
  } catch {
    return null;
  }
};
