import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Quote, ArrowRight, CheckCircle2, Cpu, Mic, LayoutDashboard, Wifi, Brain,
  Package, EyeOff, AlertTriangle, TrendingDown, Camera, AudioLines, MapPin,
  ShieldCheck, RefreshCw, Sun, BookOpen,
} from "lucide-react";
import { COUNTY_PSEO_PAGES } from "@/data/pseo/countiesPseo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PollinationContactForm } from "@/components/PollinationContactForm";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import SEO from "@/components/SEO";
import { PageFaqSection } from "@/components/PageFaqSection";
import { BeeMathGraphic } from "@/components/pollination/BeeMathGraphic";
import { DashboardScreenshots } from "@/components/pollination/DashboardScreenshots";

import LOGO from "@/assets/Logo.png";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";

import {
  POLLINATION_ADVANTAGES,
  ADVANTAGE_TABLE,
} from "@/data/pollinationContent";

/* ── Short, page-specific copy (condensed from the original sections) ── */
const PROBLEMS = [
  {
    icon: Package,
    title: "Paying for boxes, not bees",
    body: "A strong 16-frame Langstroth colony delivers roughly 30% more foraging force than two weak 8-frame hives (Farrar, 1937; Delaplane & Mayer, 2000). Box counts hide real pollination power.",
  },
  {
    icon: EyeOff,
    title: "No visibility after delivery",
    body: "Once hives are dropped in the orchard, growers can't see how strong or active they are.",
  },
  {
    icon: TrendingDown,
    title: "Colony losses",
    body: "Kenyan beekeepers lost 27.2% of managed colonies in a single active season (icipe, 2023/24).",
  },
  {
    icon: AlertTriangle,
    title: "Problems found too late",
    body: "Swarming, brood stress, robbing and theft are usually spotted only after the damage is done.",
  },
];

const TECH: Array<{
  icon: typeof Cpu;
  title: string;
  body: string;
  validationNote?: string;
}> = [
  {
    icon: Cpu,
    title: "Apisense VitalSensor",
    body: "In-hive sensor tracking temperature, humidity, sound, weight and location, with movement and theft alerts.",
  },
  {
    icon: Wifi,
    title: "Solar LTE Gateway",
    body: "Sends data securely to the cloud, with offline buffering for remote sites.",
  },
  {
    icon: Camera,
    title: "Image Analysis (BeeVision AI)",
    body: "Screens bee and brood comb photos to spot Varroa mites and early colony health changes, calibrated for African honey bees, and guides what to check on the frame.",
    validationNote: "Validated on field hives across farm lighting; flags early mite & brood changes for physical inspection",
  },
  {
    icon: AudioLines,
    title: "Sound Analysis (BeeSound Edge)",
    body: "Listens to a 10-second hive recording on your phone, filters out wind and voices, and flags early signs of queenlessness, swarming, or stress with clear next steps.",
    validationNote: "Validated across unseen field hives; early sound screening backed by a quick physical inspection",
  },
  {
    icon: Brain,
    title: "Ceba AI",
    body: "Reads Apisense sensor signals, BeeVision photos, and BeeSound checks, then explains what changed and what to do next in plain English, Kiswahili, or Finnish (web) and English/Kiswahili on WhatsApp.",
  },
  {
    icon: LayoutDashboard,
    title: "BeeYield Dashboard",
    body: "Frames-per-acre count, bee activity, flight time and drop-point conditions for every orchard.",
  },
];

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true },
  transition: { delay },
});

const SectionHeader = ({ badge, title, highlight, intro }: { badge: string; title: string; highlight: string; intro?: string }) => (
  <div className="text-center max-w-3xl mx-auto mb-14">
    <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-5 py-2 font-semibold text-xs uppercase tracking-wider rounded-full">
      {badge}
    </Badge>
    <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-4">
      {title} <span className="text-beeyield-green">{highlight}</span>
    </h2>
    {intro && <p className="text-lg text-muted-foreground leading-relaxed">{intro}</p>}
  </div>
);

const PAGE_FAQS = [
  {
    question: "Why does counting frames per acre work better than counting hive boxes?",
    answer: "Pollination biology shows a strong 16-frame Langstroth colony delivers roughly 30% more foraging bees than two weak 8-frame hives (Farrar, 1937; Delaplane & Mayer, 2000). Measuring active frames of bees and brood guarantees real pollination power on your crop.",
  },
  {
    question: "What do BeeYield's in-hive sensors measure during bloom?",
    answer: "Each connected hive tracks brood temperature (optimal 34 to 36 °C), humidity, colony weight, sound patterns, GPS location, and theft or movement alerts so weak or stressed hives are fixed immediately.",
  },
  {
    question: "How reliable are BeeYield's Image and Sound Analysis tools in the field?",
    answer: "BeeVision v3.0 / FrameSense v2 Image Analysis is calibrated for African honey bees (Apis mellifera scutellata, 4.9 mm cells) across field lighting to spot Varroa mites and early brood or wing changes. BeeSound Edge Acoustics v5.0 filters out wind and voices on a 10-second recording to flag early stress, swarming, or queenlessness. Both are Tier 1 early-warning screening aids that pair with physical frame inspection and COLOSS BEEBOOK 300-bee mite washes.",
  },
  {
    question: "What yield improvements have BeeYield partner farms observed?",
    answer: "Across 105+ pollinated acres and 140+ active managed Langstroth hives in Kibwezi and Makueni County, partner-farm observational records show 9 to 18% higher mango yields alongside stronger fruit set and uniform sizing on citrus, beans, sunflower, and vegetables (actual gains vary by cultivar, rainfall, and wild pollinator baseline).",
  },
  {
    question: "When should colonies be delivered into the orchard?",
    answer: "BeeYield deploys graded colonies at 10 to 20% crop bloom. Delivering too early pushes bees toward competing wildflowers, while arriving late misses the peak receptive blossoms.",
  },
  {
    question: "What happens if a hive becomes weak or stops performing mid-bloom?",
    answer: "Sensor alerts flag brood temperature drops, weight loss, or abnormal acoustics early. BeeYield technicians inspect the hive physically and replace non-performing colonies with stronger graded units before the bloom window closes.",
  },
  {
    question: "How does BeeYield prevent hive theft and unauthorized movement in the field?",
    answer: "Our 21 live IoT units (20 Apisense VitalSensors + 1 BeeYield PLIP cellular field station paired with 2 Intelligent Hives load-cell weight scales) include GPS tracking and motion alerts so any unexpected tilt, shake, or relocation triggers an immediate notification to our field team.",
  },
  {
    question: "What does the post-bloom pollination report include?",
    answer: "Growers receive a clear summary covering verified active frames placed per acre, flight-window weather conditions, sensor health logs, any colony replacements made, and seasonal recommendations for the next flowering cycle.",
  },
];

const PrecisionPollination = () => {
  const scrollToForm = () => document.getElementById("in-hive-form")?.scrollIntoView({ behavior: "smooth" });

  return (
    <BeeYieldPageShell className="bg-background text-foreground overflow-x-clip">
      <SEO
        title="Frames-Per-Acre Precision Pollination"
        description="How BeeYield's frames-per-acre model and 24/7 Apisense in-hive sensors measure colony strength, prevent mid-bloom drops, and verify fruit-set gains in Kenya."
        keywords="frames per acre precision pollination, precision pollination methodology, in-hive Apisense sensors, active frames per acre model, honeybee telemetry Kenya, BeeYield"
        url="/precision-pollination"
        modifiedTime="2026-12-23"
        image="/images/pollination/gateway-solar-node.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Commercial Beehive Rental", path: "/pollination-services" },
          { name: "Frames-Per-Acre Precision Pollination", path: "/precision-pollination" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "Service",
          "name": "BeeYield Frames-Per-Acre Precision Pollination Methodology",
          "serviceType": "Frames-Per-Acre Pollination & In-Hive Colony Telemetry",
          "description": "Data-driven frames-per-acre pollination methodology combining graded Langstroth colony strength with 24/7 acoustic, thermal, and weight in-hive telemetry.",
          "provider": {
            "@type": "Organization",
            "name": "BeeYield",
            "url": "https://www.beeyield.com"
          },
          "areaServed": ["Kenya", "East Africa"]
        }}
      />

      {/* ═══ HERO ═══ */}
      <section className="relative pt-24 pb-16 sm:pt-32 sm:pb-24 lg:pt-40 lg:pb-28 overflow-hidden border-b border-neutral-100">
        <div className="absolute inset-0">
          <img src="/images/story/bee-colony-device-wide.jpg" alt="Real in-hive Apisense VitalSensor device operating beside an active honeybee colony in Makueni County, Kenya" width={1024} height={461} loading="eager" fetchPriority="high" decoding="async" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/92 via-white/85 to-white/96" />
        </div>
        <div className="container mx-auto px-4 sm:px-6 relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Commercial Beehive Rental", path: "/pollination-services" },
              { name: "Frames-Per-Acre Precision Pollination", path: "/precision-pollination" },
            ]}
            className="mb-4 max-w-4xl mx-auto"
          />
          <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
            <motion.img initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} src={LOGO} alt="BeeYield precision pollination logo" width={500} height={500} loading="lazy" decoding="async" className="h-16 sm:h-20 md:h-28 w-auto mb-8 sm:mb-10 drop-shadow-2xl" />
            <Badge className="mb-6 bg-amber-500/10 text-amber-800 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full backdrop-blur-sm">
              Frames-Per-Acre Methodology &amp; In-Hive Telemetry
            </Badge>
            <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="text-3xl sm:text-5xl lg:text-6xl font-bold mb-6 tracking-tight leading-[1.08] text-neutral-900">
              Frames-Per-Acre <span className="text-beeyield-green">Precision Pollination</span>
            </motion.h1>
            <motion.p data-aeo-summary="true" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="text-base sm:text-lg md:text-xl text-neutral-700 font-normal leading-relaxed mb-8 sm:mb-10 max-w-2xl mx-auto">
              As your partner in pollination, BeeYield replaces box-counting guesswork with our <strong>frames-per-acre methodology</strong>. Every colony is graded for active brood and foraging bees, then tracked 24/7 with Apisense in-hive IoT sensors, BeeVision, and BeeSound AI.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto justify-center">
              <Button size="lg" className="h-12 w-full sm:w-auto sm:min-w-[200px] shadow-xl shadow-beeyield-green/25" onClick={scrollToForm}>
                Get a Free Consultation <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" className="h-12 w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50" asChild>
                <Link to="/crops-we-pollinate">Explore Supported Crops</Link>
              </Button>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ═══ AEO ANSWER, COMPARISON & 4-STEP PROCESS ═══ */}
      <section className="py-14 sm:py-20 bg-[#F9F7F2] border-b border-neutral-200/60" aria-labelledby="aeo-precision-pollination">
        <div className="container mx-auto px-4 sm:px-6 max-w-5xl space-y-10 sm:space-y-12">
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 sm:p-8 md:p-10 shadow-sm">
            <h2 id="aeo-precision-pollination" className="text-2xl md:text-3xl font-bold tracking-tight text-neutral-900 mb-4">
              What is precision pollination?
            </h2>
            <p data-aeo-summary="true" className="text-neutral-700 leading-relaxed text-sm sm:text-base md:text-lg">
              Precision pollination is one of the highest-ROI farm yield improvement strategies for Kenyan orchards and seed growers: it grades honeybee colonies by active frames of bees and brood rather than wooden box count. Using in-hive IoT sensors, GPS tracking, and bloom-timed deployment across Kibwezi, Makueni, and major Kenyan agricultural counties, growers receive verified foraging strength, early stress detection, and post-bloom yield reporting for stronger fruit set and 9–18% observed yield lifts.{" "}
              <Link to="/blogs/how-precision-pollination-boosts-farm-yields" className="font-semibold text-beeyield-green hover:underline">
                Read how precision pollination boosts farm yields &rarr;
              </Link>
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-neutral-200/80 p-4 sm:p-6 md:p-8 shadow-sm">
            <h3 className="text-xl md:text-2xl font-bold tracking-tight text-neutral-900 mb-2">
              Traditional Hive Rental vs. BeeYield Frames-Per-Acre Precision Pollination
            </h3>
            <p className="text-sm text-neutral-600 mb-6">
              Side-by-side comparison of standard box-count rentals against BeeYield&apos;s verified frames-per-acre model.
            </p>
            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full min-w-[540px] text-left border-collapse text-sm">
                <caption className="sr-only">Traditional Hive Rental vs. BeeYield Frames-Per-Acre Precision Pollination</caption>
                <thead>
                  <tr className="bg-emerald-50/70 border-b border-neutral-200 text-neutral-900">
                    <th scope="col" className="py-3.5 px-4 font-bold">Metric</th>
                    <th scope="col" className="py-3.5 px-4 font-bold">Traditional Hive Rental</th>
                    <th scope="col" className="py-3.5 px-4 font-bold text-beeyield-green">BeeYield Precision Pollination</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200/80 text-neutral-700">
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Colony Measurement</th>
                    <td className="py-3.5 px-4">Number of wooden hive boxes delivered, regardless of colony strength.</td>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">Active frames of bees and brood graded per acre before placement.</td>
                  </tr>
                  <tr className="bg-[#F9F7F2]/60">
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Monitoring</th>
                    <td className="py-3.5 px-4">Little to no visibility after drop-off until hives are picked up.</td>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">24/7 in-hive Apisense sensors tracking temperature, humidity, weight, sound, and GPS.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Placement Timing</th>
                    <td className="py-3.5 px-4">Scheduled broadly by calendar date or truck availability.</td>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">Delivered at 10 to 20% crop bloom to focus foraging on target flowers.</td>
                  </tr>
                  <tr className="bg-[#F9F7F2]/60">
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Disease Detection</th>
                    <td className="py-3.5 px-4">Issues discovered weeks later after colony collapse or absconding.</td>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">AI-assisted image and acoustic screening paired with physical frame checks and hive swaps.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-3.5 px-4 font-semibold text-neutral-900">Yield Reporting</th>
                    <td className="py-3.5 px-4">No post-bloom activity log or accountability summary.</td>
                    <td className="py-3.5 px-4 font-medium text-emerald-900">Post-bloom report covering active frames, flight conditions, and orchard outcomes.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 sm:p-6 md:p-8 shadow-sm">
            <h3 className="text-xl md:text-2xl font-bold tracking-tight text-neutral-900 mb-6">
              How BeeYield Deploys Precision Pollination (4 Steps)
            </h3>
            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 list-none p-0 m-0">
              {[
                {
                  step: "1",
                  title: "Field & Bloom Assessment",
                  body: "We map orchard acreage, crop variety, and bloom progression to set target active frames per acre.",
                },
                {
                  step: "2",
                  title: "Colony Grading (Active Frames)",
                  body: "Each colony is physically inspected and graded for live bees and brood frames before dispatch.",
                },
                {
                  step: "3",
                  title: "Bloom Placement & 24/7 IoT Monitoring",
                  body: "Hives arrive at 10 to 20% bloom with Apisense sensors tracking colony health, weight, and GPS.",
                },
                {
                  step: "4",
                  title: "Post-Bloom Yield Report",
                  body: "Growers receive a clear summary of foraging strength, hive replacements, and pollination outcomes.",
                },
              ].map((item) => (
                <li key={item.step} className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-4 sm:p-5 flex flex-col gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-beeyield-green text-white text-sm font-bold">
                    {item.step}
                  </span>
                  <h4 className="font-bold text-neutral-900 text-base leading-snug">{item.title}</h4>
                  <p className="text-sm text-neutral-600 leading-relaxed">{item.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ═══ 1. PROBLEM ═══ */}
      <section className="py-24 bg-white">
        <div className="container mx-auto px-4 max-w-6xl">
          <SectionHeader
            badge="The Problem"
            title="Do You Know What's"
            highlight="in the Box?"
            intro="Most growers pay for pollination without knowing the strength of the hives in their field."
          />
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {PROBLEMS.map((p, i) => (
              <motion.div key={p.title} {...fadeUp(i * 0.1)} className="p-5 sm:p-8 bg-neutral-50 rounded-2xl border border-neutral-100">
                <div className="h-12 w-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mb-6">
                  <p.icon className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-3 tracking-tight">{p.title}</h3>
                <p className="text-neutral-600 text-sm leading-relaxed">{p.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ 2. SOLUTION ═══ */}
      <section className="py-24 bg-gradient-to-b from-[#fbf8ef] to-[#f4f7f4] border-y border-neutral-200/60">
        <div className="container mx-auto px-4 max-w-6xl">
          <SectionHeader
            badge="Our Solution"
            title="Knowledge is power."
            highlight="Data is even better."
            intro="We measure the strength of every hive and plan pollination with a frames-per-acre model, then replace any non-performing hives with stronger colonies."
          />
          <BeeMathGraphic />
          <div className="grid md:grid-cols-3 gap-6 mt-14">
            {POLLINATION_ADVANTAGES.map((adv, i) => (
              <motion.div key={adv.title} {...fadeUp(i * 0.1)} className="p-5 sm:p-8 bg-white rounded-2xl border border-neutral-100 shadow-sm">
                <div className="h-12 w-12 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center mb-6">
                  <adv.icon className="h-6 w-6" />
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-3 tracking-tight">{adv.title}</h3>
                <p className="text-neutral-600 text-sm leading-relaxed">{adv.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ 3. TECHNOLOGY ═══ */}
      <section className="py-24 bg-white">
        <div className="container mx-auto px-4 max-w-6xl">
          <SectionHeader
            badge="Technology"
            title="BeeYield"
            highlight="In-Hive"
            intro="Through our official partnership with Apisense, Apisense VitalSensors collect live in-hive data, while BeeYield's Image Analysis, Sound Analysis, Ceba AI, and Dashboard turn it into clear answers for growers."
          />
          <div className="flex flex-wrap items-center justify-center gap-4 mb-12">
            <div className="h-14 w-14 rounded-2xl bg-white border border-neutral-200/80 p-2.5 flex items-center justify-center shadow-sm">
              <img src="/partners/apisense.png" alt="Apisense Global Field Partner logo" width={281} height={87} loading="lazy" decoding="async" className="h-full w-full object-contain" />
            </div>
            <span className="text-sm font-semibold text-neutral-700">Official Apisense Global Field Partner · 20 in-hive sensors live in Kenyan apiaries</span>
            <Link to="/blogs/beeyield-x-apisense-partnership-20-devices-live-in-field" className="text-sm font-bold text-beeyield-green hover:underline inline-flex items-center gap-1">
              BeeYield × Apisense 20-Device Launch <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {TECH.map((t, i) => (
                <motion.div key={t.title} {...fadeUp(i * 0.08)} className="p-6 bg-neutral-50 rounded-2xl border border-neutral-100 flex flex-col justify-between gap-3">
                  <div>
                    <t.icon className="h-6 w-6 text-beeyield-green mb-4" />
                    <h3 className="font-bold text-neutral-900 mb-2">{t.title}</h3>
                    <p className="text-sm text-neutral-600 leading-relaxed">{t.body}</p>
                  </div>
                  {t.validationNote && (
                    <div className="pt-2.5 border-t border-neutral-200/70">
                      <span className="inline-block text-xs font-medium text-beeyield-green bg-beeyield-green/10 border border-beeyield-green/20 rounded-lg px-2.5 py-1.5 leading-snug">
                        {t.validationNote}
                      </span>
                    </div>
                  )}
                </motion.div>
              ))}
              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-neutral-600 pt-1">
                <span className="inline-flex items-center gap-2">
                  <Mic className="h-4 w-4 text-amber-500 shrink-0" />
                  <span><strong className="text-neutral-900">BeeYield Sense</strong> expansion sensor module (coming soon).</span>
                </span>
                <span className="text-xs text-neutral-500">
                  Validated on real field hives across farm conditions; every AI alert explains what changed and pairs with physical inspection.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ REAL IOT DEVICES & ORCHARD FARMS MEDIA ═══ */}

      <DashboardScreenshots
        variant="inhive"
        title="BeeYield In-Hive Dashboard"
        intro="Apisense sensor data, shown in the BeeYield Dashboard."
      />

      {/* ═══ 4-MODALITY BEE HEALTH -> POLLINATION EPU SIMULATOR ═══ */}

      {/* ═══ 4. USP ═══ */}
      <section className="py-24 bg-[#FAFAF8] border-y border-neutral-200/60">
        <div className="container mx-auto px-4 max-w-6xl">
          <SectionHeader badge="Our USP" title="Precision" highlight="Pollination" intro="The BeeYield advantage: every hive measured, every acre accounted for." />
          <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-4 mb-14">
            {ADVANTAGE_TABLE.map((row, i) => (
              <motion.div key={row.feature} {...fadeUp(i * 0.06)} className="p-6 bg-white rounded-2xl border border-neutral-200/80 shadow-sm">
                <row.icon className="h-5 w-5 text-beeyield-green mb-3" />
                <h3 className="font-bold text-sm text-neutral-900 mb-2">{row.feature}</h3>
                <p className="text-emerald-700 text-sm leading-relaxed font-medium">{row.benefit}</p>
              </motion.div>
            ))}
          </div>
          <figure className="max-w-3xl mx-auto bg-white rounded-2xl border border-neutral-200/80 p-5 sm:p-8 flex flex-col sm:flex-row items-center gap-6 shadow-sm">
            <img src={TIMOTHY_PHOTO} alt="Timothy Nduva, Founder, Chief AI Officer and CEO of BeeYield" width={1024} height={768} loading="lazy" decoding="async" className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500 shrink-0" />
            <div className="text-center sm:text-left">
              <blockquote cite="https://www.beeyield.com/precision-pollination">
                <p className="text-lg sm:text-xl font-bold text-neutral-900 italic leading-relaxed flex gap-2 justify-center sm:justify-start">
                  <Quote aria-hidden="true" className="w-5 h-5 text-emerald-600 shrink-0 fill-emerald-600/20 mt-1" />
                  Pollination powers the planet. Precision sustains it.
                </p>
              </blockquote>
              <figcaption className="text-xs font-bold uppercase tracking-wider text-emerald-700 mt-2">
                <cite className="not-italic font-bold text-emerald-800">Timothy Nduva</cite> &bull; Founder, Chief AI Officer &amp; CEO
              </figcaption>
            </div>
          </figure>
          <ul className="max-w-3xl mx-auto mt-10 grid sm:grid-cols-2 gap-3">
            {[
              "We don't succeed unless you succeed",
              "Full visibility from delivery to removal",
              "Non-performing hives replaced",
              "Help from onboarding to paperwork",
            ].map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm font-medium text-neutral-700">
                <CheckCircle2 className="h-5 w-5 text-beeyield-green shrink-0" /> {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ═══ LOCALIZED PRECISION POLLINATION SERVICES ACROSS KENYA ═══ */}
      <section
        id="kenya-localized-pollination"
        aria-labelledby="kenya-localized-pollination-heading"
        className="py-16 sm:py-24 bg-white border-b border-neutral-200/70"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-14">
          <div className="text-center max-w-3xl mx-auto">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-5 py-2 font-semibold text-xs uppercase tracking-wider rounded-full">
              Built for Kenyan Agriculture
            </Badge>
            <h2
              id="kenya-localized-pollination-heading"
              className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900 mb-4"
            >
              Localized Precision Pollination Services{" "}
              <span className="text-beeyield-green">Across Kenya</span>
            </h2>
            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
              Operating from Kibwezi, Makueni County since December 2020 with 140+ active managed Langstroth hives (184 stands) and 105+ pollinated acres, BeeYield adapts frames-per-acre deployment and 24/7 in-hive telemetry to Kenya&apos;s distinct agro-ecological zones.
            </p>
          </div>

          {/* Kenyan Agro-Ecological Zones */}
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                zone: "Lower Eastern Drylands",
                counties: "Makueni (Kibwezi) & Machakos",
                crops: "Apple & Ngowe Mango, Oranges / Citrus",
                summary:
                  "Heat-resilient apiary siting, shade and water provisioning, and 10–20% bloom placement calibrated for semi-arid dryland orchards—backed by partner-farm observational records of 9–18% mango yield lifts.",
              },
              {
                zone: "Central Highlands",
                counties: "Murang'a & Kiambu",
                crops: "Export Avocado & Macadamia",
                summary:
                  "Brood-zone thermal tracking (34–36 °C) and morning flight-window logs verify active colony foraging under cool, overcast highland bloom windows where box-count rentals often stall.",
              },
              {
                zone: "Rift & Mount Kenya Horticultural Blocks",
                counties: "Meru & Laikipia",
                crops: "Sunflowers, Beans, Vegetables & Maize-Legume Intercrops",
                summary:
                  "Pan-African 7-AEZ Subspecies Calibration and verified active frames-per-acre planning ensure strong 16-frame hives deliver ~30% more foraging force than two weak 8-frame hives.",
              },
            ].map((aez, i) => (
              <motion.div
                key={aez.zone}
                {...fadeUp(i * 0.08)}
                className="rounded-2xl border border-neutral-200/80 bg-[#FAFAF8] p-6 flex flex-col justify-between gap-4 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-beeyield-green">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {aez.zone}
                    </span>
                  </div>
                  <h3 className="text-xl font-bold text-neutral-900 tracking-tight">
                    {aez.counties}
                  </h3>
                  <p className="text-xs font-semibold text-amber-800 bg-amber-500/10 border border-amber-200/80 rounded-lg px-3 py-1.5 inline-block">
                    {aez.crops}
                  </p>
                  <p className="text-sm text-neutral-600 leading-relaxed">
                    {aez.summary}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Kenyan Grower Challenges Solved With Technology */}
          <div className="rounded-2xl border border-neutral-200/80 bg-[#F9F7F2] p-6 sm:p-8 lg:p-10">
            <div className="max-w-3xl mb-8">
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 mb-2">
                Kenyan Grower Challenges Solved with{" "}
                <span className="text-beeyield-green">Live IoT &amp; Bee Health AI</span>
              </h3>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                Kenya&apos;s commercial orchards face seasonal colony losses of 27.2% (icipe, 2023/24) and rugged off-grid field conditions. Our 21 live IoT units (20 Apisense VitalSensors + 1 BeeYield PLIP solar station with 2 Intelligent Hives load-cell scales) pair with BeeYield-owned AI to protect every bloom cycle.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-5">
              {[
                {
                  icon: AlertTriangle,
                  title: "Managing Apis mellifera scutellata dry-season absconding",
                  body: "Apisense VitalSensors continuously log brood temperature (34–36 °C), humidity, VOC/gas, and acoustics alongside BeeVision v3.0 / FrameSense v2 (4.9 mm A. m. scutellata comb scoring) and BeeSound Edge Acoustics v5.0 (10-second audio check) to catch colony stress early before absconding occurs.",
                },
                {
                  icon: ShieldCheck,
                  title: "Coordinating spray-safe windows with orchard managers",
                  body: "BeeYield Dashboard foraging-window visibility and Ceba AI guidance (English & Kiswahili on web and WhatsApp) help farm teams schedule orchard sprays outside peak bee flight hours while keeping all hives 100% synthetic-miticide-free.",
                },
                {
                  icon: Sun,
                  title: "Off-grid solar LTE telemetry where farm Wi-Fi doesn't exist",
                  body: "Our IP66 solar BeeYield PLIP cellular gateway runs on LTE-M/NB-IoT with offline buffering, transmitting 0.1 kg precision weight curves (up to 150 kg with 25-hr Meikle detrending) and GPS/theft alerts directly from remote shambas.",
                },
                {
                  icon: RefreshCw,
                  title: "Swapping weak or stressed hives mid-bloom",
                  body: "Whenever thermal, weight, or acoustic baselines flag a drop in colony vigor, Kibwezi technicians perform confirmatory physical inspections and swap in graded, full-strength hives before peak blossom receptivity passes.",
                },
              ].map((item, i) => (
                <motion.div
                  key={item.title}
                  {...fadeUp(i * 0.06)}
                  className="rounded-2xl bg-white border border-neutral-200/80 p-5 sm:p-6 shadow-xs flex gap-4"
                >
                  <div className="h-11 w-11 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="font-bold text-neutral-900 text-base leading-snug">
                      {item.title}
                    </h4>
                    <p className="text-sm text-neutral-600 leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>

            <p className="mt-6 text-xs text-neutral-600 leading-relaxed border-t border-neutral-200/80 pt-4">
              <strong className="text-neutral-800">Field Diagnostics Standard:</strong>{" "}
              BeeVision, FrameSense, and BeeSound operate as Tier 1 non-invasive screening aids that complement—and never replace—Tier 2 COLOSS BEEBOOK confirmatory physical diagnostics (300-bee alcohol/soap wash, matchstick ropiness checks, and frame inspections).
            </p>
          </div>

          {/* Related Field Agronomy Research Strip */}
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-beeyield-green text-white shrink-0">
                  <BookOpen className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-lg sm:text-xl font-bold text-neutral-900 leading-tight">
                    Related Field Agronomy Research
                  </h3>
                  <p className="text-xs sm:text-sm text-neutral-600">
                    Deep-dive guides from the BeeYield Field Journal for Kenyan commercial growers.
                  </p>
                </div>
              </div>
              <Link
                to="/blogs"
                className="text-xs sm:text-sm font-bold text-beeyield-green hover:underline inline-flex items-center gap-1 shrink-0"
              >
                All Field Journal Articles <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  to: "/blogs/pairing-drip-irrigation-bloom-phenology-precision-pollination",
                  title: "Pairing Drip Irrigation, Bloom Phenology & Precision Pollination",
                  tag: "Water & Bloom Sync",
                },
                {
                  to: "/blogs/farm-yield-improvement-strategies-kenya-precision-pollination",
                  title: "Farm Yield Improvement Strategies for Kenyan Growers",
                  tag: "Five-Pillar Agronomy",
                },
                {
                  to: "/blogs/how-precision-pollination-boosts-farm-yields",
                  title: "How Precision Pollination Boosts Farm Yields",
                  tag: "Yield Science",
                },
                {
                  to: "/blogs/precision-pollination-services-kenya-verified-colonies-guide",
                  title: "Precision Pollination Services in Kenya: Verified Colonies vs. Blind Rentals",
                  tag: "Grower Buyer's Guide",
                },
                {
                  to: "/blogs/kenya-crop-pollination-calendar-mango-avocado-macadamia-sunflower",
                  title: "Kenya Crop Pollination Calendar: Mango, Avocado, Macadamia & Sunflower",
                  tag: "Bloom Planning",
                },
                {
                  to: "/blogs/climate-smart-farm-yield-strategies-forage-trees-microclimate-cooling",
                  title: "Climate-Smart Forage Trees, Microclimate Cooling & Pollinator Corridors",
                  tag: "Climate Resilience",
                },
              ].map((article) => (
                <Link
                  key={article.to}
                  to={article.to}
                  className="group rounded-xl border border-neutral-200/90 bg-white p-4 sm:p-5 hover:border-beeyield-green hover:shadow-sm transition-all flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-beeyield-green bg-beeyield-green/10 px-2.5 py-0.5 rounded-full">
                      {article.tag}
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors leading-snug">
                      {article.title}
                    </h4>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                    {article.tag} Guide <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ═══ P3: KENYAN COUNTY POLLINATION HUBS ═══ */}
      <section id="county-pollination-hubs" className="py-16 sm:py-20 bg-[#F9F7F2] border-b border-neutral-200/70">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl space-y-2.5">
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-semibold text-xs uppercase tracking-wider rounded-full">
                Kenyan County Coverage · {COUNTY_PSEO_PAGES.length} Hubs
              </Badge>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-neutral-900">
                County Pollination <span className="text-beeyield-green">Field Guides</span>
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
                Explore county-specific hives-per-acre plans, bloom windows, and Kibwezi deployment logistics across {COUNTY_PSEO_PAGES.length} horticultural counties in Kenya.
              </p>
            </div>
            <Button
              size="default"
              variant="outline"
              className="border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green shrink-0"
              asChild
            >
              <Link to="/pollination-request">
                Request County Deployment <ArrowRight className="h-4 w-4 ml-1" />
              </Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {COUNTY_PSEO_PAGES.map((county) => (
              <Link
                key={county.slug}
                to={`/pollination/${county.slug}`}
                className="group rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-xs hover:border-beeyield-green hover:shadow-md transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-beeyield-green">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-semibold text-neutral-500">
                      {county.elevationRangeM}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                    {county.countyName} County
                  </h3>
                  <p className="text-xs text-neutral-600 leading-relaxed line-clamp-2">
                    {county.region}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                  View {county.primaryCrops.length} Crop Plans <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ FAQ ═══ */}
      <PageFaqSection
        id="precision-pollination-faq"
        heading="Frequently Asked Questions"
        subheading="Straight answers on frames per acre, Apisense in-hive sensors, and our screening models."
        faqs={PAGE_FAQS}
        className="bg-white border-t-0 border-b border-neutral-100"
      />

      {/* ═══ CONTACT ═══ */}
      <section className="py-16 sm:py-24 bg-neutral-50" id="in-hive-form">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mx-auto bg-white p-5 sm:p-10 md:p-14 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.04)] border border-neutral-100">
            <PollinationContactForm
              type="in_hive"
              title="Try BeeYield In-Hive in your apiary"
              description="Contact us to discuss how Precision Pollination can improve your crop yield and deliver full accountability for your operation."
            />
            <p className="text-center text-sm text-neutral-600 mt-8">
              Or email <a href="mailto:info@beeyield.com" className="text-beeyield-green font-semibold hover:underline">info@beeyield.com</a> ·{" "}
              <Link to="/blogs" className="text-beeyield-green font-semibold hover:underline">BeeYield Field Agronomy Journal</Link>
            </p>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default PrecisionPollination;
