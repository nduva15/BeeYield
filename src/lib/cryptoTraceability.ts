/**
 * BeeYield HoneyTrace Cryptographic Traceability Engine (Browser WebCrypto)
 * -------------------------------------------------------------------------
 * Byte-for-byte mirror of `api/_traceability_ledger.py`.
 *
 * Standards implemented:
 * - RFC 8785 (JCS) deterministic JSON canonicalization
 * - RFC 6962 domain-separated SHA-256 Merkle Trees (0x00 leaf, 0x01 internal node)
 * - Two-tier Merkle commitment:
 *     Tier 1: 6-leaf per-batch hive data Merkle tree (`batch_merkle_root`)
 *     Tier 2: 30-batch 2026 60.0 kg Season Merkle tree (`season_merkle_root`)
 * - Tamper-evident sequential block hash chain (Genesis + Blocks #1..#30)
 * - GS1 EPCIS 2.0 event semantics in Leaf 5 (`custody_epcis`)
 * - Zero-wallet, zero-dependency browser verification via WebCrypto SubtleCrypto
 */

export const HONEYTRACE_PROTOCOL = "beeyield-honeytrace-v2" as const;
export const SEASON_2026_ID = "2026-KIBWEZI-60KG" as const;
export const SEASON_2026_TOTAL_BATCHES = 30 as const;
export const SEASON_2026_TOTAL_KG = 60.0 as const;

export const DISTRIBUTION_HUBS_2026 = [
  "Nairobi Organic Farmers Market & Retail Hub",
  "Makueni Regional Farm Store & Collection Center",
  "Mombasa Coastal Organic Foods & Wellness Hub",
  "BeeYield Direct Digital Store (Online Jar Order Dispatch)",
  "Kisumu Lakeview Fresh Produce & Health Market",
  "Export Cold-Chain Hub (Direct Airfreight to Premium Retail)",
] as const;

export type HiveLeafKey =
  | "origin_identity"
  | "hive_colony"
  | "harvest_quality"
  | "sustainability_ipm"
  | "microclimate_forage"
  | "custody_epcis";

export interface CanonicalLeaf {
  index: number;
  key: HiveLeafKey;
  label: string;
  data: Record<string, unknown>;
  leaf_hash: string;
}

export interface MerkleProofStep {
  position: "left" | "right";
  hash: string;
}

export interface LedgerBlockHeader {
  index: number;
  protocol: typeof HONEYTRACE_PROTOCOL;
  previous_hash: string;
  block_hash: string;
  batch_merkle_root: string;
  timestamp_utc: string;
  batch_code: string;
  hive_code: string;
  harvest_date: string;
  quantity_kg: number;
}

export interface SeasonCommitment {
  season_id: typeof SEASON_2026_ID;
  total_batches: number;
  total_kg: number;
  season_merkle_root: string;
  genesis_hash: string;
  leaf_index: number;
  leaf_hash: string;
  merkle_proof: MerkleProofStep[];
}

export interface AnchorInfo {
  status: "ledger_verified" | "anchored";
  network: string | null;
  tx_hash: string | null;
  explorer_url: string | null;
  anchored_at: string | null;
}

export interface CryptographicProofBundle {
  protocol: typeof HONEYTRACE_PROTOCOL;
  canonicalization: "RFC8785-JCS";
  hash_algorithm: "SHA-256";
  domain_separation: {
    leaf_prefix: "0x00";
    node_prefix: "0x01";
  };
  block: LedgerBlockHeader;
  leaves: CanonicalLeaf[];
  season_commitment: SeasonCommitment;
  anchor: AnchorInfo;
  qr_verify_url: string;
}

export interface QrShortHashExpectation {
  blockShortHash?: string | null;
  seasonRootShortHash?: string | null;
}

export interface ClientVerificationChecks {
  leaves_valid: boolean;
  leaf_results: Array<{
    key: HiveLeafKey;
    label: string;
    valid: boolean;
    expected_hash: string;
    computed_hash: string;
  }>;
  batch_merkle_root_valid: boolean;
  block_hash_valid: boolean;
  season_leaf_valid: boolean;
  season_merkle_inclusion_valid: boolean;
  qr_short_hash_match: boolean | null;
}

export interface ClientVerificationResult {
  verified: boolean;
  checks: ClientVerificationChecks;
  computed_batch_merkle_root: string;
  computed_block_hash: string;
  computed_season_root: string;
  verified_at_iso: string;
  duration_ms: number;
  engine: "WebCrypto SubtleCrypto SHA-256";
  error?: string;
}

export interface Season2026LedgerSnapshot {
  protocol: typeof HONEYTRACE_PROTOCOL;
  season_id: typeof SEASON_2026_ID;
  total_batches: number;
  total_kg: number;
  genesis_hash: string;
  season_merkle_root: string;
  blocks: LedgerBlockHeader[];
}

// ---------------------------------------------------------------------------
// RFC 8785 (JCS) Deterministic JSON Canonicalization
// ---------------------------------------------------------------------------

export function canonicalizeJson(value: unknown): string {
  if (value === null || value === undefined) {
    return "null";
  }
  const valueType = typeof value;
  if (valueType === "boolean") {
    return value ? "true" : "false";
  }
  if (valueType === "number") {
    const num = value as number;
    if (!Number.isFinite(num)) {
      return "null";
    }
    if (Object.is(num, -0) || num === 0) {
      return "0";
    }
    return JSON.stringify(num);
  }
  if (valueType === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) =>
      item === undefined ? "null" : canonicalizeJson(item)
    );
    return `[${items.join(",")}]`;
  }
  if (valueType === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const pairs = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(record[k])}`);
    return `{${pairs.join(",")}}`;
  }
  return "null";
}

// ---------------------------------------------------------------------------
// WebCrypto SHA-256 Primitives (Works in Browser & Node 20+ globalThis.crypto)
// ---------------------------------------------------------------------------

const textEncoder = new TextEncoder();

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      "WebCrypto SubtleCrypto is unavailable in this environment (requires HTTPS or localhost)."
    );
  }
  return subtle;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) {
    throw new Error(`Invalid hex digest: ${hex}`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Bytes(data: Uint8Array): Promise<string> {
  const subtle = getSubtleCrypto();
  // Create a clean ArrayBuffer copy to satisfy strict BufferSource typing in TS 5/6
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await subtle.digest("SHA-256", copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

export async function sha256String(text: string): Promise<string> {
  return sha256Bytes(textEncoder.encode(text));
}

/** RFC 6962 Leaf Hash: SHA-256(0x00 || UTF-8(canonicalString)) */
export async function hashMerkleLeaf(canonicalString: string): Promise<string> {
  const payload = textEncoder.encode(canonicalString);
  const prefixed = new Uint8Array(1 + payload.byteLength);
  prefixed[0] = 0x00;
  prefixed.set(payload, 1);
  return sha256Bytes(prefixed);
}

/** RFC 6962 Internal Node Hash: SHA-256(0x01 || leftBytes || rightBytes) */
export async function hashMerkleNode(leftHex: string, rightHex: string): Promise<string> {
  const left = hexToBytes(leftHex);
  const right = hexToBytes(rightHex);
  const combined = new Uint8Array(1 + left.byteLength + right.byteLength);
  combined[0] = 0x01;
  combined.set(left, 1);
  combined.set(right, 1 + left.byteLength);
  return sha256Bytes(combined);
}

export async function computeMerkleRootFromLeafHashes(leafHashes: string[]): Promise<string> {
  if (leafHashes.length === 0) {
    return sha256Bytes(new Uint8Array([0x00]));
  }
  let level = [...leafHashes];
  while (level.length > 1) {
    const nextLevel: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      nextLevel.push(await hashMerkleNode(left, right));
    }
    level = nextLevel;
  }
  return level[0];
}

export async function buildMerkleProofFromLeafHashes(
  leafHashes: string[],
  targetIndex: number
): Promise<{ root: string; proof: MerkleProofStep[] }> {
  if (targetIndex < 0 || targetIndex >= leafHashes.length) {
    throw new Error(`Merkle targetIndex ${targetIndex} out of bounds for ${leafHashes.length} leaves`);
  }
  const proof: MerkleProofStep[] = [];
  let level = [...leafHashes];
  let idx = targetIndex;

  while (level.length > 1) {
    const nextLevel: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      if (i === idx) {
        proof.push({ position: "right", hash: right });
      } else if (i + 1 === idx) {
        proof.push({ position: "left", hash: left });
      }
      nextLevel.push(await hashMerkleNode(left, right));
    }
    idx = Math.floor(idx / 2);
    level = nextLevel;
  }

  return { root: level[0], proof };
}

export async function computeMerkleRootFromProof(
  leafHash: string,
  proof: MerkleProofStep[]
): Promise<string> {
  let current = leafHash.toLowerCase();
  for (const step of proof) {
    if (step.position === "left") {
      current = await hashMerkleNode(step.hash, current);
    } else {
      current = await hashMerkleNode(current, step.hash);
    }
  }
  return current;
}

// ---------------------------------------------------------------------------
// Block Hash Helpers
// ---------------------------------------------------------------------------

export async function computeGenesisHash(): Promise<string> {
  const genesisHeader = {
    index: 0,
    network: "BeeYield HoneyTrace Ledger",
    previous_hash: "0".repeat(64),
    protocol: HONEYTRACE_PROTOCOL,
    season_id: SEASON_2026_ID,
    total_batches: SEASON_2026_TOTAL_BATCHES,
    total_kg: SEASON_2026_TOTAL_KG,
  };
  return sha256String(`beeyield:genesis:v2:${canonicalizeJson(genesisHeader)}`);
}

export async function computeBlockHash(header: {
  index: number;
  protocol: string;
  previous_hash: string;
  batch_merkle_root: string;
  timestamp_utc: string;
  batch_code: string;
  hive_code: string;
  harvest_date: string;
  quantity_kg: number;
}): Promise<string> {
  const canonicalPayload = canonicalizeJson({
    batch_code: header.batch_code,
    batch_merkle_root: header.batch_merkle_root,
    harvest_date: header.harvest_date,
    hive_code: header.hive_code,
    index: header.index,
    previous_hash: header.previous_hash,
    protocol: header.protocol,
    quantity_kg: header.quantity_kg,
    timestamp_utc: header.timestamp_utc,
  });
  return sha256String(`beeyield:block:v2:${canonicalPayload}`);
}

// ---------------------------------------------------------------------------
// Canonical 2026 60.0 kg Season Ledger Builder (Deterministic Offline/Online Mirror)
// ---------------------------------------------------------------------------

interface Canonical2026BatchSeed {
  seq: number;
  batch_code: string;
  canonical_batch_code: string;
  traceability_code: string;
  hive_code: string;
  hive_id: string;
  harvest_date: string;
  bottling_date: string;
  dispatch_date: string;
  timestamp_utc: string;
  distribution_hub: string;
  quantity_kg: number;
  left_for_bees_kg: number;
  frames_harvested: number;
  moisture_pct: number;
}

function getCanonical2026BatchSeeds(): Canonical2026BatchSeed[] {
  const seeds: Canonical2026BatchSeed[] = [];
  for (let seq = 1; seq <= SEASON_2026_TOTAL_BATCHES; seq++) {
    const pad3 = String(seq).padStart(3, "0");
    const pad2 = String(seq).padStart(2, "0");
    const harvestDay = 3 + ((seq - 1) % 8);
    const dispatchDay = 11 + ((seq - 1) % 5);
    const harvestDate = `2026-01-${String(harvestDay).padStart(2, "0")}`;
    const dispatchDate = `2026-01-${String(dispatchDay).padStart(2, "0")}`;
    seeds.push({
      seq,
      batch_code: `BEE-2026-01-04${pad2}`,
      canonical_batch_code: `BEE-20260103-${pad3}`,
      traceability_code: `TRC-2026-${pad3}-${pad3}`,
      hive_code: `KIB-${pad3}`,
      hive_id: `hive-kib-${pad3}`,
      harvest_date: harvestDate,
      bottling_date: "2026-01-10",
      dispatch_date: dispatchDate,
      timestamp_utc: `${dispatchDate}T12:00:00Z`,
      distribution_hub: DISTRIBUTION_HUBS_2026[(seq - 1) % DISTRIBUTION_HUBS_2026.length],
      quantity_kg: 2.0,
      left_for_bees_kg: 2.0,
      frames_harvested: 2,
      moisture_pct: 16.8,
    });
  }
  return seeds;
}

function buildCanonicalLeavesData(seed: Canonical2026BatchSeed): Array<{
  index: number;
  key: HiveLeafKey;
  label: string;
  data: Record<string, unknown>;
}> {
  return [
    {
      index: 0,
      key: "origin_identity",
      label: "Colony & Apiary Origin",
      data: {
        apiary_code: "KIB-HQ",
        apiary_id: "API-KIBWEZI-01",
        apiary_name: "BeeYield Apiary in Kibwezi Kenya",
        batch_code: seed.batch_code,
        canonical_batch_code: seed.canonical_batch_code,
        county: "Makueni",
        farmer_id: "F-NDUVA-01",
        farmer_name: "Timothy Nduva",
        latitude: -2.4167,
        location_name: "Kibwezi, Makueni County, Kenya",
        longitude: 37.9667,
        region: "Eastern Kenya",
        traceability_code: seed.traceability_code,
      },
    },
    {
      index: 1,
      key: "hive_colony",
      label: "Hive & Colony Specification",
      data: {
        bee_species: "Apis mellifera scutellata",
        frame_count: 10,
        frames_harvested: seed.frames_harvested,
        hive_code: seed.hive_code,
        hive_id: seed.hive_id,
        hive_type: "Langstroth 10-Frame",
        installation_date: "2020-12-01",
        sensor_partner_status: "Apisense VitalSensor Field Partner (June 2026 Rollout)",
      },
    },
    {
      index: 2,
      key: "harvest_quality",
      label: "Harvest & Quality Lab Metrics",
      data: {
        codex_standard: "Codex Alimentarius CXS 12-1981 (<=20.0% moisture)",
        cold_extraction_max_c: 35,
        color_grade: "Extra Light Amber",
        extraction_method: "Cold extracted (<35 C), double strained (200 um), SS304",
        filtration_microns: 200,
        harvest_date: seed.harvest_date,
        honey_type: "Post-Short-Rains Kibwezi Acacia Blossom",
        kebs_standard: "KEBS KS EAS 36:2020 (<=20.0% moisture)",
        moisture_pct: seed.moisture_pct,
        quality_grade: "Export Grade A (<18% moisture)",
        quantity_kg: seed.quantity_kg,
      },
    },
    {
      index: 3,
      key: "sustainability_ipm",
      label: "Health, Organic IPM & 50/50 Reserve",
      data: {
        biosecurity_measures: "Anti-termite elevated stands & physical hive guards",
        ethical_rule: "50_percent_left_for_bees",
        inspection_type: "Visual frame check at harvest (2 of 10 capped frames)",
        left_for_bees_kg: seed.left_for_bees_kg,
        organic_ipm: true,
        reserve_ratio: 0.5,
        synthetic_miticide_free: true,
      },
    },
    {
      index: 4,
      key: "microclimate_forage",
      label: "Environment, Forage & Microclimate",
      data: {
        apiary_habitat: "Semi-Arid Acacia Savanna & Orchard Corridor",
        conservation_program: "Project Panda Miti (Indigenous Dryland Reforestation)",
        extraction_weather: "28 C, 40% RH, clear dry extraction conditions",
        flora_types: ["Acacia", "Neem", "Maize", "Mango", "Forest Multifloral"],
        florage_type: "Acacia, Neem, Maize, Mango & Forest Multifloral",
        iot_telemetry_mode: "apiary_weather_and_manual_inspection_baseline",
        water_source: "Seasonal rainfall and groundwater",
      },
    },
    {
      index: 5,
      key: "custody_epcis",
      label: "GS1 EPCIS 2.0 Custody & Distribution",
      data: {
        bottling_date: seed.bottling_date,
        dispatch_date: seed.dispatch_date,
        distribution_hub: seed.distribution_hub,
        epcis_standard: "GS1 EPCIS 2.0",
        events: [
          {
            bizStep: "inspecting",
            date: seed.harvest_date,
            location: "BeeYield Apiary, Kibwezi",
            type: "ObjectEvent",
          },
          {
            bizStep: "commissioning",
            date: seed.harvest_date,
            location: "BeeYield Kibwezi Collection Center",
            type: "TransformationEvent",
          },
          {
            bizStep: "packing",
            date: seed.bottling_date,
            location: "BeeYield Bottling Facility, Kibwezi",
            type: "AggregationEvent",
          },
          {
            bizStep: "shipping",
            date: seed.dispatch_date,
            location: seed.distribution_hub,
            type: "ObjectEvent",
          },
        ],
        packaging: "Food-grade glass jars with tamper-evident HoneyTrace QR seal",
      },
    },
  ];
}

interface BuiltLedgerCache {
  genesis_hash: string;
  season_merkle_root: string;
  bundlesByCode: Map<string, CryptographicProofBundle>;
  blocks: LedgerBlockHeader[];
}

let cachedLedgerPromise: Promise<BuiltLedgerCache> | null = null;

async function getBuilt2026Ledger(): Promise<BuiltLedgerCache> {
  if (cachedLedgerPromise) {
    return cachedLedgerPromise;
  }

  cachedLedgerPromise = (async () => {
    const seeds = getCanonical2026BatchSeeds();
    const genesisHash = await computeGenesisHash();
    const builtItems: Array<{
      seed: Canonical2026BatchSeed;
      block: LedgerBlockHeader;
      leaves: CanonicalLeaf[];
    }> = [];

    let previousHash = genesisHash;
    for (const seed of seeds) {
      const rawLeaves = buildCanonicalLeavesData(seed);
      const leaves: CanonicalLeaf[] = [];
      for (const raw of rawLeaves) {
        const leafHash = await hashMerkleLeaf(canonicalizeJson(raw.data));
        leaves.push({
          index: raw.index,
          key: raw.key,
          label: raw.label,
          data: raw.data,
          leaf_hash: leafHash,
        });
      }

      const batchMerkleRoot = await computeMerkleRootFromLeafHashes(
        leaves.map((l) => l.leaf_hash)
      );

      const blockHash = await computeBlockHash({
        index: seed.seq,
        protocol: HONEYTRACE_PROTOCOL,
        previous_hash: previousHash,
        batch_merkle_root: batchMerkleRoot,
        timestamp_utc: seed.timestamp_utc,
        batch_code: seed.batch_code,
        hive_code: seed.hive_code,
        harvest_date: seed.harvest_date,
        quantity_kg: seed.quantity_kg,
      });

      const block: LedgerBlockHeader = {
        index: seed.seq,
        protocol: HONEYTRACE_PROTOCOL,
        previous_hash: previousHash,
        block_hash: blockHash,
        batch_merkle_root: batchMerkleRoot,
        timestamp_utc: seed.timestamp_utc,
        batch_code: seed.batch_code,
        hive_code: seed.hive_code,
        harvest_date: seed.harvest_date,
        quantity_kg: seed.quantity_kg,
      };

      builtItems.push({ seed, block, leaves });
      previousHash = blockHash;
    }

    const seasonLeafHashes = await Promise.all(
      builtItems.map((item) => hashMerkleLeaf(item.block.block_hash))
    );
    const seasonMerkleRoot = await computeMerkleRootFromLeafHashes(seasonLeafHashes);

    const bundlesByCode = new Map<string, CryptographicProofBundle>();
    for (let i = 0; i < builtItems.length; i++) {
      const { seed, block, leaves } = builtItems[i];
      const { proof } = await buildMerkleProofFromLeafHashes(seasonLeafHashes, i);
      const qrVerifyUrl = `https://www.beeyield.com/verify/${encodeURIComponent(
        seed.batch_code
      )}?h=${block.block_hash.slice(0, 16)}&r=${seasonMerkleRoot.slice(0, 16)}`;

      const bundle: CryptographicProofBundle = {
        protocol: HONEYTRACE_PROTOCOL,
        canonicalization: "RFC8785-JCS",
        hash_algorithm: "SHA-256",
        domain_separation: {
          leaf_prefix: "0x00",
          node_prefix: "0x01",
        },
        block,
        leaves,
        season_commitment: {
          season_id: SEASON_2026_ID,
          total_batches: SEASON_2026_TOTAL_BATCHES,
          total_kg: SEASON_2026_TOTAL_KG,
          season_merkle_root: seasonMerkleRoot,
          genesis_hash: genesisHash,
          leaf_index: i,
          leaf_hash: seasonLeafHashes[i],
          merkle_proof: proof,
        },
        anchor: {
          status: "ledger_verified",
          network: null,
          tx_hash: null,
          explorer_url: null,
          anchored_at: null,
        },
        qr_verify_url: qrVerifyUrl,
      };

      bundlesByCode.set(seed.batch_code.toUpperCase(), bundle);
      bundlesByCode.set(seed.canonical_batch_code.toUpperCase(), bundle);
      bundlesByCode.set(seed.traceability_code.toUpperCase(), bundle);
      bundlesByCode.set(seed.hive_code.toUpperCase(), bundle);
    }

    return {
      genesis_hash: genesisHash,
      season_merkle_root: seasonMerkleRoot,
      bundlesByCode,
      blocks: builtItems.map((item) => item.block),
    };
  })();

  return cachedLedgerPromise;
}

/**
 * Resolve the deterministic 2026 60.0 kg cryptographic proof bundle for any
 * valid retail code (`BEE-2026-01-0401..0430`), date code (`BEE-20260103-001..030`),
 * trace code (`TRC-2026-001-001..030-030`), or hive code (`KIB-001..KIB-030`).
 */
export async function buildDeterministicProofFor2026Batch(
  codeOrHive: string
): Promise<CryptographicProofBundle | null> {
  const clean = (codeOrHive || "").trim().toUpperCase();
  if (!clean) return null;
  const ledger = await getBuilt2026Ledger();
  const direct = ledger.bundlesByCode.get(clean);
  if (direct) return direct;

  const stripped = clean.replace(/[^A-Z0-9]/g, "");
  for (const [key, bundle] of ledger.bundlesByCode.entries()) {
    if (key.replace(/[^A-Z0-9]/g, "") === stripped) {
      return bundle;
    }
  }
  return null;
}

/**
 * Return the full 30-block 2026 60.0 kg season ledger snapshot for audit tables / PDF Page 4-5.
 */
export async function getSeason2026LedgerSnapshot(): Promise<Season2026LedgerSnapshot> {
  const ledger = await getBuilt2026Ledger();
  return {
    protocol: HONEYTRACE_PROTOCOL,
    season_id: SEASON_2026_ID,
    total_batches: SEASON_2026_TOTAL_BATCHES,
    total_kg: SEASON_2026_TOTAL_KG,
    genesis_hash: ledger.genesis_hash,
    season_merkle_root: ledger.season_merkle_root,
    blocks: ledger.blocks,
  };
}

// ---------------------------------------------------------------------------
// Zero-Trust Client-Side Verification (WebCrypto SubtleCrypto)
// ---------------------------------------------------------------------------

/**
 * Cross-check optional `?h=` (block short hash) and `?r=` (season Merkle root short hash)
 * query parameters scanned from a physical jar QR code against a proof bundle.
 */
export function verifyQrShortHashes(
  proof: CryptographicProofBundle,
  expectation?: QrShortHashExpectation | null
): boolean | null {
  const expectedBlock = expectation?.blockShortHash?.trim().toLowerCase() || "";
  const expectedRoot = expectation?.seasonRootShortHash?.trim().toLowerCase() || "";
  if (!expectedBlock && !expectedRoot) {
    return null;
  }
  const blockOk =
    !expectedBlock ||
    proof.block.block_hash.toLowerCase().startsWith(expectedBlock);
  const rootOk =
    !expectedRoot ||
    proof.season_commitment.season_merkle_root
      .toLowerCase()
      .startsWith(expectedRoot);
  return blockOk && rootOk;
}

/**
 * Independently verify a `CryptographicProofBundle` inside the browser using WebCrypto SHA-256:
 * 1. Re-canonicalize every individual hive data leaf (RFC 8785 JCS) and verify SHA-256(0x00 || leaf)
 * 2. Recompute `batch_merkle_root` from the 6 recomputed leaf hashes
 * 3. Recompute `block_hash` from the canonical block header (linking previous_hash + batch_merkle_root)
 * 4. Verify `season_commitment.leaf_hash == SHA-256(0x00 || block_hash)`
 * 5. Walk the 5-step Merkle inclusion proof to recompute `season_merkle_root`
 * 6. Optionally verify printed jar QR short hashes (`?h=` / `?r=`)
 */
export async function verifyCryptoProofBundle(
  proof: CryptographicProofBundle,
  qrExpectation?: QrShortHashExpectation | null
): Promise<ClientVerificationResult> {
  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  try {
    // 1. Verify each individual hive data leaf
    const leafResults: ClientVerificationChecks["leaf_results"] = [];
    const computedLeafHashes: string[] = [];

    for (const leaf of proof.leaves) {
      const computed = await hashMerkleLeaf(canonicalizeJson(leaf.data));
      computedLeafHashes.push(computed);
      leafResults.push({
        key: leaf.key,
        label: leaf.label,
        valid: computed === leaf.leaf_hash.toLowerCase(),
        expected_hash: leaf.leaf_hash.toLowerCase(),
        computed_hash: computed,
      });
    }

    const leavesValid =
      leafResults.length > 0 && leafResults.every((r) => r.valid);

    // 2. Recompute batch Merkle root from recomputed leaf hashes
    const computedBatchMerkleRoot =
      await computeMerkleRootFromLeafHashes(computedLeafHashes);
    const batchMerkleRootValid =
      computedBatchMerkleRoot === proof.block.batch_merkle_root.toLowerCase();

    // 3. Recompute block hash using the recomputed batch Merkle root
    const computedBlockHash = await computeBlockHash({
      index: proof.block.index,
      protocol: proof.block.protocol,
      previous_hash: proof.block.previous_hash,
      batch_merkle_root: computedBatchMerkleRoot,
      timestamp_utc: proof.block.timestamp_utc,
      batch_code: proof.block.batch_code,
      hive_code: proof.block.hive_code,
      harvest_date: proof.block.harvest_date,
      quantity_kg: proof.block.quantity_kg,
    });
    const blockHashValid =
      computedBlockHash === proof.block.block_hash.toLowerCase();

    // 4. Verify season leaf hash matches recomputed block hash
    const computedSeasonLeafHash = await hashMerkleLeaf(computedBlockHash);
    const seasonLeafValid =
      computedSeasonLeafHash === proof.season_commitment.leaf_hash.toLowerCase();

    // 5. Walk Merkle inclusion proof to recompute 2026 60 kg season Merkle root
    const computedSeasonRoot = await computeMerkleRootFromProof(
      computedSeasonLeafHash,
      proof.season_commitment.merkle_proof
    );
    const seasonMerkleInclusionValid =
      computedSeasonRoot ===
      proof.season_commitment.season_merkle_root.toLowerCase();

    // 6. Optional QR short-hash match
    const qrShortHashMatch = verifyQrShortHashes(proof, qrExpectation);

    const verified =
      leavesValid &&
      batchMerkleRootValid &&
      blockHashValid &&
      seasonLeafValid &&
      seasonMerkleInclusionValid &&
      qrShortHashMatch !== false;

    const elapsed =
      (typeof performance !== "undefined" ? performance.now() : Date.now()) -
      startedAt;

    return {
      verified,
      checks: {
        leaves_valid: leavesValid,
        leaf_results: leafResults,
        batch_merkle_root_valid: batchMerkleRootValid,
        block_hash_valid: blockHashValid,
        season_leaf_valid: seasonLeafValid,
        season_merkle_inclusion_valid: seasonMerkleInclusionValid,
        qr_short_hash_match: qrShortHashMatch,
      },
      computed_batch_merkle_root: computedBatchMerkleRoot,
      computed_block_hash: computedBlockHash,
      computed_season_root: computedSeasonRoot,
      verified_at_iso: new Date().toISOString(),
      duration_ms: Math.round(elapsed * 100) / 100,
      engine: "WebCrypto SubtleCrypto SHA-256",
    };
  } catch (err) {
    const elapsed =
      (typeof performance !== "undefined" ? performance.now() : Date.now()) -
      startedAt;
    return {
      verified: false,
      checks: {
        leaves_valid: false,
        leaf_results: [],
        batch_merkle_root_valid: false,
        block_hash_valid: false,
        season_leaf_valid: false,
        season_merkle_inclusion_valid: false,
        qr_short_hash_match: null,
      },
      computed_batch_merkle_root: "",
      computed_block_hash: "",
      computed_season_root: "",
      verified_at_iso: new Date().toISOString(),
      duration_ms: Math.round(elapsed * 100) / 100,
      engine: "WebCrypto SubtleCrypto SHA-256",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Trigger a browser download of the self-contained cryptographic proof JSON envelope
 * so buyers, auditors, or customs officials can independently verify offline.
 */
export function downloadProofJson(
  proof: CryptographicProofBundle,
  clientVerification?: ClientVerificationResult | null
): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;

  const envelope = {
    "@context": [
      "https://www.w3.org/2018/credentials/v1",
      "https://ref.gs1.org/standards/epcis/2.0.0/epcis-context.jsonld",
    ],
    type: ["VerifiableCredential", "BeeYieldHoneyTraceProof"],
    issuer: "https://www.beeyield.com",
    issuanceDate: proof.block.timestamp_utc,
    credentialSubject: {
      batch_code: proof.block.batch_code,
      hive_code: proof.block.hive_code,
      season_id: proof.season_commitment.season_id,
      quantity_kg: proof.block.quantity_kg,
    },
    crypto_proof: proof,
    client_verification: clientVerification ?? null,
  };

  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `HoneyTrace-Proof-${proof.block.batch_code}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
