/**
 * Maps Ceba AI responses & daily notifications to contextual one-click BeeYield Tool Pages.
 */

export type CebaToolId =
  | "bloom-phenology"
  | "forage-zones"
  | "pollination-planning"
  | "pollination-calcs"
  | "precision-drilldown"
  | "harvests"
  | "sound-analysis"
  | "photo-triage"
  | "hive-health"
  | "varroa-sim"
  | "flight-tracker"
  | "apiaries"
  | "inspections"
  | "alerts";

export interface CebaToolSuggestion {
  id: CebaToolId;
  dashboardTab: string;
  label: string;
  shortHint: string;
}

export const TOOL_CATALOG: Record<CebaToolId, CebaToolSuggestion> = {
  "bloom-phenology": {
    id: "bloom-phenology",
    dashboardTab: "bloom-phenology",
    label: "Bloom Phenology",
    shortHint: "Track BBCH stages, GDD & regional bloom windows",
  },
  "forage-zones": {
    id: "forage-zones",
    dashboardTab: "forage-zones",
    label: "Forage Zones",
    shortHint: "Manage your apiary flora, radii & bloom density",
  },
  "pollination-planning": {
    id: "pollination-planning",
    dashboardTab: "pollination-engine",
    label: "Pollination Planner",
    shortHint: "Calculate hives/acre, stocking gaps & yield lift",
  },
  "pollination-calcs": {
    id: "pollination-calcs",
    dashboardTab: "pollination-calcs",
    label: "Pollination Calcs",
    shortHint: "Run Klein/Garibaldi ROI & cluster spacing math",
  },
  "precision-drilldown": {
    id: "precision-drilldown",
    dashboardTab: "precision-drilldown",
    label: "Precision Grid",
    shortHint: "Inspect spatial visitation & field coverage",
  },
  harvests: {
    id: "harvests",
    dashboardTab: "harvests",
    label: "Harvests & Batches",
    shortHint: "Log honey yield, refractometer moisture & QR batches",
  },
  "sound-analysis": {
    id: "sound-analysis",
    dashboardTab: "sound-analysis",
    label: "Sound Analysis",
    shortHint: "Scan hive acoustics for swarming, piping & stress",
  },
  "photo-triage": {
    id: "photo-triage",
    dashboardTab: "beevision-lab",
    label: "Image Analysis",
    shortHint: "Upload comb photo for FrameSense dots & Varroa scan",
  },
  "hive-health": {
    id: "hive-health",
    dashboardTab: "hive-health",
    label: "Hive Health & IoT",
    shortHint: "Inspect live brood temp, humidity, pressure & weight",
  },
  "varroa-sim": {
    id: "varroa-sim",
    dashboardTab: "varroa-simulator",
    label: "Varroa Simulator",
    shortHint: "Model mite growth & honey-flow-safe IPM timing",
  },
  "flight-tracker": {
    id: "flight-tracker",
    dashboardTab: "flight-map",
    label: "Flight & Weather",
    shortHint: "Check foraging hours, wind, rain & barometric drops",
  },
  apiaries: {
    id: "apiaries",
    dashboardTab: "places",
    label: "My Apiaries",
    shortHint: "Manage apiary GPS coordinates, stands & flora",
  },
  inspections: {
    id: "inspections",
    dashboardTab: "inspections",
    label: "Log Inspection",
    shortHint: "Record brood solidity, queen cells & food arc",
  },
  alerts: {
    id: "alerts",
    dashboardTab: "sensor-alerts",
    label: "Daily Briefings & Alerts",
    shortHint: "Review daily bloom, weather & anomaly notifications",
  },
};

const RULES: Array<{ keywords: string[]; tools: CebaToolId[] }> = [
  {
    keywords: [
      "bloom", "phenology", "bbch", "gdd", "flowering", "acacia", "miombo", "croton",
      "grevillea", "schefflera", "fynbos", "kalenda", "masika", "vuli", "brix", "nectar flow",
    ],
    tools: ["bloom-phenology", "forage-zones", "pollination-planning"],
  },
  {
    keywords: [
      "forage", "flora", "melliferous", "florage", "calliandra", "prosopis", "sunflower",
      "eucalyptus", "dearth", "kiangazi", "carrying capacity",
    ],
    tools: ["forage-zones", "bloom-phenology", "apiaries"],
  },
  {
    keywords: [
      "pollination", "hives per acre", "hives/acre", "hives/ha", "stocking", "avocado",
      "macadamia", "mango", "coffee", "watermelon", "cucurbit", "ippm", "spray", "pesticide",
      "yield lift", "meliponula", "stingless",
    ],
    tools: ["pollination-planning", "bloom-phenology", "pollination-calcs"],
  },
  {
    keywords: [
      "harvest", "moisture", "refractometer", "capping", "75%", "85%", "kebs", "eas 36",
      "hmf", "diastase", "fermentation", "extraction", "batch", "50/50", "super",
    ],
    tools: ["harvests", "hive-health", "forage-zones"],
  },
  {
    keywords: [
      "varroa", "mite", "dwv", "foulbrood", "afb", "efb", "chalkbrood", "brood solidity",
      "comb photo", "framesense", "beevision", "alcohol wash", "oxalic", "formic",
    ],
    tools: ["photo-triage", "varroa-sim", "inspections"],
  },
  {
    keywords: [
      "sound", "acoustic", "hz", "piping", "swarm", "500", "queenless", "roaring", "ferrari",
    ],
    tools: ["sound-analysis", "hive-health", "alerts"],
  },
  {
    keywords: [
      "pressure", "barometric", "storm rush", "weather", "wind", "rain", "flight viability",
      "foraging hours", "ambient",
    ],
    tools: ["flight-tracker", "alerts", "apiaries"],
  },
  {
    keywords: [
      "anomaly", "anomalies", "sensor", "iot", "apisense", "wcraw", "weight drop",
      "brood temp", "humidity", "battery", "delta",
    ],
    tools: ["hive-health", "alerts", "inspections"],
  },
];

export function recommendCebaTools(content: string, maxTools = 4): CebaToolSuggestion[] {
  const lower = (content || "").toLowerCase();
  if (!lower) return [];

  const scores = new Map<CebaToolId, number>();
  for (const rule of RULES) {
    let hits = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) hits += 1;
    }
    if (hits > 0) {
      rule.tools.forEach((toolId, idx) => {
        const weight = hits * (3 - idx);
        scores.set(toolId, (scores.get(toolId) || 0) + weight);
      });
    }
  }

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTools)
    .map(([id]) => TOOL_CATALOG[id]);
}

export function getCebaToolById(id: CebaToolId): CebaToolSuggestion {
  return TOOL_CATALOG[id];
}
