import { COUNTY_PSEO_PAGES } from "@/data/pseo/countiesPseo";

export type MonitoringTier = "standard" | "iot_verified";
export type BloomTimingOption = "urgent_2_3_weeks" | "next_1_2_months" | "specific_date";
export type LogisticsTier = "local_hub" | "overnight_regional" | "scheduled_convoy" | "custom_east_africa";

export interface CropEstimatorProfile {
  key: string;
  label: string;
  shortLabel: string;
  pseoSlug?: string;
  minHpa: number;
  maxHpa: number;
  denseMinHpa?: number;
  denseMaxHpa?: number;
  targetFPA: number;
  bloomEntryWindow: string;
  sprayPauseDays: number;
  specialAdvisory?: string;
  spraySafetyChecklist: string[];
  popular?: boolean;
  /** Strictly true ONLY where BeeYield has verified observational partner-farm yield data */
  hasVerifiedMangoLiftContext?: boolean;
}

export interface CountyLogisticsProfile {
  slug: string;
  name: string;
  distanceFromKibweziKm: number;
  peakBloomMonths: string;
  tier: LogisticsTier;
  tierLabel: string;
  leadTimeNote: string;
}

export const CROP_ESTIMATOR_PROFILES: CropEstimatorProfile[] = [
  {
    key: "mango",
    label: "Mangoes (Apple & Ngowe)",
    shortLabel: "Mangoes",
    pseoSlug: "mangoes",
    minHpa: 1,
    maxHpa: 2,
    denseMinHpa: 2,
    denseMaxHpa: 4,
    targetFPA: 24,
    bloomEntryWindow: "Stage colonies at 10–15% open panicles",
    sprayPauseDays: 10,
    hasVerifiedMangoLiftContext: true,
    popular: true,
    spraySafetyChecklist: [
      "Halt systemic & broad-spectrum insecticides 7–10 days before colony staging.",
      "Schedule powdery mildew fungicide sprays after dusk (>18:30 EAT) when foraging stops.",
      "Provide clean shallow drinking water stations within 50m of shaded hive stands.",
    ],
  },
  {
    key: "avocado",
    label: "Avocados (Hass & Fuerte)",
    shortLabel: "Avocados",
    pseoSlug: "avocados",
    minHpa: 2,
    maxHpa: 4,
    targetFPA: 32,
    bloomEntryWindow: "Stage at 10–15% open Type A/B flower overlap",
    sprayPauseDays: 10,
    popular: true,
    spraySafetyChecklist: [
      "Avoid competing weed blooms (e.g., blackjack) by slashing understory before staging.",
      "Halt neonicotinoid/pyrethroid sprays 10 days before bloom; coordinate via 12h WhatsApp spray guard.",
      "Cluster stands near alternating Hass (Type A) and Fuerte (Type B) pollinator rows.",
    ],
  },
  {
    key: "citrus",
    label: "Citrus (Lemons, Limes, Tangerines)",
    shortLabel: "Citrus",
    pseoSlug: "citrus",
    minHpa: 2,
    maxHpa: 3,
    targetFPA: 22,
    bloomEntryWindow: "Stage at 10–20% blossom opening",
    sprayPauseDays: 10,
    popular: true,
    spraySafetyChecklist: [
      "Complete citrus psyllid and thrips insecticide applications >=10 days before bloom.",
      "Place stands in dappled canopy shade facing morning sun (east/southeast).",
      "Notify BeeYield 12 hours before any emergency post-dusk foliar spray.",
    ],
  },
  {
    key: "oranges",
    label: "Oranges (Pixie & Valencia)",
    shortLabel: "Oranges",
    pseoSlug: "oranges",
    minHpa: 2,
    maxHpa: 3,
    targetFPA: 20,
    bloomEntryWindow: "Stage at 10–20% open orange blossom",
    sprayPauseDays: 10,
    popular: false,
    spraySafetyChecklist: [
      "Suspend foliar insecticides 7–10 days before bloom arrival.",
      "Ensure morning irrigation precedes peak foraging (08:30–14:30 EAT).",
      "Clear acacia/thorn access paths for dusk/pre-dawn flatbed offloading.",
    ],
  },
  {
    key: "macadamia",
    label: "Macadamia Orchards",
    shortLabel: "Macadamia",
    minHpa: 2,
    maxHpa: 3,
    targetFPA: 24,
    bloomEntryWindow: "Stage at 10% raceme opening",
    sprayPauseDays: 10,
    popular: true,
    spraySafetyChecklist: [
      "Coordinate stink-bug sprays strictly outside bloom windows; halt sprays 10 days pre-arrival.",
      "Space stand clusters every 200–250m across hilly orchard terraces.",
      "Provide clean water troughs near stands during dry flowering spells.",
    ],
  },
  {
    key: "sunflower",
    label: "Sunflower (Hybrid & Oilseed)",
    shortLabel: "Sunflower",
    pseoSlug: "sunflower",
    minHpa: 1.5,
    maxHpa: 3,
    targetFPA: 16,
    bloomEntryWindow: "Stage at 10% head opening (R5.1 stage)",
    sprayPauseDays: 7,
    popular: true,
    spraySafetyChecklist: [
      "Halt head-borer / bollworm sprays once yellow ray petals appear.",
      "Place hives along wind-sheltered field edges within 150m of central rows.",
      "Remove colonies promptly at 90% petal drop (R6) before desiccation sprays.",
    ],
  },
  {
    key: "beans",
    label: "French Beans & Legumes",
    shortLabel: "Beans",
    pseoSlug: "beans",
    minHpa: 1,
    maxHpa: 2,
    targetFPA: 12,
    bloomEntryWindow: "Stage at first 10% open blossom",
    sprayPauseDays: 7,
    popular: true,
    spraySafetyChecklist: [
      "Coordinate GlobalG.A.P. IPM sprays strictly after dusk with 12h BeeYield WhatsApp alert.",
      "Avoid overhead sprinkler operation directly onto hive entrances during midday flight.",
      "Maintain shaded water bowls on hot semi-arid blocks.",
    ],
  },
  {
    key: "watermelon",
    label: "Watermelon & Cucurbits",
    shortLabel: "Watermelon",
    minHpa: 1.5,
    maxHpa: 3,
    targetFPA: 20,
    bloomEntryWindow: "Stage on first day of female flower opening (early morning window)",
    sprayPauseDays: 7,
    spraySafetyChecklist: [
      "Cucurbit flowers open only 06:30–11:30 EAT; never spray during morning pollination.",
      "Distribute smaller stand clusters every 150m so bees hit every female flower 8–12 times.",
      "Keep drip irrigation active to sustain morning nectar flow.",
    ],
  },
  {
    key: "vegetables",
    label: "Horticultural Vegetables (Courgette, Squash, Melons, Brassicas)",
    shortLabel: "Vegetables",
    pseoSlug: "vegetables",
    minHpa: 1.5,
    maxHpa: 2.5,
    denseMinHpa: 2,
    denseMaxHpa: 4,
    targetFPA: 20,
    bloomEntryWindow: "Stage at 10% open bloom across active beds",
    sprayPauseDays: 7,
    spraySafetyChecklist: [
      "Coordinate all pest sprays via BeeYield 12h WhatsApp spray guard after sunset.",
      "Keep greenhouse/shade-net vents aligned for safe bee orientation where applicable.",
      "Provide clean standing water away from fertigation runoff.",
    ],
  },
  {
    key: "onions",
    label: "Hybrid Onion Seed",
    shortLabel: "Onion Seed",
    pseoSlug: "onions",
    minHpa: 4,
    maxHpa: 6,
    targetFPA: 48,
    bloomEntryWindow: "Stagger colony introduction at 15% and 40% umbel opening",
    sprayPauseDays: 10,
    spraySafetyChecklist: [
      "High potassium in onion nectar makes hives seek competing weeds—clear surrounding flora.",
      "Introduce hives in two waves (15% and 40% bloom) to keep naive foragers on umbels.",
      "Halt thrips insecticides 10 days before bloom and coordinate dusk-only approved sprays.",
    ],
  },
  {
    key: "tomatoes",
    label: "Tomatoes (Greenhouse / Tunnel Advisory)",
    shortLabel: "Tomatoes",
    pseoSlug: "tomatoes",
    minHpa: 0,
    maxHpa: 0,
    targetFPA: 12,
    bloomEntryWindow: "Mechanical vibration + native buzz-pollinator habitat & microclimate advisory",
    sprayPauseDays: 7,
    specialAdvisory:
      "Tomatoes require buzz pollination (sonication); honeybees do not buzz-pollinate tomatoes and imported Bombus bumblebees are restricted in Kenya. BeeYield provides greenhouse microclimate/PLIP humidity advisory, native solitary-bee corridor planning, and companion-crop pollination instead of honeybee hive rental.",
    spraySafetyChecklist: [
      "Target 50–70% relative humidity and <30 °C daytime greenhouse highs to prevent pollen clumping.",
      "Schedule gentle truss vibration between 10:00 and 14:00 EAT when pollen sheds freely.",
      "Preserve native stingless/carpenter bee forage strips along open-field perimeters.",
    ],
  },
  {
    key: "maize",
    label: "Maize Intercrop Companion (Beans/Sunflower/Cover Crops)",
    shortLabel: "Maize Intercrop",
    pseoSlug: "maize",
    minHpa: 1,
    maxHpa: 2,
    targetFPA: 8,
    bloomEntryWindow: "Stage when companion legumes/cover crops reach 10% bloom",
    sprayPauseDays: 10,
    specialAdvisory:
      "Maize itself is wind-pollinated, but honeybees forage heavily on maize pollen and pollinate intercropped beans, pigeon peas, cowpeas, and pumpkins.",
    spraySafetyChecklist: [
      "NEVER apply Fall Armyworm (FAW) insecticides during morning maize tassel pollen shed.",
      "Coordinate intercrop spray timing with BeeYield's 12h WhatsApp spray guard.",
      "Position hives upwind of treated rows with clean water nearby.",
    ],
  },
  {
    key: "sisal",
    label: "Sisal Estate Ecological Dearth Reserve",
    shortLabel: "Sisal Reserve",
    pseoSlug: "sisal",
    minHpa: 0.5,
    maxHpa: 1,
    targetFPA: 4,
    bloomEntryWindow: "Year-round estate apiary staging & dry-season forage reserve",
    sprayPauseDays: 7,
    specialAdvisory:
      "Sisal poles flower late in life and provide critical dry-season nectar/pollen reserves alongside acacia scrub, ideal for estate-based dual-purpose honey & regional orchard staging.",
    spraySafetyChecklist: [
      "Site permanent apiary stands along shaded acacia/sisal boundary windbreaks.",
      "Ensure year-round clean water troughs during dry Makueni/Taita periods.",
      "Use ant-proof greased stands and perimeter brush clearing.",
    ],
  },
  {
    key: "other",
    label: "Other Crop / Multi-Crop Estate",
    shortLabel: "Other Crop",
    minHpa: 1.5,
    maxHpa: 3,
    targetFPA: 20,
    bloomEntryWindow: "Custom agronomy bloom staging assessment",
    sprayPauseDays: 10,
    spraySafetyChecklist: [
      "Share your crop variety list and staggered bloom calendar with our Kibwezi agronomist.",
      "Pause broad-spectrum insecticides 7–10 days before flowering begins.",
      "Confirm night-time flatbed truck access and shaded water availability.",
    ],
  },
];

const CROP_ALIAS_MAP: Record<string, string> = {
  mango: "mango",
  mangoes: "mango",
  avocado: "avocado",
  avocados: "avocado",
  hass: "avocado",
  citrus: "citrus",
  orange: "oranges",
  oranges: "oranges",
  pixie: "oranges",
  macadamia: "macadamia",
  sunflower: "sunflower",
  sunflowers: "sunflower",
  bean: "beans",
  beans: "beans",
  "french-beans": "beans",
  watermelon: "watermelon",
  melons: "watermelon",
  vegetable: "vegetables",
  vegetables: "vegetables",
  horticulture: "vegetables",
  onion: "onions",
  onions: "onions",
  "onion-seed": "onions",
  tomato: "tomatoes",
  tomatoes: "tomatoes",
  maize: "maize",
  sisal: "sisal",
  other: "other",
};

export function resolveCropProfileKey(raw?: string | null): string {
  if (!raw) return "";
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, "-");
  return CROP_ALIAS_MAP[cleaned] || "";
}

export function getCropProfile(keyOrSlug?: string | null): CropEstimatorProfile | undefined {
  const key = resolveCropProfileKey(keyOrSlug);
  if (!key) return undefined;
  return CROP_ESTIMATOR_PROFILES.find((c) => c.key === key);
}

function classifyLogisticsTier(distanceKm: number): {
  tier: LogisticsTier;
  tierLabel: string;
  leadTimeNote: string;
} {
  if (distanceKm <= 95) {
    return {
      tier: "local_hub",
      tierLabel: "Local Kibwezi Hub (0–95 km)",
      leadTimeNote: "Same-night pre-dawn haul from Kibwezi HQ (3–5 days booking lead).",
    };
  }
  if (distanceKm <= 250) {
    return {
      tier: "overnight_regional",
      tierLabel: "Overnight Regional Corridor (110–250 km)",
      leadTimeNote: "Temperature-managed dusk-to-dawn flatbed haul (7–14 days booking lead).",
    };
  }
  return {
    tier: "scheduled_convoy",
    tierLabel: "Scheduled Long-Haul Convoy (240–395 km)",
    leadTimeNote: "Best for 15+ acre estates or neighbouring smallholder co-op blocks (2–3 weeks lead).",
  };
}

export const COUNTY_LOGISTICS_PROFILES: CountyLogisticsProfile[] = COUNTY_PSEO_PAGES.map((c) => {
  const classified = classifyLogisticsTier(c.distanceFromKibweziKm);
  return {
    slug: c.slug,
    name: c.countyName,
    distanceFromKibweziKm: c.distanceFromKibweziKm,
    peakBloomMonths: c.peakBloomMonths,
    ...classified,
  };
});

export function resolveCountyProfile(raw?: string | null): CountyLogisticsProfile | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/\s+county$/i, "").replace(/['’]/g, "").replace(/\s+/g, "-");
  return (
    COUNTY_LOGISTICS_PROFILES.find(
      (c) =>
        c.slug === cleaned ||
        c.name.toLowerCase().replace(/\s+county$/i, "").replace(/['’]/g, "").replace(/\s+/g, "-") === cleaned
    ) || null
  );
}

export interface FiveDriverScopeRow {
  driver: string;
  detail: string;
  intensity: "Standard" | "Elevated" | "Custom";
}

export interface OrchardBloomPlanResult {
  crop: CropEstimatorProfile;
  acres: number;
  countyLabel: string;
  countyProfile: CountyLogisticsProfile | null;
  targetFPA: number;
  totalActiveFrames: number;
  hivesMin: number;
  hivesMax: number;
  hivesRangeLabel: string;
  strong16FrameHives: number;
  weak8FrameBoxes: number;
  standClusters: number;
  sprayPauseCutoffDate: string | null;
  bloomTimingLabel: string;
  monitoringTier: MonitoringTier;
  poolNeighbours: boolean;
  suggestNeighbourPool: boolean;
  fiveDriverScope: FiveDriverScopeRow[];
  scopeTier: string;
  whatsappPlanText: string;
}

export function formatBloomTimingLabel(
  timing: BloomTimingOption,
  specificDate?: string
): string {
  if (timing === "urgent_2_3_weeks") return "Within 2–3 Weeks (Urgent)";
  if (timing === "next_1_2_months") return "Next 1–2 Months";
  return specificDate ? `Target Date: ${specificDate}` : "Specific Date (TBD)";
}

export function computeSprayPauseDate(specificDate?: string, pauseDays = 10): string | null {
  if (!specificDate || !/^\d{4}-\d{2}-\d{2}$/.test(specificDate)) return null;
  const d = new Date(`${specificDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() - pauseDays);
  return d.toISOString().slice(0, 10);
}

export function calculateOrchardBloomPlan(input: {
  cropKey: string;
  acres: number;
  countySlugOrName?: string;
  customLocation?: string;
  denseOrchard?: boolean;
  bloomTiming?: BloomTimingOption;
  specificDate?: string;
  monitoringTier?: MonitoringTier;
  poolNeighbours?: boolean;
  referenceId?: string;
  growerName?: string;
}): OrchardBloomPlanResult | null {
  const crop = getCropProfile(input.cropKey);
  const acres = Number(input.acres);
  if (!crop || !Number.isFinite(acres) || acres <= 0) return null;

  const useDense = Boolean(input.denseOrchard && crop.denseMinHpa && crop.denseMaxHpa);
  const minRate = useDense ? crop.denseMinHpa! : crop.minHpa;
  const maxRate = useDense ? crop.denseMaxHpa! : crop.maxHpa;

  const totalActiveFrames = Math.max(4, Math.round(acres * crop.targetFPA));
  const hivesMin = minRate > 0 ? Math.max(1, Math.ceil(acres * minRate)) : 0;
  const hivesMax = maxRate > 0 ? Math.max(hivesMin, Math.ceil(acres * maxRate)) : 0;
  const strong16FrameHives = crop.key === "tomatoes" ? 0 : Math.max(1, Math.ceil(totalActiveFrames / 16));
  const weak8FrameBoxes = crop.key === "tomatoes" ? 0 : Math.max(2, Math.ceil(totalActiveFrames / 8));
  const standClusters = crop.key === "tomatoes" ? 1 : Math.max(1, Math.ceil(acres / 6));

  const countyProfile = resolveCountyProfile(input.countySlugOrName);
  const countyLabel =
    countyProfile?.name ||
    (input.customLocation?.trim() ? input.customLocation.trim() : input.countySlugOrName?.trim() || "Kenya");

  const bloomTiming = input.bloomTiming || "next_1_2_months";
  const bloomTimingLabel = formatBloomTimingLabel(bloomTiming, input.specificDate);
  const sprayPauseCutoffDate =
    bloomTiming === "specific_date" ? computeSprayPauseDate(input.specificDate, crop.sprayPauseDays) : null;
  const monitoringTier: MonitoringTier = input.monitoringTier || "standard";
  const poolNeighbours = Boolean(input.poolNeighbours);

  const suggestNeighbourPool =
    acres < 15 &&
    (!countyProfile || countyProfile.tier === "scheduled_convoy" || countyProfile.distanceFromKibweziKm > 180);

  const hivesRangeLabel =
    crop.key === "tomatoes"
      ? "Native Buzz + Greenhouse Microclimate Advisory"
      : hivesMin === hivesMax
        ? `${hivesMin} strong graded hive${hivesMin === 1 ? "" : "s"}`
        : `${hivesMin}–${hivesMax} strong graded hives`;

  const fiveDriverScope: FiveDriverScopeRow[] = [
    {
      driver: "1. Crop & Target FPA",
      detail: `${crop.shortLabel} · ${crop.targetFPA} FPA (~${totalActiveFrames.toLocaleString()} active frames)`,
      intensity: crop.targetFPA >= 28 ? "Elevated" : "Standard",
    },
    {
      driver: "2. Acreage & Stand Clusters",
      detail: `${acres} ac · ~${standClusters} shaded stand cluster${standClusters === 1 ? "" : "s"}`,
      intensity: acres >= 25 ? "Elevated" : "Standard",
    },
    {
      driver: "3. Bloom Window",
      detail: `${bloomTimingLabel} (${crop.bloomEntryWindow})`,
      intensity: bloomTiming === "urgent_2_3_weeks" ? "Elevated" : "Standard",
    },
    {
      driver: "4. Kibwezi Haul Corridor",
      detail: countyProfile
        ? `${countyProfile.name} (${countyProfile.distanceFromKibweziKm} km · ${countyProfile.tierLabel})`
        : `${countyLabel} (Custom haul routing from Kibwezi HQ)`,
      intensity:
        !countyProfile || countyProfile.tier === "scheduled_convoy"
          ? "Custom"
          : countyProfile.tier === "overnight_regional"
            ? "Elevated"
            : "Standard",
    },
    {
      driver: "5. Monitoring Tier",
      detail:
        monitoringTier === "iot_verified"
          ? "Sensor-Verified IoT (Apisense VitalSensor + PLIP load-cell where available; 21 live Makueni units)"
          : "Standard Graded Frame Checkups + 12h/2h WhatsApp Spray Guard",
      intensity: monitoringTier === "iot_verified" ? "Elevated" : "Standard",
    },
  ];

  const scopeTier =
    monitoringTier === "iot_verified" || acres >= 25 || countyProfile?.tier === "scheduled_convoy"
      ? "commercial_custom"
      : "standard_orchard";

  const lines = [
    `Hello BeeYield Kibwezi Agronomy Team,`,
    input.referenceId ? `Quote Ref: ${input.referenceId}` : null,
    input.growerName ? `Grower: ${input.growerName}` : null,
    `Crop: ${crop.label} (${acres} acres)`,
    `Location: ${countyLabel}`,
    `Plan: ${hivesRangeLabel} (${crop.targetFPA} FPA / ~${totalActiveFrames} active frames)`,
    `Bloom Window: ${bloomTimingLabel}`,
    `Monitoring: ${monitoringTier === "iot_verified" ? "Sensor-Verified IoT" : "Standard Graded Checkups"}`,
    poolNeighbours ? `Note: Open to pooling overnight convoy delivery with nearby farms in ${countyLabel}.` : null,
    `Please share a custom written pollination quote & availability.`,
  ].filter(Boolean);

  return {
    crop,
    acres,
    countyLabel,
    countyProfile,
    targetFPA: crop.targetFPA,
    totalActiveFrames,
    hivesMin,
    hivesMax,
    hivesRangeLabel,
    strong16FrameHives,
    weak8FrameBoxes,
    standClusters,
    sprayPauseCutoffDate,
    bloomTimingLabel,
    monitoringTier,
    poolNeighbours,
    suggestNeighbourPool,
    fiveDriverScope,
    scopeTier,
    whatsappPlanText: lines.join("\n"),
  };
}
