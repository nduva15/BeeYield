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
    beeDependence: "Supplemental (20%+)",
    dependencyPercent: 20,
    optimalHivesPerAcre: "1 to 2 Hives / Acre",
    targetFPA: 8,
    beeyieldAdvantage: "Pollen scavenging drives intercrop kernel filling and overall yield stability across rows.",
    regionalTrends2026: "Intercropping maize with vegetables under drip irrigation provides continuous forage, optimizing pollination and overall farm yield.",
    economicImpact: "A vital staple and cash crop; managed pollination in maize intercrops improves ear filling and supports companion vegetable crops.",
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
    beeDependence: "100% (High)",
    dependencyPercent: 100,
    optimalHivesPerAcre: "1.5 to 3 Hives / Acre",
    targetFPA: 16,
    beeyieldAdvantage: "Cross-row hybrid flight optimization maximizes seed fill and oil content.",
    regionalTrends2026: "Expansion of sunflower for oil production in arid regions requires resilient, drought-tolerant pollinator management.",
    economicImpact: "Seed set is directly correlated to bee visits; adequate pollination can double oil yield per acre.",
    estimatedMarketValueUsdBn: 2.4,
    image: "/images/pollination/citrus-mango-intercrop.jpg",
    galleryImages: [
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/gateway-solar-node.png",
    ],
  },
  "Sunflowers": {
    cropName: "Sunflowers",
    beeDependence: "High (65%+)",
    dependencyPercent: 100,
    optimalHivesPerAcre: "1.5 to 3 Hives / Acre",
    targetFPA: 16,
    beeyieldAdvantage: "Cross-row hybrid flight optimization maximizes seed fill and oil content.",
    regionalTrends2026: "Expansion of sunflower for oil production in arid regions requires resilient, drought-tolerant pollinator management.",
    economicImpact: "Seed set is directly correlated to bee visits; adequate pollination can double oil yield per acre.",
    estimatedMarketValueUsdBn: 2.4,
    image: "/images/pollination/citrus-mango-intercrop.jpg",
    galleryImages: [
      "/images/pollination/citrus-mango-intercrop.jpg",
      "/images/pollination/gateway-solar-node.png",
    ],
  },
  "Mangoes": {
    cropName: "Mangoes",
    beeDependence: "Essential (90%+)",
    dependencyPercent: 90,
    optimalHivesPerAcre: "2 to 4 Hives / Acre",
    targetFPA: 24,
    beeyieldAdvantage: "Synchronized bloom-burst apiary deployment delivers up to 38% higher fruit set.",
    regionalTrends2026: "Export-quality mangoes require uniform pollination to prevent early fruit drop, a key metric tracked by BeeYield.",
    economicImpact: "Proper pollination increases fruit retention and size, directly boosting export revenues.",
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
    beeDependence: "Essential (90%+)",
    dependencyPercent: 85,
    optimalHivesPerAcre: "2 to 4 Hives / Acre",
    targetFPA: 32,
    beeyieldAdvantage: "Dichogamous daily schedule tracking matches specific male/female flower openings.",
    regionalTrends2026: "Booming export demand requires intensive pollination management to maximize fruit set per tree.",
    economicImpact: "Critical for preventing 'cukes' (seedless fruit) and ensuring market-standard sizes.",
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
    beeDependence: "Moderate (40%+)",
    dependencyPercent: 60,
    optimalHivesPerAcre: "1 to 2 Hives / Acre",
    targetFPA: 12,
    beeyieldAdvantage: "Forager tripping mechanism stimulates maximum flower fertilization and pod count.",
    regionalTrends2026: "Shift towards high-value export varieties necessitates reliable pollination services.",
    economicImpact: "Increases pod fill and seed quality, essential for both consumption and seed production.",
    estimatedMarketValueUsdBn: 1.8,
    image: "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    galleryImages: [
      "/images/pollination/maize-vegetable-intercrop-drip.jpg",
      "/images/pollination/maize-vegetable-intercrop-drip.jpg",
    ],
  },
  "Oranges": {
    cropName: "Oranges",
    beeDependence: "High (70%+)",
    dependencyPercent: 70,
    optimalHivesPerAcre: "2 to 4 Hives / Acre",
    targetFPA: 20,
    beeyieldAdvantage: "Optimized nectar forager activity increases fruit diameter and sweetness.",
    regionalTrends2026: "Citrus greening resilience is bolstered by strong ecosystem services, including pollination.",
    economicImpact: "Improves fruit weight and juice content per hectare.",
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
    beeDependence: "High (75%+)",
    dependencyPercent: 75,
    optimalHivesPerAcre: "2 to 3.5 Hives / Acre",
    targetFPA: 22,
    beeyieldAdvantage: "Targeted flight radius saturation ensures uniform blossom cross-pollination.",
    regionalTrends2026: "Commercial orchards synchronizing citrus and mango bloom management achieve extended forage windows and superior fruit set.",
    economicImpact: "Enhances fruit diameter, rind consistency, and sugar content (Brix) for premium local and export markets.",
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
    optimalHivesPerAcre: "Specialized Management",
    targetFPA: 12,
    beeyieldAdvantage: "BeeYield enables precise monitoring of bumblebee colony health for greenhouse tomato production.",
    regionalTrends2026: "Greenhouse automation integration with biological pollinators is the future of intensive farming.",
    economicImpact: "Essential for fruit set in enclosed environments; directly determines yield per square meter.",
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
  "Precision Pollination™": "A market segment created by BeeYield, where IoT sensors and advanced algorithms ensure exactly the right amount of pollination for every square meter of farm.",
  "Pollinator Depletion Reserve": "BeeYield's initiative to create 'Safe Zones' around industrial farms, restoring 2,500+ trees per region to support wild bee populations.",
  "Pollination-as-a-Service (PaaS)": "By 2026, PaaS is the primary model for commercial beekeeping, with BeeYield's platform acting as the global marketplace for farmers and beekeepers."
};
