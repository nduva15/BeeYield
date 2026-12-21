import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  MapPin,
  MessageCircle,
  QrCode,
  Radio,
  Scale,
  ShieldCheck,
  Sprout,
  Thermometer,
  Users,
  Wind,
} from "lucide-react";
import { QuickLink as Link } from "@/components/QuickLink";
import { Button } from "@/components/ui/button";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO, { type SEOBreadcrumb, type SEOFaqItem } from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";

const BREADCRUMBS: SEOBreadcrumb[] = [
  { name: "Home", path: "/" },
  { name: "Technology", path: "/technology" },
];

const PAGE_FAQS: SEOFaqItem[] = [
  {
    question: "What technology does BeeYield use inside beehives?",
    answer:
      "BeeYield operates 21 live IoT units in Makueni: 20 Apisense VitalSensors (under our East Africa Global Field Partner agreement) alongside 1 BeeYield Pollination & Land Intelligence Platform (PLIP) cellular field station paired with 2 Intelligent Hives load-cell weight scales to measure brood temperature, humidity, sound, and weight 24/7.",
  },
  {
    question: "How does BeeYield's smartphone Bee Health AI work?",
    answer:
      "Beekeepers upload a frame photo to BeeVision v3.0 / BeeHealthAI + FrameSense v2 (3-pass 4.9 mm A. m. scutellata pipeline) or record 10 seconds of hive sound in BeeSound Edge Acoustics v5.0 (browser runtime v3.0) to screen for Varroa mites, brood stress, swarming, and queenlessness. All Tier 1 AI screening alerts are confirmed via Tier 2 COLOSS BEEBOOK physical inspections (such as a 300-bee alcohol/soap wash).",
  },
  {
    question: "What is Ceba AI?",
    answer:
      "Ceba AI is BeeYield's apicultural copilot—available on the Web Dashboard in English, Kiswahili, and Finnish (EN/SW/FI) and on WhatsApp in English and Kiswahili (EN/SW). It combines your live hive sensors, local weather flight windows, and COLOSS BEEBOOK organic IPM guidelines into plain-language daily actions.",
  },
  {
    question: "What brood temperatures and nectar weight shifts do the sensors track?",
    answer:
      "Apisense VitalSensors monitor brood core temperature around 34 to 36 °C, relative humidity, air chemistry, and internal acoustics. The Intelligent Hives under-hive load-cell scales paired with BeeYield's PLIP cellular station handle up to 150 kg at 0.1 kg precision with 25-hour Meikle weight detrending to verify nectar flow and swarm drops.",
  },
  {
    question: "Do BeeYield's off-grid sensors require farm Wi-Fi or mains electricity?",
    answer:
      "No. The IP66 weatherproof PLIP field station and off-grid solar LTE gateway run on solar power and battery storage for up to 5 months, transmitting encrypted LTE-M or NB-IoT packets from remote semi-arid farms without Wi-Fi.",
  },
  {
    question: "Can BeeYield sensors work inside traditional Kenyan log hives as well as Langstroth hives?",
    answer:
      "Yes. Both Apisense in-hive VitalSensors and BeeSound Edge Acoustics v5.0 (browser runtime v3.0) are calibrated for East African honey bees (Apis mellifera scutellata) across modern Langstroth frames and traditional carved log hives.",
  },
  {
    question: "How do commercial crop growers verify pollination performance on the platform?",
    answer:
      "Growers receive block-level pollination reports showing bloom progress against estimated hive activity, frames-per-acre strength checks, safe spray windows, and harvest-end coverage summaries across mango, avocado, sunflower, macadamia, citrus, watermelon, and beans.",
  },
  {
    question: "How does HoneyTrace QR connect technology to bottled honey?",
    answer:
      "When surplus honey is harvested under the 50/50 rule, BeeYield links the batch code directly to apiary origin, hive telemetry, moisture below 18%, and extraction temperature below 35 °C so buyers can scan any jar QR code to verify authenticity.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    label: "Watch the Hives",
    title: "Small changes inside the hive, noticed early.",
    description:
      "Apisense in-hive sensors and our deployed Pollination & Land Intelligence Platform (PLIP) cellular station with paired Intelligent Hives load-cell scales listen to subtle shifts in brood temperature, humidity, sound, and weight day and night, paired with regular on-farm visits by our beekeepers.",
    chips: ["Live hive sensors", "Bloom tracking", "Field visits"],
    metricLabel: "Live Telemetry Uptime",
    metricValue: "99.9%",
    subNote: "21 live IoT units (20 Apisense VitalSensors + 1 PLIP station paired with 2 Intelligent Hives scales)",
  },
  {
    step: "02",
    label: "Spot Problems Early",
    title: "Catch stress, pests, and swarming before damage shows.",
    description:
      "Snap a frame photo with BeeVision v3.0 / BeeHealthAI + FrameSense v2 (3-pass 4.9 mm pipeline) or record 10 seconds of hive sound with BeeSound Edge Acoustics v5.0 (browser runtime v3.0) for Tier 1 screening of Varroa mites, brood chill, swarming, or queen loss before damage becomes visible.",
    chips: ["BeeVision v3.0 / BeeHealthAI", "FrameSense v2 (4.9 mm 3-pass)", "BeeSound v5.0 (Web v3.0)"],
    metricLabel: "Tier 1 Screening Recall",
    metricValue: ">=97%",
    subNote: "Internal screening recall target calibrated for A. m. scutellata (4.9 mm); always confirmed via Tier 2 COLOSS physical inspection",
  },
  {
    step: "03",
    label: "Know What to Do",
    title: "Plain-language next steps in English & Kiswahili, not raw charts.",
    description:
      "Even the most accurate screening alert is useless if a beekeeper doesn't know what to do with it. Ceba AI translates hive signals, local flight weather, and COLOSS BEEBOOK organic IPM rules into clear action steps on WhatsApp (English & Kiswahili) and Web (English, Kiswahili, or Finnish).",
    chips: ["WhatsApp EN & SW", "Web EN / SW / FI", "COLOSS Organic IPM"],
    metricLabel: "Seasonal Loss Target",
    metricValue: "<10%",
    subNote: "Built to beat Kenya's 27.2% average seasonal colony loss (icipe 2023/24)",
  },
  {
    step: "04",
    label: "Prove the Results",
    title: "Clear pollination reports and QR proof on every jar.",
    description:
      "Growers get clear frames-per-acre pollination reports for every block, and every jar of raw honey gets a HoneyTrace QR code buyers can scan to verify origin and purity.",
    chips: ["Frames-per-acre proof", "HoneyTrace QR", "Export Grade A"],
    metricLabel: "Observed Farm Yield Lift",
    metricValue: "9 to 18%",
    subNote: "105+ farm acres pollinated & 423 verified honey batches",
  },
] as const;

const CROP_DATABASE = [
  { crop: "Mango", flowering: "Seasonal panicles", need: "1 to 2 hives / acre", dependence: "Moderate (50%+)" },
  { crop: "Avocado", flowering: "Long (A & B phases)", need: "2 to 4 hives / acre", dependence: "High (80%+)" },
  { crop: "Sunflower", flowering: "Short, intense", need: "1.5 to 3 hives / acre", dependence: "High (65 to 100%)" },
  { crop: "Macadamia & Citrus", flowering: "Concentrated racemes", need: "2 to 3 hives / acre", dependence: "Moderate to High (60%+)" },
  { crop: "Watermelon & Beans", flowering: "Staggered morning bloom", need: "1.5 to 2.5 hives / acre", dependence: "High (70%+)" },
];

const EXPERTISE_PILLARS = [
  {
    title: "Consulting",
    description:
      "Crop-specific hive density planning, pesticide-safe spray timing, and bloom calendar alignment.",
    icon: Sprout,
  },
  {
    title: "Local hive management",
    description:
      "Hands-on Kibwezi & Makueni apiary teams managing Langstroth and traditional log hives year-round.",
    icon: ShieldCheck,
  },
  {
    title: "Farmer training",
    description:
      "Bee Academy field workshops training smallholder growers, youth, and women in modern apiculture.",
    icon: BookOpen,
  },
  {
    title: "Account follow-up",
    description:
      "Season-long telemetry reviews, field inspection logs, and end-of-harvest pollination verification.",
    icon: Users,
  },
];

const Tools = () => {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const currentStep = WORKFLOW_STEPS[activeStepIdx];

  return (
    <BeeYieldPageShell className="bg-[#F9F7F2] text-neutral-900 overflow-x-clip">
      <SEO
        title="IoT in Beekeeping: Smart Hives & Bee Health AI"
        description="IoT in beekeeping by BeeYield: 21 live units (Apisense VitalSensors & PLIP scales), BeeVision v3.0, FrameSense v2, BeeSound v5.0, Ceba AI & HoneyTrace QR."
        keywords="IoT in beekeeping, smart beehive sensors Kenya, beekeeping IoT telemetry, Apisense VitalSensor, BeeYield PLIP, Ceba AI, Intelligent Hives, BeeVision v3.0, BeeHealthAI, FrameSense v2, BeeSound Edge Acoustics v5.0, HoneyTrace QR"
        url="/technology"
        modifiedTime="2026-12-21"
        breadcrumbs={BREADCRUMBS}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: "BeeYield Dashboard & Bee Health AI",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web, iOS, Android",
          description:
            "Connected beehive monitoring (Apisense VitalSensor + BeeYield PLIP & Intelligent Hives scales), BeeVision v3.0 / BeeHealthAI + FrameSense v2 (4.9 mm 3-pass), BeeSound Edge Acoustics v5.0 (browser runtime v3.0), 4-modality colony fusion, Ceba AI copilot (Web EN/SW/FI; WhatsApp EN/SW), and HoneyTrace QR batch verification.",
          url: "https://www.beeyield.com/technology",
          offers: {
            "@type": "Offer",
            price: "0",
            priceCurrency: "KES",
            availability: "https://schema.org/InStock",
            url: "https://www.beeyield.com/beeyield-dashboard",
          },
          provider: {
            "@type": "Organization",
            name: "BeeYield",
            url: "https://www.beeyield.com",
          },
        }}
      />

      {/* ═══ HERO: BEEYIELD TECHNOLOGY ═══ */}
      <section className="relative overflow-hidden border-b border-neutral-200/80 bg-[#F9F7F2] pt-10 pb-20 md:pt-14 md:pb-24">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <Breadcrumbs items={BREADCRUMBS} className="mb-6" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-beeyield-green/25 bg-beeyield-green/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-beeyield-green-dark">
                <Cpu className="h-3.5 w-3.5 text-beeyield-green" />
                BeeYield Technology
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-neutral-900 leading-[1.08]">
                Our connected hives.{" "}
                <span className="text-beeyield-green">AI insights.</span>{" "}
                Expertise on the ground.
              </h1>

              <p className="text-lg sm:text-xl font-medium text-neutral-800 leading-snug">
                Spot early. Understand clearly. Know what to do.
              </p>

              <p data-aeo-summary="true" className="text-base text-neutral-600 leading-relaxed max-w-xl">
                Built by BeeYield, your partner in pollination: practical IoT in beekeeping paired with AI that detects subtle hive-signal shifts before damage becomes visible, then translates every alert into plain-language next steps in English and Kiswahili rather than raw charts.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <Button
                  size="lg"
                  className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green hover:bg-beeyield-green-dark text-white shadow-sm"
                  asChild
                >
                  <Link to="/pollination-request">
                    Request a quote
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-800 hover:border-beeyield-green hover:text-beeyield-green"
                  asChild
                >
                  <a href="#loop">
                    See how it works
                    <ArrowDown className="h-4 w-4" />
                  </a>
                </Button>
              </div>
            </div>

            {/* Right Illustrative Live Connected Hive Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-[0_18px_45px_rgba(18,38,30,0.08)]">
                <div className="flex items-center justify-between pb-4 border-b border-neutral-100">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                      Connected hive
                    </p>
                    <h2 className="text-lg font-bold text-neutral-900 mt-0.5">
                      Hive KIB-14 · Avocado block
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 py-5">
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 border border-neutral-200/70">
                    <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                      <Activity className="h-3.5 w-3.5 text-beeyield-green" />
                      Hive activity
                    </div>
                    <p className="text-lg font-bold text-neutral-900 mt-1">Normal</p>
                  </div>
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 border border-neutral-200/70">
                    <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                      <ShieldCheck className="h-3.5 w-3.5 text-beeyield-green" />
                      Colony strength (est.)
                    </div>
                    <p className="text-lg font-bold text-beeyield-green mt-1">Strong</p>
                  </div>
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 border border-neutral-200/70">
                    <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                      <Thermometer className="h-3.5 w-3.5 text-amber-600" />
                      Brood core (Apisense)
                    </div>
                    <p className="text-lg font-bold text-neutral-900 mt-1">35.1 °C</p>
                  </div>
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 border border-neutral-200/70">
                    <div className="flex items-center gap-1.5 text-xs text-neutral-500">
                      <Scale className="h-3.5 w-3.5 text-amber-600" />
                      PLIP 24h nectar gain
                    </div>
                    <p className="text-lg font-bold text-neutral-900 mt-1">+1.4 kg</p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-neutral-900">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-beeyield-green font-semibold">
                      Next field visit
                    </p>
                    <p className="text-sm font-bold text-neutral-900">Thursday · Kibwezi Team</p>
                  </div>
                  <span className="text-[11px] font-medium text-neutral-600">Illustrative view</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ HOW BEEYIELD TOOLS WORK (#loop) ═══ */}
      <section id="loop" className="py-20 bg-white border-b border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              How BeeYield Tools work
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
              Spot Early &rarr; Understand Clearly &rarr; Know What to Do.
            </h2>
            <p className="text-base text-neutral-600 mt-3 leading-relaxed">
              Even the most accurate prediction is useless if the beekeeper doesn&apos;t understand
              what to do with it. BeeYield turns subtle bee signals into practical next steps in
              English and Kiswahili, not raw charts.
            </p>
          </div>

          {/* Spot Early -> Understand Clearly -> Know What to Do Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-10">
            <div className="rounded-2xl border border-neutral-200 bg-[#F9F7F2] p-5 space-y-2">
              <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                1 · Spot Early
              </span>
              <h3 className="text-base font-bold text-neutral-900">Small signal changes</h3>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Sensors and 10-second audio checks notice subtle brood temperature dips, weight
                shifts, or hive sound changes days before dead larvae or empty boxes appear.
              </p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-[#F9F7F2] p-5 space-y-2">
              <span className="inline-flex items-center rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                2 · Understand Clearly
              </span>
              <h3 className="text-base font-bold text-neutral-900">Plain meaning, zero guesswork</h3>
              <p className="text-sm text-neutral-600 leading-relaxed">
                Instead of raw frequency graphs or unexplained scores, Ceba AI explains whether a
                colony is crowding to swarm, chilling overnight, or facing stress absconding.
              </p>
            </div>
            <div className="rounded-2xl border border-beeyield-green/35 bg-emerald-50/70 p-5 space-y-2">
              <span className="inline-flex items-center rounded-full bg-beeyield-green text-white px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">
                3 · Know What to Do
              </span>
              <h3 className="text-base font-bold text-neutral-900">Action steps (EN &amp; Kiswahili)</h3>
              <p className="text-sm text-neutral-700 leading-relaxed">
                Receive clear checklist steps in English or Kiswahili (e.g. &ldquo;Close drafts &amp;
                inspect within 24h&rdquo; / &ldquo;Funga mianya ya baridi, kagua ndani ya saa 24&rdquo;).
              </p>
            </div>
          </div>

          {/* Step Selector Pills */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
            {WORKFLOW_STEPS.map((item, idx) => {
              const active = idx === activeStepIdx;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveStepIdx(idx)}
                  className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                    active
                      ? "bg-emerald-50 text-neutral-900 border-beeyield-green shadow-md ring-1 ring-beeyield-green/30"
                      : "bg-[#F9F7F2] text-neutral-800 border-neutral-200 hover:border-beeyield-green/50"
                  }`}
                >
                  <span
                    className={`text-xs font-mono font-bold ${
                      active ? "text-beeyield-green" : "text-neutral-500"
                    }`}
                  >
                    Step {item.step}
                  </span>
                  <p className="text-sm sm:text-base font-bold mt-1">{item.label}</p>
                </button>
              );
            })}
          </div>

          {/* Active Step Detail Panel */}
          <div className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white border border-neutral-200 px-3 py-1 text-xs font-semibold text-neutral-700">
                <span>Step {currentStep.step}</span>
                <span className="text-neutral-300">·</span>
                <span className="text-beeyield-green">{currentStep.label}</span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                {currentStep.title}
              </h3>
              <p className="text-base text-neutral-600 leading-relaxed">
                {currentStep.description}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                {currentStep.chips.map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full bg-white border border-neutral-200 px-3.5 py-1.5 text-xs font-semibold text-neutral-700"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl bg-white border border-neutral-200 p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between text-xs text-neutral-500">
                  <span className="font-semibold text-neutral-800">{currentStep.metricLabel}</span>
                  <span>Observed · Forecast</span>
                </div>
                <div className="text-4xl font-bold text-[#12261E] tracking-tight">
                  {currentStep.metricValue}
                </div>
                {/* Clean Observed vs Forecast sparkline */}
                <svg viewBox="0 0 260 64" className="w-full h-16 overflow-visible" aria-hidden="true">
                  <path
                    d="M 4 50 Q 45 42, 82 32 T 155 20"
                    fill="none"
                    stroke="#1B9157"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 155 20 Q 195 16, 254 10"
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="2.5"
                    strokeDasharray="5 5"
                    strokeLinecap="round"
                  />
                  <circle cx="155" cy="20" r="4.5" fill="#12261E" />
                </svg>
                <p className="text-xs text-neutral-500 leading-relaxed">{currentStep.subNote}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ FOR GROWERS: BLOOM INTENSITY VS HIVE ACTIVITY ═══ */}
      <section className="py-20 bg-[#F9F7F2] border-b border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                For growers
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                Follow pollination across your crops.
              </h2>
              <p className="text-base text-neutral-600 leading-relaxed">
                Get a clear view of hive activity, flowering progress, and estimated pollination
                coverage in one place. Plan hive placement and spray safety with confidence
                throughout the season.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[200px]" asChild>
                  <Link to="/precision-pollination">
                    Pollination dashboard
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-800 hover:border-beeyield-green hover:text-beeyield-green"
                  asChild
                >
                  <Link to="/crops-we-pollinate">
                    Crops we pollinate
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900">
                      Bloom intensity vs hive activity
                    </h3>
                    <p className="text-xs text-neutral-500">Avocado &amp; Mango block · Weeks 1 to 12</p>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-neutral-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                      Bloom intensity
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-beeyield-green" />
                      Hive activity (est.)
                    </span>
                  </div>
                </div>

                {/* Clean SVG Chart */}
                <div className="rounded-2xl bg-[#F9F7F2] p-4 border border-neutral-200/70">
                  <svg viewBox="0 0 520 170" className="w-full h-44" role="img" aria-label="Bloom intensity versus hive activity across weeks 1 to 12">
                    {/* Peak flowering window highlight */}
                    <rect x="190" y="12" width="145" height="132" rx="8" fill="#FEF3C7" opacity="0.65" />
                    <text x="262" y="28" textAnchor="middle" fontSize="10" fontWeight="600" fill="#B45309">
                      Peak flowering window
                    </text>
                    {/* Grid lines */}
                    {[44, 80, 116, 144].map((y) => (
                      <line key={y} x1="20" y1={y} x2="500" y2={y} stroke="#E5E7EB" strokeWidth="1" />
                    ))}
                    {/* Bloom intensity curve */}
                    <path
                      d="M 24 138 C 90 132, 150 90, 215 48 C 260 22, 300 28, 345 64 C 395 104, 445 130, 496 138"
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    {/* Hive activity curve */}
                    <path
                      d="M 24 128 C 95 120, 155 82, 225 44 C 275 26, 320 34, 370 58 C 420 82, 460 100, 496 112"
                      fill="none"
                      stroke="#1B9157"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    {/* Week ticks */}
                    {["W1", "W3", "W5", "W7", "W9", "W12"].map((lbl, idx) => (
                      <text key={lbl} x={24 + idx * 94} y="162" fontSize="10" fill="#6B7280" textAnchor="middle">
                        {lbl}
                      </text>
                    ))}
                  </svg>
                </div>

                <div className="grid grid-cols-3 gap-3 mt-4">
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 text-center border border-neutral-200/70">
                    <p className="text-[11px] text-neutral-500">Bloom status</p>
                    <p className="text-base font-bold text-amber-700 mt-0.5">Peak</p>
                  </div>
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 text-center border border-neutral-200/70">
                    <p className="text-[11px] text-neutral-500">Hive strength (est.)</p>
                    <p className="text-base font-bold text-beeyield-green mt-0.5">Strong</p>
                  </div>
                  <div className="rounded-2xl bg-[#F9F7F2] p-3.5 text-center border border-neutral-200/70">
                    <p className="text-[11px] text-neutral-500">Estimated coverage</p>
                    <p className="text-base font-bold text-neutral-900 mt-0.5">86%</p>
                  </div>
                </div>

                <p className="text-[11px] text-neutral-400 mt-3">
                  Illustrative view and data. Coverage and forecasts are estimates; yield outcomes require harvest assessment.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ FOR PARTNERS & BRANDS: END-TO-END PROGRAMME ═══ */}
      <section className="py-20 bg-white border-b border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Programme Card */}
            <div className="lg:col-span-7 order-2 lg:order-1">
              <div className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] p-6 sm:p-7">
                <div className="flex items-center justify-between pb-4 border-b border-neutral-200/80">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                      Client programme · Season 2026
                    </p>
                    <p className="text-sm font-semibold text-neutral-700 mt-0.5">
                      3 counties · 12 active farm sites
                    </p>
                  </div>
                  <span className="rounded-full bg-white border border-neutral-200 px-3 py-1 text-xs font-medium text-neutral-600">
                    Updated today
                  </span>
                </div>

                <div className="space-y-2.5 my-5">
                  {[
                    { site: "Site A · Kibwezi Mango", status: "On track", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
                    { site: "Site B · Makueni Avocado", status: "Visit planned", tone: "bg-amber-50 text-amber-700 border-amber-200" },
                    { site: "Site C · Kitui Beans & Sunflower", status: "Report ready", tone: "bg-sky-50 text-sky-700 border-sky-200" },
                  ].map((row) => (
                    <div
                      key={row.site}
                      className="flex items-center justify-between rounded-2xl bg-white border border-neutral-200/80 px-4 py-3"
                    >
                      <span className="text-sm font-semibold text-neutral-900 flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-beeyield-green" />
                        {row.site}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${row.tone}`}>
                        {row.status}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-white border border-neutral-200/80 p-3.5">
                    <p className="text-[11px] text-neutral-500">Field activities</p>
                    <p className="text-lg font-bold text-neutral-900 mt-0.5">42 / 48</p>
                  </div>
                  <div className="rounded-2xl bg-white border border-neutral-200/80 p-3.5">
                    <p className="text-[11px] text-neutral-500">HoneyTrace records</p>
                    <p className="text-lg font-bold text-neutral-900 mt-0.5">423+</p>
                  </div>
                  <div className="rounded-2xl bg-white border border-neutral-200/80 p-3.5">
                    <p className="text-[11px] text-neutral-500">Indicators measured</p>
                    <p className="text-lg font-bold text-neutral-900 mt-0.5">9</p>
                  </div>
                </div>
                <p className="text-[11px] text-neutral-400 mt-3">Illustrative programme summary view</p>
              </div>
            </div>

            {/* Right Copy */}
            <div className="lg:col-span-5 order-1 lg:order-2 space-y-5">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                For brands &amp; partners
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                Follow your programmes end to end.
              </h2>
              <p className="text-base text-neutral-600 leading-relaxed">
                Our platform brings agreed field activities, HoneyTrace provenance records, and
                measured biodiversity indicators into one verifiable view.
              </p>
              <ul className="space-y-2.5 text-sm">
                <li>
                  <Link to="/partners" className="inline-flex items-center gap-2 font-semibold text-neutral-900 hover:text-beeyield-green transition-colors">
                    <CheckCircle2 className="h-4 w-4 text-beeyield-green shrink-0" />
                    Procurement tracks delivery at origin.
                  </Link>
                </li>
                <li>
                  <Link to="/esg" className="inline-flex items-center gap-2 font-semibold text-neutral-900 hover:text-beeyield-green transition-colors">
                    <CheckCircle2 className="h-4 w-4 text-beeyield-green shrink-0" />
                    Sustainability reports progress with measured ESG indicators.
                  </Link>
                </li>
                <li>
                  <Link to="/traceability" className="inline-flex items-center gap-2 font-semibold text-neutral-900 hover:text-beeyield-green transition-colors">
                    <CheckCircle2 className="h-4 w-4 text-beeyield-green shrink-0" />
                    HoneyTrace builds stories grounded in QR-verified evidence.
                  </Link>
                </li>
              </ul>
              <div className="pt-2">
                <Button
                  size="lg"
                  className="h-12 w-full sm:w-auto sm:min-w-[220px] bg-beeyield-green hover:bg-beeyield-green-dark text-white"
                  asChild
                >
                  <Link to="/partners">
                    Explore partner programmes
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ DEPLOYED IOT HARDWARE PHOTOS: APISENSE IN-HIVE & PLIP ═══ */}
      <section
        id="iot-devices"
        className="scroll-mt-24 py-20 bg-white border-b border-neutral-200/80"
      >
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              Verified Field Hardware • Makueni County
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
              Our Deployed IoT Devices: Apisense In-Hive &amp; PLIP
            </h2>
            <p className="text-base text-neutral-600 mt-3 leading-relaxed">
              Inspect each physical IoT device operating across our 21 live units in Makueni: 20
              biocompatible Apisense VitalSensor in-hive units alongside 1 deployed BeeYield
              Pollination &amp; Land Intelligence Platform (PLIP) cellular field station paired with
              2 Intelligent Hives load-cell weight scales and an off-grid solar LTE gateway.
            </p>
          </div>

          {/* Group 1: Apisense In-Hive IoT Photos */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-beeyield-green/10 px-3 py-1 text-xs font-bold text-beeyield-green">
                  <Radio className="h-3.5 w-3.5" />
                  Apisense In-Hive IoT (Poland Partner)
                </span>
                <span className="text-xs font-semibold text-neutral-600">
                  20 Live In-Hive Units • Langstroth &amp; Kenyan Log Hives
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <figure className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] overflow-hidden shadow-sm">
                <div className="aspect-[16/10] bg-neutral-100 overflow-hidden">
                  <img
                    src="/images/story/apisense-bees-closeup-2.png"
                    alt="Apisense VitalSensor IoT device mounted inside a working Makueni honey bee colony"
                    width={461}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="p-5 space-y-2 bg-white border-t border-neutral-200/80">
                  <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                    In-Hive Device 01 · Apisense VitalSensor
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900">
                    Apisense VitalSensor Inside a Live Colony
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    Biocompatible in-hive sensor mounted directly in the brood zone, monitoring
                    brood core temperature (34 to 36 °C), relative humidity, and internal acoustics
                    24/7 with zero disruption to comb building.
                  </p>
                </figcaption>
              </figure>

              <figure className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] overflow-hidden shadow-sm">
                <div className="aspect-[16/10] bg-neutral-100 overflow-hidden">
                  <img
                    src="/images/story/apisense-bees-cluster-1.png"
                    alt="Honey bees clustering naturally across the biocompatible Apisense in-hive sensor"
                    width={461}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="p-5 space-y-2 bg-white border-t border-neutral-200/80">
                  <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-800">
                    In-Hive Device 02 · Brood Cluster Telemetry
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900">
                    Zero-Disruption Brood Thermoregulation Screening
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    Worker bees cluster directly across the sensor enclosure under 38 °C Makueni
                    dryland heat. Apisense VOC/acoustic models reported up to 95% disease
                    recognition in laboratory validation (Stasiowska et al.,{" "}
                    <em>Sensors</em> 2026; doi:10.3390/s26227162) alongside active Makueni 2026
                    field trials as a Tier 1 screening aid.
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>

          {/* Group 2: PLIP In-Land Station, Under-Hive Scale & Solar Gateway Photos */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                  <Scale className="h-3.5 w-3.5" />
                  Deployed PLIP &amp; Intelligent Hives (Poland) Hardware
                </span>
                <span className="text-xs font-semibold text-neutral-600">
                  1 PLIP Cellular Station • 2 Paired 150 kg Load-Cell Scales • Off-Grid Solar LTE
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              <figure className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] overflow-hidden shadow-sm">
                <div className="aspect-[16/10] bg-neutral-100 overflow-hidden">
                  <img
                    src="/images/beehub/queen-product-detail.png"
                    alt="PLIP In-Land Station rugged field hardware enclosure for semi-arid farms"
                    width={1024}
                    height={682}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="p-5 space-y-2 bg-white border-t border-neutral-200/80">
                  <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900">
                    PLIP Device 01 · In-Land Station
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900">
                    PLIP In-Land Field Station
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    IP66 weatherproof farm unit with GPS anti-theft protection and up to 5
                    months solar + battery autonomy for remote semi-arid farm corridors.
                  </p>
                </figcaption>
              </figure>

              <figure className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] overflow-hidden shadow-sm">
                <div className="aspect-[16/10] bg-neutral-100 overflow-hidden">
                  <img
                    src="/images/pollination/hive-scale-loadcell.png"
                    alt="PLIP under-hive aluminium load-cell weight scale measuring hive mass"
                    width={1024}
                    height={461}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="p-5 space-y-2 bg-white border-t border-neutral-200/80">
                  <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900">
                    PLIP Device 02 · Hive Weight Scale
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900">
                    Under-Hive Load-Cell Scale
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    150 kg capacity at 0.1 kg precision with 25-hour Meikle weight detrending to
                    verify daily nectar flow, swarm exodus drops, and 50/50 honey surplus.
                  </p>
                </figcaption>
              </figure>

              <figure className="rounded-3xl border border-neutral-200 bg-[#F9F7F2] overflow-hidden shadow-sm">
                <div className="aspect-[16/10] bg-neutral-100 overflow-hidden">
                  <img
                    src="/images/pollination/beeyield-apisense-gateway-field.png"
                    alt="Off-grid solar LTE apiary gateway with antenna deployed in Makueni drylands"
                    width={461}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <figcaption className="p-5 space-y-2 bg-white border-t border-neutral-200/80">
                  <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-900">
                    PLIP Device 03 · Solar LTE Gateway
                  </span>
                  <h3 className="text-lg font-bold text-neutral-900">
                    Off-Grid Solar LTE Gateway
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    Aggregates multi-hive radio telemetry across rural Makueni farms and streams
                    encrypted LTE-M / NB-IoT packets directly to BeeYield Cloud with zero Wi-Fi.
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ OUR TECHNOLOGY: FULL BEEYIELD TECH STACK ═══ */}
      <section className="py-20 bg-[#F9F7F2] border-b border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              Our Technology
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
              Meet the BeeYield platform behind your programme.
            </h2>
            <p className="text-base text-neutral-600 mt-3 leading-relaxed">
              Every device and AI layer supports our field beekeepers and partner farms, from
              in-hive telemetry and smartphone Image AI to QR-verified honey provenance.
            </p>
          </div>

          {/* ── Live Platform Screenshots (2x2 Real Product Showcase) ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* 1. Hive Inspections & Colony Diagnostics */}
            <div className="rounded-3xl border border-neutral-200 bg-white overflow-hidden flex flex-col justify-between shadow-sm hover:border-beeyield-green/40 transition-colors">
              <div>
                <div className="bg-[#FAF8F3] border-b border-neutral-200/80 p-3">
                  <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
                    <img
                      src="/images/tools/inspections-diagnostics.png"
                      alt="BeeYield Hive Inspections and Colony Diagnostics ledger showing 140+ verified colonies and FrameSense scan results"
                      width={1024}
                      height={464}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-56 sm:h-64 object-cover object-left-top"
                    />
                  </div>
                </div>
                <div className="p-6">
                  <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                    Colony Diagnostics Ledger
                  </span>
                  <h3 className="text-xl font-bold text-neutral-900 mt-1">
                    Hive Inspections &amp; FrameSense v2 Diagnostics
                  </h3>
                  <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                    Track all 140+ verified colonies in one diagnostic ledger, logging Varroa mite
                    loads, queen status, FrameSense v2 (3-pass 4.9 mm) scan verdicts, and flagged
                    colonies requiring Tier 2 physical confirmation.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-6">
                <Link
                  to="/beeyield-dashboard"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-beeyield-green hover:text-beeyield-green-dark"
                >
                  Open Diagnostic Ledger <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* 2. BeeVision CV Lab */}
            <div className="rounded-3xl border border-neutral-200 bg-white overflow-hidden flex flex-col justify-between shadow-sm hover:border-beeyield-green/40 transition-colors">
              <div>
                <div className="bg-[#FAF8F3] border-b border-neutral-200/80 p-3">
                  <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
                    <img
                      src="/images/tools/beevision-cv-lab.jpg"
                      alt="BeeVision CV Lab interface for Varroa mites, DWV, brood frame scanning, and entrance video tracking"
                      width={1024}
                      height={700}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-56 sm:h-64 object-cover object-left-top"
                    />
                  </div>
                </div>
                <div className="p-6">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                    Computer Vision Lab · BeeVision v3.0 / BeeHealthAI
                  </span>
                  <h3 className="text-xl font-bold text-neutral-900 mt-1">
                    Image Analysis (FrameSense v2 &amp; Entrance AI)
                  </h3>
                  <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                    Upload bee, entrance, or brood frame photos for BeeVision v3.0 / BeeHealthAI +
                    FrameSense v2 (3-pass 4.9 mm <em>A. m. scutellata</em>) Tier 1 screening of
                    Varroa mites, Deformed Wing Virus, brood pattern gaps, and entrance foraging
                    traffic.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-6">
                <Link
                  to="/diseases"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-beeyield-green hover:text-beeyield-green-dark"
                >
                  Explore Colony Health <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* 3. Ceba AI Copilot */}
            <div className="rounded-3xl border border-neutral-200 bg-white overflow-hidden flex flex-col justify-between shadow-sm hover:border-beeyield-green/40 transition-colors">
              <div>
                <div className="bg-[#FAF8F3] border-b border-neutral-200/80 p-3">
                  <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
                    <img
                      src="/images/tools/ceba-ai.png"
                      alt="Ceba AI interface answering live hive activity, harvest batches, weather, and IoT sensor intelligence queries"
                      width={1024}
                      height={327}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-56 sm:h-64 object-cover object-left-top"
                    />
                  </div>
                </div>
                <div className="p-6">
                  <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                    AI-Supported Recommendations · Web (EN/SW/FI) &amp; WhatsApp (EN/SW)
                  </span>
                  <h3 className="text-xl font-bold text-neutral-900 mt-1">Ceba AI Copilot</h3>
                  <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                    Grounded directly in each user&apos;s live hive telemetry, harvest batches,
                    10-minute weather flight windows, and COLOSS organic IPM protocols, available on
                    the Web Dashboard (EN/SW/FI) and directly inside WhatsApp (EN/SW) with voice
                    notes, comb photo checks, and 12h/2h orchard spray warnings.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-6 flex flex-wrap items-center gap-4">
                <Link
                  to="/whatsapp"
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 text-sm font-semibold text-beeyield-green hover:bg-emerald-100 transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  Use Ceba AI on WhatsApp <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/beeyield-dashboard"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-700 hover:text-beeyield-green"
                >
                  Launch Web Copilot <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            {/* 4. Acoustic Audit */}
            <div className="rounded-3xl border border-neutral-200 bg-white overflow-hidden flex flex-col justify-between shadow-sm hover:border-beeyield-green/40 transition-colors">
              <div>
                <div className="bg-[#FAF8F3] border-b border-neutral-200/80 p-3">
                  <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
                    <img
                      src="/images/tools/acoustic-audit.png"
                      alt="BeeYield Acoustic Audit on-device bee-sound disease detection tool calibrated for East African honey bees"
                      width={1024}
                      height={599}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-56 sm:h-64 object-cover object-left-top"
                    />
                  </div>
                </div>
                <div className="p-6">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                    BeeSound Edge Acoustics v5.0 (Browser Runtime v3.0)
                  </span>
                  <h3 className="text-xl font-bold text-neutral-900 mt-1">
                    Sound Analysis (On-Device Audio)
                  </h3>
                  <p className="text-sm text-neutral-600 mt-2 leading-relaxed">
                    Record or upload a 10 to 30 second entrance sample calibrated for{" "}
                    <em>A. m. scutellata</em> (East Africa) across Langstroth and log hives to
                    screen colony stress, queen piping, and disease signatures on-device.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-6">
                <Link
                  to="/beeyield-dashboard"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-beeyield-green hover:text-beeyield-green-dark"
                >
                  Try Sound Analysis <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>

          {/* ── Connected Hardware, Provenance & Agronomy (4-Card Strip) ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Apisense In-Hive IoT */}
            <div className="rounded-3xl border border-neutral-200 bg-white p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-neutral-900 mb-4">
                  <div className="flex items-center justify-between text-[11px] text-beeyield-green font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Radio className="h-3.5 w-3.5" />
                      Apisense
                    </span>
                    <span>20 Live</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2.5 text-center">
                    <div className="rounded-xl bg-white border border-emerald-200/80 p-2">
                      <p className="text-[10px] text-neutral-500">Brood</p>
                      <p className="text-sm font-bold text-neutral-900">35.1 °C</p>
                    </div>
                    <div className="rounded-xl bg-white border border-emerald-200/80 p-2">
                      <p className="text-[10px] text-neutral-500">Uptime</p>
                      <p className="text-sm font-bold text-beeyield-green">99.9%</p>
                    </div>
                  </div>
                </div>
                <h3 className="text-base font-bold text-neutral-900">Apisense In-Hive IoT</h3>
                <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                  Brood thermometry, humidity, and hive-air chemistry inside both Langstroth and
                  traditional carved Kenyan log hives.
                </p>
              </div>
              <Link
                to="/precision-pollination"
                className="inline-flex items-center gap-1 text-xs font-semibold text-beeyield-green hover:text-beeyield-green-dark mt-4"
              >
                Explore In-Hive IoT <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Deployed PLIP & Intelligent Hives Scales */}
            <div className="rounded-3xl border border-neutral-200 bg-white p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="rounded-2xl bg-[#F9F7F2] border border-neutral-200 p-3.5 mb-4">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-700">
                    <span className="inline-flex items-center gap-1">
                      <Scale className="h-3.5 w-3.5 text-amber-600" />
                      Deployed PLIP
                    </span>
                    <span className="text-beeyield-green">1 Unit + 2 Scales</span>
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between">
                    <p className="text-xl font-bold text-neutral-900">42.6 kg</p>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                      +1.4 kg
                    </span>
                  </div>
                </div>
                <h3 className="text-base font-bold text-neutral-900">
                  Deployed PLIP &amp; Intelligent Hives Scales
                </h3>
                <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                  1 deployed BeeYield PLIP cellular field station paired with 2 Intelligent Hives
                  (Poland) 150 kg IP66 aluminium load-cell scales (0.1 kg precision, 25h Meikle
                  detrending).
                </p>
              </div>
              <Link
                to="/in-land-pollination"
                className="inline-flex items-center gap-1 text-xs font-semibold text-beeyield-green hover:text-beeyield-green-dark mt-4"
              >
                Explore PLIP Platform <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* HoneyTrace QR */}
            <div className="rounded-3xl border border-neutral-200 bg-white p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="rounded-2xl bg-[#F9F7F2] border border-neutral-200 p-3.5 mb-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-mono text-neutral-500">BATCH ID</p>
                      <p className="text-xs font-bold text-neutral-900">BEE-2026-01-0418</p>
                    </div>
                    <div className="h-8 w-8 rounded-lg bg-emerald-100 border border-emerald-200 text-beeyield-green flex items-center justify-center">
                      <QrCode className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="text-[11px] font-semibold text-beeyield-green mt-2">
                    16.8% Moisture · Grade A ✓
                  </p>
                </div>
                <h3 className="text-base font-bold text-neutral-900">HoneyTrace QR</h3>
                <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                  Tamper-evident QR batch verification linking every raw honey jar to origin apiary
                  and 50/50 ethical harvest records.
                </p>
              </div>
              <Link
                to="/traceability"
                className="inline-flex items-center gap-1 text-xs font-semibold text-beeyield-green hover:text-beeyield-green-dark mt-4"
              >
                Verify a Batch <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Crop Database & Bee Academy */}
            <div className="rounded-3xl border border-neutral-200 bg-white p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="rounded-2xl bg-[#F9F7F2] border border-neutral-200 p-3 mb-4">
                  <div className="grid grid-cols-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400 pb-1 border-b border-neutral-200">
                    <span>Crop</span>
                    <span className="text-right">Bee need</span>
                  </div>
                  <div className="divide-y divide-neutral-200/70">
                    {CROP_DATABASE.slice(0, 3).map((row) => (
                      <div key={row.crop} className="grid grid-cols-2 py-1 text-[11px] text-neutral-700">
                        <span className="font-semibold text-neutral-900">{row.crop}</span>
                        <span className="text-right font-semibold text-beeyield-green">{row.need}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <h3 className="text-base font-bold text-neutral-900">Crop Database &amp; Academy</h3>
                <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">
                  East African crop stocking guides paired with Bee Academy field training and
                  colony management manuals.
                </p>
              </div>
              <Link
                to="/crops-we-pollinate"
                className="inline-flex items-center gap-1 text-xs font-semibold text-beeyield-green hover:text-beeyield-green-dark mt-4"
              >
                Explore Crop Guides <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ OUR EXPERTISE + CLOSING DEMO CTA ═══ */}
      <section className="py-20 bg-white">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              Our expertise
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
              Sensors spot the signal. Plain guidance drives the action.
            </h2>
            <p className="text-base text-neutral-600 mt-3 leading-relaxed">
              BeeYield pairs connected technology with consulting, local hive management, farmer
              training, and season-long follow-up so every early alert becomes a clear, confident
              step in the field.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-14">
            {EXPERTISE_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-neutral-200 bg-[#F9F7F2] p-6 space-y-3"
                >
                  <div className="h-10 w-10 rounded-xl bg-beeyield-green/12 text-beeyield-green flex items-center justify-center">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-neutral-900">{item.title}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">{item.description}</p>
                </div>
              );
            })}
          </div>

          {/* Closing CTA Banner */}
          <div className="rounded-3xl bg-gradient-to-br from-emerald-50 via-white to-amber-50/70 border border-emerald-200 px-6 py-8 sm:px-10 sm:py-10 text-neutral-900 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 shadow-sm">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                BeeYield · Your Partner in Pollination
              </p>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
                Ready to see connected pollination in action?
              </h3>
              <p className="text-sm sm:text-base text-neutral-700 leading-relaxed">
                Whether you manage a single farm or a programme across sourcing counties, we will
                show how BeeYield Tools can support your team.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto shrink-0">
              <Button
                size="lg"
                className="h-12 w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green text-white hover:bg-beeyield-green-dark font-bold"
                asChild
              >
                <Link to="/contact">
                  Request a tech demo
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50"
                asChild
              >
                <Link to="/beeyield-dashboard">
                  <Wind className="h-4 w-4" />
                  Live Dashboard
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ DIAGNOSTIC TOOLS COMPARISON & AUTHORITATIVE CITATIONS ═══ */}
      <section className="py-16 sm:py-20 bg-[#FAFAF8] border-t border-neutral-200/80">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
          <ComparisonTable
            id="diagnostic-tools-comparison"
            caption="BeeYield Diagnostic Tools: Side-by-Side Comparison"
            subtext="How BeeVision v3.0 + FrameSense v2, BeeSound Edge Acoustics v5.0, Apisense IoT, and Deployed PLIP + Intelligent Hives Scales work together across colony health and pollination management."
            columns={["Diagnostic Tool", "Primary Input", "Key Signals Detected", "Ideal Field Use"]}
            rows={[
              {
                feature: "BeeVision v3.0 / BeeHealthAI + FrameSense v2",
                values: [
                  "Smartphone brood frame and entrance photos (3-pass 4.9 mm A. m. scutellata pipeline)",
                  "Varroa mites, Deformed Wing Virus indicators, brood pattern gaps, and natural 4.9 mm worker cell sizing",
                  "Tier 1 apiary screening during routine inspections; flagged hives confirmed via COLOSS physical checks",
                ],
              },
              {
                feature: "BeeSound Edge Acoustics v5.0 (Browser v3.0)",
                values: [
                  "10 to 30 second entrance or brood audio clip recorded on-device",
                  "Swarm preparation piping, queenlessness shifts, robbing agitation, and thermal stress harmonics",
                  "Fast non-invasive Tier 1 acoustic screening across Langstroth and carved Kenyan log hives",
                ],
              },
              {
                feature: "Apisense IoT (20 Live VitalSensors)",
                values: [
                  "Biocompatible in-hive VitalSensor mounted between brood frames",
                  "Continuous brood core temperature (34 to 36 °C), humidity, VOC/CO2/NOx air chemistry, and acoustics",
                  "24/7 early Tier 1 risk warning (lab validation: Stasiowska et al., Sensors 2026) across 20 live Makueni hives",
                ],
              },
              {
                feature: "Deployed PLIP Station & Intelligent Hives Scales",
                values: [
                  "1 BeeYield PLIP cellular field station paired with 2 Intelligent Hives 150 kg IP66 load-cell scales",
                  "0.1 kg hive mass trends, 25-hour Meikle nectar-flow detrending, swarm weight drops, and ambient weather",
                  "Off-grid commercial orchards tracking daily nectar flow, 50/50 surplus, and pollination readiness",
                ],
              },
            ]}
          />

          {/* East African A. m. scutellata 4.9 mm Calibration Note */}
          <div className="rounded-3xl border border-emerald-200 bg-white p-6 sm:p-8 shadow-xs space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              East African Subspecies Calibration · Apis mellifera scutellata
            </div>
            <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
              Why BeeYield Calibrates to 4.9 mm Cells &amp; Tropical Field Behavior
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-neutral-600 leading-relaxed">
              <div className="rounded-2xl bg-[#F9F7F2] border border-neutral-200/80 p-4 space-y-1.5">
                <p className="font-bold text-neutral-900">4.9 mm Natural Worker Cell Size</p>
                <p>
                  FrameSense v2&apos;s 3-pass vision pipeline is calibrated to native{" "}
                  <em>A. m. scutellata</em> 4.9 mm worker brood cells rather than 5.4 mm European
                  foundation, preventing miscounted brood area and false spotty-brood alerts.
                </p>
              </div>
              <div className="rounded-2xl bg-[#F9F7F2] border border-neutral-200/80 p-4 space-y-1.5">
                <p className="font-bold text-neutral-900">Shorter Post-Capping &amp; Hygienic Uncapping</p>
                <p>
                  Shorter pupal capping (~11.5 to 12 days) and strong grooming/uncapping confer
                  partial <em>Varroa</em> tolerance, so multi-modal corroboration prevents
                  unnecessary miticide use or premature requeening.
                </p>
              </div>
              <div className="rounded-2xl bg-[#F9F7F2] border border-neutral-200/80 p-4 space-y-1.5">
                <p className="font-bold text-neutral-900">Dry-Season Absconding vs Swarming</p>
                <p>
                  PLIP 25-hour Meikle weight detrending and BeeSound Edge Acoustics v5.0 separate
                  dearth- or predator-driven absconding (<em>Dorylus</em> ants, heat stress) from
                  reproductive swarming.
                </p>
              </div>
            </div>
          </div>

          {/* COLOSS BEEBOOK Diagnostic Ladder */}
          <ComparisonTable
            id="coloss-diagnostic-ladder"
            caption="COLOSS BEEBOOK Diagnostic Ladder: Tier 1 AI Screening vs Tier 2 Confirmation"
            subtext="BeeYield AI tools operate strictly as Tier 1 non-invasive screening aids and never replace Tier 2 COLOSS BEEBOOK confirmatory field or laboratory protocols."
            columns={["Diagnostic Tier", "BeeYield Tools / Protocol", "What It Measures", "Decision Boundary"]}
            rows={[
              {
                feature: "Tier 1 · Non-Invasive AI Screening",
                values: [
                  "Apisense VitalSensor (VOC/thermal), BeeVision v3.0 / FrameSense v2, BeeSound Edge Acoustics v5.0 (Web v3.0)",
                  "Early VOC anomalies, brood temperature/humidity drift, frame photo indicators, and acoustic stress harmonics",
                  "Triggers prioritized inspection alerts (Stasiowska et al., Sensors 2026 lab validation + Makueni 2026 field trials); never initiates chemical treatment or hive destruction alone",
                ],
              },
              {
                feature: "Tier 2 · COLOSS Field Confirmation",
                values: [
                  "COLOSS BEEBOOK 300-bee alcohol/soap wash, matchstick ropiness test, brood comb inspection, optical refractometer",
                  "Quantitative phoretic Varroa percentage (>3% action threshold), AFB/EFB clinical signs, and honey moisture (<18% internal Grade A; ≤20.0% KS EAS 36:2020)",
                  "Confirms threshold-based organic IPM (oxalic/formic acid or thymol outside active supers) or quarantine",
                ],
              },
              {
                feature: "Tier 2 · Accredited Lab Verification",
                values: [
                  "Veterinary microbiology/PCR (AFB, EFB, Nosema, viral loads) and EA-IRMS / NMR honey authenticity assays",
                  "Definitive pathogen identification and botanical/geographic authenticity verification",
                  "Mandatory before statutory AFB destruction notices or export laboratory certification",
                ],
              },
            ]}
          />

          {/* ═══ IOT IN BEEKEEPING: PROBLEM-TO-SENSOR MATRIX ═══ */}
          <div
            id="iot-beekeeping-problem-matrix"
            className="scroll-mt-24 rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-sm space-y-8"
          >
            <div className="max-w-3xl space-y-2.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-beeyield-green/25 bg-beeyield-green/10 px-3 py-1 text-xs font-bold text-beeyield-green-dark">
                <Radio className="h-3.5 w-3.5 text-beeyield-green" />
                IoT in Beekeeping · Practical Field Playbook
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
                IoT in Beekeeping: How Each Sensor Solves a Real Apiary Problem
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                With seasonal honey bee colony loss reaching 27.2% in Kenya (icipe 2023/24) and
                21.3% across nine Sub-Saharan African countries (PLOS ONE 2022/23), periodic visual
                checks alone miss fast-moving threats. Across 140+ managed Langstroth hives in
                Kibwezi, Makueni County, BeeYield&apos;s 21 live IoT units map every apiary risk to
                a dedicated sensor stack and a plain-language Ceba AI action.
              </p>
            </div>

            <div className="w-full overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
              <table
                className="w-full min-w-[680px] text-left border-collapse"
                aria-label="IoT in Beekeeping problem-to-sensor matrix"
              >
                <thead>
                  <tr className="bg-[#F9F7F2] border-b border-neutral-200">
                    <th
                      scope="col"
                      className="px-4 sm:px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-neutral-900 w-[23%]"
                    >
                      Apiary Problem
                    </th>
                    <th
                      scope="col"
                      className="px-4 sm:px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-neutral-800 w-[39%]"
                    >
                      BeeYield &amp; Partner IoT Sensor + AI Stack
                    </th>
                    <th
                      scope="col"
                      className="px-4 sm:px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-beeyield-green-dark w-[38%]"
                    >
                      Plain-Language Ceba AI Outcome
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-sm">
                  <tr className="bg-white">
                    <th scope="row" className="px-4 sm:px-5 py-4 align-top font-semibold text-neutral-900">
                      <div className="flex items-start gap-2.5">
                        <Thermometer className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-neutral-900">Varroa &amp; Brood Disease</p>
                          <p className="text-xs font-normal text-neutral-500 mt-1">
                            Silent mite build-up and brood chill before visible comb collapse
                          </p>
                        </div>
                      </div>
                    </th>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Apisense VitalSensor</strong> (brood core
                      34–36 °C, humidity, VOC/gas chemistry; Stasiowska et al.,{" "}
                      <em>Sensors</em> 2026 lab validation up to 95% recognition / 85% spread
                      prediction + 2026 Makueni trials) paired with{" "}
                      <strong className="text-neutral-900">BeeVision v3.0 / FrameSense v2</strong>{" "}
                      (3-pass 4.9 mm <em>A. m. scutellata</em> comb scoring).
                    </td>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-800 leading-relaxed">
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <span>
                          Triggers a prioritized Tier 2 COLOSS BEEBOOK 300-bee alcohol/soap wash or
                          matchstick ropiness check, guiding 100% synthetic-miticide-free organic
                          IPM on Web (EN/SW/FI) or WhatsApp (EN/SW).
                        </span>
                      </div>
                    </td>
                  </tr>

                  <tr className="bg-[#F9F7F2]">
                    <th scope="row" className="px-4 sm:px-5 py-4 align-top font-semibold text-neutral-900">
                      <div className="flex items-start gap-2.5">
                        <Activity className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-neutral-900">Swarming &amp; Absconding</p>
                          <p className="text-xs font-normal text-neutral-500 mt-1">
                            Sudden tropical colony departure cutting pollination force at 10–20% bloom
                          </p>
                        </div>
                      </div>
                    </th>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">Apisense VitalSensor</strong> internal
                      acoustics + <strong className="text-neutral-900">BeeSound Edge Acoustics v5.0</strong>{" "}
                      (browser runtime v3.0, 10-second check) +{" "}
                      <strong className="text-neutral-900">Intelligent Hives</strong> load-cell
                      scales fused via <strong className="text-neutral-900">4-Modality Colony Fusion</strong>{" "}
                      &amp; Pan-African 7-AEZ calibration.
                    </td>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-800 leading-relaxed">
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <span>
                          Distinguishes reproductive swarming from heat-, dearth-, or ant-driven
                          absconding—prompting timely splits of strong 16-frame hives, supering, or
                          stand shade checks before bees leave.
                        </span>
                      </div>
                    </td>
                  </tr>

                  <tr className="bg-white">
                    <th scope="row" className="px-4 sm:px-5 py-4 align-top font-semibold text-neutral-900">
                      <div className="flex items-start gap-2.5">
                        <Scale className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-neutral-900">Nectar Dearth &amp; Robbing</p>
                          <p className="text-xs font-normal text-neutral-500 mt-1">
                            Dry-season starvation, robbing frenzies, or pulling unripe honey
                          </p>
                        </div>
                      </div>
                    </th>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">BeeYield PLIP</strong> cellular field
                      station paired with 2 <strong className="text-neutral-900">Intelligent Hives</strong>{" "}
                      under-hive load-cell scales (up to 150 kg at 0.1 kg precision) running{" "}
                      <strong className="text-neutral-900">25-hour Meikle weight detrending</strong>.
                    </td>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-800 leading-relaxed">
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <span>
                          Pinpoints daily nectar-flow transitions and abrupt robbing weight drops,
                          enforcing BeeYield&apos;s 50/50 Ethical Harvest Rule (&ldquo;the bees
                          always eat first&rdquo;) and timely entrance reduction.
                        </span>
                      </div>
                    </td>
                  </tr>

                  <tr className="bg-[#F9F7F2]">
                    <th scope="row" className="px-4 sm:px-5 py-4 align-top font-semibold text-neutral-900">
                      <div className="flex items-start gap-2.5">
                        <Radio className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-neutral-900">Rural Off-Grid Blind Spots</p>
                          <p className="text-xs font-normal text-neutral-500 mt-1">
                            Remote semi-arid orchards with no mains power, Wi-Fi, or theft watch
                          </p>
                        </div>
                      </div>
                    </th>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">BeeYield PLIP</strong> solar IP66
                      cellular gateway (<strong className="text-neutral-900">LTE-M / NB-IoT</strong>{" "}
                      with offline buffering) +{" "}
                      <strong className="text-neutral-900">Apisense VitalSensor</strong> GPS/theft
                      alerts, reinforced by Project Panda Miti shade trees (up to 6 °C cooling).
                    </td>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-800 leading-relaxed">
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <span>
                          Sends instant WhatsApp theft, heat-spike, and connectivity summaries from
                          distant stands so field teams dispatch only to hives requiring hands-on
                          intervention.
                        </span>
                      </div>
                    </td>
                  </tr>

                  <tr className="bg-white">
                    <th scope="row" className="px-4 sm:px-5 py-4 align-top font-semibold text-neutral-900">
                      <div className="flex items-start gap-2.5">
                        <QrCode className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-neutral-900">Honey Authenticity</p>
                          <p className="text-xs font-normal text-neutral-500 mt-1">
                            Adulteration, heat damage, and unverifiable jar origins
                          </p>
                        </div>
                      </div>
                    </th>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-700 leading-relaxed">
                      <strong className="text-neutral-900">HoneyTrace QR</strong> batch ledger
                      linking live <strong className="text-neutral-900">PLIP</strong> harvest
                      windows, cold extraction (&lt;35 °C), and optical refractometer moisture
                      (&lt;18%; 2026 avg 16.8% vs Codex CXS 12-1981 &amp; KEBS KS EAS 36:2020
                      ≤20.0%).
                    </td>
                    <td className="px-4 sm:px-5 py-4 align-top text-neutral-800 leading-relaxed">
                      <div className="flex items-start gap-2">
                        <MessageCircle className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                        <span>
                          Publishes a scannable batch passport across 843.0 kg and 423 verified
                          batches (2020–2026), proving raw Makueni origin and zero synthetic
                          miticides.
                        </span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-xs text-neutral-700 leading-relaxed">
              <ShieldCheck className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
              <p>
                <strong className="text-neutral-900">Tier 1 Screening Boundary:</strong> BeeVision,
                FrameSense, BeeSound, and in-hive VitalSensor alerts are non-invasive Tier 1
                screening aids that complement and never replace Tier 2 COLOSS BEEBOOK confirmatory
                physical inspections (300-bee wash, matchstick ropiness test, or refractometer).
              </p>
            </div>

            {/* Related IoT in Beekeeping Field Journal Articles */}
            <div className="space-y-4 pt-2 border-t border-neutral-200/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg sm:text-xl font-bold text-neutral-900 flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-beeyield-green" />
                  Deep Dives on IoT in Beekeeping (Field Journal)
                </h3>
                <Link
                  to="/blogs"
                  className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green hover:underline"
                >
                  All Field Journal Guides
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Link
                  to="/blogs/top-iot-applications-in-modern-beekeeping"
                  className="group rounded-2xl border border-neutral-200 bg-[#F9F7F2] p-5 hover:border-beeyield-green/50 hover:bg-white transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <span className="inline-flex items-center rounded-full bg-beeyield-green/10 px-2.5 py-0.5 text-[11px] font-bold text-beeyield-green-dark">
                      IoT Applications Guide
                    </span>
                    <h4 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug">
                      Top IoT Applications in Modern Beekeeping
                    </h4>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      How brood thermal probes, VOC gas chemistry, edge acoustics, and load-cell
                      scales replace guesswork across commercial apiaries.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                    Read guide
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>

                <Link
                  to="/blogs/smart-hive-telemetry-preventing-swarming-robbing-absconding-east-africa"
                  className="group rounded-2xl border border-neutral-200 bg-[#F9F7F2] p-5 hover:border-beeyield-green/50 hover:bg-white transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <span className="inline-flex items-center rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      East African Telemetry
                    </span>
                    <h4 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug">
                      Preventing Swarming, Robbing &amp; Absconding with Smart Hive Telemetry
                    </h4>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      Combining VitalSensors, BeeSound v5.0, and 25-hour Meikle detrending to retain
                      strong <em>A. m. scutellata</em> colonies through bloom and dearth.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                    Read guide
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>

                <Link
                  to="/blogs/off-grid-iot-apiary-architecture-solar-lte-multi-sensor-fusion"
                  className="group rounded-2xl border border-neutral-200 bg-[#F9F7F2] p-5 hover:border-beeyield-green/50 hover:bg-white transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Off-Grid Architecture
                    </span>
                    <h4 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug">
                      Off-Grid IoT Apiary Architecture: Solar LTE-M &amp; Multi-Sensor Fusion
                    </h4>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      Inside BeeYield&apos;s solar IP66 PLIP cellular station, NB-IoT offline
                      buffering, and 4-Modality Colony Fusion for rural farms.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                    Read guide
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </div>
            </div>
          </div>

          <ExpertQuoteBlock
            quote="Standardized honey bee monitoring combines repeatable visual inspections, quantitative mite assessments, and continuous environmental records so beekeepers can compare colony health across seasons and act before losses cascade."
            author="COLOSS Honey Bee Research Association"
            role="Global Colony Health Monitoring Standards"
            organization="COLOSS BEEBOOK Protocols"
            sourceUrl="https://coloss.org/"
            sourceLabel="COLOSS Standards"
          />

          <AuthoritativeSourcesStrip
            id="tools-authoritative-sources"
            heading="Scientific Standards Behind BeeYield Technology"
            subheading="Public research institutions guiding our acoustic, computer vision, in-hive telemetry, and pollination field protocols."
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.USDA_ARS,
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
            ]}
          />
        </div>
      </section>

      <PageFaqSection
        id="faq"
        heading="Technology & AI FAQs"
        subheading="Hardware specifications, off-grid connectivity, Bee Health AI, and QR batch verification."
        faqs={PAGE_FAQS}
        className="bg-[#F9F7F2] border-t border-neutral-200/80"
      />
    </BeeYieldPageShell>
  );
};

export default Tools;
