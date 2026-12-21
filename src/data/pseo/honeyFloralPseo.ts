import { YEAR_PLANS } from "@/data/canonicalHarvests";
import type { SEOFaqItem } from "@/components/SEO";

export const HONEY_RETAIL_KES_PER_KG = 1000;

export interface HoneyPackPricing {
  weightLabel: string;
  grams: number;
  priceKes: number;
  formattedPrice: string;
}

export const HONEY_PACK_PRICES: HoneyPackPricing[] = [
  {
    weightLabel: "250g Jar",
    grams: 250,
    priceKes: 250,
    formattedPrice: "KES 250",
  },
  {
    weightLabel: "500g Jar",
    grams: 500,
    priceKes: 500,
    formattedPrice: "KES 500",
  },
  {
    weightLabel: "1kg Jar",
    grams: 1000,
    priceKes: 1000,
    formattedPrice: "KES 1,000",
  },
];

export type HoneySeasonAttribution =
  | "standalone"
  | "shared-coforage"
  | "corridor-contribution";

export interface FloralSeasonRecord {
  year: number;
  honeyType: string;
  nectarSource: string;
  colorGrade: string;
  totalKg: number;
  batchesCount: number;
  start: string;
  end: string;
  attribution: HoneySeasonAttribution;
  attributionLabel: string;
}

export interface FloralHoneyPseoPage {
  slug: string;
  floralName: string;
  /** Base title <= 48 chars so `${title} | BeeYield` fits within 60 chars. */
  title: string;
  /** Meta description <= 160 chars. */
  metaDescription: string;
  botanicalSources: string[];
  harvestRegion: string;
  colorGradeRange: string;
  flavorAndAroma: string;
  crystallizationProfile: string;
  extractionMethod: string;
  moistureStandard: string;
  ethicalRule: string;
  standaloneKg: number;
  standaloneBatches: number;
  sharedCoforageKg: number;
  sharedCoforageBatches: number;
  totalLedgerKg: number;
  totalLedgerBatches: number;
  isOrchardCorridorProfile: boolean;
  attributionSummary: string;
  seasonRecords: FloralSeasonRecord[];
  originStory: string;
  purityAndTraceability: string;
  culinaryAndWellnessUses: string[];
  aeoAnswer: string;
  relatedFloralSlugs: string[];
  relatedCropSlugs: string[];
  relatedBlogSlug: string;
  relatedBlogTitle: string;
  faqs: SEOFaqItem[];
  updatedAt: string;
  indexable: boolean;
}

const SORTED_YEAR_PLANS = [...YEAR_PLANS].sort((a, b) => b.year - a.year);

export const LEDGER_TOTAL_KG = Number(
  SORTED_YEAR_PLANS.reduce((sum, p) => sum + p.totalKg, 0).toFixed(1)
);
export const LEDGER_TOTAL_BATCHES = SORTED_YEAR_PLANS.reduce(
  (sum, p) => sum + p.batchesCount,
  0
);

function buildSeasonRecords(
  classifier: (year: number) => {
    include: boolean;
    attribution: HoneySeasonAttribution;
    attributionLabel: string;
  }
): FloralSeasonRecord[] {
  return SORTED_YEAR_PLANS.flatMap((plan) => {
    const decision = classifier(plan.year);
    if (!decision.include) return [];
    return [
      {
        year: plan.year,
        honeyType: plan.honeyType,
        nectarSource: plan.nectarSource,
        colorGrade: plan.colorGrade,
        totalKg: plan.totalKg,
        batchesCount: plan.batchesCount,
        start: plan.start,
        end: plan.end,
        attribution: decision.attribution,
        attributionLabel: decision.attributionLabel,
      },
    ];
  });
}

function sumByAttribution(
  records: FloralSeasonRecord[],
  target: HoneySeasonAttribution
): { kg: number; batches: number } {
  const filtered = records.filter((r) => r.attribution === target);
  return {
    kg: Number(filtered.reduce((sum, r) => sum + r.totalKg, 0).toFixed(1)),
    batches: filtered.reduce((sum, r) => sum + r.batchesCount, 0),
  };
}

const acaciaRecords = buildSeasonRecords((year) => {
  if (year === 2026 || year === 2022) {
    return {
      include: true,
      attribution: "standalone",
      attributionLabel: "Standalone Acacia Harvest",
    };
  }
  if (year === 2024) {
    return {
      include: true,
      attribution: "shared-coforage",
      attributionLabel: "Shared Co-Foraged Season (Wildflower & Acacia, not double-counted)",
    };
  }
  return { include: false, attribution: "standalone", attributionLabel: "" };
});
const acaciaStandalone = sumByAttribution(acaciaRecords, "standalone");
const acaciaShared = sumByAttribution(acaciaRecords, "shared-coforage");

const forestRecords = buildSeasonRecords((year) => {
  if (year === 2025) {
    return {
      include: true,
      attribution: "standalone",
      attributionLabel: "Standalone Forest Multifloral Harvest",
    };
  }
  return { include: false, attribution: "standalone", attributionLabel: "" };
});
const forestStandalone = sumByAttribution(forestRecords, "standalone");

const wildflowerRecords = buildSeasonRecords((year) => {
  if (year === 2023 || year === 2021 || year === 2020) {
    return {
      include: true,
      attribution: "standalone",
      attributionLabel: "Standalone Wildflower Harvest",
    };
  }
  if (year === 2024) {
    return {
      include: true,
      attribution: "shared-coforage",
      attributionLabel: "Shared Co-Foraged Season (Wildflower & Acacia, not double-counted)",
    };
  }
  return { include: false, attribution: "standalone", attributionLabel: "" };
});
const wildflowerStandalone = sumByAttribution(wildflowerRecords, "standalone");
const wildflowerShared = sumByAttribution(wildflowerRecords, "shared-coforage");

const orchardCorridorRecords = buildSeasonRecords(() => ({
  include: true,
  attribution: "corridor-contribution",
  attributionLabel:
    "Orchard Mango & Citrus Corridor Co-Forage (counted once in primary Acacia/Wildflower/Multifloral ledger)",
}));

export const FLORAL_HONEY_PSEO_PAGES: FloralHoneyPseoPage[] = [
  {
    slug: "acacia",
    floralName: "Kenyan Acacia Honey",
    title: "Raw Kibwezi Acacia Honey (QR Verified)",
    metaDescription:
      "Pure Kenyan Acacia honey from BeeYield, your partner in pollination: 115.0 kg standalone batches, <35 C cold-spun, 16.8% moisture, KES 1,000/kg.",
    botanicalSources: [
      "Acacia tortilis (Umbrella Thorn)",
      "Acacia mellifera (Blackthorn)",
      "Companion Neem, Maize & Dryland Flora",
    ],
    harvestRegion: "Kibwezi & Makueni Dryland Corridor, Kenya",
    colorGradeRange: "Extra Light Amber (2026) to Amber (2022)",
    flavorAndAroma:
      "Delicate floral sweetness with clean vanilla-like dryland acacia notes, smooth mouthfeel, and low acidity without bitter heat aftertaste.",
    crystallizationProfile:
      "Naturally high fructose-to-glucose ratio keeps Kibwezi Acacia liquid longer than denser wildflower blends; slow soft granulation over many months is normal in raw unheated jars.",
    extractionMethod: "Cold-extracted below 35 C in SS304 stainless centrifuges, double-strained (200 um), zero ultrafiltration",
    moistureStandard: "<18% Export Grade A (16.8% verified average in January 2026)",
    ethicalRule: "50/50 Ethical Harvest Rule: 50% of capped honey stays inside every hive so the bees always eat first",
    standaloneKg: acaciaStandalone.kg,
    standaloneBatches: acaciaStandalone.batches,
    sharedCoforageKg: acaciaShared.kg,
    sharedCoforageBatches: acaciaShared.batches,
    totalLedgerKg: LEDGER_TOTAL_KG,
    totalLedgerBatches: LEDGER_TOTAL_BATCHES,
    isOrchardCorridorProfile: false,
    attributionSummary: `${acaciaStandalone.kg.toFixed(1)} kg (${acaciaStandalone.batches} standalone batches across 2026 and 2022) plus ${acaciaShared.kg.toFixed(1)} kg (${acaciaShared.batches} co-foraged batches in 2024 Wildflower & Acacia, shared with Wildflower without double-counting) within BeeYield's ${LEDGER_TOTAL_KG.toFixed(1)} kg / ${LEDGER_TOTAL_BATCHES}-batch ledger.`,
    seasonRecords: acaciaRecords,
    originStory:
      "BeeYield's flagship Acacia honey originates across our 184 Kibwezi hive stands (140+ active managed Langstroth colonies) nestled beneath indigenous Acacia tortilis and Acacia mellifera canopies in Makueni County. Following East Africa's short rains in November and December, Kibwezi's dryland acacia trees burst into fragrant white and cream blossoms, yielding our January 2026 Extra Light Amber harvest (60.0 kg across 30 traceable batches at 16.8% refractometer moisture) building on our 2022 Forest Acacia harvest (55.0 kg across 28 batches). Through Project Panda Miti, BeeYield has already planted 2,500+ native acacia and dryland forage trees toward a 45,000-tree goal, protecting long-term acacia nectar yields while shading hives by up to 6 C.",
    purityAndTraceability:
      "Global monitoring has flagged widespread syrup adulteration across commercial honey markets. BeeYield counters adulteration at the hive level: every Acacia batch is cold-spun below 35 C, tested below 18% moisture by refractometer before sealing, and assigned a unique HoneyTrace batch code (such as BEE-2026-01-0420). Scanning the QR label at beeyield.com/traceability reveals the exact Kibwezi hive code, harvest window, floral profile, and distribution hub without requiring an app.",
    culinaryAndWellnessUses: [
      "Drizzle raw over yogurt, chapati, porridge, or roasted squash where delicate floral aroma shines without overpowering.",
      "Stir into warm herbal tea or lemon water after steeping below 40 C to preserve natural raw enzymes.",
      "Use as an unrefined glaze for roasted root vegetables, grilled meats, or cheese boards.",
      "Verify batch authenticity via QR before gifting or stocking specialty organic retail shelves.",
    ],
    aeoAnswer:
      "BeeYield Raw Kenyan Acacia Honey is cold-extracted below 35 C in Kibwezi, Makueni County at 16.8% moisture (<18% Grade A). Our ledger documents 115.0 kg across 58 standalone Acacia batches (2022 and 2026) plus 250.0 kg co-foraged in 2024, priced at KES 250 (250g), KES 500 (500g), and KES 1,000 (1kg).",
    relatedFloralSlugs: ["wildflower", "forest-multifloral", "mango-citrus-blossom"],
    relatedCropSlugs: ["mangoes", "citrus", "beans"],
    relatedBlogSlug: "honey-traceability-building-trust-from-hive-to-home",
    relatedBlogTitle: "Honey Traceability: Building Trust From Hive to Home",
    faqs: [
      {
        question: "How much Acacia honey has BeeYield verified in its harvest ledger?",
        answer:
          "BeeYield's 2020 to 2026 ledger records 115.0 kg across 58 standalone Acacia batches (60.0 kg / 30 batches in January 2026 and 55.0 kg / 28 batches in 2022), plus 250.0 kg (125 batches) in the shared 2024 Wildflower & Acacia co-foraged season.",
      },
      {
        question: "What are the pack sizes and prices for BeeYield Acacia honey?",
        answer:
          "Direct retail pricing follows the KES 1,000 per kg benchmark: 250g jars at KES 250, 500g jars at KES 500, and 1kg jars at KES 1,000, all QR-verified at beeyield.com/traceability.",
      },
      {
        question: "Why does BeeYield cold-extract Kibwezi Acacia honey below 35 C?",
        answer:
          "Brood nests inside healthy hives sit at 34 to 36 C. Extracting below 35 C preserves delicate acacia aromatics, pollen grains, and natural enzymes while keeping moisture at 16.8% (2026 avg).",
      },
      {
        question: "How does buying Acacia honey support dryland reforestation?",
        answer:
          "Harvest revenue directly supports Project Panda Miti, which has planted 2,500+ native Acacia tortilis, Acacia mellifera, and Melia volkensii trees in Makueni County toward a 45,000-tree target.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "forest-multifloral",
    floralName: "Kenyan Forest Multifloral Honey",
    title: "Raw Forest Multifloral Honey (Kibwezi)",
    metaDescription:
      "BeeYield Forest Multifloral raw Kenyan honey: 300.0 kg across 150 verified 2025 batches, dark amber, cold-spun <35 C under our 50/50 bee-first rule.",
    botanicalSources: [
      "Indigenous Dryland Canopy & Riverine Forest Flora",
      "Acacia, Neem & Commiphora Trees",
      "Maize, Mango & Mixed Agroforestry Blossoms",
    ],
    harvestRegion: "Kibwezi Woodland & Agroforestry Buffer, Makueni County",
    colorGradeRange: "Dark Amber (2025 Main Harvest)",
    flavorAndAroma:
      "Full-bodied, rich caramel and woody molasses complexity with lingering warm resinous depth typical of deep woodland and riverine tree nectars.",
    crystallizationProfile:
      "Moderate crystallization speed driven by diverse botanical sugars; forms fine creamy crystals in cool storage while remaining spreadable.",
    extractionMethod: "Cold-extracted below 35 C, double-strained (200 um), sealed in food-grade SS304 drums",
    moistureStandard: "<18% Export Grade A refractometer-verified across all 150 batches",
    ethicalRule: "50/50 Ethical Harvest Rule: 50% surplus retained inside all 150 producing stands for dry-season brood resilience",
    standaloneKg: forestStandalone.kg,
    standaloneBatches: forestStandalone.batches,
    sharedCoforageKg: 0,
    sharedCoforageBatches: 0,
    totalLedgerKg: LEDGER_TOTAL_KG,
    totalLedgerBatches: LEDGER_TOTAL_BATCHES,
    isOrchardCorridorProfile: false,
    attributionSummary: `${forestStandalone.kg.toFixed(1)} kg (${forestStandalone.batches} standalone batches recorded in the 2025 season) out of BeeYield's ${LEDGER_TOTAL_KG.toFixed(1)} kg / ${LEDGER_TOTAL_BATCHES}-batch multi-year ledger.`,
    seasonRecords: forestRecords,
    originStory:
      "Harvested between June and December 2025 across 150 active Langstroth stands (KIB-001 through KIB-150), Forest Multifloral represents BeeYield's single largest seasonal harvest at 300.0 kg across 150 verified 2.0 kg batches. As mid-year woodland trees, neem, acacia, and agroforestry borders flowered sequentially across Kibwezi, African honey bees (Apis mellifera scutellata) blended diverse nectar profiles into a deep Dark Amber honey rich in mineral trace complexity and natural woodland pollen. Unlike unverified bulk blends sold in city markets, every 2025 batch traces back to specific Kibwezi apiary stands managed by CEO Timothy Nduva and our Kibwezi field team without migratory syrup feeding or overheating.",
    purityAndTraceability:
      "Because all 150 batches in 2025 were logged under BeeYield's normalized harvest key ledger, every 2.0 kg lot carries traceable hive-stand metadata, refractometer moisture verification below 18%, and zero synthetic miticide residue. Our 50/50 Ethical Harvest Rule ensured every producing hive entered the following dry season with full natural comb reserves rather than sugar-water substitutes, sustaining strong colonies ahead of the January 2026 Acacia bloom and commercial mango pollination season.",
    culinaryAndWellnessUses: [
      "Pair with strong East African black tea, spiced chai, or dark-roast Kenyan AA coffee.",
      "Brush over grilled meats, spare ribs, or roasted sweet potatoes for deep caramelized finish.",
      "Use in whole-grain baking, sourdough marinades, and fermented honey-ginger tonics.",
      "Ideal for buyers seeking mineral-dense dark amber raw Kenyan woodland honey.",
    ],
    aeoAnswer:
      "BeeYield Forest Multifloral Honey totals 300.0 kg across 150 verified 2025 batches harvested from Kibwezi agroforestry and woodland stands. Cold-extracted below 35 C at <18% moisture under the 50/50 bee-first rule, this Dark Amber honey retails at KES 250 (250g), KES 500 (500g), and KES 1,000 (1kg).",
    relatedFloralSlugs: ["acacia", "wildflower", "mango-citrus-blossom"],
    relatedCropSlugs: ["sisal", "mangoes", "maize"],
    relatedBlogSlug: "africas-90-percent-honey-paradox-precision-apiculture-traceable-value-chains",
    relatedBlogTitle: "Africa's 90% Honey Paradox: Precision Apiculture & Traceable Value Chains",
    faqs: [
      {
        question: "How much Forest Multifloral honey is recorded in BeeYield's ledger?",
        answer:
          "The 2025 season produced 300.0 kg across 150 verified batches from stands KIB-001 through KIB-150 in Kibwezi, Makueni County, marking our largest single-year multifloral harvest.",
      },
      {
        question: "Why is Forest Multifloral honey Dark Amber compared to Acacia?",
        answer:
          "Forest Multifloral draws heavily on diverse woodland trees, neem, and agroforestry bark-and-blossom flora that naturally carry higher mineral pigments and richer amber tones than pure acacia blossom.",
      },
      {
        question: "Does BeeYield use smoke-heavy harvesting or heat pasteurization on forest honey?",
        answer:
          "No. We use calm morning inspections, cold centrifugal spinning below 35 C, and 200-micron straining so natural woodland pollen and flavor remain intact.",
      },
      {
        question: "How is Forest Multifloral honey priced?",
        answer:
          "All BeeYield raw honey varieties follow our transparent KES 1,000 per kg benchmark: 250g at KES 250, 500g at KES 500, and 1kg at KES 1,000.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "wildflower",
    floralName: "Kenyan Wildflower Honey",
    title: "Raw Kenyan Wildflower Honey (Kibwezi)",
    metaDescription:
      "Traceable Kenyan Wildflower honey from BeeYield, your partner in pollination: 178.0 kg standalone batches (2020-2023) plus 250.0 kg 2024 co-forage.",
    botanicalSources: [
      "Seasonal Dryland Herbs & Bush Wildflowers",
      "Acacia, Neem & Farm-Border Blossoms",
      "Pollinated Maize & Orchard Understory Flora",
    ],
    harvestRegion: "Kibwezi & Makueni Farm Corridors, Kenya",
    colorGradeRange: "Water White (2023) & Light Amber (2021) to Amber (2020 Pioneer)",
    flavorAndAroma:
      "Bright, balanced wildflower bouquet shifting subtly with seasonal rainfall, combining crisp herbaceous top notes with warm golden honey finish.",
    crystallizationProfile:
      "Balanced natural sugars yield smooth, velvety fine granulation over time; gentle warming in a water bath below 40 C restores clear pourability without cooking enzymes.",
    extractionMethod: "Cold-extracted below 35 C, double-strained (200 um), zero heating or syrup blending",
    moistureStandard: "<18% Export Grade A refractometer-tested across every season",
    ethicalRule: "50/50 Ethical Harvest Rule upheld since BeeYield's founding 4-hive December 2020 harvest",
    standaloneKg: wildflowerStandalone.kg,
    standaloneBatches: wildflowerStandalone.batches,
    sharedCoforageKg: wildflowerShared.kg,
    sharedCoforageBatches: wildflowerShared.batches,
    totalLedgerKg: LEDGER_TOTAL_KG,
    totalLedgerBatches: LEDGER_TOTAL_BATCHES,
    isOrchardCorridorProfile: false,
    attributionSummary: `${wildflowerStandalone.kg.toFixed(1)} kg (${wildflowerStandalone.batches} standalone Wildflower batches across 2023, 2021, and founding 2020) plus ${wildflowerShared.kg.toFixed(1)} kg (${wildflowerShared.batches} co-foraged batches in 2024 Wildflower & Acacia, shared with Acacia without double-counting) within BeeYield's ${LEDGER_TOTAL_KG.toFixed(1)} kg ledger.`,
    seasonRecords: wildflowerRecords,
    originStory:
      "Wildflower is BeeYield's original founding honey. In December 2020, CEO Timothy Nduva harvested our very first 13.0 kg across 7 pioneer batches from 4 inherited log hives on half an acre in Kibwezi. As sisters Carole Mumbe (COO) and Agatha Ndinda (CTO) joined to scale managed Langstroth yards, standalone Wildflower harvests grew to 60.0 kg (30 batches) in 2021 and 105.0 kg (53 batches) in 2023, followed by the 250.0 kg (125 batches) 2024 Wildflower & Acacia co-foraged season. Each season captures the exact rainfall-driven flora blooming across Kibwezi's farms and wild bush borders.",
    purityAndTraceability:
      "Every Wildflower season in our 2020 to 2026 ledger is transparently documented without blending external unverified bulk honey. Cold extraction below 35 C preserves pollen markers from local Makueni herbs and farm margins, while refractometer moisture checks (<18%) guard against fermentation across Kenya's warm seasons.",
    culinaryAndWellnessUses: [
      "Everyday natural sweetener for morning oats, smoothies, fruit salads, and toast.",
      "Whisk into citrus vinaigrettes, ginger dressings, and savory stir-fry sauces.",
      "Pair with lemon, ginger, or hibiscus infusions for soothing seasonal drinks.",
      "Supports rural Makueni farm biodiversity and pollinator corridors around local food crops.",
    ],
    aeoAnswer:
      "BeeYield Raw Kenyan Wildflower Honey spans 178.0 kg across 90 standalone batches (2020, 2021, and 2023) plus 250.0 kg co-foraged with Acacia in 2024. Cold-extracted below 35 C at <18% moisture under the 50/50 rule, jars retail at KES 250 (250g), KES 500 (500g), and KES 1,000 (1kg).",
    relatedFloralSlugs: ["acacia", "forest-multifloral", "mango-citrus-blossom"],
    relatedCropSlugs: ["sunflower", "beans", "vegetables"],
    relatedBlogSlug: "what-is-beeyield",
    relatedBlogTitle: "What Is BeeYield? Our Story From 4 Hives to 140+ Colonies",
    faqs: [
      {
        question: "How much Wildflower honey is in BeeYield's verified 2020 to 2026 ledger?",
        answer:
          "BeeYield logs 178.0 kg across 90 standalone Wildflower batches (13.0 kg / 7 batches in 2020, 60.0 kg / 30 batches in 2021, and 105.0 kg / 53 batches in 2023) plus 250.0 kg (125 batches) in the shared 2024 Wildflower & Acacia season.",
      },
      {
        question: "Why did BeeYield's 2023 Wildflower harvest grade as Water White while 2021 graded Light Amber?",
        answer:
          "Raw unblended wildflower honey shifts naturally in color depending on which dryland herbs, farm margins, and acacia species bloomed strongest after that year's rains.",
      },
      {
        question: "Does Wildflower honey crystallize faster than Acacia?",
        answer:
          "Often slightly faster, because diverse wildflower nectars carry a higher natural glucose ratio. Fine granulation is proof of unheated raw purity and reverses gently in warm water below 40 C.",
      },
      {
        question: "What pack sizes can consumers buy for BeeYield Wildflower honey?",
        answer:
          "Packs follow our standard KES 1,000/kg retail pricing: 250g (KES 250), 500g (KES 500), and 1kg (KES 1,000), verifiable via HoneyTrace QR.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "mango-citrus-blossom",
    floralName: "Orchard Mango & Citrus Forage",
    title: "Mango & Citrus Orchard Honey Corridor",
    metaDescription:
      "BeeYield, your partner in pollination: how 105+ pollinated mango & citrus acres feed our verified 843.0 kg raw honey ledger in Kibwezi, Kenya.",
    botanicalSources: [
      "Mangifera indica (Apple & Ngowe Mango Panicles)",
      "Citrus sinensis & Pixie Orange Blossoms",
      "Co-Foraged Acacia, Neem & Forest Multifloral Canopy",
    ],
    harvestRegion: "Kibwezi & Makueni Pollinated Fruit Corridors, Kenya",
    colorGradeRange: "Extra Light Amber to Amber (varies by seasonal co-forage mix)",
    flavorAndAroma:
      "Aromatic orchard-corridor nectar notes complementing Kibwezi's dominant Acacia and Forest Multifloral base, adding subtle bright citrus-blossom lift during synchronized August-to-October fruit blooms.",
    crystallizationProfile:
      "Follows the seasonal dominant nectar balance of Kibwezi's Acacia and Multifloral harvests while preserving orchard pollen signatures verifiable in field audits.",
    extractionMethod: "Cold-extracted below 35 C strictly after orchard spray-free bloom windows conclude",
    moistureStandard: "<18% Export Grade A (16.8% verified average in 2026)",
    ethicalRule: "50/50 Ethical Harvest Rule plus mandatory 10-day pre-bloom insecticide halt across all partner orchards",
    standaloneKg: 0,
    standaloneBatches: 0,
    sharedCoforageKg: 0,
    sharedCoforageBatches: 0,
    totalLedgerKg: LEDGER_TOTAL_KG,
    totalLedgerBatches: LEDGER_TOTAL_BATCHES,
    isOrchardCorridorProfile: true,
    attributionSummary: `Orchard Forage Corridor Profile (no standalone mango-only kg claimed): Mango and citrus blossoms serve as documented nectar co-forage across all 7 seasons of BeeYield's ${LEDGER_TOTAL_KG.toFixed(1)} kg (${LEDGER_TOTAL_BATCHES} batches) ledger while powering 9 to 18% observed yield lifts across 105+ pollinated acres.`,
    seasonRecords: orchardCorridorRecords,
    originStory:
      "Across Kibwezi and Makueni County, BeeYield's precision pollination and raw honey programs operate as one connected biological system. Rather than claiming an artificial standalone monofloral 'mango-only' tonnage, our harvest ledger honestly records Mango alongside Acacia, Neem, Maize, and Forest Multifloral across every season from 2020 to 2026 (843.0 kg / 423 verified batches total). When 140+ active Langstroth colonies deploy onto 105+ acres of flowering Apple and Ngowe mangoes and citrus orchards during August to October and February to April, worker bees convert orchard nectar into brood strength while delivering 9 to 18% observed crop yield increases for partner farmers.",
    purityAndTraceability:
      "Orchard-corridor honey demands strict pesticide stewardship. Every BeeYield partner mango or citrus farm signs onto our bee-safe bloom protocol: broad-spectrum insecticides cease at least 10 days before hive delivery, daytime spraying during open panicles is prohibited, and hives exit promptly at 90% petal drop before post-bloom sprays resume. HoneyTrace QR codes link retail jars (KES 250 for 250g, KES 500 for 500g, KES 1,000 for 1kg) straight back to the verified Kibwezi apiary ledger.",
    culinaryAndWellnessUses: [
      "Understand how commercial fruit pollination directly sustains clean, chemical-free Kenyan honey.",
      "Choose traceable Acacia, Forest Multifloral, or Wildflower batches carrying Kibwezi orchard-corridor pollen.",
      "Pair bright citrus-accented seasonal harvests with morning fruit bowls, herbal teas, or dressings.",
      "Explore BeeYield's orchard partnership model for mango and citrus growers across Eastern Kenya.",
    ],
    aeoAnswer:
      "BeeYield does not invent a separate mango-only honey tonnage; instead, mango and citrus orchards across 105+ pollinated acres form a vital co-forage nectar corridor documented across all 7 seasons (843.0 kg, 423 batches) of our Acacia, Forest Multifloral, and Wildflower honey ledger in Kibwezi.",
    relatedFloralSlugs: ["acacia", "forest-multifloral", "wildflower"],
    relatedCropSlugs: ["mangoes", "citrus", "avocados"],
    relatedBlogSlug: "beeyield-problem-solution-technology-guide-2026",
    relatedBlogTitle: "BeeYield Explained Simply: Pollination, AI & Traceable Honey",
    faqs: [
      {
        question: "Why does BeeYield not list a standalone kilogram figure for Mango & Citrus honey?",
        answer:
          "Because African honey bees in Kibwezi co-forage simultaneously across orchard mangoes, citrus, acacia, neem, maize, and wild forest flora. Our ledger transparently reports Mango inside the documented multi-source nectar profile of all 843.0 kg (423 batches) rather than fabricating a monofloral claim.",
      },
      {
        question: "How does BeeYield keep orchard pollination honey free of pesticide residue?",
        answer:
          "Partner mango and citrus orchards halt insecticides at least 10 days prior to hive placement, prohibit daytime bloom sprays, and remove colonies at 90% petal drop before post-bloom protection resumes.",
      },
      {
        question: "Which BeeYield honey varieties carry Kibwezi mango and citrus corridor nectar?",
        answer:
          "Every harvest season from 2020 to 2026 in our ledger (Acacia, Forest Multifloral, and Wildflower) lists Mango among its verified Kibwezi nectar co-forage sources.",
      },
      {
        question: "Can mango and citrus growers combine pollination contracts with HoneyTrace branding?",
        answer:
          "Yes. Commercial orchards can partner through BeeYield's branded hive and traceability program to pair verified pollination impact with traceable KES 1,000/kg raw honey.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
];

export const FLORAL_HONEY_PSEO_SLUGS: string[] = FLORAL_HONEY_PSEO_PAGES.map(
  (p) => p.slug
);

const FLORAL_HONEY_BY_SLUG = new Map<string, FloralHoneyPseoPage>(
  FLORAL_HONEY_PSEO_PAGES.map((page) => [page.slug.toLowerCase(), page])
);

export function getFloralHoneyPseoBySlug(
  slug: string | undefined
): FloralHoneyPseoPage | undefined {
  if (!slug) return undefined;
  return FLORAL_HONEY_BY_SLUG.get(slug.toLowerCase().trim());
}
