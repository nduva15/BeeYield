import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Droplets,
  Flower2,
  HeartHandshake,
  Layers,
  Leaf,
  MapPin,
  QrCode,
  Radio,
  Scale,
  ShieldCheck,
  Sprout,
  Sun,
  ThermometerSun,
  TreePine,
  Trees,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { PageFaqSection } from "@/components/PageFaqSection";
import { submitContactForm } from "@/services/contactService";
import {
  FORM_CARD_CLASS,
  FORM_INPUT_CLASS,
  FORM_LABEL_CLASS,
  FORM_SUBMIT_BUTTON_CLASS,
  FormSuccessState,
} from "@/components/forms/UnifiedFormPrimitives";
import {
  AuthoritativeSourcesStrip,
  BEEYIELD_AUTHORITATIVE_SOURCES,
  ExpertQuoteBlock,
} from "@/components/seo/AuthoritativeCitations";

export const richFloraData = [
  {
    name: "Acacia tortilis & Acacia senegal",
    localName: "All-Season Bee Acacia (Mgunga)",
    role: "Deep-rooted dryland keystone breaking compacted soils, fixing natural nitrogen, and casting cool canopy shade over hives.",
    flowerType: "Fragrant cream-gold flower spikes across biannual dryland flushes.",
    beeImpact:
      "Prevents mid-dry-season colony starvation with high-value, enzyme-dense acacia nectar.",
    pollinationNeed:
      "Relies on honey bee cross-pollination to fertilize seed pods and regenerate naturally.",
    blooms: "Biannual dry-season flushes",
  },
  {
    name: "Melia volkensii",
    localName: "Mukau (Dryland Mahogany)",
    role: "Fast-growing indigenous timber and shade canopy creating windbreaks and cooler flight corridors in semi-arid Makueni.",
    flowerType: "Clusters of fragrant lilac-white blossoms opening early in the season.",
    beeImpact:
      "Supplies a strong early pollen and nectar pulse that accelerates queen laying and brood buildup.",
    pollinationNeed:
      "Requires active insect pollination to produce viable dryland timber seed.",
    blooms: "Early-season abundant bloom",
  },
  {
    name: "Moringa oleifera (Naturalized Agroforestry)",
    localName: "Mlonge (Pollen Champion)",
    role: "Naturalized, drought-tolerant agroforestry tree widely adapted to semi-arid Kenya, supporting continuous pollinator nutrition alongside smallholder food security.",
    flowerType: "Cream-white nectar-rich blossom clusters flowering 10 to 12 months a year.",
    beeImpact:
      "Provides reliable high-protein pollen across dry months, strengthening worker bee longevity.",
    pollinationNeed:
      "Depends on honey bee and carpenter bee visits to set long drumstick pods and nutrient-rich seeds.",
    blooms: "Near year-round flowering",
  },
  {
    name: "Adansonia digitata",
    localName: "African Baobab (Mbuyu)",
    role: "Water-storing dryland anchor stabilizing soil moisture, moderating local microclimates, and sheltering wild bee colonies.",
    flowerType: "Large pendulous white blossoms opening at dusk with dense pollen-bearing stamens.",
    beeImpact:
      "Offers twilight and dawn pollen, moisture, and nectar to honey bees during peak dryland heatwaves.",
    pollinationNeed:
      "Primarily pollinated at night by fruit bats and hawkmoths; honey bees are secondary dawn/twilight visitors.",
    blooms: "Rain-onset nocturnal blooms",
  },
  {
    name: "Tamarindus indica",
    localName: "Tamarind (Mkwaju)",
    role: "Dense evergreen shade canopy shielding beehives from >38 °C dryland exposure while regenerating degraded farm borders.",
    flowerType: "Yellow-and-red orchid-like blossoms rich in concentrated sugars.",
    beeImpact:
      "Builds dense late-season honey stores that carry colonies safely through dry months.",
    pollinationNeed:
      "Requires honey bee pollen transfer to produce full tamarind fruit pods.",
    blooms: "Late dry-season bridge",
  },
  {
    name: "Balanites aegyptiaca",
    localName: "Desert Date (Mnyara)",
    role: "Ultra-drought-hardy native dryland tree thriving in arid soils where conventional crops fail.",
    flowerType: "Fragrant greenish-yellow flowers blooming while surrounding grasslands are dormant.",
    beeImpact:
      "Acts as an emergency dry-season forage reserve that prevents colony absconding.",
    pollinationNeed:
      "Depends on honey bee cross-pollination to set oil-rich desert date fruit.",
    blooms: "Mid-drought emergency flush",
  },
];

const PROBLEMS = [
  {
    number: "01",
    title: "27.2% Seasonal Colony Loss & Dry-Season Famine",
    stat: "27.2% Kenya Loss Rate",
    source: "icipe 2023/24 survey (21.3% Sub-Saharan Africa average, PLOS ONE)",
    description:
      "Prolonged dry spells across Kibwezi and Makueni strip away flowering forage. When pollen and nectar disappear for months, honey bee colonies starve, weaken against pests, or abscond entirely.",
    icon: Flower2,
  },
  {
    number: "02",
    title: "Extreme >40 °C Dryland Heat Stress on Brood",
    stat: "34.5 to 35.5 °C Brood Target",
    source: "Open unshaded yards routinely exceed 38 to 40 °C",
    description:
      "Deforestation and charcoal clearing leave apiaries exposed to direct equatorial heat. Worker bees are forced off crop pollination to fan hives and haul water just to prevent brood collapse.",
    icon: ThermometerSun,
  },
  {
    number: "03",
    title: "Hardpan Soils & Broken Crop Pollination",
    stat: "85%+ Flora Need Bees",
    source: "Native dryland trees & Makueni smallholder orchards",
    description:
      "Bare, sun-baked dryland soil forms impermeable crusts that shed rainwater as flash runoff instead of recharging aquifers, leaving fewer flowering trees, weaker bee populations, and lower orchard fruit set.",
    icon: Sun,
  },
];

const SOLUTIONS = [
  {
    number: "01",
    title: "Staggered All-Season Bee Forage Corridors",
    description:
      "We plant mixed native dryland species (Acacia tortilis, Acacia mellifera, Melia volkensii (Mukau), Moringa, Baobab, Tamarind, and Desert Date) whose flowering calendars overlap so bees always have nectar and pollen.",
    outcome: "Eliminates dry-season pollen gaps around Makueni apiaries and farms",
    icon: Sprout,
  },
  {
    number: "02",
    title: "Living Canopy Shade & Deep Aquifer Recharge",
    description:
      "Deep taproots (15m+) break dryland hardpans so seasonal rains soak into groundwater instead of eroding topsoil, while mature acacia and mukau canopies keep hive surfaces up to 6 °C cooler than bare ground.",
    outcome: "Up to 6 °C microclimate cooling + natural windbreaks for flight paths",
    icon: Droplets,
  },
  {
    number: "03",
    title: "Community Nurseries + 50/50 Beekeeping Economics",
    description:
      "Youth and women tree nurseries in Kibwezi and Makueni propagate and tend saplings alongside BeeYield's 50/50 ethical honey harvest model, replacing charcoal cutting with steady nursery, honey, and orchard income.",
    outcome: "Local stewardship that keeps planted seedlings alive past year one",
    icon: HeartHandshake,
  },
];

const TECH_AND_IDEA_MODULES = [
  {
    tag: "Core Idea",
    title: "Trees as Measurable Pollination Infrastructure",
    description:
      "Most tree-planting drives plant seedlings and walk away without knowing if trees survived or helped local ecosystems. BeeYield ties reforestation directly to working hives, crop pollination contracts, and QR-traceable honey so tree growth is funded and verified by active agriculture.",
    icon: Layers,
    linkTo: "/impact",
    linkLabel: "Read 2020 to 2026 Impact Report",
  },
  {
    tag: "In-Hive Partnership • Apisense (Poland)",
    title: "21 Live IoT Units (20 Apisense + 1 PLIP)",
    description:
      "BeeYield does not build in-hive hardware; through our June 2026 Global Field Partner agreement with Apisense, 20 biocompatible VitalSensor units monitor brood temperature, humidity, acoustics, and disease stress (up to 95% recognition / 85% spread prediction in Stasiowska et al., Sensors 2026 lab validation, now field-validated in Makueni), showing in real time how shaded corridors protect colonies.",
    icon: Radio,
    linkTo: "/diseases",
    linkLabel: "Explore Colony Health",
  },
  {
    tag: "In-Land Platform • PLIP & Intelligent Hives",
    title: "PLIP Microclimate & Under-Hive Load-Cell Scales",
    description:
      "BeeYield's Pollination & Land Intelligence Platform (PLIP) pairs with 2 Intelligent Hives under-hive electronic scales (150 kg capacity, 0.1 kg resolution, solar LTE-M/NB-IoT) to log nectar-flow weight surges whenever Acacia, Mango, and Citrus corridors bloom.",
    icon: Scale,
    linkTo: "/in-land-pollination",
    linkLabel: "Explore In Land Platform",
  },
  {
    tag: "AI & Traceability • Ceba AI + HoneyTrace",
    title: "Ceba AI Weather Routing & QR Jar Provenance",
    description:
      "Ceba AI blends 10-minute Open-Meteo weather forecasts, browser bioacoustic screening, and hive data to guide apiary placement, while every HoneyTrace QR jar links buyers directly to the Makueni floral corridor, 50/50 bee reserve, and Panda Miti restoration record.",
    icon: Cpu,
    linkTo: "/traceability",
    linkLabel: "Verify a Honey Batch",
  },
];

const ACHIEVEMENTS = [
  {
    value: "2,500+",
    label: "Dryland Forage Trees Planted",
    detail:
      "Phase 1 established across Kibwezi and Makueni corridors (Acacia, Mukau, naturalized Moringa) toward our 45,000-tree goal, sequestering ~3.0 tonnes CO₂/yr today (~1.2 kg CO₂/tree/yr conservative Year 1–3 sapling rate, scaling with canopy maturity).",
  },
  {
    value: "140+ Hives",
    label: "2.4M+ Honey Bees Protected",
    detail:
      "Scaled from 4 traditional log hives in Dec 2020 to 140+ colonies protected with canopy shade, raised anti-termite stands, and 0% honey-badger loss over 5+ years.",
  },
  {
    value: "105+ Acres",
    label: "Makueni Farms Pollinated",
    detail:
      "Active pollination across mango, citrus, maize intercrops, beans, sunflower, vegetables, and agroforestry blocks (9 to 18% observed partner-farm mango yield lift) with 50+ farmers trained.",
  },
  {
    value: "21 Units",
    label: "Live Partner IoT Units (2026)",
    detail:
      "20 Apisense VitalSensors + 1 PLIP cellular station (paired with 2 Intelligent Hives load-cell weight scales) operating continuously in Makueni since June 2026.",
  },
  {
    value: "843.0 kg",
    label: "50/50 Ethical Raw Honey",
    detail:
      "Harvested across 423 verified batches (2020 to 2026) with an equal 843.0 kg left inside the hives so colonies thrive through dry seasons.",
  },
  {
    value: "Up to 6 °C",
    label: "Measured Canopy Cooling",
    detail:
      "Acacia and Mukau shade canopies lower apiary surface temperatures by up to 6 °C versus open bare ground during dryland heat peaks.",
  },
];

const MILESTONES = [
  {
    period: "Dec 2020 to 2022",
    title: "Dryland Roots in Kibwezi",
    detail:
      "Started with 4 traditional log hives on half an acre in Kibwezi, Makueni County. Observed firsthand how native acacia canopies kept colonies alive during drought while exposed hives absconded.",
  },
  {
    period: "2023 to 2024",
    title: "Project Panda Miti & Nursery Launch",
    detail:
      "Expanded Langstroth yards on raised anti-termite stands with galvanized honey-badger shields and launched community-nurtured native tree planting across Kibwezi corridors.",
  },
  {
    period: "2025",
    title: "105+ Acres & Pollinator-Safe Farming",
    detail:
      "Reached a 300.0 kg annual honey harvest (150 batches) while expanding precision pollination contracts and pollinator-safe farming training across Makueni County.",
  },
  {
    period: "June 2026 to Present",
    title: "Data-Verified Restoration",
    detail:
      "Crossed 2,500+ native trees planted toward 45,000, scaled to 140+ hives, and deployed 21 live IoT devices (20 Apisense + 1 PLIP) verifying hive microclimates and nectar flows in real time.",
  },
];

const PAGE_FAQS = [
  {
    question: "What problem does Project Panda Miti solve?",
    answer:
      "Deforestation and long dry seasons in Makueni County leave bees without shade or nectar, triggering colony starvation and absconding. Project Panda Miti plants 45,000 drought-hardy native trees (2,500+ planted so far) to restore year-round forage and cool apiaries.",
  },
  {
    question: "How many trees has Project Panda Miti planted toward its 45,000-tree goal?",
    answer:
      "BeeYield has established 2,500+ indigenous and drought-adapted dryland trees in Phase 1 (5.6% of the 45,000-tree target) across Kibwezi and Makueni corridors, currently sequestering an estimated ~3.0 tonnes CO2/year (~1.2 kg CO2/tree/yr conservative early-establishment sapling estimate, scaling with canopy maturity) and cooling apiary surfaces by up to 6 °C.",
  },
  {
    question: "Which bee-forage tree species are planted in Makueni County?",
    answer:
      "Project Panda Miti plants indigenous and drought-adapted dryland species with overlapping bloom calendars, including native Acacia tortilis & Acacia senegal, Melia volkensii (Mukau), Adansonia digitata (African Baobab), Tamarindus indica (Tamarind), Balanites aegyptiaca (Desert Date), plus naturalized Moringa oleifera agroforestry trees.",
  },
  {
    question: "How can partners and individuals support Project Panda Miti?",
    answer:
      "Supporters and corporate partners can pledge native seedlings directly on the Panda Miti page at a benchmark of KES 250 per seedling for nursery propagation and field care, tended by local youth and women nurseries around Kibwezi and Makueni apiaries.",
  },
  {
    question: "Why does Panda Miti avoid single-species exotic tree monocultures?",
    answer:
      "Mixed indigenous dryland trees bloom at staggered times across dry and rainy seasons, prevent dry-season pollen gaps, stabilize compacted soils with deep taproots, and provide natural nectar adapted to African honey bees.",
  },
  {
    question: "How much cooler are apiaries under native acacia and mukau canopy?",
    answer:
      "Mature acacia and mukau shade canopies keep hive surfaces up to 6 °C cooler than bare exposed ground, reducing heat stress on brood that require 34.5 to 35.5 °C inside the hive.",
  },
  {
    question: "How does BeeYield track tree planting outcomes alongside hive health?",
    answer:
      "Every restoration corridor connects directly to our 140+ hives and 21 live IoT devices (20 Apisense + 1 PLIP) plus under-hive weight scales, logging microclimate stability and nectar-flow surges during bloom.",
  },
  {
    question: "Who propagates and cares for the seedlings after planting?",
    answer:
      "Local youth and women nurseries in Kibwezi and Makueni County propagate, plant, and tend the seedlings alongside BeeYield's 50/50 ethical beekeeping income model so young trees survive past year one.",
  },
];

export default function PandaMitiPage() {
  const [pledgeTrees, setPledgeTrees] = useState<number>(10);
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pledgeSubmitted, setPledgeSubmitted] = useState(false);

  const planted = 2500;
  const target = 45000;
  const percentage = Math.round((planted / target) * 1000) / 10; // 5.6%
  const remaining = target - planted;
  const costPerTreeKes = 250;

  const handlePledgeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donorName.trim() || !donorEmail.trim()) {
      toast.error("Please enter your name and email address.");
      return;
    }

    setSubmitting(true);
    try {
      const nameParts = donorName.trim().split(/\s+/);
      const firstName = nameParts[0] || donorName.trim();
      const lastName = nameParts.slice(1).join(" ") || "Supporter";

      await submitContactForm({
        first_name: firstName,
        last_name: lastName,
        email: donorEmail.trim(),
        phone: "N/A",
        city: "Kibwezi",
        state: "Makueni",
        country: "Kenya",
        inquiry_type: "general",
        company: organization.trim() || "Individual Supporter",
        topic: `Project Panda Miti Pledge: ${pledgeTrees} Trees`,
        message: `Pledge to sponsor ${pledgeTrees} indigenous seedlings (estimated KES ${(pledgeTrees * costPerTreeKes).toLocaleString()}) in Kibwezi, Makueni County under Project Panda Miti.`,
        form_specific_data: {
          source: "panda_miti_page",
          pledged_trees: pledgeTrees,
          estimated_kes: pledgeTrees * costPerTreeKes,
          organization: organization.trim() || "Individual",
        },
      });

      setPledgeSubmitted(true);
      toast.success(
        `Thank you, ${firstName}! Your pledge for ${pledgeTrees} native seedlings in Makueni County has been recorded.`
      );
    } catch {
      toast.error(
        "We could not submit your pledge right now. Please try again or reach us via the Contact page."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BeeYieldPageShell className="overflow-x-clip">
      <SEO
        title="Project Panda Miti: 45,000 Bee Trees"
        description="Project Panda Miti by BeeYield, your partner in pollination: planting 45,000 native bee-forage trees in Makueni (2,500+ planted, ~3.0 t CO2/yr)."
        keywords="Project Panda Miti, planting bee forage trees Kenya, Makueni County reforestation, Acacia tortilis, Melia volkensii, dryland agroforestry, BeeYield"
        url="/panda-miti"
        modifiedTime="2026-12-21"
        image="/images/apiary/beeyield-apiary-04.jpg"
        breadcrumbs={[
          { name: "Home", path: "/" },
          { name: "Project Panda Miti", path: "/panda-miti" },
        ]}
        faqs={PAGE_FAQS}
      />

      {/* Hero Section */}
      <section className="relative py-16 md:py-24 overflow-hidden border-b border-neutral-200 bg-white">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 max-w-5xl text-center relative z-10">
          <Breadcrumbs
            items={[
              { name: "Home", path: "/" },
              { name: "Project Panda Miti", path: "/panda-miti" },
            ]}
            className="mb-5 justify-center"
          />
          <div className="mb-4">
            <Badge
              variant="outline"
              className="px-4 py-1.5 rounded-full text-beeyield-green border-beeyield-green/30 bg-beeyield-green/5 font-bold uppercase tracking-wider text-xs inline-flex items-center gap-1.5"
            >
              <Trees className="w-3.5 h-3.5" />
              Project Panda Miti • Kibwezi &amp; Makueni County, Kenya
            </Badge>
          </div>

          <h1 className="text-4xl md:text-6xl font-bold tracking-tight leading-[1.08] text-neutral-900 mb-6">
            Restoring{" "}
            <span className="text-beeyield-green">45,000 Native Trees</span> for
            Bees, Soil &amp; Farms
          </h1>

          <p data-aeo-summary="true" className="text-lg md:text-xl text-neutral-600 font-normal max-w-3xl mx-auto mb-8 leading-relaxed">
            <em>Panda Miti</em> (&ldquo;Plant Trees&rdquo; in Swahili) solves dry-season bee hunger and heat stress in{" "}
            <strong className="text-neutral-900">Makueni County, Kenya</strong>. We plant drought-hardy native flowering trees around farms and apiaries so bees have shade and nectar all year.
          </p>

          {/* Section Jump Links */}
          <div className="flex flex-wrap justify-center gap-2.5 mb-10">
            {[
              { id: "problem", label: "01. The Problem" },
              { id: "solution", label: "02. Our Solution" },
              { id: "tech-idea", label: "03. Our Tech & Idea" },
              { id: "what-we-have-done", label: "04. What We Have Done" },
            ].map((nav) => (
              <Button
                key={nav.id}
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl border-neutral-200 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green font-bold"
                onClick={() =>
                  document
                    .getElementById(nav.id)
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                {nav.label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              className="rounded-xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold px-4"
              onClick={() =>
                document
                  .getElementById("support")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Sponsor Seedlings
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          </div>

          {/* Key Snapshot Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-left">
            <div className="bg-[#FAFAF8] border border-neutral-200 rounded-2xl p-5">
              <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                2,500+
              </p>
              <p className="text-xs font-bold text-beeyield-green mt-1">
                Planted Toward 45,000
              </p>
              <p className="text-xs text-neutral-600 font-normal mt-1">
                Phase 1 verified in Kibwezi &amp; Makueni
              </p>
            </div>
            <div className="bg-[#FAFAF8] border border-neutral-200 rounded-2xl p-5">
              <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                Up to 6 °C
              </p>
              <p className="text-xs font-bold text-beeyield-green mt-1">
                Apiary Shade Cooling
              </p>
              <p className="text-xs text-neutral-600 font-normal mt-1">
                Lower surface heat vs. open dryland ground
              </p>
            </div>
            <div className="bg-[#FAFAF8] border border-neutral-200 rounded-2xl p-5">
              <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                ~3.0 t/yr
              </p>
              <p className="text-xs font-bold text-beeyield-green mt-1">
                CO₂ Offset Today (Saplings)
              </p>
              <p className="text-xs text-neutral-600 font-normal mt-1">
                Conservative ~1.2 kg CO₂/tree/yr; scales with maturity
              </p>
            </div>
            <div className="bg-[#FAFAF8] border border-neutral-200 rounded-2xl p-5">
              <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                140+ Hives
              </p>
              <p className="text-xs font-bold text-beeyield-green mt-1">
                105+ Pollinated Acres
              </p>
              <p className="text-xs text-neutral-600 font-normal mt-1">
                Backed by 21 live IoT devices (20 Apisense + 1 PLIP)
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 01. THE PROBLEM */}
      <section
        id="problem"
        className="scroll-mt-20 py-16 md:py-20 bg-[#FAFAF8] border-b border-neutral-200"
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="max-w-3xl mb-12">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              01 • The Problem
            </p>
            <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
              Why Dryland Bees &amp; Farms Are Losing Ground
            </h2>
            <p className="text-base md:text-lg text-neutral-600 font-normal mt-3 leading-relaxed">
              In semi-arid Makueni County, deforestation doesn&apos;t only clear
              trees: it wipes out the shade, soil moisture, and flowering food web
              that both honey bees and commercial fruit crops depend on.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PROBLEMS.map((item) => {
              const Icon = item.icon;
              return (
                <Card
                  key={item.number}
                  className="bg-white border-neutral-200 rounded-2xl shadow-sm flex flex-col justify-between"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-neutral-100 text-neutral-900 flex items-center justify-center">
                        <Icon className="w-5 h-5 text-beeyield-green" />
                      </div>
                      <span className="font-mono text-xs font-bold text-neutral-500">
                        PROBLEM {item.number}
                      </span>
                    </div>

                    <div>
                      <p className="font-mono text-xs font-bold text-beeyield-green mb-1">
                        {item.stat}
                      </p>
                      <h3 className="text-xl font-bold text-neutral-900 leading-snug">
                        {item.title}
                      </h3>
                    </div>

                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {item.description}
                    </p>

                    <p className="text-xs text-neutral-500 font-normal pt-3 border-t border-neutral-200">
                      {item.source}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 02. OUR SOLUTION */}
      <section
        id="solution"
        className="scroll-mt-20 py-16 md:py-20 bg-white border-b border-neutral-200"
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="max-w-3xl mb-12">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              02 • Our Solution
            </p>
            <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
              A Closed-Loop Canopy for Bees, Water &amp; Smallholders
            </h2>
            <p className="text-base md:text-lg text-neutral-600 font-normal mt-3 leading-relaxed">
              Instead of planting single-species monocultures, Panda Miti restores
              multi-season indigenous bee pastures around Makueni apiaries and
              partner orchards, nurtured by local youth and women nurseries.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
            {SOLUTIONS.map((sol) => {
              const Icon = sol.icon;
              return (
                <Card
                  key={sol.number}
                  className="bg-[#FAFAF8] border-neutral-200 rounded-2xl shadow-sm flex flex-col justify-between"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-neutral-500">
                        SOLUTION {sol.number}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold text-neutral-900 leading-snug">
                      {sol.title}
                    </h3>

                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {sol.description}
                    </p>

                    <div className="pt-3 border-t border-neutral-200 flex items-start gap-2 text-xs font-bold text-beeyield-green">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{sol.outcome}</span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Native Tree Species Selected for Makueni */}
          <div className="bg-[#FAFAF8] border border-neutral-200 rounded-3xl p-6 md:p-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-1">
                  Indigenous &amp; Drought-Adapted Dryland Species
                </p>
                <h3 className="text-2xl md:text-3xl font-bold text-neutral-900">
                  The 6 Keystone Trees We Plant in Makueni
                </h3>
              </div>
              <Badge
                variant="outline"
                className="w-fit border-beeyield-green/30 text-beeyield-green bg-white font-bold text-xs px-3 py-1"
              >
                Year-Round Overlapping Bloom Calendar
              </Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {richFloraData.map((species) => (
                <div
                  key={species.name}
                  className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div>
                      <h4 className="text-base font-bold text-neutral-900">
                        {species.name}
                      </h4>
                      <p className="text-xs font-bold text-beeyield-green mt-0.5">
                        {species.localName}
                      </p>
                    </div>

                    <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                      {species.role}
                    </p>

                    <div className="space-y-2 pt-1">
                      <div className="p-2.5 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                        <p className="text-[11px] font-bold text-neutral-900">
                          Value for Bees
                        </p>
                        <p className="text-xs text-neutral-600 font-normal mt-0.5 leading-relaxed">
                          {species.beeImpact}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#FAFAF8] border border-neutral-200">
                        <p className="text-[11px] font-bold text-neutral-900">
                          Ecological Pollination Role
                        </p>
                        <p className="text-xs text-neutral-600 font-normal mt-0.5 leading-relaxed">
                          {species.pollinationNeed}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-200 flex items-center justify-between text-xs">
                    <span className="text-neutral-500">Bloom Cycle</span>
                    <span className="font-bold text-neutral-900">
                      {species.blooms}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 03. OUR TECH & IDEA */}
      <section
        id="tech-idea"
        className="scroll-mt-20 py-16 md:py-20 bg-[#FAFAF8] border-b border-neutral-200"
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-12">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                03 • Our Tech &amp; Idea
              </p>
              <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                Connecting Every Tree to Live Hive Data &amp; Honey Proof
              </h2>
              <p className="text-base md:text-lg text-neutral-600 font-normal leading-relaxed">
                Our core idea is simple:{" "}
                <strong className="text-neutral-900">
                  don&apos;t treat tree planting as charity disconnected from
                  farming.
                </strong>{" "}
                By embedding native canopies directly into BeeYield&apos;s
                instrumented Makueni apiaries, we measure real cooling, nectar
                flow, and colony survival, and fund new trees through traceable
                honey and precision pollination.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-3xl overflow-hidden border border-neutral-200 bg-white shadow-sm">
                <div className="aspect-[16/10] bg-neutral-100 relative">
                  <img
                    src="/images/story/deployed-hive-antenna-2.png"
                    alt="Instrumented BeeYield hive beneath dryland canopy in Kibwezi, Makueni County"
                    width={461}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-neutral-900">
                      Live Canopy &amp; Hive Data
                    </p>
                    <p className="text-xs text-neutral-600 font-normal">
                      Kibwezi, Makueni County • Active Since June 2026
                    </p>
                  </div>
                  <Badge className="bg-beeyield-green text-white border-none text-xs font-bold shrink-0">
                    21 Live IoT Devices
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {TECH_AND_IDEA_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <Card
                  key={mod.title}
                  className="bg-white border-neutral-200 rounded-2xl shadow-sm"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                        {mod.tag}
                      </p>
                    </div>

                    <h3 className="text-xl font-bold text-neutral-900">
                      {mod.title}
                    </h3>

                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {mod.description}
                    </p>

                    <Link
                      to={mod.linkTo}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-beeyield-green hover:underline pt-1"
                    >
                      <span>{mod.linkLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 04. WHAT WE HAVE DONE */}
      <section
        id="what-we-have-done"
        className="scroll-mt-20 py-16 md:py-20 bg-white border-b border-neutral-200"
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="max-w-3xl mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              04 • What We Have Done (2020 to 2026)
            </p>
            <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
              Verified Field Progress in Makueni County
            </h2>
            <p className="text-base md:text-lg text-neutral-600 font-normal mt-3 leading-relaxed">
              Every figure below reflects documented work across our Kibwezi and
              Makueni apiaries, partner orchards, and community tree nurseries.
            </p>
          </div>

          {/* Live Planting Progress Card */}
          <div className="rounded-3xl bg-[#FAFAF8] border border-neutral-200 p-6 md:p-8 mb-10">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1.5">
                  <TreePine className="w-4 h-4" />
                  Live Makueni Reforestation Tracker
                </p>
                <h3 className="text-2xl md:text-3xl font-bold text-neutral-900 mt-1">
                  {planted.toLocaleString()} of {target.toLocaleString()}{" "}
                  Indigenous Trees Planted
                </h3>
              </div>
              <Badge className="w-fit bg-beeyield-green text-white border-none text-xs font-bold px-3.5 py-1.5">
                {percentage}% Phase 1 Verified • {remaining.toLocaleString()} To Go
              </Badge>
            </div>

            <div className="space-y-2">
              <div className="h-4 w-full bg-white rounded-full overflow-hidden border border-neutral-200 p-0.5">
                <div
                  className="h-full bg-beeyield-green rounded-full transition-all duration-700"
                  style={{ width: `${Math.max(percentage, 5.6)}%` }}
                />
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-xs text-neutral-600 font-normal">
                <span>Established: 2,500+ indigenous Acacia, Mukau &amp; naturalized Moringa trees</span>
                <span className="font-mono font-bold text-neutral-900">
                  Target Horizon: 45,000 Trees
                </span>
              </div>
            </div>
          </div>

          {/* 6 Verified Achievements */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-14">
            {ACHIEVEMENTS.map((item) => (
              <Card
                key={item.label}
                className="bg-white border-neutral-200 rounded-2xl shadow-sm"
              >
                <CardContent className="p-6 space-y-2">
                  <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                    {item.value}
                  </p>
                  <p className="text-sm font-bold text-beeyield-green">
                    {item.label}
                  </p>
                  <p className="text-xs md:text-sm text-neutral-600 font-normal leading-relaxed pt-1">
                    {item.detail}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Field Evidence & 2020 to 2026 Timeline */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-xl md:text-2xl font-bold text-neutral-900">
                Our Ground Track Record (2020 to 2026)
              </h3>
              <div className="space-y-4">
                {MILESTONES.map((step) => (
                  <div
                    key={step.period}
                    className="p-5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 space-y-1.5"
                  >
                    <p className="font-mono text-xs font-bold text-beeyield-green">
                      {step.period}
                    </p>
                    <h4 className="text-base font-bold text-neutral-900">
                      {step.title}
                    </h4>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {step.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl overflow-hidden border border-neutral-200 bg-white">
                <div className="aspect-[4/3] bg-neutral-100">
                  <img
                    src="/images/apiary/beeyield-apiary-04.jpg"
                    alt="Acacia canopy dryland hive corridor in Kibwezi, Makueni County"
                    width={771}
                    height={1024}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <p className="text-xs font-bold text-neutral-900">
                    Acacia Canopy &amp; Dryland Forage Zone
                  </p>
                  <p className="text-xs text-neutral-600 font-normal mt-0.5 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                    Kibwezi, Makueni County
                  </p>
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden border border-neutral-200 bg-white">
                <div className="aspect-[4/3] bg-neutral-100">
                  <img
                    src="/images/pollination/mango-orange-farm-wide.jpg"
                    alt="Agroforestry and mango-citrus orchard border in Makueni County"
                    width={1024}
                    height={461}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4">
                  <p className="text-xs font-bold text-neutral-900">
                    Orchard &amp; Agroforestry Restoration Border
                  </p>
                  <p className="text-xs text-neutral-600 font-normal mt-0.5 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                    Makueni Partner Farms (105+ Acres)
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 05. SPONSOR / PLEDGE SEEDLINGS */}
      <section
        id="support"
        className="scroll-mt-20 py-16 md:py-20 bg-[#FAFAF8]"
      >
        <div className="container mx-auto px-4 max-w-4xl">
          <div className={`${FORM_CARD_CLASS} p-6 md:p-10`}>
            <div className="text-center max-w-2xl mx-auto space-y-3 mb-8">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-beeyield-green/10 text-beeyield-green">
                <Leaf className="w-6 h-6" />
              </div>
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Join Project Panda Miti
              </p>
              <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-neutral-900">
                Sponsor Native Seedlings in Makueni County
              </h2>
              <p className="text-sm md:text-base text-neutral-600 font-normal leading-relaxed">
                Every seedling (KES {costPerTreeKes} nursery &amp; field care
                benchmark) is propagated and tended by local youth and women
                nurseries around Kibwezi and Makueni apiaries.
              </p>
            </div>

            {pledgeSubmitted ? (
              <FormSuccessState
                title="Pledge Received"
                description="Thank you for supporting Project Panda Miti. Our Kibwezi field team will reach out with planting-corridor details and nursery updates."
                actionLabel="Submit Another Pledge"
                onReset={() => {
                  setPledgeSubmitted(false);
                  setDonorName("");
                  setDonorEmail("");
                  setOrganization("");
                }}
              />
            ) : (
              <form
                onSubmit={handlePledgeSubmit}
                className="max-w-xl mx-auto space-y-5"
              >
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-neutral-600 block mb-2.5 text-center">
                    Choose Seedling Count:{" "}
                    <span className="text-neutral-900 font-bold">
                      {pledgeTrees} Native Trees
                    </span>
                  </label>
                  <div className="grid grid-cols-5 gap-2 mb-4">
                    {[5, 10, 25, 50, 100].map((count) => (
                      <button
                        type="button"
                        key={count}
                        onClick={() => setPledgeTrees(count)}
                        className={`py-2.5 rounded-xl text-xs font-bold transition-all border ${
                          pledgeTrees === count
                            ? "bg-beeyield-green text-white border-beeyield-green"
                            : "bg-[#FAFAF8] text-neutral-700 border-neutral-200 hover:border-beeyield-green"
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-[#FAFAF8] border border-neutral-200 text-center">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Nursery &amp; Care Estimate
                      </p>
                      <p className="text-lg font-bold text-neutral-900 mt-0.5 font-mono">
                        KES {(pledgeTrees * costPerTreeKes).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Planting Corridor
                      </p>
                      <p className="text-sm font-bold text-beeyield-green mt-1">
                        Kibwezi, Makueni
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="panda-donor-name" className={FORM_LABEL_CLASS}>
                      Full Name *
                    </Label>
                    <Input
                      id="panda-donor-name"
                      placeholder="Amina Mwangi"
                      value={donorName}
                      onChange={(e) => setDonorName(e.target.value)}
                      required
                      className={FORM_INPUT_CLASS}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="panda-donor-email" className={FORM_LABEL_CLASS}>
                      Email Address *
                    </Label>
                    <Input
                      id="panda-donor-email"
                      type="email"
                      placeholder="amina@example.com"
                      value={donorEmail}
                      onChange={(e) => setDonorEmail(e.target.value)}
                      required
                      className={FORM_INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="panda-organization" className={FORM_LABEL_CLASS}>
                    Organization / Company (optional)
                  </Label>
                  <Input
                    id="panda-organization"
                    placeholder="Organization or Individual"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    className={FORM_INPUT_CLASS}
                  />
                </div>

                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting}
                  className={FORM_SUBMIT_BUTTON_CLASS}
                >
                  {submitting
                    ? "Submitting Pledge..."
                    : `Pledge ${pledgeTrees} Native Trees for Makueni`}
                  <ArrowRight className="ml-2 w-4 h-4" />
                </Button>
              </form>
            )}

            <div className="mt-8 pt-6 border-t border-neutral-200 flex flex-wrap items-center justify-center gap-4 text-xs font-bold">
              <Link
                to="/impact"
                className="text-beeyield-green hover:underline inline-flex items-center gap-1"
              >
                <Activity className="w-3.5 h-3.5" />
                2020 to 2026 Impact Report
              </Link>
              <Link
                to="/partners"
                className="text-beeyield-green hover:underline inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Partner With BeeYield
              </Link>
              <Link
                to="/traceability"
                className="text-beeyield-green hover:underline inline-flex items-center gap-1"
              >
                <QrCode className="w-3.5 h-3.5" />
                Trace Makueni Honey
              </Link>
            </div>
          </div>
        </div>
      </section>
      <section className="py-12 sm:py-16 bg-white border-t border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl space-y-8">
          <ExpertQuoteBlock
            quote="Maintaining diverse, flowering native habitats around agricultural landscapes strengthens both wild and managed pollinator populations while buffering farms against climate variability."
            author="IPBES Pollination Assessment"
            role="Pollinators, Pollination & Food Production"
            organization="Intergovernmental Science-Policy Platform on Biodiversity and Ecosystem Services"
            sourceUrl={BEEYIELD_AUTHORITATIVE_SOURCES.IPBES.url}
            sourceLabel="IPBES Assessment"
          />
          <AuthoritativeSourcesStrip
            id="panda-miti-sources"
            sources={[
              BEEYIELD_AUTHORITATIVE_SOURCES.IPBES,
              BEEYIELD_AUTHORITATIVE_SOURCES.FAO_POLLINATION,
              BEEYIELD_AUTHORITATIVE_SOURCES.ICIPE,
            ]}
          />
        </div>
      </section>
      <PageFaqSection faqs={PAGE_FAQS} />
    </BeeYieldPageShell>
  );
}

export { PandaMitiPage, PandaMitiPage as PandaMiti };
