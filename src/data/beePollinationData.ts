export interface PollinationCropDetail {
  cropName: string;
  beeDependence: string;
  image: string;
  beeyieldAdvantage: string;
  optimalHivesPerAcre: string;
  galleryImages?: string[];
  dependencyPercent?: number;
  targetFPA?: number;
  regionalTrends2026?: string;
  economicImpact?: string;
  estimatedMarketValueUsdBn?: number;
}

export type PollinationDetail = PollinationCropDetail;

export const beePollinationData: Record<string, PollinationCropDetail> = {
  "Maize": {
    cropName: "Maize",
    beeDependence: "Wind-Pollinated (Intercrop Forage)",
    dependencyPercent: 0,
    optimalHivesPerAcre: "1 to 2 Hives / Acre (Intercrop Companion)",
    targetFPA: 8,
    beeyieldAdvantage: "Maize is wind-pollinated (0% bee dependency); honey bees harvest abundant morning tassel pollen for brood nutrition while pollinating intercropped beans, cucurbits, and drip-irrigated vegetables.",
    regionalTrends2026: "Intercropping maize with legumes and vegetables under drip irrigation provides continuous multi-species forage while lifting companion-crop yields.",
    economicImpact: "Supports whole-farm intercrop productivity by building strong bee colonies on morning tassel pollen while actively pollinating flowering companion beans and vegetables.",
    estimatedMarketValueUsdBn: 3.2,
    image: "/images/pollination/maize-field-panorama-mountain.png",
    galleryImages: [
      "/images/pollination/maize-field-panorama-mountain.png",
      "/images/pollination/maize-tasseling-closeup.png",
      "/images/pollination/maize-pollination-stage.png",
      "/images/pollination/maize-dense-tasseling-field.png",
      "/images/pollination/maize-silking-mountain-view.png",
      "/images/pollination/maize-vegetable-intercrop-drip.jpg",
      "/images/pollination/maize-field-rows-panorama.jpg",
    ],
  },
  "Sunflower": {
    cropName: "Sunflower",
    beeDependence: "High (65–100%)",
    dependencyPercent: 85,
    optimalHivesPerAcre: "1.5 to 3 Hives / Acre",
    targetFPA: 16,
    beeyieldAdvantage: "Cross-row hybrid flight optimization maximizes disk-floret seed fill and extractable oil content.",
    regionalTrends2026: "Expansion of oilseed sunflower in semi-arid East African corridors relies on heat-resilient managed pollinator colonies.",
    economicImpact: "Hybrid sunflower seed set correlates directly with honey bee visitation, improving seed weight and oil yield per acre.",
    estimatedMarketValueUsdBn: 2.4,
    image: "/images/pollination/citrus-mango-intercrop.jpg",
    galleryImages: [
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/gateway-solar-node.png",
    ],
  },
  "Sunflowers": {
    cropName: "Sunflower",
    beeDependence: "High (65–100%)",
    dependencyPercent: 85,
    optimalHivesPerAcre: "1.5 to 3 Hives / Acre",
    targetFPA: 16,
    beeyieldAdvantage: "Cross-row hybrid flight optimization maximizes disk-floret seed fill and extractable oil content.",
    regionalTrends2026: "Expansion of oilseed sunflower in semi-arid East African corridors relies on heat-resilient managed pollinator colonies.",
    economicImpact: "Hybrid sunflower seed set correlates directly with honey bee visitation, improving seed weight and oil yield per acre.",
    estimatedMarketValueUsdBn: 2.4,
    image: "/images/pollination/citrus-mango-intercrop.jpg",
    galleryImages: [
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/gateway-solar-node.png",
    ],
  },
  "Mangoes": {
    cropName: "Mangoes",
    beeDependence: "High (50–90%)",
    dependencyPercent: 65,
    optimalHivesPerAcre: "1 to 2 Hives / Acre (2 to 4 dense commercial)",
    targetFPA: 24,
    beeyieldAdvantage: "Synchronized bloom-burst apiary deployment supports panicle pollination, stronger fruit set, and uniform sizing (9 to 18% observed partner-farm yield lift).",
    regionalTrends2026: "Export-quality Apple and Ngowe mangoes require uniform pollination during morning anthesis to reduce early fruit drop.",
    economicImpact: "Consistent pollination improves fruit retention and export-grade sizing across Makueni and Eastern Kenya orchards.",
    estimatedMarketValueUsdBn: 4.6,
    image: "/images/pollination/mango-panicles-close-bloom.png",
    galleryImages: [
      "/images/pollination/mango-pollination-fruitlet-set.jpg",
      "/images/pollination/mango-tree-dense-pink-blossoms.png",
      "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg",
      "/images/pollination/mango-bloom-panicles-groundcover.jpg",
      "/images/pollination/mango-orchard-flowering-canopy.jpg",
      "/images/pollination/mango-panicles-close-bloom.png",
      "/images/pollination/mango-orchard-pink-panicles.png",
      "/images/pollination/mango-tree-full-blossom.png",
      "/images/pollination/mango-bloom-pollination.jpg",
      "/images/pollination/mango-orchard-flowering.jpg",
      "/images/pollination/mango-flowering-panicles-new.jpg",
      "/images/pollination/mango-bloom-canopy-wide.jpg",
      "/images/pollination/mango-panicle-closeup-new.jpg",
      "/images/pollination/mango-flowering-branch.jpg",
      "/images/pollination/mango-bloom-season-tree.jpg",
    ],
  },
  "Avocados": {
    cropName: "Avocados",
    beeDependence: "High (65–90%)",
    dependencyPercent: 80,
    optimalHivesPerAcre: "2 to 4 Hives / Acre",
    targetFPA: 32,
    beeyieldAdvantage: "Dichogamous daily schedule tracking matches Type A and Type B male/female flower openings.",
    regionalTrends2026: "Growing Kenyan Hass and Fuerte export demand requires dense, bloom-timed pollination to maximize fruit set per tree.",
    economicImpact: "Helps prevent seedless 'cukes' and supports export-standard fruit sizing.",
    estimatedMarketValueUsdBn: 5.1,
    image: "/images/pollination/citrus-mango-intercrop.jpg",
    galleryImages: [
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/mango-orange-farm-wide.jpg",
      "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg",
    ],
  },
  "Beans": {
    cropName: "Beans",
    beeDependence: "Moderate (10–40%)",
    dependencyPercent: 25,
    optimalHivesPerAcre: "1 to 2 Hives / Acre",
    targetFPA: 12,
    beeyieldAdvantage: "Honey bee flower tripping supports pod fertilization, pod fill, and seed uniformity.",
    regionalTrends2026: "Export French bean and dry bean producers pair pollinator-safe IPM with bloom-timed colonies for consistent pod quality.",
    economicImpact: "Supports pod fill and seed quality across smallholder and commercial bean blocks.",
    estimatedMarketValueUsdBn: 1.8,
    image: "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    galleryImages: [
      "/images/pollination/maize-vegetable-intercrop-drip.jpg",
      "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    ],
  },
  "Oranges": {
    cropName: "Oranges",
    beeDependence: "Moderate to High (Cultivar-Dependent)",
    dependencyPercent: 55,
    optimalHivesPerAcre: "2 to 3 Hives / Acre",
    targetFPA: 20,
    beeyieldAdvantage: "Active nectar foraging improves fruit diameter, juice content, and sweetness on pollinator-responsive orange cultivars (parthenocarpic seedless varieties are managed separately).",
    regionalTrends2026: "Commercial orange groves benefit from strong pollinator ecosystems and bee-safe pest management.",
    economicImpact: "Improves fruit weight, juice yield, and packout uniformity on responsive cultivars.",
    estimatedMarketValueUsdBn: 2.2,
    image: "/images/pollination/orange-tree-citrus-fruits.jpg",
    galleryImages: [
      "/images/pollination/orange-tree-citrus-fruits.jpg",
      "/images/pollination/orange-tree-heavy-fruiting.jpg",
      "/images/pollination/orange-citrus-orchard.jpg",
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/mango-orange-farm-wide.jpg",
      "/images/pollination/citrus-grove-drip-irrigation.jpg",
      "/images/pollination/citrus-tree-canopy-closeup.jpg",
      "/images/pollination/citrus-papaya-intercrop.jpg",
      "/images/pollination/citrus-tree-young-orchard.jpg",
    ],
  },
  "Citrus": {
    cropName: "Citrus",
    beeDependence: "Moderate to High (Cultivar-Dependent)",
    dependencyPercent: 55,
    optimalHivesPerAcre: "2 to 3 Hives / Acre",
    targetFPA: 22,
    beeyieldAdvantage: "Targeted flight radius saturation improves fruit set and Brix on self-incompatible and cross-pollinated citrus cultivars (seedless parthenocarpic varieties require cultivar-specific planning).",
    regionalTrends2026: "Commercial orchards synchronizing citrus and mango bloom management achieve extended forage windows and stronger fruit set.",
    economicImpact: "Enhances fruit diameter, rind consistency, and sugar content (Brix) across responsive citrus cultivars.",
    estimatedMarketValueUsdBn: 2.8,
    image: "/images/pollination/citrus-bloom-buds-closeup.jpg",
    galleryImages: [
      "/images/pollination/citrus-mango-orchard-slope.jpg",
      "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg",
      "/images/pollination/citrus-bloom-buds-closeup.jpg",
      "/images/pollination/citrus-bloom-branch-detail.jpg",
      "/images/pollination/citrus-tree-canopy-closeup.jpg",
      "/images/pollination/citrus-grove-drip-irrigation.jpg",
      "/images/pollination/orange-tree-heavy-fruiting.jpg",
      "/images/pollination/orange-tree-citrus-fruits.jpg",
      "/images/pollination/orange-citrus-orchard.jpg",
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/mango-orange-farm-wide.jpg",
      "/images/pollination/citrus-papaya-orchard-rows.jpg",
    ],
  },
  "Tomatoes": {
    cropName: "Tomatoes",
    beeDependence: "High (Buzz Pollination)",
    dependencyPercent: 75,
    optimalHivesPerAcre: "Native Buzz Pollinators / Mechanical Vibration",
    targetFPA: 12,
    beeyieldAdvantage: "Tomatoes require buzz pollination to release pollen from tubular anthers; in Kenya (where imported Bombus bumblebees are restricted), BeeYield supports native solitary/carpenter bee habitat (Xylocopa/Amegilla) and greenhouse microclimate tracking.",
    regionalTrends2026: "Greenhouse and high-tunnel growers pair microclimate monitoring with pollinator-safe IPM and mechanical or native buzz-pollination workflows.",
    economicImpact: "Directly supports truss fertilization, seed count, and marketable fruit weight per square meter.",
    estimatedMarketValueUsdBn: 2.9,
    image: "/images/pollination/maize-horticulture-field-panoramic.jpg",
  },
  "Onions": {
    cropName: "Onions",
    beeDependence: "100% (Seed Production)",
    dependencyPercent: 100,
    optimalHivesPerAcre: "4 to 6 Hives / Acre",
    targetFPA: 48,
    beeyieldAdvantage: "Our high-density hive placement overcomes the natural unattractiveness of onion flowers to ensure full seed set.",
    regionalTrends2026: "Rising demand for hybrid onion seed requires technical pollination mastery.",
    economicImpact: "The primary factor determining seed yield; unpollinated flowers produce no seed.",
    estimatedMarketValueUsdBn: 1.4,
    image: "/images/pollination/maize-horticulture-field-panoramic.jpg",
  },
  "Sisal": {
    cropName: "Sisal",
    beeDependence: "Low (Ecological Support)",
    dependencyPercent: 15,
    optimalHivesPerAcre: "Ecological Placement",
    targetFPA: 4,
    beeyieldAdvantage: "Sisal poles provide critical forage during dearth periods, which BeeYield maps to maintain year-round apiary health.",
    regionalTrends2026: "Sustainable fiber production is increasingly valued, with pollinators playing a key ecosystem role.",
    economicImpact: "Supports the biodiversity necessary for sustainable large-scale plantation management.",
    estimatedMarketValueUsdBn: 0.8,
    image: "/images/pollination/orchard-panorama-mango-citrus-baobab.jpg",
  },
  "Vegetables": {
    cropName: "Vegetables",
    beeDependence: "Essential (85%+)",
    dependencyPercent: 80,
    optimalHivesPerAcre: "2 to 4 Hives / Acre",
    targetFPA: 20,
    beeyieldAdvantage: "Multi-point precision placement optimizes seed setting and market-grade shape.",
    regionalTrends2026: "Intensive horticulture under drip irrigation is expanding rapidly. Managed pollination is essential for consistent size, shape, and yield.",
    economicImpact: "Improves fruit shape, weight uniformity, and seed count across diverse vegetable crops, directly raising market value.",
    estimatedMarketValueUsdBn: 1.9,
    image: "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    galleryImages: [
      "/images/pollination/maize-vegetable-intercrop-drip.jpg",
      "/images/pollination/citrus-papaya-intercrop.jpg",
      "/images/pollination/citrus-papaya-orchard-rows.jpg",
      "/images/pollination/maize-horticulture-field-panoramic.jpg",
    ],
  },
};

export const DASHBOARD_POLLINATION_CROPS = [
  "Maize",
  "Sunflower",
  "Mangoes",
  "Avocados",
  "Beans",
  "Oranges",
  "Citrus",
  "Tomatoes",
  "Onions",
  "Sisal",
  "Vegetables",
] as const;

export const dashboardPollinationCropNames = [...DASHBOARD_POLLINATION_CROPS];

export const dashboardPollinationCropDetails: PollinationCropDetail[] = DASHBOARD_POLLINATION_CROPS.map(
  (name) => beePollinationData[name]
).filter(Boolean);

export const globalPollinationTrends2026 = {
  "Precision Pollination": "Data-driven pollination combining frames-per-acre colony grading, live in-hive IoT sensors, and bloom-timed deployment for verifiable farm outcomes.",
  "Pollinator Forage Corridors": "BeeYield's Project Panda Miti initiative establishing 2,500+ native dryland bee-forage trees (toward a 45,000-tree goal) around Makueni farms and apiaries.",
  "Managed Pollination Services": "A data-backed service model connecting commercial orchards and smallholder growers with sensor-verified honey bee colonies during peak crop bloom."
};
