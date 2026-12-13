/**
 * BeeYield Crop-Specific Biophysical Yield-Causality Engine
 * =========================================================
 * Links every microclimate variable (Temperature °C, Relative Humidity %,
 * Vapor Pressure Deficit kPa, Surface Barometric Pressure hPa & 3h Trend,
 * Wind Speed km/h, Precipitation mm/h) and every foraging/colony variable
 * (Bees/Min, Forage Flight Radius m, Hive Strength, Competing Flora %,
 * Bloom BBCH Stage) directly to INDIVIDUAL CROP reproductive physiology,
 * commercial yield components, and counterfactual kg/USD recovery actions.
 *
 * Key Peer-Reviewed Foundations:
 * - Pollen germination & tube cardinal temperatures: Sukhvibul et al. (2000, Mango),
 *   Sedgley & Grant (1983, Avocado), DaMatta & Ramalho (2006, Coffee),
 *   Heard (1994, Macadamia), Hedhly et al. (2009, Fruit Trees), Prasad et al. (2017)
 * - Humidity, VPD & nectar viscosity: Corbet et al. (1993, Ecol. Entomol.),
 *   Kim et al. (2011, PNAS — viscous nectar feeding energetics)
 * - Barometric pressure & storm-front foraging: He et al. (2016, PLoS ONE),
 *   Pellegrino et al. (2013), Dillon & Dudley (2014, altitude air-density flight drag)
 * - Visitation-to-yield saturation: Klein et al. (2007), Garibaldi et al. (2013, 2016),
 *   Cunningham et al. (2016), Delaplane & Mayer (2000), Vicens & Bosch (2000)
 */

import {
  computeScientificYieldProof,
  computeThermalFlightFactor,
  computeWindFlightFactor,
  getScientificCrop,
  type ScientificCropSpec,
  type YieldProofResult,
} from "./pollinationScience";
import { computeVpdKpa } from "./healthPollinationBridge";
import {
  evaluateBloomPhenologySync,
  type SharedPollinationContext,
} from "./pollinationPhenologyAndReports";

export interface CropBiophysicalProfile {
  cropId: string;
  /** Cardinal temperatures (°C) for pollen germination & pollen-tube fertilization */
  pollenMinTempC: number;
  pollenOptMinC: number;
  pollenOptMaxC: number;
  pollenMaxTempC: number;
  /** Optimal RH (%) and critical VPD (kPa) above which stigma/pollen desiccates */
  optRhMinPct: number;
  optRhMaxPct: number;
  maxSafeVpdKpa: number;
  /** High-RH threshold (%) above which pollen clumps or floral blight/anthracnose spikes */
  highRhClumpingPct: number;
  /** Nectar viscosity VPD threshold (kPa) where Brix rises >60% and slows proboscis uptake */
  nectarViscosityVpdKpa: number;
  /** Sensitivity [0.4..1.0] to 3-hour barometric storm drops (highest on short-window crops) */
  barometricDropSensitivity: number;
  /** Optimal bee-forage flight radius (m) from hive pad to target block center */
  optimalForageRadiusM: number;
  /** Crop-specific floral & weather failure mechanism */
  reproductiveRiskMechanism: string;
  /** Crop-specific interventions triggered by each stressor */
  interventions: {
    heatPollen: string;
    coldPollen: string;
    highVpdDry: string;
    highRhWet: string;
    baroStorm: string;
    windForage: string;
    flightRadius: string;
    competition: string;
    colonyStrength: string;
  };
  /** Peer-reviewed reproductive physiology reference */
  physiologyCitation: string;
}

export const CROP_BIOPHYSICAL_PROFILES: Record<string, CropBiophysicalProfile> = {
  mango: {
    cropId: "mango",
    pollenMinTempC: 15,
    pollenOptMinC: 20,
    pollenOptMaxC: 29,
    pollenMaxTempC: 37,
    optRhMinPct: 45,
    optRhMaxPct: 75,
    maxSafeVpdKpa: 2.3,
    highRhClumpingPct: 82,
    nectarViscosityVpdKpa: 2.5,
    barometricDropSensitivity: 0.65,
    optimalForageRadiusM: 250,
    reproductiveRiskMechanism:
      "Pollen tubes arrest <15°C or >36°C causing seedless 'nubbin' fruit; RH >82% triggers panicle anthracnose & pollen clumping; VPD >2.3 kPa desiccates morning stigmas.",
    interventions: {
      heatPollen: "Irrigate orchard floor at dawn & shade hives under neem/cloth to cap canopy microclimate <32°C during 07:00–11:30 anthesis.",
      coldPollen: "Orient hive entrances East-Southeast (100–120°) for early solar warm-up so bees work panicles as soon as ambient hits 16°C.",
      highVpdDry: "Run micro-sprinkler pulse (15 min at 08:30) and place shaded water troughs <=30 m from hives to stop bees abandoning panicles for water.",
      highRhWet: "Prune dense interior canopy to boost airflow and apply nighttime-only biological fungicide after 21:00 to prevent panicle anthracnose.",
      baroStorm: "Pre-stage colonies inside blocks before storm front hits so bees exploit the brief pre-front barometric foraging surge.",
      windForage: "Position hives behind windbreaks on upwind/sheltered margins spaced <=180 m apart to maintain panicle visitation.",
      flightRadius: "Split perimeter apiaries into internal 6-hive pads every 220–250 m; mango fruit set drops sharply beyond 250 m.",
      competition: "Mow blooming understory weeds 48 h before BBCH 61; mango nectar is modest (4.5/10) and easily outcompeted.",
      colonyStrength: "Upgrade to >=8-frame Grade-A hives (or supplement with stingless bees) to cut seedless nubbin rate and lift export sizing.",
    },
    physiologyCitation: "Sukhvibul et al. (2000), J. Hortic. Sci. Biotech.; Carvalheiro et al. (2010)",
  },
  coffee: {
    cropId: "coffee",
    pollenMinTempC: 14,
    pollenOptMinC: 18,
    pollenOptMaxC: 24,
    pollenMaxTempC: 31,
    optRhMinPct: 60,
    optRhMaxPct: 82,
    maxSafeVpdKpa: 1.75,
    highRhClumpingPct: 88,
    nectarViscosityVpdKpa: 1.9,
    barometricDropSensitivity: 0.92,
    optimalForageRadiusM: 200,
    reproductiveRiskMechanism:
      "Ultra-short 5–7 day post-rain mass bloom. Temps >28–30°C or VPD >1.75 kPa induce 'star flower' abortion and high peaberry/empty-bean rates; storm fronts during BBCH 65 cause irreversible set loss.",
    interventions: {
      heatPollen: "Maintain 30–40% overhead shade trees (Grevillea/Albizia) and irrigate post-rain to keep floral temp <=24°C and prevent star-flower abortion.",
      coldPollen: "Avoid cold valley frost pockets for hive pads; place colonies on sun-facing upper slopes for morning launch.",
      highVpdDry: "Mulch coffee rows heavily and pulse overhead misting/irrigation to hold VPD <1.5 kPa during the 72-hour peak anthesis.",
      highRhWet: "Thin heavy shade where RH exceeds 88% so coffee anthers dehisce cleanly without fungal berry blight.",
      baroStorm: "Stage hives at BBCH 59 (white candle bud) 48 h BEFORE mass bloom so colonies capture every clear hour before barometric rain fronts.",
      windForage: "Use shade-tree windbreaks and place hives directly along coffee picking lanes every 180–200 m.",
      flightRadius: "Move hives within 200 m of target Arabica blocks; cross-pollination AA/Supremo bean boost decays rapidly with distance.",
      competition: "Suppress blooming roadside Bidens/weeds during the 7-day coffee flush so foragers stay locked on coffee.",
      colonyStrength: "Deploy strong >=8-frame colonies with active open brood to maximize pollen-foraging ratio during the brief 5-day bloom.",
    },
    physiologyCitation: "DaMatta & Ramalho (2006), Braz. J. Plant Physiol.; Ricketts et al. (2004), PNAS",
  },
  avocado: {
    cropId: "avocado",
    pollenMinTempC: 13,
    pollenOptMinC: 20,
    pollenOptMaxC: 26,
    pollenMaxTempC: 33,
    optRhMinPct: 50,
    optRhMaxPct: 78,
    maxSafeVpdKpa: 2.1,
    highRhClumpingPct: 86,
    nectarViscosityVpdKpa: 2.2,
    barometricDropSensitivity: 0.78,
    optimalForageRadiusM: 180,
    reproductiveRiskMechanism:
      "Protogynous dichogamy (Type A/B) requires precise midday male-female overlap. Below 15°C pollen tubes arrest before fertilization; VPD >2.1 kPa desiccates stigmas within 2 hours and triggers fruitlet drop.",
    interventions: {
      heatPollen: "Activate evaporative under-tree micro-jets at 10:30–14:00 to hold canopy <28°C during Type A/B overlap and prevent fruitlet abscission.",
      coldPollen: "Ensure Type-B pollinizer trees (Fuerte/Zutano) are interplanted within 15 m of Hass; cold delays phase opening and narrows overlap.",
      highVpdDry: "Hold orchard VPD below 2.0 kPa via morning irrigation + mulch; dry air desiccates Hass stigmas before pollen hydrates.",
      highRhWet: "Maintain open tree skirts for airflow when RH >85% to prevent pollen clumping on wet anthers.",
      baroStorm: "Increase stocking density +20% (to 5–6 hives/ha) to saturate stigmas during clear midday breaks between low-pressure fronts.",
      windForage: "Shelter hive pads from crosswinds; wind >18 km/h cuts inter-row movement between Hass and Type-B pollinizers.",
      flightRadius: "Place hives INSIDE Hass blocks spaced <=180 m apart; avocado has low nectar appeal (3.5/10) so bees rarely commute far.",
      competition: "Aggressively mow nearby citrus/wildflower competitors before drop—avocado suffers the highest bee-diversion loss of any orchard crop.",
      colonyStrength: "Use strictly Grade-A (>=8–10 frame) colonies; higher visitation directly elevates both fruit count and export flesh oil %.",
    },
    physiologyCitation: "Sedgley & Grant (1983); Ish-Am & Eisikowitch (1998); Dymond et al. (2021)",
  },
  macadamia: {
    cropId: "macadamia",
    pollenMinTempC: 12,
    pollenOptMinC: 20,
    pollenOptMaxC: 26,
    pollenMaxTempC: 31,
    optRhMinPct: 55,
    optRhMaxPct: 80,
    maxSafeVpdKpa: 2.0,
    highRhClumpingPct: 86,
    nectarViscosityVpdKpa: 2.1,
    barometricDropSensitivity: 0.72,
    optimalForageRadiusM: 180,
    reproductiveRiskMechanism:
      "Self-incompatible racemes (100–300 florets) require cross-cultivar pollen transfer. Temps >30°C or VPD >2.0 kPa cause severe raceme abscission and poor kernel fill; wind >18 km/h strips presented pollen from styles.",
    interventions: {
      heatPollen: "Schedule bloom-period irrigation to cool orchard canopy below 28°C and prevent premature nutlet drop.",
      coldPollen: "Place hives on warm sunlit northern/eastern edges so foragers work racemes early during cool highland mornings.",
      highVpdDry: "Pair drip/micro-jet irrigation with mulch to keep VPD <1.8 kPa; irrigation × precision pollination delivers synergistic >100% nut lift.",
      highRhWet: "Prune interior canopy to improve air circulation when RH >85% and reduce Botrytis raceme blight.",
      baroStorm: "Ensure hives are staged inside blocks at 10% raceme open so bees maximize cross-cultivar foraging ahead of barometric drops.",
      windForage: "Establish windbreaks and tighten pad spacing to <=160 m; gusts >18 km/h blow pollen off macadamia style tips.",
      flightRadius: "Distribute 4–6 hives/ha in staggered internal lanes (<=180 m spacing) to drive inter-cultivar pollen flow.",
      competition: "Eliminate competing flowering groundcovers during peak raceme opening to keep bees on macadamia.",
      colonyStrength: "Combine strong Grade-A honeybee hives with native stingless bee (Meliponini) boxes inside dense canopy interiors.",
    },
    physiologyCitation: "Heard (1994), Aust. J. Exp. Agric.; Grass et al. (2018), Agric. Ecosyst. Environ.",
  },
  citrus: {
    cropId: "citrus",
    pollenMinTempC: 14,
    pollenOptMinC: 18,
    pollenOptMaxC: 28,
    pollenMaxTempC: 35,
    optRhMinPct: 45,
    optRhMaxPct: 78,
    maxSafeVpdKpa: 2.4,
    highRhClumpingPct: 86,
    nectarViscosityVpdKpa: 2.3,
    barometricDropSensitivity: 0.55,
    optimalForageRadiusM: 350,
    reproductiveRiskMechanism:
      "High-sugar citrus nectar (>30° Brix) rapidly thickens into viscous syrup when VPD >2.3 kPa, slowing bee ingestion; temps >33°C collapse pollen viability and amplify June drop.",
    interventions: {
      heatPollen: "Irrigate evenly through bloom to buffer soil-canopy heat and protect fruit retention through post-bloom June drop.",
      coldPollen: "Face hives East-Southeast for rapid morning warming during cool dawn periods.",
      highVpdDry: "Pulse irrigation during dry spells (VPD >2.3 kPa) so floral nectar stays dilute (<45% Brix) and easy for bees to imbibe.",
      highRhWet: "Avoid overhead watering during peak anthesis to keep pollen dry and prevent citrus blossom blight.",
      baroStorm: "Keep supers ready; pre-storm barometric foraging surges on citrus produce rapid monofloral nectar intake.",
      windForage: "Place hives on sheltered orchard borders every 300–350 m.",
      flightRadius: "Keep hives within 350 m of target citrus blocks for uniform fruit sizing and higher juice content.",
      competition: "Citrus nectar (9/10) naturally dominates competitors; focus on zero daytime insecticide spraying.",
      colonyStrength: "Use >=8-frame hives to simultaneously maximize fruit sizing and harvest 25–35 kg/ha surplus monofloral citrus honey.",
    },
    physiologyCitation: "Chacoff & Aizen (2006); Klein et al. (2007); Corbet et al. (1993)",
  },
  watermelon: {
    cropId: "watermelon",
    pollenMinTempC: 16,
    pollenOptMinC: 23,
    pollenOptMaxC: 31,
    pollenMaxTempC: 37,
    optRhMinPct: 45,
    optRhMaxPct: 78,
    maxSafeVpdKpa: 2.5,
    highRhClumpingPct: 84,
    nectarViscosityVpdKpa: 2.6,
    barometricDropSensitivity: 0.9,
    optimalForageRadiusM: 180,
    reproductiveRiskMechanism:
      "Female flowers open ONLY 06:00–11:30 for a single morning and require 8–12 bee visits (500–1,000 pollen grains). RH >84% delays anther opening; heat >35°C or morning storms cause bottlenecked cull melons.",
    interventions: {
      heatPollen: "Face hives due East (090°) right along melon beds so bees launch at 06:15 before midday heat >35°C closes flowers.",
      coldPollen: "Use black plastic mulch and dark hive wraps in cool mornings to trigger bee flight by 07:00.",
      highVpdDry: "Drip-irrigate early morning and provide water stations <=25 m from hives to keep bees pollinating rather than cooling brood.",
      highRhWet: "Avoid dawn overhead sprinkler irrigation—wet anthers (RH >84%) fail to release pollen during the critical 06:00–11:00 window.",
      baroStorm: "Increase stocking +25% during unstable pressure weeks; a single stormy morning forfeits that entire day's female flowers.",
      windForage: "Place hives low behind windbreaks every 150–180 m along melon rows; low vine flowers are exposed to ground wind shear.",
      flightRadius: "Place pads <=180 m apart across the field to guarantee >=10 visits/female flower and eliminate misshapen bottleneck culls.",
      competition: "Clear blooming cucurbit/field weeds around borders so morning foragers hit watermelon immediately at dawn.",
      colonyStrength: "Deploy strong >=8-frame colonies with heavy brood demand to drive intense morning pollen collection.",
    },
    physiologyCitation: "Winfree et al. (2007), Ecol. Lett.; Delaplane & Mayer (2000)",
  },
  sunflower: {
    cropId: "sunflower",
    pollenMinTempC: 14,
    pollenOptMinC: 20,
    pollenOptMaxC: 29,
    pollenMaxTempC: 35,
    optRhMinPct: 45,
    optRhMaxPct: 75,
    maxSafeVpdKpa: 2.6,
    highRhClumpingPct: 85,
    nectarViscosityVpdKpa: 2.6,
    barometricDropSensitivity: 0.6,
    optimalForageRadiusM: 350,
    reproductiveRiskMechanism:
      "Heat >34°C + VPD >2.6 kPa during concentric floret opening induces sterile pollen and empty center seeds; RH >85% clumps heavy spiny sunflower pollen.",
    interventions: {
      heatPollen: "Irrigate at R5.1–R5.5 bloom if dryland temps exceed 34°C to prevent sterile center florets and oil-content drop.",
      coldPollen: "Position hives on sun-exposed eastern margins for rapid morning foraging.",
      highVpdDry: "Provide nearby water troughs <=40 m from hives so bees keep working heads through midday dry heat.",
      highRhWet: "Allow morning dew to clear before any field operations; high RH >85% reduces pollen transfer across hybrid rows.",
      baroStorm: "Sunflower blooms 12–18 days concentrically; ensure colonies have adequate honey stores to weather 2-day rain fronts.",
      windForage: "Space apiaries every 300–350 m along upwind shelterbelts for full head coverage.",
      flightRadius: "Keep hives within 350 m of hybrid seed blocks; pair with wild bee strips to double inter-row cross-pollination.",
      competition: "Sunflower nectar is strong (8/10); preserve wildflower strips ONLY on off-bloom margins to support wild bee synergy.",
      colonyStrength: "Use >=8-frame hives to achieve full center-floret fill and +3–6% higher seed oil content.",
    },
    physiologyCitation: "Greenleaf & Kremen (2006), PNAS; Astiz et al. (2011)",
  },
  almonds: {
    cropId: "almonds",
    pollenMinTempC: 6,
    pollenOptMinC: 15,
    pollenOptMaxC: 25,
    pollenMaxTempC: 34,
    optRhMinPct: 45,
    optRhMaxPct: 78,
    maxSafeVpdKpa: 2.1,
    highRhClumpingPct: 85,
    nectarViscosityVpdKpa: 2.2,
    barometricDropSensitivity: 0.85,
    optimalForageRadiusM: 220,
    reproductiveRiskMechanism:
      "Strictly self-incompatible cool-season bloom. Below 12°C honeybee flight stops and pollen tubes stall; rain/low-pressure fronts during Nonpareil overlap directly cut nut set.",
    interventions: {
      heatPollen: "Irrigate if unseasonable >30°C heat hits during bloom to avoid premature stigma senescence.",
      coldPollen: "Use strictly Grade-A (>=8–10 frame) colonies facing SE; strong colonies fly at 12°C when weak 4-frame nucs stay grounded until 15°C.",
      highVpdDry: "Keep soil moisture adequate to hold orchard VPD <2.0 kPa and preserve 3–4 day EPP.",
      highRhWet: "Apply bloom fungicide strictly at night (22:00–04:00) if RH >85% threatens brown rot.",
      baroStorm: "Distribute hives through orchard drive-rows so bees immediately exploit 2-hour clear sunbreaks between storm fronts.",
      windForage: "Shelter drops behind orchard rows; wind >20 km/h restricts cross-row pollen transfer between Nonpareil and pollinizers.",
      flightRadius: "Space 8-hive drops every 200–220 m along drive-rows for uniform kernel set.",
      competition: "Mow orchard-floor mustard/chickweed before bloom break so bees work almond blossoms exclusively.",
      colonyStrength: "Audit frames via USDA/Almond Board standard (>=8 frames/hive); weak hives cause steep yield loss in cool weather.",
    },
    physiologyCitation: "Pitts-Singer et al. (2018); Connell (2000); Vicens & Bosch (2000)",
  },
  apples: {
    cropId: "apples",
    pollenMinTempC: 8,
    pollenOptMinC: 16,
    pollenOptMaxC: 25,
    pollenMaxTempC: 33,
    optRhMinPct: 50,
    optRhMaxPct: 78,
    maxSafeVpdKpa: 1.9,
    highRhClumpingPct: 85,
    nectarViscosityVpdKpa: 2.0,
    barometricDropSensitivity: 0.8,
    optimalForageRadiusM: 200,
    reproductiveRiskMechanism:
      "King bloom (BBCH 61) produces 70% of Grade-A fruit; all 5 carpels must be fertilized for symmetry & calcium uptake. VPD >1.9 kPa cuts EPP from 4 days to 1.5 days.",
    interventions: {
      heatPollen: "Run overhead evaporative cooling if temps spike >28°C during king bloom to protect ovule longevity.",
      coldPollen: "Use frost fans/micro-sprinklers below 2°C and strong >=8-frame hives facing SE for cool-morning flight.",
      highVpdDry: "Keep VPD <1.8 kPa during BBCH 61–65 so king-bloom stigmas stay hydrated for 5-carpel fertilization.",
      highRhWet: "Maintain open tree canopies and night-only scab sprays when RH >85%.",
      baroStorm: "Place colonies inside blocks at 10% king bloom so bees capture brief clear windows between spring fronts.",
      windForage: "Position hives sheltered by windbreaks every 180–200 m so bees move across pollinizer rows.",
      flightRadius: "Keep hive spacing <=200 m; cross-row pollinizer transfer drops rapidly beyond 150–200 m.",
      competition: "Mow orchard dandelions 48 h before hive drop—dandelions divert 30–50% of apple foragers.",
      colonyStrength: "Deploy >=8-frame Grade-A hives with active brood to maximize pollen-forager ratio for 5-carpel symmetry.",
    },
    physiologyCitation: "Garratt et al. (2014), Agric. Ecosyst. Environ.; Sanzol & Herrero (2001)",
  },
  blueberries: {
    cropId: "blueberries",
    pollenMinTempC: 10,
    pollenOptMinC: 16,
    pollenOptMaxC: 25,
    pollenMaxTempC: 32,
    optRhMinPct: 55,
    optRhMaxPct: 80,
    maxSafeVpdKpa: 1.85,
    highRhClumpingPct: 86,
    nectarViscosityVpdKpa: 2.0,
    barometricDropSensitivity: 0.78,
    optimalForageRadiusM: 160,
    reproductiveRiskMechanism:
      "Urn-shaped corolla requires high visitation for pollen tetrad release; berry weight scales linearly with seed count. VPD >1.85 kPa dries tetrads while RH >86% causes sticky pollen clumping.",
    interventions: {
      heatPollen: "Ventilate high tunnels / pulse misting above 27°C to preserve pollen tetrad viability.",
      coldPollen: "Supplement honeybees with commercial bumblebee quads when morning temps stay 10–14°C.",
      highVpdDry: "Maintain drip moisture and hold VPD <1.8 kPa to keep stigmas receptive for heavy multi-seeded berries.",
      highRhWet: "Ventilate tunnels early morning when RH >86% so sticky pollen tetrads release cleanly during vibration.",
      baroStorm: "Use two-wave hive deployment (50% at BBCH 61, 50% at BBCH 63) to insure against multi-day storm fronts.",
      windForage: "Place hives sheltered within 150 m of rows; wind >18 km/h suppresses honeybee entry into urn corollas.",
      flightRadius: "Tighten pad spacing to <=160 m at 6–8 hives/ha to maximize seed count and berry weight (+25–40%).",
      competition: "Mow surrounding clover/wildflowers before wave-1 drop so naive foragers focus on blueberry.",
      colonyStrength: "Use high-brood Grade-A colonies (>=8 frames) to drive pollen-collecting visits rather than nectar robbing.",
    },
    physiologyCitation: "Isaacs & Kirk (2010), J. Appl. Ecol.; Nicholson & Ricketts (2019)",
  },
};

export function getCropBiophysicalProfile(cropIdOrName: string): CropBiophysicalProfile {
  const crop = getScientificCrop(cropIdOrName);
  return CROP_BIOPHYSICAL_PROFILES[crop.id] ?? CROP_BIOPHYSICAL_PROFILES.mango;
}

/**
 * Crop-specific cardinal temperature response for pollen germination & tube growth [0.10..1.0].
 */
export function computeCropPollenTempFactor(
  tempC: number,
  profile: CropBiophysicalProfile
): number {
  if (tempC >= profile.pollenOptMinC && tempC <= profile.pollenOptMaxC) return 1.0;
  if (tempC < profile.pollenOptMinC) {
    if (tempC <= profile.pollenMinTempC - 4) return 0.1;
    const span = Math.max(1, profile.pollenOptMinC - (profile.pollenMinTempC - 4));
    return Math.max(0.1, Math.min(1, (tempC - (profile.pollenMinTempC - 4)) / span));
  }
  if (tempC >= profile.pollenMaxTempC + 4) return 0.12;
  const span = Math.max(1, profile.pollenMaxTempC + 4 - profile.pollenOptMaxC);
  return Math.max(0.12, Math.min(1, 1 - ((tempC - profile.pollenOptMaxC) / span) * 0.88));
}

/**
 * Crop-specific Humidity & VPD stigma hydration / pollen-clumping factor [0.20..1.0].
 */
export function computeCropHumidityVpdFactor(
  rhPct: number,
  vpdKpa: number,
  profile: CropBiophysicalProfile
): { etaHumidityVpd: number; etaNectarViscosity: number; vpdState: "optimal" | "dry_stress" | "wet_clumping" } {
  let etaHumidityVpd = 1.0;
  let vpdState: "optimal" | "dry_stress" | "wet_clumping" = "optimal";

  if (vpdKpa > profile.maxSafeVpdKpa) {
    vpdState = "dry_stress";
    const excess = vpdKpa - profile.maxSafeVpdKpa;
    etaHumidityVpd = Math.max(0.22, 1.0 - excess * 0.32);
  } else if (rhPct > profile.highRhClumpingPct) {
    vpdState = "wet_clumping";
    const excess = rhPct - profile.highRhClumpingPct;
    etaHumidityVpd = Math.max(0.35, 1.0 - excess * 0.032);
  } else if (rhPct < profile.optRhMinPct) {
    vpdState = "dry_stress";
    const deficit = profile.optRhMinPct - rhPct;
    etaHumidityVpd = Math.max(0.45, 1.0 - deficit * 0.012);
  }

  // Corbet (1993) / Kim et al. (2011): Nectar evaporation & sugar viscosity above threshold VPD
  const etaNectarViscosity =
    vpdKpa <= profile.nectarViscosityVpdKpa
      ? 1.0
      : Math.max(0.38, 1.0 - (vpdKpa - profile.nectarViscosityVpdKpa) * 0.28);

  return {
    etaHumidityVpd: Math.round(etaHumidityVpd * 1000) / 1000,
    etaNectarViscosity: Math.round(etaNectarViscosity * 1000) / 1000,
    vpdState,
  };
}

/**
 * Barometric pressure trend (He et al. 2016) & altitude air-density factor (Dillon & Dudley 2014).
 * Mild pre-front drop (-0.5 to -1.8 hPa/3h) induces brief prudent foraging surge (+4%),
 * whereas sharp storm drops (<= -2.5 hPa/3h) suppress flights scaled by crop window sensitivity.
 */
export function computeCropBarometricFactor(
  surfacePressureHpa: number,
  pressureDelta3hHpa: number,
  profile: CropBiophysicalProfile
): { etaBarometric: number; baroState: "stable" | "pre_front_surge" | "storm_suppression" } {
  // Altitude air-density drag: standard sea level 1013 hPa; below 860 hPa (>1,400 m) mild aerodynamic lift cost
  const altitudeDrag =
    surfacePressureHpa >= 880
      ? 1.0
      : Math.max(0.82, 1.0 - ((880 - surfacePressureHpa) / 100) * 0.14);

  let trendFactor = 1.0;
  let baroState: "stable" | "pre_front_surge" | "storm_suppression" = "stable";

  if (pressureDelta3hHpa <= -2.2) {
    baroState = "storm_suppression";
    const severity = Math.min(1, Math.abs(pressureDelta3hHpa + 2.0) / 4.5);
    trendFactor = Math.max(0.38, 1.0 - severity * 0.58 * profile.barometricDropSensitivity);
  } else if (pressureDelta3hHpa <= -0.6) {
    baroState = "pre_front_surge";
    trendFactor = 1.04; // Prudent pre-storm foraging surge (He et al. 2016)
  }

  return {
    etaBarometric: Math.round(altitudeDrag * trendFactor * 1000) / 1000,
    baroState,
  };
}

export interface CropYieldComponentMetric {
  label: string;
  value: string;
  target: string;
  status: "optimal" | "moderate" | "deficit";
  explanation: string;
}

export interface YieldFactorAttribution {
  id: string;
  driver: string;
  currentReading: string;
  efficiencyPct: number;
  kgLostTotal: number;
  kgLostPerHa: number;
  usdLostTotal: number;
  severity: "optimal" | "warning" | "critical";
  recoveryAction: string;
}

export interface CropYieldCausalityResult {
  crop: ScientificCropSpec;
  profile: CropBiophysicalProfile;
  vpdKpa: number;
  vpdState: "optimal" | "dry_stress" | "wet_clumping";
  baroState: "stable" | "pre_front_surge" | "storm_suppression";
  /** 6 explicit biophysical efficiency multipliers */
  factors: {
    etaPollenTemp: number;
    etaHumidityVpd: number;
    etaNectarViscosity: number;
    etaBarometric: number;
    etaFlightForage: number;
    etaBloomSync: number;
    combinedBioWeatherMultiplier: number;
  };
  /** Base yield proof adjusted by crop-specific reproductive/atmospheric biophysics */
  baseYieldProof: YieldProofResult;
  /** Realized crop-specific predicted yield (kg/ha) after full weather/VPD/pressure/flight coupling */
  realizedYieldKgPerHa: number;
  /** Attainable optimal-microclimate yield at current hive count (kg/ha) */
  optimalMicroclimateYieldKgPerHa: number;
  /** Total harvest (kg) & revenue (USD) across the orchard */
  realizedTotalKg: number;
  realizedIncrementalGainKg: number;
  realizedYieldLiftPct: number;
  realizedGrossRevenueLiftUsd: number;
  /** Total recoverable yield gap (kg & USD) across all addressable bottlenecks */
  totalRecoverableKg: number;
  totalRecoverableUsd: number;
  /** 3 crop-authentic commercial yield components (distinct per crop!) */
  yieldComponents: CropYieldComponentMetric[];
  /** Per-driver counterfactual kg/USD loss attribution sorted highest-loss first */
  attributions: YieldFactorAttribution[];
}

function buildCropYieldComponents(
  crop: ScientificCropSpec,
  satPct: number,
  reproFactor: number,
  realizedKgHa: number
): CropYieldComponentMetric[] {
  const qualityIdx = Math.min(100, Math.max(15, Math.round(satPct * 0.65 + reproFactor * 35)));
  const statusOf = (v: number, good: number, warn: number): "optimal" | "moderate" | "deficit" =>
    v >= good ? "optimal" : v >= warn ? "moderate" : "deficit";

  switch (crop.id) {
    case "mango": {
      const retentionPct = Math.round(Math.min(4.8, 0.8 + (satPct / 100) * 3.2 * reproFactor) * 10) / 10;
      const exportGradeAPct = Math.round(Math.min(92, 42 + qualityIdx * 0.48));
      const nubbinRatePct = Math.max(4, Math.round(48 - qualityIdx * 0.44));
      return [
        {
          label: "Panicle Fruit Retention",
          value: `${retentionPct}%`,
          target: "≥3.2% panicles",
          status: statusOf(retentionPct, 3.0, 2.0),
          explanation: "Cross-pollen fertilization required to retain fruit past marble-stage drop.",
        },
        {
          label: "Export Grade-A (Non-Nubbin)",
          value: `${exportGradeAPct}%`,
          target: "≥80% Grade-A",
          status: statusOf(exportGradeAPct, 78, 62),
          explanation: `Seedless nubbin cull rate estimated at ${nubbinRatePct}% under current temp/VPD.`,
        },
        {
          label: "Realized Mango Yield",
          value: `${realizedKgHa.toLocaleString()} kg/ha`,
          target: `${crop.maxYieldKgPerHa.toLocaleString()} kg/ha`,
          status: statusOf((realizedKgHa / crop.maxYieldKgPerHa) * 100, 78, 58),
          explanation: "Coupled Klein (2007) dependency + Sukhvibul (2000) pollen tube survival.",
        },
      ];
    }
    case "coffee": {
      const berrySetPct = Math.round(Math.min(88, 35 + qualityIdx * 0.52));
      const peaberryAbortionPct = Math.max(3, Math.round(32 - qualityIdx * 0.28));
      const aaSupremoPct = Math.round(Math.min(84, 38 + qualityIdx * 0.45));
      return [
        {
          label: "Arabica Berry Set",
          value: `${berrySetPct}%`,
          target: "≥76% set",
          status: statusOf(berrySetPct, 74, 58),
          explanation: "Sensitive to VPD >1.75 kPa & >28°C star-flower abortion during 5–7d flush.",
        },
        {
          label: "AA / Supremo Screen Packout",
          value: `${aaSupremoPct}%`,
          target: "≥72% AA/Supremo",
          status: statusOf(aaSupremoPct, 70, 55),
          explanation: `Seed-abortion / peaberry rate held to ~${peaberryAbortionPct}% via cross-pollination.`,
        },
        {
          label: "Realized Green-Bean Yield",
          value: `${realizedKgHa.toLocaleString()} kg/ha`,
          target: `${crop.maxYieldKgPerHa.toLocaleString()} kg/ha`,
          status: statusOf((realizedKgHa / crop.maxYieldKgPerHa) * 100, 78, 60),
          explanation: "Ricketts (2004) cross-pollination lift × DaMatta (2006) floral microclimate.",
        },
      ];
    }
    case "avocado": {
      const overlapEffPct = Math.round(Math.min(95, 25 + qualityIdx * 0.68));
      const fruitletSetPct = Math.round((0.25 + (qualityIdx / 100) * 2.1) * 100) / 100;
      const oilDryMatterPct = Math.round((18.5 + (qualityIdx / 100) * 6.2) * 10) / 10;
      return [
        {
          label: "Type A/B Dichogamy Overlap",
          value: `${overlapEffPct}%`,
          target: "≥78% overlap",
          status: statusOf(overlapEffPct, 75, 55),
          explanation: "Thermal/VPD synchronization between female Hass & male Type-B phases.",
        },
        {
          label: "Export Flesh Oil / Dry Matter",
          value: `${oilDryMatterPct}%`,
          target: "≥23.0% export min",
          status: statusOf(oilDryMatterPct, 22.8, 20.5),
          explanation: "Higher honeybee pollen deposition correlates with heavier seed & lipid fill.",
        },
        {
          label: "Fruitlet Retention & Yield",
          value: `${realizedKgHa.toLocaleString()} kg/ha (${fruitletSetPct}%)`,
          target: `${crop.maxYieldKgPerHa.toLocaleString()} kg/ha`,
          status: statusOf((realizedKgHa / crop.maxYieldKgPerHa) * 100, 76, 56),
          explanation: "Commercial Hass yield driven by midday visitation & stigma hydration.",
        },
      ];
    }
    case "macadamia": {
      const racemeSetPct = Math.round(Math.min(82, 22 + qualityIdx * 0.58));
      const kernelRecoveryPct = Math.round((27.5 + (qualityIdx / 100) * 8.5) * 10) / 10;
      return [
        {
          label: "Cross-Pollinated Raceme Set",
          value: `${racemeSetPct}%`,
          target: "≥70% racemes",
          status: statusOf(racemeSetPct, 68, 50),
          explanation: "Overcomes self-incompatibility via inter-cultivar honeybee + stingless transfer.",
        },
        {
          label: "Sound Kernel Recovery (SKR)",
          value: `${kernelRecoveryPct}%`,
          target: "≥33.5% SKR",
          status: statusOf(kernelRecoveryPct, 33.0, 30.0),
          explanation: "Cross-pollinated nuts produce heavier kernels and fewer empty shells.",
        },
        {
          label: "Nut-in-Shell (NIS) Yield",
          value: `${realizedKgHa.toLocaleString()} kg/ha`,
          target: `${crop.maxYieldKgPerHa.toLocaleString()} kg/ha`,
          status: statusOf((realizedKgHa / crop.maxYieldKgPerHa) * 100, 76, 56),
          explanation: "Heard (1994) & Grass (2018) spatial pollination × VPD moisture retention.",
        },
      ];
    }
    case "watermelon": {
      const symmetricGradeAPct = Math.round(Math.min(95, 30 + qualityIdx * 0.64));
      const brixEst = Math.round((9.2 + (qualityIdx / 100) * 2.6) * 10) / 10;
      return [
        {
          label: "Symmetrical Grade-A Melons",
          value: `${symmetricGradeAPct}%`,
          target: "≥85% non-cull",
          status: statusOf(symmetricGradeAPct, 82, 65),
          explanation: "8–12 morning visits (500+ grains) prevent bottleneck/misshapen culls.",
        },
        {
          label: "Estimated Flesh Sweetness",
          value: `${brixEst}° Brix`,
          target: "≥11.0° Brix",
          status: statusOf(brixEst, 10.8, 9.8),
          explanation: "Complete ovule fertilization improves flesh density and sugar accumulation.",
        },
        {
          label: "Marketable Melon Yield",
          value: `${realizedKgHa.toLocaleString()} kg/ha`,
          target: `${crop.maxYieldKgPerHa.toLocaleString()} kg/ha`,
          status: statusOf((realizedKgHa / crop.maxYieldKgPerHa) * 100, 78, 58),
          explanation: "Obligate morning insect pollination (06:00–11:30 single-day receptivity).",
        },
      ];
    }
    default: {
      const setPct = Math.round(Math.min(95, 30 + qualityIdx * 0.64));
      const gradeAPct = Math.round(Math.min(94, 40 + qualityIdx * 0.52));
      return [
        {
          label: `${crop.name.split(" ")[0]} Fruit / Seed Set`,
          value: `${setPct}%`,
          target: "≥80% set",
          status: statusOf(setPct, 78, 60),
          explanation: "Realized ovule fertilization across current thermal, VPD, and visitation regime.",
        },
        {
          label: "Grade-A Commercial Packout",
          value: `${gradeAPct}%`,
          target: "≥82% Grade-A",
          status: statusOf(gradeAPct, 80, 64),
          explanation: "Symmetry, sizing uniformity, and seed-fill quality driven by stigmatic saturation.",
        },
        {
          label: "Realized Marketable Yield",
          value: `${realizedKgHa.toLocaleString()} kg/ha`,
          target: `${crop.maxYieldKgPerHa.toLocaleString()} kg/ha`,
          status: statusOf((realizedKgHa / crop.maxYieldKgPerHa) * 100, 78, 58),
          explanation: "Coupled Klein (2007) + Garibaldi (2013) + crop-specific reproductive biophysics.",
        },
      ];
    }
  }
}

/**
 * Full coupled crop-specific biophysical yield-causality engine.
 * Every weather change (Temp, RH/VPD, Barometric Pressure & Trend, Wind, Rain)
 * and every flight/forage change (Bees/Min, Forage Radius, Colony Strength, Weeds, BBCH)
 * immediately propagates into this crop's unique yield, yield components, and recovery plan.
 */
export function computeCropYieldCausality(
  ctx: SharedPollinationContext
): CropYieldCausalityResult {
  const crop = getScientificCrop(ctx.cropId);
  const profile = getCropBiophysicalProfile(crop.id);
  const rhPct = ctx.relativeHumidityPct ?? 58;
  const pressureHpa = ctx.surfacePressureHpa ?? 940;
  const pressureDelta = ctx.pressureDelta3hHpa ?? 0;
  const forageRadiusM = ctx.forageFlightRadiusM ?? profile.optimalForageRadiusM;

  const vpdKpa = computeVpdKpa(ctx.ambientTempC, rhPct);
  const etaPollenTemp = computeCropPollenTempFactor(ctx.ambientTempC, profile);
  const { etaHumidityVpd, etaNectarViscosity, vpdState } = computeCropHumidityVpdFactor(
    rhPct,
    vpdKpa,
    profile
  );
  const { etaBarometric, baroState } = computeCropBarometricFactor(
    pressureHpa,
    pressureDelta,
    profile
  );

  // Flight & Forage Factor: couples Vicens & Bosch wind/temp/rain + observed BPM + forage flight distance decay
  const etaFlightWeather =
    computeThermalFlightFactor(ctx.ambientTempC) *
    computeWindFlightFactor(ctx.windKmh) *
    (ctx.precipMm < 0.1 ? 1.0 : ctx.precipMm < 1.0 ? 0.5 : 0.12);
  const bpmFactor =
    ctx.observedBpm != null ? Math.min(1.12, Math.max(0.35, ctx.observedBpm / 90)) : 1.0;
  const radiusEfficiency =
    forageRadiusM <= profile.optimalForageRadiusM
      ? 1.0
      : Math.max(
          0.42,
          Math.exp(-(forageRadiusM - profile.optimalForageRadiusM) / (crop.decayLambdaM * 1.4))
        );
  const etaFlightForage = Math.round(
    Math.min(1.05, Math.max(0.1, etaFlightWeather * (0.65 + 0.35 * bpmFactor) * radiusEfficiency)) *
      1000
  ) / 1000;

  const pheno = evaluateBloomPhenologySync({
    cropIdOrName: crop.id,
    bbchStage: ctx.bbchStage,
    ambientTempC: ctx.ambientTempC,
    windKmh: ctx.windKmh,
    precipMm: ctx.precipMm,
    bloomIntensityPct: ctx.bloomIntensityPct,
    observedDailyBfhHours: ctx.observedDailyBfhHours,
  });
  const etaBloomSync = pheno.syncIndex;

  // Combined crop-specific biophysical multiplier acting on effective visitation & fertilization
  const reproFertilizationFactor = Math.min(
    1.0,
    Math.pow(etaPollenTemp, 0.75) * Math.pow(etaHumidityVpd, 0.75)
  );
  const foragingAtmosphereFactor = Math.min(
    1.06,
    etaNectarViscosity * etaBarometric * radiusEfficiency
  );
  const combinedBioWeatherMultiplier = Math.round(
    Math.min(1.05, Math.max(0.12, reproFertilizationFactor * foragingAtmosphereFactor)) * 1000
  ) / 1000;

  const spatialCoverage = Math.min(
    1,
    Math.max(
      0.35,
      (ctx.placementMeanSatPct != null ? ctx.placementMeanSatPct / 100 : 0.88) *
        foragingAtmosphereFactor *
        (0.7 + 0.3 * etaBloomSync)
    )
  );

  const baseYieldProof = computeScientificYieldProof({
    crop,
    hectares: ctx.hectares,
    hives: ctx.hives,
    framesPerHive: ctx.framesPerHive,
    ambientTempC: ctx.ambientTempC,
    windKmh: ctx.windKmh,
    competingFloraPressure: ctx.competingFloraPressure,
    spatialCoverageFactor: spatialCoverage,
    hiveCostUsd: ctx.hiveCostUsd,
  });

  // Apply crop-specific reproductive fertilization multiplier (pollen germination × stigma VPD hydration)
  // to the pollination-dependent yield increment!
  const unpollinatedKgHa = baseYieldProof.unpollinatedYieldKgPerHa;
  const rawManagedGainKgHa = baseYieldProof.managedYieldGainKgPerHa;
  const realizedManagedGainKgHa = Math.round(rawManagedGainKgHa * reproFertilizationFactor);
  const realizedYieldKgPerHa = Math.round(unpollinatedKgHa + realizedManagedGainKgHa);

  // Counterfactual optimal microclimate at current hive stocking
  const optMicroProof = computeScientificYieldProof({
    crop,
    hectares: ctx.hectares,
    hives: ctx.hives,
    framesPerHive: ctx.framesPerHive,
    ambientTempC: Math.round((profile.pollenOptMinC + profile.pollenOptMaxC) / 2),
    windKmh: 8,
    competingFloraPressure: ctx.competingFloraPressure,
    spatialCoverageFactor: 0.94,
    hiveCostUsd: ctx.hiveCostUsd,
  });
  const optimalMicroclimateYieldKgPerHa = Math.round(optMicroProof.predictedYieldKgPerHa);

  const realizedTotalKg = Math.round(realizedYieldKgPerHa * ctx.hectares);
  const realizedIncrementalGainKg = Math.round(realizedManagedGainKgHa * ctx.hectares);
  const realizedYieldLiftPct =
    unpollinatedKgHa > 0
      ? Math.round((realizedManagedGainKgHa / unpollinatedKgHa) * 1000) / 10
      : 0;
  const realizedGrossRevenueLiftUsd = Math.round(
    realizedIncrementalGainKg * crop.farmgatePriceUsdPerKg
  );

  // Build exact counterfactual per-driver attributions so user sees kg/USD lost to EACH variable
  const potentialPollinationPoolKgHa = Math.max(
    100,
    crop.maxYieldKgPerHa * crop.dependencyD * 0.88
  );
  const attributions: YieldFactorAttribution[] = [];

  const pushAttr = (
    id: string,
    driver: string,
    currentReading: string,
    eff: number,
    lossWeight: number,
    recoveryAction: string
  ) => {
    const effClamped = Math.min(1, Math.max(0.05, eff));
    const kgPerHa = Math.round(potentialPollinationPoolKgHa * (1 - effClamped) * lossWeight);
    const kgTotal = Math.round(kgPerHa * ctx.hectares);
    const usdTotal = Math.round(kgTotal * crop.farmgatePriceUsdPerKg);
    attributions.push({
      id,
      driver,
      currentReading,
      efficiencyPct: Math.round(effClamped * 100),
      kgLostPerHa: kgPerHa,
      kgLostTotal: kgTotal,
      usdLostTotal: usdTotal,
      severity: effClamped >= 0.9 ? "optimal" : effClamped >= 0.72 ? "warning" : "critical",
      recoveryAction,
    });
  };

  pushAttr(
    "pollen_temp",
    "Temperature & Pollen Viability",
    `${ctx.ambientTempC}°C (opt ${profile.pollenOptMinC}–${profile.pollenOptMaxC}°C)`,
    etaPollenTemp,
    0.55,
    ctx.ambientTempC > profile.pollenOptMaxC
      ? profile.interventions.heatPollen
      : profile.interventions.coldPollen
  );

  pushAttr(
    "humidity_vpd",
    "Humidity, VPD & Stigma / Nectar",
    `${rhPct}% RH · VPD ${vpdKpa.toFixed(2)} kPa (max ${profile.maxSafeVpdKpa} kPa)`,
    Math.min(etaHumidityVpd, etaNectarViscosity),
    0.52,
    vpdState === "wet_clumping"
      ? profile.interventions.highRhWet
      : profile.interventions.highVpdDry
  );

  pushAttr(
    "barometric",
    "Barometric Pressure & Storm Front",
    `${pressureHpa} hPa · Δ3h ${pressureDelta >= 0 ? "+" : ""}${pressureDelta.toFixed(1)} hPa`,
    Math.min(1, etaBarometric),
    0.35,
    profile.interventions.baroStorm
  );

  pushAttr(
    "wind_forage",
    "Wind Shear & Forage Flight Reach",
    `${ctx.windKmh} km/h wind · ${forageRadiusM} m pad reach (opt ≤${profile.optimalForageRadiusM} m)`,
    Math.min(1, computeWindFlightFactor(ctx.windKmh) * radiusEfficiency),
    0.45,
    forageRadiusM > profile.optimalForageRadiusM
      ? profile.interventions.flightRadius
      : profile.interventions.windForage
  );

  pushAttr(
    "competition",
    "Competing Flora Diversion",
    `${Math.round(ctx.competingFloraPressure * 100)}% weeds (η_comp ${Math.round(baseYieldProof.etaCompetition * 100)}%)`,
    baseYieldProof.etaCompetition,
    0.4,
    profile.interventions.competition
  );

  pushAttr(
    "colony_strength",
    "Colony Strength (Frames / Hive)",
    `${ctx.framesPerHive} frames/hive (Grade-A ≥8)`,
    Math.min(1, ctx.framesPerHive / 8),
    0.45,
    profile.interventions.colonyStrength
  );

  attributions.sort((a, b) => b.usdLostTotal - a.usdLostTotal);

  const totalRecoverableKg = Math.min(
    Math.round(crop.maxYieldKgPerHa * ctx.hectares) - realizedTotalKg,
    attributions.reduce((s, a) => s + a.kgLostTotal, 0)
  );
  const totalRecoverableUsd = Math.max(
    0,
    Math.round(Math.max(0, totalRecoverableKg) * crop.farmgatePriceUsdPerKg)
  );

  const yieldComponents = buildCropYieldComponents(
    crop,
    Math.round(baseYieldProof.stigmaticSaturation * 100),
    reproFertilizationFactor,
    realizedYieldKgPerHa
  );

  return {
    crop,
    profile,
    vpdKpa,
    vpdState,
    baroState,
    factors: {
      etaPollenTemp: Math.round(etaPollenTemp * 1000) / 1000,
      etaHumidityVpd,
      etaNectarViscosity,
      etaBarometric,
      etaFlightForage,
      etaBloomSync,
      combinedBioWeatherMultiplier,
    },
    baseYieldProof,
    realizedYieldKgPerHa,
    optimalMicroclimateYieldKgPerHa,
    realizedTotalKg,
    realizedIncrementalGainKg,
    realizedYieldLiftPct,
    realizedGrossRevenueLiftUsd,
    totalRecoverableKg: Math.max(0, totalRecoverableKg),
    totalRecoverableUsd,
    yieldComponents,
    attributions,
  };
}
