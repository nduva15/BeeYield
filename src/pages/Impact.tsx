import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import {
  Sprout, TreePine, Bug, Mail, ArrowRight,
  ShieldCheck, Zap, Globe, Heart, Radio, Camera, Scale, Users, Droplets, Cpu, Waves, Brain, Stethoscope,
} from "lucide-react";
import { Link } from "react-router-dom";
import beeyieldService from "@/services/beeyieldService";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { ImpactReportModal } from "@/components/ImpactReportModal";
import {
  HONEY_SALES_2020_2026,
  HONEY_SALES_TOTALS,
  IMPACT_PROBLEM_PILLARS,
  IMPACT_TECHNOLOGY_STACK,
  type ImpactLiveStats,
} from "@/lib/impact-report";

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

const Impact = () => {
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [liveStats, setLiveStats] = useState<ImpactLiveStats | null>(null);

  useEffect(() => {
    beeyieldService.getImpactStats().then((data) => {
      if (data) setLiveStats(data);
    });
  }, []);

  const stats = [
    { label: "Live partner IoT devices", value: "23", icon: Radio, color: "text-[#1B9157]", bg: "bg-green-100" },
    { label: "Honey harvested (2020–2026)", value: `${HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(0)} kg`, icon: Droplets, color: "text-amber-600", bg: "bg-amber-100" },
    { label: "Acres pollinated", value: "105+", icon: Sprout, color: "text-yellow-600", bg: "bg-yellow-100" },
    { label: "Bees protected", value: "2.4M+", icon: Bug, color: "text-orange-600", bg: "bg-orange-100" },
    { label: "Trees planted (45k goal)", value: "2,500+", icon: TreePine, color: "text-purple-600", bg: "bg-purple-100" },
    { label: "Farmers & keepers trained", value: "50+", icon: Users, color: "text-blue-600", bg: "bg-blue-100" },
  ];

  const fieldMediaHighlights = [
    {
      src: IMPACT_IMAGES.langstrothYard,
      tag: "Apiary & Honey",
      title: "184+ Managed Langstroth Hives",
      caption: "Elevated anti-termite Langstroth rows under natural shade in Kibwezi producing our 2020–2026 pure raw honey.",
    },
    {
      src: IMPACT_IMAGES.apisenseCluster1,
      tag: "In-Hive IoT",
      title: "20 Live ApiSense In-Hive Probes",
      caption: "African honey bees clustering naturally on biocompatible probes deployed through the BeeYield × ApiSense partnership.",
    },
    {
      src: IMPACT_IMAGES.hiveScale,
      tag: "Pollination Scales",
      title: "Under-Hive Load-Cell Telemetry",
      caption: "Continuous hive weight monitoring verifying nectar flow and pollination biomass across Makueni & Kitui farms.",
    },
    {
      src: IMPACT_IMAGES.canopyLogHive,
      tag: "Panda Miti & Canopy",
      title: "Acacia Shade & Dryland Restoration",
      caption: "Indigenous acacia canopy cooling hive microclimates by up to 6 °C while anchoring our 45,000-tree Panda Miti goal.",
    },
  ];

  return (
    <BeeYieldPageShell className="min-h-screen bg-background p-0">
      <SEO
        title="2020–2026 Impact Report | Honey Sales, Pollination, Panda Miti & IoT"
        description="Measurable impact of BeeYield (2020–2026): 843 kg pure honey harvested under the 50/50 rule, 2.4M+ bees protected, 105+ acres pollinated, 23 live partner IoT devices, and 2,500+ native Panda Miti trees planted."
        keywords="protecting bees, bees, apiary, precision pollination, honey sales 2020-2026, Panda Miti, IoT hive sensors, Makueni farmers, ecological impact Kenya"
        url="/impact"
        image="/images/story/apisense-bees-cluster-1.png"
      />

      {/* ═══════════════════════════════════════════════════════════════
          1. HERO SECTION
      ═══════════════════════════════════════════════════════════════ */}
      <section className="relative py-24 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container mx-auto px-4 relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-4xl mx-auto text-center"
          >
            <Badge className="mb-6 bg-primary/10 text-primary border-primary/20">
              <Globe className="w-3 h-3 mr-2" />
              2020–2026 Impact Report
            </Badge>
            <h1 className="text-4xl md:text-6xl font-bold mb-6 tracking-tight text-foreground">
              What We&apos;ve Built <br /> From 2020 to 2026
            </h1>
            <p className="text-xl md:text-2xl text-muted-foreground leading-relaxed mb-8">
              184+ managed hives, {HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(0)} kg of traceable honey harvested under our 50/50 rule, 23 live partner IoT devices, 105+ acres pollinated, and 2,500+ Panda Miti trees planted in Makueni County, Kenya.
            </p>

            <Button
              size="lg"
              className="shadow-xl h-14 text-base px-8 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-2xl"
              onClick={() => setReportModalOpen(true)}
            >
              <Mail className="mr-2 h-5 w-5" />
              Download 7-Page 2020–2026 Impact Report (PDF)
            </Button>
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
                <div className="bg-[#14532d] text-white px-6 py-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-beeyield-gold text-[#14291a] text-xs font-black">
                      {pillar.number}
                    </span>
                    <h3 className="text-base md:text-lg font-bold tracking-tight">{pillar.category}</h3>
                  </div>
                  <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-widest text-emerald-200">
                    Category {pillar.number}
                  </span>
                </div>

                <CardContent className="p-6 grid md:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div className="rounded-2xl bg-orange-50/70 border border-orange-200/70 p-4">
                    <p className="text-[10px] font-black uppercase tracking-wider text-orange-800 mb-2">
                      1. The Problem
                    </p>
                    <p className="text-xs text-neutral-700 leading-relaxed">{pillar.problem}</p>
                  </div>

                  <div className="rounded-2xl bg-neutral-50 border border-neutral-200/70 p-4">
                    <p className="text-[10px] font-black uppercase tracking-wider text-neutral-800 mb-2">
                      2. Our Solution
                    </p>
                    <p className="text-xs text-neutral-700 leading-relaxed">{pillar.solution}</p>
                  </div>

                  <div className="rounded-2xl bg-sky-50/60 border border-sky-200/70 p-4">
                    <p className="text-[10px] font-black uppercase tracking-wider text-sky-900 mb-2">
                      3. Technology Deployed
                    </p>
                    <p className="text-xs text-neutral-700 leading-relaxed">{pillar.technology}</p>
                  </div>

                  <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-4">
                    <p className="text-[10px] font-black uppercase tracking-wider text-emerald-900 mb-2">
                      4. What We Have Achieved
                    </p>
                    <p className="text-xs text-emerald-950 font-medium leading-relaxed">{pillar.achieved}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          3. HONEY PRODUCTION & SALES LEDGER (2020–2026)
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 bg-white border-y border-neutral-100">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <Badge className="mb-3 bg-amber-100 text-amber-800 border-amber-200">
                7-Year Verified Harvest &amp; Sales Record
              </Badge>
              <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">
                Honey Production &amp; Sales (2020–2026)
              </h2>
              <p className="text-muted-foreground mt-2 max-w-2xl text-sm md:text-base">
                Every kilogram harvested is matched 1:1 with a 50% honey reserve left inside the hive. Pre-2026 seasons are fully sold and archived; the January 2026 60.0 kg reserve (30 batches) is active for live QR verification.
              </p>
            </div>
            <div className="flex gap-3 shrink-0">
              <Button variant="outline" asChild className="rounded-xl font-bold">
                <Link to="/verify">Verify 2026 Batches</Link>
              </Button>
              <Button asChild className="rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold">
                <Link to="/shop">Shop Traceable Honey</Link>
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-neutral-200 shadow-sm bg-white">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-beeyield-green text-white text-xs uppercase tracking-wider">
                  <th className="py-3.5 px-4 font-bold">Year</th>
                  <th className="py-3.5 px-4 font-bold">Honey Variety</th>
                  <th className="py-3.5 px-4 font-bold">Harvested</th>
                  <th className="py-3.5 px-4 font-bold">50% Left for Bees</th>
                  <th className="py-3.5 px-4 font-bold">Batches</th>
                  <th className="py-3.5 px-4 font-bold">Direct Retail Value (KES)</th>
                  <th className="py-3.5 px-4 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {HONEY_SALES_2020_2026.map((row) => (
                  <tr
                    key={row.year}
                    className={`border-b border-neutral-100 ${row.year === 2026 ? "bg-emerald-50/60 font-semibold" : "hover:bg-neutral-50"
                      }`}
                  >
                    <td className="py-3.5 px-4 font-bold text-neutral-900">{row.year}</td>
                    <td className="py-3.5 px-4 text-neutral-700">{row.honeyType}</td>
                    <td className="py-3.5 px-4 font-bold text-beeyield-green">{row.harvestedKg.toFixed(1)} kg</td>
                    <td className="py-3.5 px-4 text-neutral-700">{row.beeReserveKg.toFixed(1)} kg</td>
                    <td className="py-3.5 px-4 text-neutral-700">{row.batchesCount}</td>
                    <td className="py-3.5 px-4 font-mono text-neutral-900">
                      KES {row.retailBenchmarkKes.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold ${row.year === 2026
                            ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                            : "bg-neutral-100 text-neutral-600"
                          }`}
                      >
                        {row.status}
                      </span>
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#FAF9F5] font-black text-neutral-900 border-t-2 border-beeyield-green/30">
                  <td className="py-4 px-4">TOTAL</td>
                  <td className="py-4 px-4">7 Verified Seasons (2020–2026)</td>
                  <td className="py-4 px-4 text-beeyield-green">{HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(1)} kg</td>
                  <td className="py-4 px-4">{HONEY_SALES_TOTALS.totalBeeReserveKg.toFixed(1)} kg</td>
                  <td className="py-4 px-4">{HONEY_SALES_TOTALS.totalBatches}</td>
                  <td className="py-4 px-4 font-mono">
                    KES {HONEY_SALES_TOTALS.totalRetailBenchmarkKes.toLocaleString()}
                  </td>
                  <td className="py-4 px-4 text-emerald-700">100% Pure Raw</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Direct retail value benchmark calculated at BeeYield&apos;s standard jar pricing (250g KES 250 / 500g KES 500 / 1kg KES 1,000 = KES 1,000/kg).
          </p>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          4. FARMERS, POLLINATION & AUTHENTIC FIELD MEDIA
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 bg-[#FAF9F5] border-b border-neutral-100">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div>
              <Badge className="mb-3 bg-beeyield-green/10 text-beeyield-green border-none">
                <Camera className="w-3.5 h-3.5 mr-1.5" />
                Farmers, Pollination &amp; Field Media
              </Badge>
              <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">
                Real Farms, Real Growers &amp; 41+ Verified Field Photos
              </h2>
              <p className="text-muted-foreground mt-2 max-w-2xl text-sm md:text-base">
                Across Makueni, Kibwezi, and Kitui, partner growers observe 9–18% higher orchard yields across 105+ pollinated acres (mango, citrus, maize, vegetables, beans, sunflower), documented with authentic field media—never stock renders.
              </p>
            </div>
            <Button variant="outline" asChild className="rounded-xl font-bold shrink-0 gap-2">
              <Link to="/media">
                Explore Full Media Archive <ArrowRight className="w-4 h-4" />
              </Link>
            </Button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {fieldMediaHighlights.map((item) => (
              <Card key={item.title} className="border-neutral-200/80 overflow-hidden shadow-sm hover:shadow-lg transition-all flex flex-col">
                <div className="aspect-[4/3] bg-neutral-100 overflow-hidden">
                  <img
                    src={item.src}
                    alt={item.title}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                  />
                </div>
                <CardContent className="p-5 flex-1 flex flex-col">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-beeyield-green mb-1.5">
                    {item.tag}
                  </span>
                  <h3 className="font-bold text-base text-neutral-900 mb-2">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.caption}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          4B. FIVE-PILLAR TECHNOLOGY STACK (PLIP, IN-HIVE, DISEASES, EDGE SOUND, CEBA AI)
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 bg-white border-b border-neutral-100">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <Badge className="mb-3 bg-sky-50 text-sky-900 border-sky-200">
              <Cpu className="w-3.5 h-3.5 mr-1.5" />
              Five Integrated Technology Modules
            </Badge>
            <h2 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight mb-4">
              PLIP, In-Hive, Diseases, Edge Sound Analysis &amp; Ceba AI
            </h2>
            <p className="text-muted-foreground text-sm md:text-base leading-relaxed">
              Every hardware node, acoustic DSP pipeline, disease reference library, and AI assistant powering BeeYield&apos;s Kenyan apiaries and partner farms—deployed through our official partnerships with ApiSense and Intelligent Hives alongside BeeYield&apos;s own platform.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {IMPACT_TECHNOLOGY_STACK.map((mod) => {
              const IconMap: Record<string, typeof Cpu> = {
                plip: Scale,
                "in-hive": Radio,
                diseases: Stethoscope,
                "edge-sound": Waves,
                "ceba-ai": Brain,
              };
              const ModIcon = IconMap[mod.id] ?? Cpu;

              return (
                <Card
                  key={mod.id}
                  className={`border border-neutral-200/80 rounded-3xl shadow-sm hover:shadow-md transition-all flex flex-col overflow-hidden bg-white ${
                    mod.id === "ceba-ai" ? "md:col-span-2 lg:col-span-2" : ""
                  }`}
                >
                  <div className="bg-[#14532d] text-white px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-beeyield-gold text-[#14291a] text-xs font-black">
                        {mod.number}
                      </span>
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-100 truncate">
                        {mod.status}
                      </span>
                    </div>
                    <ModIcon className="h-4 w-4 text-emerald-200 shrink-0" />
                  </div>

                  <CardContent className="p-6 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div>
                        <h3 className="text-lg font-bold text-neutral-900 leading-snug">{mod.name}</h3>
                        <p className="text-xs font-semibold text-beeyield-green mt-1">{mod.subtitle}</p>
                      </div>
                      <p className="text-xs text-neutral-700 leading-relaxed">{mod.description}</p>
                      <div className="rounded-2xl bg-sky-50/70 border border-sky-200/70 p-3.5">
                        <p className="text-[10px] font-black uppercase tracking-wider text-sky-900 mb-1">
                          Technical Specifications
                        </p>
                        <p className="text-[11px] text-sky-950 leading-relaxed">{mod.specs}</p>
                      </div>
                    </div>

                    <div className="pt-1">
                      <Link
                        to={mod.route}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-beeyield-green hover:underline"
                      >
                        Explore module <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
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
              <Card className="border-none shadow-lg overflow-hidden">
                <div className="aspect-[4/5] bg-muted">
                  <img
                    src={IMPACT_IMAGES.deployedHive2}
                    alt="BeeYield telemetry hardware fitted on a Kenyan beehive in Kibwezi"
                    className="w-full h-full object-cover"
                  />
                </div>
                <CardContent className="p-6">
                  <p className="text-sm text-muted-foreground mb-1">Makueni, Kenya • Active Since June 2026</p>
                  <h4 className="text-xl font-bold text-foreground">23 Live Partner IoT Devices • 105+ Acres</h4>
                </CardContent>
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
                  IoT Telemetry Stack
                </Badge>
                <h2 className="text-4xl font-bold mb-5 text-foreground">
                  Open About Our IoT Fleet &amp; Numbers
                </h2>
                <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
                  Through our official partnerships with <strong>ApiSense</strong> and <strong>Intelligent Hives</strong> (Poland), BeeYield deploys <strong>23 live IoT units</strong> directly inside Kenyan hives—streaming 2,000+ daily telemetry datapoints into our BeeYield Dashboard and Ceba AI.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="bg-card p-4 rounded-2xl border border-border shadow-xs">
                  <Radio className="h-5 w-5 text-beeyield-green mb-2" />
                  <p className="text-xl font-black text-foreground">20</p>
                  <p className="text-xs text-muted-foreground font-medium">ApiSense In-Hive Probes (Temp, Humidity, Acoustics)</p>
                </div>
                <div className="bg-card p-4 rounded-2xl border border-border shadow-xs">
                  <Sprout className="h-5 w-5 text-amber-600 mb-2" />
                  <p className="text-xl font-black text-foreground">1</p>
                  <p className="text-xs text-muted-foreground font-medium">In-Land PLIP Field Station (Ambient &amp; Bloom)</p>
                </div>
                <div className="bg-card p-4 rounded-2xl border border-border shadow-xs">
                  <Scale className="h-5 w-5 text-blue-600 mb-2" />
                  <p className="text-xl font-black text-foreground">2</p>
                  <p className="text-xs text-muted-foreground font-medium">Under-Hive Load-Cell Weight Scales</p>
                </div>
              </div>

              <div className="space-y-4">
                {[
                  { label: "Healthy habitat around our hives", value: 95 },
                  { label: "Hives kept free of harsh chemicals", value: 100 },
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
                  <p className="text-sm font-semibold">99.9% Telemetry Uptime</p>
                  <p className="text-xs text-muted-foreground">Solar LTE gateways + offline buffering across Kibwezi &amp; Makueni</p>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          6. PROJECT PANDA MITI
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 max-w-4xl text-center">
          <div className="inline-flex items-center gap-2 mb-4 text-sm font-medium opacity-90">
            <TreePine className="h-4 w-4" />
            Project Panda Miti • 3.0 Tons CO2/yr Offset
          </div>
          <h2 className="text-3xl font-bold mb-6">Panda Miti: 2,500+ Planted Toward 45,000 Trees for Kibwezi</h2>
          <p className="text-lg opacity-90 leading-relaxed mb-8">
            We plant deep-rooted native species—<em>Acacia tortilis</em>, <em>Acacia mellifera</em>, <em>Melia volkensii</em> (Mukau), and <em>Moringa oleifera</em>—cooling apiary microclimates by up to 6 °C, recharging dryland aquifers, and supplying year-round bee forage.
          </p>
          <Button variant="secondary" asChild className="gap-2 font-bold">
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
              { title: "Solar power", desc: "Run 100% of field gateways and telemetry hubs on solar energy.", icon: Zap, bg: "bg-yellow-100", color: "text-yellow-600" },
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
            <div className="flex flex-wrap justify-center gap-4">
              <Button size="lg" asChild className="shadow-xl gap-2">
                <Link to="/contact">Contact Us <ArrowRight className="h-4 w-4" /></Link>
              </Button>
              <Button size="lg" variant="outline" onClick={() => setReportModalOpen(true)} className="gap-2">
                <Mail className="h-4 w-4" /> Download / Email 2020–2026 Impact Report
              </Button>
            </div>
          </div>
        </div>
      </section>

      <ImpactReportModal open={reportModalOpen} onOpenChange={setReportModalOpen} liveStats={liveStats} />
    </BeeYieldPageShell>
  );
};

export default Impact;
