export type AppLocale = "en" | "sw";
export type HiveType = "langstroth" | "ktbh" | "log";
export type LightingBucket = "dawn" | "noon_glare" | "shade" | "dusk";
export type OpticalGateTier = "optimal" | "fair" | "rejected";
export type VerificationVerdict = "confirmed" | "false_alarm" | "unsure";

export type EventDecisionStatus =
  | "healthy"
  | "swarm_urgent"
  | "swarm_departed"
  | "cast_swarm_alert"
  | "queenless_alert"
  | "dearth_absconding_risk"
  | "disturbance_urgent"
  | "robbing_critical"
  | "varroa_action"
  | "watch_list"
  | "active_learning_queue";

export type AlertSeverity =
  | "none"
  | "watch_list"
  | "active_learning_queue"
  | "advisory"
  | "urgent_sms"
  | "critical_sms";

export interface OpticalGateReport {
  tier: OpticalGateTier;
  tenengradScore: number;
  glarePct: number;
  shadowPct: number;
  clippedPct: number;
  meanLuminance: number;
  oodBeeCombProb: number;
  causeCode:
    | "ok"
    | "blur"
    | "glare"
    | "low_light"
    | "ood_non_hive"
    | "fair_advisory";
  coaching: Record<AppLocale, string>;
}

export interface DetectionBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
  className:
    | "bee_body"
    | "queen_bee"
    | "drone_bee"
    | "queen_cell"
    | "varroa"
    | "small_hive_beetle"
    | "ant"
    | "wasp_predator";
}

export interface MiteCropEvidence {
  id: string;
  imageDataUrl: string; // Native 128x128 px crop
  phoreticVarroaProb: number;
  deformedWingProb: number;
  chalkbroodProb: number;
  sourceBox: { x1: number; y1: number; x2: number; y2: number };
}

export interface BroodSolidityReport {
  broodSolidityPct: number;
  status: "healthy_solid" | "monitor" | "colony_comb_stress_advisory";
  rankedHypotheses: string[];
  advisoryMessage: string;
}

export interface PollinatorSafetyResult {
  pollinatorDetected: boolean;
  speciesLabel: string | null;
  calibratedProb: number;
}

export interface QueenAnalysisReport {
  queenDetected: boolean;
  queenProb: number | null;
  retinueWorkerCount: number;
  queenCropDataUrl: string | null;
  queenBox: { x1: number; y1: number; x2: number; y2: number } | null;
  queenCellCount: number;
  status: "queen_confirmed_visual" | "queen_cells_spotted" | "not_visible_in_frame";
  advisoryMessage: string;
}

export interface BeeCountReport {
  totalVisibleBees: number;
  workerCount: number;
  droneCount: number;
  queenCount: number;
  combCoveragePct: number;
  crowdingLevel: "sparse" | "moderate" | "crowded_occluded";
  liebefeldEstimatedMin: number;
  liebefeldEstimatedMax: number;
  droneRatioPct: number;
  varroaPer100VisibleBees: number | null;
}

export type FrameSenseDotLayer = "organisms" | "threats" | "brood_health" | "stores";

export type FrameSenseDotCategory =
  | "worker_bee"
  | "drone_bee"
  | "queen_bee"
  | "queen_cell"
  | "varroa_mite"
  | "dwv_bee"
  | "hive_pest"
  | "egg"
  | "healthy_larva"
  | "healthy_capped_brood"
  | "pollen_cell"
  | "nectar_honey_cell"
  | "suspected_disease_cell";

export interface FrameSenseScaleReport {
  pxPerMm: number | null;
  method: string;
  canDetectBees: boolean;
  canDetectMitesAndLesions: boolean;
  canDetectEggs: boolean;
  eggParallaxZoneRadiusNorm: number;
  guidance: {
    en: string | null;
    sw: string | null;
  };
}

export interface FrameSenseDot {
  id: string;
  layer: FrameSenseDotLayer;
  category: FrameSenseDotCategory;
  xNorm: number;
  yNorm: number;
  calibratedProb: number;
  labelEn: string;
  labelSw: string;
  requiresPhysicalConfirmation: boolean;
  sourceBox: { x1: number; y1: number; x2: number; y2: number } | null;
  subLabel: string | null;
}

export interface FrameSenseColonyHealthIndicators {
  visibleBees: number;
  queenSpotted: boolean;
  eggsConfirmed: boolean | "move_closer_macro_required";
  healthyBroodCells: number;
  suspectedDiseaseCells: number;
  verifiedMiteDots: number;
  broodCellHealthRatio: number | null;
}

export interface FrameSenseDotPayload {
  imageWidth: number;
  imageHeight: number;
  scale: FrameSenseScaleReport;
  countsByCategory: Record<string, number>;
  colonyHealthIndicators: FrameSenseColonyHealthIndicators;
  suppressedCategories: string[];
  dots: FrameSenseDot[];
}

export interface CombTriageApiResponse {
  sampleId: string;
  hiveId: string;
  tileCount: number;
  imageWidth: number;
  imageHeight: number;
  detections: DetectionBox[];
  miteCrops: MiteCropEvidence[];
  pathologyProbs: Record<string, number>;
  broodReport: BroodSolidityReport | null;
  queenAnalysis?: QueenAnalysisReport;
  beeCount?: BeeCountReport;
  framesenseDots?: FrameSenseDotPayload | null;
  queuedForActiveLearning: boolean;
  requiresClinicalDisclosure: boolean;
}

export interface HiveFusionSnapshot {
  decisionId: string;
  hiveId: string;
  hiveName: string;
  hiveType: HiveType;
  timestampIso: string;
  status: EventDecisionStatus;
  severity: AlertSeverity;
  fusedProbability: number;
  activeModalities: Array<"vision" | "sound" | "thermal" | "weight">;
  disagreementScore: number;
  corroborated: boolean;
  recommendedAction: string;
  thermalMode: "nominal" | "throttled" | "suspended" | "night_sleep";
  metrics: {
    wcrawGPerDay?: number | null;
    negativeWcrawDays?: number | null;
    waAmplitudeKg?: number | null;
    thermoregulationIndex?: number | null;
    broodTempC?: number | null;
    ferrariTempDropC?: number | null;
    roaringHours?: number | null;
    ileMitesPer100Bees?: number | null;
    confirmedVarroaBursts?: number | null;
    broodSolidityPct?: number | null;
    pollenReturnRatio?: number | null;
    foragerFluxRatio?: number | null;
  };
}

export interface PendingVerificationRecord {
  id: string;
  sampleId: string;
  hiveId: string;
  hiveType: HiveType;
  lightingBucket: LightingBucket;
  verdict: VerificationVerdict;
  washMitesPer300Bees: number | null;
  queenOrEggsSeen: boolean | null;
  notes: string;
  createdAtIso: string;
  synced: boolean;
  /** Numeric mirror (0 = pending, 1 = synced) for W3C-valid IndexedDB index key. */
  syncedNum?: 0 | 1;
}

export const CLINICAL_DISCLOSURE: Record<AppLocale, string> = {
  en: "Screening aid only: BeeVision and Edge Sound do not replace confirmatory physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or refractometer <18.5% honey moisture testing).",
  sw: "Msaada wa uchunguzi wa awali pekee: BeeVision na Edge Sound hazichukui nafasi ya vipimo halisi vya shambani (kipimo cha COLOSS cha nyuki 300 kwa pombe/sabuni kwa Varroa, kipimo cha kijiti kwa AFB/EFB, au refractometer <18.5% kwa unyevu wa asali).",
};

const DB_NAME = "beeyield_ai_offline_v3";
const DB_VERSION = 2;
const STORE_VERIFICATIONS = "pending_verifications";

function normalizeLightingBucket(bucket: string): LightingBucket {
  if (bucket === "noon") return "noon_glare";
  if (bucket === "dawn" || bucket === "noon_glare" || bucket === "shade" || bucket === "dusk") {
    return bucket;
  }
  return "noon_glare";
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable in this runtime."));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORE_VERIFICATIONS)) {
        store = db.createObjectStore(STORE_VERIFICATIONS, { keyPath: "id" });
        store.createIndex("by_synced", "syncedNum", { unique: false });
        store.createIndex("by_hive", "hiveId", { unique: false });
      } else {
        const tx = request.transaction;
        if (!tx) return;
        store = tx.objectStore(STORE_VERIFICATIONS);
        if (store.indexNames.contains("by_synced")) {
          store.deleteIndex("by_synced");
        }
        store.createIndex("by_synced", "syncedNum", { unique: false });
        // Backfill numeric syncedNum on existing v1 records
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const rec = cursor.value as PendingVerificationRecord;
          const syncedNum: 0 | 1 = rec.synced ? 1 : 0;
          if (rec.syncedNum !== syncedNum) {
            cursor.update({ ...rec, syncedNum });
          }
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

export async function saveOfflineVerification(
  record: PendingVerificationRecord
): Promise<void> {
  const db = await openOfflineDb();
  const normalized: PendingVerificationRecord = {
    ...record,
    lightingBucket: normalizeLightingBucket(record.lightingBucket),
    syncedNum: record.synced ? 1 : 0,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERIFICATIONS, "readwrite");
    tx.objectStore(STORE_VERIFICATIONS).put(normalized);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to store verification."));
  });
  db.close();
}

export async function listPendingVerifications(): Promise<PendingVerificationRecord[]> {
  const db = await openOfflineDb();
  const records = await new Promise<PendingVerificationRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_VERIFICATIONS, "readonly");
    const store = tx.objectStore(STORE_VERIFICATIONS);
    if (store.indexNames.contains("by_synced") && typeof IDBKeyRange !== "undefined") {
      const idxReq = store.index("by_synced").getAll(IDBKeyRange.only(0));
      idxReq.onsuccess = () => {
        const indexed = (idxReq.result as PendingVerificationRecord[]) ?? [];
        resolve(indexed.filter((r) => !r.synced));
      };
      idxReq.onerror = () => reject(idxReq.error ?? new Error("Failed to read pending verifications."));
      return;
    }
    const req = store.getAll();
    req.onsuccess = () => {
      const all = (req.result as PendingVerificationRecord[]) ?? [];
      resolve(all.filter((r) => !r.synced));
    };
    req.onerror = () => reject(req.error ?? new Error("Failed to read pending verifications."));
  });
  db.close();
  return records;
}

export async function markVerificationSynced(id: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_VERIFICATIONS, "readwrite");
    const store = tx.objectStore(STORE_VERIFICATIONS);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as PendingVerificationRecord | undefined;
      if (existing) {
        store.put({ ...existing, synced: true, syncedNum: 1 });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to mark verification synced."));
  });
  db.close();
}

export async function syncPendingVerifications(
  endpoint?: string,
  authToken?: string
): Promise<{ syncedCount: number; remainingCount: number }> {
  const pending = await listPendingVerifications();
  if (pending.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  let targetEndpoint = endpoint;
  let resolvedHeaders: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const apiMod = await import("@/services/api");
    if (!targetEndpoint) {
      targetEndpoint = `${apiMod.API_V1_URL}/active-learning/verify`;
    }
    if (!authToken) {
      const auth = await apiMod.getAuthHeaders();
      resolvedHeaders = { ...auth, "Content-Type": "application/json" };
    }
  } catch {
    if (!targetEndpoint) {
      targetEndpoint = "/api/v1/active-learning/verify";
    }
  }
  if (authToken) {
    resolvedHeaders.Authorization = `Bearer ${authToken}`;
  }

  let syncedCount = 0;
  for (const item of pending) {
    try {
      const res = await fetch(targetEndpoint, {
        method: "POST",
        headers: resolvedHeaders,
        body: JSON.stringify({
          item_id: item.sampleId,
          sample_id: item.sampleId,
          hive_id: item.hiveId,
          hive_type: item.hiveType,
          lighting_bucket: normalizeLightingBucket(item.lightingBucket),
          verdict: item.verdict,
          verified_label: item.verdict,
          is_true_positive: item.verdict === "confirmed",
          alcohol_wash_mites_per_100: item.washMitesPer300Bees != null ? Number(((item.washMitesPer300Bees / 300) * 100).toFixed(2)) : null,
          wash_mites_per_300_bees: item.washMitesPer300Bees,
          queen_or_eggs_seen: item.queenOrEggsSeen,
          farmer_notes: item.notes,
          notes: item.notes,
          captured_at: item.createdAtIso,
        }),
      });
      if (res.ok) {
        await markVerificationSynced(item.id);
        syncedCount += 1;
      }
    } catch {
      break;
    }
  }

  return {
    syncedCount,
    remainingCount: Math.max(0, pending.length - syncedCount),
  };
}
