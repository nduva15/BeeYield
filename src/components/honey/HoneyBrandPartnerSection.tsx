import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  Droplets,
  Film,
  FileText,
  HeartHandshake,
  Layers,
  MapPin,
  QrCode,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sprout,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const ORIGIN_CHAIN = [
  {
    step: "01",
    tag: "Bloom",
    title: "Your sourcing landscape",
    detail: "Makueni acacia, citrus & mango floral corridors.",
    verb: "Taste",
    verbTitle: "Distinctive products",
  },
  {
    step: "02",
    tag: "Hive",
    title: "Local beekeepers, real colonies",
    detail: "140+ QR-tagged hives cared for under our 50/50 bee-first reserve.",
    verb: "Explore",
    verbTitle: "Real people",
  },
  {
    step: "03",
    tag: "Jar",
    title: "A product with an origin story",
    detail: "Cold-spun below 35°C, 0% added sugar, and scannable to the apiary.",
    verb: "Return",
    verbTitle: "Deeper connections",
  },
];

const PROGRAMME_OFFERINGS = [
  {
    num: "01",
    title: "Branded beekeeping programmes",
    subtitle: "Give your audience a project to follow.",
    description:
      "Sponsor hives in a relevant Kenyan sourcing region and build communications around the programme. Introduce the Makueni beekeepers, share field milestones, and show what your investment supports.",
    icon: Layers,
  },
  {
    num: "02",
    title: "Honey premiumization & product innovation",
    subtitle: "Turn origin into a product experience.",
    description:
      "Explore premium single-origin honey ranges (Acacia, Citrus Blossom, Dryland Multiflora), honey-based product concepts, and extensions to your portfolio, connecting product ambition directly with field production.",
    icon: Droplets,
  },
  {
    num: "03",
    title: "Bee storytelling & campaign content",
    subtitle: "Bring your brand’s sourcing story to life.",
    description:
      "Build a content platform around bees, farming communities, and your ingredients’ origins. Field photography, beekeeper perspectives, and educational stories ready for packaging, social media, retail, and brand campaigns.",
    icon: Camera,
  },
  {
    num: "04",
    title: "Connected consumer experiences",
    subtitle: "Keep the relationship going beyond the purchase.",
    description:
      "Connect packaging and campaigns to QR-linked stories, BeeYield Cloud programme updates, and selected Apisense/PLIP field telemetry so customers explore your brand and follow its progress over time.",
    icon: QrCode,
  },
];

const JAR_STORY_CARDS = [
  {
    id: "hive",
    badge: "Programme update",
    title: "A hive in Kibwezi",
    body: "Meet the colonies your purchase supports, on the dryland orchards where your ingredients grow.",
    meta: "Hive KIB-042 • 35.1°C Brood Healthy",
  },
  {
    id: "beekeeper",
    badge: "Field story",
    title: "Meet the beekeeper",
    body: "Local Makueni beekeepers care for the hives, protect the 50/50 bee reserve, and share what happens in the field.",
    meta: "Kalakalya Cooperative • 14 Beekeepers",
  },
  {
    id: "bloom",
    badge: "Field milestone",
    title: "Bloom season",
    body: "Citrus and mango blossoms are open: the bees are busy pollinating across partner farms.",
    meta: "105+ Contracted Acres • Peak Foraging",
  },
  {
    id: "harvest",
    badge: "Harvest update",
    title: "Harvest day",
    body: "From comb to sealed jar: cold-spun below 35°C, moisture-verified (<18%), and QR-serialized at Kibwezi Center.",
    meta: "Batch MKN-2026-08 • 100% Traceable",
  },
];

const ACTIVATION_STEPS = [
  {
    step: "01",
    title: "Define the opportunity",
    description:
      "Start with your audience, brand positioning, and product innovation or consumer engagement goals.",
    icon: Compass,
  },
  {
    step: "02",
    title: "Build the field foundation",
    description:
      "Design the beekeeping programme with local BeeYield teams, clear responsibilities, and seasonal delivery plans.",
    icon: Layers,
  },
  {
    step: "03",
    title: "Develop the product and story",
    description:
      "Align honey specifications, supply potential, field content, and QR-linked consumer touchpoints.",
    icon: Sparkles,
  },
  {
    step: "04",
    title: "Launch & sustain engagement",
    description:
      "Bring the programme into your retail and digital channels with agreed field updates and impact indicators.",
    icon: Radio,
  },
];

const READY_CONTENT = [
  {
    title: "A hive in Kibwezi",
    meta: "Video · 0:45",
    icon: Film,
  },
  {
    title: "Meet the beekeeper",
    meta: "Portrait · 6 photos",
    icon: Camera,
  },
  {
    title: "Harvest day",
    meta: "Article · QR page",
    icon: FileText,
  },
];

const CAMPAIGN_ACTIVITIES = [
  { title: "Honey harvest recorded", detail: "Kibwezi Apiary 3 · 12 Oct" },
  { title: "Field shoot completed", detail: "Makueni beekeeper portraits · 8 Oct" },
  { title: "Colony inspection & Apisense check", detail: "Kalakalya Apiary 6 · 5 Oct" },
];

const CAMPAIGN_MILESTONES = [
  { label: "Hives sponsored", pct: 90 },
  { label: "Stories planned", pct: 64 },
  { label: "Honey batch", pct: 45 },
];

const OTHER_AMBITIONS = [
  {
    code: "01 · Procurement",
    title: "Build stronger supply at origin.",
    description:
      "Support supplier productivity, programme traceability, and resilience on the farms you already source from.",
    to: "/media#how-we-do-it",
    icon: ShieldCheck,
  },
  {
    code: "02 · Sustainability",
    title: "Invest in lasting impact.",
    description:
      "Support living income through beekeeping training, 50/50 ethical harvesting, and income diversification programmes.",
    to: "/impact",
    icon: HeartHandshake,
  },
  {
    code: "04 · Large Growers",
    title: "Optimize your pollination.",
    description:
      "Increase crop yield with managed, connected hives. Track bloom, colony strength, and coverage in BeeYield Cloud.",
    to: "/precision-pollination",
    icon: Sprout,
  },
];

export const HoneyBrandPartnerSection: React.FC = () => {
  const [selectedStoryId, setSelectedStoryId] = useState<string>("hive");

  return (
    <div id="honey-partner-program" className="scroll-mt-20 overflow-x-clip">
      {/* 1. Partner Program Hero + Bloom -> Hive -> Jar Chain */}
      <section className="pt-8 sm:pt-16 pb-14 sm:pb-24 bg-[#FFF9F0]">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-12 sm:mb-14">
            <div className="lg:col-span-8 space-y-4 min-w-0">
              <Badge className="bg-beeyield-green/10 text-beeyield-green border border-beeyield-green/20 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
                BeeYield Honey Brand Partner Program
              </Badge>
              <h2 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-neutral-900 leading-[1.08]">
                Bring fresh energy to your brand.{" "}
                <span className="text-beeyield-green">
                  Build connections through bees.
                </span>
              </h2>
              <p className="text-base sm:text-lg text-neutral-700 font-normal max-w-2xl leading-relaxed">
                Product innovation, clear storytelling, and consumer experiences
                rooted in the field. BeeYield helps food brands, hospitality groups,
                and retailers turn beekeeping into a platform for branded hive
                programmes, premium Kenyan honey products, and interactive origin
                stories.
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col gap-3 w-full">
              <Button
                asChild
                size="lg"
                className="w-full justify-center bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
              >
                <Link to="/contact?topic=honey-partner">
                  <span>Partner with BeeYield</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                className="w-full justify-center border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green font-bold"
                onClick={() =>
                  document
                    .getElementById("scan-the-jar")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>Scan the jar</span>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full justify-center border-amber-300 bg-amber-50/80 text-amber-950 hover:bg-amber-100 font-bold"
              >
                <Link to="/shop">
                  <span>Shop Raw Honey</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </Button>
            </div>
          </div>

          {/* 01 Bloom -> 02 Hive -> 03 Jar + Taste / Explore / Return */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                From flowering landscapes to exceptional honey
              </p>
              <p className="text-xs font-semibold text-neutral-600">
                One programme · New ways to connect
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {ORIGIN_CHAIN.map((item) => (
                <div
                  key={item.step}
                  className="rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6 shadow-sm flex flex-col justify-between space-y-5 min-w-0"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xl font-bold text-beeyield-green">
                        {item.step}
                      </span>
                      <Badge
                        variant="outline"
                        className="border-beeyield-green/30 text-beeyield-green bg-beeyield-green/5 text-xs font-bold"
                      >
                        {item.tag}
                      </Badge>
                    </div>
                    <h3 className="text-xl font-bold text-neutral-900">
                      {item.title}
                    </h3>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {item.detail}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-neutral-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-900">
                      {item.verbTitle}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-950 text-[11px] font-bold">
                      {item.verb}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. What We Can Build Together (4 Partner Pillars) */}
      <section className="py-14 sm:py-20 bg-white border-t border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                Your Programme
              </p>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                What we can build together
              </h2>
              <p className="text-base text-neutral-700 font-normal mt-3 leading-relaxed">
                We combine local Kenyan beekeeping expertise, field delivery, and
                BeeYield IoT technology to build the real programme behind your brand
                campaign.
              </p>
            </div>
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green font-bold"
              onClick={() =>
                document
                  .getElementById("scan-the-jar")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              See it on a jar
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {PROGRAMME_OFFERINGS.map((item) => {
              const Icon = item.icon;
              return (
                <Card
                  key={item.num}
                  className="bg-[#FFF9F0]/60 border-neutral-200 rounded-3xl shadow-sm hover:border-beeyield-green transition-colors min-w-0"
                >
                  <CardContent className="p-5 sm:p-7 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-2xl font-bold text-beeyield-green">
                        {item.num}
                      </span>
                      <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 text-beeyield-green flex items-center justify-center shadow-xs">
                        <Icon className="w-5 h-5" />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xl font-bold text-neutral-900">
                        {item.title}
                      </h3>
                      <p className="text-sm font-semibold text-beeyield-green">
                        {item.subtitle}
                      </p>
                    </div>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {item.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Connected Consumer Experiences: Interactive "Scan the Jar" Preview */}
      <section
        id="scan-the-jar"
        className="scroll-mt-24 py-14 sm:py-20 bg-[#FFF9F0] border-t border-neutral-200"
      >
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center">
            {/* Left: Co-branded Jar Label Mockup + Copy */}
            <div className="lg:col-span-5 space-y-6 min-w-0">
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                  Connected Consumer Experiences
                </p>
                <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900 leading-tight">
                  A story they can taste, scan and follow
                </h2>
                <p className="text-sm sm:text-base text-neutral-700 font-normal leading-relaxed">
                  Connect packaging and campaigns to QR-linked stories, live
                  programme updates, and selected field telemetry. Give customers a
                  reason to explore your brand and return as the season unfolds.
                </p>
              </div>

              {/* Co-Branded Jar Label Card */}
              <div className="rounded-3xl border-2 border-amber-300/80 bg-white p-5 sm:p-6 shadow-md space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-amber-800">
                      Your Brand × BeeYield
                    </p>
                    <h3 className="text-lg sm:text-xl font-bold text-neutral-900 mt-0.5">
                      Citrus &amp; Acacia Blossom Honey
                    </h3>
                    <p className="text-xs sm:text-sm text-neutral-600 mt-0.5">
                      From a Makueni sourcing region you can follow
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#F9F7F2] border border-amber-200/70 text-neutral-900 shrink-0 shadow-xs">
                    <QrCode className="w-8 h-8" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-3 border-t border-neutral-100">
                  <span className="font-mono text-neutral-700">
                    Batch KIB-042 · Raw &lt;35°C
                  </span>
                  <span className="font-bold text-beeyield-green">
                    Scan to meet the hive
                  </span>
                </div>
              </div>

              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
              >
                <Link to="/contact?topic=honey-partner">
                  <span>Honey Brand Partnership Inquiry</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </Button>
            </div>

            {/* Right: Interactive Mobile Origin Story Preview */}
            <div className="lg:col-span-7 min-w-0">
              <div className="mx-auto max-w-md rounded-[2rem] border-[6px] border-neutral-200 bg-white shadow-xl overflow-hidden">
                {/* Phone Status Bar */}
                <div className="bg-[#F9F7F2] border-b border-neutral-200 text-neutral-800 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2 text-xs font-mono">
                  <span>9:41</span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-beeyield-green">
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    <span>Origin story · Scanned from jar</span>
                  </span>
                </div>

                {/* Story Feed */}
                <div className="p-4 sm:p-5 space-y-3 bg-[#FAFAF8]">
                  {JAR_STORY_CARDS.map((card) => {
                    const active = selectedStoryId === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setSelectedStoryId(card.id)}
                        className={cn(
                          "w-full text-left rounded-2xl border p-4 transition-all space-y-1.5",
                          active
                            ? "border-beeyield-green bg-white shadow-sm ring-1 ring-beeyield-green/30"
                            : "border-neutral-200 bg-white/80 hover:bg-white"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-beeyield-green">
                            {card.badge}
                          </span>
                          <span className="text-[11px] font-mono text-neutral-600">
                            {card.meta}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-neutral-900">
                          {card.title}
                        </p>
                        <p className="text-xs sm:text-[13px] text-neutral-700 leading-relaxed">
                          {card.body}
                        </p>
                      </button>
                    );
                  })}

                  <Button
                    asChild
                    size="default"
                    className="mt-2 w-full bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
                  >
                    <Link to="/traceability">
                      <span>HoneyTrace QR Batch Programme</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </Link>
                  </Button>
                </div>
              </div>
              <p className="text-center text-xs text-neutral-600 mt-3">
                Illustrative example · Real consumer stories come directly from your
                programme’s verified field updates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. How We Work: 4 Steps from Brand Ambition to Activation */}
      <section className="py-14 sm:py-20 bg-white border-t border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="max-w-2xl mb-10 sm:mb-12">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              How We Work
            </p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">
              From brand ambition to activation
            </h2>
            <p className="text-base text-neutral-700 font-normal mt-2 leading-relaxed">
              Four steps, from your first idea to a honey programme your customers
              can taste, scan, and follow.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {ACTIVATION_STEPS.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.step}
                  className="rounded-2xl border border-neutral-200 bg-[#FFF9F0]/50 p-5 sm:p-6 space-y-3 min-w-0"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-2xl font-bold text-beeyield-green">
                      {s.step}
                    </span>
                    <Icon className="w-5 h-5 text-beeyield-green" />
                  </div>
                  <h3 className="text-lg font-bold text-neutral-900">{s.title}</h3>
                  <p className="text-sm text-neutral-700 font-normal leading-relaxed">
                    {s.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Why BeeYield + Live Honey Programme Campaign Dashboard */}
      <section className="py-14 sm:py-20 bg-[#FAFAF8] border-t border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Why BeeYield */}
            <div className="lg:col-span-5 space-y-6 min-w-0">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                  Why BeeYield
                </p>
                <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900 leading-tight">
                  We build the programme behind your story.
                </h2>
                <p className="text-sm font-semibold text-neutral-700">
                  Real programmes. Traceable origins. Evidence-backed stories.
                </p>
              </div>

              <div className="space-y-3">
                {[
                  {
                    title: "Local expertise",
                    desc: "Kenyan beekeepers delivering your programme on the ground across Makueni & Kibwezi.",
                  },
                  {
                    title: "Connected technology",
                    desc: "Apisense in-hive sensors, PLIP scales, and BeeYield Cloud telemetry bringing consumers closer to origin.",
                  },
                  {
                    title: "One partner",
                    desc: "Connecting marketing, sourcing, and sustainability from field setup to retail launch and beyond.",
                  },
                ].map((pt) => (
                  <div
                    key={pt.title}
                    className="rounded-2xl border border-neutral-200 bg-white p-4 flex items-start gap-3"
                  >
                    <CheckCircle2 className="w-5 h-5 text-beeyield-green shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-neutral-900">
                        {pt.title}
                      </p>
                      <p className="text-sm text-neutral-700 mt-0.5 leading-relaxed">
                        {pt.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
              >
                <Link to="/contact?topic=honey-partner">
                  <span>Discuss your honey project</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </Button>
            </div>

            {/* Right: Illustrative Honey Programme · Brand Campaign Snapshot */}
            <div className="lg:col-span-7 rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6 md:p-8 shadow-sm space-y-6 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-neutral-200">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                    Honey Programme · Brand Campaign
                  </p>
                  <p className="text-sm font-semibold text-neutral-700 mt-0.5">
                    Makueni Sourcing Region · Season 1
                  </p>
                </div>
                <Badge className="bg-emerald-600 text-white border-none px-3 py-1 text-xs font-bold shrink-0">
                  Live
                </Badge>
              </div>

              <div className="grid grid-cols-1 min-[380px]:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-3.5 sm:p-4">
                  <p className="text-2xl font-bold text-neutral-900">8</p>
                  <p className="text-xs text-neutral-600 font-semibold">Apiaries</p>
                </div>
                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-3.5 sm:p-4">
                  <p className="text-2xl font-bold text-neutral-900">14</p>
                  <p className="text-xs text-neutral-600 font-semibold">Beekeepers</p>
                </div>
                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-3.5 sm:p-4">
                  <p className="text-2xl font-bold text-neutral-900">36</p>
                  <p className="text-xs text-neutral-600 font-semibold">
                    Field stories published
                  </p>
                </div>
              </div>

              {/* Ready Channel Content */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Story content ready for your channels
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {READY_CONTENT.map((c) => {
                    const Icon = c.icon;
                    return (
                      <div
                        key={c.title}
                        className="rounded-xl border border-neutral-200 bg-[#FAFAF8] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <Icon className="w-4 h-4 text-beeyield-green" />
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            Ready
                          </span>
                        </div>
                        <p className="text-xs font-bold text-neutral-900">
                          {c.title}
                        </p>
                        <p className="text-[11px] text-neutral-600">{c.meta}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Activities */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
                  Recent Activities
                </p>
                {CAMPAIGN_ACTIVITIES.map((act) => (
                  <div
                    key={act.title}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 rounded-xl border border-neutral-200 bg-[#FAFAF8] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-bold text-neutral-900">{act.title}</span>
                    <span className="text-neutral-600 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-beeyield-green" />
                      <span>{act.detail}</span>
                    </span>
                  </div>
                ))}
              </div>

              {/* Campaign Milestones */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                {CAMPAIGN_MILESTONES.map((m) => (
                  <div key={m.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-neutral-700">{m.label}</span>
                      <span className="font-mono text-beeyield-green">{m.pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-neutral-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-beeyield-green"
                        style={{ width: `${m.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-neutral-500 border-t border-neutral-200 pt-3">
                Illustrative programme view and data.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Other Ambitions + Partner Program CTA */}
      <section className="py-14 sm:py-20 bg-white border-t border-neutral-200">
        <div className="container mx-auto px-4 sm:px-6 max-w-6xl space-y-10 sm:space-y-12">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              Four Ambitions. One Field Partner.
            </p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">
              What else do you want to grow?
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {OTHER_AMBITIONS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.code}
                  to={item.to}
                  className="group rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-5 sm:p-6 flex flex-col justify-between space-y-4 hover:border-beeyield-green hover:bg-white transition-all min-w-0"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                        {item.code}
                      </span>
                      <Icon className="w-4 h-4 text-beeyield-green" />
                    </div>
                    <h3 className="text-lg font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-sm text-neutral-700 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green">
                    <span>View programme</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </Link>
              );
            })}
          </div>

          <div className="rounded-3xl bg-[#F9F7F2] border border-amber-200/70 text-neutral-900 p-6 sm:p-8 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-xs">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                Let’s Talk
              </p>
              <h3 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900">
                Give your customers a new way to connect with your brand.
              </h3>
              <p className="text-sm sm:text-base text-neutral-700 font-normal leading-relaxed">
                Tell us your audience, sourcing regions, and next honey innovation or
                campaign goal. Together, we will plan how BeeYield bees can bring it
                to life.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto shrink-0">
              <Button
                asChild
                size="lg"
                className="w-full sm:w-auto sm:min-w-[200px] bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold"
              >
                <Link to="/contact?topic=honey-partner">
                  <span>Start a honey project</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full sm:w-auto sm:min-w-[200px] border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green font-bold"
              >
                <Link to="/media#how-we-do-it">Pollination &amp; Honey Solutions</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
