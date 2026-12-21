import { useState, useEffect } from "react";
import {
  ArrowRight,
  Bug,
  Building,
  CheckCircle2,
  Droplets,
  Globe,
  Heart,
  Mail,
  MapPin,
  Quote,
  Radio,
  ShieldCheck,
  Sprout,
  Target,
  TreePine,
  Users,
  Wheat,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { ImpactReportModal } from "@/components/ImpactReportModal";
import type { ImpactLiveStats } from "@/lib/impact-report";
import beeyieldService from "@/services/beeyieldService";
import TIMOTHY_PHOTO from "@/assets/timothy-nduva.png";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
} from "@/components/seo/AuthoritativeCitations";

const ESG_IMAGES = {
  deployedHive2: "/images/story/deployed-hive-antenna-2.png",
  apisenseCluster2: "/images/story/apisense-bees-cluster-2.png",
  hangingLogHives: "/images/story/hives/hanging-log-hives-canopy.jpg",
  mangoFarm: "/images/pollination/mango-orange-farm-wide.jpg",
  mangoBloom: "/images/pollination/mango-bloom-canopy-wide.jpg",
};

const FUTURE_2030_TARGETS = [
  {
    target: "10,000+ Hives",
    pillar: "Governance & Colony Health",
    description:
      "Scale continuous in-hive and apiary IoT monitoring across 10,000+ managed beehives to cut preventable colony losses.",
  },
  {
    target: "45,000+ Trees",
    pillar: "Environmental Restoration",
    description:
      "Complete our 45,000-tree indigenous canopy corridor in Kibwezi and Makueni County as we expand toward 100,000 regional trees.",
  },
  {
    target: "100% Solar",
    pillar: "Clean Rural Infrastructure",
    description:
      "Operate every rural gateway, weather hub, and hive scale entirely on off-grid solar power with zero diesel or grid draw.",
  },
  {
    target: "200+ Partners",
    pillar: "Social & Farmer Prosperity",
    description:
      "Partner with 200+ rural beekeepers, youth nurseries, and commercial farms through fair pollination and 50/50 honey commerce.",
  },
];

const PAGE_FAQS = [
  {
    question: "How does BeeYield verify its Environmental, Social, and Governance (ESG) metrics?",
    answer:
      "Every BeeYield ESG figure ties directly to logged field records: 140+ managed hives, 21 live IoT sensors, 423 QR-traced honey batches under the 50/50 harvest rule, 105+ pollinated acres, and 2,500+ planted native trees in Makueni County.",
  },
  {
    question: "Which UN Sustainable Development Goals (SDGs) does BeeYield align with?",
    answer:
      "BeeYield aligns directly with 8 UN SDGs: SDG 1 (No Poverty), SDG 2 (Zero Hunger), SDG 6 (Clean Water & Sanitation), SDG 7 (Affordable & Clean Energy), SDG 8 (Decent Work & Economic Growth), SDG 13 (Climate Action), SDG 15 (Life on Land), and SDG 17 (Partnerships for the Goals).",
  },
  {
    question: "What is BeeYield's 50/50 Ethical Harvest Rule?",
    answer:
      "Under the 50/50 Ethical Harvest Rule, BeeYield harvests only half of the honey from a colony and leaves the other 50% inside the hive so African honey bees stay nourished and resilient through dry seasons.",
  },
  {
    question: "How do BeeYield's forage trees support carbon removal and ESG reporting?",
    answer:
      "Through Project Panda Miti, BeeYield has established 2,500+ indigenous and drought-adapted dryland trees toward a 45,000-tree goal in Kibwezi and Makueni County, sequestering an estimated ~3.0 tonnes CO2/year (~1.2 kg CO2/tree/yr conservative Year 1–3 sapling rate, scaling with canopy maturity), cooling apiary microclimates by up to 6 °C, and supplying overlapping bee forage.",
  },
  {
    question: "How is BeeYield governed and what is its women leadership share?",
    answer:
      "BeeYield was founded in Kibwezi by siblings Timothy Nduva, Agatha Ndinda, and Carole Mumbe, with 66% women founding leadership across technology systems, finance, operations, and partner farmer networks.",
  },
  {
    question: "Does BeeYield use harsh synthetic chemicals inside its apiaries?",
    answer:
      "No. BeeYield maintains a 100% synthetic-miticide-free (organic IPM only) apiary standard across its managed colonies, pairing non-invasive sensor diagnostics with raised predator guards, natural shade corridors, and organic treatments strictly outside honey flow.",
  },
  {
    question: "How are BeeYield's remote field sensors powered?",
    answer:
      "Field gateways, weather hubs, and load-cell scales run on off-grid solar power with low-power LTE-M/NB-IoT connectivity, keeping rural monitoring free of diesel generators.",
  },
  {
    question: "How can corporate partners or investors request the full 2026 ESG report?",
    answer:
      "Click Get the 2026 ESG Report on this page to have the report emailed directly to you, or visit our Partners page to discuss co-funded reforestation and pollination programs.",
  },
];

const ESG = () => {
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [liveStats, setLiveStats] = useState<ImpactLiveStats | null>(null);

  useEffect(() => {
    beeyieldService.getImpactStats().then((data) => {
      if (data) setLiveStats(data);
    });
  }, []);

  const hiveCount = liveStats?.hive_count ? `${liveStats.hive_count}` : "140+";

  const impactStats = [
    {
      value: "21",
      label: "Live Partner IoT Units",
      icon: Radio,
      description: "20 Apisense + 1 PLIP (w/ 2 paired scales)",
    },
    {
      value: hiveCount,
      label: "Managed Hives",
      icon: Bug,
      description: "Active colonies across Makueni County",
    },
    {
      value: "105+",
      label: "Acres Pollinated",
      icon: MapPin,
      description: "9 to 18% observed partner-farm lift",
    },
    {
      value: "2,500+",
      label: "Trees Planted",
      icon: Sprout,
      description: "Toward our 45,000 Panda Miti goal",
    },
    {
      value: "~3.0 t/yr",
      label: "Carbon Offset",
      icon: TreePine,
      description: "Sapling estimate (~1.2 kg CO₂/tree/yr)",
    },
    {
      value: "2.4M+",
      label: "Bees Protected",
      icon: Heart,
      description: "100% synthetic-miticide-free (organic IPM)",
    },
  ];

  const sdgCommitments = [
    {
      number: 1,
      pillar: "Social",
      title: "No Poverty",
      description:
        "We equip smallholder farmers and rural youth in Makueni County with practical training in modern beekeeping, colony health management, and verified pollination services that build dependable farm income.",
      verified2026:
        "50+ local farmers and beekeepers trained in modern beekeeping and disease prevention.",
      futureCommitment:
        "Expand training and direct beekeeping livelihoods to 200+ rural growers and youth partners by 2030.",
      icon: Users,
    },
    {
      number: 2,
      pillar: "Social",
      title: "Zero Hunger",
      description:
        "Roughly 75% of leading food crops rely on insect pollination. Our calibrated hives-per-acre deployments strengthen fruit set, pod fill, and harvest consistency across semi-arid commercial and smallholder farms.",
      verified2026:
        "105+ verified acres pollinated in Makueni County across mango, citrus, maize, vegetables, beans, and sunflower with a 9 to 18% observed mango yield lift.",
      futureCommitment:
        "Scale data-backed pollination coverage to thousands of smallholder and commercial farm acres.",
      icon: Wheat,
    },
    {
      number: 6,
      pillar: "Environmental",
      title: "Clean Water & Sanitation",
      description:
        "Planting deep-rooted indigenous dryland trees breaks sun-baked hardpans, reduces flash-flood erosion, and helps seasonal rainfall recharge underground aquifers around Kibwezi.",
      verified2026:
        "2,500+ native trees established in Phase 1 of Project Panda Miti, stabilizing soils and local catchments.",
      futureCommitment:
        "Establish 45,000 mature dryland trees across Kibwezi watershed corridors to build lasting drought resilience.",
      icon: Droplets,
    },
    {
      number: 7,
      pillar: "Environmental",
      title: "Affordable & Clean Energy",
      description:
        "Our field data infrastructure runs on off-grid solar LTE gateways and low-power biocompatible IoT devices, bringing continuous monitoring to remote farms without relying on grid power.",
      verified2026:
        "21 live solar-backed partner IoT devices operating in the field (20 Apisense in-hive IoT devices + 1 PLIP device active since June 2026).",
      futureCommitment:
        "Maintain 100% solar-powered field gateways and hive hubs across every future regional deployment.",
      icon: Zap,
    },
    {
      number: 8,
      pillar: "Governance",
      title: "Decent Work & Economic Growth",
      description:
        "We build dignified rural careers through fair compensation, direct traceable honey markets that cut out exploitative middlemen, and inclusive women-led leadership across engineering and field operations.",
      verified2026:
        "66% women-led founding leadership, direct mobile payouts to partner beekeepers, and 843.0 kg of verified pure honey harvested across 423 batches.",
      futureCommitment:
        "Grow community tree nurseries and certified honey collection hubs that create year-round green jobs for rural youth and women.",
      icon: Building,
    },
    {
      number: 13,
      pillar: "Environmental",
      title: "Climate Action",
      description:
        "Through Project Panda Miti, synthetic-miticide-free organic IPM apiaries, and our 50/50 ethical harvest rule (which leaves half of all honey inside the hive), we sequester carbon, cool overheated apiaries, and keep colonies resilient during extreme dry spells.",
      verified2026:
        "~3.0 tonnes of CO₂/yr estimated sapling sequestration (~1.2 kg CO₂/tree/yr, scaling with maturity) alongside 2,500+ dryland trees that cool hive microclimates by up to 6 °C.",
      futureCommitment:
        "Scale annual carbon sequestration and canopy cooling across 45,000+ mature trees in Makueni County.",
      icon: Globe,
    },
    {
      number: 15,
      pillar: "Environmental",
      title: "Life on Land",
      description:
        "Kenya loses 27.2% of managed honey bee colonies in a single active season (icipe, 2023/24). We counter colony collapse with non-invasive Image AI and thermal diagnostics, zero-chemical predator shields, and year-round dryland floral pastures.",
      verified2026: `${hiveCount} managed hives protecting 2.4M+ honey bees with 0% honey-badger loss over five years and a 100% synthetic-miticide-free (organic IPM) habitat standard.`,
      futureCommitment:
        "Monitor and safeguard 10,000+ colonies while protecting surrounding wild pollinator habitats.",
      icon: TreePine,
    },
    {
      number: 17,
      pillar: "Governance",
      title: "Partnerships for the Goals",
      description:
        "We pair specialized European IoT engineering with East African agronomy and local farming communities to deliver measurable colony health and pollination outcomes at scale.",
      verified2026:
        "Active field partnerships with Apisense (Poland), Intelligent Hives (Poland), and partner farmers across Makueni County.",
      futureCommitment:
        "Deepen research, hardware, and grower partnerships to make verified precision pollination accessible across East Africa.",
      icon: Heart,
    },
  ];

  return (
    <BeeYieldPageShell className="bg-white overflow-x-clip">
      <SEO
        title="2026 ESG Report & UN SDG Commitments"
        description="BeeYield, your partner in pollination: verified Makueni ESG data with 140+ hives, 21 IoT units, 105+ acres, 2,500+ trees, and 50/50 honey rule."
        keywords="BeeYield ESG report, UN SDGs Kenya agriculture, pollinator conservation ESG, 50/50 honey rule, Project Panda Miti carbon sequestration"
        url="/esg"
        modifiedTime="2026-12-21"
        image="/images/story/apisense-bees-cluster-2.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "ESG & Commitments", path: "/esg" },
        ]}
        faqs={PAGE_FAQS}
        schema={{
          "@context": "https://schema.org",
          "@type": "Report",
          "name": "BeeYield 2026 Environmental, Social & Governance (ESG) Report",
          "description": "Field-verified 2026 ESG ledger aligned with 8 UN Sustainable Development Goals across Kibwezi and Makueni County, Kenya: 140+ active hives, 21 live IoT units, 105+ pollinated acres, 843.0 kg HoneyTrace raw honey, and 2,500+ Panda Miti trees.",
          "url": "https://www.beeyield.com/esg",
          "dateModified": "2026-12-21",
          "publisher": {
            "@type": "Organization",
            "name": "BeeYield",
            "url": "https://www.beeyield.com"
          }
        }}
      />

      {/* ═══ HERO ═══ */}
      <section className="relative py-20 md:py-28 overflow-hidden border-b border-neutral-200">
        <StoryHeroBackground />

        <div className="container relative z-10 mx-auto px-4">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "ESG & Commitments", path: "/esg" },
            ]}
            className="mb-6 max-w-4xl mx-auto justify-center"
          />
          <div className="mx-auto max-w-4xl text-center">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-6 px-4 py-1.5 font-bold text-xs uppercase tracking-wider">
              <Globe className="w-3.5 h-3.5 mr-2" />
              Verified 2026 ESG Framework
            </Badge>
            <h1 className="text-4xl md:text-6xl font-bold text-neutral-900 mb-6 tracking-tight leading-[1.08]">
              ESG &amp; Our{" "}
              <span className="text-beeyield-green">Commitments</span>
            </h1>
            <p data-aeo-summary="true" className="text-lg md:text-xl text-neutral-600 font-normal max-w-3xl mx-auto leading-relaxed mb-10">
              No empty green claims. Every BeeYield ESG goal is backed by real field proof from 21 live IoT sensors, {hiveCount} managed hives, 105+ pollinated acres, and 2,500+ native trees planted in Makueni County, Kenya.
            </p>

            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <Button
                size="lg"
                className="w-full sm:w-auto sm:min-w-[200px] shadow-md shadow-beeyield-green/20"
                onClick={() => setReportModalOpen(true)}
              >
                <Mail className="w-4 h-4" />
                Get the 2026 ESG Report
              </Button>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
              >
                <a href="#esg-commitments">Explore 8 UN SDGs</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ VERIFIED 2026 METRICS GRID ═══ */}
      <section className="py-16 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5">
            {impactStats.map((stat, idx) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.05 }}
                className="bg-white rounded-2xl p-5 border border-neutral-200 shadow-sm text-center flex flex-col items-center"
              >
                <div className="w-11 h-11 mb-3.5 rounded-xl bg-beeyield-green/10 flex items-center justify-center">
                  <stat.icon className="w-5 h-5 text-beeyield-green" />
                </div>
                <div className="text-2xl font-bold text-neutral-900 mb-1 tracking-tight">
                  {stat.value}
                </div>
                <div className="text-xs font-bold text-neutral-900 mb-1">
                  {stat.label}
                </div>
                <p className="text-[11px] text-neutral-600 font-normal leading-snug">
                  {stat.description}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* E, S & G CORE PILLARS */}
      <section className="py-16 md:py-24 bg-white border-b border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="max-w-6xl mx-auto space-y-20">
            {/* E: Environmental */}
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div className="space-y-6">
                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none font-bold text-xs uppercase tracking-wider px-3.5 py-1">
                  E: Environmental
                </Badge>
                <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
                  Biodiversity Stewardship &amp; Dryland Carbon Removal
                </h2>
                <p className="text-base text-neutral-600 font-normal leading-relaxed">
                  Through precision pollination across 105+ partner acres and
                  2,500+ indigenous trees planted toward our 45,000-tree Panda
                  Miti target in Makueni County, BeeYield sequesters an
                  estimated 3.0 tons of CO2 each year. Under-hive weight scales
                  track daily nectar flows continuously without disturbing the
                  colonies.
                </p>
                <div className="grid grid-cols-2 gap-6 pt-5 border-t border-neutral-200">
                  <div>
                    <span className="text-3xl font-bold text-beeyield-green">
                      3.0 t/yr
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Estimated CO2 Sequestered
                    </p>
                  </div>
                  <div>
                    <span className="text-3xl font-bold text-beeyield-green">
                      2,500+
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Trees Planted of 45,000 Goal
                    </p>
                  </div>
                </div>
              </div>
              <figure className="group rounded-3xl overflow-hidden shadow-sm border border-neutral-200 bg-white">
                <div className="aspect-[4/3] bg-neutral-100 overflow-hidden">
                  <img
                    src={ESG_IMAGES.hangingLogHives}
                    alt="Traditional log hives hanging in acacia shade at our Kibwezi apiary in Makueni County"
                    width={770}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-[center_40%] group-hover:scale-105 transition-transform duration-700"
                  />
                </div>
                <figcaption className="px-5 py-3 bg-[#FAFAF8] border-t border-neutral-200 text-xs sm:text-sm text-neutral-700">
                  Traditional Kamba log hives shaded beneath mature acacia canopy in Kibwezi, Makueni County.
                </figcaption>
              </figure>
            </div>

            {/* S: Social */}
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div className="order-2 lg:order-1 relative group">
                <figure className="rounded-3xl overflow-hidden shadow-sm border border-neutral-200 bg-white">
                  <div className="aspect-[4/3] bg-neutral-100 overflow-hidden">
                    <img
                      src={ESG_IMAGES.mangoFarm}
                      alt="BeeYield partner mango and citrus farm in Makueni County, Kenya"
                      width={1024}
                      height={461}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    />
                  </div>
                  <figcaption className="px-5 py-3 bg-[#FAFAF8] border-t border-neutral-200 text-xs sm:text-sm font-medium text-neutral-800">
                    Partner mango and citrus farm, Makueni County, Kenya
                  </figcaption>
                </figure>
                <div className="hidden sm:block absolute -top-5 -right-4 w-32 md:w-36 aspect-[3/4] rounded-2xl overflow-hidden border-4 border-white shadow-lg">
                  <img
                    src={ESG_IMAGES.mangoBloom}
                    alt="Mango tree in full bloom during pollination season in Makueni County"
                    width={461}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="order-1 lg:order-2 space-y-6">
                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none font-bold text-xs uppercase tracking-wider px-3.5 py-1">
                  S: Social Impact
                </Badge>
                <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
                  Smallholder Prosperity &amp; Women-Led Innovation
                </h2>
                <p className="text-base text-neutral-600 font-normal leading-relaxed">
                  BeeYield was founded in Kibwezi by siblings Timothy Nduva, Agatha Ndinda,
                  and Carole Mumbe with 66% women founding leadership. We have
                  trained more than 50 local smallholder farmers and youth
                  beekeepers, helping mango, citrus, sunflower, bean, vegetable,
                  and maize-intercrop growers across Makueni County record 9 to 18% observed
                  yield lifts (observational partner-farm records) through our frames-per-acre pollination model.
                </p>
                <div className="grid grid-cols-3 gap-4 pt-5 border-t border-neutral-200">
                  <div>
                    <span className="text-2xl sm:text-3xl font-bold text-beeyield-green">
                      9 to 18%
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Observed Yield Lift
                    </p>
                  </div>
                  <div>
                    <span className="text-2xl sm:text-3xl font-bold text-beeyield-green">
                      50+
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Farmers Trained
                    </p>
                  </div>
                  <div>
                    <span className="text-2xl sm:text-3xl font-bold text-beeyield-green">
                      66%
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Women Leadership
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* G: Governance */}
            <div className="grid lg:grid-cols-2 gap-12 items-center">
              <div className="space-y-6">
                <Badge className="bg-beeyield-green/10 text-beeyield-green border-none font-bold text-xs uppercase tracking-wider px-3.5 py-1">
                  G: Governance
                </Badge>
                <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
                  Auditable Field Data &amp; the 50/50 Ethical Harvest Rule
                </h2>
                <p className="text-base text-neutral-600 font-normal leading-relaxed">
                  Through our official partnerships with Apisense and
                  Intelligent Hives (Poland), 21 live IoT units (20 Apisense
                  VitalSensors + 1 BeeYield PLIP cellular station paired with 2
                  Intelligent Hives load-cell weight scales) stream over 2,000 daily readings into
                  Ceba AI and the BeeYield Dashboard. Every honey harvest
                  follows our strict 50/50 rule, leaving half of the honey
                  inside the hive so colonies stay strong through dry seasons.
                </p>
                <div className="grid grid-cols-2 gap-6 pt-5 border-t border-neutral-200">
                  <div>
                    <span className="text-3xl font-bold text-neutral-900">
                      21
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Live IoT Units (20 Apisense + 1 PLIP)
                    </p>
                  </div>
                  <div>
                    <span className="text-3xl font-bold text-beeyield-green">
                      50 / 50
                    </span>
                    <p className="text-xs font-bold text-neutral-600 mt-1">
                      Ethical Harvest Rule
                    </p>
                  </div>
                </div>
              </div>
              <figure className="rounded-3xl overflow-hidden shadow-sm border border-neutral-200 bg-white">
                <div className="aspect-[4/3] bg-neutral-100">
                  <img
                    src={ESG_IMAGES.apisenseCluster2}
                    alt="Apisense in-hive IoT sensor surrounded by African worker bees inside a hive"
                    width={461}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="px-5 py-3 bg-[#FAFAF8] border-t border-neutral-200 text-xs sm:text-sm text-neutral-700">
                  Apisense in-hive sensor surrounded by active honey bees in Makueni County.
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ ESG COMMITMENTS TO THE FUTURE (8 UN SDGs + 2030 HORIZON) ═══ */}
      <section
        id="esg-commitments"
        className="py-20 md:py-24 bg-[#FAFAF8] border-b border-neutral-200"
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-bold text-xs uppercase tracking-wider">
              <Target className="w-3.5 h-3.5 mr-1.5" />
              United Nations Sustainable Development Goals
            </Badge>
            <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight leading-tight">
              Our ESG Commitments{" "}
              <span className="text-beeyield-green">to the Future</span>
            </h2>
            <p className="text-base md:text-lg text-neutral-600 font-normal leading-relaxed">
              Just like our Commitment charter, our ESG roadmap aligns directly
              with 8 UN Sustainable Development Goals, pairing verified 2026
              outcomes in Makueni County with measurable commitments through
              2030.
            </p>
          </div>

          {/* 8 SDG Commitment Cards */}
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 mb-14">
            {sdgCommitments.map((sdg) => {
              const Icon = sdg.icon;
              return (
                <Card
                  key={sdg.number}
                  className="bg-white border border-neutral-200 rounded-2xl shadow-sm hover:border-beeyield-green/40 transition-all flex flex-col justify-between overflow-hidden"
                >
                  <div className="h-1.5 bg-beeyield-green" />
                  <CardContent className="p-6 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-mono text-xs font-bold text-beeyield-green uppercase tracking-wider block">
                            {sdg.pillar}
                          </span>
                          <span className="text-xl font-bold text-neutral-900">
                            SDG {sdg.number}
                          </span>
                        </div>
                        <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                      </div>
                      <h3 className="text-lg font-bold text-neutral-900 leading-snug">
                        {sdg.title}
                      </h3>
                      <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                        {sdg.description}
                      </p>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-neutral-200">
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green block">
                          Verified 2026 Progress
                        </span>
                        <p className="text-xs text-neutral-800 font-normal mt-0.5 leading-relaxed">
                          {sdg.verified2026}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-900 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                          Future Commitment
                        </span>
                        <p className="text-xs text-neutral-600 font-normal mt-1 leading-relaxed">
                          {sdg.futureCommitment}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* 2030 Horizon Commitments Band */}
          <div className="rounded-3xl bg-white border border-neutral-200 p-6 sm:p-10 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-1">
                  2030 ESG Horizon
                </p>
                <h3 className="text-2xl md:text-3xl font-bold text-neutral-900">
                  Four Measurable Commitments for 2030
                </h3>
              </div>
              <Button
                asChild
                variant="outline"
                className="w-fit border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
              >
                <Link to="/panda-miti">
                  Explore Project Panda Miti
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {FUTURE_2030_TARGETS.map((goal) => (
                <div
                  key={goal.target}
                  className="p-5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 space-y-2"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                    {goal.pillar}
                  </p>
                  <p className="text-2xl font-bold text-neutral-900">
                    {goal.target}
                  </p>
                  <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                    {goal.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ═══ PROJECT PANDA MITI (ENVIRONMENTAL PILLAR) ═══ */}
      <section className="py-20 bg-white border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="rounded-3xl bg-[#FAFAF8] border border-neutral-200 p-8 sm:p-12">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none font-bold text-xs uppercase tracking-wider px-3.5 py-1.5">
                <TreePine className="w-3.5 h-3.5 mr-1.5" />
                Environmental Pillar · Project Panda Miti
              </Badge>
              <span className="text-xs font-bold text-beeyield-green bg-white border border-beeyield-green/30 px-3 py-1 rounded-full">
                2,500+ of 45,000 Trees Planted (5.6%)
              </span>
            </div>

            <div className="grid lg:grid-cols-12 gap-8 items-center mb-8">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-3xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                  Project Panda Miti:{" "}
                  <span className="text-beeyield-green">
                    45,000 Native Trees
                  </span>{" "}
                  for Bee Survival &amp; Soil Recovery
                </h2>
                <p className="text-neutral-600 text-base font-normal leading-relaxed">
                  Project Panda Miti (&ldquo;Plant Trees&rdquo; in Swahili)
                  restores degraded semi-arid land in Kibwezi, Makueni County.
                  By planting drought-hardy native species, including Acacia,
                  Mukau, Moringa, and Baobab, we recharge groundwater, cool
                  apiary microclimates by up to 6 °C, and supply overlapping
                  nectar blooms throughout the year.
                </p>
              </div>

              <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-neutral-200 space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-bold text-neutral-700">
                    <span>Reforestation Progress</span>
                    <span className="text-beeyield-green">
                      2,500+ / 45,000
                    </span>
                  </div>
                  <div className="h-3 w-full bg-neutral-200/70 rounded-full overflow-hidden">
                    <div className="h-full bg-beeyield-green rounded-full w-[5.6%]" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t border-neutral-200">
                  <div className="p-2.5 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                    <div className="font-bold text-neutral-900">Up to 6 °C</div>
                    <div className="text-[11px] text-neutral-600">
                      Shade cooling
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                    <div className="font-bold text-neutral-900">140+</div>
                    <div className="text-[11px] text-neutral-600">
                      Hives shaded
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                    <div className="font-bold text-beeyield-green">
                      3.0 t/yr
                    </div>
                    <div className="text-[11px] text-neutral-600">
                      CO₂ offset
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-6 border-t border-neutral-200">
              <Button asChild size="lg">
                <Link to="/panda-miti">
                  Explore Project Panda Miti
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ FOOD SECURITY (SDG 2) ═══ */}
      <section className="py-20 md:py-24 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid lg:grid-cols-2 gap-14 items-center">
            <div>
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-4 py-1.5 font-bold text-xs uppercase tracking-wider">
                Strategic Focus · SDG 2 Zero Hunger
              </Badge>
              <h2 className="text-3xl md:text-5xl font-bold mb-6 tracking-tight leading-tight text-neutral-900">
                Data-Backed Food Security in Makueni County
              </h2>
              <p className="text-neutral-600 text-base md:text-lg font-normal leading-relaxed mb-10">
                Across semi-arid Makueni County, reliable pollination directly
                strengthens household food security and farm revenue. We manage{" "}
                {hiveCount} hives supported by 21 live partner IoT devices
                across 105+ acres of smallholder mango, citrus, sunflower,
                maize, vegetable, and bean farms to improve fruit set and
                harvest consistency.
              </p>

              <div className="grid grid-cols-2 gap-8">
                <div>
                  <p className="text-4xl font-bold text-beeyield-green">105+</p>
                  <p className="text-sm font-bold text-neutral-700 mt-1">
                    Acres Pollinated in Makueni
                  </p>
                </div>
                <div>
                  <p className="text-4xl font-bold text-beeyield-green">100%</p>
                  <p className="text-sm font-bold text-neutral-700 mt-1">
                    Synthetic-Miticide-Free (Organic IPM)
                  </p>
                </div>
              </div>
            </div>

            <figure className="rounded-3xl overflow-hidden shadow-sm border border-neutral-200 bg-white">
              <div className="aspect-[4/3] bg-neutral-100">
                <img
                  src={ESG_IMAGES.deployedHive2}
                  alt="BeeYield partner IoT sensor antenna fitted on a wooden beehive in Kibwezi"
                  width={461}
                  height={1024}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
              <figcaption className="p-6 sm:p-8 bg-[#FAFAF8] border-t border-neutral-200">
                <Quote className="w-7 h-7 text-beeyield-green mb-3" />
                <blockquote className="text-base sm:text-lg font-normal text-neutral-900 leading-relaxed mb-4">
                  <p>
                    &ldquo;Through precision pollination, we harvest pure honey
                    while building measurable local food abundance backed by real
                    field data.&rdquo;
                  </p>
                </blockquote>
                <div className="flex items-center gap-3">
                  <img
                    src={TIMOTHY_PHOTO}
                    alt="Timothy Nduva, Chief AI Officer, CEO and Co-Founder of BeeYield"
                    width={1024}
                    height={768}
                    loading="lazy"
                    decoding="async"
                    className="w-11 h-11 rounded-full object-cover border-2 border-beeyield-green shadow-sm shrink-0"
                  />
                  <div>
                    <cite className="not-italic block text-sm font-bold text-neutral-900">
                      Timothy Nduva
                    </cite>
                    <p className="text-xs text-beeyield-green font-bold">
                      Chief AI Officer, CEO &amp; Co-Founder, BeeYield
                    </p>
                  </div>
                </div>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* BOTTOM CTA */}
      <section className="py-16 md:py-24 bg-white">
        <div className="container mx-auto px-4 sm:px-6 text-center">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="w-14 h-14 bg-[#FAFAF8] border border-neutral-200 rounded-2xl flex items-center justify-center mx-auto">
              <ShieldCheck className="w-7 h-7 text-beeyield-green" />
            </div>
            <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 tracking-tight">
              Accountability Measured in the Field
            </h2>
            <p className="text-neutral-600 text-base sm:text-lg font-normal leading-relaxed">
              Every claim in our ESG report is tied to live operations in
              Makueni County: 21 active partner IoT devices (20 Apisense + 1 PLIP), {hiveCount} managed
              hives, 105+ pollinated acres, 3.0 tons of annual CO2 removal, and
              QR-verified honey traceability from hive to jar.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              <Button
                size="lg"
                onClick={() => setReportModalOpen(true)}
                className="w-full sm:w-auto sm:min-w-[200px] shadow-md shadow-beeyield-green/20"
              >
                <Mail className="w-4 h-4" />
                Email 2026 ESG Report
              </Button>
              <Button
                size="lg"
                variant="outline"
                asChild
                className="w-full sm:w-auto sm:min-w-[200px] bg-white text-neutral-900 border-neutral-300 hover:border-beeyield-green hover:text-beeyield-green"
              >
                <Link to="/partners">Partner With BeeYield</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-white border-t border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <AuthoritativeSourcesStrip
            id="esg-sources"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.IPBES,
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
            ]}
          />
        </div>
      </section>

      <PageFaqSection faqs={PAGE_FAQS} />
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
