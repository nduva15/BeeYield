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
  Crown,
  Microscope,
  Copy,
  Check,
  AlertTriangle,
  ScanEye,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { streamBeeGpt, type CebaLanguage } from "@/lib/beegpt-stream";
import {
  compressPhotoForCeba,
  speakCebaText,
  stopCebaSpeech,
  type CompressedPhoto,
} from "@/lib/ceba-image-utils";
import {
  runLocalBeeVisionInsectInference,
  type BeeVisionLocalInferenceResult,
} from "@/lib/beevision-insect-runtime";
import {
  computeHiveVisualBaseline,
  exportVisionGroundTruthJsonl,
  loadVisionGroundTruthQueue,
  saveVisionGroundTruthEntry,
  type VisionVerificationVerdict,
} from "@/lib/beevision-ground-truth";
import { pushCebaVisionNotification } from "@/services/cebaDailyBriefingService";
import MarkdownRenderer from "./MarkdownRenderer";

export type PhotoTriageMode = "brood" | "pests" | "farm_insects" | "queen" | "comb" | "bloom" | "pollen";

interface PhotoTriageViewProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  onTabChange?: (tab: string, message?: string, action?: string) => void;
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

interface ModeCopy {
  label: string;
  shortTag: string;
  desc: string;
  prompt: string;
  suggestions: string[];
}

const SCIENTIFIC_REPORT_SCHEMA_EN =
  "Structure your scientific report strictly with:\n" +
  "1. `> **Clinical Verdict & Visual Confidence:**` (High / Moderate / Low — explicitly state any diagnostic limits that require physical or lab confirmation).\n" +
  "2. **Visual Evidence Matrix** (Markdown table: `Observable Structure | Visual Finding | Scientific Interpretation | Confidence`).\n" +
  "3. **Differential Diagnosis & Biological Mechanism** (use exact Latin binomials, biological thresholds in °C / % / mm / days).\n" +
  "4. **Mandatory Field Confirmatory Tests** (e.g., alcohol wash >=2–3% Varroa threshold, matchstick ropiness test for AFB, refractometer <18.5% moisture).\n" +
  "5. **Prioritized IPM & Zero-Chemical Action Plan** (`Immediate 24h`, `7-Day Follow-Up`, `Prevention`, respecting honey-flow miticide bans and >=12°C brood rules).";

const SCIENTIFIC_REPORT_SCHEMA_SW =
  "Panga ripoti yako ya kisayansi kwa Kiswahili sanifu kama ifuatavyo:\n" +
  "1. `> **Uamuzi wa Kitaalamu & Kiwango cha Uhakika:**` (Juu / Wastani / Chini — taja wazi vipimo vya shambani vinavyohitajika kuthibitisha).\n" +
  "2. **Jedwali la Ushahidi wa Picha** (`Sehemu Inayoonekana | Dalili Kwenye Picha | Tafsiri ya Kisayansi | Uhakika`).\n" +
  "3. **Uchunguzi Tofautishi & Mekanismu ya Kibiolojia** (tumia majina ya kisayansi na vipimo sahihi vya °C, %, mm, siku).\n" +
  "4. **Vipimo vya Kuthibitisha Shambani** (mf. kipimo cha pombe cha Varroa >=2–3%, kipimo cha kijiti cha AFB, refractometer <18.5%).\n" +
  "5. **Mpango wa Hatua za Haraka (Bila Kemikali / IPM)** (`Ndani ya Saa 24`, `Baada ya Siku 7`, `Kinga ya Kudumu`).";

const MODES: {
  id: PhotoTriageMode;
  icon: React.ComponentType<{ className?: string }>;
  en: ModeCopy;
  sw: ModeCopy;
}[] = [
  {
    id: "brood",
    icon: ShieldAlert,
    en: {
      label: "Brood Pathology (WOAH)",
      shortTag: "AFB / EFB / Varroa",
      desc: "Paenibacillus larvae, Melissococcus plutonius, Chalkbrood, Sacbrood, Varroa & DWV",
      prompt:
        "Conduct a scientific WOAH-aligned honeybee brood pathology triage on this image. Evaluate capped brood uniformity (% solidity vs target >=85%), sunken/greasy/perforated cappings, larval posture/color, chalkbrood mummies (Ascosphaera apis), sacbrood fluid sacs, phoretic Varroa destructor mites, and Deformed Wing Virus (DWV).",
      suggestions: [
        "Differentiate AFB (Paenibacillus larvae) vs EFB vs Sacbrood from these cappings",
        "Estimate brood pattern solidity (%) and diagnose shotgun/spotty brood causes",
        "Screen adult workers & uncapped cells for phoretic Varroa destructor & DWV",
        "Check for chilled brood / Chalkbrood (Ascosphaera apis) after cool rains",
      ],
    },
    sw: {
      label: "Magonjwa ya Mayai (WOAH)",
      shortTag: "AFB / EFB / Varroa",
      desc: "Foulbrood (AFB/EFB), Chalkbrood, Sacbrood, Varroa na mabawa yaliyoharibika",
      prompt:
        "Fanya uchunguzi wa kisayansi wa magonjwa ya mayai na mabuu ya nyuki (kwa viwango vya WOAH) kwenye picha hii. Tathmini ushikamani wa mayai (% lengo >=85%), vifuniko vilivyodidimia au kutobolewa, rangi ya mabuu, Chalkbrood (Ascosphaera apis), Sacbrood, kupe wa Varroa destructor, na virusi vya mabawa (DWV).",
      suggestions: [
        "Tofautisha AFB (American Foulbrood), EFB na Sacbrood kutokana na vifuniko hivi",
        "Kadiria ushikamani wa mayai (%) na sababu za mayai kuwa na matundu mengi",
        "Kagua nyuki na seli wazi kuona dalili za Varroa destructor na DWV",
        "Angalia dalili za baridi ya mayai / Chalkbrood baada ya mvua za baridi",
      ],
    },
  },
  {
    id: "pests",
    icon: Bug,
    en: {
      label: "Entomology & Pests",
      shortTag: "SHB / Wax Moth / Siafu",
      desc: "Aethina tumida, Galleria mellonella, Dorylus siafu, termites, Braula & honey badger",
      prompt:
        "Perform an East African entomological pest & predator triage on this image. Screen for Small Hive Beetle (Aethina tumida adults, larvae, fermented slime), Greater/Lesser Wax Moth (Galleria mellonella silk galleries & dark frass), safari ants (Dorylus spp. / siafu), termites (Macrotermes), Braula coeca, or honey-badger (Mellivora capensis) structural damage.",
      suggestions: [
        "Identify whether this comb damage is Wax Moth (Galleria) or Small Hive Beetle (SHB)",
        "Assess risk of honey fermentation/slime from Aethina tumida larvae",
        "Recommend zero-chemical mechanical defenses for siafu, termites & honey badger",
        "Determine if this comb can be salvaged or must be rendered/frozen immediately",
      ],
    },
    sw: {
      label: "Wadudu & Maadui",
      shortTag: "SHB / Nondo / Siafu",
      desc: "Mende wa mzinga (SHB), nondo wa nta, siafu, mchwa na nyegere",
      prompt:
        "Fanya uchunguzi wa kisayansi wa wadudu na maadui wa mizinga Afrika Mashariki kwenye picha hii: Mende wa mzinga (Aethina tumida), Nondo wa nta (Galleria mellonella), siafu (Dorylus), mchwa, au uharibifu wa nyegere (Mellivora capensis).",
      suggestions: [
        "Tambua kama uharibifu huu ni wa Nondo wa nta (Wax Moth) au Mende wa mzinga (SHB)",
        "Tathmini hatari ya asali kuchacha kutokana na mabuu ya SHB",
        "Pendekeza ulinzi wa asili bila kemikali dhidi ya siafu, mchwa na nyegere",
        "Je, sega hili linaweza kuokolewa au linapaswa kuyeyushwa/kugandishwa mara moja?",
      ],
    },
  },
  {
    id: "farm_insects",
    icon: Bug,
    en: {
      label: "Farm & Orchard Insects (15-Class)",
      shortTag: "Crop Pests vs Bees",
      desc: "Fruit Flies, Fall Armyworm, Aphids, Thrips, Spider Mites, Stink Bugs & Pollinator-Safe IPM",
      prompt:
        "Perform a 15-class agricultural insect & orchard pest visual classification aligned with the Farm Insect Detection transfer-learning taxonomy (tarundalal/dangerous-insects-dataset): Africanized/Honey Bees (BENEFICIAL POLLINATOR — PROTECT), Aphids, Armyworms, Brown Marmorated Stink Bugs, Cabbage Loopers, Citrus Canker, Colorado Potato Beetles, Corn Borers, Corn Earworms, Fall Armyworms (Spodoptera frugiperda), Fruit Flies (including East African Mango Fruit Fly Bactrocera dorsalis), Spider Mites, Thrips, Tomato Hornworms, and Western Corn Rootworms. Clearly state whether the insect is a HARMFUL CROP PEST or a BENEFICIAL POLLINATOR, and provide pollinator-safe East African IPM controls (pheromone traps, Bt, neem after 18:30) that NEVER harm honeybees during bloom.",
      suggestions: [
        "Classify this farm insect (15-class taxonomy) and confirm if it is a pest or beneficial pollinator",
        "Check for Mango Fruit Fly (Bactrocera dorsalis) & recommend bee-safe pheromone trap IPM",
        "Diagnose Fall Armyworm / Aphids / Thrips / Spider Mites with zero-bee-harm spray timing",
        "Verify if this is an East African honeybee (A. m. scutellata) vs wasp/pest before spraying",
      ],
    },
    sw: {
      label: "Wadudu wa Shamba (Aina 15)",
      shortTag: "Wadudu vs Nyuki",
      desc: "Nzi wa maembe, viwavi jeshi, vidukari, thrips, utitiri na udhibiti salama kwa nyuki",
      prompt:
        "Fanya utambuzi wa kisayansi wa mdudu huyu wa shamba kulingana na aina 15 za Farm Insect Detection (Nyuki wa asali [MCHAVUSHAJI — LINDA], Vidukari/Aphids, Viwavi jeshi/Fall Armyworms, Nzi wa matunda/Maembe [Bactrocera dorsalis], Thrips, Utitiri/Spider Mites, Stink Bugs, Cabbage Loopers, Corn Borers, Corn Earworms, Tomato Hornworms, Citrus Canker, Colorado Potato Beetles, Western Corn Rootworms). Eleza wazi kama ni MDUDU MHARIBIFU au MCHAVUSHAJI MUHIMU, kisha toa mbinu za IPM zilizo salama kwa nyuki (mitego ya pheromone, Bt, mwarobaini baada ya saa 12:30 jioni) bila kupuliza sumu mchana.",
      suggestions: [
        "Tambua mdudu huyu wa shamba (aina 15) na thibitisha kama ni mharibifu au mchavushaji",
        "Kagua Nzi wa Maembe (Fruit Fly) na pendekeza mitego ya pheromone salama kwa nyuki",
        "Tambua Viwavi Jeshi / Vidukari / Thrips / Utitiri na muda salama wa kudhibiti bila kuua nyuki",
        "Thibitisha kama huyu ni nyuki wa asali (A. m. scutellata) au nyigu/mdudu kabla ya kupuliza dawa",
      ],
    },
  },
  {
    id: "queen",
    icon: Crown,
    en: {
      label: "Queen & Colony Biology",
      shortTag: "Queen Cells / Subspecies",
      desc: "Queen spotting, swarm vs supersedure cells, laying workers & A. m. scutellata cues",
      prompt:
        "Analyze this frame/colony photo for queen biology and reproductive state. Check for queen presence/retinue, differentiate swarm cells (bottom-bar peanut cups) vs emergency/supersedure cells (mid-comb), detect laying worker signs (multiple eggs per cell or domed bullet drone brood in worker cells), and note East African subspecies morphological cues (A. m. scutellata vs monticola/litorea).",
      suggestions: [
        "Differentiate swarm queen cells vs supersedure/emergency cells on this frame",
        "Check for laying-worker signs (multiple eggs / bullet drone brood) vs fertile queen",
        "Help locate the queen and evaluate colony population & frames-per-acre strength",
        "Assess whether this colony is preparing to swarm or abscond in East African heat",
      ],
    },
    sw: {
      label: "Biolojia ya Malkia & Kundi",
      shortTag: "Seli za Malkia",
      desc: "Kumtambua malkia, seli za kuhama vs kubadilisha malkia, na nguvu ya kundi",
      prompt:
        "Chambua picha hii ya fremu/nyuki kuangalia hali ya malkia na uzazi wa kundi. Tofautisha seli za malkia za kugawanyika (swarm cells) na za dharura (supersedure/emergency), kagua dalili za nyuki wafanyakazi kutaga mayai (laying workers), na kadiria nguvu ya kundi (fremu za nyuki).",
      suggestions: [
        "Tofautisha seli za malkia za kugawanyika (swarm) na seli za dharura (supersedure)",
        "Kagua dalili za laying workers (mayai mengi kwenye seli moja / seli za dume)",
        "Nisaidie kumtambua malkia na kukadiria nguvu ya kundi kwa uchavushaji",
        "Je, kundi hili lina dalili za kutaka kugawanyika au kuhama (absconding)?",
      ],
    },
  },
  {
    id: "comb",
    icon: Droplets,
    en: {
      label: "Comb & EAS 36 Honey",
      shortTag: "Capping % / Moisture",
      desc: "Capped-cell ratio (>=75%), fermentation risk, comb age & 50/50 ethical harvest",
      prompt:
        "Perform a quantitative honeycomb & harvest-readiness assessment under East African Standard EAS 36 / KEBS and BeeYield's 50/50 Ethical Harvest Rule. Estimate % capped honey cells (target >=75–80%), evaluate moisture/fermentation risk (target 16.5–18.5%, max <=20%), assess comb age/darkening for wax rotation, check for brood contamination, and verify cold-extraction (<35°C) readiness.",
      suggestions: [
        "Estimate % capped honey cells and give a Harvest vs Wait verdict (EAS 36)",
        "Check if comb darkness/cocoon buildup means it is time to rotate out old brood comb",
        "Evaluate honey + beebread reserves for surviving Kiangazi dry dearth (50/50 rule)",
        "Check for smoke discoloration, wax defects, or unripe high-moisture nectar cells",
      ],
    },
    sw: {
      label: "Sega & Ubora wa Asali (EAS 36)",
      shortTag: "% Kufungwa / Unyevu",
      desc: "Asilimia ya vyumba vilivyofungwa (>=75%), unyevu, umri wa sega na kanuni ya 50/50",
      prompt:
        "Fanya tathmini ya kisayansi ya sega la asali kwa viwango vya KEBS / EAS 36 na Kanuni ya BeeYield 50/50. Kadiria asilimia ya vyumba vilivyofungwa kwa nta (lengo >=75–80%), hatari ya unyevu/kuchacha (>18.5–20%), umri wa sega kwa kubadilisha nta, na utayari wa kukamua kwa baridi (<35°C).",
      suggestions: [
        "Kadiria asilimia (%) ya sega lililofungwa na toa uamuzi wa Vuna au Subiri (EAS 36)",
        "Angalia kama rangi nyeusi ya sega inaonyesha muda wa kubadilisha sega kuukuu",
        "Tathmini akiba ya asali na chavua (beebread) kuhimili kiangazi (kanuni ya 50/50)",
        "Kagua dalili za moshi mwingi au nekta mbichi yenye unyevu mwingi",
      ],
    },
  },
  {
    id: "bloom",
    icon: Flower2,
    en: {
      label: "Floral Phenology & Crops",
      shortTag: "Anthesis % / Hives/Acre",
      desc: "Mango panicles, avocado Type A/B, macadamia, coffee, citrus & 48h spray safety",
      prompt:
        "Conduct a precision pollination & floral phenology assessment on this crop blossom photo. Identify the crop species if visible (e.g., Mangifera indica, Persea americana, Macadamia, Coffea arabica, Citrus, Helianthus annuus, Cucurbitaceae), estimate anthesis opening % (10–15% ideal hive placement trigger), calculate recommended strong hives/acre (frames-per-acre), and state the mandatory 48-hour bloom spray-safety protocol.",
      suggestions: [
        "Estimate mango panicle anthesis (%) and confirm exact hive placement day",
        "Assess avocado bloom stage (Type A/B synchrony) and hives/acre stocking rate",
        "Evaluate flower health, heat/drought abortion risk & competing orchard weeds",
        "Generate a 48-hour bloom spray-safety & Bee Flight Hours coordination plan",
      ],
    },
    sw: {
      label: "Maua & Sayansi ya Uchavushaji",
      shortTag: "% Maua / Mizinga/Ekari",
      desc: "Maua ya maembe, parachichi, makadamia, kahawa, machungwa na tahadhari ya dawa",
      prompt:
        "Fanya tathmini ya kisayansi ya hatua ya maua (floral phenology) kwa uchavushaji sahihi. Tambua zao ikiwa linaonekana (maembe, parachichi, makadamia, kahawa, machungwa, alizeti au matikiti), kadiria asilimia ya maua yaliyofunguka (lengo 10–15% kuweka mizinga), pendekeza mizinga yenye nguvu kwa ekari, na eleza kanuni ya masaa 48 ya kutopuliza dawa.",
      suggestions: [
        "Kadiria asilimia (%) ya maua ya maembe yaliyofunguka na siku sahihi ya kuweka mizinga",
        "Tathmini maua ya parachichi (Type A/B) na idadi ya mizinga kwa ekari",
        "Angalia afya ya maua, hatari ya joto/ukame, na magugu yanayoshindana na zao",
        "Andaa mpango wa masaa 48 ya usalama wa dawa na saa bora za nyuki kuruka",
      ],
    },
  },
  {
    id: "pollen",
    icon: Microscope,
    en: {
      label: "Pollen & Forage Palynology",
      shortTag: "Botanical Source / Protein",
      desc: "Corbicular pollen color spectrum, East African flora families & colony nutrition",
      prompt:
        "Perform an East African palynological visual screening of the pollen pellets (corbicular loads) or stored beebread cells in this image. Classify observed pollen color bands, map them to plausible East African botanical families (e.g., Acacia/Fabaceae pale yellow-cream, Croton olive-yellow, Asteraceae/Sunflower bright orange-gold, Eucalyptus cream-grey, Zea mays pale yellow), score polyfloral protein diversity, and advise on dearth nutrition or Panda Miti forage planting.",
      suggestions: [
        "Map these pollen/beebread colors to likely East African botanical families",
        "Score polyfloral protein diversity (monoculture stress vs balanced diet)",
        "Check if stored beebread is sufficient for brood rearing or needs supplementation",
        "Recommend native East African bee trees (Acacia, Croton, Grevillea, Melia) to fill forage gaps",
      ],
    },
    sw: {
      label: "Chavua & Lishe ya Nyuki",
      shortTag: "Chanzo cha Mimea",
      desc: "Rangi za chavua (beebread), familia za mimea Afrika Mashariki na lishe ya kundi",
      prompt:
        "Fanya uchunguzi wa kisayansi wa rangi za chavua (pollen / beebread) kwenye picha hii kwa mazingira ya Afrika Mashariki. Oanisha rangi za chavua na mimea inayowezekana (Acacia, Croton, Alizeti, Eucalyptus, Mahindi), kadiria utofauti wa protini kwa kundi, na pendekeza lishe au upandaji wa miti ya asili (Panda Miti).",
      suggestions: [
        "Oanisha rangi hizi za chavua/beebread na mimea ya Afrika Mashariki inayowezekana",
        "Tathmini utofauti wa protini (lishe ya mmea mmoja vs mchanganyiko bora)",
        "Je, akiba hii ya chavua inatosha kulea mayai au nyuki wanahitaji msaada?",
        "Pendekeza miti ya asili ya nyuki (Acacia, Croton, Grevillea, Melia) kujaza pengo la malisho",
      ],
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
    localStorage.setItem(scansKey(userId), JSON.stringify(list.slice(0, 15)));
  } catch {
    // ignore quota errors
  }
}

export default function PhotoTriageView({ isOpen = true, onClose, embedded = false, onTabChange }: PhotoTriageViewProps) {
  const { user, beeyieldUser } = useAuth();
  const userId = (beeyieldUser || user)?.id || "";

  const [lang, setLang] = useState<CebaLanguage>("en");
  const [mode, setMode] = useState<PhotoTriageMode>("brood");
  const [photo, setPhoto] = useState<CompressedPhoto | null>(null);
  const [note, setNote] = useState("");
  const [hiveType, setHiveType] = useState<"Langstroth" | "KTBH" | "Kenyan Log" | "Orchard / Crop">("Langstroth");
  const [ambientTemp, setAmbientTemp] = useState("");
  const [county, setCounty] = useState("");
  const [supersOn, setSupersOn] = useState(true);
  const [miteCount300, setMiteCount300] = useState("");
  const [report, setReport] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<SavedPhotoScan[]>([]);
  const [localInsectResult, setLocalInsectResult] = useState<BeeVisionLocalInferenceResult | null>(null);
  const [activeScanId, setActiveScanId] = useState<string>("");
  const [verifiedVerdict, setVerifiedVerdict] = useState<VisionVerificationVerdict | null>(null);
  const [gtQueueCount, setGtQueueCount] = useState<number>(0);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHistory(loadScans(userId));
    setGtQueueCount(loadVisionGroundTruthQueue(userId).length);
    return () => stopCebaSpeech();
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (!photo || mode !== "farm_insects") {
      setLocalInsectResult(null);
      return;
    }
    void runLocalBeeVisionInsectInference(photo.dataUrl).then((res) => {
      if (!cancelled) setLocalInsectResult(res);
    });
    return () => {
      cancelled = true;
    };
  }, [photo, mode]);

  if (!isOpen && !embedded) return null;

  const activeMode = MODES.find((m) => m.id === mode) || MODES[0];
  const activeCopy = activeMode[lang];

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error(lang === "sw" ? "Tafadhali chagua picha halali." : "Please select a valid image file.");
      return;
    }
    try {
      const compressed = await compressPhotoForCeba(file, 1024, 0.84);
      setPhoto(compressed);
      setReport("");
    } catch {
      toast.error(lang === "sw" ? "Imeshindikana kusoma picha." : "Failed to process image.");
    }
  };

  const runAnalysis = async (customFocus?: string) => {
    if (!photo || analyzing) return;
    setAnalyzing(true);
    setReport("");
    stopCebaSpeech();
    setSpeaking(false);

    const schema = lang === "sw" ? SCIENTIFIC_REPORT_SCHEMA_SW : SCIENTIFIC_REPORT_SCHEMA_EN;
    const focusText = (customFocus || note).trim();
    const fieldMeta = [
      `System/Subject: ${hiveType}`,
      `Honey Supers On (Flow Safety Lock): ${supersOn ? "YES — STRICT ZERO-SYNTHETIC-MITICIDE RULE APPLIES" : "NO — Off-flow organic/registered IPM permitted"}`,
      ambientTemp.trim() ? `Ambient Temp: ${ambientTemp.trim()}°C` : null,
      county.trim() ? `East African County/Region: ${county.trim()}` : null,
      `Optical Quality Gate: ${photo.optical.verdict} (Sharpness ${photo.optical.sharpnessScore}/100, Luminance ${photo.optical.brightnessScore}/100, ${photo.width}x${photo.height}px)`,
      varroaPct !== null
        ? `Confirmed 300-Bee Varroa Wash: ${parsedMites} mites / 300 bees (${varroaPct}% — ${varroaVerdict?.label})`
        : null,
      localInsectResult && localInsectResult.topPredictions.length > 0
        ? `On-Device 15-Class Classifier Top-3 (${localInsectResult.version}): ` +
          localInsectResult.topPredictions
            .map((p) => `${p.label} (${Math.round(p.probability * 100)}%)`)
            .join(", ")
        : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const fullPrompt = [
      activeCopy.prompt,
      focusText ? `\nSpecific Clinical Question / Field Note: ${focusText}` : "",
      `\nField Metadata: ${fieldMeta}`,
      `\n${schema}`,
    ]
      .filter(Boolean)
      .join("\n");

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
        const scanId = `photo_${Date.now()}`;
        const entry: SavedPhotoScan = {
          id: scanId,
          mode,
          lang,
          note: focusText,
          preview: photo.dataUrl,
          report: finalReport,
          createdAt: new Date().toISOString(),
        };
        setActiveScanId(scanId);
        setVerifiedVerdict(null);
        const nextHistory = [entry, ...history].slice(0, 15);
        setHistory(nextHistory);
        saveScans(userId, nextHistory);

        // High-precision alert gate (>=87%): push notification if local classifier flags high-conf pest
        const topPred = localInsectResult?.topPredictions?.[0];
        if (userId && topPred && !topPred.isPollinator && topPred.probability >= 0.87) {
          pushCebaVisionNotification(userId, {
            hiveLabel: county.trim() || hiveType,
            modeLabel: activeCopy.label,
            headline: `High-precision detection: ${topPred.label}`,
            confidencePct: topPred.probability * 100,
            severity: "warning",
          });
        }
        toast.success(lang === "sw" ? "Uchambuzi wa BeeVision umekamilika!" : "BeeVision scientific analysis complete!");
      }
    } catch (err: any) {
      toast.error(err?.message || (lang === "sw" ? "Uchambuzi umeshindikana." : "BeeVision analysis failed."));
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

  const copyReport = async () => {
    if (!report.trim()) return;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      toast.success(lang === "sw" ? "Ripoti imenakiliwa" : "Scientific report copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(lang === "sw" ? "Imeshindikana kunakili" : "Could not copy report");
    }
  };

  const downloadReport = () => {
    if (!report.trim()) return;
    const header = [
      `# BeeYield BeeVision — Scientific Apiculture Report`,
      `- **Generated:** ${new Date().toISOString()}`,
      `- **Diagnostic Mode:** ${activeCopy.label}`,
      `- **System / Subject:** ${hiveType}`,
      `- **Honey-Flow Safety Lock (Supers On):** ${supersOn ? "YES (Zero-Synthetic-Miticide)" : "NO (Off-Flow)"}`,
      ambientTemp.trim() ? `- **Ambient Temp:** ${ambientTemp.trim()}°C` : null,
      county.trim() ? `- **County / Region:** ${county.trim()}` : null,
      photo
        ? `- **Optical Quality Gate:** ${photo.optical.verdict} (Sharpness ${photo.optical.sharpnessScore}/100, Luminance ${photo.optical.brightnessScore}/100, ${photo.width}x${photo.height}px)`
        : null,
      "",
      "---",
      "",
      report,
    ]
      .filter((l) => l !== null)
      .join("\n");
    const blob = new Blob([header], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `beeyield-beevision-${mode}-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(lang === "sw" ? "Ripoti ya kisayansi imepakuliwa (.md)" : "Scientific report downloaded (.md)");
  };

  const parsedMites = miteCount300.trim() !== "" && !Number.isNaN(Number(miteCount300)) ? Math.max(0, Number(miteCount300)) : null;
  const varroaPct = parsedMites !== null ? Number(((parsedMites / 300) * 100).toFixed(2)) : null;
  const varroaVerdict =
    varroaPct === null
      ? null
      : varroaPct >= 3.0
        ? { label: "CRITICAL (>=3.0% — Immediate IPM Required)", tone: "text-red-600 dark:text-red-400" }
        : varroaPct >= 2.0
          ? { label: "WARNING (2.0–2.9% — Economic Threshold Reached)", tone: "text-amber-600 dark:text-amber-400" }
          : { label: "LOW (<2.0% — Below Action Threshold)", tone: "text-emerald-600 dark:text-emerald-400" };

  const openReportInCeba = () => {
    if (!report.trim() || !onTabChange) return;
    const followUpPrompt = [
      `I just completed a BeeVision (${activeCopy.label}) scientific photo triage and need your hands-on help executing the recommended field protocol:`,
      `- System/Subject: ${hiveType} | Honey Supers On: ${supersOn ? "YES (Zero-Synthetic-Miticide)" : "NO"}`,
      county.trim() ? `- County/Region: ${county.trim()}` : null,
      varroaPct !== null ? `- Physical 300-Bee Varroa Wash: ${parsedMites} mites / 300 bees (${varroaPct}%)` : null,
      ``,
      `BeeVision Report Summary:`,
      report.slice(0, 1400),
      ``,
      `Please walk me through Step 1 right now, cross-check against my hive's recent BeeSound acoustic scans & inspections, and help me log any needed task or inspection.`,
    ]
      .filter(Boolean)
      .join("\n");
    onTabChange("assistant", followUpPrompt, "beevision-followup");
  };

  const handleVerifyScan = (verdict: VisionVerificationVerdict) => {
    if (!photo) return;
    const scanId = activeScanId || `photo_${Date.now()}`;
    const hiveLbl = county.trim() ? `${hiveType} (${county.trim()})` : hiveType;
    const headline =
      localInsectResult?.topPredictions?.[0]?.label ||
      report.split("\n").find((l) => l.trim().length > 10)?.slice(0, 110) ||
      activeCopy.label;
    const updated = saveVisionGroundTruthEntry(userId, {
      scanId,
      hiveLabel: hiveLbl,
      hiveType,
      county: county.trim() || "Unspecified",
      mode,
      opticalVerdict: photo.optical.verdict,
      sharpnessScore: photo.optical.sharpnessScore,
      aiHeadline: headline,
      verdict,
    });
    setVerifiedVerdict(verdict);
    setGtQueueCount(updated.length);

    if (userId && verdict === "confirmed" && (mode === "brood" || mode === "pests" || mode === "farm_insects")) {
      pushCebaVisionNotification(userId, {
        hiveLabel: hiveLbl,
        modeLabel: activeCopy.label,
        headline: `Verified field finding: ${headline}`,
        severity: mode === "brood" ? "critical" : "warning",
      });
    }
    toast.success(
      lang === "sw"
        ? "Uthibitisho umehifadhiwa kwa mafunzo ya AI ya mizinga ya ndani."
        : "Ground-truth verification saved to active-learning queue."
    );
  };

  const handleExportGroundTruth = () => {
    const jsonl = exportVisionGroundTruthJsonl(userId);
    if (!jsonl.trim()) {
      toast.error(lang === "sw" ? "Hakuna rekodi za uthibitisho bado." : "No verified ground-truth scans yet.");
      return;
    }
    const blob = new Blob([jsonl], { type: "application/x-ndjson;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `beevision_ground_truth_${new Date().toISOString().slice(0, 10)}.jsonl`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(lang === "sw" ? "Faili ya JSONL imepakuliwa." : "Exported JSONL active-learning dataset.");
  };

  const hiveBaseline = computeHiveVisualBaseline(
    userId,
    county.trim() ? `${hiveType} (${county.trim()})` : hiveType
  );

  const deleteScan = (id: string) => {
    const next = history.filter((h) => h.id !== id);
    setHistory(next);
    saveScans(userId, next);
  };

  const opticalBadgeTone =
    photo?.optical.verdict === "Optimal"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
      : photo?.optical.verdict === "Fair"
        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
        : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30";

  const body = (
    <div className="flex flex-col h-full bg-background text-foreground overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-b border-border bg-card/85 backdrop-blur-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <ScanEye className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                {lang === "sw" ? "BeeVision — Uchambuzi wa Kisayansi wa Picha" : "BeeVision — Scientific Apiculture Vision"}
              </h2>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                WOAH + EAS 36
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {lang === "sw"
                ? "Kipimo cha ubora wa picha, uchunguzi wa magonjwa, wadudu, malkia, asali, maua na chavua"
                : "On-device optical quality gate + differential pathology, entomology, queen, honey & floral analysis"}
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
              aria-label="Close BeeVision"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: 6 Scientific Modes + Capture + Optical Gate */}
          <div className="lg:col-span-5 space-y-4">
            {/* 6 Scientific Diagnostic Modes */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                {lang === "sw" ? "1. Chagua Moduli ya Kisayansi (7)" : "1. Select Scientific Diagnostic Module (7)"}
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
                      className={`text-left p-2.5 rounded-xl border transition-all ${
                        active
                          ? "border-amber-500 bg-amber-500/10 shadow-xs"
                          : "border-border bg-card hover:border-amber-500/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <Icon className={`w-4 h-4 ${active ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`} />
                        <span className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground truncate">
                          {m[lang].shortTag}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-foreground leading-tight">{m[lang].label}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-2">{m[lang].desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Camera / Upload + On-Device Optical Quality Gate */}
            <div className="rounded-2xl border border-dashed border-border bg-card/60 p-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {lang === "sw" ? "2. Piga au Pakia Picha + Kipimo cha Ubora" : "2. Capture / Upload + Optical Quality Gate"}
              </p>

              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFile} className="hidden" />
              <input ref={galleryInputRef} type="file" accept="image/*" onChange={handleFile} className="hidden" />

              {photo ? (
                <div className="space-y-2.5">
                  <div className="relative rounded-xl overflow-hidden border border-border bg-black/5">
                    <img src={photo.dataUrl} alt="BeeVision field scan" className="w-full max-h-56 object-cover" />
                    <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-semibold">
                      {photo.width}×{photo.height}px · {photo.sizeKb} KB
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPhoto(null);
                        setReport("");
                      }}
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-red-600 transition-colors"
                      aria-label="Remove image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* On-device Laplacian Sharpness & Luminance Telemetry Strip */}
                  <div className={`rounded-xl border p-2.5 text-[11px] space-y-1.5 ${opticalBadgeTone}`}>
                    <div className="flex items-center justify-between font-bold">
                      <span className="inline-flex items-center gap-1">
                        {photo.optical.verdict === "Blurry / Low-Light" ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Optical Gate: {photo.optical.verdict}
                      </span>
                      <span>
                        Sharp {photo.optical.sharpnessScore} · Light {photo.optical.brightnessScore} · Contrast {photo.optical.contrastScore}
                      </span>
                    </div>
                    <p className="text-[10px] opacity-90">
                      {lang === "sw" ? photo.optical.guidanceSw : photo.optical.guidanceEn}
                    </p>
                  </div>

                  {/* On-Device 15-Class Farm Insect Classifier Result */}
                  {localInsectResult && localInsectResult.topPredictions.length > 0 && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-emerald-700 dark:text-emerald-300">
                          {lang === "sw"
                            ? "Utambuzi wa Papo Hapo (Aina 15 · Kifaa Chako)"
                            : "On-Device 15-Class Insect Screening"}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {localInsectResult.inferenceMs} ms · Top-3 CV {Math.round(localInsectResult.benchmark.top3Accuracy * 100)}%
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {localInsectResult.topPredictions.map((pred, idx) => (
                          <div key={pred.label} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-foreground truncate">
                                {idx + 1}. {pred.label}
                                {pred.isPollinator && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                                    {lang === "sw" ? "LINDA NYUKI" : "POLLINATOR"}
                                  </span>
                                )}
                              </span>
                              <span className="font-bold text-amber-600 dark:text-amber-400">
                                {Math.round(pred.probability * 100)}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pred.isPollinator ? "bg-emerald-500" : "bg-amber-500"}`}
                                style={{ width: `${Math.max(4, Math.round(pred.probability * 100))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-snug pt-1 border-t border-border/50">
                        <strong className="text-foreground">
                          {lang === "sw" ? localInsectResult.topPredictions[0].roleSw : localInsectResult.topPredictions[0].role}:
                        </strong>{" "}
                        {lang === "sw" ? localInsectResult.topPredictions[0].ipmSw : localInsectResult.topPredictions[0].ipmEn}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1.5 py-5 px-3 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-foreground transition-colors"
                  >
                    <Camera className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                    <span className="text-xs font-bold">{lang === "sw" ? "Piga Picha" : "Open Camera"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1.5 py-5 px-3 rounded-xl border border-border bg-background hover:bg-muted/60 text-foreground transition-colors"
                  >
                    <Upload className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold">{lang === "sw" ? "Chagua Picha" : "Upload Photo"}</span>
                  </button>
                </div>
              )}

              {/* Scientific Field Metadata Row */}
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={hiveType}
                  onChange={(e) => setHiveType(e.target.value as any)}
                  className="rounded-lg border border-border bg-background px-2 py-1.5 text-[11px] outline-none focus:border-amber-500"
                  aria-label="Hive or subject type"
                >
                  <option value="Langstroth">Langstroth</option>
                  <option value="KTBH">KTBH</option>
                  <option value="Kenyan Log">Kenyan Log</option>
                  <option value="Orchard / Crop">Orchard / Crop</option>
                </select>
                <input
                  value={ambientTemp}
                  onChange={(e) => setAmbientTemp(e.target.value)}
                  placeholder={lang === "sw" ? "Joto °C" : "Temp °C"}
                  className="rounded-lg border border-border bg-background px-2 py-1.5 text-[11px] outline-none focus:border-amber-500"
                />
                <input
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                  placeholder={lang === "sw" ? "Kaunti (Makueni)" : "County (Makueni)"}
                  className="rounded-lg border border-border bg-background px-2 py-1.5 text-[11px] outline-none focus:border-amber-500"
                />
              </div>

              {/* Interactive COLOSS BEEBOOK 300-Bee Varroa Mite Wash Calculator */}
              <div className="rounded-xl border border-border/70 bg-muted/20 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-foreground">
                    {lang === "sw" ? "Kipimo cha Varroa (Nyuki 300 — COLOSS)" : "COLOSS 300-Bee Varroa Wash Calculator"}
                  </span>
                  <span className="text-[10px] text-muted-foreground font-mono">Threshold ≥2–3%</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="300"
                    value={miteCount300}
                    onChange={(e) => setMiteCount300(e.target.value)}
                    placeholder={lang === "sw" ? "Idadi ya kupe (mf. 6)" : "Mites counted (e.g. 6)"}
                    className="w-36 rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-mono outline-none focus:border-amber-500"
                  />
                  {varroaPct !== null && varroaVerdict ? (
                    <div className="text-[11px] leading-tight min-w-0">
                      <span className="font-mono font-extrabold text-foreground">{varroaPct}% </span>
                      <span className={`font-bold ${varroaVerdict.tone}`}>{varroaVerdict.label}</span>
                    </div>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">
                      {lang === "sw" ? "Weka idadi ya kupe kutoka kipimo cha pombe/sukari" : "Enter alcohol/sugar-roll mite count (Rosenkranz et al. 2010)"}
                    </span>
                  )}
                </div>
              </div>

              {/* Honey-Flow Safety Lock Toggle */}
              <button
                type="button"
                onClick={() => setSupersOn((v) => !v)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                  supersOn
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                    : "bg-muted/40 border-border text-muted-foreground"
                }`}
              >
                <span>
                  {lang === "sw"
                    ? supersOn
                      ? "🛡️ Msimu wa Asali (Supers On) — Hakuna Kemikali"
                      : "Nje ya Msimu wa Asali (Supers Off)"
                    : supersOn
                      ? "🛡️ Honey Supers On — Zero-Synthetic-Miticide Lock"
                      : "Off-Flow (Honey Supers Off)"}
                </span>
                <span className="text-[10px] font-bold uppercase opacity-80">
                  {supersOn ? "ON" : "OFF"}
                </span>
              </button>

              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  lang === "sw"
                    ? "Swali la ziada au dalili za shambani (mf. harufu mbaya, nyuki wakali)..."
                    : "Optional clinical note (e.g., sour odor, bearding at entrance, 15% mango bloom)..."
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs outline-none focus:border-amber-500"
              />

              {/* Clickable Scientific Suggestions for Current Mode */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {lang === "sw" ? "Mapendekezo ya Kisayansi (Bofya Kuchambua):" : "Scientific Diagnostic Suggestions (Tap to Apply):"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeCopy.suggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => {
                        setNote(sug);
                        if (photo && !analyzing) {
                          void runAnalysis(sug);
                        }
                      }}
                      className="text-left text-[10px] leading-snug px-2.5 py-1.5 rounded-lg border border-border bg-background hover:border-amber-500/60 hover:bg-amber-500/5 text-foreground/90 transition-colors"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <Button
                type="button"
                onClick={() => void runAnalysis()}
                disabled={!photo || analyzing}
                className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs py-2.5 shadow-sm"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {lang === "sw" ? "BeeVision inachambua kisayansi..." : "BeeVision running scientific analysis..."}
                  </>
                ) : (
                  <>
                    <Microscope className="w-4 h-4 mr-2" />
                    {lang === "sw" ? "Fanya Uchambuzi wa Kisayansi" : "Run BeeVision Scientific Analysis"}
                  </>
                )}
              </Button>
            </div>

            {/* Recent Scans */}
            {history.length > 0 && (
              <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  {lang === "sw" ? `Historia ya Uchambuzi (${history.length})` : `Recent Scientific Scans (${history.length})`}
                </p>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setMode(item.mode);
                        setLang(item.lang);
                        setPhoto({
                          dataUrl: item.preview,
                          mimeType: "image/jpeg",
                          width: 1024,
                          height: 768,
                          sizeKb: Math.round((item.preview.length * 0.75) / 1024),
                          optical: {
                            sharpnessScore: 72,
                            brightnessScore: 55,
                            contrastScore: 60,
                            glarePct: 0,
                            shadowPct: 0,
                            clippedPct: 0,
                            verdict: "Optimal",
                            guidanceEn: "Loaded from saved scan history.",
                            guidanceSw: "Imepakiwa kutoka historia ya uchambuzi.",
                          },
                        });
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

          {/* Right Column: Scientific Report Output */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 min-h-[440px] flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-border/70 flex-wrap">
                <div className="flex items-center gap-2">
                  <Microscope className="w-4 h-4 text-emerald-500" />
                  <h3 className="text-sm font-bold">
                    {lang === "sw" ? "Ripoti ya Kisayansi ya BeeVision" : "BeeVision Scientific Triage Report"}
                  </h3>
                </div>
                {report && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copyReport()}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-border hover:bg-muted transition-colors"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? (lang === "sw" ? "Imenakiliwa" : "Copied") : lang === "sw" ? "Nakili" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={downloadReport}
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                      title="Export Markdown scientific report"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {lang === "sw" ? "Pakua (.md)" : "Export .md"}
                    </button>
                    {onTabChange && (
                      <button
                        type="button"
                        onClick={openReportInCeba}
                        className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-[#1B9157] hover:bg-[#157a48] text-white transition-colors"
                        title="Continue with Ceba AI to cross-check acoustics and walk through Step 1"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {lang === "sw" ? "Endelea Ceba AI" : "Run in Ceba AI"}
                      </button>
                    )}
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
                          ? "Sikiliza"
                          : "Read Aloud"}
                    </button>
                  </div>
                )}
              </div>

              {report ? (
                <div className="flex-1 text-sm space-y-4">
                  <MarkdownRenderer content={report} />

                  {/* 1-Tap Physical Verification & Active-Learning Queue (PRD Parity with Sound Analysis) */}
                  <div className="rounded-xl border border-border bg-muted/30 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-foreground">
                          {lang === "sw"
                            ? "Uthibitisho wa Shambani (Active Learning)"
                            : "1-Tap Physical Verification (Active Learning)"}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            hiveBaseline.trendStatus === "Alert Escalation"
                              ? "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30"
                              : hiveBaseline.trendStatus === "Watch"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {lang === "sw" ? "Mwenendo" : "Hive Trend"}: {hiveBaseline.trendStatus} ({hiveBaseline.totalScans})
                        </span>
                      </div>
                      {gtQueueCount > 0 && (
                        <button
                          type="button"
                          onClick={handleExportGroundTruth}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-md border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {lang === "sw" ? `Pakua JSONL (${gtQueueCount})` : `Export Fine-Tune JSONL (${gtQueueCount})`}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "confirmed", en: "Confirmed Physically", sw: "Imethibitishwa Shambani", cls: "border-emerald-500/40 hover:bg-emerald-500/10" },
                          { id: "false_alarm", en: "False Alarm", sw: "Taarifa Si Sahihi", cls: "border-red-500/40 hover:bg-red-500/10" },
                          { id: "uncertain", en: "Uncertain — Review Later", sw: "Bado Sina Uhakika", cls: "border-amber-500/40 hover:bg-amber-500/10" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleVerifyScan(opt.id)}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${opt.cls} ${
                            verifiedVerdict === opt.id ? "bg-amber-500 text-white border-amber-500" : "bg-background text-foreground"
                          }`}
                        >
                          {lang === "sw" ? opt.sw : opt.en}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Follow-up deep-dive suggestions after report */}
                  <div className="pt-3 border-t border-border/60">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                      {lang === "sw" ? "Maswali ya Ziada ya Kisayansi:" : "Run a Scientific Follow-Up on This Photo:"}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeCopy.suggestions.map((sug) => (
                        <button
                          key={`fu_${sug}`}
                          type="button"
                          disabled={analyzing}
                          onClick={() => {
                            setNote(sug);
                            void runAnalysis(sug);
                          }}
                          className="text-[11px] px-2.5 py-1 rounded-full border border-border bg-background hover:border-amber-500/60 hover:bg-amber-500/5 text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 text-muted-foreground">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <p className="text-sm font-bold text-foreground mb-1">
                    {lang === "sw" ? "BeeVision Iko Tayari kwa Uchunguzi wa Kisayansi" : "BeeVision Scientific Engine Ready"}
                  </p>
                  <p className="text-xs max-w-md leading-relaxed mb-4">
                    {lang === "sw"
                      ? "Chagua moduli mojawapo kati ya 6 za kisayansi, piga picha iliyo wazi (sm 15–25), kisha bofya mojawapo ya mapendekezo au 'Fanya Uchambuzi wa Kisayansi'."
                      : "Select one of the 6 scientific modules, capture a sharp macro photo (15–25 cm), check the on-device Optical Quality Gate, and tap any diagnostic suggestion or Run Analysis."}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-lg text-left">
                    {activeCopy.suggestions.map((sug) => (
                      <div
                        key={`empty_${sug}`}
                        onClick={() => setNote(sug)}
                        className="p-2.5 rounded-xl border border-border/70 bg-background/60 hover:border-amber-500/50 cursor-pointer text-[11px] text-foreground/85 transition-colors"
                      >
                        <span className="font-bold text-amber-600 dark:text-amber-400 mr-1">•</span>
                        {sug}
                      </div>
                    ))}
                  </div>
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
