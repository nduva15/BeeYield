import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Bug,
  Building,
  CheckCircle2,
  Droplets,
  Globe,
  Heart,
  MapPin,
  Radio,
  Sprout,
  TreePine,
  Trees,
  Users,
  Wheat,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StoryHeroBackground } from "@/components/StoryHeroBackground";
import { Card, CardContent } from "@/components/ui/card";
import { QuickLink as Link } from "@/components/QuickLink";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import { beeyieldService } from "@/services/beeyieldService";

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
      "Partner with 200+ rural beekeepers, youth nurseries, and commercial orchards through fair pollination and 50/50 honey commerce.",
  },
];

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
    {
      value: hiveCount,
      label: "Managed Hives",
      sub: "Active colonies across Makueni",
      icon: Bug,
    },
    {
      value: "21",
      label: "Live Partner IoT Devices",
      sub: "20 Apisense + 1 PLIP",
      icon: Radio,
    },
    {
      value: "105+",
      label: "Acres Pollinated",
      sub: "Makueni County, 7 crops",
      icon: MapPin,
    },
    {
      value: "2.4M+",
      label: "Bees Protected",
      sub: "100% chemical-free baseline",
      icon: Heart,
    },
    {
      value: "2,500+",
      label: "Trees Planted",
      sub: "Toward 45,000 Panda Miti goal",
      icon: Sprout,
    },
    {
      value: "3.0 t/yr",
      label: "CO₂ Offset",
      sub: "Estimated annual sequestration",
      icon: TreePine,
    },
  ];

  const sdgs = [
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
        "Roughly 75% of leading food crops rely on insect pollination. Our calibrated hives-per-acre deployments strengthen fruit set, pod fill, and harvest consistency across semi-arid orchards and smallholder farms.",
      verified2026:
        "105+ verified acres pollinated in Makueni County across mango, citrus, maize, vegetables, beans, and sunflower with a 9–18% observed mango yield lift.",
      futureCommitment:
        "Scale data-backed pollination coverage to thousands of smallholder and commercial orchard acres.",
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
        "Through Project Panda Miti, chemical-free apiaries, and our 50/50 ethical harvest rule—which leaves half of all honey inside the hive—we sequester carbon, cool overheated apiaries, and keep colonies resilient during extreme dry spells.",
      verified2026:
        "3.0 tons of CO₂ sequestered per year alongside 2,500+ native trees that cool hive microclimates by up to 6 °C.",
      futureCommitment:
        "Scale annual carbon sequestration and canopy cooling across 45,000+ mature trees in Makueni County.",
      icon: Globe,
    },
    {
      number: 15,
      pillar: "Environmental",
      title: "Life on Land",
      description:
        "Kenya loses 27.2% of managed honey bee colonies in a single active season. We counter colony collapse with non-invasive acoustic and thermal diagnostics, zero-chemical predator shields, and year-round native floral pastures.",
      verified2026: `${hiveCount} managed hives protecting 2.4M+ honey bees with 0% honey-badger loss over five years and a 100% chemical-free habitat standard.`,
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
    <BeeYieldPageShell className="min-h-screen bg-white text-neutral-900 p-0">
      <SEO
        title="Our Commitment to the Future & UN SDGs | BeeYield"
        description="How BeeYield advances 8 UN Sustainable Development Goals in Makueni County with 184+ managed hives, 21 live partner IoT devices (20 Apisense + 1 PLIP), 105+ pollinated acres, 2,500+ indigenous trees planted, and clear 2030 commitments."
        keywords="BeeYield commitment, UN SDGs, ESG commitments Kenya, Project Panda Miti, precision pollination impact, Apisense, Makueni County"
        url="/commitment"
      />

      {/* Hero Header */}
      <section className="py-20 md:py-28 relative overflow-hidden border-b border-neutral-200 bg-white">
        <StoryHeroBackground />
        <div className="container mx-auto px-4 max-w-5xl relative z-10 text-center space-y-6">
          <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
            United Nations Sustainable Development Goals
          </Badge>
          <h1 className="text-4xl md:text-6xl font-bold text-neutral-900 tracking-tight leading-[1.08]">
            Our Commitment <br />
            <span className="text-beeyield-green">to the Future</span>
          </h1>
          <p className="max-w-3xl mx-auto text-lg md:text-xl text-neutral-600 font-normal leading-relaxed">
            At BeeYield, our ESG mission is anchored in verified field outcomes
            in Makueni County. Through 21 live partner IoT devices (20 Apisense + 1 PLIP), indigenous
            reforestation in Kibwezi, and precision pollination across 105+
            acres, we advance 8 UN Sustainable Development Goals today and hold
            ourselves accountable through 2030.
          </p>
        </div>
      </section>

      {/* Verified 2026 Data Snapshot */}
      <section className="py-14 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5">
            {verifiedMetrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <div
                  key={metric.label}
                  className="bg-white rounded-2xl p-5 border border-neutral-200 text-center shadow-sm"
                >
                  <div className="w-10 h-10 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center mx-auto mb-3">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="text-2xl font-bold text-neutral-900 tracking-tight">
                    {metric.value}
                  </div>
                  <div className="text-xs font-bold text-neutral-900 mt-1">
                    {metric.label}
                  </div>
                  <div className="text-[11px] text-neutral-600 font-normal mt-0.5 leading-snug">
                    {metric.sub}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8 UN SDGs Grid */}
      <section className="py-20 bg-white border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="text-center space-y-4 mb-14 max-w-3xl mx-auto">
            <h2 className="text-3xl lg:text-5xl font-bold text-neutral-900 tracking-tight">
              Advancing 8 UN Sustainable Development Goals
            </h2>
            <p className="text-neutral-600 text-base md:text-lg font-normal leading-relaxed">
              Every verified metric below aligns with our live 2026 Makueni
              County operations and our documented ESG commitments through 2030.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4 mb-14">
            {sdgs.map((sdg) => {
              const Icon = sdg.icon;
              return (
                <Card
                  key={sdg.number}
                  className="overflow-hidden border border-neutral-200 rounded-2xl shadow-sm hover:border-beeyield-green/40 transition-all flex flex-col justify-between bg-white"
                >
                  <div className="h-1.5 bg-beeyield-green" />
                  <CardContent className="p-6 space-y-4 flex-1 flex flex-col justify-between">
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
                      <h3 className="font-bold text-lg text-neutral-900 leading-snug">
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

          {/* 2030 Horizon Band */}
          <div className="rounded-3xl bg-[#FAFAF8] border border-neutral-200 p-6 sm:p-10">
            <div className="mb-8">
              <p className="text-xs font-bold uppercase tracking-wider text-beeyield-green mb-1">
                2030 ESG Horizon
              </p>
              <h3 className="text-2xl md:text-3xl font-bold text-neutral-900">
                Four Measurable Commitments for 2030
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {FUTURE_2030_TARGETS.map((goal) => (
                <div
                  key={goal.target}
                  className="p-5 rounded-2xl bg-white border border-neutral-200 space-y-2"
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

      {/* SDG 15 & Project Panda Miti */}
      <section className="py-20 bg-[#FAFAF8] border-b border-neutral-200">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="rounded-3xl p-8 sm:p-12 bg-white border border-neutral-200 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Badge className="bg-beeyield-green/10 text-beeyield-green border-none px-4 py-1.5 font-bold text-xs uppercase tracking-wider">
                SDG 15 · Life on Land &amp; Aquifer Recovery
              </Badge>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAFAF8] border border-neutral-200 text-neutral-700 text-xs font-bold">
                <MapPin className="w-3.5 h-3.5 text-beeyield-green" />
                <span>Kibwezi Basin, Makueni County</span>
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-8 items-center mb-8">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-3xl sm:text-4xl font-bold text-neutral-900 tracking-tight leading-tight">
                  Project Panda Miti:{" "}
                  <span className="text-beeyield-green">45,000 Native Trees</span>{" "}
                  for Kibwezi
                </h2>
                <p className="text-neutral-600 text-base font-normal leading-relaxed">
                  Our flagship ecological restoration initiative restores
                  degraded dryland landscapes by planting 45,000 drought-hardy
                  indigenous trees—including Acacia, Mukau, Moringa, and Baobab.
                  With 2,500+ seedlings established in Phase 1 across 105+
                  Makueni acres, this reforestation recharges groundwater
                  aquifers, cools microclimates over {hiveCount} colonies by up
                  to 6 °C, and ends dry-season forage famine for honey bees.
                </p>
              </div>

              <div className="lg:col-span-5 bg-[#FAFAF8] p-6 rounded-2xl border border-neutral-200 space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-beeyield-green uppercase tracking-wider flex items-center gap-1.5">
                    <Sprout className="w-4 h-4" /> Planting Progress
                  </span>
                  <Badge className="bg-beeyield-green text-white border-none font-bold text-xs">
                    2,500+ / 45,000 (5.6%)
                  </Badge>
                </div>

                <div className="h-3 w-full bg-white rounded-full overflow-hidden border border-neutral-200">
                  <div className="h-full bg-beeyield-green rounded-full w-[5.6%]" />
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t border-neutral-200">
                  <div className="p-2.5 rounded-xl bg-white border border-neutral-200">
                    <Trees className="w-4 h-4 text-beeyield-green mx-auto mb-1" />
                    <span className="font-bold text-neutral-900 block">
                      2,500+
                    </span>
                    <span className="text-neutral-600 text-[10px]">
                      3.0 t/yr CO₂
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-neutral-200">
                    <Heart className="w-4 h-4 text-beeyield-green mx-auto mb-1" />
                    <span className="font-bold text-neutral-900 block">
                      2.4M+
                    </span>
                    <span className="text-neutral-600 text-[10px]">
                      Bees protected
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-neutral-200">
                    <MapPin className="w-4 h-4 text-beeyield-green mx-auto mb-1" />
                    <span className="font-bold text-neutral-900 block">
                      105+
                    </span>
                    <span className="text-neutral-600 text-[10px]">
                      Makueni acres
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-6 border-t border-neutral-200">
              <Button
                size="lg"
                asChild
                className="bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-2xl px-8"
              >
                <Link to="/panda-miti">
                  Explore Project Panda Miti
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="py-20 bg-white">
        <div className="container mx-auto px-4 max-w-4xl text-center space-y-6">
          <h2 className="text-3xl md:text-5xl font-bold text-neutral-900 tracking-tight">
            Build a Resilient Future{" "}
            <span className="text-beeyield-green">With Us</span>
          </h2>
          <p className="text-base sm:text-lg text-neutral-600 font-normal max-w-2xl mx-auto leading-relaxed">
            Whether you are a grower, hardware engineer, researcher, or
            sustainability partner, we welcome collaborations that protect honey
            bee colonies and strengthen East African food systems.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Button
              size="lg"
              asChild
              className="h-13 px-8 rounded-2xl font-bold text-sm bg-beeyield-green hover:bg-beeyield-green-dark text-white"
            >
              <Link to="/partners">
                Partner With BeeYield
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              variant="outline"
              size="lg"
              asChild
              className="h-13 px-8 rounded-2xl font-bold text-sm border-neutral-300 text-neutral-900 hover:border-beeyield-green hover:text-beeyield-green"
            >
              <Link to="/esg">View 2026 ESG Report</Link>
            </Button>
          </div>
        </div>
      </section>
    </BeeYieldPageShell>
  );
};

export default CommitmentPage;
