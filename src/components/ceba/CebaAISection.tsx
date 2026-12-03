import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Bug,
  CloudSun,
  Cpu,
  Database,
  Lock,
  MessageSquare,
  Route,
  Scale,
  ShieldCheck,
  Sprout,
  Stethoscope,
  Thermometer,
  Waves,
  Wind,
  ClipboardList,
  WifiOff,
  CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/**
 * Ceba AI explainer, shown on Home, In Land, In Hive and Colony Health pages.
 *
 * Every figure below mirrors the live implementation — keep them in sync:
 *  - Routing thresholds & 16 escalation keywords: backend/app/services/ceba_router.py
 *  - Models (Claude primary, Gemini backup) & RLS: backend/app/services/ceba_context_engine.py
 *  - Flight-weather rules & 10-min cache:         src/lib/ceba-intelligence.ts (evaluateFlightWeather)
 *  - Offline snapshot cache & action queue:       src/services/offlineTelemetryCache.ts
 *  - Safety rules:                                backend/scripts/filter_distillation_dataset.py
 *  - Sound analysis classes / bands (22.05 kHz):  src/lib/bee-sound.ts, src/lib/bee-sound-model.ts
 * The edge (Llama 3.1 8B) student model is NOT deployed yet — do not describe it as live.
 */

export type CebaVariant = "home" | "inland" | "inhive" | "health";

type Card = { icon: JSX.Element; title: string; body: string };

const FACTUAL_SPECS = [
  { value: "25", label: "Diseases & pests in reference library" },
  { value: "16", label: "Auto-escalated biosecurity triggers" },
  { value: "128-Mel", label: "On-device browser sound DSP (22.05 kHz)" },
  { value: "34.5–35.5 °C", label: "Brood target (alerts ≥37 °C / ≤32 °C)" },
  { value: "10 min", label: "Live Open-Meteo cache + offline mode" },
] as const;

const STEPS: Card[] = [
  {
    icon: <Database className="h-5 w-5" />,
    title: "1. Reads your data",
    body: "Only your own apiaries, hives, sensor readings, weather and harvests. Other accounts' data is never visible to it.",
  },
  {
    icon: <ShieldCheck className="h-5 w-5" />,
    title: "2. Checks for warning signs",
    body: "Hot or chilled brood, sudden weight loss, a raised hive hum, pest flags, or a question about a serious disease.",
  },
  {
    icon: <Route className="h-5 w-5" />,
    title: "3. Sends risky cases to the strongest model",
    body: "Anything serious goes to the most capable AI model. The same rules will decide which questions a planned on-farm model handles.",
  },
  {
    icon: <ClipboardList className="h-5 w-5" />,
    title: "4. Gives you a clear plan",
    body: "An alert level (Info, Warning or Critical), the main issue and step-by-step actions. Bee safety rules are checked first.",
  },
];

const TECH: { icon: JSX.Element; label: string; detail: string }[] = [
  {
    icon: <MessageSquare className="h-4 w-4" />,
    label: "Large language models",
    detail: "Google Gemini powers live apicultural reasoning, with multi-model failover.",
  },
  {
    icon: <Thermometer className="h-4 w-4" />,
    label: "Live field data",
    detail: "Apisense in-hive sensors and Open-Meteo weather for each apiary.",
  },
  {
    icon: <Lock className="h-4 w-4" />,
    label: "Private by design",
    detail: "Data is separated per account with database row-level security, and every answer is audit-logged.",
  },
  {
    icon: <Waves className="h-4 w-4" />,
    label: "On-device sound analysis (22.05 kHz DSP)",
    detail: "Runs 2.0 s overlapping windows, 100 Hz–8 kHz bandpass, and 128-mel MFCC feature extraction directly in your browser — recordings never leave your phone.",
  },
  {
    icon: <WifiOff className="h-4 w-4" />,
    label: "Offline field cache & zero-guesswork contract",
    detail: "Unreported sensor fields render as N/A (never invented). Remote farms keep last-known snapshots and queue field actions locally until signal returns.",
  },
  {
    icon: <Cpu className="h-4 w-4" />,
    label: "Complexity router & edge model (in development)",
    detail: "Logs escalated biosecurity queries to train an on-farm Llama 3.1 8B / Qwen 2.5 7B gateway model for low-latency rural deployment. Not live yet.",
  },
];

const VARIANTS: Record<
  CebaVariant,
  { eyebrow: string; title: string; highlight: string; intro: string; cards: Card[] }
> = {
  home: {
    eyebrow: "Ceba AI · Farm & Apiary Intelligence",
    title: "Meet Ceba AI —",
    highlight: "Built for Real Farm Data",
    intro:
      "Unlike generic chatbots, Ceba AI connects directly to your live Apisense sensors, per-apiary weather, hive audio scans, and harvest records to help farmers act before yield or colonies are lost.",
    cards: [
      {
        icon: <Wind className="h-5 w-5" />,
        title: "Daily flight-window decisions",
        body: "Checks live Open-Meteo weather for each apiary (refreshed every 10 min): flags Grounded (<10 °C, >35 km/h wind, rain), Restricted (<15 °C or >25 km/h), or Optimal (>18 °C) foraging windows.",
      },
      {
        icon: <Thermometer className="h-5 w-5" />,
        title: "Early colony & swarm alerts",
        body: "Watches Apisense brood warmth (critical ≥37 °C or ≤32 °C), daily weight drops (≥1.0 kg/24h flags swarm or robbing), and hive hum (≥270 Hz distress, 300–500 Hz queen piping).",
      },
      {
        icon: <Stethoscope className="h-5 w-5" />,
        title: "Disease screening & bee safety rules",
        body: "Draws on 25 documented bee diseases and scores 7 acoustic risk areas — while blocking unsafe advice like miticides during honey flow or opening brood below 12 °C.",
      },
      {
        icon: <CheckCircle2 className="h-5 w-5" />,
        title: "Honest data & remote-field ready",
        body: "Strict per-account RLS privacy, zero invented numbers (missing sensors always show N/A), and local offline snapshot caching when cellular signal drops on the farm.",
      },
    ],
  },
  inland: {
    eyebrow: "Ceba AI · In Land",
    title: "Ceba AI in the",
    highlight: "Field",
    intro:
      "In the field, Ceba combines live weather at each apiary with your hive records. It tells you when your bees can fly and work the crop.",
    cards: [
      {
        icon: <Wind className="h-5 w-5" />,
        title: "Can my bees fly today?",
        body: "Grounded: below 10°C, wind over 35 km/h, or rain or thunder. Restricted: below 15°C or wind over 25 km/h. Above 18°C with light wind is ideal.",
      },
      {
        icon: <CloudSun className="h-5 w-5" />,
        title: "Weather at every apiary",
        body: "Live temperature, humidity, wind and sky conditions for each apiary with saved coordinates. Refreshed every 10 minutes.",
      },
      {
        icon: <Sprout className="h-5 w-5" />,
        title: "Pollination planning",
        body: "Ask about hive placement, bloom timing or crop needs. Answers are based on the apiaries and hives you have registered.",
      },
      {
        icon: <ShieldCheck className="h-5 w-5" />,
        title: "Safe field advice",
        body: "Ceba will not tell you to open a hive when it is below 12°C outside, because cold air can chill the brood.",
      },
    ],
  },
  inhive: {
    eyebrow: "Ceba AI · In Hive",
    title: "Ceba AI inside the",
    highlight: "Hive",
    intro:
      "Inside the hive, Ceba reads your Apisense sensor data and turns it into plain answers about how each colony is doing.",
    cards: [
      {
        icon: <Thermometer className="h-5 w-5" />,
        title: "Brood temperature",
        body: "Healthy brood is kept at 34.5–35.5°C. Ceba flags 37°C or above (overheating) and 32°C or below (chilled brood) as critical.",
      },
      {
        icon: <Scale className="h-5 w-5" />,
        title: "Hive weight",
        body: "Tracks weight and the change over 24 hours. A drop of 1 kg or more in a day is flagged as a possible swarm or robbing.",
      },
      {
        icon: <Waves className="h-5 w-5" />,
        title: "Hive sound",
        body: "A hive hum of 270 Hz or higher is flagged. A recorded sound scan sorts the colony as Healthy, Queenless, Swarming or Stressed and listens for queen piping (300–500 Hz).",
      },
      {
        icon: <Database className="h-5 w-5" />,
        title: "Honest numbers",
        body: "If a sensor has not reported, Ceba shows N/A. It never makes up a reading.",
      },
    ],
  },
  health: {
    eyebrow: "Ceba AI · Colony Health",
    title: "Ceba AI for",
    highlight: "Colony Health",
    intro:
      "For diseases and pests, Ceba goes straight to its strongest model and follows strict biosecurity rules. You get early warnings and a safe next step.",
    cards: [
      {
        icon: <Stethoscope className="h-5 w-5" />,
        title: "Serious questions get the strongest model",
        body: "Questions about foulbrood (AFB/EFB), Nosema, chalkbrood, Varroa, queen loss, pesticide poisoning or colony collapse always go to the most capable model.",
      },
      {
        icon: <BookOpen className="h-5 w-5" />,
        title: "Built on a bee disease library",
        body: "Draws on BeeYield's library of 25 bee diseases and pests: signs, how to detect them, treatment and prevention.",
      },
      {
        icon: <Bug className="h-5 w-5" />,
        title: "Sound-based risk screening",
        body: "A hive sound scan gives a risk score for 7 problems: Varroa, queen loss, swarming, Nosema, foulbrood, chalkbrood, and robbing or pests.",
      },
      {
        icon: <ShieldCheck className="h-5 w-5" />,
        title: "Biosecurity rules",
        body: "Never recommends chemical miticides such as amitraz during a honey flow. Never suggests a brood inspection below 12°C.",
      },
    ],
  },
};

export function CebaAISection({ variant }: { variant: CebaVariant }) {
  const v = VARIANTS[variant];

  return (
    <section className="py-24 bg-white relative overflow-hidden border-y border-neutral-100">
      <div className="container mx-auto px-4 max-w-6xl relative z-10">
        {/* Heading */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <Badge className="bg-beeyield-green/15 text-beeyield-green border-none mb-6 px-5 py-2 font-semibold text-[10px] rounded-full">
            {v.eyebrow}
          </Badge>
          <h2 className="text-3xl lg:text-4xl font-bold tracking-tight mb-4 text-neutral-900">
            {v.title} <span className="text-beeyield-green">{v.highlight}</span>
          </h2>
          <p className="text-neutral-600 leading-relaxed">
            <strong className="text-neutral-900">Ceba AI</strong> is BeeYield's beekeeping assistant. {v.intro}
          </p>
        </div>

        {/* What it does on this page */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-16">
          {v.cards.map((c, i) => (
            <motion.div
              key={c.title}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className="p-6 rounded-2xl border border-neutral-200 bg-[#FAFAF8] hover:border-beeyield-green/40 transition-colors"
            >
              <div className="h-10 w-10 rounded-xl bg-beeyield-green/15 text-beeyield-green flex items-center justify-center mb-4">
                {c.icon}
              </div>
              <h3 className="font-bold text-neutral-900 text-sm mb-2">{c.title}</h3>
              <p className="text-sm text-neutral-600 leading-relaxed">{c.body}</p>
            </motion.div>
          ))}
        </div>

        {/* Factual Engineering & Data Specs Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-12">
          {FACTUAL_SPECS.map((spec) => (
            <div
              key={spec.label}
              className="rounded-2xl bg-[#FAFAF8] border border-neutral-200/80 px-4 py-3.5 text-center"
            >
              <div className="text-lg sm:text-xl font-black text-beeyield-green tracking-tight">{spec.value}</div>
              <div className="text-[11px] font-medium text-neutral-600 mt-0.5 leading-snug">{spec.label}</div>
            </div>
          ))}
        </div>

        {/* How it works + tech */}
        <div className="grid lg:grid-cols-2 gap-8">
          <div className="p-8 rounded-3xl border border-neutral-200 bg-white">
            <h3 className="text-lg font-bold text-neutral-900 mb-6">How Ceba answers a question</h3>
            <ol className="space-y-5">
              {STEPS.map((s) => (
                <li key={s.title} className="flex gap-4">
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                    {s.icon}
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-neutral-900">{s.title}</p>
                    <p className="text-sm text-neutral-600 leading-relaxed">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="p-8 rounded-3xl bg-neutral-900 text-white">
            <h3 className="text-lg font-bold mb-6">The technology behind it</h3>
            <ul className="space-y-4">
              {TECH.map((t) => (
                <li key={t.label} className="flex gap-3">
                  <div className="h-8 w-8 shrink-0 rounded-lg bg-white/10 text-beeyield-gold flex items-center justify-center">
                    {t.icon}
                  </div>
                  <div>
                    <p className="font-semibold text-sm">{t.label}</p>
                    <p className="text-sm text-white/70 leading-relaxed">{t.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs text-white/50 leading-relaxed">
              If the AI service can't be reached, Ceba still answers straight from your saved records. It does not guess.
            </p>
          </div>
        </div>

        {/* Honest limits + CTA */}
        <div className="mt-10 flex flex-col md:flex-row items-center justify-between gap-6 p-6 rounded-2xl bg-beeyield-green/5 border border-beeyield-green/20">
          <p className="text-xs text-neutral-600 leading-relaxed max-w-3xl">
            Ceba checks for problems and advises. It does not replace opening the hive or a lab test.
            {variant !== "inland" &&
              " The sound model is set using published research recordings (NU-Hive/OSBH, “To bee or not to bee”, beepiping) and has not yet been independently tested for accuracy."}
          </p>
          <Button asChild className="bg-beeyield-green hover:bg-beeyield-green/90 text-white rounded-full shrink-0">
            <Link to="/beeyield-dashboard">
              Ask Ceba in your dashboard <ArrowRight className="h-4 w-4 ml-2" />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export default CebaAISection;
