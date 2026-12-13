/**
 * BeeYield Pan-African Agro-Ecological Zone (AEZ) & Honey Bee Subspecies Engine
 * =============================================================================
 * Calibrates thermal flight envelopes, biological pixel rulers (body length &
 * hexagonal cell pitch), absconding/biosecurity guards, and flagship crops
 * across all 7 major African beekeeping regions (plus Global Temperate fallback).
 *
 * Peer-Reviewed Sources:
 *   - Hepburn & Radloff (1998), "Honeybees of Africa", Springer
 *   - Ruttner (1988), "Biogeography and Taxonomy of Honeybees", Springer
 *   - Gruber et al. (2013) & Raina & Kimbu (2005): East African A. m. monticola vs. scutellata
 *   - Dietemann et al. (2009): A. m. capensis thelytokous social parasitism biosecurity
 *   - Alqarni et al. (2011): A. m. jemenitica arid thermal tolerance (>40 C)
 */

export type AfricanRegionId =
  | "east_africa_savannah"
  | "east_africa_highlands"
  | "east_africa_coast"
  | "west_central_humid"
  | "sahel_horn_arid"
  | "southern_africa_cape"
  | "north_africa_mediterranean"
  | "global_temperate";

export interface RegionalSubspeciesProfile {
  id: AfricanRegionId;
  regionName: string;
  countriesExample: string;
  subspecies: string;
  commonName: string;
  /** Biological rulers for FrameSense / BeeTrack px/mm auto-calibration */
  workerLengthMm: number;
  cellPitchMm: number;
  /** Subspecies-calibrated flight thermal envelope (°C) */
  minFlightTempC: number;
  optimalTempLowC: number;
  optimalTempHighC: number;
  heatDiversionTempC: number;
  /** Typical elevation band (m) */
  elevationRangeM: [number, number];
  /** Absconding propensity under dearth/heat/ants */
  abscondingRiskTier: "High" | "Moderate" | "Low";
  /** Regional flagship pollinated crops */
  flagshipCrops: string[];
  /** Critical regional apicultural & biosecurity advisory */
  biosecurityNote: string;
  /** Representative GPS coordinates for regional quick-testing */
  sampleCoords: { lat: number; lon: number };
}

export const REGIONAL_PROFILES: Record<AfricanRegionId, RegionalSubspeciesProfile> = {
  east_africa_savannah: {
    id: "east_africa_savannah",
    regionName: "East Africa Savannah & Drylands",
    countriesExample: "Kenya (Makueni/Kibwezi), Tanzania, Uganda, Rwanda",
    subspecies: "Apis mellifera scutellata",
    commonName: "East African Lowland Honey Bee",
    workerLengthMm: 11.5,
    cellPitchMm: 4.9,
    minFlightTempC: 13,
    optimalTempLowC: 20,
    optimalTempHighC: 33,
    heatDiversionTempC: 36,
    elevationRangeM: [500, 1550],
    abscondingRiskTier: "High",
    flagshipCrops: ["Mango", "Citrus", "Sunflower", "Watermelon", "Pigeon Pea"],
    biosecurityNote:
      "High absconding sensitivity to safari ants, midday heat (>36°C), and dearth. Use shaded KTBH/Langstroth stands, greased ant guards, and water stations within 40 m.",
    sampleCoords: { lat: -2.4167, lon: 37.9667 },
  },
  east_africa_highlands: {
    id: "east_africa_highlands",
    regionName: "East African & Ethiopian Highlands",
    countriesExample: "Kenya (Limuru/Murang'a/Nakuru), Ethiopian Highlands, Kilimanjaro",
    subspecies: "Apis mellifera monticola",
    commonName: "East African Mountain Honey Bee",
    workerLengthMm: 12.2,
    cellPitchMm: 5.1,
    minFlightTempC: 10,
    optimalTempLowC: 15,
    optimalTempHighC: 27,
    heatDiversionTempC: 32,
    elevationRangeM: [1550, 3100],
    abscondingRiskTier: "Moderate",
    flagshipCrops: ["Hass Avocado", "Arabica Coffee", "Macadamia", "Pyrethrum", "Apple"],
    biosecurityNote:
      "Cold- and mist-adapted highland ecotype; lower air density (>1,600 m) compresses foraging radius. Space hive drops <=180 m apart and avoid importing lowland colonies into highland bloom.",
    sampleCoords: { lat: -1.1069, lon: 36.6426 },
  },
  east_africa_coast: {
    id: "east_africa_coast",
    regionName: "East African Humid Coast & Islands",
    countriesExample: "Kenya Coast (Mombasa/Kilifi), Zanzibar, Dar es Salaam, Mozambique",
    subspecies: "Apis mellifera litorea",
    commonName: "East African Coastal Honey Bee",
    workerLengthMm: 11.0,
    cellPitchMm: 4.7,
    minFlightTempC: 15,
    optimalTempLowC: 23,
    optimalTempHighC: 34,
    heatDiversionTempC: 37,
    elevationRangeM: [0, 500],
    abscondingRiskTier: "High",
    flagshipCrops: ["Cashew", "Coconut", "Mango", "Passion Fruit", "Citrus"],
    biosecurityNote:
      "High ambient humidity (75–92% RH) increases Small Hive Beetle (SHB) and chalkbrood condensation risk. Prioritize screened bottom boards and elevated breezy stands.",
    sampleCoords: { lat: -4.0435, lon: 39.6682 },
  },
  west_central_humid: {
    id: "west_central_humid",
    regionName: "West & Central Africa Humid Tropics",
    countriesExample: "Nigeria, Ghana, Côte d'Ivoire, Cameroon, DRC",
    subspecies: "Apis mellifera adansonii",
    commonName: "West African Honey Bee",
    workerLengthMm: 11.3,
    cellPitchMm: 4.8,
    minFlightTempC: 15,
    optimalTempLowC: 22,
    optimalTempHighC: 33,
    heatDiversionTempC: 36,
    elevationRangeM: [0, 1100],
    abscondingRiskTier: "High",
    flagshipCrops: ["Cashew", "Shea", "Mango", "Cucurbits", "Oil Palm / Agroforestry"],
    biosecurityNote:
      "Bimodal rainy-season dynamics cause sharp nectar-dearth transitions and wax-moth/SHB pressure. Monitor PLIP weight slope (WCRAW) closely at rainy-season onset.",
    sampleCoords: { lat: 6.5244, lon: 3.3792 },
  },
  sahel_horn_arid: {
    id: "sahel_horn_arid",
    regionName: "Sahel & Horn of Africa Arid Zone",
    countriesExample: "Northern Kenya, Ethiopia Lowlands, Sudan, Senegal, Niger, Somalia",
    subspecies: "Apis mellifera jemenitica",
    commonName: "Sahelian / Arabian Desert Honey Bee",
    workerLengthMm: 10.2,
    cellPitchMm: 4.6,
    minFlightTempC: 14,
    optimalTempLowC: 24,
    optimalTempHighC: 38,
    heatDiversionTempC: 41,
    elevationRangeM: [100, 1400],
    abscondingRiskTier: "High",
    flagshipCrops: ["Acacia", "Sidr / Ziziphus", "Sesame", "Melon", "Cotton"],
    biosecurityNote:
      "Smallest, most heat- and drought-tolerant African subspecies (forages up to 40–41°C). Synchronize migratory hive placement strictly with short post-rain Acacia/Ziziphus flushes.",
    sampleCoords: { lat: 14.7167, lon: -17.4677 },
  },
  southern_africa_cape: {
    id: "southern_africa_cape",
    regionName: "Southern Africa Cape Mediterranean",
    countriesExample: "South Africa (Western Cape)",
    subspecies: "Apis mellifera capensis",
    commonName: "Cape Honey Bee",
    workerLengthMm: 12.0,
    cellPitchMm: 5.0,
    minFlightTempC: 11,
    optimalTempLowC: 16,
    optimalTempHighC: 30,
    heatDiversionTempC: 35,
    elevationRangeM: [0, 1200],
    abscondingRiskTier: "Low",
    flagshipCrops: ["Apple & Pear", "Blueberry", "Citrus", "Macadamia", "Fynbos"],
    biosecurityNote:
      "BIOSECURITY ALERT: A. m. capensis workers reproduce via thelytoky and act as lethal social parasites if migrated north into A. m. scutellata territory. Enforce strict regional movement boundaries.",
    sampleCoords: { lat: -33.9249, lon: 18.4241 },
  },
  north_africa_mediterranean: {
    id: "north_africa_mediterranean",
    regionName: "North Africa Mediterranean & Atlas",
    countriesExample: "Morocco, Tunisia, Algeria, Egypt",
    subspecies: "Apis mellifera intermissa / sahariensis",
    commonName: "Tellian / Saharan Honey Bee",
    workerLengthMm: 12.4,
    cellPitchMm: 5.1,
    minFlightTempC: 11,
    optimalTempLowC: 18,
    optimalTempHighC: 33,
    heatDiversionTempC: 37,
    elevationRangeM: [0, 1800],
    abscondingRiskTier: "Moderate",
    flagshipCrops: ["Almond", "Citrus", "Sunflower", "Clover / Berseem", "Oasis Crops"],
    biosecurityNote:
      "Strong early-spring almond/citrus buildup with high Varroa sensitivity in dense migratory corridors. Require pre-bloom BeeVision Varroa audit (<2% ILE).",
    sampleCoords: { lat: 33.5731, lon: -7.5898 },
  },
  global_temperate: {
    id: "global_temperate",
    regionName: "Global Temperate / Commercial Orchards",
    countriesExample: "USA (California/Pacific NW), Europe, Australia",
    subspecies: "Apis mellifera ligustica / carnica",
    commonName: "Italian / Carniolan Honey Bee",
    workerLengthMm: 12.5,
    cellPitchMm: 5.2,
    minFlightTempC: 12,
    optimalTempLowC: 18,
    optimalTempHighC: 32,
    heatDiversionTempC: 36,
    elevationRangeM: [0, 1500],
    abscondingRiskTier: "Low",
    flagshipCrops: ["Almond", "Apple", "Blueberry", "Canola", "Cherry"],
    biosecurityNote:
      "Standard 8-frame Grade-A pollination contract benchmark; primary mid-bloom risks are Varroa/DWV, spring chilled brood, and agrochemical spray drift.",
    sampleCoords: { lat: 36.7378, lon: -119.7871 },
  },
};

export const AFRICAN_REGIONS_LIST: RegionalSubspeciesProfile[] = [
  REGIONAL_PROFILES.east_africa_savannah,
  REGIONAL_PROFILES.east_africa_highlands,
  REGIONAL_PROFILES.east_africa_coast,
  REGIONAL_PROFILES.west_central_humid,
  REGIONAL_PROFILES.sahel_horn_arid,
  REGIONAL_PROFILES.southern_africa_cape,
  REGIONAL_PROFILES.north_africa_mediterranean,
  REGIONAL_PROFILES.global_temperate,
];

/**
 * Automatically maps any GPS coordinate + elevation into its African AEZ & native
 * honey bee subspecies (or global temperate profile outside Africa).
 */
export function resolveRegionFromCoords(
  lat: number,
  lon: number,
  elevationM: number = 500
): RegionalSubspeciesProfile {
  const inAfrica = lat >= -36 && lat <= 37.5 && lon >= -18 && lon <= 52;
  if (!inAfrica) {
    return REGIONAL_PROFILES.global_temperate;
  }
  // North Africa Mediterranean & Atlas
  if (lat >= 23.0) {
    return REGIONAL_PROFILES.north_africa_mediterranean;
  }
  // Southern Africa Western Cape (capensis zone)
  if (lat <= -31.0 && lon >= 17.0 && lon <= 26.5) {
    return REGIONAL_PROFILES.southern_africa_cape;
  }
  // Sahel & Horn of Africa Arid Belt
  if (lat >= 10.5 && lat < 23.0) {
    return REGIONAL_PROFILES.sahel_horn_arid;
  }
  // West & Central Africa Humid Tropics
  if (lon < 26.0 && lat > -10.0 && lat < 10.5) {
    return REGIONAL_PROFILES.west_central_humid;
  }
  // East Africa: split cleanly by elevation (Coast < 500m, Savannah 500-1550m, Highlands >= 1550m)
  if (elevationM >= 1550) {
    return REGIONAL_PROFILES.east_africa_highlands;
  }
  if (elevationM < 500 && lon >= 37.5 && lat >= -16.0 && lat <= 5.0) {
    return REGIONAL_PROFILES.east_africa_coast;
  }
  return REGIONAL_PROFILES.east_africa_savannah;
}

/**
 * Subspecies-calibrated thermal flight curve (0.0 .. 1.0) using the local
 * subspecies' cold threshold and dryland heat-diversion threshold.
 */
export function computeSubspeciesThermalFlightFactor(
  ambientTempC: number,
  profile: RegionalSubspeciesProfile
): number {
  if (ambientTempC <= profile.minFlightTempC - 2) return 0.05;
  if (ambientTempC < profile.optimalTempLowC) {
    const span = Math.max(1, profile.optimalTempLowC - (profile.minFlightTempC - 2));
    return Math.max(0.1, Math.min(1.0, 0.1 + 0.9 * ((ambientTempC - (profile.minFlightTempC - 2)) / span)));
  }
  if (ambientTempC <= profile.optimalTempHighC) return 1.0;
  if (ambientTempC <= profile.heatDiversionTempC) {
    const span = Math.max(1, profile.heatDiversionTempC - profile.optimalTempHighC);
    return Math.max(0.75, 1.0 - 0.25 * ((ambientTempC - profile.optimalTempHighC) / span));
  }
  // Above heat-diversion threshold: evaporative water-cooling diversion
  return Math.max(0.25, 0.75 - 0.10 * (ambientTempC - profile.heatDiversionTempC));
}
