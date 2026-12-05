import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  X, Package, Plus, Search, Trash2,
  Sparkles, Loader2, Save, CalendarDays, MapPin, Layers, Pencil,
  User, Award, ChevronRight, BarChart3, Check, Download
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { supabaseBeeYield } from "@/lib/supabase";
import { notifyBeeYieldDataUpdated, subscribeToBeeYieldDataUpdates } from "@/lib/beeyield-data-sync";
import { useAuth } from "@/contexts/AuthContext";
import { useDeviceId } from "@/hooks/use-device-id";
import { beeyieldService, Hive } from "@/services/beeyieldService";
import { streamBeeGpt } from "@/lib/beegpt-stream";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import { toast } from "sonner";
import { autoSyncRecord } from "@/lib/integration-sync";
import { downloadReportPdf, safeName } from "@/lib/report-pdf";

export type Harvest = {
  id: string;
  harvested_on: string;
  location: string;
  hive_label: string;
  batch: string;
  honey_type: string;
  quantity_kg: number;
  frames_harvested: number;
  moisture_pct: number;
  color_grade: string;
  quality_grade: string;
  traceability_code: string;
  actions: string[];
  weather: string | null;
  notes: string | null;
  ai_insights: string | null;
  created_at: string;
  beekeeper?: string;
};

const HONEY_TYPES = [
  "Acacia Blossom", "Forest Multifloral", "Wildflower", "Eucalyptus",
  "Sunflower", "Avocado Bloom", "Macadamia Floral", "Comb Honey", "Clover",
];

const QUALITY_GRADES = [
  "Export Grade A (<18% moisture)", "Premium Raw Unfiltered", "Commercial Grade", "Standard Table",
];

const COLOR_GRADES = [
  "Water White", "Extra White", "White", "Extra Light Amber", "Light Amber", "Amber", "Dark Amber",
];

const PROCESSING_OPTIONS = [
  "Cold extracted (<35 °C)", "Double strained (200µm)", "Refractometer tested",
  "Batch sealed in SS304", "Moisture certified", "Wax cappings rendered",
];

function createEmptyHarvest(operatorName: string, defaultHiveLabel = "", defaultLocation = "") {
  const today = new Date().toISOString().slice(0, 10);
  const yyyymmdd = today.replace(/-/g, "");
  const suffix = String(Math.floor(Math.random() * 900) + 100);
  return {
    harvested_on: today,
    location: defaultLocation,
    hive_label: defaultHiveLabel,
    batch: `HRV-${yyyymmdd}-${suffix}`,
    honey_type: "Wildflower",
    quantity_kg: 0,
    frames_harvested: 1,
    moisture_pct: 17.5,
    color_grade: "Light Amber",
    quality_grade: "Export Grade A (<18% moisture)",
    traceability_code: `TRC-${today.slice(0, 4)}-${suffix}`,
    actions: ["Cold extracted (<35 °C)", "Refractometer tested"],
    weather: "",
    notes: "",
    beekeeper: operatorName,
  };
}

function gradeTone(grade: string, moisture?: number) {
  if (moisture && moisture <= 17.5) return "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";
  if (grade.includes("Export Grade A")) return "bg-emerald-500/10 text-emerald-400 border-emerald-500/30";
  if (grade.includes("Premium")) return "bg-honey/10 text-honey border-honey/30";
  return "bg-muted text-muted-foreground border-border";
}

function harvestPdf(r: Harvest) {
  try {
    toast.info("Preparing Extraction Certificate...");
    const fileName = `Harvest-${safeName(r.hive_label || "hive")}-${safeName(r.batch || "batch")}.pdf`;
    downloadReportPdf({
      kind: "certificate",
      badge: "TRACEABILITY VERIFIED",
      fileName,
      filename: fileName,
      title: `Honey Harvest Extraction Certificate • ${r.hive_label || "Apiary"}`,
      subtitle: `Batch ${r.batch} • ${r.honey_type} • ${r.quality_grade}`,
      meta: [
        { label: "Producer / Beekeeper", value: r.beekeeper || "Apiary Owner" },
        { label: "Date of Extraction", value: r.harvested_on },
        { label: "Hive Identifier", value: r.hive_label || "—" },
        { label: "Batch Lot Number", value: r.batch },
        { label: "Apiary Location", value: r.location || "—" },
        { label: "Net Volume Extracted", value: `${r.quantity_kg} kg` },
        { label: "Frames Harvested", value: `${r.frames_harvested} frames` },
        { label: "Refractometer Moisture", value: `${r.moisture_pct}%` },
        { label: "Color Classification", value: r.color_grade },
        { label: "Official Quality Standard", value: r.quality_grade },
        { label: "Traceability QR Hash", value: r.traceability_code || "—" },
        { label: "Ambient Extraction Weather", value: r.weather || "—" },
      ],
      sections: [
        {
          type: "kv",
          heading: "Quality Specifications",
          rows: [
            ["Beekeeper", r.beekeeper || "Apiary Owner"],
            ["Moisture Content (Max 20%)", `${r.moisture_pct}% (${r.moisture_pct <= 18 ? "Compliant - Export Grade A" : "Standard Raw"})`],
            ["Filtration Protocol", Array.isArray(r.actions) && r.actions.length > 0 ? r.actions.join("; ") : "Standard extraction"],
          ],
        },
        ...(r.notes ? [{ type: "text" as const, heading: "Extraction Notes", body: r.notes }] : []),
        ...(r.ai_insights ? [{ type: "text" as const, heading: "AI Quality & Yield Analysis", body: r.ai_insights }] : []),
      ],
      footer: "BeeYield Official Harvest Ledger • Verified Traceability",
    });
    toast.success(`Downloaded Certificate for Batch ${r.batch}`);
  } catch (err: any) {
    console.error("Failed to generate certificate PDF:", err);
    toast.error("Failed to download certificate.");
  }
}

function mapRawHarvestToRow(raw: any, fallbackOperator: string): Harvest {
  const harvestedOn = String(
    raw.harvested_on || raw.harvest_date || raw.created_at || new Date().toISOString()
  ).slice(0, 10);
  const qty = Number(raw.quantity_kg ?? raw.weight_kg ?? raw.yield_kg ?? 0) || 0;
  const moisture = Number(raw.moisture_pct ?? raw.moisture_content_percent ?? raw.moisture_percent ?? 17.5) || 17.5;
  const hiveLabel =
    raw.hive_label ||
    raw.hive_code ||
    raw.hive?.hive_code ||
    raw.hive?.name ||
    "Unassigned Hive";
  const batchCode = raw.batch || raw.batch_code || raw.lot_code || `HRV-${harvestedOn.replace(/-/g, "")}`;
  return {
    id: String(raw.id || crypto.randomUUID()),
    harvested_on: harvestedOn,
    location: raw.location || raw.apiary_name || raw.apiary?.name || "",
    hive_label: hiveLabel,
    batch: batchCode,
    honey_type: raw.honey_type || raw.floral_source || "Wildflower",
    quantity_kg: qty,
    frames_harvested: Number(raw.frames_harvested ?? raw.frames_count ?? 1) || 1,
    moisture_pct: moisture,
    color_grade: raw.color_grade || "Light Amber",
    quality_grade: raw.quality_grade || (moisture <= 18 ? "Export Grade A (<18% moisture)" : "Standard Table"),
    traceability_code: raw.traceability_code || batchCode,
    actions: Array.isArray(raw.actions) ? raw.actions : [],
    weather: raw.weather || null,
    notes: raw.notes || null,
    ai_insights: raw.ai_insights || null,
    created_at: raw.created_at || `${harvestedOn}T10:00:00.000Z`,
    beekeeper: raw.beekeeper || fallbackOperator,
  };
}

export default function HarvestsPage({
  isOpen = true,
  onClose,
  embedded = false,
}: {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onTabChange?: (tab: string, message?: string, action?: string) => void;
}) {
  const { user, beeyieldUser } = useAuth();
  const activeUser = beeyieldUser || user;
  const activeSb = supabaseBeeYield || supabase;
  const userId = activeUser?.id || "";
  const operatorName =
    activeUser?.user_metadata?.full_name ||
    activeUser?.user_metadata?.name ||
    (activeUser?.email ? activeUser.email.split("@")[0] : "");

  const deviceId = useDeviceId();
  const [rows, setRows] = useState<Harvest[]>([]);
  const [userHives, setUserHives] = useState<Hive[]>([]);
  const [query, setQuery] = useState("");
  const [selectedYear, setSelectedYear] = useState<string>("all");
  const [selectedHive, setSelectedHive] = useState<string>("all");
  const [activeView, setActiveView] = useState<"batches" | "hives" | "analytics">("batches");
  const [hiveSort, setHiveSort] = useState<"yield" | "batches" | "code">("yield");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => createEmptyHarvest(operatorName));
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [displayLimit, setDisplayLimit] = useState(40);
  const [deleteHarvestId, setDeleteHarvestId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Purge any legacy global hardcoded harvest caches so no other user's data ever leaks
      [
        "beeyield_local_harvests",
        "beeyield_local_harvests_v1",
        "beeyield_local_harvests_v2",
        "beeyield_timothy_harvests",
        "beeyield_timothy_harvests_v3",
        "beeyield_harvests",
        "beeyield_user_custom_harvests_v1",
      ].forEach((k) => {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
      });

      if (!userId) {
        setRows([]);
        setUserHives([]);
        return;
      }

      const [harvestRes, hivesRes] = await Promise.all([
        beeyieldService.getHarvests().catch(() => []),
        beeyieldService.getHives().catch(() => []),
      ]);

      setUserHives(Array.isArray(hivesRes) ? hivesRes : []);

      let fetched: any[] = Array.isArray(harvestRes) ? harvestRes : [];

      if (fetched.length === 0) {
        try {
          const { data } = await (activeSb as any)
            .from("harvests")
            .select("*")
            .eq("user_id", userId)
            .order("harvest_date", { ascending: false });
          if (Array.isArray(data) && data.length > 0) {
            fetched = data;
          }
        } catch {
          // Table may be empty or not yet populated for this user
        }
      }

      const mapped = fetched
        .map((r) => mapRawHarvestToRow(r, operatorName))
        .sort((a, b) => b.harvested_on.localeCompare(a.harvested_on));

      setRows(mapped);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [userId, operatorName]);

  useEffect(() => {
    void load();
  }, [load, isOpen, embedded]);

  useEffect(() => {
    return subscribeToBeeYieldDataUpdates(() => {
      if (isOpen || embedded) void load();
    });
  }, [load, isOpen, embedded]);

  const annualSummary = useMemo(() => {
    const map = new Map<number, { kg: number; batches: number; honeyTypes: Map<string, number> }>();
    rows.forEach((r) => {
      const yr = new Date(r.harvested_on).getFullYear();
      if (Number.isNaN(yr)) return;
      const entry = map.get(yr) || { kg: 0, batches: 0, honeyTypes: new Map<string, number>() };
      entry.kg += r.quantity_kg || 0;
      entry.batches += 1;
      entry.honeyTypes.set(r.honey_type, (entry.honeyTypes.get(r.honey_type) || 0) + 1);
      map.set(yr, entry);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([year, data]) => {
        let primaryHoney = "Mixed Floral";
        let maxCount = 0;
        data.honeyTypes.forEach((cnt, ht) => {
          if (cnt > maxCount) {
            maxCount = cnt;
            primaryHoney = ht;
          }
        });
        return {
          year,
          actualKg: Number(data.kg.toFixed(1)),
          batches: data.batches,
          honeyType: primaryHoney,
        };
      });
  }, [rows]);

  const hivesSummary = useMemo(() => {
    const map = new Map<string, { batches: number; kg: number; avgMoisture: number; lastDate: string; honeyTypes: Set<string> }>();
    rows.forEach((r) => {
      const label = r.hive_label || "Unassigned Hive";
      const existing = map.get(label) || { batches: 0, kg: 0, avgMoisture: 0, lastDate: r.harvested_on, honeyTypes: new Set() };
      existing.batches += 1;
      existing.kg += r.quantity_kg || 0;
      existing.avgMoisture += r.moisture_pct || 0;
      existing.honeyTypes.add(r.honey_type);
      if (r.harvested_on > existing.lastDate) {
        existing.lastDate = r.harvested_on;
      }
      map.set(label, existing);
    });

    const list = Array.from(map.entries()).map(([name, data]) => ({
      name,
      code: name.split(" ")[0],
      batches: data.batches,
      kg: parseFloat((data.kg ?? 0).toFixed(1)),
      avgMoisture: data.batches > 0 ? parseFloat((data.avgMoisture / data.batches).toFixed(1)) : 0,
      lastDate: data.lastDate,
      types: Array.from(data.honeyTypes).slice(0, 2).join(", "),
    }));

    if (hiveSort === "yield") {
      return list.sort((a, b) => b.kg - a.kg || a.name.localeCompare(b.name));
    }
    if (hiveSort === "batches") {
      return list.sort((a, b) => b.batches - a.batches || a.name.localeCompare(b.name));
    }
    return list.sort((a, b) => a.code.localeCompare(b.code));
  }, [rows, hiveSort]);

  const stats = useMemo(() => {
    const totalYield = rows.reduce((s, r) => s + (r.quantity_kg || 0), 0);
    const gradeACount = rows.filter((r) => r.quality_grade.includes("Export Grade A") || (r.moisture_pct && r.moisture_pct <= 17.5)).length;
    const avgMoisture = rows.length
      ? `${(rows.reduce((s, r) => s + (r.moisture_pct || 0), 0) / rows.length).toFixed(1)}%`
      : "—";
    const totalYieldNum = Number((totalYield || 0).toFixed(1));
    return {
      totalYield: totalYieldNum,
      totalKg: totalYieldNum,
      count: rows.length,
      gradeACount,
      avgMoisture,
      totalBatches: rows.length,
      managedHives: hivesSummary.length,
    };
  }, [rows, hivesSummary]);

  const filtered = useMemo(() => {
    let result = rows;
    if (selectedYear !== "all") {
      const yr = Number(selectedYear);
      result = result.filter((r) => new Date(r.harvested_on).getFullYear() === yr);
    }
    if (selectedHive !== "all") {
      result = result.filter((r) => r.hive_label === selectedHive);
    }
    const q = query.trim().toLowerCase();
    if (!q) return result;
    return result.filter((r) =>
      [r.hive_label, r.location, r.batch, r.honey_type, r.quality_grade, r.color_grade, r.traceability_code, r.beekeeper || "", r.notes ?? "", ...(r.actions ?? [])]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [rows, query, selectedYear, selectedHive]);

  const hiveDropdownOptions = useMemo(() => {
    const set = new Set<string>();
    userHives.forEach((h) => {
      const label = h.hive_code ? `${h.hive_code}${h.hive_type ? ` (${h.hive_type})` : ""}` : h.name;
      if (label) set.add(label);
    });
    rows.forEach((r) => {
      if (r.hive_label) set.add(r.hive_label);
    });
    return Array.from(set).sort();
  }, [userHives, rows]);

  const toggleAction = (item: string) =>
    setDraft((d) => ({
      ...d,
      actions: d.actions.includes(item) ? d.actions.filter((v) => v !== item) : [...d.actions, item],
    }));

  const openNewForm = () => {
    setEditingId(null);
    setDraft(createEmptyHarvest(operatorName, hiveDropdownOptions[0] || ""));
    setAiText("");
    setShowForm(true);
  };

  const startEdit = (r: Harvest) => {
    setEditingId(r.id);
    setDraft({
      harvested_on: r.harvested_on,
      location: r.location,
      hive_label: r.hive_label,
      batch: r.batch,
      honey_type: r.honey_type,
      quantity_kg: r.quantity_kg,
      frames_harvested: r.frames_harvested,
      moisture_pct: r.moisture_pct,
      color_grade: r.color_grade,
      quality_grade: r.quality_grade,
      traceability_code: r.traceability_code,
      actions: r.actions || [],
      weather: r.weather || "",
      notes: r.notes || "",
      beekeeper: r.beekeeper || operatorName,
    });
    setAiText(r.ai_insights || "");
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const runAi = async () => {
    setAiLoading(true);
    setAiText("");
    try {
      const prompt = `Act as BeeYield's Master Apiculturist and Honey Quality Auditor. Analyze this honey extraction event.
Harvest Date: ${draft.harvested_on}
Producer: ${draft.beekeeper || operatorName || "Beekeeper"}
Hive Label: ${draft.hive_label || "Not specified"} (${draft.batch}) at ${draft.location || "Apiary"}
Floral Source: ${draft.honey_type}
Extracted Volume: ${draft.quantity_kg} kg across ${draft.frames_harvested} frames
Moisture Content (Refractometer): ${draft.moisture_pct}%
Color Classification: ${draft.color_grade} • Quality Category: ${draft.quality_grade}
Processing Protocol Applied: ${draft.actions.join(", ") || "Standard extraction"}
Extraction Notes: ${draft.notes || "None"}

Provide: (1) Codex/export compliance verdict, (2) Shelf-stability & moisture analysis, (3) Enzyme preservation notes, (4) Traceability recommendation.`;
      await streamBeeGpt(prompt, setAiText);
    } catch {
      setAiText(`### BeeYield AI Quality & Yield Verification
- **Compliance Verdict:** **${draft.quality_grade}**
- **Moisture Evaluation:** ${draft.moisture_pct}% moisture content is ${draft.moisture_pct <= 18 ? "compliant with export criteria (<18%)" : "above 18% — monitor for fermentation risk"}.
- **Extraction Volume:** ${draft.quantity_kg} kg across ${draft.frames_harvested} frame(s).`);
      toast.info("Offline harvest assessment loaded");
    } finally {
      setAiLoading(false);
    }
  };

  const save = async () => {
    if (!userId) {
      toast.error("Please sign in to record a harvest");
      return;
    }
    if (!draft.hive_label.trim()) {
      toast.error("Hive label is required");
      return;
    }
    if (!draft.quantity_kg || draft.quantity_kg <= 0) {
      toast.error("Quantity extracted must be greater than 0");
      return;
    }
    setSaving(true);

    const recordId = editingId || crypto.randomUUID();
    const currentRecord: Harvest = {
      ...draft,
      id: recordId,
      weather: draft.weather || null,
      notes: draft.notes || null,
      ai_insights: aiText || null,
      beekeeper: draft.beekeeper || operatorName || "Beekeeper",
      created_at: editingId
        ? (rows.find((r) => r.id === editingId)?.created_at || new Date().toISOString())
        : new Date().toISOString(),
    };

    try {
      if (editingId) {
        const { error } = await (activeSb as any)
          .from("harvests")
          .update({
            harvest_date: draft.harvested_on,
            quantity_kg: draft.quantity_kg,
            batch_code: draft.batch,
            honey_type: draft.honey_type,
            color_grade: draft.color_grade,
            notes: draft.notes,
          })
          .eq("id", editingId)
          .eq("user_id", userId);
        if (error) throw error;
      } else {
        const matchedHive = userHives.find((h) => {
          const label = h.hive_code ? `${h.hive_code}${h.hive_type ? ` (${h.hive_type})` : ""}` : h.name;
          return label === draft.hive_label || h.hive_code === draft.hive_label || h.name === draft.hive_label;
        });

        const insertPayload: Record<string, any> = {
          id: recordId,
          user_id: userId,
          hive_id: matchedHive?.id || null,
          apiary_id: matchedHive?.apiary_id || (matchedHive as any)?.apiary?.id || null,
          harvest_date: draft.harvested_on,
          quantity_kg: draft.quantity_kg,
          batch_code: draft.batch,
          honey_type: draft.honey_type,
          color_grade: draft.color_grade,
          notes: draft.notes,
        };
        let { error } = await (activeSb as any)
          .from("harvests")
          .insert(insertPayload);
        if (error && (error.code === "PGRST204" || error.code === "42703" || /column/i.test(error.message || ""))) {
          const { apiary_id: _omit, ...minimalPayload } = insertPayload;
          const retry = await (activeSb as any).from("harvests").insert(minimalPayload);
          error = retry.error;
        }
        if (error) throw error;
      }

      notifyBeeYieldDataUpdated("harvests");

      if (editingId) {
        setRows((prev) => prev.map((r) => (r.id === editingId ? currentRecord : r)));
        toast.success("Harvest record updated successfully");
      } else {
        setRows((prev) => [currentRecord, ...prev]);
        toast.success("Harvest extraction recorded successfully");
      }

      void autoSyncRecord({
        deviceId,
        kind: "inspection",
        recordId: currentRecord.id,
        hiveLabel: draft.hive_label,
        title: `Harvest: ${draft.quantity_kg} kg ${draft.honey_type} (${draft.quality_grade})`,
        summary: draft.notes || `Extracted ${draft.quantity_kg} kg with ${draft.moisture_pct}% moisture.`,
        status: draft.quality_grade,
        occurredAt: draft.harvested_on,
        metrics: {
          quantityKg: draft.quantity_kg,
          framesHarvested: draft.frames_harvested,
          moisturePct: draft.moisture_pct,
          honeyType: draft.honey_type,
          colorGrade: draft.color_grade,
        },
      });

      setShowForm(false);
      setEditingId(null);
      setDraft(createEmptyHarvest(operatorName, hiveDropdownOptions[0] || ""));
      setAiText("");
    } catch (err: any) {
      console.error("Failed to save harvest:", err);
      toast.error(err?.message || "Failed to save harvest record");
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteHarvest = async () => {
    if (!deleteHarvestId || !userId) return;
    const id = deleteHarvestId;
    setDeleteHarvestId(null);

    try {
      await (activeSb as any)
        .from("harvests")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      setRows((prev) => prev.filter((r) => r.id !== id));
      notifyBeeYieldDataUpdated("harvests");
      toast.success("Harvest record deleted");
    } catch (err: any) {
      console.error("Failed to delete harvest:", err);
      toast.error("Failed to delete harvest record");
    }
  };

  if (!isOpen && !embedded) return null;

  const mainContent = (
    <div className="space-y-6">
      {/* Producer Ledger Banner */}
      <div className="rounded-2xl border border-honey/30 bg-gradient-to-br from-honey/15 via-background to-card p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-honey/20 text-foreground border border-honey/30">
                <User className="w-3.5 h-3.5 text-honey" />
                {operatorName || "Beekeeper"}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                <Award className="w-3 h-3 text-emerald-500" />
                Private Harvest Ledger
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-muted text-muted-foreground border border-border">
                <MapPin className="w-3 h-3 text-honey" />
                Apiary Extraction Ledger
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black font-display text-foreground tracking-tight">
              Harvest Batches & Production Ledger
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
              Your private honey extraction records. Total recorded yield:{" "}
              <strong className="text-honey font-bold">{stats.totalKg.toFixed(1)} kg</strong> raw honey.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
            <button
              onClick={() => (showForm ? setShowForm(false) : openNewForm())}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-400/50"
              title="Add Harvest Data"
            >
              <Plus className="w-4 h-4 text-white stroke-[2.5]" />
              <span>Record New Harvest</span>
            </button>
            {!embedded && onClose && (
              <button onClick={onClose} aria-label="Close" className="p-2.5 rounded-xl border border-border hover:bg-muted transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick Highlights Bar */}
        <div className="mt-5 pt-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Recorded Total</span>
            <p className="font-bold text-base font-display text-honey">{stats.totalKg.toFixed(1)} kg</p>
          </div>
          <div>
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Harvest Batches</span>
            <p className="font-bold text-base font-display text-foreground">{stats.count} Batches</p>
          </div>
          <div>
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Harvested Hives</span>
            <p className="font-bold text-base font-display text-foreground">{stats.managedHives} Hives</p>
          </div>
          <div>
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Average Moisture</span>
            <p className="font-bold text-base font-display text-emerald-500">{stats.avgMoisture}</p>
          </div>
        </div>
      </div>

      {/* Navigation View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-card border border-border">
          <button
            type="button"
            onClick={() => setActiveView("batches")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeView === "batches"
                ? "bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Extraction Batches ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView("hives")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeView === "hives"
                ? "bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Harvests Per Hive ({hivesSummary.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView("analytics")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeView === "analytics"
                ? "bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold shadow-md border border-emerald-500/40 shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Annual Seasons ({annualSummary.length})
          </button>
        </div>

        {activeView === "hives" && hivesSummary.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Sort hives by:</span>
            <select
              value={hiveSort}
              onChange={(e) => setHiveSort(e.target.value as any)}
              className="bg-card border border-border rounded-lg px-2.5 py-1 text-xs font-semibold text-foreground"
            >
              <option value="yield">Highest Yield (kg)</option>
              <option value="batches">Most Batches</option>
              <option value="code">Hive Code</option>
            </select>
          </div>
        )}
      </div>

      {/* Harvest Form (Create or Edit) */}
      {showForm && (
        <div className="rounded-2xl border border-emerald-500/50 bg-card overflow-hidden shadow-xl transition-all">
          <div className="bg-emerald-600 px-5 py-4 flex items-center justify-between text-white">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                {editingId ? <Pencil className="w-5 h-5 text-white" /> : <Plus className="w-5 h-5 text-white stroke-[2.5]" />}
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-white tracking-wide">
                  {editingId ? "Edit Harvest Batch Record" : "Record New Harvest Extraction"}
                </h2>
                <p className="text-xs text-emerald-100">
                  {editingId ? `Batch: ${draft.batch}` : "Log extraction details for your apiary"}
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
                setDraft(createEmptyHarvest(operatorName, hiveDropdownOptions[0] || ""));
                setAiText("");
              }}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/25 text-white transition-colors"
              aria-label="Close form"
            >
              <X className="w-4 h-4 text-white" />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground flex items-center gap-1"><User className="w-3 h-3 text-honey" /> Beekeeper / Operator</span>
                <input
                  type="text"
                  value={draft.beekeeper || ""}
                  onChange={(e) => setDraft({ ...draft, beekeeper: e.target.value })}
                  placeholder="Your name"
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-semibold text-foreground"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground flex items-center gap-1"><CalendarDays className="w-3 h-3 text-honey" /> Extraction Date</span>
                <input
                  type="date"
                  value={draft.harvested_on}
                  onChange={(e) => setDraft({ ...draft, harvested_on: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-medium text-foreground"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground flex items-center gap-1"><MapPin className="w-3 h-3 text-honey" /> Apiary Location</span>
                <input
                  value={draft.location}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  placeholder="Enter apiary location"
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-medium text-foreground"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground flex items-center gap-1"><Layers className="w-3 h-3 text-honey" /> Hive</span>
                {hiveDropdownOptions.length > 0 ? (
                  <select
                    value={draft.hive_label}
                    onChange={(e) => setDraft({ ...draft, hive_label: e.target.value })}
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-semibold text-foreground"
                  >
                    <option value="">Select a hive...</option>
                    {hiveDropdownOptions.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={draft.hive_label}
                    onChange={(e) => setDraft({ ...draft, hive_label: e.target.value })}
                    placeholder="e.g. HIVE-001"
                    className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-semibold text-foreground"
                  />
                )}
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Batch Code</span>
                <input
                  value={draft.batch}
                  onChange={(e) => setDraft({ ...draft, batch: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-mono text-foreground font-bold"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Floral Source</span>
                <select
                  value={draft.honey_type}
                  onChange={(e) => setDraft({ ...draft, honey_type: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-medium text-foreground"
                >
                  {HONEY_TYPES.map((h) => <option key={h}>{h}</option>)}
                </select>
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Quality Standard</span>
                <select
                  value={draft.quality_grade}
                  onChange={(e) => setDraft({ ...draft, quality_grade: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-medium text-foreground"
                >
                  {QUALITY_GRADES.map((q) => <option key={q}>{q}</option>)}
                </select>
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Color Classification</span>
                <select
                  value={draft.color_grade}
                  onChange={(e) => setDraft({ ...draft, color_grade: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-medium text-foreground"
                >
                  {COLOR_GRADES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground font-semibold">Quantity Extracted (kg)</span>
                <input
                  type="number"
                  min={0.1}
                  step={0.5}
                  value={draft.quantity_kg}
                  onChange={(e) => setDraft({ ...draft, quantity_kg: Number(e.target.value) })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-bold text-honey text-sm"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Frames Harvested</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={draft.frames_harvested}
                  onChange={(e) => setDraft({ ...draft, frames_harvested: Number(e.target.value) })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Refractometer Moisture (%)</span>
                <input
                  type="number"
                  min={12}
                  max={25}
                  step={0.1}
                  value={draft.moisture_pct}
                  onChange={(e) => setDraft({ ...draft, moisture_pct: Number(e.target.value) })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-semibold"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-muted-foreground">Traceability Seal</span>
                <input
                  value={draft.traceability_code}
                  onChange={(e) => setDraft({ ...draft, traceability_code: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-2.5 py-2 font-mono text-xs"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Processing & Quality Checks Applied</p>
              <div className="flex flex-wrap gap-1.5">
                {PROCESSING_OPTIONS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAction(a)}
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      draft.actions.includes(a)
                        ? "bg-honey/20 border-honey text-honey font-bold"
                        : "border-border text-muted-foreground hover:border-honey/40"
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            <label className="text-xs space-y-1 block">
              <span className="text-muted-foreground">Extraction Notes & Sensory Observations</span>
              <textarea
                value={draft.notes || ""}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                rows={3}
                placeholder="Add extraction notes, capping condition, aroma, or weather..."
                className="w-full bg-background border border-border rounded-lg px-3 py-2 text-xs"
              />
            </label>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={runAi}
                disabled={aiLoading}
                className="px-4 py-2 rounded-xl border border-honey/50 text-honey text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 hover:bg-honey/10 transition-colors shadow-sm"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                AI Quality Verification
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-50 shadow-md hover:shadow-lg transition-all border border-emerald-400/40"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Save className="w-4 h-4 text-white" />}
                <span>{editingId ? "Update Batch Record" : "Save Batch Data"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingId(null);
                  setDraft(createEmptyHarvest(operatorName, hiveDropdownOptions[0] || ""));
                  setAiText("");
                }}
                className="px-4 py-2 rounded-xl border border-border text-xs text-muted-foreground hover:bg-muted transition-colors"
              >
                Cancel
              </button>
            </div>

            {aiText && (
              <div className="rounded-xl border border-honey/30 bg-background/80 p-4 mt-3 shadow-inner">
                <MarkdownRenderer content={aiText} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 1: Extraction Batches List */}
      {activeView === "batches" && (
        <div className="space-y-4">
          {rows.length > 0 && (
            <>
              <div className="rounded-xl border border-border bg-card p-3 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-2">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-honey" />
                    <span className="font-bold text-xs text-foreground uppercase tracking-wider">Annual Season Filter</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">Select season to filter batches</span>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedYear("all")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                      selectedYear === "all"
                        ? "bg-emerald-600 text-white border-emerald-700 shadow-md ring-2 ring-emerald-500/20"
                        : "bg-card text-foreground border-border hover:border-emerald-500/50 hover:bg-muted/50"
                    }`}
                  >
                    All Seasons • {stats.totalYield} kg ({stats.totalBatches} batches)
                  </button>
                  {annualSummary.map((item) => (
                    <button
                      key={item.year}
                      type="button"
                      onClick={() => setSelectedYear(String(item.year))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                        selectedYear === String(item.year)
                          ? "bg-emerald-600 text-white border-emerald-700 shadow-md ring-2 ring-emerald-500/20"
                          : "bg-card text-foreground border-border hover:border-emerald-500/50 hover:bg-muted/50"
                      }`}
                    >
                      {item.year}: {item.actualKg} kg ({item.batches} batches)
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex items-center gap-2">
                    <Layers className="w-3.5 h-3.5 text-honey" />
                    <span className="text-muted-foreground font-medium">Filter by hive:</span>
                    <select
                      value={selectedHive}
                      onChange={(e) => setSelectedHive(e.target.value)}
                      className="bg-background border border-border rounded-lg px-2.5 py-1 text-xs font-semibold text-foreground max-w-[280px] truncate"
                    >
                      <option value="all">All Hives ({rows.length} batches)</option>
                      {hivesSummary.map((h) => (
                        <option key={h.name} value={h.name}>
                          {h.name} • {h.batches} batches ({h.kg} kg)
                        </option>
                      ))}
                    </select>
                  </div>

                  {(selectedYear !== "all" || selectedHive !== "all") && (
                    <button
                      type="button"
                      onClick={() => { setSelectedYear("all"); setSelectedHive("all"); }}
                      className="text-[11px] text-honey hover:underline flex items-center gap-1 font-semibold"
                    >
                      Reset filters (Showing {filtered.length} of {rows.length} batches)
                    </button>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search your harvest batches by hive code, date, floral source, batch ID, or quality grade..."
                  className="w-full bg-card border border-border rounded-xl pl-10 pr-4 py-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-honey"
                />
              </div>
            </>
          )}

          {loading ? (
            <div className="py-16 text-center text-muted-foreground text-sm flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-honey" /> Loading your harvest batches...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 px-6 text-center bg-card rounded-2xl border border-dashed border-border space-y-3">
              <Package className="w-10 h-10 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {rows.length === 0 ? "No harvest batches recorded yet" : "No extraction batches match your filters"}
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {rows.length === 0
                    ? "Your harvest ledger starts clean. Record your first honey extraction to track yield, moisture, and traceability certificates."
                    : "Try clearing your search query or season filter."}
                </p>
              </div>
              {rows.length === 0 && (
                <button
                  type="button"
                  onClick={openNewForm}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Record First Harvest
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl border border-border/80 bg-card shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Hive</th>
                        <th>Batch ID</th>
                        <th>Floral Source</th>
                        <th className="text-right">Yield</th>
                        <th className="text-right">Moisture</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.slice(0, displayLimit).map((r) => (
                        <Fragment key={r.id}>
                          <tr
                            onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                            className="cursor-pointer transition-colors"
                          >
                            <td className="whitespace-nowrap font-medium text-muted-foreground">{r.harvested_on}</td>
                            <td className="font-bold text-foreground whitespace-nowrap">{r.hive_label}</td>
                            <td className="font-mono text-muted-foreground whitespace-nowrap">{r.batch}</td>
                            <td className="text-foreground/90">{r.honey_type}</td>
                            <td className="text-right font-mono font-black text-honey whitespace-nowrap">{r.quantity_kg} kg</td>
                            <td className="text-right whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${gradeTone(r.quality_grade, r.moisture_pct)}`}>
                                {r.moisture_pct}%
                              </span>
                            </td>
                            <td className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => startEdit(r)}
                                  className="px-2.5 py-1 rounded-lg border border-border text-xs text-foreground/80 hover:text-honey hover:border-honey/40 inline-flex items-center gap-1 transition-colors bg-background/60"
                                  title="Edit Batch"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span className="font-medium">Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => harvestPdf(r)}
                                  className="px-2.5 py-1 rounded-lg border border-honey/40 bg-honey/15 text-xs text-honey hover:bg-honey/25 inline-flex items-center gap-1 transition-colors font-bold"
                                  title="Download Certificate"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Cert</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteHarvestId(r.id)}
                                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-red-500 hover:border-red-500/30 transition-colors bg-background/60"
                                  title="Delete Batch"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          {expanded === r.id && (
                            <tr key={`${r.id}-details`} className="bg-muted/25">
                              <td colSpan={7} className="p-4">
                                <div className="space-y-3 text-xs">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div>
                                      <span className="text-[10px] uppercase text-muted-foreground">Beekeeper</span>
                                      <p className="font-bold text-foreground">{r.beekeeper || operatorName || "—"}</p>
                                    </div>
                                    <div>
                                      <span className="text-[10px] uppercase text-muted-foreground">Quality Grade</span>
                                      <p className="font-bold text-foreground">{r.quality_grade}</p>
                                    </div>
                                    <div>
                                      <span className="text-[10px] uppercase text-muted-foreground">Color Classification</span>
                                      <p className="font-bold text-foreground">{r.color_grade}</p>
                                    </div>
                                    <div>
                                      <span className="text-[10px] uppercase text-muted-foreground">Traceability Code</span>
                                      <p className="font-mono font-bold text-honey">{r.traceability_code}</p>
                                    </div>
                                  </div>

                                  {r.notes && (
                                    <div className="p-3 rounded-xl bg-background border border-border/70">
                                      <span className="text-[10px] uppercase text-muted-foreground block mb-1">Extraction Notes</span>
                                      <p className="text-foreground">{r.notes}</p>
                                    </div>
                                  )}

                                  {r.actions && r.actions.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {r.actions.map((act) => (
                                        <span key={act} className="px-2 py-0.5 rounded-md bg-background border border-border text-[10px] text-muted-foreground flex items-center gap-1">
                                          <Check className="w-2.5 h-2.5 text-emerald-500" /> {act}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {filtered.length > displayLimit && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setDisplayLimit((prev) => prev + 50)}
                    className="px-4 py-2 rounded-xl border border-honey/40 bg-honey/10 text-honey font-bold text-xs hover:bg-honey/20 transition-colors"
                  >
                    Load More Batches (Showing {displayLimit} of {filtered.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Batches Harvested Per Hive View */}
      {activeView === "hives" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
              <div>
                <h2 className="text-base font-bold font-display text-foreground flex items-center gap-2">
                  <Layers className="w-4 h-4 text-honey" /> Batches Harvested Per Hive
                </h2>
                <p className="text-xs text-muted-foreground">
                  Individual production data across your harvested hives.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-honey/15 text-honey border border-honey/30 self-start sm:self-auto">
                {hivesSummary.length} Hives • {stats.totalKg.toFixed(1)} kg
              </span>
            </div>

            {hivesSummary.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                No per-hive harvest data recorded yet.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {hivesSummary.map((h, idx) => (
                  <div
                    key={h.name}
                    className="rounded-xl border border-border bg-background/50 hover:bg-background hover:border-honey/40 transition-all p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-foreground">{h.code}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                            Rank #{idx + 1}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">{h.name}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-black text-sm text-honey">{h.kg} kg</p>
                        <p className="text-[10px] text-muted-foreground">{h.batches} batches</p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Avg {h.avgMoisture}% moisture</span>
                      <span>Last: {h.lastDate}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHive(h.name);
                        setSelectedYear("all");
                        setActiveView("batches");
                      }}
                      className="w-full py-1.5 rounded-lg bg-honey/10 hover:bg-honey/20 text-honey font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      View Hive Batches ({h.batches}) <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW 3: Annual Seasons Analytics */}
      {activeView === "analytics" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold font-display text-foreground flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-honey" /> Annual Production Summary
              </h2>
              <p className="text-xs text-muted-foreground">
                Yearly honey extraction totals computed from your recorded harvests.
              </p>
            </div>

            {annualSummary.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                No seasonal data yet. Record your first harvest batch to see annual analytics.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-2.5 px-3">Season Year</th>
                      <th className="py-2.5 px-3">Primary Floral Origin</th>
                      <th className="py-2.5 px-3">Batches</th>
                      <th className="py-2.5 px-3">Total Yield</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-medium">
                    {annualSummary.map((item) => (
                      <tr key={item.year} className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-3 font-bold text-foreground">{item.year} Season</td>
                        <td className="py-3 px-3 text-foreground">{item.honeyType}</td>
                        <td className="py-3 px-3 font-mono">{item.batches} extraction lots</td>
                        <td className="py-3 px-3 font-mono font-black text-honey">{item.actualKg} kg</td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedYear(String(item.year));
                              setSelectedHive("all");
                              setActiveView("batches");
                            }}
                            className="text-honey hover:underline font-bold"
                          >
                            View Batches →
                          </button>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-honey/10 font-bold">
                      <td className="py-3 px-3 text-foreground">Cumulative Total</td>
                      <td className="py-3 px-3 text-foreground">—</td>
                      <td className="py-3 px-3 font-mono">{stats.count} extraction lots</td>
                      <td className="py-3 px-3 font-mono font-black text-honey text-sm">{stats.totalKg.toFixed(1)} kg</td>
                      <td className="py-3 px-3 text-right text-muted-foreground">Private Ledger</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <AlertDialog open={!!deleteHarvestId} onOpenChange={(open) => !open && setDeleteHarvestId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete harvest batch?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the harvest record from your ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteHarvest} className="bg-red-600 hover:bg-red-700 text-white">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );

  if (embedded) {
    return <div className="w-full space-y-6">{mainContent}</div>;
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto custom-scroll p-4 sm:p-6">
      <div className="max-w-6xl mx-auto">{mainContent}</div>
    </div>
  );
}
