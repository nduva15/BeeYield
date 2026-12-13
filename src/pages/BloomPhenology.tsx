import React from "react";
import { BeeYieldPageShell } from "@/components/beeyield/BeeYieldUI";
import SEO from "@/components/SEO";
import BloomPhenologyWorkbench from "@/components/beeyield/lovable_ai/BloomPhenology";

const BloomPhenology: React.FC = () => {
  return (
    <BeeYieldPageShell>
      <SEO
        title="Bloom Phenology & Pollination Synchronization | BeeYield"
        description="Expert BBCH 51–69 bloom phenology, Growing Degree Days (GDD), Effective Pollination Period (EPP), Bee-Foraging Hours (BFH), and frames-per-acre hive timing."
        keywords="bloom phenology, BBCH flowering scale, growing degree days, effective pollination period, honeybee foraging hours, avocado dichogamy, precision pollination Kenya"
        url="/bloom-phenology"
      />
      <BloomPhenologyWorkbench isOpen={true} onClose={() => {}} embedded={true} />
    </BeeYieldPageShell>
  );
};

export default BloomPhenology;
