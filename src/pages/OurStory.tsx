import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import {
  Users, Hexagon, Radio, Scale, ShieldCheck, CheckCircle2,
  TrendingUp, Network, Quote, ChevronDown, Flower2, Store
} from "lucide-react";
import { Link } from "react-router-dom";
import Logo from "@/assets/Logo.png";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { YouTubeEmbed } from "@/components/YouTubeEmbed";
import { AudienceSegmentsSection } from "@/components/AudienceSegmentsSection";
import { GlobalPartnerNetworkSection } from "@/components/beeyield/GlobalPartnerNetworkSection";
import { LeadershipSection } from "@/components/beeyield/LeadershipSection";
import { ApiaryGallerySection } from "@/components/beeyield/ApiaryGallerySection";
import { WhatWeStandForSection } from "@/components/WhatWeStandForSection";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
} from "@/components/seo/AuthoritativeCitations";

/* Authentic Field Photo Assets (Zero AI Renders) */
const STORY_IMAGES = {
  deployedHive1: '/images/story/deployed-hive-antenna-1.png',
  deployedHive2: '/images/story/deployed-hive-antenna-2.png',
  apisenseCluster1: '/images/story/apisense-bees-cluster-1.png',
  apisenseCluster2: '/images/story/apisense-bees-cluster-2.png',
  apisenseCloseup1: '/images/story/apisense-bees-closeup-1.png',
  apisenseCloseup2: '/images/story/apisense-bees-closeup-2.png',
  beeColonyWide: '/images/story/bee-colony-device-wide.jpg',
  solarGateway: '/images/pollination/gateway-solar-node.png',
  hiveScale: '/images/pollination/hive-scale-loadcell.png',
  combProbe1: '/images/pollination/hive-comb-inspection-6.png',
  combProbe2: '/images/pollination/hive-comb-inspection-7.png',
  combProbe3: '/images/pollination/hive-comb-inspection-8.png',
  fieldInspection1: '/images/diseases/hive-inspection-1.png',
  fieldInspection2: '/images/diseases/hive-inspection-2.png',
  /* Real Hive Photos: Our Apiary Growth */
  apiaryLangstrothRow: '/images/apiary/beeyield-apiary-29.jpg',
  yellowLangstrothCloseup: '/images/apiary/beeyield-apiary-34.jpg',
  savannahLogHiveTree: '/images/apiary/beeyield-apiary-05.jpg',
  hangingLogHivesCanopy: '/images/apiary/beeyield-apiary-01.jpg',
  apiaryHiveField1: '/images/apiary/beeyield-apiary-10.jpg',
  apiaryHiveField2: '/images/apiary/beeyield-apiary-25.jpg',
  acaciaTreeLogHive: '/images/apiary/beeyield-apiary-37.jpg',
  savannahHangingHive: '/images/apiary/beeyield-apiary-04.jpg',
  beekeeperInspection: '/images/apiary/beeyield-apiary-41.jpg',
  predatorGuardTrunk: '/images/apiary/beeyield-apiary-06.jpg',
};


interface YearMilestone {
  year: string;
  title: string;
  subtitle: string;
  color: string;
  stats: { label: string; value: string }[];
  highlights: string[];
  quote?: string;
}

const TIMELINE: YearMilestone[] = [
  {
    year: "Dec 2020",
    title: "Humble Beginnings",
    subtitle: "4 hives, 1/2 acre, and a first harvest of 13 kg",
    color: "from-amber-600 to-yellow-500",
    stats: [
      { label: "Hives", value: "4 to 20" },
      { label: "Honey Sold", value: "13 kg" },
      { label: "Land", value: "1/2 acre" },
      { label: "Batches", value: "7" },
    ],
    highlights: [
      "Received 4 hives from our father: our entire inheritance and the seed of BeeYield",
      "Started out as a small business selling honey, sold jar by jar to neighbours",
      "We were only keeping bees for the honey, with no grand plans, just ambition and hope",
      "Grew from 4 to 20 hives by year-end through steady field work",
      "First harvest: 13 kg of pure, traceable honey across 7 batches sold entirely through word of mouth",
      "Zero external funding: every shilling came from honey sales and personal savings",
    ],
    quote:
      "We had nothing but 4 hives, a half-acre of land, and the stubborn belief that we could build something extraordinary from it.",
  },
  {
    year: "2021",
    title: "Bigger Ambitions",
    subtitle: "35 hives, first acre, 60 kg harvested",
    color: "from-green-600 to-emerald-500",
    stats: [
      { label: "Hives", value: "35" },
      { label: "Honey Sold", value: "60 kg" },
      { label: "Land Total", value: "1.5 acres" },
      { label: "Trees Planted", value: "76" },
    ],
    highlights: [
      "Set a goal of 35 hives and 60 kg of honey across 30 batches, and hit both targets",
      "Acquired our first full acre of land using only honey sale proceeds and savings, growing to 1.5 acres",
      "Planted 76 trees (mostly acacia, neem, and sunflower) to make our land bee-friendly",
      "Identified water and packaging as our biggest challenges, issues we're still solving today",
      "Maintained our commitment to harvesting only 50% of honey, leaving the rest for the bees",
      "Still zero investors, word of mouth only, and reinvesting every shilling",
    ],
  },
  {
    year: "2022",
    title: "The Team Forms",
    subtitle: "3 siblings, 1 mission, 55 kg harvested",
    color: "from-blue-600 to-indigo-500",
    stats: [
      { label: "Hives", value: "45" },
      { label: "Honey Sold", value: "55 kg" },
      { label: "Land Total", value: "2.5 acres" },
      { label: "Batches Logged", value: "28" },
    ],
    highlights: [
      "Agatha and Carole joined the dream; both are Strathmore University graduates",
      "Agatha brought IT expertise; Carole brought Project Management and Sales/Finance skills",
      "BeeYield became a true family operation: three siblings, three different skill sets, one mission",
      "Harvested 55 kg across 28 batches from 45 hives while strictly leaving 50% for colony sustenance",
      "Acquired another acre, bringing total land to 2.5 acres, all from honey money",
      "This was the year BeeYield stopped being a hobby and became a company",
    ],
    quote:
      "When my sisters joined, everything changed. Agatha saw the data opportunity. Carole saw the business. I saw the future. Together, we saw BeeYield.",
  },
  {
    year: "2023",
    title: "The Fruitful Year",
    subtitle: "105 kg of traceable honey through linear, steady growth",
    color: "from-amber-500 to-orange-500",
    stats: [
      { label: "Hives", value: "75" },
      { label: "Honey Sold", value: "105 kg" },
      { label: "Land Total", value: "3.5 acres" },
      { label: "Trees Planted", value: "113" },
    ],
    highlights: [
      "Our fruitful year: 105 kg of pure, traceable honey across 53 batches from 75 hives",
      "Growth remained linear and steady: hives scaled, honey yield expanded, trust doubled",
      "Timothy graduated from Strathmore with a Second Class Honours in Finance & Marketing",
      "Timothy got employed and saved almost his entire salary to fuel BeeYield's growth",
      "Reinvested all profits to acquire another acre, bringing total land to 3.5 acres",
      "Planted 113 more trees to continue building our bee-friendly ecosystem",
      "Traceability journey: Timothy built the documentation system from day one",
    ],
  },
  {
    year: "2024",
    title: "Our Best Harvest Yet",
    subtitle: "250 kg harvested, domain acquired, digital work begins",
    color: "from-yellow-500 to-amber-600",
    stats: [
      { label: "Hives", value: "105+" },
      { label: "Honey Sold", value: "250 kg" },
      { label: "Land Total", value: "5 acres" },
      { label: "Trees Planted", value: "250+" },
    ],
    highlights: [
      "Breakthrough harvest year: 250 kg of honey across 125 documented batches (later surpassed by 300 kg in 2025)",
      "Acquired 30 more hives, pushing our colony count past 100",
      "Reinvested revenue in acquiring 1.5 more acres; total land now 5 acres, fully fenced",
      "Planted 250+ more trees, deepening our commitment to biodiversity",
      "Secured beeyield.com domain and hosting, opening the digital chapter",
      "Paid for professional harvesting and hive treatments for the first time",
      "All funded by honey sales and Timothy's salary, still zero external investment",
    ],
    quote:
      "Every kilogram of honey we sold went right back into the ground: more land, more hives, more trees. We were building something bigger than a honey business.",
  },
  {
    year: "2025",
    title: "The Pivot: Protecting Our Bees",
    subtitle: "Crisis prompted a shift from honey to precision pollination",
    color: "from-amber-500 to-beeyield-orange",
    stats: [
      { label: "Honey Sold", value: "300 kg" },
      { label: "Pollination Started", value: "July 28" },
      { label: "Farmer Partners", value: "40" },
      { label: "Batches Logged", value: "150" },
    ],
    highlights: [
      "Timothy quit his job to focus full-time on the hives as colonies died from nearby pesticide use",
      "Nearby farms using pesticides devastated our colonies, the crisis that changed everything",
      "Timothy discovered Bee Hero, Apisense, and Intelligent Hives, and reached out to all of them",
      "July 28th: BeeYield pivoted from honey-only to precision pollination as a primary revenue stream",
      "Started pollination using traditional methods on family and neighbor farms and noticed real yield improvements",
      "Timothy began building beeyield.com webapp and learning IoT, leveraging his Strathmore IT diploma",
      "Harvested 300 kg across 150 documented batches, all registered in our traceability records",
      "Hired Peter George and Ngumbau as part-time employees for field work, farmer partnerships, and harvesting",
      "Started the farmer partner program in late 2025, enrolling 40 farmers for hive checkups, harvesting, and education",
      "Timothy also graduated his diploma in IT from Strathmore, adding IT to Finance and Marketing",
    ],
    quote:
      "When we started losing bees to pesticides, I knew we had two choices: give up or innovate. We chose to protect them. That's when BeeYield truly became what it was meant to be.",
  },
  {
    year: "2026",
    title: "The Technology Year",
    subtitle: "21 live IoT units (20 Apisense + 1 PLIP station), 105+ acres pollinated, global partnerships",
    color: "from-violet-600 to-purple-500",
    stats: [
      { label: "Live IoT Units", value: "21" },
      { label: "Acres Pollinated", value: "105 & Counting" },
      { label: "Data Points/Day", value: "2,000+ & Growing" },
      { label: "Honey Sold", value: "60 kg (843 total)" },
    ],
    highlights: [
      "July 2026: BeeYield formally incorporated and repositioned as an IoT precision pollination company uniting smart sensors, acoustic AI, and frames-per-acre pollination",
      "June 12th: Official partnership with Apisense (Poland) under their Global Field Partner Program for in-hive disease-risk IoT",
      "Deployed 20 Apisense VitalSensor in-hive IoT devices across Kenyan Langstroth and traditional log hives",
      "June 23rd: Partnership with Intelligent Hives (Poland) for 1 PLIP cellular in-land station paired with 2 under-hive load-cell weight scales",
      "Integrated Intelligent Hives scale hardware into BeeYield's Pollination & Land Intelligence Platform (PLIP)",
      "Devices monitor brood temperature (34–36 °C), hive weight, humidity, pressure, outside temp, colony acoustics, and Varroa stress",
      "Calibrated for East African Apis mellifera scutellata threats including Varroa mites, Small Hive Beetles, safari ants, and dryland heat stress",
      "Collecting over 2,000 data points daily and growing across all sensor categories for a Kenyan operation",
      "3 farmers enrolled in our IoT partner network, with 21 live IoT units (20 Apisense VitalSensors + 1 PLIP station paired with 2 load-cell scales) running in Makueni",
      "Pollinated 105 and counting acres after starting with a goal of 15 acres, exceeding it by 7x",
      "Pioneered our calibrated Hives per Acre (HPA) precision model, matching 1.5 to 4.5 IoT-monitored colonies per acre based on canopy density, bloom phenology, and real-time forager flight hours",
      "Mango bloom season in Makueni, Kenya, targeting 150 acres before year-end",
      "9 to 18% observed yield lift on partner orchards through frames-per-acre hive density calibration (results vary by crop and weather)",
      "Built Ceba AI and on-device BeeSound Edge Acoustics v5.0 / BeeVision v3.0 for hive-health screening",
      "Started mobile app development on August 3rd for full audience experience",
      "60 kg honey harvested during Kibwezi's post-short-rains acacia bloom across 30 batches, bringing verified lifetime honey sold to 843.0 kg across 423 batches",
      "Managing 140+ active Langstroth hives (184 total Kibwezi stands) plus coordinating partner farmer apiaries",
      "Planted 2,500+ native & drought-adapted trees so far toward our 45,000-tree goal, and started our own nursery for our apiary and partner apiaries",
      "Got water to apiary via bucket storage; a borehole remains a future goal",
      "~3.0 tonnes CO2/year estimated offset through Project Panda Miti early-establishment saplings",
      "Timothy enrolled in his 3rd degree, a Private Pilot License in Aviation",
      "Pollination revenue: $550 USD | Honey sales: $3,000+ USD, all reinvested",
      "Public platform and precision pollination rollout launched in September 2026",
    ],
    quote:
      "843.0 kg of pure raw honey across 423 verified batches from a 3-person team — 100% reinvested, built entirely on word-of-mouth trust and transparent provenance.",
  },
];

const TODAY_STATS = [
  { icon: Hexagon, value: "140+", label: "Hives", desc: "Active managed colonies (up from 4)" },
  { icon: Radio, value: "21", label: "Live IoT units", desc: "20 Apisense + 1 PLIP station (w/ 2 paired scales)" },
  { icon: Flower2, value: "105+", label: "Acres pollinated", desc: "And counting, across Makueni" },
  { icon: Users, value: "40", label: "Partner farmers", desc: "Hive checks, harvests and training" },
  { icon: Network, value: "3", label: "IoT partner farmers", desc: "Sensors running on their own hives" },
];

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.6, ease: "easeOut" as const },
};

const PAGE_FAQS = [
  {
    question: "Who founded BeeYield and when did it start?",
    answer:
      "BeeYield was founded in December 2020 in Kibwezi, Makueni County, Kenya by Timothy Nduva, Agatha Ndinda, and Carole Mumbe, starting with just 4 inherited hives on half an acre.",
  },
  {
    question: "How big is BeeYield today?",
    answer:
      "Between 2020 and 2026, BeeYield grew from 4 hives to 140+ active managed Langstroth hives (184 total Kibwezi stands), 21 live IoT units (20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 load-cell scales), 105+ pollinated farm acres, 843.0 kg of QR-traceable raw honey (423 batches), and 2,500+ Panda Miti trees planted.",
  },
  {
    question: "Why did BeeYield pivot from honey-only to precision pollination in 2025?",
    answer:
      "In 2025, nearby pesticide spraying began killing BeeYield colonies. To protect African honey bees and help farmers achieve stronger yields, Timothy transitioned full time, launched precision pollination on July 28, 2025, and in 2026 partnered with Apisense and Intelligent Hives to deploy in-hive and in-land IoT monitoring.",
  },
  {
    question: "What is BeeYield's mission for protecting African bees and beekeepers?",
    answer:
      "BeeYield's mission is to make beekeeping a sustainable, data-backed business worth staying in, pairing 100% synthetic-miticide-free (organic IPM) apiaries, the 50/50 ethical honey harvest rule, live colony monitoring, and fair pollination income so both African honey bees and rural beekeepers thrive.",
  },
  {
    question: "How was BeeYield funded from 2020 to 2025?",
    answer:
      "Every early milestone, from scaling from 4 to 105+ hives and expanding land from half an acre to 5 fenced acres, was self-funded through reinvested raw honey sales and personal salary savings with zero external investment.",
  },
  {
    question: "Who are BeeYield's global IoT hardware partners?",
    answer:
      "In June 2026, BeeYield established official field partnerships with Apisense.io (Poland) for in-hive disease detection IoT sensors and Intelligent Hives (Poland) for precision pollination in-land monitoring and electronic load scales.",
  },
  {
    question: "What is the 50/50 ethical honey harvest rule?",
    answer:
      "Since 2021, BeeYield harvests only 50% of the honey stored in a colony and leaves the remaining 50% inside the hive so African honey bees have dependable food reserves during dry seasons.",
  },
  {
    question: "How many partner farmers participate in BeeYield's network?",
    answer:
      "Forty partner farmers are enrolled for hive checks, harvesting, and training, alongside three IoT partner farmers running active sensors directly inside their own hives in Makueni County.",
  },
];

const OurStory = () => {
  const [activeTimelineYear, setActiveTimelineYear] = useState<string | null>("2026");
  return (
    <BeeYieldPageShell className="min-h-screen bg-background p-0 overflow-x-clip">
      <SEO
        title="About BeeYield: 4 Hives to 140+ Colonies"
        description="BeeYield, your partner in pollination: founded Dec 2020 with 4 Kibwezi hives; now 140+ hives, 21 IoT units, 105+ acres, and 843.0 kg raw honey."
        keywords="BeeYield story, Timothy Nduva, Carole Mumbe, Agatha Ndinda, Kibwezi Makueni beekeeping, Kenyan precision pollination startup, 50/50 ethical honey harvest"
        url="/about"
        modifiedTime="2026-12-21"
        image="/images/story/deployed-hive-antenna-1.png"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "About BeeYield", path: "/about" },
        ]}
        faqs={PAGE_FAQS}
      />
      {/* 1. HERO: The Story Behind BeeYield */}
      <section className="relative overflow-hidden py-16 sm:py-28 lg:py-36 border-b border-neutral-100">
        <div className="absolute inset-0">
          <img
            src={STORY_IMAGES.apiaryLangstrothRow}
            alt="BeeYield Langstroth hive apiary showing yellow hives on wooden stands under acacia shade in Kibwezi, Kenya"
            width={771}
            height={1024}
            loading="eager"
            fetchPriority="high"
            decoding="async"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/94 via-white/88 to-white/97" />
        </div>
        <div className="absolute top-20 right-10 text-primary/5 animate-pulse">
          <Hexagon size={120} strokeWidth={1} />
        </div>
        <div className="absolute bottom-20 left-10 text-accent/10">
          <Hexagon size={180} strokeWidth={1} className="rotate-12" />
        </div>

        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "About BeeYield", path: "/about" },
            ]}
            className="mb-6"
          />
          <div className="grid lg:grid-cols-[1.2fr_0.8fr] gap-12 lg:gap-8 items-center">
            <motion.div {...fadeUp} className="text-center lg:text-left">
              <Badge variant="secondary" className="mb-6 px-4 py-1.5 text-sm bg-beeyield-green/10 text-beeyield-green font-bold rounded-full">
                Our Story
              </Badge>
              <h1 className="mb-6 text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl leading-[1.08]">
                The Story Behind <span className="text-primary">BeeYield</span>
              </h1>
              <p data-aeo-summary="true" className="text-base text-muted-foreground sm:text-xl max-w-2xl mx-auto lg:mx-0 leading-relaxed mb-8">
                As your partner in pollination, we started in December 2020 with 4 inherited hives in Kibwezi, Kenya, selling raw honey jar by jar. Today we run 140+ hives and 21 live IoT sensors to boost farm yields and protect African honey bees.
              </p>
              <div className="flex flex-wrap gap-3 justify-center lg:justify-start">
                {[
                  { icon: Hexagon, text: "4 to 140+ hives" },
                  { icon: Radio, text: "21 IoT devices (20 Apisense + 1 PLIP)" },
                  { icon: Scale, text: "105+ acres pollinated" },
                ].map((chip) => (
                  <div key={chip.text} className="px-4 py-2 bg-white/95 backdrop-blur rounded-2xl border border-neutral-200 shadow-sm flex items-center gap-2">
                    <chip.icon className="w-4 h-4 text-beeyield-green" />
                    <span className="text-xs font-bold text-neutral-900">{chip.text}</span>
                  </div>
                ))}
              </div>
            </motion.div>

            <div className="relative mx-auto lg:ml-auto max-w-md lg:max-w-full flex justify-center">
              <div className="absolute -inset-4 bg-gradient-to-r from-primary to-accent opacity-20 blur-2xl rounded-full" />
              <img
                src={Logo}
                alt="BeeYield Logo"
                width={500}
                height={500}
                loading="eager"
                decoding="async"
                className="relative w-full max-w-[340px] h-auto object-contain drop-shadow-2xl hover:scale-105 transition-transform duration-500"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. NARRATIVE CHAPTERS: honey, reinvestment, pivot */}
      <section className="py-16 sm:py-28 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 space-y-16 lg:space-y-32">
          {[
            {
              kicker: "December 2020 · Kibwezi, Kenya",
              icon: Store,
              title: "It started as a honey business",
              body: [
                "BeeYield did not start with pollination. It started as a small business selling honey.",
                "Our father gave us four hives on a half-acre. We harvested them and sold the honey jar by jar to neighbours. There was no brand and no plan, just honey people trusted because they knew where it came from.",
              ],
              image: STORY_IMAGES.savannahHangingHive,
              width: 771,
              height: 1024,
              alt: "Traditional log hive hanging in an acacia tree in Kibwezi, Kenya",
              caption: "4 hives · 1/2 acre · 13 kg first harvest (7 batches)",
            },
            {
              kicker: "2021 to 2024 · Reinvesting every shilling",
              icon: TrendingUp,
              title: "Then the honey started paying for more hives",
              body: [
                "Instead of spending the profit, we put it back into the bees. 4 hives became 20, then 35, then 75, then more than 100. Each harvest paid for another acre, another row of hives and another batch of trees.",
                "In 2022 Agatha and Carole joined, and the honey business became a family company. We still had no investors and no adverts. Growth came from word of mouth.",
              ],
              image: STORY_IMAGES.beekeeperInspection,
              width: 768,
              height: 1024,
              alt: "BeeYield beekeeper inspecting hives at twilight in Kibwezi",
              caption: "3 siblings · 5 acres · 105+ hives by 2024",
            },
            {
              kicker: "2025 to 2026 · The pivot",
              icon: ShieldCheck,
              title: "So we changed course",
              body: [
                "In 2025, pesticide spraying on nearby farms started killing our colonies. Everything we needed to know about a hive was hidden inside the box until the next visit, and by then it was often too late.",
                "Timothy left his job to work on the hives full time. On 28 July 2025 we started offering pollination, and the farms we served got noticeably better yields. In 2026 we partnered with Apisense and Intelligent Hives, put sensors inside our hives and out in the fields, and became an IoT precision pollination company.",
              ],
              image: STORY_IMAGES.apisenseCloseup2,
              width: 461,
              height: 1024,
              alt: "Apisense sensor PCB with worker bee landed on the device inside a Kenyan hive",
              caption: "Sensors in the hive · data in the farmer's hands",
            },
          ].map((ch, i) => (
            <motion.div
              key={ch.title}
              {...fadeUp}
              className="grid gap-10 lg:grid-cols-2 lg:gap-16 items-center"
            >
              <figure className={`relative group rounded-2xl overflow-hidden shadow-sm border border-neutral-200 bg-white ${i % 2 === 1 ? "lg:order-2" : ""}`}>
                <div className="aspect-[4/3] bg-neutral-100 overflow-hidden">
                  <img
                    src={ch.image}
                    alt={ch.alt}
                    width={ch.width}
                    height={ch.height}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                </div>
                <figcaption className="px-5 py-3.5 bg-[#FAFAF8] border-t border-neutral-200 text-neutral-900 font-semibold text-sm">
                  {ch.caption}
                </figcaption>
              </figure>
              <div className="space-y-6">
                <Badge variant="outline" className="px-3 py-1">
                  <ch.icon className="mr-2 h-3 w-3" />
                  {ch.kicker}
                </Badge>
                <h2 className="text-3xl font-bold text-foreground sm:text-4xl tracking-tight">{ch.title}</h2>
                <div className="space-y-4 text-muted-foreground leading-relaxed text-base sm:text-lg">
                  {ch.body.map((p) => (
                    <p key={p.slice(0, 24)}>{p}</p>
                  ))}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* 3. WHERE WE ARE TODAY: headline numbers */}
      <section className="bg-neutral-50/70 py-20 sm:py-28 border-y border-neutral-100">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="mx-auto max-w-3xl text-center mb-14">
            <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-4 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
              Where we are today
            </Badge>
            <h2 className="text-3xl font-bold text-foreground sm:text-5xl tracking-tight mb-4">
              From 4 hives to <span className="text-primary">140+</span>
            </h2>
            <p className="text-muted-foreground text-lg">
              Paid for by honey and reinvested profit.
            </p>
          </motion.div>

          {/* Headline numbers */}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {TODAY_STATS.map((stat, i) => (
              <motion.div
                key={stat.label}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.08 }}
              >
                <Card className="h-full text-center border-border/50 bg-white rounded-3xl shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
                  <CardContent className="p-6">
                    <div className="mx-auto mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                      <stat.icon className="h-5 w-5" />
                    </div>
                    <p className="text-4xl font-bold text-primary mb-1 tracking-tight">{stat.value}</p>
                    <p className="text-base font-bold text-foreground">{stat.label}</p>
                    <p className="text-xs text-muted-foreground mt-1">{stat.desc}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          4. THE UNCOMFORTABLE TRUTH
      ═══════════════════════════════════════════════════════════════ */}
      <section className="relative overflow-hidden py-20 sm:py-28 bg-white border-b border-neutral-100">
        <div className="absolute top-16 left-1/2 text-primary/5 hidden lg:block">
          <Hexagon size={140} strokeWidth={1} />
        </div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-20 items-start">
            <motion.div {...fadeUp}>
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none mb-5 px-4 py-1.5 font-semibold text-xs uppercase tracking-wider">
                Here is the uncomfortable truth
              </Badge>
              <h2 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-foreground">
                We are not only losing bees. <span className="text-primary">We are losing beekeepers.</span>
              </h2>
            </motion.div>
            <motion.div {...fadeUp} className="space-y-5 text-muted-foreground text-base sm:text-lg leading-relaxed">
              <p>
                Pesticide drift, drought and unpredictable honey prices make keeping colonies alive harder every year.
                When a beekeeper gives up, the hives go with them. Fewer hives means less pollination, and less pollination
                means smaller mango, citrus, sunflower and bean harvests for the farmers next door.
              </p>
              <p className="text-foreground font-semibold">It is a structural cycle, not a bad season.</p>
              <p>
                A gadget will not fix that, and neither will squeezing beekeepers harder. What fixes it is making
                beekeeping a business worth staying in. That means giving experienced beekeepers better information and
                more time, keeping the data with the farmers who produce it, and proving everything in our own apiary before
                we sell it to anyone else.
              </p>
              <figure className="relative mt-2 rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 to-beeyield-green/5 p-6 shadow-sm">
                <Quote className="absolute -top-4 left-6 h-8 w-8 p-1.5 rounded-full bg-beeyield-green text-white shadow-md" />
                <blockquote className="text-foreground text-xl font-bold pt-2">
                  “That is the company we set out to build.”
                </blockquote>
                <figcaption className="mt-4 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-beeyield-green text-white font-bold text-sm">
                    TN
                  </span>
                  <span className="leading-tight">
                    <cite className="not-italic block text-sm font-bold text-foreground">Timothy Nduva</cite>
                    <span className="block text-xs text-muted-foreground">Chief AI Officer, CEO &amp; Co-founder, BeeYield</span>
                  </span>
                </figcaption>
              </figure>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 5. DEVELOPMENT TIMELINE: interactive, driven by TIMELINE data */}
      <section className="py-20 sm:py-28 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="mx-auto max-w-3xl text-center mb-14">
            <Badge variant="outline" className="mb-4">Development timeline</Badge>
            <h2 className="text-3xl font-bold text-foreground sm:text-4xl tracking-tight">Six years, one hive at a time</h2>
            <p className="mt-4 text-muted-foreground">Select a year to see what happened.</p>
          </motion.div>

          <div className="relative max-w-4xl mx-auto">
            <div className="absolute left-[19px] sm:left-[23px] top-2 bottom-2 w-px bg-gradient-to-b from-amber-400 via-beeyield-green to-violet-500" />
            <ol className="space-y-4">
              {TIMELINE.map((m) => {
                const open = activeTimelineYear === m.year;
                const hiveStat = m.stats.find((s) => s.label === "Hives");
                return (
                  <li key={m.year} className="relative pl-14 sm:pl-16">
                    <span className={`absolute left-0 top-4 flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-gradient-to-br ${m.color} text-white shadow-lg ring-4 ring-white`}>
                      <Hexagon className="h-4 w-4 sm:h-5 sm:w-5" />
                    </span>
                    <button
                      id={`timeline-${m.year.replace(/\s+/g, "-").toLowerCase()}`}
                      type="button"
                      aria-expanded={open}
                      onClick={() => setActiveTimelineYear(open ? null : m.year)}
                      className={`w-full text-left rounded-3xl border p-5 sm:p-6 transition-all duration-300 ${open ? "border-primary/40 bg-primary/[0.03] shadow-lg" : "border-neutral-200 hover:border-primary/30 hover:shadow-md bg-white"
                        }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wider text-primary">{m.year}</p>
                          <h3 className="text-lg sm:text-xl font-bold text-foreground mt-1">{m.title}</h3>
                          <p className="text-sm text-muted-foreground mt-1">{m.subtitle}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {hiveStat && (
                            <span className="hidden sm:inline-flex px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                              {hiveStat.value} hives
                            </span>
                          )}
                          <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
                        </div>
                      </div>

                      {open && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          transition={{ duration: 0.35 }}
                          className="overflow-hidden"
                        >
                          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {m.stats.map((s) => (
                              <div key={s.label} className="rounded-2xl bg-neutral-50 border border-neutral-100 p-3">
                                <p className="text-sm font-bold text-foreground">{s.value}</p>
                                <p className="text-xs uppercase tracking-wide text-muted-foreground">{s.label}</p>
                              </div>
                            ))}
                          </div>
                          <ul className="mt-5 space-y-2">
                            {m.highlights.slice(0, 6).map((h) => (
                              <li key={h} className="flex gap-2 text-sm text-muted-foreground">
                                <CheckCircle2 className="h-4 w-4 text-beeyield-green shrink-0 mt-0.5" />
                                <span>{h}</span>
                              </li>
                            ))}
                          </ul>
                          {m.quote && (
                            <figure className="mt-5 border-l-4 border-amber-400 pl-4">
                              <blockquote className="italic text-sm text-foreground/80">
                                “{m.quote}”
                              </blockquote>
                              <figcaption className="mt-1 text-xs font-semibold text-muted-foreground">
                                <cite className="not-italic">BeeYield Founding Team, {m.year}</cite>
                              </figcaption>
                            </figure>
                          )}
                        </motion.div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      {/* Our Leadership: co-founders & press contacts (moved from Media) */}
      <LeadershipSection />

      {/* Tech that works for everyone: audience segments */}
      <AudienceSegmentsSection />

      {/* Building a global understanding of pollinators: partner network */}
      <GlobalPartnerNetworkSection />

      {/* Who we are and what we stand for */}
      <WhatWeStandForSection />


      {/* ═══════════════════════════════════════════════════════════════
          7. VIDEOS SECTION
      ═══════════════════════════════════════════════════════════════ */}
      <section className="bg-neutral-50 py-20 border-t border-neutral-100">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-12 max-w-3xl text-center">
            <Badge variant="outline" className="mb-4">
              Watch BeeYield
            </Badge>
            <h2 className="text-3xl font-bold text-foreground sm:text-4xl tracking-tight">
              Our Story In Motion
            </h2>
            <p className="mt-4 text-muted-foreground">
              Watch BeeYield&apos;s field story and real Kibwezi apiary operations.
            </p>
          </div>

          <div className="max-w-3xl mx-auto">
            <YouTubeEmbed
              title="About BeeYield — From 4 Hives to 140+ Colonies"
              wrapperClassName="aspect-video"
            />
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════
          7B. REAL APIARY ARCHIVE GALLERY
      ═══════════════════════════════════════════════════════════════ */}
      <ApiaryGallerySection
        initialCategory="story"
        title="From 4 Inherited Hives to 140+ Smart Colonies"
        subtitle="The authentic photographic journey of BeeYield: traditional Kamba canopy log hives received from our father, tree-trunk predator guards, and modern sheltered Langstroth yards."
        limit={8}
      />

      {/* ═══════════════════════════════════════════════════════════════
          8. CTA SECTION
      ═══════════════════════════════════════════════════════════════ */}
      <section className="py-20 sm:py-24 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <Card className="bg-gradient-to-br from-emerald-50 via-white to-amber-50 text-neutral-900 border border-emerald-100 shadow-xl rounded-2xl overflow-hidden">
            <CardContent className="p-8 sm:p-14 text-center relative">

              <h2 className="text-3xl font-bold sm:text-5xl mb-6 relative z-10 text-neutral-900">
                Help shape <span className="text-[#1B9157]">what comes next</span>
              </h2>
              <p className="text-neutral-600 max-w-2xl mx-auto mb-10 text-lg relative z-10">
                From a small honey business with 4 hives to 140+ hives, 21 IoT devices (20 Apisense + 1 PLIP), 40 partner farmers and 105+ acres pollinated. Talk to us about a project, a collaboration or an investment.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center relative z-10">
                <Button size="lg" className="w-full sm:w-auto sm:min-w-[200px] shadow-md shadow-beeyield-green/20" asChild>
                  <Link to="/contact">Get In Touch</Link>
                </Button>
                <Button variant="outline" size="lg" className="w-full sm:w-auto sm:min-w-[200px] border-emerald-300 text-emerald-800 bg-white hover:bg-emerald-50" asChild>
                  <Link to="/careers">Join Our Team</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-white border-t border-neutral-100">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl">
          <AuthoritativeSourcesStrip
            id="our-story-sources"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
              BEEYIELD_AUTHORITATIVE_SOURCES.COLOSS,
            ]}
          />
        </div>
      </section>

      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
};

export default OurStory;
