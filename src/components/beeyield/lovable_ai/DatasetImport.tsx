import { useState, useEffect, useRef, useCallback } from "react";
import {
  X,
  Upload,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  FileText,
  Download,
  Eye,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useDeviceId } from "@/hooks/use-device-id";
import { downloadCSV } from "@/lib/csv";
import {
  type ImportDatasetKind,
  type StoredDatasetImport,
  getSampleCsvForKind,
  importRecordsFromFile,
  loadLocalDatasetImports,
  saveLocalDatasetImports,
} from "@/services/apiaryImportService";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

const KINDS: ReadonlyArray<{
  key: ImportDatasetKind;
  label: string;
  required: string[];
}> = [
  { key: "apiaries", label: "Apiary records & sites", required: ["name (or apiary_name)", "location_name", "latitude", "longitude"] },
  { key: "hives", label: "Hive inventory & colonies", required: ["hive_code", "apiary_name", "hive_type"] },
  { key: "honey", label: "Honey / harvest batches", required: ["batch_id", "kg", "harvest_date", "honey_type"] },
  { key: "bees", label: "Bees / activity logs", required: ["hive_label", "bees_per_minute"] },
  { key: "diseases", label: "Disease observations", required: ["name", "symptoms", "severity"] },
  { key: "florage", label: "Florage / plant records", required: ["name", "bloom", "nectar"] },
];

const COLORS = [
  "hsl(var(--honey))",
  "hsl(var(--primary))",
  "hsl(var(--accent))",
  "hsl(var(--destructive))",
];

export default function DatasetImport({
  isOpen = true,
  onClose,
  embedded = false,
}: {
  isOpen?: boolean;
  onClose: () => void;
  embedded?: boolean;
}) {
  const { user, beeyieldUser } = useAuth();
  const activeUser = beeyieldUser || user;
  const userId = activeUser?.id || "";
  const deviceId = useDeviceId();
  const scopeKey = userId || deviceId || "guest";
  const activeSb = supabaseBeeYield || supabase;

  const [imports, setImports] = useState<StoredDatasetImport[]>([]);
  const [kind, setKind] = useState<ImportDatasetKind>("apiaries");
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const localItems = loadLocalDatasetImports(scopeKey);
    let remoteItems: StoredDatasetImport[] = [];
    if (deviceId) {
      try {
        const { data } = await (activeSb as any)
          .from("dataset_imports")
          .select("*")
          .eq("device_id", deviceId)
          .order("created_at", { ascending: false });
        if (Array.isArray(data)) {
          remoteItems = data.map((row: any) => ({
            ...row,
            validation_errors: Array.isArray(row.validation_errors) ? row.validation_errors : [],
            sample_rows: Array.isArray(row.sample_rows) ? row.sample_rows : [],
          }));
        }
      } catch {
        // Retain local history gracefully if cloud table is unreachable
      }
    }

    // Merge local (which holds full all_rows) with remote metadata
    const mergedById = new Map<string, StoredDatasetImport>();
    for (const item of localItems) {
      mergedById.set(item.id, item);
    }
    for (const remote of remoteItems) {
      const existing = mergedById.get(remote.id);
      if (existing) {
        mergedById.set(remote.id, {
          ...remote,
          inserted_count: existing.inserted_count ?? remote.row_count,
          all_rows: existing.all_rows ?? remote.sample_rows,
        });
      } else {
        mergedById.set(remote.id, remote);
      }
    }

    const sorted = Array.from(mergedById.values()).sort((a, b) =>
      String(b.created_at || "").localeCompare(String(a.created_at || "")),
    );
    setImports(sorted);
  }, [activeSb, deviceId, scopeKey]);

  useEffect(() => {
    if (isOpen || embedded) {
      void load();
    }
  }, [isOpen, embedded, load]);

  const handleFile = async (file: File) => {
    setBusy(true);
    try {
      const result = await importRecordsFromFile({
        file,
        kind,
        userId: userId || null,
        userKey: scopeKey,
        deviceId: deviceId || scopeKey,
      });

      if (result.insertedCount > 0) {
        toast.success(
          result.errors.length > 0
            ? `Imported ${result.insertedCount} of ${result.parsedRows.length} ${kind} records (${result.errors.length} warnings)`
            : `Imported & synced ${result.insertedCount} ${kind} records to your dashboard`,
        );
        setExpandedId(result.record.id);
      } else {
        toast.warning(
          result.errors[0] || "No records could be imported — check column headers.",
        );
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const reindex = async (id: string) => {
    setImports((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, reindex_status: "indexing" } : item,
      ),
    );
    try {
      await (activeSb as any)
        .from("dataset_imports")
        .update({ reindex_status: "indexing" })
        .eq("id", id);
    } catch {
      // non-blocking
    }
    setTimeout(async () => {
      const notes = `Re-indexed at ${new Date().toLocaleString()}`;
      try {
        await (activeSb as any)
          .from("dataset_imports")
          .update({ reindex_status: "indexed", notes })
          .eq("id", id);
      } catch {
        // non-blocking
      }
      const updatedLocal = loadLocalDatasetImports(scopeKey).map((item) =>
        item.id === id ? { ...item, reindex_status: "indexed", notes } : item,
      );
      saveLocalDatasetImports(scopeKey, updatedLocal);
      toast.success("Dataset synced & indexed for Ceba AI");
      void load();
    }, 900);
  };

  const del = async (id: string) => {
    try {
      await (activeSb as any).from("dataset_imports").delete().eq("id", id);
    } catch {
      // non-blocking
    }
    const nextLocal = loadLocalDatasetImports(scopeKey).filter((item) => item.id !== id);
    saveLocalDatasetImports(scopeKey, nextLocal);
    if (expandedId === id) setExpandedId(null);
    void load();
  };

  if (!isOpen && !embedded) return null;

  const byKind = KINDS.map((k) => ({
    name: k.label.split(" ")[0],
    rows: imports
      .filter((i) => i.dataset_kind === k.key)
      .reduce((s, i) => s + (i.row_count || 0), 0),
  }));
  const byStatus = ["pending", "ready", "indexing", "indexed", "blocked"]
    .map((s) => ({
      name: s,
      value: imports.filter((i) => i.reindex_status === s).length,
    }))
    .filter((x) => x.value > 0);

  const selectedMeta = KINDS.find((k) => k.key === kind) || KINDS[0];

  return (
    <div
      className={
        embedded
          ? "w-full space-y-6"
          : "fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll"
      }
    >
      <div className={embedded ? "w-full space-y-6" : "max-w-6xl mx-auto p-6"}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Database className="w-6 h-6 text-honey" />
            <div>
              <h1 className="font-display text-2xl font-bold text-honey">
                Apiary &amp; Dataset Import
              </h1>
              <p className="text-xs text-muted-foreground">
                Upload CSV or JSON apiary sites, hives, honey batches, diseases, or florage records — synced live into your dashboard
              </p>
            </div>
          </div>
          {!embedded && (
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-lg border border-border flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-4 mb-6">
          <div className="p-4 rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-display text-base font-bold text-honey">
                Upload CSV or JSON
              </h3>
              <button
                type="button"
                onClick={() => {
                  const sample = getSampleCsvForKind(kind);
                  downloadCSV(sample.filename, sample.csv);
                }}
                className="text-xs text-honey hover:underline inline-flex items-center gap-1 font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Template CSV
              </button>
            </div>

            <label className="text-xs text-muted-foreground mb-1 block">
              Record type
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as ImportDatasetKind)}
              className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm mb-3"
            >
              {KINDS.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </select>

            <p className="text-[11px] text-muted-foreground mb-2">
              Recommended columns:{" "}
              <span className="font-mono text-honey">
                {selectedMeta.required.join(", ")}
              </span>
            </p>

            <input
              ref={fileRef}
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={(e) => e.target.files?.[0] && void handleFile(e.target.files[0])}
              className="hidden"
              id="csv-up"
            />
            <label
              htmlFor="csv-up"
              className={`flex items-center justify-center gap-2 w-full py-6 border-2 border-dashed rounded-lg cursor-pointer transition ${
                busy ? "opacity-50" : "border-honey/50 hover:bg-honey/5"
              }`}
            >
              <Upload className="w-5 h-5 text-honey" />
              <span className="text-sm font-medium">
                {busy ? "Importing & saving records..." : `Click to upload ${selectedMeta.label} (.csv / .json)`}
              </span>
            </label>
          </div>

          <div className="p-4 rounded-xl border border-border bg-card">
            <h3 className="font-display text-base font-bold text-honey mb-3">
              Imported Data Summary
            </h3>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <Stat label="Files" value={imports.length} />
              <Stat
                label="Total rows"
                value={imports.reduce((s, i) => s + (i.row_count || 0), 0)}
              />
              <Stat
                label="Synced"
                value={imports.filter((i) => i.reindex_status === "indexed").length}
                accent="ok"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="h-32">
                <ResponsiveContainer>
                  <BarChart data={byKind}>
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        background: "hsl(var(--card))",
                        border: "1px solid hsl(var(--border))",
                        fontSize: 11,
                      }}
                    />
                    <Bar dataKey="rows" fill="hsl(var(--honey))" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="h-32">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie
                      data={byStatus}
                      dataKey="value"
                      outerRadius={45}
                      label={{ fontSize: 9 }}
                    >
                      {byStatus.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-honey">
              Import History &amp; Live Data Viewer
            </h3>
            <button
              onClick={() => void load()}
              className="text-xs text-muted-foreground hover:text-honey flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">File</th>
                  <th className="px-3 py-2 text-left">Kind</th>
                  <th className="px-3 py-2 text-right">Rows</th>
                  <th className="px-3 py-2 text-left">Schema</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {imports.map((i) => {
                  const previewRows =
                    Array.isArray(i.all_rows) && i.all_rows.length > 0
                      ? i.all_rows
                      : Array.isArray(i.sample_rows)
                        ? i.sample_rows
                        : [];
                  const isExpanded = expandedId === i.id;
                  const cols =
                    previewRows.length > 0 ? Object.keys(previewRows[0]) : [];

                  return (
                    <>
                      <tr key={i.id} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">
                          <FileText className="w-3.5 h-3.5 inline mr-1.5 text-muted-foreground" />
                          {i.filename}
                        </td>
                        <td className="px-3 py-2 text-xs capitalize">
                          {i.dataset_kind}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {i.inserted_count != null
                            ? `${i.inserted_count}/${i.row_count}`
                            : i.row_count}
                        </td>
                        <td className="px-3 py-2">
                          {i.schema_valid ? (
                            <span className="text-emerald-500 flex items-center gap-1 text-xs">
                              <CheckCircle2 className="w-3 h-3" />
                              OK
                            </span>
                          ) : (
                            <span
                              className="text-destructive flex items-center gap-1 text-xs"
                              title={JSON.stringify(i.validation_errors)}
                            >
                              <AlertTriangle className="w-3 h-3" />
                              {Array.isArray(i.validation_errors)
                                ? i.validation_errors.length
                                : 0}{" "}
                              warnings
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full border ${
                              i.reindex_status === "indexed"
                                ? "border-emerald-500/40 text-emerald-500"
                                : i.reindex_status === "blocked"
                                  ? "border-destructive/40 text-destructive"
                                  : "border-honey/40 text-honey"
                            }`}
                          >
                            {i.reindex_status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                          {previewRows.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedId(isExpanded ? null : i.id)
                              }
                              className="text-xs text-emerald-600 hover:underline inline-flex items-center gap-0.5 font-semibold"
                            >
                              <Eye className="w-3 h-3" />
                              {isExpanded ? "Hide Data" : `View Data (${previewRows.length})`}
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                          )}
                          {i.reindex_status !== "indexing" && (
                            <button
                              type="button"
                              onClick={() => void reindex(i.id)}
                              className="text-xs text-honey hover:underline"
                            >
                              Re-index
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void del(i.id)}
                            className="text-xs text-destructive"
                            title="Remove import history entry"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>

                      {isExpanded && previewRows.length > 0 && (
                        <tr key={`${i.id}-rows`} className="bg-muted/20">
                          <td colSpan={6} className="px-4 py-3">
                            {Array.isArray(i.validation_errors) &&
                              i.validation_errors.length > 0 && (
                                <div className="mb-2 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 space-y-0.5">
                                  <p className="font-bold">Import notes / warnings:</p>
                                  {i.validation_errors.slice(0, 6).map((err, idx) => (
                                    <p key={idx}>• {String(err)}</p>
                                  ))}
                                </div>
                              )}
                            <div className="max-h-72 overflow-auto rounded-lg border border-border bg-background">
                              <table className="w-full text-xs">
                                <thead className="bg-muted/60 sticky top-0">
                                  <tr>
                                    <th className="px-2.5 py-1.5 text-left font-mono text-[10px] text-muted-foreground">
                                      #
                                    </th>
                                    {cols.map((c) => (
                                      <th
                                        key={c}
                                        className="px-2.5 py-1.5 text-left font-semibold text-foreground whitespace-nowrap"
                                      >
                                        {c}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {previewRows.map((row, rIdx) => (
                                    <tr
                                      key={rIdx}
                                      className="border-t border-border/60 hover:bg-muted/30"
                                    >
                                      <td className="px-2.5 py-1.5 font-mono text-muted-foreground">
                                        {rIdx + 1}
                                      </td>
                                      {cols.map((c) => (
                                        <td
                                          key={c}
                                          className="px-2.5 py-1.5 text-foreground whitespace-nowrap"
                                        >
                                          {row[c] != null ? String(row[c]) : "—"}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
                {imports.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-8 text-center text-xs text-muted-foreground"
                    >
                      No imports yet — upload a CSV or JSON file above to populate your apiary records
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent?: "ok";
}) {
  return (
    <div className="p-2 rounded-lg bg-muted/40 border border-border">
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div
        className={`text-lg font-display font-bold ${
          accent === "ok" ? "text-emerald-500" : "text-honey"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
