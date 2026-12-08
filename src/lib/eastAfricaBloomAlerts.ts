/**
 * East African County-Specific Bloom & Spray-Safety Calendar Engine
 * Covers key apiculture & commercial pollination corridors across Kenya, Tanzania, and Uganda.
 */

export interface CountyBloomProfile {
  county: string;
  country: "Kenya" | "Tanzania" | "Uganda";
  aliases: string[];
  agroZone: "ASAL Dryland" | "Highland" | "Coastal" | "Rift / Mid-Altitude";
  keyCrops: string[];
  nativeTrees: string[];
  /** Months (1-12) when major commercial bloom & spray-safety risk peaks */
  peakBloomMonths: number[];
  hivesPerAcreTip: string;
  sprayWarningEn: string;
  sprayWarningSw: string;
}

export interface CountyBloomAlert {
  county: string;
  country: string;
  seasonLabel: string;
  isPeakBloom: boolean;
  severity: "info" | "warning";
  cropsInFocus: string[];
  nativeTrees: string[];
  titleEn: string;
  summaryEn: string;
  summarySw: string;
  sprayDirectiveEn: string;
  sprayDirectiveSw: string;
  hivesPerAcreTip: string;
}

export const EAST_AFRICA_COUNTY_PROFILES: CountyBloomProfile[] = [
  {
    county: "Makueni",
    country: "Kenya",
    aliases: ["makueni", "kibwezi", "wote", "kalakalya", "mbuinzau", "kibarani", "kiunduani", "kaunguni", "makindu", "emali", "mtito"],
    agroZone: "ASAL Dryland",
    keyCrops: ["Mango (Maembe)", "Citrus (Machungwa)", "Green Grams & Beans", "Watermelon"],
    nativeTrees: ["Acacia tortilis (Mgunga)", "Acacia mellifera", "Balanites aegyptiaca (Desert Date)", "Melia volkensii"],
    peakBloomMonths: [4, 5, 8, 9, 10, 11, 12],
    hivesPerAcreTip: "2–3 strong hives/acre on mangoes at 10–15% panicle opening; 1–2 hives/acre on citrus.",
    sprayWarningEn: "Mango & citrus bloom window: coordinate a 48-hour spray moratorium with nearby orchards (zero neonicotinoids/pyrethroids during daytime flight).",
    sprayWarningSw: "Msimu wa maua ya maembe na machungwa: hakikisha hakuna kupuliza dawa za wadudu mchana (masaa 48 ya tahadhari) kulinda nyuki.",
  },
  {
    county: "Kitui",
    country: "Kenya",
    aliases: ["kitui", "mwingi", "mutomo", "mutitu"],
    agroZone: "ASAL Dryland",
    keyCrops: ["Mango", "Green Grams", "Pigeon Pea", "Sunflower"],
    nativeTrees: ["Acacia mellifera", "Acacia tortilis", "Terminalia brownii", "Melia volkensii"],
    peakBloomMonths: [4, 5, 10, 11, 12],
    hivesPerAcreTip: "2–3 strong hives/acre for mangoes; maintain clean watering floats & indigenous shade (>38°C heat risk).",
    sprayWarningEn: "Coordinate spray-free windows during mango/legume flowering and check shade + water daily to prevent absconding.",
    sprayWarningSw: "Kuratibu kutopuliza dawa wakati wa maua ya maembe na kunde, na weka kivuli na maji safi kuzuia nyuki kuhama.",
  },
  {
    county: "Machakos",
    country: "Kenya",
    aliases: ["machakos", "kangundo", "matungulu", "yatta", "masinga", "kathiani"],
    agroZone: "ASAL Dryland",
    keyCrops: ["Mango", "Citrus", "Avocado", "Coffee"],
    nativeTrees: ["Acacia spp.", "Croton megalocarpus", "Grevillea robusta"],
    peakBloomMonths: [3, 4, 5, 9, 10, 11, 12],
    hivesPerAcreTip: "2–3 hives/acre on mangoes; 3–4 hives/acre on avocado blocks.",
    sprayWarningEn: "Active orchard bloom corridor: avoid insecticidal sprays during 07:00–17:30 flight hours.",
    sprayWarningSw: "Eneo la bustani za matunda: epuka kupuliza dawa za wadudu kati ya saa 1 asubuhi hadi saa 11:30 jioni.",
  },
  {
    county: "Murang'a",
    country: "Kenya",
    aliases: ["muranga", "murang'a", "kandara", "maragua", "kangema", "gatanga", "kigumo"],
    agroZone: "Highland",
    keyCrops: ["Avocado (Hass/Fuerte)", "Macadamia", "Coffee (Kahawa)"],
    nativeTrees: ["Croton megalocarpus", "Grevillea robusta", "Calliandra", "Eucalyptus"],
    peakBloomMonths: [3, 4, 5, 8, 9, 10, 11],
    hivesPerAcreTip: "3–5 strong hives/acre for Hass/Fuerte avocado synchrony; 2–3 hives/acre for macadamia.",
    sprayWarningEn: "High-value avocado & macadamia bloom: mow competing weeds before hive placement and enforce a strict bloom spray ban.",
    sprayWarningSw: "Msimu wa maua ya parachichi na makadamia: kata magugu shambani kabla ya kuweka mizinga na zuia dawa za wadudu wakati wa maua.",
  },
  {
    county: "Kiambu",
    country: "Kenya",
    aliases: ["kiambu", "thika", "gatundu", "limuru", "ruiru", "juja", "kikuyu"],
    agroZone: "Highland",
    keyCrops: ["Avocado", "Coffee", "Macadamia", "Horticulture"],
    nativeTrees: ["Croton megalocarpus", "Grevillea robusta", "Dombeya torrida"],
    peakBloomMonths: [3, 4, 5, 9, 10, 11],
    hivesPerAcreTip: "3–5 hives/acre on avocado; 1.5–2 hives/acre on coffee; inspect only above 15°C in cool mornings.",
    sprayWarningEn: "Coordinate with coffee/horticulture neighbors to spray fungicides only after 18:30 when foragers have returned.",
    sprayWarningSw: "Wasiliana na mashamba ya kahawa na mboga kupuliza dawa baada ya saa 12:30 jioni pekee nyuki wakiwa mzingani.",
  },
  {
    county: "Embu",
    country: "Kenya",
    aliases: ["embu", "runyenjes", "manyatta", "mbeere", "siakago"],
    agroZone: "Highland",
    keyCrops: ["Macadamia", "Mango", "Coffee", "Avocado"],
    nativeTrees: ["Grevillea robusta", "Croton megalocarpus", "Acacia (Mbeere)"],
    peakBloomMonths: [3, 4, 5, 8, 9, 10, 11, 12],
    hivesPerAcreTip: "2–3 strong hives/acre on macadamia & mango; verify >=8 active brood frames per hive.",
    sprayWarningEn: "Macadamia & mango flowering: prohibit daytime insecticide sprays across adjacent blocks during active panicle bloom.",
    sprayWarningSw: "Maua ya makadamia na maembe: kataza upulizaji wa dawa za wadudu mchana wakati maua yamefunguka.",
  },
  {
    county: "Kirinyaga",
    country: "Kenya",
    aliases: ["kirinyaga", "kerugoya", "mwea", "sagana", "kutus"],
    agroZone: "Highland",
    keyCrops: ["Macadamia", "Avocado", "Coffee", "Watermelon & Horticulture (Mwea)"],
    nativeTrees: ["Grevillea robusta", "Croton megalocarpus", "Calliandra"],
    peakBloomMonths: [3, 4, 5, 9, 10, 11],
    hivesPerAcreTip: "2–3 hives/acre on macadamia & watermelon; protect hives from rice/horticulture spray drift in Mwea.",
    sprayWarningEn: "Watch for horticulture pesticide drift: keep clean water inside the apiary and require 48-hour advance spray notices.",
    sprayWarningSw: "Jihadhari na dawa za mboga na mchele: weka maji safi karibu na mizinga na omba taarifa saa 48 kabla ya kupuliza.",
  },
  {
    county: "Meru",
    country: "Kenya",
    aliases: ["meru", "nkubu", "maua", "timau", "imenti", "tigania", "igembe"],
    agroZone: "Highland",
    keyCrops: ["Avocado", "Macadamia", "Coffee", "Horticulture"],
    nativeTrees: ["Croton megalocarpus", "Grevillea robusta", "Dombeya", "Acacia"],
    peakBloomMonths: [3, 4, 5, 9, 10, 11, 12],
    hivesPerAcreTip: "3–5 hives/acre on export avocado; 2–3 hives/acre on macadamia.",
    sprayWarningEn: "Peak export-avocado pollination window: pause all systemic insecticides until petal fall.",
    sprayWarningSw: "Msimu wa uchavushaji wa parachichi: simamisha dawa zote za wadudu hadi maua yaanguke.",
  },
  {
    county: "Kilifi",
    country: "Kenya",
    aliases: ["kilifi", "malindi", "watamu", "kaloleni", "marafa", "magarini", "mombasa", "kwale"],
    agroZone: "Coastal",
    keyCrops: ["Mango", "Citrus", "Cashew", "Coconut"],
    nativeTrees: ["Acacia", "Neem", "Coastal Miombo & Mangrove edges"],
    peakBloomMonths: [4, 5, 6, 10, 11, 12],
    hivesPerAcreTip: "2–3 hives/acre on coastal mangoes & cashew; ensure ventilation against high coastal humidity.",
    sprayWarningEn: "Coastal mango & cashew bloom: suspend daytime sprays and check honey moisture (<18.5%) carefully in humid weather.",
    sprayWarningSw: "Maua ya maembe na korosho pwani: zuia dawa za mchana na pima unyevu wa asali (<18.5%) kwa sababu ya unyevu wa pwani.",
  },
  {
    county: "Kajiado",
    country: "Kenya",
    aliases: ["kajiado", "loitoktok", "oitoktok", "namanga", "bissil", "kitengela", "ngong"],
    agroZone: "ASAL Dryland",
    keyCrops: ["Watermelon & Cucurbits", "Tomatoes & Horticulture", "Acacia Honey"],
    nativeTrees: ["Acacia tortilis", "Acacia xanthophloea", "Balanites"],
    peakBloomMonths: [3, 4, 5, 10, 11, 12],
    hivesPerAcreTip: "2–3 hives/acre on Loitoktok watermelons; prioritize morning flight (07:00–11:00).",
    sprayWarningEn: "Irrigated melon/tomato farms spray frequently: enforce strict evening-only spray rules and monitor hives for drift.",
    sprayWarningSw: "Mashamba ya tikiti na nyanya hupuliza dawa mara kwa mara: hakikisha dawa zinapulizwa jioni pekee baada ya saa 12.",
  },
  {
    county: "Arusha",
    country: "Tanzania",
    aliases: ["arusha", "moshi", "kilimanjaro", "meru tz", "karatu", "manyara"],
    agroZone: "Highland",
    keyCrops: ["Coffee", "Avocado", "Sunflower", "Seed Crops"],
    nativeTrees: ["Acacia", "Grevillea", "Croton", "Coffee shade trees"],
    peakBloomMonths: [3, 4, 5, 10, 11, 12],
    hivesPerAcreTip: "3–4 hives/acre on avocado; 1.5–2 hives/acre on Kilimanjaro/Arusha coffee & sunflower.",
    sprayWarningEn: "Coordinate bloom spray-free corridors with neighboring coffee and seed farms during Masika/Vuli flowering.",
    sprayWarningSw: "Kuratibu kutopuliza dawa wakati wa maua ya kahawa, parachichi na alizeti msimu wa Masika na Vuli.",
  },
  {
    county: "Dodoma",
    country: "Tanzania",
    aliases: ["dodoma", "singida", "tabora", "morogoro", "iramba"],
    agroZone: "ASAL Dryland",
    keyCrops: ["Sunflower (Alizeti)", "Sesame", "Watermelon", "Miombo Honey"],
    nativeTrees: ["Miombo (Brachystegia / Julbernardia)", "Acacia spp.", "Baobab"],
    peakBloomMonths: [3, 4, 5, 6, 11, 12],
    hivesPerAcreTip: "1–2 strong hives/acre on sunflower; provide shade & clean water during dry months.",
    sprayWarningEn: "Sunflower & Miombo bloom: avoid pyrethroid sprays during open-head flowering to protect seed fill and honey purity.",
    sprayWarningSw: "Maua ya alizeti na miti ya Miombo: epuka dawa za wadudu maua yakiwa wazi kulinda mbegu na usafi wa asali.",
  },
];

function getEastAfricaSeason(month: number): { labelEn: string; labelSw: string } {
  if (month === 1 || month === 2) return { labelEn: "Kiangazi (Dry Dearth)", labelSw: "Kiangazi (Ukame)" };
  if (month >= 3 && month <= 5) return { labelEn: "Masika (Long Rains Bloom)", labelSw: "Masika (Mvua za Masika)" };
  if (month === 6 || month === 7) return { labelEn: "Main Harvest Window", labelSw: "Msimu Mkuu wa Mavuno" };
  if (month === 8 || month === 9) return { labelEn: "Cool Dry / Early Orchard Bloom", labelSw: "Baridi Kavu / Mwanzo wa Maua" };
  return { labelEn: "Vuli (Short Rains Bloom)", labelSw: "Vuli (Mvua za Vuli)" };
}

/**
 * Matches an apiary's location text to an East African county bloom & spray-safety alert
 * for the current month. Returns null if no East African county matches.
 */
export function resolveEastAfricaCountyBloomAlert(
  locationText?: string | null,
  date = new Date()
): CountyBloomAlert | null {
  const normalized = (locationText || "").trim().toLowerCase();
  if (!normalized) return null;

  const profile = EAST_AFRICA_COUNTY_PROFILES.find((p) =>
    p.aliases.some((alias) => normalized.includes(alias))
  );
  if (!profile) return null;

  const month = date.getMonth() + 1;
  const season = getEastAfricaSeason(month);
  const isPeakBloom = profile.peakBloomMonths.includes(month);

  return {
    county: profile.county,
    country: profile.country,
    seasonLabel: `${season.labelEn} / ${season.labelSw}`,
    isPeakBloom,
    severity: isPeakBloom ? "warning" : "info",
    cropsInFocus: profile.keyCrops,
    nativeTrees: profile.nativeTrees,
    titleEn: isPeakBloom
      ? `Bloom & Spray Alert · ${profile.county} (${season.labelEn})`
      : `Seasonal Forage Note · ${profile.county} (${season.labelEn})`,
    summaryEn: isPeakBloom
      ? `${profile.county} is in peak ${season.labelEn} (${profile.keyCrops.slice(0, 3).join(", ")}). ${profile.sprayWarningEn}`
      : `${profile.county} (${season.labelEn}): Focus on colony reserves (50/50 rule), clean water, and pest checks before next rains.`,
    summarySw: isPeakBloom
      ? `${profile.county} iko katika kilele cha ${season.labelSw} (${profile.keyCrops.slice(0, 3).join(", ")}). ${profile.sprayWarningSw}`
      : `${profile.county} (${season.labelSw}): Linda akiba ya asali (kanuni ya 50/50), maji safi na kagua wadudu kabla ya mvua.`,
    sprayDirectiveEn: profile.sprayWarningEn,
    sprayDirectiveSw: profile.sprayWarningSw,
    hivesPerAcreTip: profile.hivesPerAcreTip,
  };
}
