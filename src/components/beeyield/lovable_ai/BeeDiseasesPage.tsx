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
import { startTransition, useEffect, useMemo, useState, useCallback } from "react";
import { deferInputTask, yieldToNextPaint } from "@/lib/yieldToMain";
import { X, Quote, Search, AlertTriangle, Plus, Pencil, Trash2, Save, Upload, Download, Loader2, ChevronDown, ChevronUp, Clock, ClipboardCheck, Ban } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useDeviceId } from "@/hooks/use-device-id";
import { toast } from "sonner";
import { toCSV, fromCSV, downloadCSV } from "@/lib/csv";
import { useLanguage } from "@/contexts/LanguageContext";
import { useViewMode } from "@/contexts/ViewModeContext";

type Disease = {
  id: string; device_id: string; name: string; pathogen: string; type: string; severity: string;
  symptoms: string[]; treatments: string[]; prevention: string | null;
  affected_castes: string | null; notes: string | null; is_default: boolean;
};

const TYPES = ["Parasitic", "Bacterial", "Viral", "Fungal", "Microsporidian", "Environmental", "Nutritional", "Genetic", "Predator", "Other"];
const SEVERITIES = ["Critical", "High", "Moderate", "Low"];
const SEV_COLOR: Record<string, string> = {
  Critical: "bg-destructive/15 text-destructive border-destructive/30",
  High: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
  Moderate: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30",
  Low: "bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/30",
};

function getDiseaseUrgencyBadge(severity: string, isSw: boolean): { label: string; className: string } {
  switch (severity) {
    case "Critical":
      return {
        label: isSw ? "Hatua Leo (<24h)" : "Act Today (<24h)",
        className: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35",
      };
    case "High":
      return {
        label: isSw ? "Kagua ndani ya Saa 24-48" : "Inspect in 24–48h",
        className: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35",
      };
    case "Moderate":
      return {
        label: isSw ? "Fuatilia Wiki Hii" : "Watch This Week",
        className: "bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/35",
      };
    default:
      return {
        label: isSw ? "Kinga ya Kawaida" : "Routine Prevention",
        className: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35",
      };
  }
}

function buildDiseaseInspectionChecklist(r: Disease, isSw: boolean): string[] {
  const fromSymptoms = (r.symptoms || [])
    .filter(Boolean)
    .slice(0, 3)
    .map((sym) =>
      isSw ? `Kagua dalili: ${sym}` : `Check frames & bees for: ${sym}`,
    );
  const nameLower = `${r.name} ${r.pathogen} ${r.type}`.toLowerCase();
  const extra: string[] = [];
  if (nameLower.includes("varroa") || nameLower.includes("mite")) {
    extra.push(
      isSw
        ? "Pima kiwango cha Varroa kwa sampuli ya nyuki 300 kabla na baada ya matibabu"
        : "Run a 300-bee sugar roll or alcohol wash to record mite rate",
    );
  } else if (nameLower.includes("foulbrood") || nameLower.includes("afb") || nameLower.includes("efb")) {
    extra.push(
      isSw
        ? "Kagua seli za mabuu zilizobonyea au zenye harufu kali na utenge vifaa vyote"
        : "Inspect sunken/perforated brood caps and isolate hive tools immediately",
    );
  } else if (nameLower.includes("chalkbrood") || nameLower.includes("fungal")) {
    extra.push(
      isSw
        ? "Angalia ubao wa chini na mlangoni kuona mabuu makavu meupe au ya kijivu"
        : "Check bottom board and entrance for hard white or grey chalky mummies",
    );
  } else if (nameLower.includes("nosema")) {
    extra.push(
      isSw
        ? "Angalia madoa ya kahawia mlangoni au nyuki wanaotambaa chini bila kuruka"
        : "Check hive front for brown spotting and crawling bees unable to fly",
    );
  } else {
    extra.push(
      isSw
        ? "Kagua mizinga ya jirani pia kuhakikisha tatizo halijasambaa"
        : "Inspect neighboring hives in the same yard to confirm spread status",
    );
  }
  return fromSymptoms.length > 0 ? [...fromSymptoms, ...extra] : [
    isSw ? "Angalia mwendo wa nyuki mlangoni kwa dakika 2" : "Observe entrance traffic for 2 minutes before opening the hive",
    ...extra,
  ];
}

function buildDiseaseDoNotDo(r: Disease, isSw: boolean): string[] {
  const key = `${r.name} ${r.pathogen} ${r.type}`.toLowerCase();
  if (key.includes("foulbrood") || key.includes("afb") || key.includes("efb")) {
    return isSw
      ? [
          "USIHAMISHE fremu za mabuu, asali au vifaa kutoka mzinga huu kwenda mizinga mingine.",
          "USILISHE asali ya mzinga ulioathirika kwa nyuki wengine — inasambaza vimelea haraka.",
        ]
      : [
          "Do NOT swap brood frames, honey frames, or uncleaned hive tools into healthy colonies.",
          "Do NOT feed honey from a suspected foulbrood hive back to bees — spores spread across the apiary.",
        ];
  }
  if (key.includes("varroa") || key.includes("mite")) {
    return isSw
      ? [
          "USITUMIE dawa zisizoruhusiwa wakati visanduku vya asali ya kuvuna vipo juu ya mzinga.",
          "USIPUUZE ukaguzi wa pili baada ya siku 14 kuthibitisha kama wadudu wamepungua.",
        ]
      : [
          "Do NOT apply non-honey-safe miticides while harvestable honey supers are on the hive.",
          "Do NOT skip the 14-day follow-up mite count to verify the treatment actually worked.",
        ];
  }
  if (key.includes("chalkbrood") || key.includes("fungal")) {
    return isSw
      ? [
          "USIFUNGUE kisanduku cha mabuu wakati wa mvua au upepo baridi — utaongeza baridi kwenye mabuu.",
          "USIACHE visanduku vitupu juu ya kundi dhaifu ambavyo nyuki hawawezi kuvipasha moto.",
        ]
      : [
          "Do NOT open the brood nest in cold rain or windy weather — chilling accelerates fungal growth.",
          "Do NOT leave extra empty supers on a struggling colony that cannot heat the space.",
        ];
  }
  if (key.includes("nosema")) {
    return isSw
      ? [
          "USILISHE shira iliyochacha au maji machafu yasiyochemshwa.",
          "USIHAMISHE masega yenye uchafu wa kinyesi kwenda mizinga yenye afya.",
        ]
      : [
          "Do NOT feed fermented syrup or stagnant water — gut stress worsens Nosema rapidly.",
          "Do NOT move soiled frames into healthy colonies before sanitizing equipment.",
        ];
  }
  if (key.includes("predator") || key.includes("beetle") || key.includes("moth") || key.includes("ant")) {
    return isSw
      ? [
          "USINYUNYIZIE dawa za kemikali za wadudu karibu na mizinga — zinaua nyuki pia.",
          "USIACHE masega matupu bila ulinzi nje ya mzinga ambapo nondo wa nta huzaliana.",
        ]
      : [
          "Do NOT spray broad-spectrum chemical insecticides near hive stands — they kill honey bees too.",
          "Do NOT leave unprotected empty combs sitting in weak hives where wax moths and hive beetles breed.",
        ];
  }
  return isSw
    ? [
        "USIHAMISHE fremu kutoka mzinga unaougua kwenda mzinga mwingine kabla ya kuthibitisha tatizo.",
        "USITUMIE dawa kali za kemikali au antibayotiki wakati visanduku vya asali ya kuvuna vipo.",
      ]
    : [
        "Do NOT transfer brood or food frames from a sick colony into healthy hives until diagnosed.",
        "Do NOT apply unapproved chemicals or antibiotics while harvestable honey supers are on.",
      ];
}

const EMPTY: Omit<Disease, "id" | "is_default"> = {
  device_id: "", name: "", pathogen: "", type: "Parasitic", severity: "Moderate",
  symptoms: [], treatments: [], prevention: "", affected_castes: "", notes: "",
};

export default function BeeDiseasesPage({ isOpen, onClose, embedded = false }: { isOpen: boolean; onClose: () => void; embedded?: boolean }) {
  const deviceId = useDeviceId();
  const { language } = useLanguage();
  const { isFieldView } = useViewMode();
  const isSw = (language || "").toLowerCase().startsWith("sw");
  const [rows, setRows] = useState<Disease[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("All");
  const [sev, setSev] = useState("All");
  const [editing, setEditing] = useState<Disease | null>(null);
  const [draft, setDraft] = useState<typeof EMPTY>(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleteRecord, setDeleteRecord] = useState<Disease | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const toggleDiseaseStep = (key: string) => {
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("bee_diseases").select("*")
      .or(`device_id.eq.global,device_id.eq.${deviceId}`).order("severity").order("name");
    if (error) toast.error(error.message);
    setRows((data as Disease[]) || []);
    setLoading(false);
  }, [deviceId]);

  useEffect(() => { if (isOpen) load(); }, [isOpen, load]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter((r) => {
      const t = type === "All" || r.type === type;
      const s = sev === "All" || r.severity === sev;
      const m = !q || r.name.toLowerCase().includes(q) || r.pathogen.toLowerCase().includes(q) ||
        r.symptoms.some((x) => x.toLowerCase().includes(q));
      return t && s && m;
    });
  }, [rows, search, type, sev]);

  const startNew = () => { setEditing(null); setDraft(EMPTY); setShowForm(true); };
  const startEdit = (r: Disease) => {
    setEditing(r);
    setDraft({ device_id: r.device_id, name: r.name, pathogen: r.pathogen, type: r.type, severity: r.severity,
      symptoms: r.symptoms, treatments: r.treatments, prevention: r.prevention || "",
      affected_castes: r.affected_castes || "", notes: r.notes || "" });
    setShowForm(true);
  };

  const save = async () => {
    if (!draft.name || !draft.pathogen) { toast.error("Name + pathogen required"); return; }
    const payload = { ...draft, device_id: deviceId,
      symptoms: draft.symptoms.filter(Boolean), treatments: draft.treatments.filter(Boolean) };
    if (editing) {
      const { error } = await supabase.from("bee_diseases").update(payload).eq("id", editing.id);
      if (error) return toast.error(error.message);
      toast.success("Updated");
    } else {
      const { error } = await supabase.from("bee_diseases").insert(payload);
      if (error) return toast.error(error.message);
      toast.success("Added");
    }
    setShowForm(false); setEditing(null); load();
  };

  const confirmAsync = (msg: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(typeof window !== "undefined" ? window.confirm(msg) : true);
      }, 25);
    });
  };

  const remove = async (r: Disease) => {
    if (r.is_default && r.device_id === "global") { toast.error("Default rows can't be deleted"); return; }
    if (!await confirmAsync(`Delete "${r.name}"?`)) return;
    const { error } = await supabase.from("bee_diseases").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    toast.success("Deleted"); load();
  };

  const exportCSV = () => {
    const csv = toCSV(filtered.map((r) => ({
      name: r.name, pathogen: r.pathogen, type: r.type, severity: r.severity,
      symptoms: r.symptoms, treatments: r.treatments, prevention: r.prevention,
      affected_castes: r.affected_castes, notes: r.notes,
    })));
    downloadCSV(`bee-diseases-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    toast.success(`Exported ${filtered.length}`);
  };

  const importCSV = async (file: File) => {
    await yieldToNextPaint();
    const parsed = fromCSV(await file.text()).filter((p) => p.name && p.pathogen);
    if (!parsed.length) { toast.error("No valid rows"); return; }
    const payload = parsed.map((p) => ({
      device_id: deviceId,
      name: p.name, pathogen: p.pathogen, type: p.type || "Other", severity: p.severity || "Moderate",
      symptoms: (p.symptoms || "").split("|").map((s) => s.trim()).filter(Boolean),
      treatments: (p.treatments || "").split("|").map((s) => s.trim()).filter(Boolean),
      prevention: p.prevention || null, affected_castes: p.affected_castes || null, notes: p.notes || null,
    }));
    const { error } = await supabase.from("bee_diseases").insert(payload);
    if (error) return toast.error(error.message);
    toast.success(`Imported ${payload.length} diseases`);
    load();
  };

  const confirmDelete = async () => {
    if (!deleteRecord) return;
    const { error } = await supabase.from("bee_diseases").delete().eq("id", deleteRecord.id);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Disease record deleted");
      load();
    }
    setDeleteRecord(null);
  };

  if (!isOpen) return null;

  const content = (
    <div className="w-full space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/40">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-destructive/10 border border-destructive/20 flex items-center justify-center text-destructive shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-sans text-xl sm:text-2xl font-bold text-foreground">
              {isFieldView
                ? isSw
                  ? "Mwongozo wa Magonjwa & Wadudu wa Nyuki"
                  : "Bee Disease & Pest Field Playbooks"
                : "Bee Diseases (Editable)"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {isFieldView
                ? isSw
                  ? `Miongozo ${rows.length} · Muda wa hatua, orodha za ukaguzi na tahadhari za usalama`
                  : `${rows.length} field playbooks · Urgency windows, inspection checklists & safety guardrails`
                : `${rows.length} diseases · CRUD + CSV · per-device + global defaults`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={exportCSV} className="px-3 py-2 rounded-lg border border-border text-xs flex items-center gap-1.5 hover:bg-muted transition-colors"><Download className="w-3.5 h-3.5" />Export</button>
          <label className="px-3 py-2 rounded-lg border border-border text-xs flex items-center gap-1.5 cursor-pointer hover:bg-muted transition-colors"><Upload className="w-3.5 h-3.5" />Import
            <input type="file" accept=".csv" className="hidden" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) deferInputTask(() => startTransition(() => { void importCSV(file); }));
            }} />
          </label>
          <button onClick={startNew} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-500/40"><Plus className="w-4 h-4 text-white stroke-[2.5]" /><span className="text-white">New Disease</span></button>
          {!embedded && (
            <button onClick={onClose} className="w-9 h-9 rounded-lg border border-border flex items-center justify-center hover:bg-muted transition-colors"><X className="w-4 h-4" /></button>
          )}
        </div>
      </div>

              {/* Executive Quote • Timothy Nduva */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-gradient-to-r from-amber-500/10 via-emerald-500/10 to-transparent border border-amber-500/20 flex items-start sm:items-center gap-3">
        <Quote className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
        <p className="text-xs sm:text-sm font-medium text-foreground italic">
          “Bees are guardians of biodiversity, invisible partners in agriculture, and lifelines for human survival.”
          <span className="ml-2 font-bold text-emerald-600 dark:text-emerald-400 not-italic text-xs sm:text-xs tracking-wide">
            — Timothy Nduva, Founder, Chief AI Officer & CEO
          </span>
        </p>
      </div>

        <div className="space-y-2 mb-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search diseases, pathogens, symptoms..." className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-border bg-background" />
          </div>
          <div className="flex flex-wrap gap-1.5 items-center text-xs">
            <span className="text-muted-foreground">Type:</span>
            {["All", ...TYPES].map((t) => (
              <button key={t} onClick={() => setType(t)} className={`px-2 py-0.5 rounded-full border ${type === t ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{t}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 items-center text-xs">
            <span className="text-muted-foreground">Severity:</span>
            {["All", ...SEVERITIES].map((s) => (
              <button key={s} onClick={() => setSev(s)} className={`px-2 py-0.5 rounded-full border ${sev === s ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{s}</button>
            ))}
          </div>
        </div>

        {showForm && (
          <div className="mb-4 p-4 rounded-xl border border-primary/30 bg-primary/5 space-y-2">
            <h3 className="font-semibold text-sm">{editing ? "Edit" : "New"} disease</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <Field label="Name *"><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inp} /></Field>
              <Field label="Pathogen *"><input value={draft.pathogen} onChange={(e) => setDraft({ ...draft, pathogen: e.target.value })} className={inp} /></Field>
              <Field label="Type"><select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })} className={inp}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Severity"><select value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value })} className={inp}>{SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Affected castes"><input value={draft.affected_castes || ""} onChange={(e) => setDraft({ ...draft, affected_castes: e.target.value })} className={inp} /></Field>
              <Field label="Prevention"><input value={draft.prevention || ""} onChange={(e) => setDraft({ ...draft, prevention: e.target.value })} className={inp} /></Field>
            </div>
            <Field label="Symptoms (pipe `|` separated)"><textarea value={draft.symptoms.join("|")} onChange={(e) => setDraft({ ...draft, symptoms: e.target.value.split("|").map((s) => s.trim()) })} className={`${inp} min-h-[50px]`} /></Field>
            <Field label="Treatments (pipe `|` separated)"><textarea value={draft.treatments.join("|")} onChange={(e) => setDraft({ ...draft, treatments: e.target.value.split("|").map((s) => s.trim()) })} className={`${inp} min-h-[50px]`} /></Field>
            <Field label="Notes"><textarea value={draft.notes || ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className={`${inp} min-h-[40px]`} /></Field>
            <div className="flex gap-2 pt-1">
              <button onClick={save} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-md hover:shadow-lg transition-all border border-emerald-500/40"><Save className="w-4 h-4 text-white" /><span className="text-white">Save Disease</span></button>
              <button onClick={() => { setShowForm(false); setEditing(null); }} className="px-3 py-2 rounded-lg border border-border text-xs">Cancel</button>
            </div>
          </div>
        )}

        {loading ? <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-honey" /></div> :
        filtered.length === 0 ? <div className="text-center py-8 text-sm text-muted-foreground">No diseases match.</div> : (
          <div className="space-y-2">
            {filtered.map((r) => {
              const isExp = expanded === r.id;
              const urgencyBadge = getDiseaseUrgencyBadge(r.severity, isSw);
              const checklist = buildDiseaseInspectionChecklist(r, isSw);
              const doNotDo = buildDiseaseDoNotDo(r, isSw);
              const checkedCount = checklist.reduce(
                (acc, _, idx) => acc + (checkedSteps[`${r.id}:${idx}`] ? 1 : 0),
                0,
              );
              const progressPct = checklist.length > 0 ? Math.round((checkedCount / checklist.length) * 100) : 0;

              return (
                <div key={r.id} className="border border-border rounded-xl overflow-hidden bg-card">
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <button onClick={() => setExpanded(isExp ? null : r.id)} className="flex-1 flex flex-wrap items-center gap-2.5 text-left cursor-pointer">
                      <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border font-semibold shrink-0 ${urgencyBadge.className}`}>
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{urgencyBadge.label}</span>
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium shrink-0 ${SEV_COLOR[r.severity] || "border-border"}`}>{r.severity}</span>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-semibold text-foreground truncate">{r.name} {r.is_default && !isFieldView && <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">DEFAULT</span>}</h4>
                        <p className="text-xs text-muted-foreground truncate">{r.pathogen} · {r.type}</p>
                      </div>
                      {isExp ? <ChevronUp className="w-4 h-4 text-muted-foreground ml-auto shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground ml-auto shrink-0" />}
                    </button>
                    <div className="flex gap-1">
                      <button onClick={() => startEdit(r)} className="p-1.5 rounded hover:bg-muted cursor-pointer" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setDeleteRecord(r)} className="p-1.5 rounded hover:bg-destructive/10 text-destructive cursor-pointer" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>
                  {isExp && (
                    <div className="px-4 pb-4 border-t border-border pt-3 space-y-3 text-xs">
                      <div className="space-y-1.5">
                        {r.symptoms.length > 0 && <div><b className="text-foreground">{isSw ? "Dalili:" : "Symptoms:"}</b> <span className="text-muted-foreground">{r.symptoms.join(" · ")}</span></div>}
                        {r.treatments.length > 0 && <div><b className="text-foreground">{isSw ? "Hatua & Matibabu:" : "What to do / Treatments:"}</b> <span className="text-muted-foreground">{r.treatments.join(" · ")}</span></div>}
                        {r.prevention && <div><b className="text-foreground">{isSw ? "Kinga:" : "Prevention:"}</b> <span className="text-muted-foreground">{r.prevention}</span></div>}
                        {r.affected_castes && <div><b className="text-foreground">{isSw ? "Huathiri:" : "Affects:"}</b> <span className="text-muted-foreground">{r.affected_castes}</span></div>}
                        {r.notes && <div><b className="text-foreground">{isSw ? "Maelezo:" : "Notes:"}</b> <span className="text-muted-foreground">{r.notes}</span></div>}
                      </div>

                      {/* Interactive Physical Inspection Checklist */}
                      <div className="rounded-xl border border-border/80 bg-muted/25 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                            <ClipboardCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>{isSw ? "Orodha ya ukaguzi wa mzinga" : "Physical inspection checklist"}</span>
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${checkedCount === checklist.length ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" : "bg-background text-muted-foreground border-border"}`}>
                            {checkedCount}/{checklist.length} {isSw ? "zimekaguliwa" : "checked"}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${checkedCount === checklist.length ? "bg-emerald-500" : "bg-amber-500"}`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <ul className="space-y-1">
                          {checklist.map((item, idx) => {
                            const key = `${r.id}:${idx}`;
                            const checked = Boolean(checkedSteps[key]);
                            return (
                              <li key={key}>
                                <label
                                  htmlFor={`disease-chk-${key}`}
                                  className={`flex items-start gap-2 p-1 rounded-lg cursor-pointer select-none hover:bg-muted/60 transition-colors ${checked ? "text-muted-foreground line-through" : "text-foreground/90"}`}
                                >
                                  <input
                                    id={`disease-chk-${key}`}
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleDiseaseStep(key)}
                                    className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-emerald-600 cursor-pointer shrink-0"
                                  />
                                  <span className="leading-snug">{item}</span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      </div>

                      {/* Red Safety Guardrail Box: What NOT to do */}
                      <div className="rounded-xl border border-red-500/40 bg-red-50/80 dark:bg-red-950/35 p-3 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
                          <Ban className="w-3.5 h-3.5 shrink-0" />
                          <span>{isSw ? "Usifanye haya (Usalama)" : "What NOT to do"}</span>
                        </div>
                        <ul className="space-y-1">
                          {doNotDo.map((warning, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-2 text-xs text-red-900 dark:text-red-200 leading-relaxed"
                            >
                              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400 shrink-0" />
                              <span>{warning}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 p-3 rounded-lg border border-border bg-muted/30 text-xs text-muted-foreground">
          <b>CSV format:</b> name, pathogen, type, severity, symptoms, treatments, prevention, affected_castes, notes — symptoms/treatments use pipe `|` separator.
        </div>
    </div>
  );

  if (embedded) {
    return (
      <div className="w-full max-w-full space-y-4">
        {content}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-card border border-border/60 rounded-2xl w-full max-w-6xl shadow-2xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] my-auto">
        {content}
      </div>
      <AlertDialog open={!!deleteRecord} onOpenChange={(open) => !open && setDeleteRecord(null)}>
        <AlertDialogContent className="rounded-2xl border bg-background/95 backdrop-blur-md shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Disease Record?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove the record for "{deleteRecord?.name}"?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const inp = "w-full bg-background border border-border rounded-lg px-3 py-2 text-sm outline-none";
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="text-xs text-muted-foreground mb-1 block">{label}</label>{children}</div>;
}
