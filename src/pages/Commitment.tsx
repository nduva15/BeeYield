import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Wheat,
  TreePine,
  Heart,
  Users,
  Droplets,
  Zap,
  Building,
  Globe,
  Sprout,
  Trees,
  Flower2,
  Radio,
  Bug,
  MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { Card, CardContent } from "@/components/ui/card";
import { QuickLink as Link } from "@/components/QuickLink";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { beeyieldService } from "@/services/beeyieldService";

// Robust icon component with SVG fallback to guarantee zero ReferenceError
const MapPinIcon = ({ className = "w-3.5 h-3.5" }: { className?: string }) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
};

const CommitmentPage = () => {
  const [liveStats, setLiveStats] = useState<{ hive_count?: number } | null>(null);

  useEffect(() => {
    beeyieldService
      .getImpactStats()
      .then((data) => {
        if (data) setLiveStats(data);
      })
      .catch(() => {});
  }, []);

  const hiveCount = liveStats?.hive_count ? `${liveStats.hive_count}+` : "184+";

  const verifiedMetrics = [
    { value: hiveCount, label: "Managed Hives", sub: "Active colonies in Kibwezi", icon: Bug },
    { value: "22", label: "Live IoT Nodes", sub: "20 Apisense + solar gateways", icon: Radio },
    { value: "105+", label: "Acres Pollinated", sub: "Makueni County, 7 crops", icon: MapPin },
    { value: "2.4M+", label: "Bees Protected", sub: "100% chemical-free", icon: Heart },
    { value: "2,500+", label: "Trees Planted", sub: "Toward 45,000 target", icon: Sprout },
    { value: "3.0t", label: "CO₂ Offset", sub: "Sequestered to date", icon: TreePine },
  ];

  const sdgs = [
    {
      number: 1,
      title: "No Poverty",
      description:
        "We provide hands-on training and a sustainable platform for smallholder farmers and rural youth to earn reliable income through modern beekeeping, colony health management, and verified pollination services.",
      impact: "50+ local farmers trained & 40+ partner beekeepers enrolled in modern disease prevention",
      color: "from-amber-500 to-beeyield-orange",
      icon: Users,
    },
    {
      number: 2,
      title: "Zero Hunger",
      description:
        "Over 75% of leading food crops rely on insect pollination. Our precision pollination deployments boost fruit set and harvest consistency for commercial and smallholder farms across Kenya.",
      impact:
        "105+ verified acres pollinated in Makueni County across 7 crops (mango, oranges, citrus, maize, vegetables, beans & sunflower) with 9–18% observed yield lift",
      color: "from-amber-500 to-amber-600",
      icon: Wheat,
    },
    {
      number: 6,
      title: "Clean Water & Sanitation",
      description:
        "Restoring indigenous dryland flora sinks deep taproots across degraded semi-arid catchments, recharging groundwater aquifers and building drought resilience around Kibwezi apiaries.",
      impact: "2,500+ native trees planted (Phase 1 of 45,000) stabilizing catchment soils & aquifers",
      color: "from-teal-500 to-teal-600",
      icon: Droplets,
    },
    {
      number: 7,
      title: "Affordable & Clean Energy",
      description:
        "Our field telemetry runs on off-grid solar LTE gateways and low-power biocompatible in-hive probes, bringing continuous precision beekeeping to rural farms with zero grid draw.",
      impact: "22 live solar-powered IoT telemetry nodes deployed (including 20 Apisense devices active since June 2026)",
      color: "from-beeyield-gold-dark to-amber-500",
      icon: Zap,
    },
    {
      number: 8,
      title: "Decent Work & Economic Growth",
      description:
        "We create dignified rural livelihoods with fair compensation, direct traceable honey markets, and inclusive leadership across our engineering and field operations.",
      impact: "40+ partner beekeepers & youth supported with 66% women-led founding leadership",
      color: "from-amber-600 to-amber-700",
      icon: Building,
    },
    {
      number: 13,
      title: "Climate Action",
      description:
        "Through Project Panda Miti, chemical-free apiaries, and our 50/50 Anchor (reserving 50% of honey harvests for colony climate resilience), we sequester carbon and cool microclimates over hives.",
      impact: "3.0 tons CO₂ offset sequestered to date alongside 2,500+ indigenous trees & 100% chemical-free operations",
      color: "from-beeyield-green to-emerald-700",
      icon: Globe,
    },
    {
      number: 15,
      title: "Life on Land",
      description:
        "Confronting 21.3% average Sub-Saharan colony losses (27.2% single-season loss in Kenya, up to 42%–45% peak regional losses) with early acoustic & thermal diagnostics that protect both managed and wild pollinators.",
      impact: `${hiveCount} managed hives protecting 2.4M+ active bees with 100% chemical-free habitat care`,
      color: "from-emerald-600 to-teal-700",
      icon: TreePine,
    },
    {
      number: 17,
      title: "Partnerships for the Goals",
      description:
        "We combine global deep-tech hardware with East African field expertise to scale colony health surveillance and verified pollination across commercial orchards and smallholder communities.",
      impact: "Active field partnerships with Apisense (Poland — 20 live devices), Intelligent Hives (Poland) & Kenyan farmers",
      color: "from-beeyield-forest to-beeyield-green",
      icon: Heart,
    },
  ];

  return (
    <BeeYieldPageShell className="min-h-screen bg-background text-foreground font-sans selection:bg-primary/20 p-0">
      <SEO
        title="Our Commitment & UN SDGs | BeeYield"
        description="How BeeYield advances 8 UN Sustainable Development Goals with 184+ managed hives, 22 live IoT telemetry nodes, 105+ pollinated acres, 2,500+ indigenous trees planted, and 3.0 tons CO₂ offset."
        keywords="BeeYield commitment, UN SDGs, sustainable beekeeping Kenya, Project Panda Miti, precision pollination impact, Apisense, Makueni County"
        url="/commitment"
      />

      {/* Hero Header */}
      <section className="py-20 md:py-28 relative overflow-hidden border-b border-border/40">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 max-w-5xl relative z-10 text-center space-y-6">
          <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-500/20 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
            United Nations Sustainable Development Goals
          </Badge>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-neutral-900 tracking-tight leading-tight">
            Our Commitment <br />
            <span className="text-beeyield-green">To The Future</span>
          </h1>
          <p className="max-w-2xl mx-auto text-base sm:text-lg text-neutral-600 font-medium leading-relaxed">
            At BeeYield, our mission is anchored in verified field outcomes. Through 22 live IoT hive sensors, indigenous reforestation in Kibwezi, and precision pollination across 105+ acres, we actively advance 8 UN Sustainable Development Goals.
          </p>
        </div>
      </section>

      {/* Verified 2026 Data Snapshot */}
      <section className="py-12 bg-[#FBFAF6] border-b border-neutral-200/70">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5">
            {verifiedMetrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <div
                  key={metric.label}
                  className="bg-white rounded-2xl p-4 sm:p-5 border border-neutral-200/80 text-center shadow-xs"
                >
                  <div className="w-9 h-9 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center mx-auto mb-3">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-2xl font-black text-neutral-900 tracking-tight">
                    {metric.value}
                  </div>
                  <div className="text-xs font-bold text-neutral-800 mt-0.5">
                    {metric.label}
                  </div>
                  <div className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                    {metric.sub}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SDGs Grid */}
      <section className="py-20 bg-background">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center space-y-4 mb-14">
            <h2 className="text-3xl font-black md:text-4xl text-foreground">
              Advancing 8 UN Sustainable Development Goals
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-base">
              Every verified metric below aligns with our live 2026 Kibwezi and Makueni County field operations.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {sdgs.map((sdg) => {
              const Icon = sdg.icon;
              return (
                <Card key={sdg.number} className="overflow-hidden border border-border/60 hover:shadow-lg transition-all flex flex-col justify-between bg-card">
                  <div className={`h-2 bg-gradient-to-r ${sdg.color}`} />
                  <CardContent className="p-6 space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-2xl font-black text-foreground">SDG {sdg.number}</span>
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </div>
                      </div>
                      <h3 className="font-bold text-lg text-foreground leading-snug">{sdg.title}</h3>
                      <p className="text-xs text-muted-foreground leading-relaxed">{sdg.description}</p>
                    </div>
                    <div className="pt-3 border-t border-border/50">
                      <span className="text-[11px] font-bold text-beeyield-green block">
                        Verified 2026 Impact:
                      </span>
                      <p className="text-xs font-semibold text-foreground/90 mt-0.5 leading-relaxed">{sdg.impact}</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 relative overflow-hidden z-10 bg-secondary/10">
        <div className="container mx-auto px-4 relative">
          <div className="max-w-4xl mx-auto text-center bg-card rounded-[2.5rem] p-10 md:p-14 shadow-2xl border border-border/50 relative overflow-hidden">
            <h2 className="text-3xl md:text-5xl font-black mb-4 relative z-10 text-foreground">
              Join The <span className="text-beeyield-green">Movement</span>
            </h2>

            <p className="text-base sm:text-lg text-muted-foreground mb-8 max-w-2xl mx-auto relative z-10">
              Whether you're a farmer, hardware innovator, researcher, or sustainability partner—there's a place for you in protecting colonies and securing food systems.
            </p>

            <div className="flex flex-wrap justify-center gap-4 relative z-10">
              <Button size="lg" asChild className="h-12 px-8 rounded-full font-bold text-sm bg-beeyield-green hover:bg-emerald-700 text-white shadow-lg">
                <Link to="/partners">
                  Partner With Us <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" asChild className="h-12 px-8 rounded-full font-bold text-sm border-2 hover:bg-muted/50">
                <Link to="/esg">
                  View 2026 ESG Report
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          SDG 15 & PROJECT PANDA MITI: REFORESTATION & BEE POLLINATION
      ───────────────────────────────────────────────────────────── */}
      <section className="py-20 bg-emerald-50/50 text-neutral-900 relative overflow-hidden border-b border-emerald-100">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-emerald-500/10 via-transparent to-transparent pointer-events-none" />
        <div className="container mx-auto px-4 max-w-5xl relative z-10">
          <div className="rounded-3xl p-8 sm:p-12 bg-white border border-emerald-200 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Badge className="bg-emerald-500/20 text-emerald-800 border-emerald-500/30 px-4 py-1.5 font-bold text-xs uppercase tracking-widest">
                SDG 15: Life on Land • Floral Sanctum &amp; Aquifer Recovery
              </Badge>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 text-xs font-semibold">
                <MapPinIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span>Kibwezi Basin, Makueni County</span>
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-8 items-center mb-8">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-3xl sm:text-4xl font-black text-neutral-900 tracking-tight leading-tight">
                  Project Panda Miti:{" "}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 via-teal-600 to-amber-600">
                    45,000 Trees
                  </span>{" "}
                  for Kibwezi
                </h2>
                <p className="text-neutral-600 text-sm sm:text-base leading-relaxed">
                  Our flagship ecological restoration initiative restores degraded semi-arid landscapes by propagating 45,000 drought-resilient indigenous trees—including Acacia, Mukau, Moringa, and Baobab. With 2,500+ seedlings established in Phase 1 across 105+ revitalized acres, this reforestation recharges groundwater aquifers, cools microclimates over {hiveCount} colonies, and eliminates seasonal forage famine for African honeybees.
                </p>
                <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-emerald-900 text-xs sm:text-sm italic">
                  “Every seedling is nurtured by local youth beekeepers for ecosystem restoration to guarantee survival and perennial blossom.”
                </div>
              </div>

              <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-emerald-200 space-y-4 shadow-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Sprout className="w-4 h-4 text-emerald-600" /> Planting Progress
                  </span>
                  <Badge variant="outline" className="border-emerald-500/40 text-emerald-800 bg-emerald-500/10 font-bold text-[11px]">
                    2,500+ / 45,000 (5.6%)
                  </Badge>
                </div>

                <div className="h-3 w-full bg-neutral-200 rounded-full overflow-hidden p-0.5 border border-emerald-500/20">
                  <div className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 rounded-full w-[5.6%]" />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-[10px] sm:text-[11px] pt-2 border-t border-neutral-100">
                  <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <Trees className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
                    <span className="font-bold text-neutral-900 block">2,500+ Trees</span>
                    <span className="text-neutral-500 text-[9px]">3.0t CO₂ offset</span>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <Heart className="w-4 h-4 text-amber-500 mx-auto mb-1" />
                    <span className="font-bold text-neutral-900 block">2.4M+ Bees</span>
                    <span className="text-neutral-500 text-[9px]">Across {hiveCount} hives</span>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <Flower2 className="w-4 h-4 text-teal-600 mx-auto mb-1" />
                    <span className="font-bold text-neutral-900 block">105+ Acres</span>
                    <span className="text-neutral-500 text-[9px]">Bio-verified bloom</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-emerald-100">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
                  1 Tree = ~250 Bees Nourished
                </span>
                <span className="px-3 py-1 rounded-full bg-teal-50 text-teal-800 font-semibold border border-teal-200">
                  1 Tree = ~5,000 Blossoms Pollinated
                </span>
              </div>
              <Button size="lg" asChild className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-full px-8 shadow-xl shadow-emerald-900/10">
                <Link to="/panda-miti">
                  Explore Project Panda Miti <ArrowRight className="w-4 h-4 ml-2" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default CommitmentPage;
