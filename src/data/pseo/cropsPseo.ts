import { beePollinationData } from "@/data/beePollinationData";
import type { SEOFaqItem } from "@/components/SEO";

export interface CropDeploymentStep {
  title: string;
  description: string;
}

export interface CropPseoPage {
  slug: string;
  cropName: string;
  /** Base title <= 48 chars so `${title} | BeeYield` fits within 60 chars. */
  title: string;
  /** Meta description targeting 145 to 158 chars. */
  metaDescription: string;
  beeDependence: string;
  dependencyPercent: number;
  optimalHivesPerAcre: string;
  targetFPA: number;
  bloomWindowKenya: string;
  kenyaCounties: string[];
  beeyieldAdvantage: string;
  regionalTrends2026: string;
  economicImpact: string;
  aeoAnswer: string;
  pesticideChecklist: string[];
  deploymentSteps: CropDeploymentStep[];
  image: string;
  galleryImages: string[];
  relatedCropSlugs: string[];
  relatedBlogSlug: string;
  faqs: SEOFaqItem[];
}

interface CropPseoMetaOverride {
  sourceKey: keyof typeof beePollinationData;
  slug: string;
  cropName: string;
  title: string;
  metaDescription: string;
  bloomWindowKenya: string;
  kenyaCounties: string[];
  aeoAnswer: string;
  pesticideChecklist: string[];
  deploymentSteps: CropDeploymentStep[];
  relatedCropSlugs: string[];
  relatedBlogSlug: string;
  faqs: SEOFaqItem[];
}

const CROP_PSEO_OVERRIDES: CropPseoMetaOverride[] = [
  {
    sourceKey: "Mangoes",
    slug: "mangoes",
    cropName: "Mangoes",
    title: "Mango Pollination Guide: Hives & FPA",
    metaDescription:
      "Commercial mango pollination guide for Kenya: 2 to 4 strong hives/acre, 24 target FPA, bloom timing, county suitability & pesticide safety from BeeYield.",
    bloomWindowKenya: "August to October (Eastern & Rift Valley main bloom; minor bloom January to February)",
    kenyaCounties: ["Makueni", "Machakos", "Kitui", "Meru", "Embu", "Kilifi"],
    aeoAnswer:
      "Mango orchards in Kenya need 2 to 4 strong honey bee hives per acre, targeting 24 Frames Per Acre (FPA) to support over 90% bee-dependent panicles. Deliver colonies at 10 to 15% open panicles so foragers lock onto Apple, Ngowe, and Kent blossoms before competing weeds attract them away.",
    pesticideChecklist: [
      "Complete all foliar insecticides and broad-spectrum sprays at least 10 days before hives arrive.",
      "Never apply neonicotinoids or pyrethroids while mango panicles are open during peak foraging.",
      "Schedule mandatory powdery mildew or anthracnose fungicides strictly after dusk (post 18:30 EAT).",
      "Provide clean shaded water troughs within 50 m of apiaries to deter bees from treated drip lines.",
    ],
    deploymentSteps: [
      {
        title: "Pre-Bloom Orchard Audit",
        description:
          "Map Apple, Ngowe, and Kent blocks 14 days prior to panicle opening to verify tree density, wind corridors, and competing forage.",
      },
      {
        title: "Frames-Per-Acre Allocation",
        description:
          "Stage graded Langstroth colonies at 2 to 4 hives/acre (24 target FPA) and place pallets on shaded, level ground along perimeter drives.",
      },
      {
        title: "Peak Bloom Sensor Monitoring",
        description:
          "Deploy colonies at 10 to 15% open bloom and track acoustic foraging activity, hive weight, and ambient temperature in real time.",
      },
      {
        title: "Petal-Drop Retrieval & Report",
        description:
          "Remove colonies promptly at 90% petal drop before post-bloom spray resumes and deliver a verified pollination & fruit-set report.",
      },
    ],
    relatedCropSlugs: ["avocados", "citrus", "vegetables"],
    relatedBlogSlug: "mango-tree-pollination-blooms-to-fruit",
    faqs: [
      {
        question: "How many beehives per acre do mango orchards need in Kenya?",
        answer:
          "Commercial mango blocks typically require 2 to 4 strong beehives per acre, calibrated to 24 Frames Per Acre (FPA), depending on tree spacing, canopy age, and competing wild flora.",
      },
      {
        question: "When is the best time to introduce hives into flowering mangoes?",
        answer:
          "Introduce colonies when 10 to 15% of mango panicles have opened. Placing hives too early diverts bees to weeds, while late placement misses peak receptive hermaphrodite flowers.",
      },
      {
        question: "How much yield increase can managed pollination deliver on mangoes?",
        answer:
          "Synchronized bloom-burst apiary deployment from BeeYield delivers up to 38% higher fruit set, reduces early fruit drop, and improves export-grade size uniformity.",
      },
      {
        question: "Can farmers spray fungicides during mango bloom with bees on site?",
        answer:
          "Avoid all insecticides during bloom. If fungal pressure requires treatment, apply bee-safe fungicides strictly after 18:30 EAT once foragers have returned to the hive.",
      },
    ],
  },
  {
    sourceKey: "Avocados",
    slug: "avocados",
    cropName: "Avocados",
    title: "Avocado Pollination Guide: Hives & FPA",
    metaDescription:
      "Hass and Fuerte avocado pollination guide for Kenya: 2 to 4 hives/acre, 32 target FPA, Type A/B bloom sync, county fit & bee-safe sprays with BeeYield.",
    bloomWindowKenya: "August to November (main highlands bloom) & February to April (secondary flush)",
    kenyaCounties: ["Murang'a", "Kiambu", "Nyeri", "Meru", "Embu", "Nakuru"],
    aeoAnswer:
      "Avocado orchards need 2 to 4 strong beehives per acre, delivering 32 target Frames Per Acre (FPA) to match rapid daily Type A and Type B flower openings. Adequate bee density prevents seedless 'cukes,' maximizes cross-pollination between Hass and Fuerte rows, and secures export-standard fruit sizing.",
    pesticideChecklist: [
      "Halt broad-spectrum insecticide applications 10 to 14 days before introducing pollinator hives.",
      "Eliminate bee-attractive flowering weeds on orchard floors prior to bloom so bees focus on avocado canopy.",
      "Notify the BeeYield apiary manager 48 hours ahead of any emergency foliar spray or micronutrient mist.",
      "Restrict permitted non-insecticidal sprays strictly to late evening after foraging flight ceases.",
    ],
    deploymentSteps: [
      {
        title: "Type A / Type B Block Mapping",
        description:
          "Assess Hass (Type A) and Fuerte or Ettinger (Type B) row ratios to maximize daily cross-pollination overlap.",
      },
      {
        title: "High-Density FPA Staging",
        description:
          "Position 2 to 4 graded colonies per acre (32 target FPA) in sunlit morning clearings to stimulate early flight when flowers open.",
      },
      {
        title: "Dichogamous Flight Tracking",
        description:
          "Use hive sensors to monitor morning and afternoon foraging peaks synchronized with male and female flower phases.",
      },
      {
        title: "Fruit-Set Exit & Audit",
        description:
          "Exit hives cleanly as petal drop concludes and compile colony strength and bloom-window coverage metrics.",
      },
    ],
    relatedCropSlugs: ["mangoes", "citrus", "beans"],
    relatedBlogSlug: "precision-pollination-improves-fruit-crops-bioacoustics-yield-quality",
    faqs: [
      {
        question: "Why do avocados need higher Frames Per Acre than many other fruit trees?",
        answer:
          "Avocado flowers exhibit synchronous dichogamy, opening on strict male and female schedules each day. High colony strength (32 target FPA) ensures dense cross-flower traffic during short receptive windows.",
      },
      {
        question: "How many beehives per acre are recommended for Hass avocado in Kenya?",
        answer:
          "BeeYield recommends 2 to 4 strong hives per acre (32 FPA), with higher stocking toward 4 hives/acre in mature closed canopies or blocks with limited pollinizer rows.",
      },
      {
        question: "Does managed pollination reduce seedless 'cuke' avocados?",
        answer:
          "Yes. Thorough cross-pollination by honey bees ensures complete fertilization, dramatically reducing unmarketable seedless cukes and raising pack-out rates for export.",
      },
      {
        question: "Where in Kenya does BeeYield support avocado pollination?",
        answer:
          "Our precision pollination network supports commercial avocado estates and smallholder aggregations across Murang'a, Kiambu, Nyeri, Meru, Embu, and Nakuru counties.",
      },
    ],
  },
  {
    sourceKey: "Citrus",
    slug: "citrus",
    cropName: "Citrus & Oranges",
    title: "Citrus & Orange Pollination Guide",
    metaDescription:
      "Citrus and orange pollination guide for Kenya: 2 to 3.5 hives/acre, 22 target FPA, Brix & fruit-size gains, county fit & spray safety with BeeYield.",
    bloomWindowKenya: "August to October & February to April (bimodal flowering across irrigated groves)",
    kenyaCounties: ["Makueni", "Machakos", "Kitui", "Kilifi", "Kwale", "Embu"],
    aeoAnswer:
      "Commercial citrus and orange groves need 2 to 3.5 strong beehives per acre, targeting 22 Frames Per Acre (FPA) to saturate blossom rows during peak flowering. Strong honey bee foraging improves cross-pollination, boosts fruit diameter, balances rind consistency, and increases juice sweetness (Brix) across local and export markets.",
    pesticideChecklist: [
      "Suspend foliar insecticides targeting citrus psyllid or aphids at least 7 to 10 days before hive arrival.",
      "Do not spray systemic neonicotinoids through drip irrigation during flowering or immediate pre-bloom.",
      "Conduct weed management and canopy pruning before hives are staged to keep bees undisturbed.",
      "Keep all night-time nutritional foliar applications free of organophosphates and synthetic pyrethroids.",
    ],
    deploymentSteps: [
      {
        title: "Grove & Intercrop Survey",
        description:
          "Evaluate Pixie orange, Washington Navel, lemon, and mango-citrus intercrop layouts to plan uniform flight radii.",
      },
      {
        title: "Calibrated Colony Placement",
        description:
          "Distribute 2 to 3.5 hives/acre (22 target FPA) in staggered clusters facing morning sun for rapid nectar foraging.",
      },
      {
        title: "Nectar Flow & Flight Monitoring",
        description:
          "Track daily colony weight gain and acoustic flight intensity during peak white blossom opening.",
      },
      {
        title: "Post-Bloom Transition",
        description:
          "Coordinate colony exit at petal fall so growers can resume citrus greening vector control without bee loss.",
      },
    ],
    relatedCropSlugs: ["mangoes", "avocados", "vegetables"],
    relatedBlogSlug: "how-precision-pollination-increases-crop-yields-data-driven-agriculture",
    faqs: [
      {
        question: "How many beehives per acre do oranges and citrus need?",
        answer:
          "Oranges and mixed citrus orchards need 2 to 3.5 strong beehives per acre (with up to 4 hives/acre in heavy-canopy orange blocks), targeting 20 to 22 Frames Per Acre.",
      },
      {
        question: "Do self-fertile citrus varieties still benefit from honey bees?",
        answer:
          "Yes. Even partially self-fertile citrus varieties set heavier fruit loads with larger diameter, higher juice content, and better Brix sweetness when actively worked by honey bees.",
      },
      {
        question: "Can citrus and mango orchards share a pollination window?",
        answer:
          "Yes. In counties like Makueni and Machakos, synchronizing citrus and mango bloom management extends continuous forage windows and improves fruit set across both crops.",
      },
      {
        question: "How do I protect bees while managing citrus greening vectors?",
        answer:
          "Schedule vector-control sprays outside the flowering window and halt hive-hazardous insecticides 7 to 10 days before colonies arrive until they exit at petal fall.",
      },
    ],
  },
  {
    sourceKey: "Sunflower",
    slug: "sunflower",
    cropName: "Sunflower",
    title: "Sunflower Pollination Guide: Hives & FPA",
    metaDescription:
      "Commercial sunflower pollination guide for Kenya: 1.5 to 3 hives/acre, 16 target FPA, hybrid seed fill, oil-yield gains & bee safety from BeeYield.",
    bloomWindowKenya: "May to July (long rains crop) & November to January (short rains / irrigated)",
    kenyaCounties: ["Kitui", "Makueni", "Machakos", "Nakuru", "Laikipia", "Meru"],
    aeoAnswer:
      "Sunflower fields require 1.5 to 3 strong beehives per acre, targeting 16 Frames Per Acre (FPA) to achieve complete cross-row pollination across disk florets. Because commercial hybrid oilseed sunflowers are nearly 100% bee-dependent, well-timed colonies placed at 10 to 20% head opening can double oil yield per acre.",
    pesticideChecklist: [
      "Complete pre-bloom bollworm or cutworm treatments before sunflower heads begin opening.",
      "Avoid dust formulations and micro-encapsulated insecticides near blooming heads at all times.",
      "Inspect adjacent maize or vegetable borders for drift risk before scheduling hive delivery.",
      "Ensure clean water stations are established on dryland sites to prevent heat stress in foraging colonies.",
    ],
    deploymentSteps: [
      {
        title: "Hybrid Row Assessment",
        description:
          "Confirm male-fertile and restorer line ratios, block acreage, and prevailing wind direction across open fields.",
      },
      {
        title: "Perimeter & Lane Distribution",
        description:
          "Place 1.5 to 3 hives/acre (16 target FPA) in spaced groups every 150 to 200 m so bees cover central heads uniformly.",
      },
      {
        title: "Disk-Floret Foraging Telemetry",
        description:
          "Monitor daily pollen inflow and colony weight surges as disk florets open progressively from outer ring inward.",
      },
      {
        title: "Head-Maturation Exit",
        description:
          "Remove colonies once disk florets dry and ray petals drop, delivering a field coverage and oil-potential summary.",
      },
    ],
    relatedCropSlugs: ["maize", "beans", "onions"],
    relatedBlogSlug: "why-10-frame-hives-mean-better-pollination",
    faqs: [
      {
        question: "How many beehives per acre does sunflower need for maximum oil yield?",
        answer:
          "BeeYield recommends 1.5 to 3 strong hives per acre (16 target FPA), scaling toward 3 hives/acre for hybrid seed production or large contiguous oilseed blocks.",
      },
      {
        question: "What happens if sunflower fields lack enough honey bees?",
        answer:
          "Under-pollinated sunflower heads develop empty, shriveled center seeds ('blind heads'), sharply lowering grain weight, germination rate, and extractable oil per acre.",
      },
      {
        question: "When should hives be moved onto sunflower farms?",
        answer:
          "Deliver hives at 10 to 20% open flower heads so bees establish strong foraging fidelity as successive rings of disk florets shed pollen.",
      },
      {
        question: "Are sunflower farms suited to arid and semi-arid Kenyan counties?",
        answer:
          "Yes. Drought-tolerant oilseed sunflowers thrive across Kitui, Makueni, Machakos, and Laikipia when paired with properly hydrated, shade-managed bee colonies.",
      },
    ],
  },
  {
    sourceKey: "Maize",
    slug: "maize",
    cropName: "Maize",
    title: "Maize Intercrop Pollination Guide",
    metaDescription:
      "Maize intercrop pollination guide for Kenya: 1 to 2 hives/acre, 8 target FPA, tassel pollen scavenging, companion vegetable boosts & spray safety.",
    bloomWindowKenya: "May to June (long rains tasseling) & November to December (short rains tasseling)",
    kenyaCounties: ["Makueni", "Machakos", "Trans Nzoia", "Uasin Gishu", "Nakuru", "Meru"],
    aeoAnswer:
      "While maize is primarily wind-pollinated, maize intercropped with beans, pumpkins, or vegetables benefits from 1 to 2 strong beehives per acre (8 target FPA). Supplemental pollen scavenging supports kernel filling under humid morning conditions and drives major yield gains across flowering companion crops.",
    pesticideChecklist: [
      "Complete fall armyworm foliar sprays before maize tassels emerge and begin shedding pollen.",
      "Do not apply insecticide granules or sprays directly onto tassels while bees collect pollen.",
      "Coordinate intercrop spray calendars so companion beans or cucurbits remain free of pyrethroids at bloom.",
      "Use targeted, dusk-only biological controls if late-season pest pressure exceeds economic thresholds.",
    ],
    deploymentSteps: [
      {
        title: "Intercrop System Audit",
        description:
          "Inventory maize spacing alongside companion legumes, gourds, or drip-irrigated vegetables to set forage targets.",
      },
      {
        title: "Edge-Row Colony Staging",
        description:
          "Place 1 to 2 strong colonies/acre (8 target FPA) along shaded farm borders away from heavy tractor lanes.",
      },
      {
        title: "Tasseling & Companion Tracking",
        description:
          "Monitor morning pollen foraging bursts across maize tassels and afternoon nectar visits on intercropped rows.",
      },
      {
        title: "Post-Silking Harvest Prep",
        description:
          "Relocate or step down colony density after silk browning and companion pod/fruit set conclude.",
      },
    ],
    relatedCropSlugs: ["beans", "sunflower", "vegetables"],
    relatedBlogSlug: "from-drip-irrigation-to-precision-pollination-future-of-crop-yields",
    faqs: [
      {
        question: "Do honey bees pollinate maize fields?",
        answer:
          "Maize is mainly wind-pollinated, but honey bees actively collect abundant morning pollen from maize tassels, providing supplemental kernel-fill stability and pollinating companion crops.",
      },
      {
        question: "How many beehives per acre fit a maize-vegetable intercrop?",
        answer:
          "BeeYield recommends 1 to 2 hives per acre (8 target FPA) for maize intercrops, increasing density if high-value cucurbits or vegetables dominate the companion rows.",
      },
      {
        question: "Why is maize tassel safety critical for Kenyan beekeepers?",
        answer:
          "Because bees gather large volumes of maize pollen for brood nutrition, spraying fall armyworm insecticides on open tassels can cause severe colony losses.",
      },
      {
        question: "Does drip-irrigated maize intercropping improve bee health?",
        answer:
          "Yes. Pairing maize with drip-irrigated vegetables provides continuous multi-species pollen and nectar, stabilizing colony strength and lifting whole-farm revenue.",
      },
    ],
  },
  {
    sourceKey: "Beans",
    slug: "beans",
    cropName: "Beans",
    title: "Bean Pollination Guide: Hives & FPA",
    metaDescription:
      "Commercial bean pollination guide for Kenya: 1 to 2 hives/acre, 12 target FPA, pod-fill gains, French & dry bean bloom timing & spray safety with BeeYield.",
    bloomWindowKenya: "April to June (long rains flowering) & October to December (short rains flowering)",
    kenyaCounties: ["Machakos", "Makueni", "Meru", "Kirinyaga", "Nakuru", "Laikipia"],
    aeoAnswer:
      "Bean fields in Kenya need 1 to 2 strong beehives per acre, targeting 12 Frames Per Acre (FPA) to stimulate flower tripping and complete fertilization. Whether growing French beans for export or dry common beans for seed, managed honey bees increase pod count per plant, uniform pod fill, and seed viability.",
    pesticideChecklist: [
      "Complete bean fly and thrips treatments before first blossoms open across the crop canopy.",
      "Prohibit broad-spectrum foliar insecticides during peak morning flower-tripping hours (07:00 to 13:00).",
      "Select bee-compatible biopesticides when managing pod borers and apply exclusively after dusk.",
      "Confirm safe buffer distances from adjacent sprayed horticultural plots before hive delivery.",
    ],
    deploymentSteps: [
      {
        title: "Variety & Export Spec Review",
        description:
          "Distinguish dry bush beans, runner beans, and export French beans to align pollination intensity with pod-uniformity targets.",
      },
      {
        title: "Staged Field Placement",
        description:
          "Install 1 to 2 hives/acre (12 target FPA) on raised stands along windbreaks at 5 to 10% initial flowering.",
      },
      {
        title: "Flower-Tripping Verification",
        description:
          "Track daily acoustic flight rhythms to verify active foraging during warm morning bloom windows.",
      },
      {
        title: "Pod-Set Closure & Report",
        description:
          "Withdraw colonies once primary flush sets pods and document colony strength plus bloom coverage.",
      },
    ],
    relatedCropSlugs: ["vegetables", "maize", "sunflower"],
    relatedBlogSlug: "importance-of-pollination-in-kenyan-agriculture",
    faqs: [
      {
        question: "How many beehives per acre do beans require in Kenya?",
        answer:
          "BeeYield recommends 1 to 2 strong beehives per acre (12 target FPA) for common and French beans, with higher placement toward 2 hives/acre for hybrid seed blocks.",
      },
      {
        question: "Do beans benefit from honey bees if they can self-pollinate?",
        answer:
          "Yes. Honey bee foraging trips bean blossoms mechanically, raising fertilization success, increasing pods per node, and producing straighter, more uniform export pods.",
      },
      {
        question: "When should hives arrive on a bean farm?",
        answer:
          "Place colonies just as 5 to 10% of plants show open flowers so bees work the full primary flush rather than missing early receptive blooms.",
      },
      {
        question: "What spray rules keep bees safe on export French bean blocks?",
        answer:
          "Avoid daytime insecticides completely during bloom, rely on pre-bloom pest suppression, and restrict essential biological or fungicidal sprays to dusk after foraging stops.",
      },
    ],
  },
  {
    sourceKey: "Tomatoes",
    slug: "tomatoes",
    cropName: "Tomatoes",
    title: "Tomato Pollination Guide: Greenhouse & FPA",
    metaDescription:
      "Tomato pollination guide for Kenya: specialized buzz pollination, 12 target FPA, greenhouse & open-field tips, county fit & spray safety from BeeYield.",
    bloomWindowKenya: "Year-round in irrigated greenhouses & high-tunnel blocks; bimodal outdoors",
    kenyaCounties: ["Kajiado", "Kirinyaga", "Nakuru", "Kiambu", "Machakos", "Makueni"],
    aeoAnswer:
      "Tomatoes rely on specialized buzz pollination rather than standard honey bee nectar foraging, targeting roughly 12 Frames Per Acre (FPA) equivalent colony vigor under controlled greenhouse or open-field management. Proper vibrating pollination releases trapped pollen from tubular anthers, directly boosting fruit set, seed count, and marketable weight per square meter.",
    pesticideChecklist: [
      "Follow strict greenhouse re-entry intervals and halt toxic sprays for Tuta absoluta before introducing pollinators.",
      "Ventilate shade houses safely and close hive entrances temporarily during approved late-evening treatments.",
      "Avoid dusty sulfur applications on open tomato blossoms during active daytime pollination.",
      "Use integrated pest management (sticky traps and biologicals) to protect enclosed colonies year-round.",
    ],
    deploymentSteps: [
      {
        title: "Structure & Ventilation Audit",
        description:
          "Inspect greenhouse netting, temperature peaks, and humidity profiles to confirm pollinator-friendly conditions.",
      },
      {
        title: "Specialized Colony Sizing",
        description:
          "Match specialized buzz-pollinator colony counts (12 FPA equivalent vigor) to truss density and planting area.",
      },
      {
        title: "Vibration & Health Monitoring",
        description:
          "Track colony foraging frequency, internal hive temperature, and bruising marks on tomato anther cones.",
      },
      {
        title: "Crop-Cycle Rotation",
        description:
          "Refresh or rotate managed colonies as crop trusses turn over to sustain uniform fruit set across harvest flushes.",
      },
    ],
    relatedCropSlugs: ["vegetables", "beans", "onions"],
    relatedBlogSlug: "best-practices-before-during-and-after-bloom",
    faqs: [
      {
        question: "Why do tomatoes need specialized buzz pollination?",
        answer:
          "Tomato anthers hold pollen inside tubular pores that require high-frequency flight-muscle vibration ('buzzing') to release. Specialized management ensures full fertilization and heavier fruit.",
      },
      {
        question: "How does BeeYield monitor greenhouse tomato pollinators?",
        answer:
          "BeeYield combines temperature, humidity, and acoustic sensors to verify daily colony health inside enclosed greenhouses where heat stress can otherwise suppress foraging.",
      },
      {
        question: "Can farmers replace manual blossom shaking with managed pollinators?",
        answer:
          "Yes. Properly managed buzz pollination delivers consistent truss fertilization with far less labor cost and higher fruit uniformity than manual shaking or hormone sprays.",
      },
      {
        question: "Which Kenyan counties lead in greenhouse tomato production?",
        answer:
          "Commercial greenhouse and drip-irrigated tomato hubs include Kajiado, Kirinyaga, Nakuru, Kiambu, Machakos, and Makueni counties.",
      },
    ],
  },
  {
    sourceKey: "Onions",
    slug: "onions",
    cropName: "Onions",
    title: "Onion Seed Pollination Guide: Hives & FPA",
    metaDescription:
      "Onion seed pollination guide for Kenya: 4 to 6 hives/acre, 48 target FPA, overcoming low nectar attractiveness & maximizing hybrid seed set with BeeYield.",
    bloomWindowKenya: "June to September (highland & irrigated seed-crop umbel flowering)",
    kenyaCounties: ["Kajiado", "Laikipia", "Meru", "Nakuru", "Isiolo", "Nyeri"],
    aeoAnswer:
      "Hybrid onion seed crops require 4 to 6 strong beehives per acre, targeting 48 Frames Per Acre (FPA) to overcome the low attractiveness of onion umbels. Because onion seed set is 100% insect-dependent, high-density colony placement timed to 15 to 20% umbel opening is the primary driver of commercial seed yield.",
    pesticideChecklist: [
      "Control onion thrips and downy mildew prior to umbel opening so bees encounter clean nectar.",
      "Do not apply pyrethroids, carbamates, or organophosphates during the entire 4-week umbel bloom.",
      "Mow nearby competing wild flowers before hive arrival so bees stay focused on onion seed rows.",
      "Supply shaded clean water close to high-density apiary pallets in hot dryland seed valleys.",
    ],
    deploymentSteps: [
      {
        title: "Seed-Row & Male-Sterile Check",
        description:
          "Verify male-sterile and fertile line spacing plus competing forage crops within a 2 km flight radius.",
      },
      {
        title: "High-Density 48 FPA Staging",
        description:
          "Deploy 4 to 6 strong colonies/acre (48 target FPA) in staggered waves to maintain consistent umbel visitation.",
      },
      {
        title: "Foraging Fidelity Verification",
        description:
          "Use live colony telemetry and visual umbel counts to confirm bees are actively crossing male and female rows.",
      },
      {
        title: "Seed-Head Set Exit",
        description:
          "Remove colonies promptly as umbel florets dry and turn brown, providing a detailed pollination density log.",
      },
    ],
    relatedCropSlugs: ["vegetables", "sunflower", "tomatoes"],
    relatedBlogSlug: "hive-quality-over-quantity-future-of-pollination-lessons-from-mango-orchards",
    faqs: [
      {
        question: "Why do onion seed crops need 4 to 6 beehives per acre?",
        answer:
          "Onion nectar contains high potassium levels that make flowers less attractive to honey bees. High-density placement (4 to 6 hives/acre, 48 FPA) ensures complete visitation across every umbel.",
      },
      {
        question: "What happens if onion seed plots have weak pollination?",
        answer:
          "Unpollinated onion florets produce zero seed. Poor visitation results in partial umbels, sharply reduced germination rates, and major financial loss on hybrid seed contracts.",
      },
      {
        question: "Do bulb onions (for fresh market) need beehive pollination?",
        answer:
          "No. Bulb onions are harvested before flowering. Managed beehive pollination is specifically essential for growers producing open-pollinated or hybrid onion seed.",
      },
      {
        question: "How should hives be timed for hybrid onion seed production?",
        answer:
          "Stage the first wave of hives at 15 to 20% umbel opening, with optional reinforcement colonies added at peak bloom to prevent bee drift to competing flora.",
      },
    ],
  },
  {
    sourceKey: "Sisal",
    slug: "sisal",
    cropName: "Sisal",
    title: "Sisal Apiary & Ecological Forage Guide",
    metaDescription:
      "Sisal estate beekeeping guide for Kenya: ecological hive placement, 4 target FPA, dearth-period forage mapping & estate biodiversity with BeeYield.",
    bloomWindowKenya: "Asynchronous estate poling year-round, peaking in dry dearth periods",
    kenyaCounties: ["Kilifi", "Taita Taveta", "Makueni", "Machakos", "Baringo", "Laikipia"],
    aeoAnswer:
      "Sisal plantations do not require intensive crop pollination but support ecological hive placement at around 4 Frames Per Acre (FPA) equivalent. Towering sisal poles produce abundant nectar and pollen during dry dearth periods, making them strategic reserve zones for year-round colony strength and sustainable estate biodiversity.",
    pesticideChecklist: [
      "Keep herbicide drift away from flowering sisal poles and bordering acacia safe zones.",
      "Map and isolate any nursery insecticide applications at least 500 m from ecological apiaries.",
      "Avoid controlled brush burning near flowering poles or shaded hive stands during dry months.",
      "Maintain permanent clean water troughs across estate blocks to support colonies in dry seasons.",
    ],
    deploymentSteps: [
      {
        title: "Poling & Dearth-Period Mapping",
        description:
          "Survey estate blocks to locate maturing sisal poles and complementary acacia or wildflower safe zones.",
      },
      {
        title: "Ecological Reserve Placement",
        description:
          "Stage colonies along shaded estate margins (4 FPA equivalent) with safe vehicle access for periodic inspections.",
      },
      {
        title: "Forage-Reserve Telemetry",
        description:
          "Monitor colony weight retention and brood stability through dry seasons when surrounding crops have stopped blooming.",
      },
      {
        title: "Seasonal Crop Rotation",
        description:
          "Deploy rested, high-strength colonies out of sisal reserves directly onto mango, citrus, or sunflower blooms.",
      },
    ],
    relatedCropSlugs: ["mangoes", "citrus", "sunflower"],
    relatedBlogSlug: "connecting-pollinator-activity-to-fruit-crop-performance-ndvi-ai",
    faqs: [
      {
        question: "Why place beehives on sisal plantations if sisal is low bee-dependence?",
        answer:
          "Sisal poles flower heavily during dry dearth periods when other forage disappears. Ecological placement keeps colonies strong year-round so they are ready for high-value fruit bloom.",
      },
      {
        question: "What stocking rate fits ecological sisal beekeeping?",
        answer:
          "Rather than high-density commercial pollination, BeeYield uses ecological placement (~4 FPA equivalent) spaced to match natural poling density and protect estate biodiversity.",
      },
      {
        question: "Does sisal produce honey?",
        answer:
          "Sisal nectar supports brood buildup and colony survival during dearth periods; beekeepers typically blend or manage harvest timing carefully to preserve colony reserves.",
      },
      {
        question: "How does sisal support BeeYield's Pollinator Depletion Reserve?",
        answer:
          "Large sisal estates provide low-disturbance safe zones where wild and managed bees thrive alongside native tree restoration initiatives across arid Kenyan counties.",
      },
    ],
  },
  {
    sourceKey: "Vegetables",
    slug: "vegetables",
    cropName: "Vegetables",
    title: "Vegetable Pollination Guide: Hives & FPA",
    metaDescription:
      "Commercial vegetable pollination guide for Kenya: 2 to 4 hives/acre, 20 target FPA, cucurbit & fruiting veggie sizing, county fit & bee-safe spray rules.",
    bloomWindowKenya: "Year-round under drip irrigation; peak open-field flushes April to June & Oct to Dec",
    kenyaCounties: ["Kajiado", "Machakos", "Makueni", "Meru", "Kirinyaga", "Nakuru"],
    aeoAnswer:
      "Fruiting and cucurbit vegetables (such as watermelon, courgette, cucumber, pumpkin, and peppers) need 2 to 4 strong beehives per acre, targeting 20 Frames Per Acre (FPA). Because misshapen or aborted fruit often signals poor pollen transfer, multi-point hive placement secures uniform size, higher pack-out weight, and reliable seed set.",
    pesticideChecklist: [
      "Complete sucking-pest sprays (whiteflies, aphids, mites) before flowering opens on drip beds.",
      "Never apply insecticides to open cucurbit or pepper blossoms during active morning foraging.",
      "Time any essential biological fungicides strictly after dusk when blossoms begin closing.",
      "Verify that drip fertigation lines do not carry systemic bee-toxic insecticides during bloom.",
    ],
    deploymentSteps: [
      {
        title: "Plot & Crop-Mix Audit",
        description:
          "Review melon, squash, pepper, or brassica seed plots to map blossom windows and overlapping harvest blocks.",
      },
      {
        title: "Multi-Point Block Placement",
        description:
          "Space 2 to 4 hives/acre (20 target FPA) evenly across irrigated blocks so short-range flights cover every row.",
      },
      {
        title: "Morning Anthesis Tracking",
        description:
          "Monitor peak morning flight activity when female cucurbit blossoms are briefly open and most receptive.",
      },
      {
        title: "Uniformity & Harvest Handover",
        description:
          "Remove colonies at fruit-set closure and provide field-level telemetry covering colony vigor and bloom hours.",
      },
    ],
    relatedCropSlugs: ["beans", "tomatoes", "onions"],
    relatedBlogSlug: "from-drip-irrigation-to-precision-pollination-future-of-crop-yields",
    faqs: [
      {
        question: "How many beehives per acre do fruiting vegetables need in Kenya?",
        answer:
          "Most bee-dependent vegetables and cucurbits (watermelon, cucumber, pumpkin, courgette) require 2 to 4 strong beehives per acre, targeting 20 Frames Per Acre (FPA).",
      },
      {
        question: "Why do watermelons and courgettes grow misshapen?",
        answer:
          "Misshapen or bottlenecked cucurbits are caused by incomplete pollination where fewer pollen grains reach the stigma. Adding strong bees eliminates uneven fruit development.",
      },
      {
        question: "When should hives be placed on irrigated vegetable plots?",
        answer:
          "Deliver hives at 10% open bloom, which is especially important for cucurbits whose individual flowers stay receptive for only a single morning window.",
      },
      {
        question: "Can drip-irrigated vegetable farms host bees year-round?",
        answer:
          "Yes. Staggered planting schedules provide continuous forage, provided growers follow strict bee-safe dusk spray protocols and IPM practices.",
      },
    ],
  },
];

export const CROP_PSEO_PAGES: CropPseoPage[] = CROP_PSEO_OVERRIDES.map((override) => {
  const base = beePollinationData[override.sourceKey];
  if (!base) {
    throw new Error(`Missing beePollinationData entry for key: ${override.sourceKey}`);
  }
  const uniqueGallery = Array.from(
    new Set([base.image, ...(base.galleryImages ?? [])].filter(Boolean))
  );

  return {
    slug: override.slug,
    cropName: override.cropName,
    title: override.title,
    metaDescription: override.metaDescription,
    beeDependence: base.beeDependence,
    dependencyPercent: base.dependencyPercent ?? 70,
    optimalHivesPerAcre: base.optimalHivesPerAcre,
    targetFPA: base.targetFPA ?? 16,
    bloomWindowKenya: override.bloomWindowKenya,
    kenyaCounties: override.kenyaCounties,
    beeyieldAdvantage: base.beeyieldAdvantage,
    regionalTrends2026: base.regionalTrends2026 ?? "",
    economicImpact: base.economicImpact ?? "",
    aeoAnswer: override.aeoAnswer,
    pesticideChecklist: override.pesticideChecklist,
    deploymentSteps: override.deploymentSteps,
    image: base.image,
    galleryImages: uniqueGallery,
    relatedCropSlugs: override.relatedCropSlugs,
    relatedBlogSlug: override.relatedBlogSlug,
    faqs: override.faqs,
  };
});

export const CROP_PSEO_SLUGS: string[] = CROP_PSEO_PAGES.map((c) => c.slug);

const CROP_PSEO_BY_SLUG = new Map<string, CropPseoPage>(
  CROP_PSEO_PAGES.map((page) => [page.slug.toLowerCase(), page])
);

export function getCropPseoBySlug(slug: string | undefined): CropPseoPage | undefined {
  if (!slug) return undefined;
  return CROP_PSEO_BY_SLUG.get(slug.toLowerCase().trim());
}
