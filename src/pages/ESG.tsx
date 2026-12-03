import { useState, useEffect } from "react";
import {
  Heart, Sprout, Globe, ArrowRight, Quote,
  TreePine, Bug, MapPin, ShieldCheck, Radio, Mail,
} from "lucide-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { ImpactReportModal } from "@/components/ImpactReportModal";
import type { ImpactLiveStats } from "@/lib/impact-report";
import beeyieldService from "@/services/beeyieldService";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";

const ESG_IMAGES = {
  deployedHive2: "/images/story/deployed-hive-antenna-2.png",
  apisenseCluster2: "/images/story/apisense-bees-cluster-2.png",
  hangingLogHives: "/images/story/hives/hanging-log-hives-canopy.jpg",
  mangoFarm: "/images/pollination/mango-orange-farm-wide.jpg",
  mangoBloom: "/images/pollination/mango-bloom-canopy-wide.jpg",
};

const ESG = () => {
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [liveStats, setLiveStats] = useState<ImpactLiveStats | null>(null);

  useEffect(() => {
    beeyieldService.getImpactStats().then((data) => {
      if (data) setLiveStats(data);
    });
  }, []);

  const hiveCount = liveStats?.hive_count ? `${liveStats.hive_count}` : "184+";

  const impactStats = [
    { value: "23", label: "Live Partner IoT Devices", icon: Radio, description: "20 in-hive, 1 in-land PLIP, 2 scales" },
    { value: hiveCount, label: "Managed Hives", icon: Bug, description: "Kibwezi & Makueni apiaries" },
    { value: "105+", label: "Acres Pollinated", icon: MapPin, description: "9–18% observed yield lift" },
    { value: "2,500+", label: "Trees Planted", icon: Sprout, description: "Toward 45,000 Panda Miti goal" },
    { value: "3.0t", label: "Carbon Offset", icon: TreePine, description: "CO₂ sequestered per year" },
    { value: "2.4M+", label: "Bees Protected", icon: Heart, description: "100% chemical-free baseline" },
  ];

  return (
    <BeeYieldPageShell className="bg-white">
      <SEO
        title="2026 ESG Report | Environmental, Social & Governance"
        description="BeeYield 2026 ESG Report: 184+ managed hives, 23 live partner IoT devices, 105+ acres pollinated, 2,500+ native Panda Miti trees planted, and a strict 50/50 ethical harvest rule."
        keywords="BeeYield ESG report, sustainable beekeeping Kenya, Panda Miti reforestation, precision pollination ESG, 50/50 honey harvest, women-led agritech Kenya"
        url="/esg"
        image="/images/story/apisense-bees-cluster-2.png"
      />

      {/* ═══ HERO ═══ */}
      <section className="relative py-24 md:py-32 overflow-hidden border-b border-neutral-100">
        <StoryHeroBackground />

        <div className="container relative z-10 mx-auto px-4">
          <div className="mx-auto max-w-4xl text-center">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
              <Globe className="w-3.5 h-3.5 mr-2" />
              Verified 2026 ESG Framework
            </Badge>
            <h1 className="text-4xl md:text-6xl font-bold text-neutral-900 mb-6 tracking-tight leading-[1.08]">
              Governance <span className="text-beeyield-green">by Integrity.</span>
            </h1>
            <p className="text-lg md:text-xl text-neutral-600 max-w-2xl mx-auto leading-relaxed mb-10">
              Every ESG metric at BeeYield is backed by live field data from 23 partner IoT devices across {hiveCount} managed hives, 105+ pollinated acres, and 2,500+ native trees planted in Makueni County.
            </p>

            <div className="flex flex-wrap justify-center gap-4">
              <Button
                size="lg"
                className="h-14 px-8 bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm rounded-2xl transition-all shadow-xl shadow-beeyield-green/20"
                onClick={() => setReportModalOpen(true)}
              >
                <Mail className="w-4 h-4 mr-2" />
                Get the 2026 ESG Report
              </Button>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="h-14 px-8 border-neutral-200 bg-white/90 text-neutral-900 font-bold text-sm rounded-2xl hover:bg-neutral-50 transition-all"
              >
                <Link to="/commitment">Vision &amp; Purpose</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ VERIFIED 2026 METRICS GRID ═══ */}
      <section className="py-20 bg-[#FAF9F5] border-b border-neutral-200/70">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5">
            {impactStats.map((stat, idx) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.05 }}
                className="group bg-white rounded-2xl p-5 border border-neutral-200/80 shadow-sm hover:shadow-md hover:border-beeyield-green/30 transition-all text-center flex flex-col items-center"
              >
                <div className="w-12 h-12 mb-4 rounded-2xl bg-beeyield-green/10 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <stat.icon className="w-5 h-5 text-beeyield-green" />
                </div>
                <div className="text-2xl font-bold text-neutral-900 mb-1 tracking-tight">{stat.value}</div>
                <div className="text-xs font-semibold text-neutral-800 mb-1">{stat.label}</div>
                <p className="text-[11px] text-neutral-500 leading-snug">{stat.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ E, S & G PILLARS ═══ */}
      <section className="py-24 bg-white">
        <div className="container mx-auto px-4">
          <div className="max-w-6xl mx-auto space-y-20">

            {/* E — Environmental */}
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div className="space-y-6">
                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none font-semibold text-xs uppercase tracking-wider px-3.5 py-1">
                  E — Environmental
                </Badge>
                <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
                  Biodiversity Stewardship &amp; Carbon Offsets
                </h2>
                <p className="text-neutral-600 leading-relaxed">
                  Through precision pollination across 105+ client acres and 2,500+ indigenous trees planted toward our 45,000-tree Panda Miti goal in Makueni County, we sequester 3.0 tons of CO₂ each year. Continuous weight scale monitoring verifies nectar flow without disturbing colonies.
                </p>
                <div className="grid grid-cols-2 gap-6 pt-5 border-t border-neutral-200">
                  <div>
                    <span className="text-3xl font-bold text-beeyield-green">3.0t</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">CO₂ Sequestered / Year</p>
                  </div>
                  <div>
                    <span className="text-3xl font-bold text-beeyield-green">2,500+</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">Trees Planted of 45,000 Goal</p>
                  </div>
                </div>
              </div>
              <div className="group rounded-[2rem] overflow-hidden shadow-xl border border-neutral-200 aspect-[4/3] bg-neutral-100">
                <img
                  src={ESG_IMAGES.hangingLogHives}
                  alt="Traditional log hives hanging in acacia shade at our Kibwezi apiary"
                  loading="lazy"
                  className="w-full h-full object-cover object-[center_40%] group-hover:scale-105 transition-transform duration-700"
                />
              </div>
            </div>

            {/* S — Social */}
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div className="order-2 lg:order-1 relative group">
                <div className="relative rounded-[2rem] overflow-hidden shadow-xl border border-neutral-200 aspect-[4/3] bg-neutral-100">
                  <img
                    src={ESG_IMAGES.mangoFarm}
                    alt="BeeYield partner mango and citrus farm in Makueni, Kenya"
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/60 via-transparent to-transparent" />
                  <p className="absolute bottom-5 left-5 text-white font-semibold text-sm">
                    Partner mango &amp; citrus farm · Makueni, Kenya
                  </p>
                </div>
                <div className="hidden sm:block absolute -bottom-5 -right-4 w-32 md:w-36 aspect-[3/4] rounded-2xl overflow-hidden border-4 border-white shadow-xl">
                  <img
                    src={ESG_IMAGES.mangoBloom}
                    alt="Mango tree in bloom ready for pollination"
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="order-1 lg:order-2 space-y-6">
                <Badge className="bg-amber-500/10 text-amber-800 border border-amber-200 font-semibold text-xs uppercase tracking-wider px-3.5 py-1">
                  S — Social Impact
                </Badge>
                <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
                  Farmer Prosperity &amp; Women-Led Innovation
                </h2>
                <p className="text-neutral-600 leading-relaxed">
                  Founded in Kibwezi by siblings Timothy, Agatha, and Carole Nduva with 66% women founding leadership. We have trained 50+ local smallholders and youth beekeepers, and help mango, citrus, sunflower, bean, maize, and vegetable growers lift yields by 9–18% using our frames-per-acre model.
                </p>
                <div className="grid grid-cols-3 gap-4 pt-5 border-t border-neutral-200">
                  <div>
                    <span className="text-2xl sm:text-3xl font-bold text-amber-700">9–18%</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">Observed Yield Lift</p>
                  </div>
                  <div>
                    <span className="text-2xl sm:text-3xl font-bold text-amber-700">50+</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">Farmers Trained</p>
                  </div>
                  <div>
                    <span className="text-2xl sm:text-3xl font-bold text-amber-700">66%</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">Women Leadership</p>
                  </div>
                </div>
              </div>
            </div>

            {/* G — Governance */}
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div className="space-y-6">
                <Badge className="bg-neutral-100 text-neutral-800 border border-neutral-200 font-semibold text-xs uppercase tracking-wider px-3.5 py-1">
                  G — Governance
                </Badge>
                <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
                  Transparent Data &amp; The 50/50 Harvest Rule
                </h2>
                <p className="text-neutral-600 leading-relaxed">
                  Through our official partnership with Apisense (signed June 2026), 23 live partner IoT devices (20 Apisense in-hive IoT devices, 1 in-land PLIP device, and 2 weight scales) stream over 2,000 daily readings into Ceba AI and the BeeYield Dashboard. We strictly leave 50% of all honey in the hive so colonies survive dry seasons.
                </p>
                <div className="grid grid-cols-2 gap-6 pt-5 border-t border-neutral-200">
                  <div>
                    <span className="text-3xl font-bold text-neutral-900">23</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">Live Partner IoT Devices</p>
                  </div>
                  <div>
                    <span className="text-3xl font-bold text-beeyield-green">50/50</span>
                    <p className="text-xs font-semibold text-neutral-500 mt-1">Ethical Harvest Rule</p>
                  </div>
                </div>
              </div>
              <div className="rounded-[2rem] overflow-hidden shadow-xl border border-neutral-200 aspect-[4/3] bg-neutral-100">
                <img
                  src={ESG_IMAGES.apisenseCluster2}
                  alt="Apisense in-hive IoT device surrounded by worker bees"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ═══ PROJECT PANDA MITI (E IN ESG) ═══ */}
      <section className="py-20 bg-[#FAF9F5] border-y border-neutral-200/70">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="rounded-[2rem] bg-white border border-neutral-200/80 p-8 sm:p-12 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none font-semibold text-xs uppercase tracking-wider px-3.5 py-1.5">
                <TreePine className="w-3.5 h-3.5 mr-1.5" />
                Environmental Pillar · Project Panda Miti
              </Badge>
              <span className="text-xs font-semibold text-beeyield-green bg-beeyield-green/10 px-3 py-1 rounded-full">
                2,500+ / 45,000 Trees Planted (5.6%)
              </span>
            </div>

            <div className="grid lg:grid-cols-12 gap-8 items-center mb-8">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-3xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                  Panda Miti: <span className="text-beeyield-green">45,000 Native Trees</span> for Bee Survival &amp; Water Restoration
                </h2>
                <p className="text-neutral-600 text-sm sm:text-base leading-relaxed">
                  Panda Miti (&ldquo;Plant Trees&rdquo;) restores semi-arid landscapes in Kibwezi, Makueni County. Drought-tolerant native species — Acacia, Mukau, Moringa, and Baobab — recharge soil moisture, cool hive microclimates, and provide year-round blossoms for bees.
                </p>
              </div>

              <div className="lg:col-span-5 bg-[#FAF9F5] p-6 rounded-2xl border border-neutral-200/80 space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-semibold text-neutral-700">
                    <span>Reforestation Progress</span>
                    <span className="text-beeyield-green font-bold">2,500+ of 45,000</span>
                  </div>
                  <div className="h-3 w-full bg-neutral-200/70 rounded-full overflow-hidden">
                    <div className="h-full bg-beeyield-green rounded-full w-[5.6%]" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t border-neutral-200/70">
                  <div className="p-2.5 rounded-xl bg-white border border-neutral-100">
                    <div className="font-bold text-neutral-900">~250</div>
                    <div className="text-[11px] text-neutral-500">Bees / tree</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-neutral-100">
                    <div className="font-bold text-neutral-900">~5,000</div>
                    <div className="text-[11px] text-neutral-500">Blossoms / tree</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-neutral-100">
                    <div className="font-bold text-beeyield-green">3.0t</div>
                    <div className="text-[11px] text-neutral-500">CO₂ / year</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-6 border-t border-neutral-100">
              <Button asChild size="lg" className="bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-2xl px-7">
                <Link to="/panda-miti">
                  Explore Project Panda Miti <ArrowRight className="w-4 h-4 ml-2" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ FOOD SECURITY (SDG 2) ═══ */}
      <section className="py-24 bg-white">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div>
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
                Strategic Focus: SDG 2 Zero Hunger
              </Badge>
              <h2 className="text-3xl md:text-5xl font-bold mb-6 tracking-tight leading-tight text-neutral-900">
                Data-Driven Food Security.
              </h2>
              <p className="text-neutral-600 text-lg leading-relaxed mb-10">
                In semi-arid Makueni, pollination is food security. We manage {hiveCount} hives with 23 live partner IoT devices across 105+ acres of smallholder mango, citrus, sunflower, maize, vegetable, and bean farms to lift fruit set and harvest quality.
              </p>

              <div className="grid grid-cols-2 gap-8">
                <div>
                  <p className="text-4xl font-bold text-beeyield-green">105+</p>
                  <p className="text-sm font-semibold text-neutral-600 mt-1">Acres pollinated</p>
                </div>
                <div>
                  <p className="text-4xl font-bold text-beeyield-green">100%</p>
                  <p className="text-sm font-semibold text-neutral-600 mt-1">Chemical-free baseline</p>
                </div>
              </div>
            </div>

            <div className="relative rounded-[2rem] overflow-hidden shadow-xl border border-neutral-200 aspect-square bg-neutral-900">
              <img
                src={ESG_IMAGES.deployedHive2}
                alt="BeeYield IoT device fitted on a Kenyan beehive"
                loading="lazy"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-neutral-900/85 via-neutral-900/20 to-transparent" />
              <div className="absolute bottom-8 left-8 right-8">
                <Quote className="w-8 h-8 text-beeyield-gold mb-3 opacity-80" />
                <p className="text-lg sm:text-xl font-medium text-white leading-relaxed mb-4">
                  &ldquo;Through precision pollination, we&apos;re not just harvesting honey — we&apos;re creating local food abundance with hard data.&rdquo;
                </p>
                <div className="flex items-center gap-3">
                  <img
                    src={TIMOTHY_PHOTO}
                    alt="Timothy Nduva"
                    className="w-11 h-11 rounded-full object-cover border-2 border-beeyield-green shadow-md shrink-0"
                  />
                  <div>
                    <p className="text-sm font-bold text-white">Timothy Nduva</p>
                    <p className="text-xs text-emerald-300 font-medium">Founder &amp; CEO, BeeYield</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ BOTTOM CTA ═══ */}
      <section className="py-24 bg-[#FAF9F5] border-t border-neutral-200/70">
        <div className="container mx-auto px-4 text-center">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="w-16 h-16 bg-white border border-neutral-200 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
              <ShieldCheck className="w-8 h-8 text-beeyield-green" />
            </div>
            <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">Verified by Design.</h2>
            <p className="text-neutral-600 text-base sm:text-lg leading-relaxed">
              23 live partner IoT devices. 184+ managed hives. 105+ acres pollinated. 3.0 tons of CO₂ offset per year. Every jar traceable to its source apiary.
            </p>
            <div className="flex flex-wrap justify-center gap-4 pt-2">
              <Button
                size="lg"
                onClick={() => setReportModalOpen(true)}
                className="h-13 px-8 bg-beeyield-green hover:bg-beeyield-green-dark text-white rounded-2xl font-bold shadow-lg shadow-beeyield-green/20"
              >
                <Mail className="w-4 h-4 mr-2" />
                Email Me the 2026 ESG Report
              </Button>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="h-13 px-8 bg-white text-neutral-900 border-neutral-200 rounded-2xl font-bold hover:bg-neutral-50"
              >
                <Link to="/contact">Partner With Us</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <ImpactReportModal
        open={reportModalOpen}
        onOpenChange={setReportModalOpen}
        liveStats={liveStats}
        reportType="esg"
      />
    </BeeYieldPageShell>
  );
};

export default ESG;
