import React from "react";
import { motion } from "framer-motion";
import {
  Dna, Satellite, BrainCircuit, Eye, TrendingUp, Zap,
  Sprout, ExternalLink, ArrowRight, Quote, AudioLines,
  Thermometer, CloudRain, CheckCircle2, AlertTriangle, ShieldAlert
} from "lucide-react";

/**
 * "Turning Nature into Intelligence" — Biological Intelligence in partnership with Apisense.
 * Shared between the Home page (PollinationServices) and Crops We Pollinate.
 * Apisense (Poland) is credited for VitalSensor in-hive hardware & Biological Intelligence software;
 * BeeYield pairs those biological signals with environmental, satellite, and Ceba AI guidance.
 */

const INPUTS = [
  {
    icon: Dna,
    title: "Biological signals",
    text: "Sound, temperature and activity read straight from inside the colony.",
  },
  {
    icon: Satellite,
    title: "Environmental & satellite data",
    text: "Weather, bloom timing and land cover around every apiary and field.",
  },
  {
    icon: BrainCircuit,
    title: "AI",
    text: "Models that spot subtle shifts early and translate them into clear next steps.",
  },
];

const OUTCOMES = [
  { icon: Eye, label: "Spot early", text: "catch small changes before damage shows" },
  { icon: TrendingUp, label: "Understand clearly", text: "plain-language meaning, not raw charts" },
  { icon: Zap, label: "Know what to do", text: "practical next steps in English & Kiswahili" },
];

interface SignalActionCase {
  id: string;
  tag: string;
  title: string;
  icon: typeof AudioLines;
  accentBg: string;
  accentText: string;
  accentBorder: string;
  signal: string;
  meaning: string;
  actionSummary?: string;
  splitActions?: Array<{
    label: string;
    tone: "safe" | "warn";
    steps: string;
  }>;
  actionSteps?: string[];
  urgency: string;
}

const SIGNAL_TO_ACTION_CASES: SignalActionCase[] = [
  {
    id: "swarm-vs-abscond",
    tag: "Sound + Heat Signal",
    title: "Early Swarming vs. Stress Absconding",
    icon: AudioLines,
    accentBg: "bg-amber-50",
    accentText: "text-amber-800",
    accentBorder: "border-amber-200",
    signal:
      "Subtle pitch rise and hive temperature buildup inside the brood box days before bees leave.",
    meaning:
      "Swarming means a strong, crowded colony is preparing to reproduce. Stress absconding means pests, heat, or thirst are forcing the whole colony to abandon the hive—two similar sounds that demand opposite actions.",
    splitActions: [
      {
        label: "If Early Swarming",
        tone: "safe",
        steps: "Add a super for space, check queen cells, or make a controlled split.",
      },
      {
        label: "If Stress Absconding",
        tone: "warn",
        steps: "DO NOT split the hive. Check immediately for safari ants, add shade, and place clean water nearby.",
      },
    ],
    urgency: "Act within 24 to 48 hours",
  },
  {
    id: "brood-chill",
    tag: "Brood Thermal Signal",
    title: "Pre-Visible Brood Chill",
    icon: Thermometer,
    accentBg: "bg-sky-50",
    accentText: "text-sky-800",
    accentBorder: "border-sky-200",
    signal:
      "A small, steady dip in brood core temperature below the healthy 34 to 36 °C comfort zone overnight.",
    meaning:
      "Developing larvae are starting to chill before any dead brood becomes visible on the comb or entrance board.",
    actionSteps: [
      "Seal roof leaks and close cold drafts around the brood box.",
      "Narrow the hive entrance so worker bees can retain warmth.",
      "Inspect brood frames within 24 hours to confirm colony strength.",
    ],
    urgency: "Inspect within 24 hours",
  },
  {
    id: "forage-dearth",
    tag: "Satellite + Weight Signal",
    title: "Incoming Forage Dearth",
    icon: CloudRain,
    accentBg: "bg-emerald-50",
    accentText: "text-emerald-800",
    accentBorder: "border-emerald-200",
    signal:
      "Surrounding vegetation and moisture dip on satellite maps alongside a flattening daily hive weight trend.",
    meaning:
      "Local flowers are drying up ahead of a dry spell—giving you a head start weeks before colonies run out of stores and starve or abscond.",
    actionSteps: [
      "Hold off harvesting so bees keep their essential 50/50 food reserves.",
      "Prepare clean apiary water stations and supplemental feed if stores drop.",
      "Plan early hive relocation toward active irrigated or blooming blocks.",
    ],
    urgency: "Plan 1 to 2 weeks ahead",
  },
];

const JOURNEY = [
  {
    step: "Where we started",
    text: "Helping beekeepers understand their colonies before problems become visible.",
  },
  {
    step: "Why it matters",
    text: "Strong colonies drive effective pollination, and pollination underpins agriculture and food production.",
  },
  {
    step: "What we do today",
    text: "Monitoring bee health and turning early signals into plain-language actions across the farms we serve.",
  },
];

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0 },
};

interface BiologicalIntelligenceSectionProps {
  id?: string;
  className?: string;
}

export const BiologicalIntelligenceSection: React.FC<BiologicalIntelligenceSectionProps> = ({
  id = "biological-intelligence",
  className = "",
}) => {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={`relative overflow-hidden py-24 sm:py-32 bg-gradient-to-b from-[#FFFDF7] via-[#F6FAF3] to-[#EEF6EC] border-y border-emerald-100/80 ${className}`}
    >
      {/* Ambient glow + honeycomb texture */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -top-40 -left-32 w-[520px] max-w-full h-[520px] rounded-full bg-[#F4D03F]/20 blur-[120px]" />
        <div className="absolute -bottom-40 -right-24 w-[560px] max-w-full h-[560px] rounded-full bg-[#1B9157]/15 blur-[130px]" />
        <svg className="absolute inset-0 w-full h-full opacity-[0.05] text-[#1B9157]">
          <defs>
            <pattern id={`${id}-hex`} width="28" height="48" patternUnits="userSpaceOnUse">
              <path d="M14 0 L28 8 L28 24 L14 32 L0 24 L0 8 Z M14 32 L14 48" fill="none" stroke="currentColor" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${id}-hex)`} />
        </svg>
      </div>

      <div className="container mx-auto px-4 sm:px-6 relative z-10">
        {/* Header */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.7 }}
          className="max-w-4xl mx-auto text-center mb-16 space-y-5"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/80 border border-[#1B9157]/25 text-[#1B9157] text-xs font-bold tracking-wide shadow-sm backdrop-blur">
            <Sprout className="w-3.5 h-3.5" />
            Biological Intelligence
          </span>
          <h2
            id={`${id}-heading`}
            className="text-3xl lg:text-5xl font-bold tracking-tight leading-[1.12] text-neutral-900"
          >
            Turning <span className="text-[#1B9157]">Nature</span> into{" "}
            <span className="relative inline-block">
              <span className="relative z-10">Intelligence</span>
              <span className="absolute left-0 right-0 bottom-1 sm:bottom-2 h-3 sm:h-4 bg-[#F4D03F]/60 -z-0 rounded-sm" />
            </span>
          </h2>
          <p className="text-xl sm:text-2xl font-bold text-neutral-700 tracking-tight">
            Understanding biology before the outcome is visible.
          </p>

          {/* Core Philosophy Hero Callout */}
          <div className="max-w-3xl mx-auto pt-2">
            <blockquote className="relative rounded-2xl bg-white/95 border border-[#1B9157]/30 px-6 py-5 sm:px-8 sm:py-6 shadow-md shadow-emerald-900/5 text-left">
              <div className="flex items-start gap-3.5">
                <div className="shrink-0 w-9 h-9 rounded-xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center mt-0.5">
                  <Quote className="w-4 h-4 fill-[#1B9157]/20" />
                </div>
                <p className="text-base sm:text-lg font-semibold text-neutral-900 leading-relaxed">
                  &ldquo;Our AI looks for small changes in the signals bees send, helping beekeepers
                  spot potential problems before they become visible. But even the most accurate
                  prediction is useless if the beekeeper doesn&apos;t understand what to do with
                  it.&rdquo;
                </p>
              </div>
            </blockquote>
          </div>

          <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-3xl mx-auto">
            Combining Apisense VitalSensor biological signals and Biological Intelligence software with
            BeeYield&apos;s environmental, satellite, and Ceba AI models, we translate early shifts into
            plain-language guidance so farmers and beekeepers act before losses show.
          </p>
        </motion.div>

        {/* Signal flow: inputs -> outcomes */}
        <div className="max-w-6xl mx-auto grid lg:grid-cols-[1fr_auto_1fr] gap-6 lg:gap-8 items-stretch mb-20">
          <div className="grid gap-4">
            {INPUTS.map((item, i) => (
              <motion.div
                key={item.title}
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, amount: 0.5 }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className="group flex items-start gap-4 p-5 rounded-2xl bg-white/90 backdrop-blur border border-neutral-200/80 shadow-sm hover:shadow-lg hover:-translate-y-0.5 hover:border-[#1B9157]/40 transition-all"
              >
                <div className="shrink-0 w-12 h-12 rounded-2xl bg-[#1B9157]/10 text-[#1B9157] flex items-center justify-center group-hover:bg-[#1B9157] group-hover:text-white transition-colors">
                  <item.icon className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-neutral-900 tracking-tight">{item.title}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">{item.text}</p>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Connector */}
          <div className="flex lg:flex-col items-center justify-center gap-3 py-2" aria-hidden="true">
            <div className="h-px w-16 lg:h-24 lg:w-px bg-gradient-to-r lg:bg-gradient-to-b from-transparent via-[#1B9157]/50 to-transparent" />
            <motion.div
              animate={{ scale: [1, 1.08, 1] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              className="w-14 h-14 rounded-full bg-neutral-900 text-[#F4D03F] flex items-center justify-center shadow-xl shadow-emerald-900/20"
            >
              <ArrowRight className="w-6 h-6 rotate-90 lg:rotate-0" />
            </motion.div>
            <div className="h-px w-16 lg:h-24 lg:w-px bg-gradient-to-r lg:bg-gradient-to-b from-transparent via-[#1B9157]/50 to-transparent" />
          </div>

          <motion.div
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="relative rounded-2xl p-8 sm:p-10 bg-gradient-to-br from-[#0F3D26] via-[#145C38] to-[#1B9157] text-white shadow-2xl shadow-emerald-900/25 overflow-hidden flex flex-col justify-center"
          >
            <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#F4D03F]/25 blur-3xl" aria-hidden="true" />
            <p className="text-xs font-bold tracking-wide uppercase text-[#F4D03F] mb-6">What it gives you</p>
            <ul className="space-y-5 relative">
              {OUTCOMES.map((o) => (
                <li key={o.label} className="flex items-center gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                    <o.icon className="w-5 h-5 text-[#F4D03F]" />
                  </div>
                  <p className="text-lg sm:text-xl leading-tight">
                    <span className="font-bold">{o.label}</span>{" "}
                    <span className="text-white/75 font-medium">{o.text}</span>
                  </p>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>

        {/* From Subtle Signal to Clear Action — 3 Concrete Apiary Examples */}
        <div className="max-w-6xl mx-auto mb-20">
          <motion.div
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.6 }}
            className="max-w-3xl mx-auto text-center mb-10 space-y-2.5"
          >
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-100/80 border border-amber-300/80 text-amber-900 text-xs font-bold uppercase tracking-wider">
              <Zap className="w-3.5 h-3.5" />
              From Subtle Signal to Clear Action
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
              How early bee signals become practical next steps
            </h3>
            <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
              Instead of dumping raw graphs on a screen, BeeYield explains what changed inside the
              colony and gives clear field steps in English and Kiswahili.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {SIGNAL_TO_ACTION_CASES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.article
                  key={item.id}
                  variants={fadeUp}
                  initial="hidden"
                  whileInView="show"
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{ duration: 0.5, delay: idx * 0.1 }}
                  className="rounded-3xl bg-white/95 border border-neutral-200/90 shadow-sm hover:shadow-lg transition-all p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider ${item.accentBg} ${item.accentText} ${item.accentBorder}`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {item.tag}
                        </span>
                        <h4 className="text-lg font-bold text-neutral-900 tracking-tight leading-snug">
                          {item.title}
                        </h4>
                      </div>
                    </div>

                    {/* Step 1: Subtle Signal */}
                    <div className="rounded-2xl bg-[#FAF8F3] border border-neutral-200/80 p-3.5 space-y-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        1 · Subtle Signal
                      </p>
                      <p className="text-sm text-neutral-800 leading-relaxed">{item.signal}</p>
                    </div>

                    {/* Step 2: Plain Explanation */}
                    <div className="space-y-1 px-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B9157]">
                        2 · What It Means
                      </p>
                      <p className="text-sm text-neutral-600 leading-relaxed">{item.meaning}</p>
                    </div>

                    {/* Step 3: Clear Action */}
                    <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                        3 · What to Do Next
                      </p>
                      {item.splitActions ? (
                        <div className="space-y-2">
                          {item.splitActions.map((branch) => (
                            <div
                              key={branch.label}
                              className={`rounded-xl p-2.5 border text-xs leading-relaxed ${
                                branch.tone === "warn"
                                  ? "bg-amber-50 border-amber-300/90 text-amber-950"
                                  : "bg-white border-emerald-200 text-neutral-800"
                              }`}
                            >
                              <p
                                className={`font-bold flex items-center gap-1.5 mb-0.5 ${
                                  branch.tone === "warn" ? "text-amber-900" : "text-emerald-800"
                                }`}
                              >
                                {branch.tone === "warn" ? (
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#1B9157]" />
                                )}
                                {branch.label}
                              </p>
                              <p>{branch.steps}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <ul className="space-y-1.5">
                          {item.actionSteps?.map((step) => (
                            <li
                              key={step}
                              className="flex items-start gap-2 text-xs sm:text-sm text-neutral-800 leading-snug"
                            >
                              <CheckCircle2 className="w-4 h-4 text-[#1B9157] shrink-0 mt-0.5" />
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-200/80 flex items-center justify-between text-xs font-semibold text-neutral-600">
                    <span className="inline-flex items-center gap-1.5 text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      {item.urgency}
                    </span>
                    <span className="text-[#1B9157] font-bold">EN &amp; Kiswahili</span>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>

        {/* Mission + journey */}
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-10 lg:gap-16 items-start">
          <motion.div
            variants={fadeUp}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.6 }}
            className="space-y-6"
          >
            <h3 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-neutral-900">
              The future of resilient agriculture starts with{" "}
              <span className="text-[#1B9157]">healthier bees.</span>
            </h3>
            <p className="text-neutral-600 leading-relaxed text-base sm:text-lg">
              BeeYield grew out of the real challenges beekeepers face every day, from protecting colony health
              to knowing what is actually happening inside the hive.
            </p>
            <p className="text-neutral-600 leading-relaxed text-base sm:text-lg">
              We build smart, accessible technology that pairs biological signals, environmental data and AI
              with easy-to-use digital tools, turning complex data into clear, actionable insight. That means
              risks are spotted before they become visible, and decisions are better informed.
            </p>
            <a
              href="https://apisense.ai/en"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-neutral-200 shadow-sm text-sm font-bold text-neutral-800 hover:border-[#1B9157]/50 hover:text-[#1B9157] transition-colors"
            >
              Powered by <span className="text-[#1B9157]">Apisense Biological Intelligence</span> &amp; VitalSensors
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </motion.div>

          <ol className="relative border-l-2 border-dashed border-[#1B9157]/30 pl-8 space-y-8">
            {JOURNEY.map((j, i) => (
              <motion.li
                key={j.step}
                variants={fadeUp}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 0.5, delay: i * 0.12 }}
                className="relative"
              >
                <span className="absolute -left-[46px] top-0 w-8 h-8 rounded-full bg-[#F4D03F] text-neutral-900 text-sm font-bold flex items-center justify-center shadow-md ring-4 ring-[#FFFDF7]">
                  {i + 1}
                </span>
                <p className="text-xs font-bold tracking-wide uppercase text-[#1B9157] mb-1">{j.step}</p>
                <p className="text-neutral-800 font-semibold leading-relaxed">{j.text}</p>
              </motion.li>
            ))}

            <motion.li
              variants={fadeUp}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, amount: 0.6 }}
              transition={{ duration: 0.5, delay: 0.4 }}
              className="relative"
            >
              <span className="absolute -left-[46px] top-1 w-8 h-8 rounded-full bg-[#1B9157] text-white flex items-center justify-center shadow-md ring-4 ring-[#FFFDF7]">
                <Sprout className="w-4 h-4" />
              </span>
              <div className="p-6 rounded-2xl bg-white/90 border border-[#1B9157]/20 shadow-sm">
                <p className="text-lg font-bold text-neutral-900 tracking-tight leading-snug">
                  This is BeeYield: starting with bees, advancing Biological Intelligence, and building a more
                  resilient future for agriculture.
                </p>
              </div>
            </motion.li>
          </ol>
        </div>
      </div>
    </section>
  );
};

export default BiologicalIntelligenceSection;
