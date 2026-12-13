/**
 * BeeYield Scientific Bloom Phenology & Pollination Synchrony Engine
 * ==================================================================
 * Grounded in peer-reviewed agricultural entomology & horticultural literature:
 *  - Delaplane & Mayer (2000), *Crop Pollination by Bees* (CABI Publishing)
 *  - Klein et al. (2007), *Proc. R. Soc. B* 274:303-313 (Global crop dependence)
 *  - Garibaldi et al. (2013), *Science* 339:1608-1611 (Pollinator synergy)
 *  - Meier (2001), BBCH Universal Phenological Scale (Stages 51-69)
 *  - Williams (1965) & Sanzol & Herrero (2001), Effective Pollination Period (EPP)
 *  - Davenport (1986) & Ish-Am & Eisikowitch (1998), Avocado synchronous dichogamy
 */

export type KleinDependenceClass = "Essential" | "High" | "Modest" | "Little";

export type BbchStageCode = 51 | 55 | 59 | 60 | 61 | 65 | 67 | 69;

export interface BbchStageMeta {
  code: BbchStageCode;
  name: string;
  openBloomPct: string;
  hiveAction: string;
  sprayLock: "open" | "buffer_72h" | "strict_no_spray";
}

export const BBCH_STAGES: BbchStageMeta[] = [
  {
    code: 51,
    name: "Inflorescence / Bud Swell",
    openBloomPct: "0%",
    hiveAction: "Pre-season colony strength audit (target ≥8 frames of bees); prepare stands.",
    sprayLock: "open",
  },
  {
    code: 55,
    name: "Visible Flower Buds (Tight Cluster)",
    openBloomPct: "0%",
    hiveAction: "Confirm grower spray cutoff schedule and water sources; stage pallets.",
    sprayLock: "open",
  },
  {
    code: 59,
    name: "First Petals Visible (Popcorn / Pink)",
    openBloomPct: "<5%",
    hiveAction: "Begin 48–72h pre-placement spray lockout; prepare night transport of hives.",
    sprayLock: "buffer_72h",
  },
  {
    code: 60,
    name: "First Flowers Open (Initial Anthesis)",
    openBloomPct: "1–5%",
    hiveAction: "Move hives in for low-competition monocultures (almond, blueberry).",
    sprayLock: "strict_no_spray",
  },
  {
    code: 61,
    name: "Beginning of Flowering (Move-In Trigger)",
    openBloomPct: "10–15%",
    hiveAction: "Optimal hive placement for most orchard crops (apple, avocado, mango, macadamia) to lock bee fidelity onto crop.",
    sprayLock: "strict_no_spray",
  },
  {
    code: 65,
    name: "Full Flowering (Peak Bloom)",
    openBloomPct: "50%+",
    hiveAction: "Peak Effective Pollination Period (EPP). Monitor daily Bee-Foraging Hours (BFH) and pollen return ratio.",
    sprayLock: "strict_no_spray",
  },
  {
    code: 67,
    name: "Flowering Fading (Majority Petals Fallen)",
    openBloomPct: "<15% left",
    hiveAction: "Begin night removal of hives once ≥75–85% petal fall is reached before post-bloom sprays.",
    sprayLock: "strict_no_spray",
  },
  {
    code: 69,
    name: "End of Flowering / Fruit Set",
    openBloomPct: "0%",
    hiveAction: "All hives removed to recovery forage / honey-flow apiaries.",
    sprayLock: "open",
  },
];

export interface ScientificCropProfile {
  id: string;
  name: string;
  scientificName: string;
  regionFocus: "East Africa & Global" | "East Africa Priority" | "Global Temperate";
  kleinDependence: KleinDependenceClass;
  yieldLossWithoutBees: string;
  tBaseC: number;
  tUpperC: number;
  gddToBbch61: number;
  gddToBbch65: number;
  gddToBbch67: number;
  bloomDurationDays: [number, number];
  eppDays: [number, number];
  placementTriggerPct: string;
  placementBbch: BbchStageCode;
  removalTrigger: string;
  hivesPerAcre: [number, number];
  framesPerAcre: [number, number];
  palletSpacing: string;
  nectarProfile: string;
  visitsPerFlower: string;
  visitsFor95Set: number;
  dependencyD: number;
  decayLambdaM: number;
  nectarAttractiveness: number; // 1..10
  maxYieldKgPerAcre: number;
  farmgatePriceUsdPerKg: number;
  surplusHoneyKgPerAcre: number;
  pollenizerRatio: string;
  peakForagingWindow: string;
  eastAfricaSeason: string;
  floralBiologyNotes: string;
  dichogamy?: {
    typeALabel: string;
    typeAMorning: string;
    typeAAfternoon: string;
    typeBLabel: string;
    typeBMorning: string;
    typeBAfternoon: string;
    optimalTempC: string;
    coolDisruptionNote: string;
  };
  citations: string[];
}

export const SCIENTIFIC_CROPS: ScientificCropProfile[] = [
  {
    id: "avocado_hass",
    name: "Avocado (Hass / Fuerte)",
    scientificName: "Persea americana",
    regionFocus: "East Africa Priority",
    kleinDependence: "High",
    yieldLossWithoutBees: "40% – <90%",
    tBaseC: 10,
    tUpperC: 33,
    gddToBbch61: 210,
    gddToBbch65: 340,
    gddToBbch67: 510,
    bloomDurationDays: [35, 55],
    eppDays: [1, 2],
    placementTriggerPct: "10–25% open bloom",
    placementBbch: 61,
    removalTrigger: "85% petal fall / fruit-set swelling",
    hivesPerAcre: [2.0, 4.0],
    framesPerAcre: [16, 32],
    palletSpacing: "4–8 hives per drop, every 150–200 m between Type A & B rows",
    nectarProfile: "90–95% sucrose + 1–6% perseitol (7-C sugar alcohol); low relative attractiveness vs. citrus/wildflowers",
    visitsPerFlower: "5–10 nectar-forager visits across female phase",
    visitsFor95Set: 6.0,
    dependencyD: 0.65,
    decayLambdaM: 220,
    nectarAttractiveness: 3.5,
    maxYieldKgPerAcre: 5665,
    farmgatePriceUsdPerKg: 0.95,
    surplusHoneyKgPerAcre: 2.0,
    pollenizerRatio: "Interplant Type A (Hass) & Type B (Fuerte/Bacon) every 1–2 rows",
    peakForagingWindow: "08:30–11:30 & 14:00–16:30 (matches Type A/B overlap)",
    eastAfricaSeason: "Aug–Oct (Central/Rift highlands: Murang'a, Kiambu, Meru, Arusha)",
    floralBiologyNotes:
      "Synchronous protogynous dichogamy: each flower opens female on Day 1 and male on Day 2. Nectar-collecting bees are superior pollinators to pollen collectors because they contact both anthers and receptive stigmas. Avoid competing blooming weeds in orchard alleys.",
    dichogamy: {
      typeALabel: "Type A (Hass, Reed, Lamb Hass, Pinkerton)",
      typeAMorning: "Day 1 Morning (08:30–12:00): Female (stigma receptive)",
      typeAAfternoon: "Day 2 Afternoon (13:30–17:00): Male (pollen shed)",
      typeBLabel: "Type B (Fuerte, Bacon, Zutano, Ettinger)",
      typeBMorning: "Day 2 Morning (08:30–12:00): Male (pollen shed)",
      typeBAfternoon: "Day 1 Afternoon (13:30–17:00): Female (stigma receptive)",
      optimalTempC: "20–25°C day, >15°C night",
      coolDisruptionNote:
        "Nights <10°C delay opening into afternoon and induce partial self-overlap, reducing cross-pollination vigor.",
    },
    citations: [
      "Davenport (1986), Horticultural Reviews 8:257–289",
      "Ish-Am & Eisikowitch (1998), Journal of Horticultural Science & Biotechnology 73:200–206",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "mango",
    name: "Mango (Apple / Ngowe)",
    scientificName: "Mangifera indica",
    regionFocus: "East Africa Priority",
    kleinDependence: "High",
    yieldLossWithoutBees: "40% – 85%",
    tBaseC: 12,
    tUpperC: 36,
    gddToBbch61: 180,
    gddToBbch65: 290,
    gddToBbch67: 440,
    bloomDurationDays: [21, 35],
    eppDays: [1, 3],
    placementTriggerPct: "10–15% panicle anthesis",
    placementBbch: 61,
    removalTrigger: "80% panicle senescence / pea-size fruit set",
    hivesPerAcre: [1.5, 2.5],
    framesPerAcre: [12, 20],
    palletSpacing: "4–6 hives per shaded station, max 200 m apart",
    nectarProfile: "High-sugar nectar (30–45% Brix) in minute hermaphroditic & staminate panicle flowers",
    visitsPerFlower: "3–6 visits per hermaphroditic floret",
    visitsFor95Set: 4.5,
    dependencyD: 0.65,
    decayLambdaM: 260,
    nectarAttractiveness: 4.5,
    maxYieldKgPerAcre: 4856,
    farmgatePriceUsdPerKg: 0.45,
    surplusHoneyKgPerAcre: 3.2,
    pollenizerRatio: "Mix compatible varieties (Apple/Ngowe/Tommy Atkins) in alternating blocks ≤200 m",
    peakForagingWindow: "06:30–11:00 (foraging drops sharply in dryland midday heat >33°C)",
    eastAfricaSeason: "Jul–Sep (Makueni, Kibwezi, Kilifi, Tana River)",
    floralBiologyNotes:
      "Panicles carry 1,000–6,000 tiny flowers with low hermaphroditic ratio (5–35%). Place hives under indigenous canopy shade with clean water troughs to prevent A. m. scutellata heat stress and midday foraging drop.",
    citations: [
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Garibaldi et al. (2013), Science 339:1608–1611",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "macadamia",
    name: "Macadamia",
    scientificName: "Macadamia integrifolia",
    regionFocus: "East Africa Priority",
    kleinDependence: "High",
    yieldLossWithoutBees: "40% – <90%",
    tBaseC: 10,
    tUpperC: 32,
    gddToBbch61: 200,
    gddToBbch65: 330,
    gddToBbch67: 480,
    bloomDurationDays: [25, 40],
    eppDays: [2, 3],
    placementTriggerPct: "10–20% raceme anthesis",
    placementBbch: 61,
    removalTrigger: "80% raceme browning",
    hivesPerAcre: [2.0, 3.0],
    framesPerAcre: [16, 24],
    palletSpacing: "4–8 hives distributed along windbreaks every 180 m",
    nectarProfile: "Low-concentration floral nectar (15–25% Brix); bees prefer pollen collection over nectar",
    visitsPerFlower: "150+ bee visits per raceme (100–300 florets/raceme)",
    visitsFor95Set: 5.5,
    dependencyD: 0.85,
    decayLambdaM: 240,
    nectarAttractiveness: 4.5,
    maxYieldKgPerAcre: 1538,
    farmgatePriceUsdPerKg: 1.45,
    surplusHoneyKgPerAcre: 4.8,
    pollenizerRatio: "Alternate compatible clones (e.g., Beaumont, Kakea, Own Choice) every 2 rows",
    peakForagingWindow: "07:30–14:30 (optimal 18–28°C)",
    eastAfricaSeason: "Jul–Sep & Feb–Mar (Embu, Murang'a, Kirinyaga, Meru)",
    floralBiologyNotes:
      "Partially self-incompatible; cross-pollination between cultivars dramatically reduces immature nut drop and increases kernel weight & Grade-1 oil recovery. High colony density compensates for low nectar sugar concentration.",
    citations: [
      "Heard (1994), Australian Journal of Agricultural Research 45:1303–1311",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "coffee_arabica",
    name: "Coffee (Arabica)",
    scientificName: "Coffea arabica",
    regionFocus: "East Africa Priority",
    kleinDependence: "Modest",
    yieldLossWithoutBees: "10% – <40%",
    tBaseC: 10,
    tUpperC: 30,
    gddToBbch61: 120,
    gddToBbch65: 160,
    gddToBbch67: 210,
    bloomDurationDays: [4, 9],
    eppDays: [1, 2],
    placementTriggerPct: "Immediately upon post-rain bud swelling (BBCH 59–60)",
    placementBbch: 60,
    removalTrigger: "Day 7–9 full petal wilting",
    hivesPerAcre: [1.0, 2.0],
    framesPerAcre: [10, 16],
    palletSpacing: "4–6 hives per block edge (shaded)",
    nectarProfile: "Fragrant sucrose-rich nectar (25–38% Brix) with trace caffeine boosting bee memory retention",
    visitsPerFlower: "2–4 visits during 48-hour open window",
    visitsFor95Set: 2.5,
    dependencyD: 0.25,
    decayLambdaM: 320,
    nectarAttractiveness: 7.5,
    maxYieldKgPerAcre: 728,
    farmgatePriceUsdPerKg: 3.2,
    surplusHoneyKgPerAcre: 4.8,
    pollenizerRatio: "Self-fertile blocks; edge shade trees & bee corridors within 250 m boost berry weight 15–30%",
    peakForagingWindow: "07:00–13:00 (2–3 days post-trigger rain)",
    eastAfricaSeason: "Mar–Apr (Masika) & Oct–Nov (Vuli) — triggered 7–10 days after >15 mm rain",
    floralBiologyNotes:
      "Synchronous rain-triggered mass bloom lasts only 48–72h per flush. Although C. arabica is self-fertile, bee visitation increases fruit set by 15–30%, raises berry weight, and lowers defective peaberry rates.",
    citations: [
      "Klein et al. (2003), Proc. R. Soc. B 270:955–961",
      "Wright et al. (2013), Science 339:1202–1204 (Caffeine memory effect)",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "sunflower",
    name: "Sunflower (Hybrid)",
    scientificName: "Helianthus annuus",
    regionFocus: "East Africa & Global",
    kleinDependence: "Modest",
    yieldLossWithoutBees: "10% – <40%",
    tBaseC: 8,
    tUpperC: 34,
    gddToBbch61: 680,
    gddToBbch65: 790,
    gddToBbch67: 920,
    bloomDurationDays: [14, 21],
    eppDays: [2, 4],
    placementTriggerPct: "10–15% heads opening (R5.1 stage)",
    placementBbch: 61,
    removalTrigger: "R6 ray-petal drop complete",
    hivesPerAcre: [1.5, 3.0],
    framesPerAcre: [12, 24],
    palletSpacing: "4–10 hives along field borders, max 250 m flight depth",
    nectarProfile: "Rich hexose/sucrose nectar (35–55% Brix); abundant yellow pollen",
    visitsPerFlower: "2–4 bee visits per concentric floret ring",
    visitsFor95Set: 4.0,
    dependencyD: 0.35,
    decayLambdaM: 420,
    nectarAttractiveness: 8.5,
    maxYieldKgPerAcre: 1052,
    farmgatePriceUsdPerKg: 0.52,
    surplusHoneyKgPerAcre: 10.1,
    pollenizerRatio: "Hybrid seed production: 4–6 female rows : 2 male-fertile restorer rows",
    peakForagingWindow: "07:00–11:30 & 15:00–17:30",
    eastAfricaSeason: "May–Jun & Dec–Jan (Makueni, Rift Valley, Eastern)",
    floralBiologyNotes:
      "Disc florets open concentrically from outer rim inward over 6–10 days per head. Managed honeybees + wild bees boost seed fill, test weight, and oil percentage significantly.",
    citations: [
      "Greenleaf & Kremen (2006), PNAS 103:13890–13895",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "watermelon",
    name: "Watermelon",
    scientificName: "Citrullus lanatus",
    regionFocus: "East Africa & Global",
    kleinDependence: "Essential",
    yieldLossWithoutBees: "≥90% (Essential)",
    tBaseC: 12,
    tUpperC: 35,
    gddToBbch61: 420,
    gddToBbch65: 560,
    gddToBbch67: 780,
    bloomDurationDays: [21, 35],
    eppDays: [0.5, 1],
    placementTriggerPct: "First female flowers open (5–10% vine bloom)",
    placementBbch: 60,
    removalTrigger: "Final fruit set / crown maturity",
    hivesPerAcre: [1.5, 2.5],
    framesPerAcre: [12, 20],
    palletSpacing: "2–4 hives every 150 m along field edges",
    nectarProfile: "High-sugar nectar (30–40% Brix); sticky heavy pollen requiring direct bee transfer",
    visitsPerFlower: "8–12 visits (500–1,000 pollen grains) per female flower",
    visitsFor95Set: 10.0,
    dependencyD: 0.95,
    decayLambdaM: 210,
    nectarAttractiveness: 5.5,
    maxYieldKgPerAcre: 12950,
    farmgatePriceUsdPerKg: 0.28,
    surplusHoneyKgPerAcre: 4.0,
    pollenizerRatio: "Seedless triploid: 1 diploid pollenizer plant per 2–3 triploid plants (25–33%)",
    peakForagingWindow: "06:30–11:00 ONLY (female flowers close by midday)",
    eastAfricaSeason: "Year-round under irrigation (Kibwezi, Loitoktok, Tana River)",
    floralBiologyNotes:
      "Monoecious with separate male and female flowers that open for a SINGLE morning (06:00–11:30). Under-pollinated flowers abort or form misshapen bottleneck melons. Morning weather between 07:00 and 10:30 is mission-critical.",
    citations: [
      "Stanghellini et al. (1997), HortScience 32:208–211",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "citrus",
    name: "Citrus (Orange / Tangerine)",
    scientificName: "Citrus sinensis / C. reticulata",
    regionFocus: "East Africa & Global",
    kleinDependence: "Little",
    yieldLossWithoutBees: "<10% (sweet orange) to 40%+ (self-incompatible mandarins)",
    tBaseC: 12.8,
    tUpperC: 35,
    gddToBbch61: 190,
    gddToBbch65: 300,
    gddToBbch67: 430,
    bloomDurationDays: [18, 28],
    eppDays: [3, 5],
    placementTriggerPct: "10% bloom (for cross-pollinated mandarins/tangerines)",
    placementBbch: 61,
    removalTrigger: "90% petal fall",
    hivesPerAcre: [1.0, 2.0],
    framesPerAcre: [8, 16],
    palletSpacing: "6–10 hives per block",
    nectarProfile: "Highly attractive aromatic nectar (20–35% Brix) — premier monofloral honey source",
    visitsPerFlower: "3–5 visits per flower",
    visitsFor95Set: 3.0,
    dependencyD: 0.25,
    decayLambdaM: 380,
    nectarAttractiveness: 9.0,
    maxYieldKgPerAcre: 8903,
    farmgatePriceUsdPerKg: 0.38,
    surplusHoneyKgPerAcre: 14.2,
    pollenizerRatio: "Self-incompatible mandarins/tangelos: 1 pollenizer row per 2–3 main rows",
    peakForagingWindow: "07:30–16:00 (optimal 18–30°C)",
    eastAfricaSeason: "Aug–Oct & Mar–Apr (Makueni, Machakos, Coast)",
    floralBiologyNotes:
      "Extreme caution if growing seedless mandarins (exclude bees) vs. self-incompatible tangelos/clementines (require bees). Citrus nectar strongly outcompetes adjacent avocado orchards.",
    citations: [
      "Sanford (2003), UF/IFAS Extension ENY-154",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
    ],
  },
  {
    id: "apple",
    name: "Apple",
    scientificName: "Malus domestica",
    regionFocus: "Global Temperate",
    kleinDependence: "High",
    yieldLossWithoutBees: "40% – <90%",
    tBaseC: 4.5,
    tUpperC: 30,
    gddToBbch61: 220,
    gddToBbch65: 290,
    gddToBbch67: 380,
    bloomDurationDays: [10, 16],
    eppDays: [2, 5],
    placementTriggerPct: "10% bloom (exact King Bloom opening)",
    placementBbch: 61,
    removalTrigger: "80% petal fall (before thinning/post-bloom sprays)",
    hivesPerAcre: [1.5, 2.5],
    framesPerAcre: [12, 20],
    palletSpacing: "4–8 hives in warm sunny pockets every 150 m",
    nectarProfile: "35–55% Brix sucrose-rich nectar; high-value pollen",
    visitsPerFlower: "5–8 visits to fertilize all 10 ovules (asymmetric fruit if <5 seeds)",
    visitsFor95Set: 6.0,
    dependencyD: 0.65,
    decayLambdaM: 250,
    nectarAttractiveness: 7.5,
    maxYieldKgPerAcre: 14164,
    farmgatePriceUsdPerKg: 0.65,
    surplusHoneyKgPerAcre: 4.5,
    pollenizerRatio: "1 pollenizer tree (e.g. crabapple / Gala) every 3rd tree in every 3rd row (11–15%)",
    peakForagingWindow: "09:30–16:00 (when ambient >14°C)",
    eastAfricaSeason: "Temperate spring (Apr–May) / cool Kenyan highlands (Aug–Sep)",
    floralBiologyNotes:
      "Central 'king bloom' produces the largest, highest-grade fruit. Placing hives before 10% bloom causes bees to lock onto dandelions/clover instead of apple pollenizers.",
    citations: [
      "Williams (1965), Journal of Horticultural Science 40:31–41 (Original EPP)",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Sanzol & Herrero (2001), Scientia Horticulturae 90:1–17",
    ],
  },
  {
    id: "almond",
    name: "Almond",
    scientificName: "Prunus dulcis",
    regionFocus: "Global Temperate",
    kleinDependence: "High",
    yieldLossWithoutBees: "65% – 95%",
    tBaseC: 4.5,
    tUpperC: 30,
    gddToBbch61: 160,
    gddToBbch65: 230,
    gddToBbch67: 320,
    bloomDurationDays: [14, 21],
    eppDays: [3, 5],
    placementTriggerPct: "1–10% bloom (immediate bloom break)",
    placementBbch: 60,
    removalTrigger: "90% petal fall",
    hivesPerAcre: [2.0, 2.5],
    framesPerAcre: [16, 20],
    palletSpacing: "8–12 hives per drop, 250–300 m intervals",
    nectarProfile: "25–40% Brix nectar; heavy self-incompatible pollen",
    visitsPerFlower: "4–6 cross-variety visits",
    visitsFor95Set: 5.0,
    dependencyD: 0.85,
    decayLambdaM: 260,
    nectarAttractiveness: 6.5,
    maxYieldKgPerAcre: 1093,
    farmgatePriceUsdPerKg: 4.6,
    surplusHoneyKgPerAcre: 2.0,
    pollenizerRatio: "1:1 or 1:2:1 alternating rows (Nonpareil with compatible early/late pollenizers)",
    peakForagingWindow: "10:00–15:30 (critical >13°C flights in early spring)",
    eastAfricaSeason: "Global temperate early spring (Feb–Mar)",
    floralBiologyNotes:
      "Compressed 3-week bloom in weed-free orchards. Colony strength audit (≥8 frames of bees) is essential because marginal 13–15°C spring days sharply restrict weak colonies.",
    citations: [
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Connell (2000), HortTechnology 10:531–534",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "blueberry",
    name: "Blueberry (Highbush)",
    scientificName: "Vaccinium corymbosum",
    regionFocus: "Global Temperate",
    kleinDependence: "High",
    yieldLossWithoutBees: "40% – <90%",
    tBaseC: 7.0,
    tUpperC: 30,
    gddToBbch61: 240,
    gddToBbch65: 360,
    gddToBbch67: 490,
    bloomDurationDays: [21, 30],
    eppDays: [3, 6],
    placementTriggerPct: "5–10% open bloom (staggered by cultivar)",
    placementBbch: 61,
    removalTrigger: "85% corolla drop",
    hivesPerAcre: [2.5, 4.0],
    framesPerAcre: [20, 32],
    palletSpacing: "4–6 hives per drop along field margins",
    nectarProfile: "Urn-shaped corolla; poricidal anthers benefit strongly from buzz-pollinating bees + dense honeybees",
    visitsPerFlower: "6–10 visits for maximum berry weight & early ripening",
    visitsFor95Set: 8.0,
    dependencyD: 0.65,
    decayLambdaM: 210,
    nectarAttractiveness: 5.5,
    maxYieldKgPerAcre: 4047,
    farmgatePriceUsdPerKg: 3.1,
    surplusHoneyKgPerAcre: 3.5,
    pollenizerRatio: "Alternate 2–4 rows of overlapping-bloom cultivars; add bumblebee quads for buzz pollination",
    peakForagingWindow: "09:00–16:30 (optimal 16–26°C)",
    eastAfricaSeason: "Temperate spring (Apr–May) / Naivasha & highland berries",
    floralBiologyNotes:
      "Narrow bell-shaped flowers reduce single-visit honeybee efficiency; high stocking density plus wild/bumblebee synergy raises seed count and berry mass.",
    citations: [
      "Isaacs & Kirk (2010), Journal of Applied Ecology 47:841–849",
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
    ],
  },
  {
    id: "passionfruit",
    name: "Passionfruit",
    scientificName: "Passiflora edulis",
    regionFocus: "East Africa Priority",
    kleinDependence: "Essential",
    yieldLossWithoutBees: "≥90% (Essential)",
    tBaseC: 12,
    tUpperC: 34,
    gddToBbch61: 160,
    gddToBbch65: 260,
    gddToBbch67: 420,
    bloomDurationDays: [30, 60],
    eppDays: [0.5, 1],
    placementTriggerPct: "10% trellis bloom (protect carpenter bees + supplement honeybees)",
    placementBbch: 61,
    removalTrigger: "Continuous across fruiting flush",
    hivesPerAcre: [1.0, 2.0],
    framesPerAcre: [10, 16],
    palletSpacing: "2–4 hives per trellis edge + deadwood carpenter-bee nesting posts",
    nectarProfile: "Copious sucrose-rich nectar (40–50% Brix); large sticky pollen grains",
    visitsPerFlower: "3–5 large-bee visits during afternoon flower opening",
    visitsFor95Set: 4.0,
    dependencyD: 0.92,
    decayLambdaM: 200,
    nectarAttractiveness: 7.0,
    maxYieldKgPerAcre: 6070,
    farmgatePriceUsdPerKg: 0.85,
    surplusHoneyKgPerAcre: 2.5,
    pollenizerRatio: "Mix yellow/purple vines + deadwood Xylocopa carpenter-bee posts every 50 m",
    peakForagingWindow: "12:30–17:30 (flowers open midday & close by dusk)",
    eastAfricaSeason: "Bimodal (Apr–Jun & Oct–Dec, Rift Valley & Central Kenya)",
    floralBiologyNotes:
      "Self-incompatible yellow passionfruit relies heavily on large carpenter bees (Xylocopa spp.) and dense honeybees. Preserve deadwood nesting habitat along fence lines.",
    citations: [
      "Garibaldi et al. (2013), Science 339:1608–1611",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
  {
    id: "canola",
    name: "Canola / Rapeseed",
    scientificName: "Brassica napus",
    regionFocus: "Global Temperate",
    kleinDependence: "Modest",
    yieldLossWithoutBees: "10% – <40%",
    tBaseC: 5.0,
    tUpperC: 30,
    gddToBbch61: 420,
    gddToBbch65: 560,
    gddToBbch67: 720,
    bloomDurationDays: [21, 30],
    eppDays: [2, 4],
    placementTriggerPct: "15–20% bloom",
    placementBbch: 61,
    removalTrigger: "90% petal drop (pod fill)",
    hivesPerAcre: [1.5, 2.5],
    framesPerAcre: [12, 20],
    palletSpacing: "8–12 hives per border station",
    nectarProfile: "Abundant 35–50% Brix nectar (rapidly crystallizes if left in comb); high-protein pollen",
    visitsPerFlower: "3–5 visits boost pod uniformity & earlier harvest maturity",
    visitsFor95Set: 3.5,
    dependencyD: 0.25,
    decayLambdaM: 400,
    nectarAttractiveness: 9.0,
    maxYieldKgPerAcre: 1214,
    farmgatePriceUsdPerKg: 0.58,
    surplusHoneyKgPerAcre: 16.0,
    pollenizerRatio: "Hybrid seed canola: 6–8 male-sterile rows : 2 pollen-fertile rows",
    peakForagingWindow: "08:30–16:30 (optimal 16–28°C)",
    eastAfricaSeason: "Highland cool season (Timau, Mau Narok, Eldoret)",
    floralBiologyNotes:
      "Insect pollination synchronizes pod ripening and increases seed oil content. Extract canola honey promptly before it granulates in frames.",
    citations: [
      "Sabbahi et al. (2005), Journal of Economic Entomology 98:367–372",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
    ],
  },
];

export interface DailyWeatherInput {
  date: string;
  tMinC: number;
  tMaxC: number;
  windMaxKmh: number;
  precipMm: number;
  cloudPct?: number;
}

export interface DailyPhenologyForecastRow {
  date: string;
  tMinC: number;
  tMaxC: number;
  windMaxKmh: number;
  precipMm: number;
  dailyGdd: number;
  cumulativeGdd: number;
  foragingHours: number;
  flightStatus: "Optimal" | "Restricted" | "Grounded";
  flightScore: number;
  limitingFactor: string;
}

export interface BloomSynchronyAssessment {
  crop: ScientificCropProfile;
  currentBbch: BbchStageMeta;
  avgDailyGdd: number;
  avgForagingHours: number;
  daysToMoveIn: number | null;
  daysToPeak: number | null;
  daysToRemoval: number | null;
  synchronyScore: number; // 0..100
  eppRisk: "Low" | "Moderate" | "High";
  eppRiskReason: string;
  sprayLockStatus: "open" | "buffer_72h" | "strict_no_spray";
  sprayLockMessage: string;
  recommendedHivesMin: number;
  recommendedHivesMax: number;
  weatherAdjustedHives: number;
  recommendedFramesTotal: number;
  forecastRows: DailyPhenologyForecastRow[];
}

/**
 * Standard capped thermal-time Growing Degree Days (Baskerville-Emin / horizontal cutoff).
 */
export function computeDailyGdd(
  tMinC: number,
  tMaxC: number,
  tBaseC: number,
  tUpperC: number,
): number {
  const effMin = Math.max(tBaseC, Math.min(tMinC, tUpperC));
  const effMax = Math.max(tBaseC, Math.min(tMaxC, tUpperC));
  return Number(Math.max(0, (effMin + effMax) / 2 - tBaseC).toFixed(1));
}

/**
 * Estimates daily Honeybee Foraging Hours (BFH) and flight viability from meteorological data.
 * Grounded in Apis mellifera flight physiology:
 *  - Minimum flight: 12°C; optimal 16–32°C; heat/water-foraging shift >36°C
 *  - Wind: >24 km/h restricts flights; >35 km/h grounds foragers
 *  - Rain: >3 mm/day significantly curtails flight; >10 mm grounds flights
 */
export function computeBeeForagingHours(day: DailyWeatherInput): {
  foragingHours: number;
  flightStatus: "Optimal" | "Restricted" | "Grounded";
  flightScore: number;
  limitingFactor: string;
} {
  const { tMinC, tMaxC, windMaxKmh, precipMm, cloudPct = 35 } = day;
  const meanDayTemp = tMinC + (tMaxC - tMinC) * 0.68;

  // Base daylight foraging ceiling (~10h in equatorial/temperate bloom)
  let hours = 10.0;
  let limitingFactor = "Ideal foraging microclimate";

  // Temperature penalty
  if (tMaxC < 12) {
    hours = 0;
    limitingFactor = `Too cold (<12°C max: ${tMaxC.toFixed(1)}°C)`;
  } else if (meanDayTemp < 16) {
    const factor = Math.max(0.15, (meanDayTemp - 11) / 5);
    hours *= factor;
    limitingFactor = `Cool daytime temp (${meanDayTemp.toFixed(1)}°C)`;
  } else if (tMaxC > 36) {
    hours *= 0.62;
    limitingFactor = `Heat stress (>36°C — bees shift to water/cooling)`;
  }

  // Wind penalty
  if (windMaxKmh >= 35) {
    hours = Math.min(hours, 1.0);
    limitingFactor = `High wind (${windMaxKmh.toFixed(0)} km/h ≥ 35 km/h)`;
  } else if (windMaxKmh >= 24) {
    hours *= 0.65;
    if (limitingFactor === "Ideal foraging microclimate") {
      limitingFactor = `Gusty wind (${windMaxKmh.toFixed(0)} km/h)`;
    }
  }

  // Precipitation penalty
  if (precipMm >= 12) {
    hours = Math.min(hours, 1.0);
    limitingFactor = `Heavy rain (${precipMm.toFixed(1)} mm)`;
  } else if (precipMm >= 3) {
    hours *= 0.55;
    if (limitingFactor === "Ideal foraging microclimate") {
      limitingFactor = `Rain showers (${precipMm.toFixed(1)} mm)`;
    }
  }

  // Heavy overcast reduction
  if (cloudPct > 80 && hours > 0) {
    hours *= 0.85;
  }

  const clampedHours = Number(Math.max(0, Math.min(10, hours)).toFixed(1));
  const flightScore = Math.round((clampedHours / 10) * 100);
  const flightStatus: "Optimal" | "Restricted" | "Grounded" =
    clampedHours >= 6.0 ? "Optimal" : clampedHours >= 2.5 ? "Restricted" : "Grounded";

  return { foragingHours: clampedHours, flightStatus, flightScore, limitingFactor };
}

export function evaluateBloomSynchrony(params: {
  crop: ScientificCropProfile;
  currentBbchCode: BbchStageCode;
  accumulatedGdd: number;
  forecastDays: DailyWeatherInput[];
  acreage: number;
  framesPerHive: number;
}): BloomSynchronyAssessment {
  const { crop, currentBbchCode, accumulatedGdd, forecastDays, acreage, framesPerHive } = params;
  const currentBbch = BBCH_STAGES.find((s) => s.code === currentBbchCode) || BBCH_STAGES[3];

  let runningGdd = Math.max(0, accumulatedGdd);
  const forecastRows: DailyPhenologyForecastRow[] = forecastDays.map((d) => {
    const dailyGdd = computeDailyGdd(d.tMinC, d.tMaxC, crop.tBaseC, crop.tUpperC);
    runningGdd = Number((runningGdd + dailyGdd).toFixed(1));
    const bfh = computeBeeForagingHours(d);
    return {
      date: d.date,
      tMinC: d.tMinC,
      tMaxC: d.tMaxC,
      windMaxKmh: d.windMaxKmh,
      precipMm: d.precipMm,
      dailyGdd,
      cumulativeGdd: runningGdd,
      foragingHours: bfh.foragingHours,
      flightStatus: bfh.flightStatus,
      flightScore: bfh.flightScore,
      limitingFactor: bfh.limitingFactor,
    };
  });

  const avgDailyGdd =
    forecastRows.length > 0
      ? Number((forecastRows.reduce((s, r) => s + r.dailyGdd, 0) / forecastRows.length).toFixed(1))
      : 10.0;

  const avgForagingHours =
    forecastRows.length > 0
      ? Number((forecastRows.reduce((s, r) => s + r.foragingHours, 0) / forecastRows.length).toFixed(1))
      : 7.0;

  const safeRate = Math.max(1.0, avgDailyGdd);
  const daysToMoveIn =
    currentBbchCode >= crop.placementBbch
      ? 0
      : Math.max(0, Math.ceil((crop.gddToBbch61 - accumulatedGdd) / safeRate));
  const daysToPeak =
    currentBbchCode >= 65
      ? 0
      : Math.max(0, Math.ceil((crop.gddToBbch65 - accumulatedGdd) / safeRate));
  const daysToRemoval =
    currentBbchCode >= 67
      ? 0
      : Math.max(0, Math.ceil((crop.gddToBbch67 - accumulatedGdd) / safeRate));

  // EPP x Foraging Synchrony Risk
  const maxForecastTemp =
    forecastRows.length > 0 ? Math.max(...forecastRows.map((r) => r.tMaxC)) : 26;
  const groundedDays = forecastRows.filter((r) => r.flightStatus === "Grounded").length;
  const shortEpp = crop.eppDays[0] <= 1.5;

  let eppRisk: "Low" | "Moderate" | "High" = "Low";
  let eppRiskReason = `Good synchrony: ${avgForagingHours} Bee-Foraging Hours/day aligns cleanly with ${crop.name}'s ${crop.eppDays[0]}–${crop.eppDays[1]} day EPP.`;

  if ((shortEpp && avgForagingHours < 4.5) || groundedDays >= 3) {
    eppRisk = "High";
    eppRiskReason = `High pollination mismatch risk: ${crop.name} has a narrow ${crop.eppDays[0]}–${crop.eppDays[1]} day EPP while ${groundedDays} forecast days are flight-grounded (${avgForagingHours} BFH/day). Increase colony strength/density by +25%.`;
  } else if (maxForecastTemp > crop.tUpperC || avgForagingHours < 6.0) {
    eppRisk = "Moderate";
    eppRiskReason =
      maxForecastTemp > crop.tUpperC
        ? `Thermal compression: peak temps (${maxForecastTemp.toFixed(1)}°C > ${crop.tUpperC}°C) accelerate stigma senescence & shorten EPP. Ensure shade & water near hives.`
        : `Moderate flight constraint (${avgForagingHours} BFH/day). Deploy strong ≥10-frame colonies to maximize short flight windows.`;
  }

  const synchronyScore = Math.max(
    15,
    Math.min(
      100,
      Math.round(
        (avgForagingHours / 10) * 75 +
          (eppRisk === "Low" ? 25 : eppRisk === "Moderate" ? 12 : 0),
      ),
    ),
  );

  // Spray-Safety Interlock
  const sprayLockStatus = currentBbch.sprayLock;
  const sprayLockMessage =
    sprayLockStatus === "strict_no_spray"
      ? `STRICT NO-SPRAY LOCK (BBCH ${currentBbch.code}): Active bloom — zero insecticides or bee-toxic fungicides permitted. Bees actively foraging.`
      : sprayLockStatus === "buffer_72h"
        ? `48–72h PRE-PLACEMENT BUFFER (BBCH ${currentBbch.code}): Cease residual insecticide sprays immediately before moving hives in.`
        : `Spray Window Open (BBCH ${currentBbch.code}): No active crop bloom; still check for blooming orchard understory weeds before spraying.`;

  // Frames-Per-Acre & Weather-Adjusted Stocking Density (Delaplane & Mayer 2000)
  const safeAcres = Math.max(0.5, acreage);
  const safeFramesPerHive = Math.max(6, framesPerHive);
  const weatherBuffer = eppRisk === "High" ? 1.25 : eppRisk === "Moderate" ? 1.12 : 1.0;

  const targetFramesMid = ((crop.framesPerAcre[0] + crop.framesPerAcre[1]) / 2) * safeAcres;
  const recommendedFramesTotal = Math.round(targetFramesMid * weatherBuffer);
  const recommendedHivesMin = Math.max(1, Math.ceil((crop.framesPerAcre[0] * safeAcres) / safeFramesPerHive));
  const recommendedHivesMax = Math.max(recommendedHivesMin, Math.ceil((crop.framesPerAcre[1] * safeAcres) / safeFramesPerHive));
  const weatherAdjustedHives = Math.max(
    recommendedHivesMin,
    Math.ceil(recommendedFramesTotal / safeFramesPerHive),
  );

  return {
    crop,
    currentBbch,
    avgDailyGdd,
    avgForagingHours,
    daysToMoveIn,
    daysToPeak,
    daysToRemoval,
    synchronyScore,
    eppRisk,
    eppRiskReason,
    sprayLockStatus,
    sprayLockMessage,
    recommendedHivesMin,
    recommendedHivesMax,
    weatherAdjustedHives,
    recommendedFramesTotal,
    forecastRows,
  };
}

export function buildScientificPhenologyMarkdown(params: {
  assessment: BloomSynchronyAssessment;
  region: string;
  acreage: number;
  framesPerHive: number;
  accumulatedGdd: number;
  notes?: string;
}): string {
  const { assessment, region, acreage, framesPerHive, accumulatedGdd, notes } = params;
  const { crop } = assessment;

  const forecastTable = assessment.forecastRows
    .map(
      (r) =>
        `| ${r.date} | ${r.tMinC.toFixed(1)}–${r.tMaxC.toFixed(1)}°C | ${r.windMaxKmh.toFixed(0)} km/h | ${r.precipMm.toFixed(1)} mm | +${r.dailyGdd} (${r.cumulativeGdd}) | ${r.foragingHours} h (${r.flightStatus}) |`,
    )
    .join("\n");

  return `# BeeYield Scientific Bloom Phenology & Pollination Synchrony Report

- **Crop:** ${crop.name} (*${crop.scientificName}*)
- **Region:** ${region}
- **Current Stage:** BBCH ${assessment.currentBbch.code} — ${assessment.currentBbch.name} (${assessment.currentBbch.openBloomPct} open bloom)
- **Klein et al. (2007) Pollinator Dependence:** ${crop.kleinDependence} (${crop.yieldLossWithoutBees} yield loss without pollinators)
- **Thermal-Time GDD:** ${accumulatedGdd} GDD accumulated (Base ${crop.tBaseC}°C / Upper ${crop.tUpperC}°C; Forecast +${assessment.avgDailyGdd} GDD/day)
- **Effective Pollination Period (EPP):** ${crop.eppDays[0]}–${crop.eppDays[1]} days · **EPP Synchrony Risk:** ${assessment.eppRisk} (${assessment.synchronyScore}/100)

## Spray-Safety Interlock
> ${assessment.sprayLockMessage}

## Hive Deployment & Frames-Per-Acre Plan (${acreage} acres @ ${framesPerHive} frames/hive)
- **Placement Trigger:** ${crop.placementTriggerPct} (BBCH ${crop.placementBbch}) — Est. **${assessment.daysToMoveIn === 0 ? "NOW (Move-in window active)" : `${assessment.daysToMoveIn} days`}**
- **Peak Bloom (BBCH 65):** Est. **${assessment.daysToPeak === 0 ? "ACTIVE" : `${assessment.daysToPeak} days`}**
- **Hive Removal Trigger:** ${crop.removalTrigger} — Est. **${assessment.daysToRemoval === 0 ? "NOW" : `${assessment.daysToRemoval} days`}**
- **Recommended Stocking:** **${assessment.weatherAdjustedHives} hives** (${assessment.recommendedFramesTotal} total active frames; baseline ${assessment.recommendedHivesMin}–${assessment.recommendedHivesMax} hives)
- **Pallet Distribution:** ${crop.palletSpacing}

## 7-Day Thermal-Time & Bee-Foraging Hours (BFH) Forecast
| Date | Temp (Min–Max) | Wind Max | Rain | Daily GDD (Cum.) | Bee-Foraging Hours |
| :--- | :--- | :--- | :--- | :--- | :--- |
${forecastTable || "| — | — | — | — | — | — |"}

## Floral Biology & Pollination Mechanics
- **Nectar Profile:** ${crop.nectarProfile}
- **Visits Required:** ${crop.visitsPerFlower}
- **Peak Foraging Window:** ${crop.peakForagingWindow}
- **Biology Notes:** ${crop.floralBiologyNotes}
${notes ? `\n## Beekeeper Field Notes\n${notes}\n` : ""}
## Peer-Reviewed References
${crop.citations.map((c) => `- ${c}`).join("\n")}
`;
}

export type CompetitiveBloomLevel = "low" | "moderate" | "high";

export interface YieldAndFieldPlanResult {
  /** Expected % of attainable pollination-driven yield achieved (0..100) */
  pollinationSaturationPct: number;
  /** Spatial decay retention factor exp(-d / lambda) at max tree distance */
  spatialRetentionPct: number;
  /** Competitive bloom diversion penalty (%) */
  competitionLossPct: number;
  /** Unpollinated baseline yield (kg) across total acreage */
  baselineYieldKg: number;
  /** Predicted marketable yield with deployed hives (kg) */
  predictedYieldKg: number;
  /** Attainable yield lift attributable to managed + wild pollinators (kg) */
  yieldGainKg: number;
  /** Yield lift percentage vs. unpollinated baseline */
  yieldLiftPct: number;
  /** Estimated gross revenue lift (USD) */
  revenueLiftUsd: number;
  /** Estimated gross revenue lift (KES @ 129 KES/USD reference) */
  revenueLiftKes: number;
  /** Expected surplus honey harvest (kg) across acreage */
  surplusHoneyKg: number;
  /** Recommended interior pallet drops (4-8 hives/drop) */
  recommendedDrops: number;
  /** Clear operational directive for grower + beekeeper */
  spatialAdvice: string;
  competitionAdvice: string;
  contractAuditTargets: string[];
}

export const POLLINATION_CONTRACT_CHECKLIST = [
  {
    id: "colony_strength",
    role: "Beekeeper",
    title: "Colony Strength Audit (UC ANR / Delaplane & Mayer)",
    detail: "Minimum ≥8 frames tightly covered with adult bees and ≥3–4 frames of active brood (eggs + larvae) to drive pollen foraging.",
  },
  {
    id: "spray_cutoff",
    role: "Farmer / Grower",
    title: "48–72h Pre-Placement Spray Cutoff & Active Bloom Lock",
    detail: "Zero insecticides or bee-toxic fungicides from BBCH 59 through BBCH 67; verify zero spray drift from adjacent blocks.",
  },
  {
    id: "weed_mowing",
    role: "Farmer / Grower",
    title: "Competitive Understory Weed Mowing Before Move-In",
    detail: "Mow blooming dandelions, blackjack, and wild clover in orchard alleys before BBCH 60 so bees imprint on the target crop.",
  },
  {
    id: "interior_drops",
    role: "Joint",
    title: "Interior Pallet Distribution (4–8 Hives / Drop)",
    detail: "Scatter drops every 150–250 m along sunny/shaded service roads (Cunningham et al. 2016) rather than clustering on one edge.",
  },
  {
    id: "shade_water",
    role: "Joint",
    title: "Canopy Shade & Clean Water Troughs (East Africa Drylands)",
    detail: "Place shaded stands and water troughs with landing floats within 20 m so colonies don't divert foragers during >35°C heat.",
  },
  {
    id: "pollen_trap_audit",
    role: "Apiarist",
    title: "Mid-Bloom Pollen Trap & Visitation Verification",
    detail: "Run 2-hour pollen trap check on 2 sentinel hives at BBCH 63–65; target ≥60% target-crop pollen fidelity and confirm fruit-set.",
  },
] as const;

/**
 * Mechanistic Yield-Lift, Spatial Decay & Competitive-Bloom Simulator.
 * Combines:
 *  - Klein et al. (2007) pollination dependency D
 *  - Garibaldi et al. (2013, 2016) saturating visitation-to-yield response: 1 - exp(-3 * V / V95)
 *  - Cunningham et al. (2016) exponential spatial decay: exp(-distanceM / decayLambdaM)
 *  - Delaplane & Mayer (2000) colony frame strength scaling (8-frame baseline; 16-frame +30% force bonus)
 */
export function computeYieldAndFieldPlan(params: {
  crop: ScientificCropProfile;
  acreage: number;
  deployedHives: number;
  framesPerHive: number;
  avgForagingHours: number;
  maxTreeDistanceM: number;
  competitiveBloom: CompetitiveBloomLevel;
}): YieldAndFieldPlanResult {
  const {
    crop,
    acreage,
    deployedHives,
    framesPerHive,
    avgForagingHours,
    maxTreeDistanceM,
    competitiveBloom,
  } = params;

  const safeAcres = Math.max(0.5, acreage);
  const safeHives = Math.max(0, deployedHives);

  // Colony strength multiplier: 16-frame double-brood colonies field ~30% more foragers per frame than weak 8-frame boxes
  const strengthBonus = framesPerHive >= 16 ? 1.15 : framesPerHive >= 10 ? 1.05 : 0.95;
  const activeFramesPerAcre = (safeHives * framesPerHive * strengthBonus) / safeAcres;
  const targetFramesPerAcre = (crop.framesPerAcre[0] + crop.framesPerAcre[1]) / 2;

  // Spatial foraging decay (Cunningham et al. 2016)
  const spatialRetention = Math.exp(-Math.max(0, maxTreeDistanceM) / crop.decayLambdaM);

  // Competitive bloom diversion (stronger penalty on low-nectar crops like Avocado/Macadamia)
  const baseCompPenalty =
    competitiveBloom === "high" ? 0.34 : competitiveBloom === "moderate" ? 0.16 : 0.03;
  const attractivenessShield = Math.max(0.4, crop.nectarAttractiveness / 10);
  const effectiveCompLoss = Math.min(0.55, baseCompPenalty / attractivenessShield);

  // Weather foraging factor (normalized to 7.5 optimal BFH/day)
  const weatherFactor = Math.max(0.15, Math.min(1.15, avgForagingHours / 7.5));

  // Effective visits per flower relative to V95
  const densityRatio = targetFramesPerAcre > 0 ? activeFramesPerAcre / targetFramesPerAcre : 0;
  const effectiveVisits =
    crop.visitsFor95Set * densityRatio * spatialRetention * (1 - effectiveCompLoss) * weatherFactor;

  // Garibaldi et al. saturating response: at V = V95 -> 1 - e^-3 = 95% saturation
  const pollinationSaturation = Math.max(
    0,
    Math.min(1, 1 - Math.exp((-3.0 * effectiveVisits) / Math.max(1, crop.visitsFor95Set))),
  );

  const maxTotalYieldKg = crop.maxYieldKgPerAcre * safeAcres;
  const baselineYieldKg = Math.round(maxTotalYieldKg * (1 - crop.dependencyD));
  const predictedYieldKg = Math.round(
    baselineYieldKg + maxTotalYieldKg * crop.dependencyD * pollinationSaturation,
  );
  const yieldGainKg = Math.max(0, predictedYieldKg - baselineYieldKg);
  const yieldLiftPct =
    baselineYieldKg > 0 ? Number(((yieldGainKg / baselineYieldKg) * 100).toFixed(1)) : 0;

  const revenueLiftUsd = Math.round(yieldGainKg * crop.farmgatePriceUsdPerKg);
  const revenueLiftKes = Math.round(revenueLiftUsd * 129);
  const surplusHoneyKg = Math.round(crop.surplusHoneyKgPerAcre * safeAcres * Math.min(1.2, densityRatio));
  const recommendedDrops = Math.max(1, Math.ceil(safeHives / 6));

  const spatialAdvice =
    maxTreeDistanceM > crop.decayLambdaM
      ? `Spatial decay alert: ${maxTreeDistanceM} m exceeds ${crop.name}'s ${crop.decayLambdaM} m decay length (λ). Split ${safeHives} hives into ${recommendedDrops} interior drops of 4–6 hives so center trees stay within ${Math.round(crop.decayLambdaM * 0.85)} m.`
      : `Good spatial coverage: ${maxTreeDistanceM} m stays within ${crop.decayLambdaM} m decay length (${Math.round(spatialRetention * 100)}% visitation retention).`;

  const competitionAdvice =
    competitiveBloom === "high"
      ? `High competing flora risk (${Math.round(effectiveCompLoss * 100)}% forager diversion on ${crop.name}): mow understory weeds before BBCH 60, stagger 50% hive move-in at BBCH 61 + 50% at BBCH 64, and audit with 2h pollen traps.`
      : competitiveBloom === "moderate"
        ? `Moderate competition (${Math.round(effectiveCompLoss * 100)}% diversion): keep orchard alleys mowed and avoid placing hives directly facing citrus/wildflower borders.`
        : `Low competing flora pressure — bees will maintain high fidelity to ${crop.name} blossoms.`;

  return {
    pollinationSaturationPct: Math.round(pollinationSaturation * 100),
    spatialRetentionPct: Math.round(spatialRetention * 100),
    competitionLossPct: Math.round(effectiveCompLoss * 100),
    baselineYieldKg,
    predictedYieldKg,
    yieldGainKg,
    yieldLiftPct,
    revenueLiftUsd,
    revenueLiftKes,
    surplusHoneyKg,
    recommendedDrops,
    spatialAdvice,
    competitionAdvice,
    contractAuditTargets: [
      `Target stocking: ${crop.hivesPerAcre[0]}–${crop.hivesPerAcre[1]} hives/acre (${crop.framesPerAcre[0]}–${crop.framesPerAcre[1]} active frames/acre)`,
      `Pollenizer layout: ${crop.pollenizerRatio}`,
      `Minimum contract strength: ≥8 frames of bees & ≥3–4 frames active brood per hive`,
      `Verification: ≥60% target-crop pollen in sentinel pollen trap + ${crop.visitsPerFlower}`,
    ],
  };
}
