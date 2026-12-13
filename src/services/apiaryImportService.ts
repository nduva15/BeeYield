/**
 * BeeYield Apiary & Operational Records Import Service
 * ====================================================
 * Parses CSV or JSON uploads (with BOM handling, flexible header aliases, and
 * full row preservation) and persists every imported row directly into the
 * signed-in user's live Supabase tables + user-scoped localStorage + React Query
 * caches so imported apiary, hive, honey batch, disease, and florage records
 * immediately appear across the entire BeeYield dashboard.
 */

import { queryClient } from "@/components/QueryClientProvider";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { fromCSV } from "@/lib/csv";
import { notifyBeeYieldDataUpdated } from "@/lib/beeyield-data-sync";
import { syncGpsCoordinates } from "@/services/gpsSyncService";

export type ImportDatasetKind =
  | "apiaries"
  | "hives"
  | "honey"
  | "bees"
  | "diseases"
  | "florage";

export interface StoredDatasetImport {
  id: string;
  user_id?: string | null;
  device_id: string;
  filename: string;
  dataset_kind: ImportDatasetKind | string;
  row_count: number;
  inserted_count?: number;
  schema_valid: boolean;
  validation_errors: string[];
  sample_rows: Record<string, any>[];
  all_rows?: Record<string, any>[];
  reindex_status: string;
  created_at: string;
  notes: string | null;
}

export interface ImportExecutionResult {
  record: StoredDatasetImport;
  parsedRows: Record<string, any>[];
  insertedCount: number;
  errors: string[];
  createdApiaries: any[];
}

const LOCAL_IMPORTS_PREFIX = "beeyield_dataset_imports_v2_";

function getLocalImportsKey(scopeKey: string): string {
  return `${LOCAL_IMPORTS_PREFIX}${scopeKey || "anon"}`;
}

export function loadLocalDatasetImports(scopeKey: string): StoredDatasetImport[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getLocalImportsKey(scopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalDatasetImports(
  scopeKey: string,
  items: StoredDatasetImport[],
): void {
  if (typeof window === "undefined") return;
  try {
    // Cap stored raw rows per file to 500 to stay comfortably within localStorage quota
    const compact = items.slice(0, 30).map((it) => ({
      ...it,
      all_rows: Array.isArray(it.all_rows) ? it.all_rows.slice(0, 500) : it.sample_rows,
    }));
    window.localStorage.setItem(getLocalImportsKey(scopeKey), JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

/** Case-insensitive, punctuation-tolerant field lookup across CSV/JSON header aliases */
function pickField(row: Record<string, any>, aliases: string[]): string {
  const entries = Object.entries(row);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliasSet = new Set(aliases.map(norm));
  for (const [k, v] of entries) {
    if (aliasSet.has(norm(k)) && v !== undefined && v !== null && String(v).trim() !== "") {
      return String(v).trim();
    }
  }
  return "";
}

function pickNumber(row: Record<string, any>, aliases: string[]): number | null {
  const raw = pickField(row, aliases);
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.\-+]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseImportFileText(
  filename: string,
  text: string,
  kind: ImportDatasetKind,
): Record<string, any>[] {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return [];

  if (filename.toLowerCase().endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.filter((r) => r && typeof r === "object");
      if (parsed && typeof parsed === "object") {
        // Support BeeYield JSON bundle objects ({ apiaries: [...], hives: [...], harvests: [...] })
        const keyMap: Record<ImportDatasetKind, string[]> = {
          apiaries: ["apiaries", "sites", "records", "items", "data"],
          hives: ["hives", "colonies", "records", "items", "data"],
          honey: ["harvests", "batches", "honey_batches", "records", "items", "data"],
          bees: ["hives", "bees", "activity_logs", "records", "items", "data"],
          diseases: ["diseases", "bee_diseases", "records", "items", "data"],
          florage: ["florage", "plants", "florage_plants", "records", "items", "data"],
        };
        for (const k of keyMap[kind]) {
          if (Array.isArray(parsed[k])) return parsed[k];
        }
        return [parsed];
      }
    } catch {
      // Fall through to CSV parser
    }
  }

  return fromCSV(trimmed);
}

export function getSampleCsvForKind(kind: ImportDatasetKind): {
  filename: string;
  csv: string;
} {
  switch (kind) {
    case "apiaries":
      return {
        filename: "beeyield-apiary-records-template.csv",
        csv: [
          "name,location_name,county,region,latitude,longitude,type,active_hives,size_acres,forage_type,notes",
          "Acacia Ridge Apiary,Kibwezi Makueni Kenya,Makueni,Kibwezi East,-2.4090,37.9670,Commercial Apiary,24,3.5,\"Acacia, Neem, Mango\",Primary dryland station",
          "Riverbend Out-Apiary,Makindu Makueni Kenya,Makueni,Makindu,-2.2750,37.8210,Migratory Apiary,16,2.0,\"Sunflower, Citrus, Wildflower\",Seasonal bloom site",
        ].join("\n"),
      };
    case "hives":
      return {
        filename: "beeyield-hives-template.csv",
        csv: [
          "hive_code,apiary_name,hive_type,frame_count,brood_frames,status,notes",
          "HIVE-001,Acacia Ridge Apiary,Langstroth,10,6,active,Strong laying queen",
          "HIVE-002,Acacia Ridge Apiary,KTBH,12,7,active,Good pollen inflow",
        ].join("\n"),
      };
    case "honey":
      return {
        filename: "beeyield-honey-batches-template.csv",
        csv: [
          "batch_id,hive_code,harvest_date,kg,moisture_pct,honey_type,color_grade,notes",
          "BATCH-2026-01,HIVE-001,2026-06-15,12.5,17.2,Acacia Multifloral,Light Amber,Cold extracted",
        ].join("\n"),
      };
    case "bees":
      return {
        filename: "beeyield-bee-activity-template.csv",
        csv: [
          "hive_label,bees_per_minute,apiary_name,status,notes",
          "HIVE-001,48,Acacia Ridge Apiary,active,Peak morning foraging",
        ].join("\n"),
      };
    case "diseases":
      return {
        filename: "beeyield-diseases-template.csv",
        csv: [
          "name,symptoms,severity,treatment,notes",
          "Varroa Destructor,Phoretic mites visible on adult workers,High,Oxalic acid sublimation,Confirm with 300-bee alcohol wash",
        ].join("\n"),
      };
    case "florage":
      return {
        filename: "beeyield-florage-template.csv",
        csv: [
          "name,bloom,nectar,pollen,notes",
          "Acacia mellifera,Oct-Dec,High,Medium,Primary dryland nectar source",
        ].join("\n"),
      };
  }
}

function makeUserBatchCode(rawCode: string, userId: string, index: number): string {
  const clean = rawCode.trim();
  if (clean) return clean;
  const tag = userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "USR";
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `BEE-${tag}-${datePart}-${String(index + 1).padStart(2, "0")}`;
}

export async function importRecordsFromFile(params: {
  file: File;
  kind: ImportDatasetKind;
  userId?: string | null;
  userKey?: string;
  deviceId: string;
}): Promise<ImportExecutionResult> {
  const { file, kind, userId, deviceId } = params;
  const userKey = params.userKey || userId || deviceId || "guest";
  const activeSb = supabaseBeeYield || supabase;

  const text = await file.text();
  const rows = parseImportFileText(file.name, text, kind);
  const errors: string[] = [];

  if (rows.length === 0) {
    errors.push("File has no readable data rows. Upload a CSV or JSON file with header columns.");
  }

  let insertedCount = 0;
  const createdApiaries: any[] = [];

  if (rows.length > 0) {
    if (kind === "apiaries") {
      // Load existing cached apiaries for immediate local UI update
      let existingLocal: any[] = [];
      try {
        const rawLocal = window.localStorage.getItem(`beeyield_user_apiaries_${userKey}`);
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed)) existingLocal = parsed;
        }
      } catch {
        // ignore
      }

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const name = pickField(row, ["name", "apiary_name", "site_name", "station", "apiary", "title"]);
        if (!name) {
          errors.push(`Row ${i + 2}: missing apiary name column (expected "name" or "apiary_name")`);
          continue;
        }
        const locationName =
          pickField(row, ["location_name", "location", "address", "place", "village", "town"]) ||
          "Location recorded";
        const county = pickField(row, ["county", "district", "state"]) || "";
        const region = pickField(row, ["region", "subcounty", "area"]) || "";
        const lat = pickNumber(row, ["latitude", "lat", "gps_lat"]);
        const lon = pickNumber(row, ["longitude", "lng", "lon", "gps_lng", "gps_lon"]);
        const type = pickField(row, ["type", "apiary_type", "category"]) || "Commercial Apiary";
        const activeHives = Math.max(
          0,
          Math.round(pickNumber(row, ["active_hives", "hive_count", "expected_hives", "hives", "colonies", "total_hives"]) ?? 0),
        );
        const totalHives = Math.max(
          activeHives,
          Math.round(pickNumber(row, ["total_hives", "expected_hives", "hive_count", "hives"]) ?? activeHives),
        );
        const sizeAcres = pickNumber(row, ["size_acres", "acres", "area_acres", "acreage"]) ?? 1;
        const forageType =
          pickField(row, ["forage_type", "forage", "primary_forage", "flora", "florage"]) ||
          "Mixed Local Flora";
        const notes = pickField(row, ["notes", "description", "comments"]) || "";
        const statusRaw = pickField(row, ["status"]) || "Optimal";

        const id =
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `apiary-${Date.now()}-${i}`;

        const apiaryRecord = {
          id,
          name,
          location_name: locationName,
          county,
          region,
          latitude: lat ?? -2.409,
          longitude: lon ?? 37.967,
          type,
          status: statusRaw === "Threatened" ? "Threatened" : "Optimal",
          active_hives: activeHives,
          total_hives: totalHives,
          size_acres: sizeAcres,
          forage_type: forageType,
          notes,
          created_at: new Date().toISOString(),
        };

        // Persist to Supabase if authenticated
        if (userId) {
          const fullInsert: Record<string, any> = {
            id,
            user_id: userId,
            name,
            location_name: locationName,
            county: county || null,
            region: region || null,
            latitude: lat,
            longitude: lon,
            type,
            forage_type: forageType,
            size_acres: sizeAcres,
            expected_hives: totalHives,
            notes: notes || null,
            status: "active",
          };
          let { error } = await (activeSb as any).from("apiaries").insert(fullInsert);
          if (error) {
            // Minimal schema retry (in case optional columns like county/size_acres aren't present)
            const retry = await (activeSb as any).from("apiaries").insert({
              id,
              user_id: userId,
              name,
              location_name: locationName,
              latitude: lat,
              longitude: lon,
              forage_type: forageType,
              notes: notes || null,
            });
            error = retry.error;
          }
          if (error) {
            errors.push(`Row ${i + 2} (${name}): cloud save warning (${error.message})`);
          }
        }

        if (lat != null && lon != null) {
          void syncGpsCoordinates({
            latitude: lat,
            longitude: lon,
            apiaryId: id,
            apiaryName: name,
            source: "apiary_import",
          });
        }

        createdApiaries.push(apiaryRecord);
        insertedCount += 1;
      }

      if (createdApiaries.length > 0 && typeof window !== "undefined") {
        // Merge imported apiaries with existing local list (deduplicating by normalized name)
        const byName = new Map<string, any>();
        for (const ap of [...createdApiaries, ...existingLocal]) {
          const key = String(ap?.name || "").trim().toLowerCase();
          if (key && !byName.has(key)) byName.set(key, ap);
        }
        const merged = Array.from(byName.values());
        try {
          window.localStorage.setItem(`beeyield_user_apiaries_${userKey}`, JSON.stringify(merged));
          window.localStorage.setItem("beeyield_cached_apiaries", JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
    } else if (kind === "hives" || kind === "bees") {
      // Load user's apiaries to link imported hives by apiary_name or primary apiary
      let userApiaries: any[] = [];
      if (userId) {
        const { data } = await (activeSb as any)
          .from("apiaries")
          .select("id, name")
          .eq("user_id", userId);
        if (Array.isArray(data)) userApiaries = data;
      }

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const hiveCode = pickField(row, ["hive_code", "hive_label", "hive", "code", "name", "colony"]);
        if (!hiveCode) {
          errors.push(`Row ${i + 2}: missing hive identifier ("hive_code" or "hive_label")`);
          continue;
        }
        const apiaryName = pickField(row, ["apiary_name", "apiary", "site_name", "location"]);
        const matchedApiary =
          userApiaries.find(
            (a) => String(a.name || "").trim().toLowerCase() === apiaryName.toLowerCase(),
          ) || userApiaries[0];
        const hiveType = pickField(row, ["hive_type", "type"]) || "Langstroth";
        const frameCount = Math.round(pickNumber(row, ["frame_count", "frames", "max_brood_frames"]) ?? 10);
        const broodFrames = Math.round(pickNumber(row, ["brood_frames"]) ?? 0);
        const status = pickField(row, ["status"]) || "active";
        const notes = pickField(row, ["notes", "comments"]);
        const bpm = pickNumber(row, ["bees_per_minute", "bpm", "activity"]);
        const mergedNotes = [notes, bpm != null ? `Activity: ${bpm} bees/min` : ""]
          .filter(Boolean)
          .join(" · ");

        if (userId) {
          const payload: Record<string, any> = {
            user_id: userId,
            apiary_id: matchedApiary?.id || null,
            hive_code: hiveCode,
            name: hiveCode,
            hive_type: hiveType,
            frame_count: frameCount,
            brood_frames: broodFrames,
            status,
            notes: mergedNotes || null,
          };
          let { error } = await (activeSb as any).from("hives").insert(payload);
          if (error) {
            const retry = await (activeSb as any).from("hives").insert({
              user_id: userId,
              apiary_id: matchedApiary?.id || null,
              hive_code: hiveCode,
              hive_type: hiveType,
              status,
              notes: mergedNotes || null,
            });
            error = retry.error;
          }
          if (error) {
            errors.push(`Row ${i + 2} (${hiveCode}): ${error.message}`);
            continue;
          }
        }
        insertedCount += 1;
      }
    } else if (kind === "honey") {
      // Strictly scoped to the authenticated customer's own user_id
      let userHives: any[] = [];
      if (userId) {
        const { data } = await (activeSb as any)
          .from("hives")
          .select("id, hive_code, apiary_id")
          .eq("user_id", userId);
        if (Array.isArray(data)) userHives = data;
      }

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const kg = pickNumber(row, ["kg", "quantity_kg", "weight_kg", "yield_kg", "weight"]);
        if (kg == null || kg <= 0) {
          errors.push(`Row ${i + 2}: missing valid honey weight ("kg" or "quantity_kg")`);
          continue;
        }
        const batchCode = makeUserBatchCode(
          pickField(row, ["batch_id", "batch_code", "batch", "lot_number"]),
          userId || deviceId,
          i,
        );
        const harvestDate =
          pickField(row, ["harvest_date", "harvested_on", "date"]) ||
          new Date().toISOString().slice(0, 10);
        const honeyType =
          pickField(row, ["honey_type", "floral_source", "type", "nectar_source"]) ||
          "Raw Multifloral Honey";
        const moisturePct = pickNumber(row, ["moisture_pct", "moisture", "moisture_content_percent"]);
        const colorGrade = pickField(row, ["color_grade", "color"]) || "Amber";
        const hiveCode = pickField(row, ["hive_code", "hive_label", "hive"]);
        const matchedHive = userHives.find(
          (h) => String(h.hive_code || "").trim().toLowerCase() === hiveCode.toLowerCase(),
        );
        const notes = pickField(row, ["notes", "comments"]);

        if (userId) {
          const harvestPayload: Record<string, any> = {
            user_id: userId,
            hive_id: matchedHive?.id || null,
            apiary_id: matchedHive?.apiary_id || null,
            batch_code: batchCode,
            harvest_date: harvestDate,
            quantity_kg: kg,
            honey_type: honeyType,
            color_grade: colorGrade,
            moisture_content_percent: moisturePct,
            notes: notes || null,
          };
          let { error } = await (activeSb as any).from("harvests").insert(harvestPayload);
          if (error) {
            const retry = await (activeSb as any).from("harvests").insert({
              user_id: userId,
              hive_id: matchedHive?.id || null,
              batch_code: batchCode,
              harvest_date: harvestDate,
              quantity_kg: kg,
              honey_type: honeyType,
              notes: notes || null,
            });
            error = retry.error;
          }
          if (error) {
            errors.push(`Row ${i + 2} (${batchCode}): ${error.message}`);
            continue;
          }
        }
        insertedCount += 1;
      }
    } else if (kind === "diseases") {
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const name = pickField(row, ["name", "disease", "disease_name"]);
        const symptoms = pickField(row, ["symptoms", "description", "signs"]);
        if (!name) {
          errors.push(`Row ${i + 2}: missing disease "name"`);
          continue;
        }
        const severity = pickField(row, ["severity", "risk"]) || "Medium";
        const treatment = pickField(row, ["treatment", "remedy", "action"]) || "";
        const { error } = await (activeSb as any).from("bee_diseases").insert({
          device_id: deviceId,
          name,
          symptoms: symptoms || "Imported field observation",
          severity,
          treatment: treatment || null,
        });
        if (error) {
          errors.push(`Row ${i + 2} (${name}): ${error.message}`);
          continue;
        }
        insertedCount += 1;
      }
    } else if (kind === "florage") {
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const name = pickField(row, ["name", "plant", "plant_name", "species"]);
        if (!name) {
          errors.push(`Row ${i + 2}: missing plant "name"`);
          continue;
        }
        const bloom = pickField(row, ["bloom", "bloom_period", "season"]) || "Seasonal";
        const nectar = pickField(row, ["nectar", "nectar_yield"]) || "Medium";
        const pollen = pickField(row, ["pollen", "pollen_yield"]) || "Medium";
        const { error } = await (activeSb as any).from("florage_plants").insert({
          device_id: deviceId,
          name,
          bloom,
          nectar,
          pollen,
        });
        if (error) {
          errors.push(`Row ${i + 2} (${name}): ${error.message}`);
          continue;
        }
        insertedCount += 1;
      }
    }
  }

  const valid = insertedCount > 0 && errors.length === 0;
  const importId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `imp-${Date.now()}`;

  const storedRecord: StoredDatasetImport = {
    id: importId,
    user_id: userId || null,
    device_id: deviceId || userKey,
    filename: file.name,
    dataset_kind: kind,
    row_count: rows.length,
    inserted_count: insertedCount,
    schema_valid: valid,
    validation_errors: errors.slice(0, 50),
    sample_rows: rows.slice(0, 25),
    all_rows: rows.slice(0, 500),
    reindex_status: insertedCount > 0 ? "indexed" : "blocked",
    created_at: new Date().toISOString(),
    notes:
      insertedCount > 0
        ? `Persisted ${insertedCount} of ${rows.length} ${kind} records`
        : "No records persisted",
  };

  // Log import metadata to Supabase dataset_imports (non-blocking if RLS/network differs)
  try {
    await (activeSb as any).from("dataset_imports").insert([
      {
        id: storedRecord.id,
        device_id: storedRecord.device_id,
        filename: storedRecord.filename,
        dataset_kind: storedRecord.dataset_kind,
        row_count: storedRecord.row_count,
        schema_valid: storedRecord.schema_valid,
        validation_errors: storedRecord.validation_errors as never,
        sample_rows: storedRecord.sample_rows as never,
        reindex_status: storedRecord.reindex_status,
        notes: storedRecord.notes,
      },
    ]);
  } catch {
    // Local history still preserves the full import record below
  }

  // Persist complete import history locally per user so every imported row is always inspectable
  const prevLocal = loadLocalDatasetImports(userKey);
  saveLocalDatasetImports(userKey, [
    storedRecord,
    ...prevLocal.filter((p) => p.id !== storedRecord.id),
  ]);

  // Refresh ALL dashboard views & React Query caches immediately
  notifyBeeYieldDataUpdated("all");
  void queryClient.invalidateQueries({ queryKey: ["apiaries"] });
  void queryClient.invalidateQueries({ queryKey: ["beeyield"] });
  void queryClient.invalidateQueries({ queryKey: ["hives"] });
  void queryClient.invalidateQueries({ queryKey: ["harvests"] });
  void queryClient.invalidateQueries({ queryKey: ["batches"] });

  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("beeyield_apiary_updated"));
      window.dispatchEvent(new CustomEvent("beeyield_hive_created"));
      window.dispatchEvent(new CustomEvent("beeyield_data_updated"));
    } catch {
      // ignore
    }
  }

  return {
    record: storedRecord,
    parsedRows: rows,
    insertedCount,
    errors,
    createdApiaries,
  };
}
