import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  HeartHandshake,
  Layers,
  MapPin,
  Radio,
  ShieldCheck,
  Sparkles,
  Sprout,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type FieldActivityTab = "farms" | "installs" | "visits";

const PROGRAMME_PILLARS = [
  {
    title: "Supplier Productivity",
    description:
      "More production from the farms and sourcing origins you already buy from — backed by managed pollination.",
    icon: TrendingUp,
  },
  {
    title: "Programme Traceability",
    description:
      "Farm, QR-tagged hive, and harvest records linked cleanly to your sourcing programme in BeeYield Cloud.",
    icon: ShieldCheck,
  },
  {
    title: "Sourcing Resilience",
    description:
      "Stronger resilience against dryland heat, erratic rainfall, and climate pressure where production begins.",
    icon: Sprout,
  },
];

const HOW_WE_WORK_STEPS = [
  {
    step: "01",
    phase: "Sourcing Strategy",
    title: "Assess & Plan",
    summary:
      "Identify priority sourcing clusters, assess crop and farm conditions, and define the pollination strategy, delivery responsibilities, and measurement approach.",
    deliverables: [
      "Crop & bloom window mapping (mango, citrus, sunflower, horticulture)",
      "Calibrated hives-per-acre density & placement plan",
      "Agreed baseline metrics & traceability scope",
    ],
    icon: Compass,
  },
  {
    step: "02",
    phase: "Field Execution",
    title: "Deploy & Manage",
    summary:
      "Local BeeYield beekeepers coordinate hive installation, windbreak placement, and ongoing colony care with partner farmers and cooperative delivery leads.",
    deliverables: [
      "QR-serialized Langstroth & KTBH hive installation",
      "Timed arrival at 10–15% flowering for peak visitation",
      "Spray-free bloom coordination & farmer training",
    ],
    icon: Layers,
  },
  {
    step: "03",
    phase: "Field Execution",
    title: "Monitor & Act",
    summary:
      "Combine selected connected hives (Apisense in-hive sensors & PLIP scales), BeeYield Cloud, BeeVision & Ceba AI, and on-site observations to follow colony condition and prioritise field actions.",
    deliverables: [
      "24/7 brood temperature, acoustic & nectar-weight telemetry",
      "Estimated pollination coverage & colony strength tracking",
      "Early intervention for heat stress, pests, or swarming",
    ],
    icon: Radio,
  },
  {
    step: "04",
    phase: "Sourcing Strategy",
    title: "Measure & Improve",
    summary:
      "Where included, assess yield, fruit quality, and farmer economics against an agreed baseline or comparison. Use the findings to refine the programme and guide expansion.",
    deliverables: [
      "Season-end yield & fruit-set lift review (9–18% observed in Makueni)",
      "Dual-income farmer economics & 50/50 ethical honey records",
      "Next-season scaling roadmap across adjacent farm clusters",
    ],
    icon: BarChart3,
  },
];

const FIELD_ACTIVITIES: Record<
  FieldActivityTab,
  { title: string; location: string; date: string; tag: string }[]
> = {
  farms: [
    {
      title: "Orchard bloom readiness check",
      location: "Kalakalya Supplier Farm 12",
      date: "12 Oct",
      tag: "Mango block",
    },
    {
      title: "Cooperative grower alignment",
      location: "Mbuinzau Cooperative Group 3",
      date: "9 Oct",
      tag: "32 farmers",
    },
    {
      title: "Spray-free window confirmation",
      location: "Kiunduani Citrus Farm 7",
      date: "6 Oct",
      tag: "Citrus row",
    },
  ],
  installs: [
    {
      title: "Hive installation (16 colonies)",
      location: "Kalakalya Supplier Farm 12",
      date: "12 Oct",
      tag: "KIB-141–156",
    },
    {
      title: "Apisense VitalSensor mounting",
      location: "Kibwezi Orchard Yard 4",
      date: "9 Oct",
      tag: "In-hive IoT",
    },
    {
      title: "PLIP under-hive scale calibration",
      location: "Ndeini Partner Farm 9",
      date: "5 Oct",
      tag: "0.1 kg scale",
    },
  ],
  visits: [
    {
      title: "Field visit & colony strength audit",
      location: "Mbuinzau Cooperative Group 3",
      date: "9 Oct",
      tag: "Brood check",
    },
    {
      title: "Colony inspection & BeeVision scan",
      location: "Kibwezi Supplier Farm 7",
      date: "6 Oct",
      tag: "Varroa ILE",
    },
    {
      title: "Dryland water & shade verification",
      location: "Kaunguni Supplier Farm 15",
      date: "3 Oct",
      tag: "Resilience",
    },
  ],
};

const PROGRAMME_MILESTONES = [
  { label: "Farms enrolled", pct: 88 },
  { label: "Hives deployed", pct: 72 },
  { label: "Yield baseline", pct: 40 },
];

const BEEBOARD_BULLETS = [
  "Participating farms, supplier clusters, and programme locations.",
  "Hive deployment, field visits, and seasonal delivery milestones.",
  "Monitoring information from selected connected Apisense & PLIP colonies.",
  "Agreed yield, quality, and farmer-income measurements.",
  "Progress against programme objectives and exportable ESG traceability logs.",
];

const FOUR_AMBITIONS = [
  {
    code: "01 · Procurement",
    title: "Build stronger supply at origin.",
    description:
      "Support supplier productivity, strengthen farm-to-hive traceability, and protect your existing sourcing regions against climate volatility.",
    to: "/pollination-request",
    icon: ShieldCheck,
  },
  {
    code: "02 · Sustainability",
    title: "Invest in lasting impact.",
    description:
      "Support living income through beekeeping training, 50/50 ethical honey reserve standards, and dryland income diversification programmes.",
    to: "/impact",
    icon: HeartHandshake,
  },
  {
    code: "03 · Marketing",
    title: "Build connections through bees.",
    description:
      "Create premium QR-traceable honey products, verified Makueni bee stories, and transparent consumer experiences rooted in your sourcing regions.",
    to: "/traceability",
    icon: Sparkles,
  },
  {
    code: "04 · Large Growers",
    title: "Optimize your pollination.",
    description:
      "Increase crop yield with managed, connected hives. Track bloom timing, colony strength, and pollination coverage directly in BeeYield Cloud.",
    to: "/precision-pollination",
    icon: Sprout,
  },
];

export const HowWeDoItSection: React.FC = () => {
  const [activeFieldTab, setActiveFieldTab] = useState<FieldActivityTab>("farms");

  return (
    <div id="how-we-do-it" className="scroll-mt-20">
      {/* 1. Origin Challenge & Three Sourcing Programme Pillars */}
      <section className="py-16 md:py-20 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-12">
            <div className="lg:col-span-7 space-y-3">
              <Badge
                variant="outline"
                className="px-3.5 py-1 rounded-full text-beeyield-green border-beeyield-green/30 bg-white font-bold uppercase tracking-wider text-xs"
              >
                How We Do It • Origin Resilience
              </Badge>
              <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900 leading-[1.1]">
                Rising costs &amp; climate pressure.{" "}
                <span className="text-beeyield-green">
                  Build stronger supply at origin.
                </span>
              </h2>
              <p className="text-base md:text-lg text-neutral-600 font-normal leading-relaxed">
                Securing supply takes more than negotiating the next contract.
                BeeYield helps food brands, traders, and commercial growers invest in
                the productivity of existing suppliers by connecting sourcing
                priorities with practical pollination action on farms.
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
              <Button
                asChild
                className="rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold px-5"
              >
                <Link to="/pollination-request">
                  <span>Discuss your sourcing priorities</span>
                  <ArrowRight className="w-4 h-4 ml-1.5" />
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-2xl border-neutral-300 bg-white text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green font-bold px-5"
                onClick={() =>
                  document
                    .getElementById("execution-route")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                Follow the route ↓
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PROGRAMME_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card
                  key={pillar.title}
                  className="bg-white border-neutral-200 rounded-2xl shadow-sm"
                >
                  <CardContent className="p-6 space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-neutral-900">
                      {pillar.title}
                    </h3>
                    <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                      {pillar.description}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. 4-Step Route: From Sourcing Strategy to Field Execution */}
      <section
        id="execution-route"
        className="scroll-mt-24 py-16 md:py-20 bg-white border-b border-neutral-200"
      >
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
                How We Work
              </p>
              <h2 className="text-3xl lg:text-5xl font-bold tracking-tight text-neutral-900">
                From sourcing strategy to field execution
              </h2>
              <p className="text-base md:text-lg text-neutral-600 font-normal mt-3 leading-relaxed">
                We assess the opportunity, deliver the programme on the ground, and
                agree upfront how biological and commercial results will be measured.
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="px-3 py-1.5 rounded-full bg-beeyield-green/10 text-beeyield-green">
                Sourcing Strategy (01, 04)
              </span>
              <span className="px-3 py-1.5 rounded-full bg-amber-100 text-amber-900">
                Field Execution (02, 03)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {HOW_WE_WORK_STEPS.map((item) => {
              const Icon = item.icon;
              const isField = item.phase === "Field Execution";
              return (
                <div
                  key={item.step}
                  className="rounded-3xl border border-neutral-200 bg-[#FAFAF8] p-6 flex flex-col justify-between space-y-5 hover:border-beeyield-green transition-colors"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-2xl font-bold text-beeyield-green">
                        {item.step}
                      </span>
                      <span
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[11px] font-bold",
                          isField
                            ? "bg-amber-100 text-amber-900"
                            : "bg-beeyield-green/10 text-beeyield-green"
                        )}
                      >
                        {item.phase}
                      </span>
                    </div>

                    <div className="w-10 h-10 rounded-xl bg-white border border-neutral-200 text-beeyield-green flex items-center justify-center shadow-xs">
                      <Icon className="w-5 h-5" />
                    </div>

                    <div>
                      <h3 className="text-xl font-bold text-neutral-900">
                        {item.title}
                      </h3>
                      <p className="text-sm text-neutral-600 font-normal mt-2 leading-relaxed">
                        {item.summary}
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-2 pt-4 border-t border-neutral-200">
                    {item.deliverables.map((d) => (
                      <li
                        key={d}
                        className="text-xs text-neutral-700 font-normal flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-beeyield-green shrink-0 mt-0.5" />
                        <span>{d}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. In the Field + BeeYield Cloud Client Programme View */}
      <section className="py-16 md:py-20 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: Interactive Illustrative Programme Snapshot */}
            <div className="lg:col-span-7 rounded-3xl border border-neutral-200 bg-white p-6 md:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-neutral-200">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                    In the Field • Practical Action on Farms
                  </p>
                  <h3 className="text-xl md:text-2xl font-bold text-neutral-900 mt-1">
                    Sourcing Programme · Makueni Mango &amp; Citrus Origin
                  </h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Supplier cluster · Year 2
                  </p>
                </div>
                <Badge className="bg-emerald-600 text-white border-none px-3 py-1 text-xs font-bold">
                  On track
                </Badge>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-4">
                  <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                    48
                  </p>
                  <p className="text-xs font-semibold text-neutral-600 mt-0.5">
                    Participating farms
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-4">
                  <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                    140+
                  </p>
                  <p className="text-xs font-semibold text-neutral-600 mt-0.5">
                    QR-tracked hives
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-4">
                  <p className="text-2xl md:text-3xl font-bold text-neutral-900">
                    132
                  </p>
                  <p className="text-xs font-semibold text-neutral-600 mt-0.5">
                    Field visits / quarter
                  </p>
                </div>
              </div>

              {/* Filterable Recent Field Activities */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                    Recent Field Activities
                  </p>
                  <div className="inline-flex rounded-xl border border-neutral-200 bg-[#FAFAF8] p-1 text-xs font-bold">
                    {(
                      [
                        { id: "farms", label: "Supplier farms" },
                        { id: "installs", label: "Hive installs" },
                        { id: "visits", label: "Field visits" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveFieldTab(tab.id)}
                        className={cn(
                          "px-2.5 py-1 rounded-lg transition-colors",
                          activeFieldTab === tab.id
                            ? "bg-beeyield-green text-white"
                            : "text-neutral-600 hover:text-neutral-900"
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  {FIELD_ACTIVITIES[activeFieldTab].map((act) => (
                    <div
                      key={`${act.title}-${act.location}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-[#FAFAF8] px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-neutral-900 truncate">
                          {act.title}
                        </p>
                        <p className="text-xs text-neutral-600 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-beeyield-green shrink-0" />
                          <span className="truncate">{act.location}</span>
                          <span>·</span>
                          <span>{act.date}</span>
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="shrink-0 bg-white text-beeyield-green border-beeyield-green/30 text-[11px] font-bold"
                      >
                        {act.tag}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>

              {/* Programme Milestones */}
              <div className="space-y-3 pt-2">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Programme Milestones
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {PROGRAMME_MILESTONES.map((m) => (
                    <div key={m.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-neutral-700">{m.label}</span>
                        <span className="font-mono text-beeyield-green">
                          {m.pct}%
                        </span>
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
              </div>

              <p className="text-[11px] text-neutral-500 border-t border-neutral-200 pt-3">
                Illustrative programme view and data. Exact traceability scope is
                agreed for each project, including which farm, hive, and harvest
                records are linked.
              </p>
            </div>

            {/* Right: Client Programme · BeeYield Cloud */}
            <div className="lg:col-span-5 rounded-3xl border border-neutral-200 bg-white p-6 md:p-8 shadow-sm space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" />
                  Client Programme • BeeYield Cloud
                </p>
                <h3 className="text-2xl md:text-3xl font-bold text-neutral-900 leading-tight">
                  Follow your investment from sourcing region to farm
                </h3>
                <p className="text-sm text-neutral-600 font-normal leading-relaxed">
                  Programme delivery, QR traceability records, and measured colony
                  results unified in one client dashboard view:
                </p>
              </div>

              <ul className="space-y-3">
                {BEEBOARD_BULLETS.map((point) => (
                  <li
                    key={point}
                    className="text-sm text-neutral-700 font-normal flex items-start gap-2.5"
                  >
                    <ClipboardCheck className="w-4 h-4 text-beeyield-green shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-4 border-t border-neutral-200 space-y-3">
                <Button
                  asChild
                  className="w-full rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold py-5"
                >
                  <Link to="/pollination-request">
                    <span>Request a guided demo</span>
                    <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="w-full rounded-2xl border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green font-bold"
                >
                  <Link to="/beeyield-dashboard">
                    <span>Explore BeeYield Cloud Dashboard</span>
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Four Ambitions. One Field Partner. + Strategic Region CTA */}
      <section className="py-16 md:py-20 bg-white border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl space-y-12">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-2">
              Four Ambitions. One Field Partner.
            </p>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-neutral-900">
              What else do you want to grow?
            </h2>
            <p className="text-base text-neutral-600 font-normal mt-2 leading-relaxed">
              Start with your business priority. We build the right beekeeping and
              pollination programme around it.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {FOUR_AMBITIONS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.code}
                  to={item.to}
                  className="group rounded-2xl border border-neutral-200 bg-[#FAFAF8] p-6 flex flex-col justify-between space-y-4 hover:border-beeyield-green hover:bg-white transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green">
                        {item.code}
                      </span>
                      <Icon className="w-4 h-4 text-beeyield-green" />
                    </div>
                    <h3 className="text-lg font-bold text-neutral-900 group-hover:text-beeyield-green transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-beeyield-green pt-1">
                    <span>Explore</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Final Strategic Sourcing CTA */}
          <div className="rounded-3xl bg-beeyield-green text-white p-8 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-yellow">
                Let&apos;s Talk
              </p>
              <h3 className="text-2xl md:text-3xl font-bold tracking-tight">
                Start with a strategic sourcing region
              </h3>
              <p className="text-sm md:text-base text-white/90 font-normal leading-relaxed">
                Tell us where you source, which suppliers you want to support, and
                the production challenges you face. Together, we&apos;ll assess the
                opportunity, define a programme, and establish the evidence needed to
                evaluate its value.
              </p>
            </div>
            <Button
              asChild
              size="lg"
              className="rounded-2xl bg-beeyield-yellow hover:bg-beeyield-yellow/90 text-neutral-950 font-bold px-6 shrink-0"
            >
              <Link to="/pollination-request">
                <span>Build your sourcing resilience programme</span>
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
};
