import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Quote, ArrowRight, CheckCircle2, Cpu, Mic, LayoutDashboard, Wifi, Brain,
  Package, EyeOff, AlertTriangle, TrendingDown, Camera, AudioLines,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PollinationContactForm } from "@/components/PollinationContactForm";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { BeeMathGraphic } from "@/components/pollination/BeeMathGraphic";
import { DashboardScreenshots } from "@/components/pollination/DashboardScreenshots";
import HealthToPollinationShowcase from "@/components/pollination/HealthToPollinationShowcase";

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
    body: "A 16-frame hive has about 30% more foraging force than two 8-frame hives. Box counts don't show real pollination power.",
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
  metricBadge?: string;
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
    body: "Screens bee and comb photos across 6 colony health classes plus Varroa mite bounding boxes, calibrated for African honey bees.",
    metricBadge: "Weighted F1: 0.974 (5-fold CV) · 0.967 IoT shift · Varroa mAP@50: 83.8%",
  },
  {
    icon: AudioLines,
    title: "Sound Analysis (BeeSound Edge)",
    body: "Analyzes a 10-second hive recording on-device to spot queenless roaring, swarm piping, and stress while filtering out ambient wind or speech.",
    metricBadge: "Stressed F1: 0.531 · 12-Hive LOHO Macro-F1: 0.380 · Bee Gate PR-AUC: 0.784",
  },
  {
    icon: Brain,
    title: "Ceba AI",
    body: "Reads Apisense sensor data, BeeVision photos, and BeeSound audits and turns them into plain answers about how each colony is doing.",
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

const PrecisionPollination = () => {
  const scrollToForm = () => document.getElementById("in-hive-form")?.scrollIntoView({ behavior: "smooth" });

  return (
    <BeeYieldPageShell className="bg-background text-foreground">
      <SEO
        title="Precision Pollination & Frames-Per-Acre Model"
        description="Stop renting blind hive boxes. BeeYield verifies active frames per acre with 24/7 in-hive sensors so Kenyan farms get stronger pollination and 9–18% higher yields."
        keywords="precision pollination Kenya, frames per acre model, hives per acre, in-hive sensors, Apisense VitalSensor, commercial orchard pollination, BeeYield"
        url="/precision-pollination"
        image="/images/pollination/gateway-solar-node.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Precision Pollination", path: "/precision-pollination" },
        ]}
        faqs={[
          {
            question: "Why does counting frames per acre work better than counting hive boxes?",
            answer: "A strong 16-frame colony delivers roughly 30% more foraging bees than two weak 8-frame hives. Measuring active frames of bees and brood guarantees real pollination power on your crop."
          },
          {
            question: "What do BeeYield's in-hive sensors measure during bloom?",
            answer: "Each connected hive tracks brood temperature (optimal 34–36 °C), humidity, colony weight, sound patterns, GPS location, and theft/movement alerts so weak or stressed hives are fixed immediately."
          },
          {
            question: "How accurate are BeeYield's Image and Sound Analysis models?",
            answer: "BeeVision Image Analysis achieves 0.9736 ± 0.0053 Weighted F1 on 5-fold cross-validation (0.9665 under synthetic IoT blur/noise/lighting shift) and 83.81% mAP@50 on Varroa detection. BeeSound Edge Acoustics achieves 0.5310 Stressed F1, 0.3798 strict 12-hive Leave-One-Hive-Out (LOHO) Macro-F1 across 22,917 windows, and 0.7837 Bee Gate PR-AUC. Both are screening tools backed by physical frame checks."
          }
        ]}
        schema={{
          "@context": "https://schema.org",
          "@type": "Service",
          "name": "BeeYield Precision Pollination & Frames-Per-Acre Service",
          "serviceType": "Precision Pollination & In-Hive Agricultural Monitoring",
          "description": "Commercial precision pollination deploying verified frames-per-acre models, acoustic and thermal in-hive monitoring, and real-time foraging data while protecting bees.",
          "provider": {
            "@type": "Organization",
            "name": "BeeYield",
            "url": "https://www.beeyield.com"
          },
          "areaServed": ["Kenya", "East Africa"]
        }}
      />

      {/* ═══ HERO ═══ */}
      <section className="relative pt-32 pb-24 lg:pt-40 lg:pb-28 overflow-hidden border-b border-neutral-100">
        <div className="absolute inset-0">
          <img src="/images/story/bee-colony-device-wide.jpg" alt="Real in-hive sensor device operating beside an active honeybee colony in Makueni" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/90 via-white/80 to-white/95" />
        </div>
        <div className="container mx-auto px-4 relative z-10">
          <div className="max-w-4xl mx-auto text-center flex flex-col items-center">
            <motion.img initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} src={LOGO} alt="BeeYield Logo" className="h-20 md:h-28 w-auto mb-10 drop-shadow-2xl" />
            <Badge className="mb-6 bg-amber-500/10 text-amber-700 border-amber-200 px-5 py-2 font-semibold text-xs rounded-full backdrop-blur-sm">
              In-Hive Technology
            </Badge>
            <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="text-4xl md:text-6xl font-bold mb-6 tracking-tight leading-[1.08] text-neutral-900">
              Precision <span className="text-beeyield-green">Pollination</span>
            </motion.h1>
            <motion.p data-aeo-summary="true" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="text-lg md:text-xl text-neutral-600 font-normal leading-relaxed mb-10 max-w-2xl mx-auto">
              Simple idea: pay for active, healthy bees—not empty wooden boxes. We count live frames per acre and monitor every colony with in-hive sensors so your flowers get pollinated on time.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
              <Button size="lg" className="h-14 px-10 bg-beeyield-green text-white font-bold text-xs rounded-2xl hover:bg-beeyield-green-dark transition-all shadow-xl shadow-beeyield-green/25" onClick={scrollToForm}>
                Get a Free Consultation <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </motion.div>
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
              <motion.div key={p.title} {...fadeUp(i * 0.1)} className="p-8 bg-neutral-50 rounded-2xl border border-neutral-100">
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
              <motion.div key={adv.title} {...fadeUp(i * 0.1)} className="p-8 bg-white rounded-2xl border border-neutral-100 shadow-sm">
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
              <img src="/partners/apisense.png" alt="Apisense logo" loading="lazy" className="h-full w-full object-contain" />
            </div>
            <span className="text-sm font-semibold text-neutral-700">Official Apisense Global Field Partner · 20 in-hive sensors live in Kenyan apiaries</span>
            <Link to="/blogs/beeyield-x-apisense-partnership-20-devices-live-in-field" className="text-sm font-bold text-beeyield-green hover:underline inline-flex items-center gap-1">
              Read the announcement <ArrowRight className="h-3.5 w-3.5" />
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
                  {t.metricBadge && (
                    <div className="pt-2.5 border-t border-neutral-200/70">
                      <span className="inline-block text-[11px] font-semibold font-mono text-beeyield-green bg-beeyield-green/10 border border-beeyield-green/20 rounded-lg px-2.5 py-1 leading-snug">
                        {t.metricBadge}
                      </span>
                    </div>
                  )}
                </motion.div>
              ))}
              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-neutral-600 pt-1">
                <span className="inline-flex items-center gap-2">
                  <Mic className="h-4 w-4 text-amber-500 shrink-0" />
                  <span><strong className="text-neutral-900">BeeYield Sense</strong> expansion sensor module — coming soon.</span>
                </span>
                <span className="text-[11px] text-neutral-500">
                  All F1 scores are measured on real held-out / unseen-hive benchmarks; AI alerts always pair with physical inspection.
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
      <HealthToPollinationShowcase />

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
          <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-neutral-200/80 p-8 flex flex-col sm:flex-row items-center gap-6 shadow-sm">
            <img src={TIMOTHY_PHOTO} alt="Timothy Nduva" className="w-16 h-16 rounded-full object-cover border-2 border-emerald-500 shrink-0" />
            <div className="text-center sm:text-left">
              <p className="text-xl font-bold text-neutral-900 italic leading-relaxed flex gap-2">
                <Quote className="w-5 h-5 text-emerald-600 shrink-0 fill-emerald-600/20 mt-1" />
                Pollination powers the planet—precision sustains it.
              </p>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 mt-2">Timothy Nduva • Founder &amp; CEO</p>
            </div>
          </div>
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

      {/* ═══ CONTACT ═══ */}
      <section className="py-24 bg-neutral-50" id="in-hive-form">
        <div className="container mx-auto px-4">
          <div className="max-w-2xl mx-auto bg-white p-10 md:p-14 rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.04)] border border-neutral-100">
            <PollinationContactForm
              type="in_hive"
              title="Try BeeYield In-Hive in your apiary"
              description="Contact us to discuss how Precision Pollination can revolutionize your crop yield and deliver full accountability for your operation."
            />
            <p className="text-center text-sm text-neutral-600 mt-8">
              Or email <a href="mailto:info@beeyield.com" className="text-beeyield-green font-semibold hover:underline">info@beeyield.com</a> ·{" "}
              <Link to="/blogs" className="text-beeyield-green font-semibold hover:underline">Field guides &amp; articles</Link>
            </p>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default PrecisionPollination;
