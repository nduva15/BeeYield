import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  Sprout, TreePine, Bug, Mail, ArrowRight,
  ShieldCheck, Zap, Globe, Heart, Radio, Scale, Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import beeyieldService from "@/services/beeyieldService";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ImpactReportModal } from "@/components/ImpactReportModal";
import {
  IMPACT_PROBLEM_PILLARS,
  type ImpactLiveStats,
} from "@/lib/impact-report";
import { useLiveDailyDataPoints } from "@/hooks/useLiveDailyDataPoints";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";

/* ── Authentic Field Photos (Zero AI Renders) ─────────────────── */
const IMPACT_IMAGES = {
  deployedHive1: '/images/story/deployed-hive-antenna-1.png',
  deployedHive2: '/images/story/deployed-hive-antenna-2.png',
  apisenseCluster1: '/images/story/apisense-bees-cluster-1.png',
  apisenseCluster2: '/images/story/apisense-bees-cluster-2.png',
  apisenseCloseup1: '/images/story/apisense-bees-closeup-1.png',
  apisenseCloseup2: '/images/story/apisense-bees-closeup-2.png',
  beeColonyWide: '/images/story/bee-colony-device-wide.jpg',
  solarGateway: '/images/pollination/gateway-solar-node.png',
  hiveScale: '/images/pollination/hive-scale-loadcell.png',
  langstrothYard: '/images/apiary/beeyield-apiary-29.jpg',
  canopyLogHive: '/images/apiary/beeyield-apiary-04.jpg',
  beekeeperInspection: '/images/apiary/beeyield-apiary-41.jpg',
};

const PAGE_FAQS = [
  {
    question: "What measurable impact has BeeYield delivered from 2020 to 2026?",
    answer:
      "Between 2020 and 2026 in Kibwezi and Makueni County, BeeYield scaled to 140+ managed hives, pollinated 105+ farm acres across 7 crops with 9 to 18% observed yield lift, trained 50+ farmers and beekeepers, deployed 21 live IoT units, and planted 2,500+ native trees under Project Panda Miti.",
  },
  {
    question: "How does BeeYield measure crop pollination lift in Makueni County?",
    answer:
      "Across 105+ pollinated acres of mango, citrus, sunflower, beans, vegetables, and maize intercrop blocks, BeeYield uses calibrated frames-per-acre placement and field tracking, documenting a 9 to 18% observed yield lift on partner mango orchards (observational partner-farm records; results vary by cultivar, rainfall, and wild pollinator baseline).",
  },
  {
    question: "What IoT hardware powers BeeYield's live impact tracking?",
    answer:
      "Through official partnerships with Apisense and Intelligent Hives (Poland), BeeYield operates 21 live IoT units in the field (20 Apisense VitalSensors monitoring temperature, humidity, and acoustics plus 1 PLIP cellular field station paired with 2 Intelligent Hives load-cell weight scales), alongside solar LTE gateways with offline buffering.",
  },
  {
    question: "How does BeeYield support local farmers and reforestation?",
    answer:
      "BeeYield has trained 50+ local farmers and beekeepers in modern beekeeping and pollinator-safe practices, and has planted 2,500+ indigenous and drought-adapted dryland trees toward a 45,000-tree goal under Project Panda Miti, sequestering an estimated ~3.0 tonnes CO2/year (~1.2 kg CO2/tree/yr conservative early-establishment sapling rate, scaling with canopy maturity).",
  },
  {
    question: "How many honey bees are protected across BeeYield's apiaries?",
    answer:
      "Across 140+ active managed colonies (184 total Kibwezi stands) in Makueni County, BeeYield protects an estimated 2.4M+ honey bees under a 100% synthetic-miticide-free (organic IPM only) apiary baseline with raised predator-safe stands and acacia shade.",
  },
  {
    question: "What percentage of BeeYield hives show normal acoustic baselines?",
    answer:
      "Internal monitoring tracks three core yard metrics: 95% healthy habitat around our hives, 100% of hives kept free of harsh chemicals, and 88% of hives showing normal acoustic baselines.",
  },
  {
    question: "How does BeeYield maintain data uptime in rural Kibwezi?",
    answer:
      "Field hubs pair solar LTE gateways with offline data buffering so sensor packets are stored locally during intermittent network drops, supporting 99.9% data uptime across Kibwezi and Makueni.",
  },
  {
    question: "What are BeeYield's verified goals for 2030?",
    answer:
      "By 2030, BeeYield plans to monitor 10,000+ beehives with sensors, plant and track 45,000+ Kibwezi trees toward 100,000 regionally, run 100% of field gateways on solar power, and partner with 200+ rural beekeepers and commercial orchards.",
  },
];

const Impact = () => {
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [liveStats, setLiveStats] = useState<ImpactLiveStats | null>(null);
  const liveDaily = useLiveDailyDataPoints();

  useEffect(() => {
    beeyieldService.getImpactStats().then((data) => {
      if (data) setLiveStats(data);
    });
  }, []);

  const stats = [
    { label: "Live IoT devices (20 Apisense + 1 PLIP)", value: "21", icon: Radio, color: "text-[#1B9157]", bg: "bg-green-100" },
    { label: "Managed hives in Makueni", value: "140+", icon: ShieldCheck, color: "text-amber-600", bg: "bg-amber-100" },
    { label: "Acres pollinated", value: "105+", icon: Sprout, color: "text-yellow-600", bg: "bg-yellow-100" },
    { label: "Bees protected", value: "2.4M+", icon: Bug, color: "text-orange-600", bg: "bg-orange-100" },
    { label: "Trees planted (45k goal)", value: "2,500+", icon: TreePine, color: "text-purple-600", bg: "bg-purple-100" },
    { label: "Farmers & keepers trained", value: "50+", icon: Users, color: "text-blue-600", bg: "bg-blue-100" },
  ];

  return (
    <BeeYieldPageShell className="min-h-screen bg-background p-0 overflow-x-clip">
      <SEO
        title="2020 to 2026 Impact Report: Field Proof"
        description="BeeYield, your partner in pollination in Makueni, Kenya: 140+ hives, 105+ acres (9 to 18% yield lift), 21 IoT units, 50+ farmers, and 2,500+ trees."
        keywords="BeeYield impact report, Kenya precision pollination results, 50/50 honey harvest, Project Panda Miti, Apisense IoT Makueni, protecting African bees"
        url="/impact"
        modifiedTime="2026-12-21"
        image="/images/story/apisense-bees-cluster-1.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Impact Report", path: "/impact" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "Dataset",
          "name": "BeeYield 2020 to 2026 East Africa Precision Apiculture & Pollination Impact Ledger",
          "description": "Verified 2020 to 2026 operational dataset from Kibwezi & Makueni County, Kenya: 140+ active managed Langstroth hives (184 stands), 21 live IoT units (20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 load-cell weight scales), 105+ pollinated acres (9 to 18% observed mango yield lift), 843.0 kg raw honey across 423 verified batches, and 2,500+ Panda Miti trees.",
          "url": "https://www.beeyield.com/impact",
          "temporalCoverage": "2020-12/2026-12",
          "spatialCoverage": {
            "@type": "Place",
            "name": "Kibwezi, Makueni County, Kenya"
          },
          "creator": {
            "@type": "Organization",
            "name": "BeeYield",
            "url": "https://www.beeyield.com"
          },
          "measurementTechnique": "In-hive Apisense VitalSensor telemetry, Intelligent Hives load-cell scale curves (Meikle 25h detrending), COLOSS BEEBOOK field inspections, and refractometer honey moisture logs (KS EAS 36:2020 / Codex CXS 12-1981)."
        }}
      />

      {/* Hero Section */}
      <section className="relative py-16 sm:py-24 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container mx-auto px-4 sm:px-6 relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Impact Report", path: "/impact" },
            ]}
            className="mb-6 max-w-4xl mx-auto justify-center"
          />
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto text-center"
          >
            <Badge className="mb-6 bg-primary/10 text-primary border-primary/20">
              <Globe className="w-3 h-3 mr-2" />
              2020 to 2026 Impact Report
            </Badge>
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold mb-6 tracking-tight text-foreground">
              What We&apos;ve Built <br /> From 2020 to 2026
            </h1>
            <p data-aeo-summary="true" className="text-base sm:text-xl text-muted-foreground leading-relaxed mb-8">
              Verified proof from BeeYield, your partner in pollination, across six years in Makueni County, Kenya: 140+ managed hives, 21 live IoT sensors, 105+ pollinated farm acres across 7 crops (9 to 18% observed yield lift), 50+ farmers &amp; beekeepers trained, and 2,500+ native Panda Miti trees planted.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button
                size="lg"
                className="w-full sm:w-auto sm:min-w-[200px] shadow-md shadow-beeyield-green/20"
                onClick={() => setReportModalOpen(true)}
              >
                <Mail className="h-4 w-4" />
                Download Impact Report (PDF)
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="w-full sm:w-auto sm:min-w-[200px] bg-white border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
                asChild
              >
                <Link to="/panda-miti">Explore Project Panda Miti</Link>
              </Button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          2. VERIFIED METRICS GRID
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center mb-14">
            <h2 className="text-3xl font-bold mb-4 text-foreground">Verified Impact Numbers</h2>
            <div className="w-20 h-1 bg-primary mx-auto rounded-full" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 md:gap-8 max-w-6xl mx-auto">
            {stats.map((stat, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.08 }}
                viewport={{ once: true }}
              >
                <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
                  <CardContent className="p-6">
                    <div className={`${stat.bg} w-12 h-12 rounded-lg flex items-center justify-center mb-4`}>
                      <stat.icon className={`h-6 w-6 ${stat.color}`} />
                    </div>
                    <h3 className="text-3xl font-bold mb-1 text-foreground">{stat.value}</h3>
                    <p className="text-muted-foreground text-sm">{stat.label}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          2B. THREE PROBLEMS -> SOLUTION -> TECHNOLOGY -> WHAT WE ACHIEVED
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 bg-[#FAF9F5] border-t border-neutral-100">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <Badge className="mb-3 bg-rose-50 text-rose-700 border-rose-200">
              Problem → Solution → Technology → Proof
            </Badge>
            <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight mb-4">
              Three Problems We Solve &amp; What We&apos;ve Achieved
            </h2>
            <p className="text-muted-foreground text-sm md:text-base leading-relaxed">
              Every BeeYield initiative maps directly from a documented regional breakdown to the field solution, deployed technology stack, and verified results on the ground.
            </p>
          </div>

          <div className="space-y-6">
            {IMPACT_PROBLEM_PILLARS.map((pillar) => (
              <Card
                key={pillar.id}
                className="border border-neutral-200/80 shadow-sm hover:shadow-md transition-all overflow-hidden rounded-3xl bg-white"
              >
                <div className="bg-emerald-50 border-b border-emerald-200 text-neutral-900 px-6 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-beeyield-gold text-neutral-900 text-xs font-bold">
                      {pillar.number}
                    </span>
                    <h3 className="text-base md:text-lg font-bold tracking-tight text-neutral-900">{pillar.category}</h3>
                  </div>
                  <span className="hidden sm:inline-block text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Category {pillar.number}
                  </span>
                </div>

                <CardContent className="p-6 grid md:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div className="rounded-2xl bg-orange-50/70 border border-orange-200/70 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-orange-800 mb-2">
                      1. The Problem
                    </p>
                    <p className="text-xs text-neutral-700 leading-relaxed">{pillar.problem}</p>
                  </div>

                  <div className="rounded-2xl bg-neutral-50 border border-neutral-200/70 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-neutral-800 mb-2">
                      2. Our Solution
                    </p>
                    <p className="text-xs text-neutral-700 leading-relaxed">{pillar.solution}</p>
                  </div>

                  <div className="rounded-2xl bg-sky-50/60 border border-sky-200/70 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-sky-900 mb-2">
                      3. Technology Deployed
                    </p>
                    <p className="text-xs text-neutral-700 leading-relaxed">{pillar.technology}</p>
                  </div>

                  <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-900 mb-2">
                      4. What We Have Achieved
                    </p>
                    <p className="text-sm text-neutral-900 font-medium leading-relaxed">{pillar.achieved}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          5. LIVE IOT FLEET & RADICAL ECOLOGICAL TRANSPARENCY
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
            >
              <Card className="border border-neutral-200 bg-white shadow-sm overflow-hidden rounded-3xl">
                <figure>
                  <div className="aspect-[4/5] bg-neutral-100">
                    <img
                      src={IMPACT_IMAGES.deployedHive2}
                      alt="BeeYield partner IoT sensor antenna mounted on a wooden beehive in Kibwezi, Makueni County"
                      width={461}
                      height={1024}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <figcaption className="p-5 sm:p-6 bg-white border-t border-neutral-200">
                    <p className="text-sm text-neutral-600 mb-1">Makueni, Kenya • Active Since June 2026</p>
                    <h4 className="text-lg sm:text-xl font-bold text-neutral-900">21 Live IoT Devices (20 Apisense + 1 PLIP) • 105+ Acres</h4>
                  </figcaption>
                </figure>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="space-y-8"
            >
              <div>
                <Badge className="mb-3 bg-beeyield-green/10 text-beeyield-green border-none">
                  IoT Data Stack
                </Badge>
                <h2 className="text-3xl sm:text-4xl font-bold mb-5 text-foreground">
                  Open About Our IoT Fleet &amp; Numbers
                </h2>
                <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
                  Through our official partnerships with <strong>Apisense</strong> and <strong>Intelligent Hives</strong> (Poland), BeeYield deploys <strong>21 live IoT units</strong> (20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 Intelligent Hives load-cell weight scales) alongside live weather &amp; Sentinel-2 satellite telemetry, streaming <strong>{liveDaily.formattedDailyCount} daily data points</strong> into our BeeYield Dashboard and Ceba AI.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="bg-card p-4 rounded-2xl border border-border shadow-xs">
                  <Radio className="h-5 w-5 text-beeyield-green mb-2" />
                  <p className="text-xl font-bold text-foreground">20</p>
                  <p className="text-xs text-muted-foreground font-medium">Apisense VitalSensor In-Hive Units (Temp, Humidity, Acoustics)</p>
                </div>
                <div className="bg-card p-4 rounded-2xl border border-border shadow-xs">
                  <Sprout className="h-5 w-5 text-amber-600 mb-2" />
                  <p className="text-xl font-bold text-foreground">1</p>
                  <p className="text-xs text-muted-foreground font-medium">PLIP Cellular Field Station (Ambient &amp; Bloom)</p>
                </div>
                <div className="bg-card p-4 rounded-2xl border border-border shadow-xs">
                  <Scale className="h-5 w-5 text-blue-600 mb-2" />
                  <p className="text-xl font-bold text-foreground">2 Paired</p>
                  <p className="text-xs text-muted-foreground font-medium">Load-Cell Weight Scales (Paired With PLIP Station)</p>
                </div>
              </div>

              <div className="space-y-4">
                {[
                  { label: "Healthy habitat around our hives", value: 95 },
                  { label: "Hives kept synthetic-miticide-free (organic IPM)", value: 100 },
                  { label: "Hives with normal acoustic baseline", value: 88 },
                ].map((m) => (
                  <div key={m.label} className="bg-card p-5 rounded-2xl border border-border shadow-sm">
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="font-medium text-foreground text-sm">{m.label}</span>
                      <span className="font-bold text-primary">{m.value}%</span>
                    </div>
                    <Progress value={m.value} className="h-2" />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3 font-medium text-foreground">
                <div className="bg-orange-100 w-12 h-12 rounded-lg flex items-center justify-center">
                  <Zap className="h-6 w-6 text-orange-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold">99.9% Data Uptime</p>
                  <p className="text-xs text-muted-foreground">Solar LTE gateways + offline buffering across Kibwezi &amp; Makueni</p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Project Panda Miti */}
      <section className="py-16 sm:py-20 bg-[#F9F7F2] border-y border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 mb-4 text-sm font-semibold text-beeyield-green">
            <TreePine className="h-4 w-4" />
            Project Panda Miti • ~3.0 Tonnes CO₂/yr (~1.2 kg/tree/yr Sapling Basis)
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold mb-5 text-neutral-900">Panda Miti: 2,500+ Planted Toward 45,000 Trees for Kibwezi</h2>
          <p className="text-base sm:text-lg text-neutral-700 leading-relaxed mb-8">
            We plant deep-rooted indigenous and drought-adapted species, including <em>Acacia tortilis</em>, <em>Acacia mellifera</em>, <em>Melia volkensii</em> (Mukau), and naturalized <em>Moringa oleifera</em>, cooling apiary microclimates by up to 6 °C, recharging dryland aquifers, and supplying year-round bee forage.
          </p>
          <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px]" asChild>
            <Link to="/panda-miti">Explore Project Panda Miti <ArrowRight className="h-4 w-4" /></Link>
          </Button>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          7. 2030 BIOSPHERE ROADMAP
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-background">
        <div className="container mx-auto px-4">
          <div className="text-center mb-16 max-w-2xl mx-auto">
            <h2 className="text-4xl font-bold mb-4 text-foreground">Our Goals for 2030</h2>
            <p className="text-muted-foreground">
              Scaling proven Kenyan precision apiculture, reforestation, and traceable honey to thousands more farmers across Africa.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 max-w-6xl mx-auto">
            {[
              { title: "More hives", desc: "Deploy sensors across 10,000+ monitored beehives.", icon: Bug, bg: "bg-orange-100", color: "text-orange-600" },
              { title: "More trees", desc: "Plant and track 45,000+ Kibwezi trees toward 100,000 regionally.", icon: TreePine, bg: "bg-green-100", color: "text-[#1B9157]" },
              { title: "Solar power", desc: "Run 100% of field gateways and data hubs on solar energy.", icon: Zap, bg: "bg-yellow-100", color: "text-yellow-600" },
              { title: "More beekeepers", desc: "Partner with 200+ rural beekeepers and commercial orchards.", icon: Globe, bg: "bg-blue-100", color: "text-blue-600" },
            ].map((item, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
              >
                <Card className="border-none shadow-lg hover:shadow-xl transition-all h-full">
                  <CardContent className="p-6">
                    <div className={`${item.bg} w-12 h-12 rounded-lg flex items-center justify-center mb-4`}>
                      <item.icon className={`h-6 w-6 ${item.color}`} />
                    </div>
                    <h3 className="text-xl font-bold mb-3 text-foreground">{item.title}</h3>
                    <p className="text-muted-foreground text-sm leading-relaxed">{item.desc}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          8. IMPACT CTA
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4 max-w-5xl">
          <div className="bg-secondary/30 p-10 md:p-12 rounded-2xl border border-secondary text-center max-w-3xl mx-auto">
            <div className="bg-green-100 w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-6">
              <Heart className="h-7 w-7 text-[#1B9157]" />
            </div>
            <h2 className="text-3xl md:text-4xl font-bold mb-4 text-foreground">Help Us Protect Bees</h2>
            <p className="text-lg text-muted-foreground leading-relaxed mb-8">
              Whether you buy our traceable 2026 honey, partner with us for orchard pollination, or support Panda Miti reforestation, we&apos;d love to work together.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <Button size="lg" asChild className="w-full sm:w-auto sm:min-w-[200px] shadow-md gap-2">
                <Link to="/contact">Contact Us <ArrowRight className="h-4 w-4" /></Link>
              </Button>
              <Button size="lg" variant="outline" onClick={() => setReportModalOpen(true)} className="w-full sm:w-auto sm:min-w-[200px] gap-2 bg-white border-neutral-300 text-neutral-900">
                <Mail className="h-4 w-4" /> Email 2020 to 2026 Report
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-white border-t border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-8">
          <div className="rounded-3xl border border-neutral-200 bg-[#FAFAF8] p-6 sm:p-8 space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Scientific Methodology &amp; Peer-Reviewed Citation Registry
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                Primary Literature &amp; Field Disclosure Standards
              </h2>
              <p className="text-sm text-neutral-600 leading-relaxed max-w-3xl">
                Every BeeYield operational benchmark separates observational partner-farm records from peer-reviewed literature and laboratory validation.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs leading-relaxed text-neutral-700">
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1">
                <p className="font-bold text-neutral-900">Colony Loss &amp; East African Drivers</p>
                <p>Kenya 27.2% active-season loss (<em>icipe</em>, 2023/24) &amp; 21.3% 9-country SSA average (<em>PLOS ONE</em>, 2022/23), driven by drought/dearth, absconding, theft, bushfires, and pests.</p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1">
                <p className="font-bold text-neutral-900">In-Hive VOC &amp; Thermal Telemetry</p>
                <p>Apisense VitalSensor 95% recognition / 85% spread prediction reflects laboratory validation (<em>Stasiowska et al., Sensors 2026, DOI: 10.3390/s26227162</em>), now undergoing East African field validation in Makueni. Pre-swarm thermal warm-up (+1.5–3.4 °C followed by departure drop) follows <em>Ferrari et al. (2008)</em>; hive-weight detrending follows <em>Meikle et al. (2008)</em>.</p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1">
                <p className="font-bold text-neutral-900">Frames-Per-Acre &amp; Yield Disclosure</p>
                <p>Colony-strength scaling (16-frame vs. 2×8-frame ~30% foraging force) follows <em>Farrar (1937)</em> &amp; <em>Delaplane &amp; Mayer (2000)</em>; crop dependency cites <em>Klein et al. (2007)</em>. BeeYield&apos;s 9–18% mango yield lift reflects observational partner-farm records across 105+ Makueni acres (results vary by cultivar and weather).</p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1">
                <p className="font-bold text-neutral-900">COLOSS BEEBOOK IPM &amp; Screening</p>
                <p>BeeVision v3.0 / FrameSense v2 (4.9 mm <em>A. m. scutellata</em>) and BeeSound Edge Acoustics v5.0 are Tier 1 screening aids; treatment thresholds require Tier 2 physical confirmation (COLOSS 300-bee alcohol/soap wash; matchstick ropiness/microscopy for AFB/EFB).</p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1">
                <p className="font-bold text-neutral-900">Honey Standards &amp; 50/50 Rule</p>
                <p>Raw honey complies with <em>Codex CXS 12-1981</em> &amp; <em>KEBS KS EAS 36:2020</em> (≤20.0% moisture ceiling), meeting BeeYield&apos;s internal Export Grade A target (&lt;18.0%; 16.8% 2026 avg), cold-extracted &lt;35 °C under a 100% synthetic-miticide-free (organic IPM) and 50/50 bee-first rule.</p>
              </div>
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1">
                <p className="font-bold text-neutral-900">Project Panda Miti Carbon Basis</p>
                <p>Estimated ~3.0 tonnes CO₂/yr across 2,500+ dryland trees reflects a conservative Year 1–3 sapling rate (~1.2 kg CO₂/tree/yr) across indigenous <em>Acacia</em>, <em>Melia volkensii</em>, <em>Balanites</em>, <em>Tamarindus</em>, <em>Adansonia</em>, and naturalized <em>Moringa oleifera</em>, scaling as canopy matures.</p>
              </div>
            </div>
          </div>

          <ExpertQuoteBlock
            quote="Over 75% of leading global food crops depend to some extent on animal pollination, making healthy managed and wild pollinator habitats essential for resilient farm yields and food security."
            author="FAO Pollination Services"
            role="Global Action on Pollination"
            organization="Food and Agriculture Organization of the United Nations"
            sourceUrl={BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION.url}
            sourceLabel="FAO Pollination"
          />
          <AuthoritativeSourcesStrip
            id="impact-sources"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.IPBES,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
            ]}
          />
        </div>
      </section>

      <PageFaqSection faqs={PAGE_FAQS} />
      <ImpactReportModal open={reportModalOpen} onOpenChange={setReportModalOpen} liveStats={liveStats} />
    </BeeYieldPageShell>
  );
};

export default Impact;
