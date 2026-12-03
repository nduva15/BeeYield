import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  MapPin,
  ShieldCheck,
  Sprout,
  ThermometerSun,
  Trees,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const treeSpeciesData = [
  {
    name: "Acacia tortilis & Acacia senegal",
    localName: "All-Season Bee Acacia (Mgunga)",
    role: "Key dryland nectar source, canopy shade, and natural soil nitrogen fixing",
    blooms: "Biannual dry-season flushes",
  },
  {
    name: "Melia volkensii",
    localName: "Mukau (Dryland Mahogany)",
    role: "Fast-growing indigenous canopy providing hive shade and orchard windbreaks",
    blooms: "Early-season floral nectar",
  },
  {
    name: "Moringa oleifera",
    localName: "Mlonge (Pollen Champion)",
    role: "Near year-round high-protein pollen forage for brood rearing and community nutrition",
    blooms: "10–12 months flowering",
  },
  {
    name: "Adansonia digitata",
    localName: "African Baobab (Mbuyu)",
    role: "Stores deep moisture, moderates dryland heat, and shelters wild pollinator swarms",
    blooms: "Rain-onset nocturnal blooms",
  },
];

interface PandaMitiSectionProps {
  className?: string;
  compact?: boolean;
}

export const PandaMitiSection: React.FC<PandaMitiSectionProps> = ({
  className,
  compact = false,
}) => {
  const planted = 2500;
  const target = 45000;
  const percentage = Math.round((planted / target) * 1000) / 10; // 5.6%
  const remaining = target - planted;

  return (
    <section className={cn("py-16 md:py-20 bg-[#FAFAF8]", className)}>
      <div className="container max-w-6xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl border border-neutral-200 bg-white shadow-sm p-6 sm:p-10 md:p-12 space-y-10">
          {/* Header & Progress */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="px-3.5 py-1 rounded-full text-beeyield-green border-beeyield-green/30 bg-beeyield-green/5 font-bold uppercase tracking-wider text-xs inline-flex items-center gap-1.5"
                >
                  <Trees className="w-3.5 h-3.5" />
                  Project Panda Miti
                </Badge>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-neutral-600">
                  <MapPin className="w-3.5 h-3.5 text-beeyield-green" />
                  Kibwezi, Makueni County, Kenya
                </span>
              </div>

              <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-neutral-900 leading-[1.1]">
                45,000 Native Trees for{" "}
                <span className="text-beeyield-green">Makueni Bees &amp; Farms</span>
              </h2>
              <p className="text-base text-neutral-600 font-normal leading-relaxed">
                <em>Panda Miti</em> (&ldquo;Plant Trees&rdquo; in Swahili) pairs
                indigenous dryland reforestation with BeeYield&apos;s live hive
                telemetry and 50/50 honey traceability—ending dry-season bee
                famine, cooling hives by up to 6 °C, and recharging Kibwezi
                soils.
              </p>
            </div>

            <div className="lg:col-span-5 bg-[#FAFAF8] p-6 rounded-2xl border border-neutral-200 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-1.5">
                  <Sprout className="w-4 h-4" />
                  Verified Progress
                </span>
                <Badge className="bg-beeyield-green text-white border-none font-bold text-xs">
                  {percentage}% Phase 1
                </Badge>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-bold tracking-tight text-neutral-900">
                  {planted.toLocaleString()}+
                </span>
                <span className="text-neutral-600 text-base font-normal">
                  / {target.toLocaleString()} trees
                </span>
              </div>

              <div className="space-y-2">
                <div className="h-3.5 w-full bg-white rounded-full overflow-hidden border border-neutral-200 p-0.5">
                  <div
                    className="h-full bg-beeyield-green rounded-full"
                    style={{ width: `${Math.max(percentage, 5.6)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-neutral-600 font-normal">
                  <span>~3.0 tons CO₂/yr offset today</span>
                  <span>{remaining.toLocaleString()} to target</span>
                </div>
              </div>
            </div>
          </div>

          {/* Problem / Solution / Tech / Done Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 space-y-2">
              <ThermometerSun className="w-5 h-5 text-beeyield-green" />
              <p className="font-mono text-[11px] font-bold text-beeyield-green">
                01 • PROBLEM
              </p>
              <h3 className="font-bold text-neutral-900 text-base">
                Famine &amp; &gt;40 °C Heat
              </h3>
              <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                Kenya loses 27.2% of managed colonies per season as dryland tree
                clearing strips pollen forage and hive shade.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 space-y-2">
              <Sprout className="w-5 h-5 text-beeyield-green" />
              <p className="font-mono text-[11px] font-bold text-beeyield-green">
                02 • SOLUTION
              </p>
              <h3 className="font-bold text-neutral-900 text-base">
                All-Season Native Canopies
              </h3>
              <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                Staggered Acacia, Mukau, and Moringa corridors cool hives by up
                to 6 °C, recharge soils, and supply year-round nectar.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 space-y-2">
              <Cpu className="w-5 h-5 text-beeyield-green" />
              <p className="font-mono text-[11px] font-bold text-beeyield-green">
                03 • TECH &amp; IDEA
              </p>
              <h3 className="font-bold text-neutral-900 text-base">
                Telemetry-Backed Trees
              </h3>
              <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                20 ApiSense in-hive IoT devices, PLIP &amp; Intelligent Hives scales,
                Ceba AI, and HoneyTrace QR tie trees to measurable hive health.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#FAFAF8] border border-neutral-200 space-y-2">
              <ShieldCheck className="w-5 h-5 text-beeyield-green" />
              <p className="font-mono text-[11px] font-bold text-beeyield-green">
                04 • DONE SO FAR
              </p>
              <h3 className="font-bold text-neutral-900 text-base">
                2,500+ Trees • 184+ Hives
              </h3>
              <p className="text-xs text-neutral-600 font-normal leading-relaxed">
                2,500+ native trees planted, 105+ Makueni acres pollinated,
                2.4M+ bees protected, and 843.0 kg pure honey under 50/50 rules.
              </p>
            </div>
          </div>

          {/* Species List */}
          {!compact && (
            <div className="bg-[#FAFAF8] rounded-2xl p-5 sm:p-6 border border-neutral-200">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-beeyield-green flex items-center gap-2">
                  <Trees className="w-4 h-4" />
                  Key Native Species Planted in Makueni
                </h4>
                <span className="text-xs text-neutral-600">
                  100% Drought-Adapted &amp; Indigenous Flora
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {treeSpeciesData.map((sp) => (
                  <div
                    key={sp.name}
                    className="p-4 rounded-xl bg-white border border-neutral-200 text-xs space-y-1.5"
                  >
                    <div className="font-bold text-neutral-900 text-sm flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-beeyield-green shrink-0" />
                      <span>{sp.name}</span>
                    </div>
                    <div className="text-beeyield-green font-bold text-[11px]">
                      {sp.localName}
                    </div>
                    <div className="text-neutral-600 font-normal leading-relaxed">
                      {sp.role}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-neutral-200">
            <p className="text-xs sm:text-sm text-neutral-600 font-normal text-center sm:text-left">
              Nurtured by local youth and women tree nurseries across Kibwezi
              and Makueni County.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                asChild
                className="bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold rounded-2xl"
              >
                <Link to="/panda-miti">
                  <span>Explore Project Panda Miti</span>
                  <ArrowRight className="ml-2 w-4 h-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="rounded-2xl border-neutral-300 text-neutral-900 font-bold"
              >
                <Link to="/impact">View Impact Report</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PandaMitiSection;
