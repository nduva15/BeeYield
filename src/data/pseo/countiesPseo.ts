import type { SEOFaqItem } from "@/components/SEO";

export interface CountyDeploymentStep {
  title: string;
  description: string;
}

export interface CountyCropStocking {
  cropSlug: string;
  cropLabel: string;
  hivesPerAcre: string;
  targetFPA: number;
  bloomTiming: string;
  localNotes: string;
}

export interface CountyPseoPage {
  slug: string;
  countyName: string;
  region: string;
  /** Base title <= 48 chars so `${title} | BeeYield` fits within 60 chars. */
  title: string;
  /** Meta description <= 160 chars featuring "Your partner in pollination". */
  metaDescription: string;
  elevationRangeM: string;
  climateZone: string;
  distanceFromKibweziKm: string;
  /** Primary crop slugs, each valid in CROP_PSEO_SLUGS. */
  primaryCrops: string[];
  cropStockingMatrix: CountyCropStocking[];
  peakBloomMonths: string;
  agronomyOverview: string;
  forageAndEcology: string;
  deploymentNotes: string;
  localChallenges: string[];
  deploymentSteps: CountyDeploymentStep[];
  aeoAnswer: string;
  relatedCountySlugs: string[];
  relatedBlogSlug: string;
  relatedBlogTitle: string;
  faqs: SEOFaqItem[];
  updatedAt: string;
  indexable: boolean;
}

export const COUNTY_PSEO_PAGES: CountyPseoPage[] = [
  {
    slug: "makueni",
    countyName: "Makueni",
    region: "Lower Eastern Semi-Arid Corridor",
    title: "Makueni Pollination: Mango & Citrus Hives",
    metaDescription:
      "BeeYield, your partner in pollination in Makueni County: graded hives for mango, citrus, and beans with 21 live IoT units from Kibwezi HQ.",
    elevationRangeM: "500 to 1,900 m",
    climateZone: "Semi-arid dryland lowlands (Kibwezi, Makindu) to sub-humid hills (Mbooni, Kilungu)",
    distanceFromKibweziKm: "0 to 95 km (BeeYield Kibwezi HQ)",
    primaryCrops: ["mangoes", "citrus", "beans", "maize", "sunflower", "vegetables"],
    cropStockingMatrix: [
      {
        cropSlug: "mangoes",
        cropLabel: "Mangoes (Apple & Ngowe)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 24,
        bloomTiming: "August to October main flush; January to February minor flush",
        localNotes: "Stage colonies at 10 to 15% panicle opening along windbreaks in Kibwezi, Wote, and Emali.",
      },
      {
        cropSlug: "citrus",
        cropLabel: "Citrus & Pixie Oranges",
        hivesPerAcre: "2 to 3.5 hives/acre",
        targetFPA: 22,
        bloomTiming: "August to October & February to April",
        localNotes: "Synchronized mango-citrus blocks extend continuous nectar flow and raise Brix sweetness.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Dry & Green Beans",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to May & November to December",
        localNotes: "Short-rains bean blocks benefit from early morning flower tripping under warm dryland sun.",
      },
      {
        cropSlug: "sunflower",
        cropLabel: "Oilseed Sunflower",
        hivesPerAcre: "1.5 to 3 hives/acre",
        targetFPA: 16,
        bloomTiming: "May to July & December to January",
        localNotes: "High-temperature foraging lines fill central disk florets across dryland rotational plots.",
      },
    ],
    peakBloomMonths: "August to October (mango & citrus main bloom); November to January (beans, maize & short-rains sunflower); February to April (irrigated citrus)",
    agronomyOverview:
      "Makueni County is BeeYield's founding agricultural corridor, anchored by our Kibwezi Farm headquarters established in December 2020. Across Kibwezi, Makindu, Mtito Andei, Wote, and Kaiti, commercial orchards of Apple and Ngowe mangoes grow alongside Pixie oranges, dryland beans, sunflowers, and drip-irrigated vegetables. Across 105+ pollinated acres in Makueni, BeeYield deploys 140+ active managed Langstroth hives (across 184 Kibwezi stands) and 21 live IoT units (20 Apisense VitalSensors plus 1 BeeYield PLIP weight-scale station) to verify colony foraging strength throughout flowering, delivering 9 to 18% observed yield increases on partner mango orchards.",
    forageAndEcology:
      "Between commercial crop blooms, colonies in Makueni sustain brood strength on indigenous dryland flora including Acacia tortilis, Acacia mellifera, Commiphora, Melia volkensii, and neem, reinforced by 2,500+ native trees already planted through Project Panda Miti toward a 45,000-tree county goal. Shading apiaries under acacia canopy cools hive surfaces by up to 6 C during 38 C afternoon peaks, preserving worker longevity and keeping honey moisture naturally low (16.8% 2026 average).",
    deploymentNotes:
      "Because BeeYield operates directly out of Kibwezi, Makueni orchards receive same-night pre-dawn delivery with minimal transit heat stress. Colonies are transported in ventilated screened Langstroth boxes between 20:00 and 05:00 EAT, mounted on greased anti-termite stands with galvanized honey-badger shields, and paired with shaded 50 m water troughs before morning flight begins.",
    localChallenges: [
      "Midday heat above 35 C in Kibwezi and Makindu reduces flight unless hives sit under dappled shade near clean water.",
      "Honey badgers and driver ants require elevated metal-collared stands and greased legs to prevent nocturnal brood theft.",
      "Pre-bloom mango anthracnose and hopper sprays must finish 10 days before hive arrival to prevent forager loss.",
      "Dry-season dearth between April and July demands our 50/50 ethical honey reserve so colonies enter August bloom at 10+ active frames.",
    ],
    deploymentSteps: [
      {
        title: "Kibwezi Orchard Reconnaissance",
        description:
          "Inspect mango, citrus, or intercrop blocks 14 days before panicle break to map shade corridors, water troughs, and neighbor spray schedules.",
      },
      {
        title: "Frames-Per-Acre Grading",
        description:
          "Select 10-frame to 16-frame Apis mellifera scutellata colonies graded to hit 22 to 24 FPA on tree fruit or 12 to 16 FPA on field crops.",
      },
      {
        title: "Live Telemetry Activation",
        description:
          "Track Apisense brood temperature (34 to 36 C) and PLIP weight changes across the 3-to-4 week bloom window via the BeeYield Dashboard.",
      },
      {
        title: "Petal-Drop Retrieval & Audit",
        description:
          "Remove colonies promptly at 90% petal drop before post-bloom sprays resume and deliver a verified pollination coverage summary.",
      },
    ],
    aeoAnswer:
      "Makueni orchards need 2 to 4 strong hives per acre (24 target FPA) for Apple and Ngowe mangoes and 2 to 3.5 hives per acre (22 FPA) for citrus. Operated from Kibwezi HQ, BeeYield stages graded, sensor-monitored colonies at 10 to 15% open bloom, supporting 9 to 18% observed yield lifts across Makueni farms.",
    relatedCountySlugs: ["machakos", "kajiado", "kilifi"],
    relatedBlogSlug: "mango-tree-pollination-blooms-to-fruit",
    relatedBlogTitle: "Mango Tree Pollination: From Blooms to Fruit Set",
    faqs: [
      {
        question: "How fast can BeeYield deploy hives to farms in Makueni County?",
        answer:
          "Because our primary apiaries and 184 hive stands sit in Kibwezi, Makueni farms can schedule pre-bloom reconnaissance 14 days ahead and receive overnight pre-dawn hive delivery within hours of 10% bloom.",
      },
      {
        question: "Which Makueni sub-counties are best suited for commercial mango and citrus pollination?",
        answer:
          "We actively service orchards across Kibwezi, Makindu, Mtito Andei, Wote, Kathonzweni, Emali, and Mbooni foothills, adjusting water and shade stations for elevation.",
      },
      {
        question: "How do Makueni hives handle extreme dry-season temperatures?",
        answer:
          "All deployed colonies use local heat-adapted Apis mellifera scutellata stock, ventilated timber roofs, acacia canopy shade, and clean on-site water stations monitored via live hive sensors.",
      },
      {
        question: "Can smallholder mango growers in Makueni share a pollination block?",
        answer:
          "Yes. Neighboring growers along contiguous orchard corridors in Makueni can aggregate acreage into a single calibrated FPA deployment plan with shared spray-free bloom windows.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "machakos",
    countyName: "Machakos",
    region: "Lower Eastern Highlands & Transitional Plains",
    title: "Machakos Pollination: Mango, Citrus & Beans",
    metaDescription:
      "BeeYield, your partner in pollination in Machakos County: calibrated hives for mango, citrus, French beans, and irrigated vegetables from Kibwezi.",
    elevationRangeM: "1,000 to 2,100 m",
    climateZone: "Semi-arid plains (Yatta, Mwala) to sub-humid granite hills (Kangundo, Matungulu)",
    distanceFromKibweziKm: "110 to 180 km via A109 Mombasa-Nairobi Highway",
    primaryCrops: ["mangoes", "citrus", "beans", "vegetables", "maize", "sunflower"],
    cropStockingMatrix: [
      {
        cropSlug: "mangoes",
        cropLabel: "Mangoes (Yatta & Mwala)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 24,
        bloomTiming: "August to October",
        localNotes: "Hillside mango blocks require staggered perimeter placement to balance morning wind drafts.",
      },
      {
        cropSlug: "beans",
        cropLabel: "French & Dry Beans",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December",
        localNotes: "Export French bean plots along Yatta canal need strict evening-only fungicide schedules.",
      },
      {
        cropSlug: "citrus",
        cropLabel: "Citrus & Oranges",
        hivesPerAcre: "2 to 3.5 hives/acre",
        targetFPA: 22,
        bloomTiming: "August to October & February to March",
        localNotes: "Irrigated Kangundo and Mwala orchards gain higher fruit weight and juice Brix.",
      },
      {
        cropSlug: "vegetables",
        cropLabel: "Cucurbits & Irrigated Vegetables",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 20,
        bloomTiming: "Year-round along Yatta & Athi river irrigation",
        localNotes: "Morning-receptive watermelon and courgette flowers require active 07:00 to 11:00 flight.",
      },
    ],
    peakBloomMonths: "August to October (Yatta & Mwala mangoes); April to June & October to December (beans and maize intercrops); year-round along canal irrigation",
    agronomyOverview:
      "Machakos County bridges semi-arid fruit belts in Mwala, Yatta, and Masii with cooler, densely cultivated hills in Kangundo, Kathiani, and Matungulu. Commercial mango growers, export French bean outgrowers along the Yatta furrow, and drip-irrigated vegetable farms rely on reliable insect pollination to convert heavy blossom flushes into uniform, export-grade harvests. BeeYield brings graded, sensor-monitored Langstroth colonies directly from Kibwezi to eliminate weak-box guesswork across Machakos.",
    forageAndEcology:
      "Machakos landscapes feature croton, grevillea windbreaks, wild acacia, jacaranda, and riverine vegetation along the Athi and Thwake basins. Because neighboring smallholdings often sit tightly clustered in Kangundo and Kathiani, BeeYield maps competing wildflower blooms and adjacent farm spray calendars before positioning apiary pallets inside calm, fenced perimeter buffers.",
    deploymentNotes:
      "Colonies travel north from Kibwezi along the A109 highway overnight in 2.5 to 3.5 hours, arriving before sunrise so bees orient calmly to Machakos landmarks at first light. Pallets are anchored away from livestock footpaths and road dust, with acoustic and thermal sensors confirming stable brood warmth after transport.",
    localChallenges: [
      "Smallholder plot fragmentation in Kangundo and Kathiani increases pesticide drift risk from neighboring vegetable blocks.",
      "Cool night breezes on Mua and Iveti ridges slow early flight unless hives face east toward morning sun.",
      "Seasonal water scarcity in Yatta and Mwala requires dedicated shaded drinking troughs near apiary stands.",
      "Export French bean contracts demand strict pre-harvest intervals that must be coordinated with bloom-time colony safety.",
    ],
    deploymentSteps: [
      {
        title: "Plot & Neighbor Spray Mapping",
        description:
          "Audit block boundaries and adjacent farm schedules 10 to 14 days ahead to establish safe pollinator buffer zones.",
      },
      {
        title: "East-Facing Sunrise Staging",
        description:
          "Orient hive entrances east-southeast on raised stands to trigger early-morning foraging on bean and mango blossoms.",
      },
      {
        title: "Acoustic & Weight Verification",
        description:
          "Monitor daily nectar inflow and brood-temperature stability across flowering peaks from the BeeYield Dashboard.",
      },
      {
        title: "Synchronized Post-Bloom Exit",
        description:
          "Retrieve hives cleanly after petal drop and deliver block-level colony performance metrics.",
      },
    ],
    aeoAnswer:
      "Machakos farms require 2 to 4 hives per acre (24 FPA) for Yatta and Mwala mangoes, 1 to 2 hives per acre (12 FPA) for French beans, and 2 to 4 hives per acre (20 FPA) for cucurbits. BeeYield delivers graded colonies overnight from Kibwezi with sensor-tracked foraging proof.",
    relatedCountySlugs: ["makueni", "kiambu", "embu"],
    relatedBlogSlug: "from-drip-irrigation-to-precision-pollination-future-of-crop-yields",
    relatedBlogTitle: "From Drip Irrigation to Precision Pollination: The Future of Crop Yields",
    faqs: [
      {
        question: "Does BeeYield serve Yatta, Mwala, and Kangundo in Machakos County?",
        answer:
          "Yes. Our Kibwezi logistics corridor reaches Yatta, Mwala, Masii, Kangundo, Matungulu, and Mavoko overnight, staging hives before sunrise for calm morning orientation.",
      },
      {
        question: "How do Machakos French bean growers protect bees from thrips and pod-borer sprays?",
        answer:
          "Growers complete pre-bloom pest control before 5% flowering, pause daytime insecticides during bloom, and restrict permitted fungicides to post-18:30 EAT when foragers are inside the hive.",
      },
      {
        question: "Why do hives face east in Machakos highland orchards?",
        answer:
          "Morning sunlight warming the hive entrance encourages earlier foraging start times on cool highland ridges, catching peak morning nectar and pollen release.",
      },
      {
        question: "Can Machakos farms book hives for both mangoes and irrigated vegetables?",
        answer:
          "Yes. Multi-crop farms can stage colonies on orchard perimeter corridors during August mango bloom and rotate into irrigated melon or bean blocks.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "kiambu",
    countyName: "Kiambu",
    region: "Central Kenya Highlands",
    title: "Kiambu Pollination: Avocado & Horticulture",
    metaDescription:
      "BeeYield, your partner in pollination in Kiambu County: high-FPA Hass avocado, greenhouse tomato, and vegetable hives with microclimate tracking.",
    elevationRangeM: "1,400 to 2,400 m",
    climateZone: "Cool humid central highlands (Limuru, Githunguri) to mid-altitude coffee-avocado belt (Thika, Ruiru, Juja)",
    distanceFromKibweziKm: "205 to 250 km via A109 & Thika Superhighway",
    primaryCrops: ["avocados", "tomatoes", "vegetables", "beans"],
    cropStockingMatrix: [
      {
        cropSlug: "avocados",
        cropLabel: "Hass & Fuerte Avocados",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 32,
        bloomTiming: "August to November & February to April",
        localNotes: "Cool morning temperatures in Gatundu and Thika demand strong 12-to-16 frame colonies.",
      },
      {
        cropSlug: "tomatoes",
        cropLabel: "Greenhouse & Tunnel Tomatoes",
        hivesPerAcre: "12 FPA equiv. / Native buzz habitat",
        targetFPA: 12,
        bloomTiming: "Year-round under polyhouse production",
        localNotes: "Combines greenhouse microclimate telemetry with native Xylocopa habitat and gentle vibration workflows.",
      },
      {
        cropSlug: "vegetables",
        cropLabel: "Courgettes, Peppers & Cucurbits",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 20,
        bloomTiming: "Year-round across Juja, Ruiru & Kabete drip blocks",
        localNotes: "Dense peri-urban horticulture requires coordinated dusk-only fungal management.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Export French Beans",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December",
        localNotes: "Boosts pod straightness and Grade-1 pack-out across Thika and Juja farms.",
      },
    ],
    peakBloomMonths: "August to November (main avocado flush); February to April (secondary flush); continuous year-round greenhouse and irrigated vegetable cycles",
    agronomyOverview:
      "Kiambu County is one of Kenya's densest high-value horticultural hubs, spanning export Hass avocado estates around Thika, Gatundu, and Juja alongside intensive greenhouse tomatoes, capsicums, and French beans near Ruiru, Kiambu Town, and Kabete. High elevation brings cooler mornings and cloud cover that shorten daily honey bee flight windows, making colony strength (Frames Per Acre) far more decisive than raw box counts.",
    forageAndEcology:
      "Avocado orchards in Kiambu share flight corridors with macadamia, grevillea, coffee, eucalyptus, and wildflowers. When coffee or macadamia blooms simultaneously, bees can drift away from less nectar-rich avocado flowers unless strong colonies are staged directly inside orchard rows at 10 to 15% bloom and protected from cool highland winds.",
    deploymentNotes:
      "Colonies travel overnight from Kibwezi via Mombasa Road and Thika Highway, arriving pre-dawn so temperature-acclimated bees settle calmly. On upper-altitude blocks above 1,800 m, BeeYield uses insulated inner covers, reduced bottom entrances against chill, and Apisense brood-temperature telemetry to verify colonies maintain 34.5 to 35.5 C through cool nights.",
    localChallenges: [
      "Morning mist and sub-15 C temperatures in upper Kiambu narrow daily avocado foraging windows.",
      "High peri-urban density demands enclosed or screened transit and calm, well-sited apiary corridors away from footpaths.",
      "Competing coffee and eucalyptus blossoms can lure weak colonies away from Hass avocado flowers.",
      "Greenhouse Tuta absoluta sprays require strict pre-entry intervals before pollinators or vibration cycles operate.",
    ],
    deploymentSteps: [
      {
        title: "Highland Microclimate & Row Audit",
        description:
          "Assess Hass-to-Fuerte pollinizer ratios, prevailing winds, and adjacent coffee bloom overlap 14 days pre-bloom.",
      },
      {
        title: "Insulated 32 FPA Colony Placement",
        description:
          "Deploy wind-sheltered, sunlit clusters of high-frame colonies calibrated to 32 target FPA on mature avocado blocks.",
      },
      {
        title: "Cold-Morning Telemetry Check",
        description:
          "Verify brood thermoregulation and morning flight onset via Apisense sensors and Ceba AI flight-window alerts.",
      },
      {
        title: "Clean Fruit-Set Exit",
        description:
          "Remove colonies at petal fall prior to post-bloom fruit-fly or thrips programs and deliver FPA audit records.",
      },
    ],
    aeoAnswer:
      "Kiambu Hass avocado orchards need 2 to 4 strong hives per acre (32 target FPA) because cool highland mornings narrow daily flight windows. BeeYield stages insulated, sensor-verified colonies directly within Kiambu blocks at 10 to 15% bloom to cut seedless cukes and improve export pack-out.",
    relatedCountySlugs: ["muranga", "kirinyaga", "kajiado"],
    relatedBlogSlug: "precision-pollination-improves-fruit-crops-bioacoustics-yield-quality",
    relatedBlogTitle: "Precision Pollination Improves Fruit Crops Through Bioacoustics",
    faqs: [
      {
        question: "Why do Kiambu avocado blocks need 32 Frames Per Acre?",
        answer:
          "Avocado flowers switch between female and male phases on tight daily schedules, and cool Kiambu mornings shorten flight hours. High FPA ensures dense cross-flower traffic the moment canopy temperatures pass 16 C.",
      },
      {
        question: "How do you prevent bees from bothering neighbors in peri-urban Kiambu?",
        answer:
          "We site hives behind 2-meter hedge or shade-net flight barriers so bees fly upward above walkways, use calm colony genetics, and schedule all servicing before dawn or at dusk.",
      },
      {
        question: "Can BeeYield support greenhouse tomato growers in Juja and Ruiru?",
        answer:
          "Yes. Because imported Bombus bumblebees are restricted in Kenya, we pair greenhouse microclimate sensors and safe IPM protocols with native buzz-pollinator habitat and mechanical truss schedules.",
      },
      {
        question: "How do Kiambu growers stop bees drifting from avocado to nearby coffee?",
        answer:
          "Delivering colonies only after 10 to 15% of avocado blossoms open and placing pallets inside orchard blocks rather than on distant borders locks initial foraging fidelity onto avocado.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "muranga",
    countyName: "Murang'a",
    region: "Central Kenya Aberdare Foothills",
    title: "Murang'a Pollination: Hass Avocado Guide",
    metaDescription:
      "BeeYield, your partner in pollination in Murang'a County: high-density Hass & Fuerte avocado hives (32 FPA) with brood thermoregulation sensors.",
    elevationRangeM: "914 to 3,353 m",
    climateZone: "Sub-humid midlands (Maragua, Makuyu) to cool high-rainfall Aberdare slopes (Kangema, Kandara)",
    distanceFromKibweziKm: "240 to 285 km via A109 & A2 Kenol-Murang'a Corridor",
    primaryCrops: ["avocados", "mangoes", "beans", "vegetables"],
    cropStockingMatrix: [
      {
        cropSlug: "avocados",
        cropLabel: "Hass & Fuerte Avocados",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 32,
        bloomTiming: "August to November (main) & February to April (off-season)",
        localNotes: "Core export belt across Kandara, Kigumo, Maragua, and Gatanga needs 32 FPA for uniform sizing.",
      },
      {
        cropSlug: "mangoes",
        cropLabel: "Lower-Zone Mangoes (Makuyu)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 24,
        bloomTiming: "August to October",
        localNotes: "Warmer lower Makuyu and Kambiti slopes support early mango panicle bloom alongside avocados.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Beans & Intercrop Legumes",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December",
        localNotes: "Intercropped bean rows under young avocado canopies benefit from continuous worker visitation.",
      },
      {
        cropSlug: "vegetables",
        cropLabel: "Horticultural Crops",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 20,
        bloomTiming: "Bimodal rains plus valley-bottom irrigation",
        localNotes: "River-valley cucurbits and peppers thrive with morning-timed colony placement.",
      },
    ],
    peakBloomMonths: "August to November (Kandara, Kigumo & Maragua peak avocado bloom); February to April (secondary flush); August to October (Makuyu mangoes)",
    agronomyOverview:
      "Murang'a County is Kenya's leading export avocado powerhouse, anchored by commercial plantations and organized smallholder cooperatives across Kandara, Kigumo, Maragua, Gatanga, and Makuyu. Because Hass and Fuerte trees exhibit synchronous dichogamy, inadequate cross-pollination during brief daily male-female overlap causes heavy fruitlet drop and unmarketable seedless 'cukes.' BeeYield equips Murang'a growers with calibrated 32 FPA colonies verified by continuous in-hive telemetry.",
    forageAndEcology:
      "Terraced ridges across Murang'a combine avocado canopies with macadamia, banana, grevillea, coffee, and valley wildflowers. Steep slope microclimates mean south-facing ridges warm two hours faster than shaded valleys; strategic apiary placement on sunlit mid-slope terraces extends effective pollination hours across entire estates.",
    deploymentNotes:
      "Hives depart Kibwezi after sunset to traverse the A2 corridor before morning traffic, reaching Makuyu, Kenol, and Kandara at dawn. On sloped Murang'a terraces, BeeYield levels hive stands tilted slightly forward to shed heavy highland rain and prevent chalkbrood moisture buildup inside brood boxes.",
    localChallenges: [
      "Steep terraced topography and red clay tracks require careful pre-dawn staging during August-to-October rains.",
      "High humidity in Kangema and upper Kigumo elevates chalkbrood risk if bottom boards trap rainwater.",
      "False codling moth and thrips control on export avocado blocks must stay strictly outside flowering hours.",
      "Unverified local box rentals often deliver 4-to-5 frame splits that stall in cool morning mist.",
    ],
    deploymentSteps: [
      {
        title: "Ridge & Pollinizer Ratio Audit",
        description:
          "Map Hass and Fuerte/Ettinger row spacing, slope exposure, and wet-weather vehicle access 14 days ahead of bloom.",
      },
      {
        title: "Rain-Shedding 32 FPA Staging",
        description:
          "Place forward-tilted, wind-sheltered Langstroth colonies on sunlit terraces at 10 to 15% open panicles.",
      },
      {
        title: "Humidity & Flight Telemetry",
        description:
          "Monitor internal brood humidity (<70% target) and daily foraging peaks via Apisense and BeeSound checks.",
      },
      {
        title: "Export-Compliance Exit",
        description:
          "Withdraw colonies cleanly at petal drop and issue block-level pollination density records for cooperative audits.",
      },
    ],
    aeoAnswer:
      "Murang'a Hass avocado orchards require 2 to 4 strong hives per acre (32 target FPA) to match rapid daily Type A and Type B flower openings. BeeYield delivers graded, rain-protected colonies from Kibwezi with live brood-temperature sensors, cutting seedless cukes across Kandara, Kigumo, and Maragua.",
    relatedCountySlugs: ["kiambu", "kirinyaga", "embu"],
    relatedBlogSlug: "hive-quality-over-quantity-future-of-pollination-lessons-from-mango-orchards",
    relatedBlogTitle: "Hive Quality Over Quantity: Lessons From Commercial Orchards",
    faqs: [
      {
        question: "How many beehives per acre do Murang'a Hass avocado cooperatives need?",
        answer:
          "Mature Murang'a Hass orchards require 2 to 4 strong colonies per acre calibrated to 32 active Frames Per Acre, scaling toward 4 hives per acre where Fuerte pollinizer trees are sparse.",
      },
      {
        question: "How does BeeYield prevent dampness and chalkbrood in Murang'a highland rains?",
        answer:
          "We level stands with a slight forward drainage tilt, raise hives above splash-back clay, maintain sunny morning exposure, and track internal relative humidity continuously via Apisense.",
      },
      {
        question: "Can lower Murang'a mango farms in Makuyu book hives alongside avocado blocks?",
        answer:
          "Yes. Makuyu and Kambiti mango and avocado blocks can share synchronized August-to-October deployment schedules with FPA targets tailored per block.",
      },
      {
        question: "Do strong colonies reduce seedless 'cuke' avocados on Murang'a estates?",
        answer:
          "Yes. Dense bee traffic during the overlap between female and male flower phases drives full fertilization, sharply lowering seedless cukes and raising Grade-1 export sizing.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "meru",
    countyName: "Meru",
    region: "Upper Eastern & Mt. Kenya East Slopes",
    title: "Meru Pollination: Avocado, Mango & Beans",
    metaDescription:
      "BeeYield, your partner in pollination in Meru County: graded hives for avocado, mango, beans, and onion seed across Tigania, Imenti, and Tharaka borders.",
    elevationRangeM: "300 to 5,199 m (agricultural belt 700 to 2,300 m)",
    climateZone: "Cool humid Mt. Kenya slopes (Imenti) to warm semi-arid lowlands (Tigania East, Igembe, Buuri)",
    distanceFromKibweziKm: "310 to 370 km via A109 & Embu-Meru B6 Highway",
    primaryCrops: ["avocados", "mangoes", "beans", "onions", "sunflower", "vegetables"],
    cropStockingMatrix: [
      {
        cropSlug: "avocados",
        cropLabel: "Highland Hass Avocados (Imenti)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 32,
        bloomTiming: "August to November & February to April",
        localNotes: "Rich volcanic soils in Imenti North and South support heavy canopies needing 32 FPA.",
      },
      {
        cropSlug: "mangoes",
        cropLabel: "Mid-Lowland Mangoes (Tigania)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 24,
        bloomTiming: "August to October",
        localNotes: "Warm eastern slopes below 1,200 m produce early export mangoes alongside dryland forage.",
      },
      {
        cropSlug: "onions",
        cropLabel: "Hybrid Onion Seed (Buuri)",
        hivesPerAcre: "4 to 6 hives/acre",
        targetFPA: 48,
        bloomTiming: "June to September",
        localNotes: "Leeward Buuri seed-production blocks require 48 FPA to overcome low onion nectar appeal.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Dry & French Beans",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December",
        localNotes: "Large-scale bean and vegetable blocks benefit from clean dusk-spray coordination.",
      },
    ],
    peakBloomMonths: "August to November (Imenti avocado & Tigania mango); June to September (Buuri irrigated onion seed & sunflower); April to June & October to December (beans)",
    agronomyOverview:
      "Meru County spans one of Kenya's broadest agricultural elevation gradients, from cool volcanic Hass avocado slopes in Imenti North, Imenti South, and Igembe to warm mango belts in Tigania and dryland irrigated seed farms across Buuri. Because crop microclimates shift dramatically within 25 km, fixed box counts fail; BeeYield calibrates Frames Per Acre per altitude zone so upper-slope avocados and lower-belt mangoes receive matched foraging force.",
    forageAndEcology:
      "Meru's traditional beekeeping heritage thrives around croton, cordia, macadamia, miraa borders, riverine acacia, and Nyambene forest margins. Coordinating commercial orchard deployments alongside natural tree belts keeps colonies vigorous while supporting local Meru beekeeper partnerships through training and clean IPM practices.",
    deploymentNotes:
      "Because Meru sits 310 to 370 km from Kibwezi via the Embu-Meru B6 highway, BeeYield runs scheduled multi-farm convoy dispatches on a 10-to-14 day advance booking window. Colonies travel overnight with screened top ventilation and rest at shaded staging pads so flight stabilizes quickly across elevation shifts.",
    localChallenges: [
      "Sharp elevation transitions from 700 m to 2,200 m require altitude-matched entrance sizing and insulation.",
      "Long-haul highway transit from Kibwezi demands pre-booked orchard clusters or 15+ acre minimum dispatches for optimal logistics.",
      "Miraa and horticultural spray schedules bordering bean and onion blocks require verified buffer compliance.",
      "Cold mist on Mt. Kenya eastern shoulders delays morning bee exit unless colonies sit in sunlit clearings.",
    ],
    deploymentSteps: [
      {
        title: "Elevation & Cluster Planning",
        description:
          "Group Imenti, Buuri, or Tigania farms by altitude band and bloom week 14 days before dispatch.",
      },
      {
        title: "Overnight Convoy Staging",
        description:
          "Deliver ventilated, graded Langstroth colonies at dawn into pre-cleared, sun-lit orchard lanes.",
      },
      {
        title: "Multi-Zone Sensor Monitoring",
        description:
          "Track brood heat retention in Imenti and nectar intake in Buuri via solar LTE gateways.",
      },
      {
        title: "Verified Bloom Closure",
        description:
          "Coordinate hive collection after petal fall and deliver per-block FPA telemetry logs.",
      },
    ],
    aeoAnswer:
      "Meru growers need 2 to 4 hives per acre (32 FPA) for Imenti Hass avocados, 2 to 4 hives per acre (24 FPA) for Tigania mangoes, and 4 to 6 hives per acre (48 FPA) for Buuri onion seed crops. BeeYield coordinates pre-booked overnight dispatches from Kibwezi with live brood-health telemetry.",
    relatedCountySlugs: ["embu", "kirinyaga", "nakuru"],
    relatedBlogSlug: "how-precision-pollination-increases-crop-yields-data-driven-agriculture",
    relatedBlogTitle: "How Precision Pollination Increases Crop Yields With Data",
    faqs: [
      {
        question: "How far in advance should Meru farms book BeeYield pollination hives?",
        answer:
          "Book 14 to 21 days prior to anticipated 10% bloom so we can align overnight B6 corridor dispatches across neighboring Imenti, Buuri, or Tigania blocks.",
      },
      {
        question: "Can BeeYield pollinate hybrid onion seed crops in Buuri, Meru?",
        answer:
          "Yes. Onion umbels have low natural nectar attractiveness and require 4 to 6 strong hives per acre (48 target FPA) staged at 15 to 20% umbel opening for full seed set.",
      },
      {
        question: "How do colonies adjust to Meru's altitude differences?",
        answer:
          "We adjust entrance reducers and upper insulation for cool Imenti slopes above 1,700 m while keeping open screened ventilation on warm lower Tigania blocks.",
      },
      {
        question: "Are BeeYield hives compatible with Meru smallholder avocado cooperatives?",
        answer:
          "Yes. Cooperative blocks can aggregate neighboring plots under one unified FPA schedule and shared evening-only fungicide protocol.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "kirinyaga",
    countyName: "Kirinyaga",
    region: "Central Kenya Mt. Kenya South Basin",
    title: "Kirinyaga Pollination: Avocado, Tomato & Beans",
    metaDescription:
      "BeeYield, your partner in pollination in Kirinyaga County: precision hives for Hass avocado, export French beans, and Mwea irrigated vegetables.",
    elevationRangeM: "1,100 to 5,199 m (farming belt 1,100 to 2,000 m)",
    climateZone: "Sub-humid Mt. Kenya southern slopes (Kerugoya, Kutus) to warm irrigated Mwea plains",
    distanceFromKibweziKm: "245 to 290 km via A109 & Sagana-Makutano Corridor",
    primaryCrops: ["avocados", "beans", "tomatoes", "vegetables", "maize"],
    cropStockingMatrix: [
      {
        cropSlug: "avocados",
        cropLabel: "Hass Avocados (Kerugoya & Ndia)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 32,
        bloomTiming: "August to November & February to April",
        localNotes: "Rich volcanic ridges around Kerugoya and Kagumo support high-yielding export avocado blocks.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Export French Beans (Mwea & Kutus)",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December (plus irrigated off-season)",
        localNotes: "Boosts pod count and Grade-1 straightness for European fresh-produce contracts.",
      },
      {
        cropSlug: "tomatoes",
        cropLabel: "Irrigated & Tunnel Tomatoes",
        hivesPerAcre: "12 FPA equiv. / Buzz pollination support",
        targetFPA: 12,
        bloomTiming: "Year-round across Mwea & Sagana basins",
        localNotes: "Microclimate monitoring and IPM scheduling protect pollinator activity across tomato trusses.",
      },
      {
        cropSlug: "vegetables",
        cropLabel: "Watermelon, Courgette & Peppers",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 20,
        bloomTiming: "Continuous rotational irrigation in Mwea",
        localNotes: "Eliminates bottlenecked cucurbits and uneven melon fill on canal-irrigated farms.",
      },
    ],
    peakBloomMonths: "August to November (upper Kirinyaga avocados); continuous staggered horticulture and French bean flushes across Mwea irrigation schemes",
    agronomyOverview:
      "Kirinyaga County pairs high-altitude volcanic avocado and macadamia farms around Kerugoya, Ndia, and Gichugu with one of East Africa's most intensive irrigated vegetable zones in Mwea and Sagana. Export French beans, watermelons, tomatoes, and cucurbits rotate year-round across canal-fed blocks, yet heavy insecticide regimes on neighboring rice and tomato plots often suppress wild bees. BeeYield bridges this pollination deficit with scheduled, sensor-monitored colonies calibrated to exact crop Frames Per Acre targets.",
    forageAndEcology:
      "Upper Kirinyaga provides abundant tree forage from grevillea, macadamia, mango borders, and riverine vegetation along the Thiba and Nyamindi rivers, while Mwea's open plains offer concentrated horticultural nectar punctuated by seasonal spray risks. Strategic buffer siting keeps colonies strong without chemical exposure.",
    deploymentNotes:
      "Hives travel from Kibwezi via Mombasa Road and the Kenol-Sagana dual carriageway overnight, staging in Kirinyaga within 4 to 5 hours. For Mwea vegetable blocks, BeeYield verifies chemical buffer compliance across surrounding canal plots before placing pallets at 10% open bloom.",
    localChallenges: [
      "Intensive pesticide spraying on adjacent Mwea rice and open-field tomato plots requires strict buffer mapping.",
      "High ambient warmth in Mwea versus cool morning mists in Ndia requires zone-specific ventilation.",
      "Rapid crop rotations on irrigated plots mean hive arrival and departure dates must stay tightly synchronized.",
      "Standing irrigation water requires elevated stands to prevent ants and damp bottom boards.",
    ],
    deploymentSteps: [
      {
        title: "Canal Buffer & Spray Audit",
        description:
          "Inspect neighboring Mwea or Sagana plots 10 days before bloom to confirm bee-safe spray timing.",
      },
      {
        title: "Target-FPA Block Placement",
        description:
          "Distribute 12 FPA on French beans, 20 FPA on cucurbits, or 32 FPA on Hass avocados across shaded lanes.",
      },
      {
        title: "Daily Telemetry & Flight Tracking",
        description:
          "Monitor morning anthesis traffic and colony weight gain through BeeYield's connected hive sensors.",
      },
      {
        title: "Fast Crop-Turnaround Retrieval",
        description:
          "Extract hives on schedule as soon as pods or fruitlets set so pest-management calendars stay uninterrupted.",
      },
    ],
    aeoAnswer:
      "Kirinyaga growers require 2 to 4 hives per acre (32 FPA) for Kerugoya Hass avocados, 1 to 2 hives per acre (12 FPA) for Mwea export French beans, and 2 to 4 hives per acre (20 FPA) for cucurbits. BeeYield maps canal-plot spray buffers and tracks live colony foraging overnight from Kibwezi.",
    relatedCountySlugs: ["embu", "muranga", "kiambu"],
    relatedBlogSlug: "best-practices-before-during-and-after-bloom",
    relatedBlogTitle: "Best Practices Before, During, and After Crop Bloom",
    faqs: [
      {
        question: "How does BeeYield protect bees near sprayed Mwea vegetable and rice farms?",
        answer:
          "We audit neighboring plot spray schedules 10 days before placement, enforce a 10-day pre-bloom insecticide pause on host farms, and track sudden forager drops via live sensors.",
      },
      {
        question: "Do export French beans in Kirinyaga really yield more with beehives?",
        answer:
          "Yes. Honey bee flower tripping increases pod fertilization, raises pod count per plant, and improves straightness and uniform sizing needed for export pack-houses.",
      },
      {
        question: "When should Kirinyaga watermelon growers bring in hives?",
        answer:
          "Place colonies at 10% open bloom because individual cucurbit flowers remain receptive for only a single morning window.",
      },
      {
        question: "Does BeeYield service upper Ndia and Kerugoya avocado estates too?",
        answer:
          "Yes. Upper Kirinyaga avocado and macadamia blocks receive high-frame 32 FPA colonies staged specifically for cooler highland morning flights.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "nakuru",
    countyName: "Nakuru",
    region: "Central Rift Valley",
    title: "Nakuru Pollination: Avocado, Sunflower & Veg",
    metaDescription:
      "BeeYield, your partner in pollination in Nakuru County: graded colonies for avocados, sunflowers, greenhouse tomatoes, and hybrid onion seed.",
    elevationRangeM: "1,520 to 2,700 m",
    climateZone: "Sub-humid Rift highlands (Subukia, Bahati, Molo) to dry Rift valley floor (Naivasha, Rongai)",
    distanceFromKibweziKm: "340 to 395 km via A109 & A104 Nairobi-Nakuru Corridor",
    primaryCrops: ["avocados", "sunflower", "tomatoes", "onions", "beans", "vegetables"],
    cropStockingMatrix: [
      {
        cropSlug: "avocados",
        cropLabel: "Avocados (Subukia & Bahati)",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 32,
        bloomTiming: "August to November & February to April",
        localNotes: "Subukia valley estates benefit from strong 32 FPA colonies matched to cool valley mornings.",
      },
      {
        cropSlug: "sunflower",
        cropLabel: "Oilseed Sunflower (Rongai & Njoro)",
        hivesPerAcre: "1.5 to 3 hives/acre",
        targetFPA: 16,
        bloomTiming: "June to August & December to January",
        localNotes: "Broadacre Rift Valley plots need spaced 150 to 200 m hive clusters for central-head fill.",
      },
      {
        cropSlug: "onions",
        cropLabel: "Hybrid Onion Seed (Naivasha & Gilgil)",
        hivesPerAcre: "4 to 6 hives/acre",
        targetFPA: 48,
        bloomTiming: "June to September",
        localNotes: "Sunny Naivasha seed blocks require high 48 FPA density to overcome low onion nectar sugar.",
      },
      {
        cropSlug: "tomatoes",
        cropLabel: "Greenhouse Tomatoes (Naivasha)",
        hivesPerAcre: "12 FPA equiv. / Microclimate tracking",
        targetFPA: 12,
        bloomTiming: "Year-round protected cultivation",
        localNotes: "Sensor monitoring prevents afternoon polyhouse heat spikes above 36 C from stalling set.",
      },
    ],
    peakBloomMonths: "June to September (Rongai sunflower & Naivasha onion seed); August to November (Subukia & Bahati avocados); year-round Naivasha greenhouses",
    agronomyOverview:
      "Nakuru County combines large-scale Rift Valley commercial farms in Rongai, Njoro, and Subukia with Kenya's premier protected horticulture cluster around Lake Naivasha and Gilgil. From broadacre oilseed sunflower and hybrid onion seed blocks to Subukia export avocados and Naivasha greenhouse tomatoes, Nakuru's large contiguous acreages demand disciplined hive spacing, windbreaks, and altitude-resilient colonies.",
    forageAndEcology:
      "Naivasha and Gilgil acacia woodlands provide classic Rift Valley wild forage, while Subukia and Bahati ridges support grevillea, macadamia, wild clover, and forest edge blossoms. Cool high-elevation winds sweeping off the Mau Escarpment and Lake Nakuru basin make sheltered hive placement critical so foragers expend energy on blossoms rather than fighting headwinds.",
    deploymentNotes:
      "Given the 340 to 395 km haul up the A104 escarpment from Kibwezi, BeeYield schedules commercial convoy dispatches for 15+ acre blocks or clustered Naivasha-Subukia bookings 14 to 21 days in advance. Overnight transit delivers rested colonies at sunrise with reduced entrances to stabilize brood heat at 1,800+ m elevation.",
    localChallenges: [
      "Strong afternoon Rift Valley winds in Naivasha and Rongai depress flight unless pallets sit behind leeward windbreaks.",
      "High-altitude cool nights above 1,900 m in Bahati and Njoro increase chilled-brood risk in weak boxes.",
      "Broadacre farm scale requires interior access-lane staging every 200 m rather than single-edge dumping.",
      "Floriculture and vegetable greenhouse sprays near Lake Naivasha demand strict chemical buffer screening.",
    ],
    deploymentSteps: [
      {
        title: "Broadacre & Windbreak Mapping",
        description:
          "Plan interior lane spacing every 150 to 200 m and confirm leeward wind protection 14 to 21 days before bloom.",
      },
      {
        title: "Convoy Dispatch & Acclimation",
        description:
          "Deliver insulated, graded Langstroth colonies overnight from Kibwezi with entrance reducers for high altitude.",
      },
      {
        title: "Solar LTE Telemetry Verification",
        description:
          "Track colony flight windows against Rift wind speeds via Ceba AI and Apisense sensors.",
      },
      {
        title: "Post-Set Logistics Audit",
        description:
          "Remove colonies promptly at seed or fruit set and issue a block-by-block pollination verification report.",
      },
    ],
    aeoAnswer:
      "Nakuru commercial farms need 1.5 to 3 hives per acre (16 FPA) for Rongai sunflowers, 2 to 4 hives per acre (32 FPA) for Subukia avocados, and 4 to 6 hives per acre (48 FPA) for Naivasha onion seed. BeeYield schedules pre-booked overnight dispatches with wind-sheltered staging and telemetry.",
    relatedCountySlugs: ["kajiado", "kiambu", "meru"],
    relatedBlogSlug: "why-10-frame-hives-mean-better-pollination",
    relatedBlogTitle: "Why Strong 10-Frame Hives Mean Better Pollination",
    faqs: [
      {
        question: "What minimum acreage or lead time applies for Nakuru pollination dispatches?",
        answer:
          "Because Nakuru sits 340+ km from Kibwezi, we coordinate pre-booked convoy dispatches 14 to 21 days in advance, ideally for 15+ acre blocks or clustered neighboring farms.",
      },
      {
        question: "How do you manage strong Rift Valley winds on Nakuru sunflower and onion fields?",
        answer:
          "We space colony clusters every 150 to 200 m behind natural tree windbreaks or shade netting, reducing flight distance so bees pollinate central rows even on breezy afternoons.",
      },
      {
        question: "Can BeeYield handle hybrid onion seed blocks around Naivasha and Gilgil?",
        answer:
          "Yes. We deploy high-density 48 FPA colonies staged at 15 to 20% umbel opening to maximize cross-pollination between male-sterile and fertile parent lines.",
      },
      {
        question: "How do hives stay warm during cool Subukia and Bahati nights?",
        answer:
          "Only dense 10-to-16 frame colonies are dispatched to highlands, fitted with reduced entrances, upper moisture insulation, and live thermal monitoring.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "embu",
    countyName: "Embu",
    region: "Eastern Mt. Kenya Slopes & Mbeere Plains",
    title: "Embu Pollination: Mango, Avocado & Beans",
    metaDescription:
      "BeeYield, your partner in pollination in Embu County: calibrated hives for Mbeere mangoes, Runyenjes avocados, citrus, and dryland beans.",
    elevationRangeM: "515 to 4,570 m (agricultural belt 600 to 2,100 m)",
    climateZone: "Semi-arid Mbeere plains to moist volcanic Mt. Kenya slopes (Runyenjes, Manyatta)",
    distanceFromKibweziKm: "245 to 300 km via A109 & B6 Sagana-Embu Corridor",
    primaryCrops: ["mangoes", "avocados", "citrus", "beans", "maize", "sunflower"],
    cropStockingMatrix: [
      {
        cropSlug: "mangoes",
        cropLabel: "Mbeere Export Mangoes",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 24,
        bloomTiming: "August to October",
        localNotes: "Warm Mbeere South and North slopes host major Apple and Kent mango estates needing 24 FPA.",
      },
      {
        cropSlug: "avocados",
        cropLabel: "Runyenjes & Manyatta Avocados",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 32,
        bloomTiming: "August to November & February to April",
        localNotes: "High-rainfall upper Embu ridges require strong 32 FPA colonies for full Hass fruit set.",
      },
      {
        cropSlug: "citrus",
        cropLabel: "Citrus & Oranges",
        hivesPerAcre: "2 to 3.5 hives/acre",
        targetFPA: 22,
        bloomTiming: "August to October & February to April",
        localNotes: "Mid-elevation citrus orchards bridge mango and bean blooms for steady pollination.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Dry & Climbing Beans",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December",
        localNotes: "Pollinator-safe IPM lifts pod fill across Mbeere and Embu North.",
      },
    ],
    peakBloomMonths: "August to October (Mbeere mangoes & citrus); August to November (Runyenjes avocados); April to June & October to December (beans & sunflower)",
    agronomyOverview:
      "Embu County splits cleanly into two complementary pollination belts: warm lower Mbeere North and South, famous for export Apple and Kent mangoes, citrus, and dryland beans, and lush volcanic Runyenjes and Manyatta, where Hass avocados, macadamia, and horticultural crops thrive. BeeYield adapts colony configuration per zone, matching heat-resilient shaded stands in Mbeere with rain-protected 32 FPA highland clusters on upper Embu ridges. Across both belts, grading colonies by active brood and worker frames rather than empty wooden box counts prevents uneven fruit set and premature fruitlet drop during peak flowering.",
    forageAndEcology:
      "Mbeere's acacia, commiphora, and wild bushland support resilient local foraging between orchard seasons, while Runyenjes offers rich tree forage from macadamia, grevillea, and forest borders near Mt. Kenya National Reserve. Synchronizing orchard contracts with natural dearth cycles keeps colonies strong year-round and avoids overwintering stress.",
    deploymentNotes:
      "Overnight transport from Kibwezi along the A109 and B6 highways reaches Mbeere and Embu Town within 4.5 to 5 hours. Hives for lower Mbeere are paired with anti-termite greased stands and shaded water basins, while upper Runyenjes deliveries use forward-tilted rain stands.",
    localChallenges: [
      "Mbeere dry-season heat and termite pressure demand raised, treated stands and shaded water troughs.",
      "Co-occurring macadamia bloom in Runyenjes can pull weak colonies away from avocado rows if staged prematurely.",
      "Fruit-fly and anthracnose sprays in commercial mango blocks must cease 10 days ahead of bee arrival.",
      "Rainy-season mud on red volcanic feeder roads requires early pre-dawn scheduling.",
    ],
    deploymentSteps: [
      {
        title: "Zone-Split Orchard Audit",
        description:
          "Assess whether blocks sit in dry Mbeere (24 FPA mango) or cool Runyenjes (32 FPA avocado) 14 days pre-bloom.",
      },
      {
        title: "Adaptive Stand Installation",
        description:
          "Use greased anti-termite legs in Mbeere and rain-tilted sunlit stands in upper Embu.",
      },
      {
        title: "Bloom-Fidelity Monitoring",
        description:
          "Verify active flower traffic via acoustic sensors and track daily nectar or brood weight.",
      },
      {
        title: "Clean Post-Bloom Transition",
        description:
          "Extract colonies at 90% petal drop so growers safely resume fruit-fly baiting and orchard sprays.",
      },
    ],
    aeoAnswer:
      "Embu orchards need 2 to 4 hives per acre (24 FPA) for Mbeere mangoes and 2 to 4 hives per acre (32 FPA) for Runyenjes Hass avocados. BeeYield dispatches graded colonies overnight from Kibwezi with zone-matched termite or rain protection and real-time telemetry.",
    relatedCountySlugs: ["kirinyaga", "meru", "machakos"],
    relatedBlogSlug: "how-bees-help-mango-trees-produce-fruit",
    relatedBlogTitle: "How Honey Bees Help Mango Trees Produce More Fruit",
    faqs: [
      {
        question: "Does BeeYield cover both warm Mbeere mango farms and cool Runyenjes avocado blocks?",
        answer:
          "Yes. We match stand protection, ventilation, and FPA density (24 FPA for Mbeere mangoes, 32 FPA for Runyenjes avocados) to each Embu elevation zone.",
      },
      {
        question: "How do Mbeere mango growers prevent termite damage to rented beehives?",
        answer:
          "BeeYield mounts every hive on elevated metal or greased stands cleared of dry brush, eliminating termite mud-tunnel access during dry months.",
      },
      {
        question: "When should Embu avocado farmers bring hives in if macadamia is nearby?",
        answer:
          "Wait until 10 to 15% of avocado blossoms are actively open and place pallets inside avocado rows so foragers lock onto avocado nectar and pollen first.",
      },
      {
        question: "What spray rules protect bees during Embu mango flowering?",
        answer:
          "Complete all broad-spectrum insecticides 10 days before hive arrival and apply only bee-safe fungicides strictly after 18:30 EAT.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "kajiado",
    countyName: "Kajiado",
    region: "Southern Rift & Peri-Urban Drylands",
    title: "Kajiado Pollination: Veg, Onion Seed & Tomato",
    metaDescription:
      "BeeYield, your partner in pollination in Kajiado County: precision hives for Loitokitok & Isinya greenhouses, onion seed, cucurbits, and mangoes.",
    elevationRangeM: "500 to 2,500 m",
    climateZone: "Semi-arid savannah plains (Isinya, Kajiado Central) to fertile Kilimanjaro foothills (Loitokitok, Kimana)",
    distanceFromKibweziKm: "145 to 230 km via Emali-Loitokitok or A109-Isinya routes",
    primaryCrops: ["tomatoes", "vegetables", "onions", "beans", "mangoes"],
    cropStockingMatrix: [
      {
        cropSlug: "vegetables",
        cropLabel: "Cucurbits, Melons & Peppers",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 20,
        bloomTiming: "Year-round under Kimana & Isinya irrigation",
        localNotes: "Short-window morning cucurbit blooms achieve uniform sizing with 20 FPA perimeter placement.",
      },
      {
        cropSlug: "onions",
        cropLabel: "Onion Seed Blocks (Kimana & Rombo)",
        hivesPerAcre: "4 to 6 hives/acre",
        targetFPA: 48,
        bloomTiming: "June to September",
        localNotes: "High 48 FPA density ensures full umbel fertilization under dry Rift sunshine.",
      },
      {
        cropSlug: "tomatoes",
        cropLabel: "Greenhouse Tomatoes (Isinya & Kitengela)",
        hivesPerAcre: "12 FPA equiv. / Microclimate monitoring",
        targetFPA: 12,
        bloomTiming: "Year-round protected cultivation",
        localNotes: "Telemetry tracks afternoon greenhouse heat spikes alongside safe buzz-pollination routines.",
      },
      {
        cropSlug: "beans",
        cropLabel: "Irrigated French & Dry Beans",
        hivesPerAcre: "1 to 2 hives/acre",
        targetFPA: 12,
        bloomTiming: "April to June & October to December",
        localNotes: "Loitokitok spring-fed farms see consistent pod-fill lifts with bloom-timed hives.",
      },
    ],
    peakBloomMonths: "Year-round across Kimana, Rombo, and Isinya irrigated greenhouses; June to September (seed onions); August to October (lowland mangoes)",
    agronomyOverview:
      "Kajiado County blends rapid peri-urban greenhouse growth around Kitengela, Isinya, and Kiserian with lush Kilimanjaro-fed horticultural corridors in Loitokitok, Kimana, and Rombo. Commercial watermelon, courgette, capsicum, greenhouse tomato, and seed-onion producers rely on disciplined pollination to turn intensive drip irrigation into top-grade market yields. Positioned directly south-east along the Emali-Loitokitok corridor, Kajiado is one of BeeYield's fastest reach zones from Kibwezi, enabling overnight staging without prolonged highway heat stress.",
    forageAndEcology:
      "Wild acacia savannahs across Kajiado Central and Amboseli borderlands provide classic East African nectar flows during rainy seasons, while dry months create sharp forage gaps. Clean water basins and acacia shade shelters protect working colonies from 36 C plains winds and intense afternoon UV radiation.",
    deploymentNotes:
      "Loitokitok and Kimana farms sit directly along the Emali turnoff just 145 to 180 km from Kibwezi, while Isinya and Kitengela sit 190 to 230 km northwest on the A109/A104 corridor. All Kajiado hives use secure wildlife-resistant stands, permanent shaded waterers, and solar LTE connectivity across open rangelands.",
    localChallenges: [
      "Intense dry winds and dust across Isinya and Kajiado Central dehydrate colonies without nearby shaded water.",
      "High daytime temperatures inside Kitengela and Isinya polyhouses require ventilation checks before noon.",
      "Frequent sucking-pest sprays on irrigated tomatoes and peppers require strict dusk-only IPM coordination.",
      "Wildlife and livestock corridors near Kimana and Rombo require fenced, elevated apiary pads.",
    ],
    deploymentSteps: [
      {
        title: "Water & Wildlife Site Check",
        description:
          "Confirm fenced perimeter pads, shade cloth or acacia cover, and clean 50 m water troughs 10 days pre-delivery.",
      },
      {
        title: "Emali-Corridor Dawn Placement",
        description:
          "Deliver graded colonies overnight from Kibwezi via Emali or A109 at 10% open crop bloom.",
      },
      {
        title: "Heat & Flight Telemetry",
        description:
          "Monitor internal brood cooling and morning foraging volume continuously via Apisense and Ceba AI.",
      },
      {
        title: "Crop-Cycle Rotation",
        description:
          "Retrieve or rotate colonies cleanly between irrigated cucurbit and bean planting waves.",
      },
    ],
    aeoAnswer:
      "Kajiado growers need 2 to 4 hives per acre (20 FPA) for Kimana watermelons and vegetables, 4 to 6 hives per acre (48 FPA) for Loitokitok onion seed, and 12 FPA equivalent monitoring for Isinya greenhouse tomatoes. BeeYield delivers quickly from Kibwezi via Emali with shaded water and telemetry.",
    relatedCountySlugs: ["makueni", "machakos", "nakuru"],
    relatedBlogSlug: "beeyield-problem-solution-technology-guide-2026",
    relatedBlogTitle: "BeeYield Explained Simply: Pollination, AI & Traceable Honey",
    faqs: [
      {
        question: "How quickly can BeeYield reach Loitokitok, Kimana, and Isinya in Kajiado?",
        answer:
          "Kimana and Loitokitok sit roughly 145 to 180 km from Kibwezi via Emali, allowing same-night pre-dawn delivery within 3 hours. Isinya and Kitengela sit 3.5 hours up the A109.",
      },
      {
        question: "Why do Kajiado watermelon and courgette plots get misshapen fruit without bees?",
        answer:
          "Each female cucurbit blossom stays open for one morning only and needs hundreds of viable pollen grains delivered uniformly; strong honey bee visitation eliminates bottlenecked fruit.",
      },
      {
        question: "How do you protect hives in Kajiado's hot, windy savannah blocks?",
        answer:
          "Every site gets ventilated white-lidded boxes, wind-sheltered acacia or shade-net cover, elevated anti-termite stands, and clean water troughs within 50 m.",
      },
      {
        question: "Can Isinya greenhouse tomato growers use BeeYield sensors?",
        answer:
          "Yes. Our in-hive and ambient telemetry monitors greenhouse heat spikes, humidity, and safe spray intervals while supporting native buzz-pollination workflows.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
  {
    slug: "kilifi",
    countyName: "Kilifi",
    region: "Coastal Kenya",
    title: "Kilifi Pollination: Coastal Mango & Citrus",
    metaDescription:
      "BeeYield, your partner in pollination in Kilifi County: coastal mango, citrus, and sisal-reserve pollination from Kibwezi down the A109 corridor.",
    elevationRangeM: "0 to 450 m",
    climateZone: "Hot humid coastal belt (Malindi, Kilifi Town) to semi-arid coastal hinterland (Bamba, Ganze)",
    distanceFromKibweziKm: "290 to 360 km via A109 Mombasa Highway",
    primaryCrops: ["mangoes", "citrus", "sisal", "vegetables"],
    cropStockingMatrix: [
      {
        cropSlug: "mangoes",
        cropLabel: "Coastal Apple & Ngowe Mangoes",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 24,
        bloomTiming: "July to September & December to February",
        localNotes: "Coastal humidity triggers earlier bloom cycles in Malindi and Magarini than inland orchards.",
      },
      {
        cropSlug: "citrus",
        cropLabel: "Coastal Citrus & Limes",
        hivesPerAcre: "2 to 3.5 hives/acre",
        targetFPA: 22,
        bloomTiming: "July to September & January to March",
        localNotes: "High-humidity orchards require ventilated bottom boards alongside 22 FPA coverage.",
      },
      {
        cropSlug: "sisal",
        cropLabel: "Sisal Estates (Vipingo & Kilifi)",
        hivesPerAcre: "Ecological (~4 FPA equiv.)",
        targetFPA: 4,
        bloomTiming: "Dry-season poling cycles",
        localNotes: "Estate margins serve as year-round Pollinator Depletion Reserves sustaining healthy stock.",
      },
      {
        cropSlug: "vegetables",
        cropLabel: "Coastal Vegetables & Melons",
        hivesPerAcre: "2 to 4 hives/acre",
        targetFPA: 20,
        bloomTiming: "May to August & November to January",
        localNotes: "Irrigated coastal cucurbits benefit from calm morning flight before afternoon heat peaks.",
      },
    ],
    peakBloomMonths: "July to September (Malindi & Kilifi early coastal mango and citrus bloom); December to February (secondary coastal flush); dry-season sisal poling",
    agronomyOverview:
      "Kilifi County is one of Kenya's earliest seasonal producers of Ngowe and Apple mangoes, coastal limes, coconuts, and large-scale sisal estates from Mtwapa and Vipingo north to Kilifi, Malindi, and Magarini. Warm sea-level temperatures drive earlier panicle opening than inland Makueni, creating complementary seasonal calendars while demanding humidity-tolerant hive ventilation and proactive Small Hive Beetle and wax moth defense across coastal apiaries.",
    forageAndEcology:
      "Coastal cashew, coconut, neem, mangrove margins, and sisal estates provide rich year-round nectar and pollen when inland drylands hit dearth. Ecological hive reserves along Vipingo and Kilifi sisal margins protect biodiversity while building strong colonies ready for coastal fruit bloom.",
    deploymentNotes:
      "Kilifi orchards sit 290 to 360 km southeast of Kibwezi directly down the A109 Mombasa highway, enabling pre-booked overnight convoy dispatches for 15+ acre mango, citrus, or sisal estates. Hives deployed to Kilifi use screened bottom ventilation, full-sun morning exposure to suppress Small Hive Beetle larvae, and anti-ant stand collars.",
    localChallenges: [
      "Coastal humidity above 75% accelerates Small Hive Beetle and wax moth pressure if weak frames sit unpatrolled.",
      "Safari and fire ants in sandy coastal soils require oil-moat or greased metal stands.",
      "High coastal midday humidity requires screened lids and airy spacing during overnight transit.",
      "Early July coastal mango bloom requires pre-booking by mid-June for convoy dispatch.",
    ],
    deploymentSteps: [
      {
        title: "Coastal Humidity & Stand Check",
        description:
          "Survey Malindi, Kilifi, or Vipingo blocks 14 days pre-bloom to prepare sunny, ant-moated stand pads.",
      },
      {
        title: "Overnight A109 Coastal Convoy",
        description:
          "Transport screened, populous 10-to-16 frame colonies south-east along the A109 overnight to arrive at dawn.",
      },
      {
        title: "Pest & Humidity Telemetry",
        description:
          "Monitor internal humidity, brood stability, and acoustic agitation for early ant or hive-beetle alerts.",
      },
      {
        title: "Post-Bloom Coastal Retrieval",
        description:
          "Remove pollination units at 90% petal drop or transition healthy colonies to ecological sisal forage reserves.",
      },
    ],
    aeoAnswer:
      "Kilifi mango and citrus orchards need 2 to 4 strong hives per acre (24 FPA for mangoes, 22 FPA for citrus) timed to early July-to-September coastal bloom, plus ~4 FPA ecological placement on sisal estates. BeeYield deploys ventilated, ant-protected colonies via overnight A109 convoy from Kibwezi.",
    relatedCountySlugs: ["makueni", "machakos", "kajiado"],
    relatedBlogSlug: "connecting-pollinator-activity-to-fruit-crop-performance-ndvi-ai",
    relatedBlogTitle: "Pollinator Sensors & NDVI for Fruit Crop Yields",
    faqs: [
      {
        question: "Why do Kilifi mango farms bloom earlier than Makueni?",
        answer:
          "Warm sea-level temperatures along the Malindi and Kilifi coast trigger mango and citrus panicle initiation in July and August, roughly 3 to 4 weeks ahead of inland Makueni.",
      },
      {
        question: "How does BeeYield prevent Small Hive Beetle in humid coastal Kilifi?",
        answer:
          "We maintain tight bee-to-comb ratios so strong worker populations patrol every frame, place stands in bright morning sun to dry pupation soil, and use screened bottom ventilation.",
      },
      {
        question: "Does BeeYield support ecological beekeeping on Kilifi sisal estates?",
        answer:
          "Yes. Sisal poling supplies valuable nectar and pollen during dry spells, and ecological placement (~4 FPA equivalent) maintains strong reserves alongside coastal biodiversity.",
      },
      {
        question: "How far ahead should Kilifi growers reserve hives from Kibwezi?",
        answer:
          "Reserve 14 to 21 days prior to anticipated bloom (typically mid-June for July coastal mango flush) so overnight A109 convoy logistics align cleanly.",
      },
    ],
    updatedAt: "2026-12-21",
    indexable: true,
  },
];

export const COUNTY_PSEO_SLUGS: string[] = COUNTY_PSEO_PAGES.map((c) => c.slug);

const COUNTY_PSEO_BY_SLUG = new Map<string, CountyPseoPage>(
  COUNTY_PSEO_PAGES.map((page) => [page.slug.toLowerCase(), page])
);

export function getCountyPseoBySlug(slug: string | undefined): CountyPseoPage | undefined {
  if (!slug) return undefined;
  return COUNTY_PSEO_BY_SLUG.get(slug.toLowerCase().trim());
}
