import React, { useState, useRef, useEffect } from "react";
import {
  Camera,
  Upload,
  Sparkles,
  Loader2,
  X,
  Volume2,
  VolumeX,
  Bug,
  ShieldAlert,
  Flower2,
  Droplets,
  Languages,
  Trash2,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { streamBeeGpt, type CebaLanguage } from "@/lib/beegpt-stream";
import { compressPhotoForCeba, speakCebaText, stopCebaSpeech } from "@/lib/ceba-image-utils";
import MarkdownRenderer from "./MarkdownRenderer";

export type PhotoTriageMode = "brood" | "pests" | "comb" | "bloom";

interface PhotoTriageViewProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
}

interface SavedPhotoScan {
  id: string;
  mode: PhotoTriageMode;
  lang: CebaLanguage;
  note: string;
  preview: string;
  report: string;
  createdAt: string;
}

const MODES: {
  id: PhotoTriageMode;
  icon: React.ComponentType<{ className?: string }>;
  en: { label: string; desc: string; prompt: string };
  sw: { label: string; desc: string; prompt: string };
}[] = [
  {
    id: "brood",
    icon: ShieldAlert,
    en: {
      label: "Brood & Disease Triage",
      desc: "Varroa, AFB/EFB Foulbrood, Chalkbrood, Sacbrood, queen cells & brood pattern",
      prompt:
        "Perform a clinical East African apiculture brood & disease photo triage on this image. Inspect for Varroa destructor mites, Deformed Wing Virus, American/European Foulbrood (AFB/EFB), Chalkbrood, Sacbrood, spotty brood pattern, or swarm/supersedure queen cells. Provide: (1) Severity callout, (2) Visual Findings table, (3) Likely Diagnosis & differential causes, and (4) a 4-step Zero-Chemical / IPM Field Action Checklist (respecting honey-flow miticide rules and >=12°C brood rules).",
    },
    sw: {
      label: "Magonjwa ya Mzinga & Mayai",
      desc: "Varroa, Foulbrood (AFB/EFB), Chalkbrood, malkia, na mpangilio wa mayai",
      prompt:
        "Fanya uchunguzi wa kitaalamu wa picha hii ya sega na mayai ya nyuki kwa mazingira ya Afrika Mashariki. Kagua dalili za Varroa, mabawa yaliyoharibika (DWV), Foulbrood (AFB/EFB), Chalkbrood, Sacbrood, mpangilio hafifu wa mayai, au seli za malkia. Toa kwa Kiswahili sanifu: (1) Muhtasari wa Hali/Hatari, (2) Jedwali la Dalili Zinazoonekana, (3) Uchunguzi na Sababu Zinazoweza Kuwa, na (4) Orodha ya Hatua 4 za Kuchukua Shambani (ukizingatia kuzuia dawa za kemikali wakati wa msimu wa asali).",
    },
  },
  {
    id: "pests",
    icon: Bug,
    en: {
      label: "Pests & Predators",
      desc: "Wax moth webbing, Small Hive Beetle (SHB), siafu ants, termites & honey badger",
      prompt:
        "Analyze this apiary/comb photo for East African hive pests and predators: Greater/Lesser Wax Moth (Galleria mellonella webbing/larvae), Small Hive Beetle (Aethina tumida larvae/slime), safari ants (siafu), termites (mchwa), or honey-badger (nyegere) damage. Give a severity verdict, visual evidence table, and a zero-chemical mechanical biosecurity action plan (grease leg moats, galvanized shields, comb hygiene).",
    },
    sw: {
      label: "Wadudu & Maadui (Siafu/Nondo)",
      desc: "Nondo wa nta, mende wa mzinga (SHB), siafu, mchwa na nyegere",
      prompt:
        "Chambua picha hii kutambua wadudu na maadui wa mizinga Afrika Mashariki: Nondo wa nta (wax moth), Mende wa mzinga (SHB), siafu, mchwa, au uharibifu wa nyegere. Toa kwa Kiswahili: muhtasari wa hatari, jedwali la ushahidi kwenye picha, na hatua za asili bila kemikali za kuwadhibiti mara moja (vikombe vya grisi/oil, bati laini la nyegere, usafi wa sega).",
    },
  },
  {
    id: "comb",
    icon: Droplets,
    en: {
      label: "Comb & Harvest Readiness",
      desc: "Capped honey %, moisture/fermentation risk & 50/50 ethical harvest check",
      prompt:
        "Evaluate this honeycomb photo for harvest readiness under KEBS / EAS 36 and BeeYield's 50/50 Ethical Harvest Rule. Estimate the percentage of capped honey cells (target >=75% capped before harvesting), flag any unripe/high-moisture risk (>18.5–20%), check for brood mixed in honey comb or smoke discoloration, and provide a clear Harvest / Wait verdict with step-by-step cold-extraction (<35°C) instructions.",
    },
    sw: {
      label: "Sega & Utayari wa Mavuno",
      desc: "Asilimia ya sega zilizofungwa (>=75%), unyevu wa asali na kanuni ya 50/50",
      prompt:
        "Tathmini picha hii ya sega la asali kuona kama iko tayari kuvunwa kulingana na viwango vya KEBS / EAS 36 na Kanuni ya BeeYield 50/50. Kadiria asilimia ya vyumba vilivyofungwa kwa nta (lengo >=75%), onya kama kuna hatari ya unyevu mwingi (>18.5–20%) au kuchanganya mayai na asali, kisha toa uamuzi wa Vuna / Subiri pamoja na hatua za kukamua kwa baridi (<35°C).",
    },
  },
  {
    id: "bloom",
    icon: Flower2,
    en: {
      label: "Bloom & Pollination Stage",
      desc: "Mango panicles (10–15% open), avocado, citrus, macadamia & spray timing",
      prompt:
        "Inspect this East African crop blossom/orchard photo (e.g., mango panicles, avocado, citrus, macadamia, coffee, sunflower, or cucurbits) for precision pollination timing. Identify the crop if visible, estimate bloom opening percentage (e.g., 10–15% ideal hive placement trigger), recommend calibrated strong hives/acre (frames-per-acre), and provide mandatory 48-hour bloom spray-safety guidance.",
    },
    sw: {
      label: "Maua & Muda wa Uchavushaji",
      desc: "Maua ya maembe (10–15%), parachichi, machungwa, makadamia na usalama wa dawa",
      prompt:
        "Kagua picha hii ya maua ya mazao ya Afrika Mashariki (maembe, parachichi, machungwa, makadamia, kahawa, alizeti au matikiti) kwa ajili ya uchavushaji sahihi. Tambua zao ikiwa linaonekana, kadiria asilimia ya maua yaliyofunguka (lengo 10–15% kuweka mizinga), pendekeza idadi ya mizinga yenye nguvu kwa ekari, na toa tahadhari ya kutopuliza dawa za wadudu wakati wa maua.",
    },
  },
];

function scansKey(userId: string) {
  return `beeyield_photo_triage_scans_${userId || "guest"}`;
}

function loadScans(userId: string): SavedPhotoScan[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(scansKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveScans(userId: string, list: SavedPhotoScan[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(scansKey(userId), JSON.stringify(list.slice(0, 12)));
  } catch {
    // ignore quota errors
  }
}

export default function PhotoTriageView({ isOpen = true, onClose, embedded = false }: PhotoTriageViewProps) {
  const { user, beeyieldUser } = useAuth();
  const userId = (beeyieldUser || user)?.id || "";

  const [lang, setLang] = useState<CebaLanguage>("en");
  const [mode, setMode] = useState<PhotoTriageMode>("brood");
  const [photo, setPhoto] = useState<{ dataUrl: string; mimeType: string; sizeKb: number } | null>(null);
  const [note, setNote] = useState("");
  const [report, setReport] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [history, setHistory] = useState<SavedPhotoScan[]>([]);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHistory(loadScans(userId));
    return () => stopCebaSpeech();
  }, [userId]);

  if (!isOpen && !embedded) return null;

  const activeMode = MODES.find((m) => m.id === mode) || MODES[0];

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(lang === "sw" ? "Tafadhali chagua picha halali." : "Please select a valid image file.");
      return;
    }
    try {
      const compressed = await compressPhotoForCeba(file, 1024, 0.82);
      setPhoto({ dataUrl: compressed.dataUrl, mimeType: compressed.mimeType, sizeKb: compressed.sizeKb });
      setReport("");
    } catch {
      toast.error(lang === "sw" ? "Imeshindikana kusoma picha." : "Failed to process image.");
    }
  };

  const runAnalysis = async () => {
    if (!photo || analyzing) return;
    setAnalyzing(true);
    setReport("");
    stopCebaSpeech();
    setSpeaking(false);

    const basePrompt = activeMode[lang].prompt;
    const fullPrompt = note.trim()
      ? `${basePrompt}\n\nFarmer Field Note: ${note.trim()}`
      : basePrompt;

    let finalReport = "";
    try {
      await streamBeeGpt(
        fullPrompt,
        (acc) => {
          finalReport = acc;
          setReport(acc);
        },
        {
          language: lang,
          imageBase64: photo.dataUrl,
          imageType: photo.mimeType,
        }
      );

      if (finalReport.trim()) {
        const entry: SavedPhotoScan = {
          id: `photo_${Date.now()}`,
          mode,
          lang,
          note: note.trim(),
          preview: photo.dataUrl,
          report: finalReport,
          createdAt: new Date().toISOString(),
        };
        const nextHistory = [entry, ...history].slice(0, 12);
        setHistory(nextHistory);
        saveScans(userId, nextHistory);
        toast.success(lang === "sw" ? "Uchambuzi wa picha umekamilika!" : "Photo triage complete!");
      }
    } catch (err: any) {
      toast.error(err?.message || (lang === "sw" ? "Uchambuzi umeshindikana." : "Photo analysis failed."));
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleSpeak = () => {
    if (speaking) {
      stopCebaSpeech();
      setSpeaking(false);
      return;
    }
    if (!report.trim()) return;
    const ok = speakCebaText(report, lang, () => setSpeaking(false));
    if (ok) setSpeaking(true);
  };

  const deleteScan = (id: string) => {
    const next = history.filter((h) => h.id !== id);
    setHistory(next);
    saveScans(userId, next);
  };

  const body = (
    <div className="flex flex-col h-full bg-background text-foreground overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Camera className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
              {lang === "sw" ? "Uchambuzi wa Picha za Mzinga (CEBA Vision)" : "CEBA AI Photo Triage & Comb Vision"}
            </h2>
            <p className="text-[11px] text-muted-foreground truncate">
              {lang === "sw"
                ? "Tambua magonjwa, wadudu (siafu/nondo), utayari wa asali, na hatua ya maua papo hapo"
                : "Instant East African brood disease, pest, comb harvest & crop bloom diagnosis"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-border bg-background p-0.5 text-[11px] font-semibold">
            <Languages className="w-3 h-3 text-amber-500 mx-1.5 hidden sm:inline" />
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-2 py-1 rounded-md ${lang === "en" ? "bg-amber-500 text-white" : "text-muted-foreground"}`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang("sw")}
              className={`px-2 py-1 rounded-md ${lang === "sw" ? "bg-emerald-600 text-white" : "text-muted-foreground"}`}
            >
              SW
            </button>
          </div>
          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
              aria-label="Close photo triage"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Capture + Mode Selector */}
          <div className="lg:col-span-5 space-y-4">
            {/* Diagnostic Mode Grid */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                {lang === "sw" ? "1. Chagua Aina ya Uchunguzi" : "1. Select Diagnostic Mode"}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {MODES.map((m) => {
                  const Icon = m.icon;
                  const active = m.id === mode;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      className={`text-left p-3 rounded-xl border transition-all ${
                        active
                          ? "border-amber-500 bg-amber-500/10 shadow-xs"
                          : "border-border bg-card hover:border-amber-500/40"
                      }`}
                    >
                      <Icon className={`w-4 h-4 mb-1.5 ${active ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`} />
                      <p className="text-xs font-bold text-foreground leading-tight">{m[lang].label}</p>
                      <p className="text-[10px] text-muted-foreground mt-1 line-clamp-2">{m[lang].desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Camera / Upload Box */}
            <div className="rounded-2xl border border-dashed border-border bg-card/60 p-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {lang === "sw" ? "2. Piga au Pakia Picha" : "2. Snap or Upload Field Photo"}
              </p>

              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFile} className="hidden" />
              <input ref={galleryInputRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />

              {photo ? (
                <div className="relative rounded-xl overflow-hidden border border-border bg-black/5">
                  <img src={photo.dataUrl} alt="Field scan preview" className="w-full max-h-60 object-cover" />
                  <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold">
                    {photo.sizeKb} KB · JPEG
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      setReport("");
                    }}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 text-white hover:bg-red-600 transition-colors"
                    aria-label="Remove image"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1.5 py-6 px-3 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-foreground transition-colors"
                  >
                    <Camera className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                    <span className="text-xs font-bold">{lang === "sw" ? "Piga Picha" : "Open Camera"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1.5 py-6 px-3 rounded-xl border border-border bg-background hover:bg-muted/60 text-foreground transition-colors"
                  >
                    <Upload className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold">{lang === "sw" ? "Chagua Picha" : "Upload Photo"}</span>
                  </button>
                </div>
              )}

              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  lang === "sw"
                    ? "Maelezo ya ziada (mf. Mzinga KIB-04, joto kali, maembe Makueni)..."
                    : "Optional note (e.g. Hive KIB-04, dryland heat, Makueni mango block)..."
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-amber-500"
              />

              <Button
                type="button"
                onClick={() => void runAnalysis()}
                disabled={!photo || analyzing}
                className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs py-2.5 shadow-sm"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {lang === "sw" ? "CEBA AI inachambua picha..." : "CEBA AI analyzing photo..."}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 mr-2" />
                    {lang === "sw" ? "Chambua Picha na CEBA AI" : "Run CEBA AI Photo Analysis"}
                  </>
                )}
              </Button>
            </div>

            {/* Recent Scans */}
            {history.length > 0 && (
              <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  {lang === "sw" ? `Uchambuzi wa Hivi Karibuni (${history.length})` : `Recent Scans (${history.length})`}
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setMode(item.mode);
                        setLang(item.lang);
                        setPhoto({ dataUrl: item.preview, mimeType: "image/jpeg", sizeKb: Math.round((item.preview.length * 0.75) / 1024) });
                        setNote(item.note);
                        setReport(item.report);
                      }}
                      className="flex items-center gap-2.5 p-2 rounded-xl border border-border/60 hover:bg-muted/50 cursor-pointer"
                    >
                      <img src={item.preview} alt="Saved scan" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {(MODES.find((m) => m.id === item.mode) || MODES[0])[item.lang].label}
                        </p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {new Date(item.createdAt).toLocaleString()} · {item.lang.toUpperCase()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteScan(item.id);
                        }}
                        className="p-1 text-muted-foreground hover:text-red-500"
                        aria-label="Delete scan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Diagnosis Output */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 min-h-[380px] flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-border/70">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <h3 className="text-sm font-bold">
                    {lang === "sw" ? "Ripoti ya Uchambuzi wa CEBA AI" : "CEBA AI Visual Triage Report"}
                  </h3>
                </div>
                {report && (
                  <button
                    type="button"
                    onClick={toggleSpeak}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border border-border hover:bg-muted transition-colors"
                  >
                    {speaking ? <VolumeX className="w-3.5 h-3.5 text-amber-500" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-600" />}
                    {speaking
                      ? lang === "sw"
                        ? "Simamisha"
                        : "Stop"
                      : lang === "sw"
                        ? "Sikiliza kwa Kiswahili"
                        : "Read Aloud"}
                  </button>
                )}
              </div>

              {report ? (
                <div className="flex-1 text-sm">
                  <MarkdownRenderer content={report} />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 text-muted-foreground">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <p className="text-sm font-bold text-foreground mb-1">
                    {lang === "sw" ? "Tayari Kuchambua Picha Yako" : "Ready for Multimodal Field Diagnosis"}
                  </p>
                  <p className="text-xs max-w-md leading-relaxed">
                    {lang === "sw"
                      ? "Chagua aina ya uchunguzi upande wa kushoto, piga picha ya sega, wadudu, au maua ya shamba, kisha bonyeza 'Chambua Picha' kupata mwongozo wa hatua kwa hatua."
                      : "Pick a diagnostic mode on the left, snap or upload a clear photo of brood comb, pests, capped honey, or orchard blossoms, and tap 'Run CEBA AI Photo Analysis'."}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (embedded) return body;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-6xl h-[92vh] rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
        {body}
      </div>
    </div>
  );
}
