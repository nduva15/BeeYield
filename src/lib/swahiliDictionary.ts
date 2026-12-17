/**
 * BeeYield Master Kamusi ya Kiswahili Sanifu Translation Engine
 * =============================================================
 * Unifies all 6 modular Kamusi dictionaries covering every tool, modal,
 * chart, weather readout, diagnostic lab, pollination planner, and map
 * in the BeeYield Dashboard (~4,700+ exact phrases & ~700+ dynamic patterns).
 *
 * Uses authentic, standard Kamusi ya Kiswahili Sanifu (BAKITA/TUKI) vocabulary
 * (e.g., halijoto, unyevunyevu, shinikizo la angahewa, mbochi, chavua,
 * kiigaji, sega la asali, nta, gundi ya nyuki, ubao wa udhibiti) with zero
 * Sheng or awkward half-translated Swanglish.
 */

import type { SwahiliPatternRule } from "./swahili/types";
import { KAMUSI_CORE_OPS } from "./swahili/kamusiCoreOps";
import { KAMUSI_APIARIES_WEATHER_HIVES } from "./swahili/kamusiApiariesWeatherHives";
import { KAMUSI_OPERATIONS_LOGS } from "./swahili/kamusiOperationsLogs";
import { KAMUSI_DIAGNOSTICS_AI } from "./swahili/kamusiDiagnosticsAI";
import { KAMUSI_POLLINATION_YIELD } from "./swahili/kamusiPollinationYield";
import { KAMUSI_BLOOM_FLIGHT } from "./swahili/kamusiBloomFlight";

const BASE_SWAHILI_PHRASES: Record<string, string> = {
  // --- Core Navigation & Shared Labels ---
  "Dashboard Home": "Mwanzo — Ubao wa Udhibiti",
  "Home": "Mwanzo",
  "Overview": "Muhtasari",
  "Apiary Operations": "Usimamizi wa Mashamba ya Nyuki",
  "Apiaries & Hives": "Mashamba na Mizinga",
  "Apiaries & Live Weather": "Mashamba na Hali ya Hewa",
  "Apiaries": "Mashamba ya Nyuki",
  "Hives & Colonies": "Mizinga na Makundi ya Nyuki",
  "My Hives": "Mizinga Yangu",
  "Hives": "Mizinga",
  "Inspections & Diagnostics": "Ukaguzi na Uchunguzi",
  "Inspections": "Ukaguzi",
  "Harvest Logs & Verification": "Kumbukumbu za Mavuno na Uthibitisho",
  "Harvests": "Mavuno",
  "My Tasks & Schedules": "Kazi Zangu na Ratiba",
  "My Tasks": "Kazi Zangu",
  "Tasks": "Kazi",
  "Diagnostics AI": "Uchunguzi wa Akili Bandia",
  "Image Analysis": "Uchambuzi wa Picha (BeeVision)",
  "Sound Analysis": "Uchambuzi wa Sauti ya Mzinga",
  "BeeVision CV Lab": "Maabara ya Picha (BeeVision)",
  "Acoustic Monitor (BeeSound)": "Kipima Sauti cha Mzinga",
  "Acoustic Monitor": "Kipima Sauti cha Mzinga",
  "Varroa Tracker & Sim": "Kiigaji cha Kupe wa Varroa",
  "Varroa Simulator": "Kiigaji cha Kupe wa Varroa",
  "Hive Health Scorecard": "Alama za Afya ya Mzinga",
  "Sensor Alerts": "Tahadhari za Vihisi",
  "Yield & Pollination": "Mavuno na Uchavushaji",
  "Pollination & Yield": "Uchavushaji na Mavuno",
  "Pollination Planner": "Mpango wa Uchavushaji",
  "Precision Pollination Grid": "Ramani ya Uchavushaji Sahihi",
  "Pollination Calcs": "Mahesabu ya Uchavushaji",
  "Harvest & Yield Projection": "Makadirio ya Mavuno na Asali",
  "Honey Yield Projection": "Makadirio ya Mavuno ya Asali",
  "Pollination Data & Charts": "Takwimu na Michoro ya Uchavushaji",
  "Performance Optimizer (HPA)": "Kiboreshaji cha Mizinga kwa Ekari",
  "Pollination Audit Reports": "Ripoti za Ukaguzi wa Uchavushaji",
  "Bloom & Flight": "Maua na Kuruka kwa Nyuki",
  "Hive Placement Map": "Ramani ya Uwekaji wa Mizinga",
  "Forage Zones & Floral Resources": "Maeneo ya Malisho, Mbochi na Chavua",
  "Forage Zones": "Maeneo ya Malisho",
  "Flight Map (Live Aerial Range)": "Ramani ya Kuruka kwa Nyuki",
  "Flight Map & Activity Hub": "Ramani ya Kuruka na Shughuli za Nyuki",
  "Flight Map": "Ramani ya Kuruka",
  "Bloom Phenology": "Hatua za Kuchanua kwa Maua",
  "Weather & Agri-Forecast": "Hali ya Hewa na Utabiri wa Kilimo",
  "Business & System": "Biashara na Mfumo",
  "Reports & Exports": "Ripoti na Upakuaji",
  "Labels & QR Codes": "Lebo na Misimbo ya QR",
  "Integrations": "Viunganishi",
  "Support & Tickets": "Msaada wa Kiufundi na Maombi",
  "Support": "Msaada wa Kiufundi",
  "Settings — Control Center": "Mipangilio — Kituo cha Udhibiti",
  "Settings": "Mipangilio",
  "Ceba AI": "Msaidizi wa Ceba AI",

  // --- Common Actions & States ---
  "New Record": "Rekodi Mpya",
  "Quick jump...": "Tafuta haraka...",
  "AI Ready": "Mfumo Tayari",
  "AI ONNX Live": "Akili Bandia Hai",
  "Offline": "Bila Mtandao",
  "Online": "Mtandaoni",
  "Sign in": "Ingia",
  "Back home": "Rudi Mwanzo",
  "Log out": "Ondoka",
  "Logout": "Ondoka",
  "Save": "Hifadhi",
  "Save Changes": "Hifadhi Mabadiliko",
  "Cancel": "Ghairi",
  "Close": "Funga",
  "Delete": "Futa",
  "Edit": "Hariri",
  "Add": "Ongeza",
  "Remove": "Ondoa",
  "Export": "Pakua",
  "Export CSV": "Pakua CSV",
  "Export PDF": "Pakua PDF",
  "Download": "Pakua",
  "Print": "Chapisha",
  "Refresh": "Onyesha Upya",
  "Retry": "Jaribu Tena",
  "Try Again": "Jaribu Tena",
  "Loading...": "Inapakia...",
  "Language": "Lugha",
  "Profile": "Wasifu",
  "Notifications": "Taarifa",
  "All Apiaries": "Mashamba Yote",
  "All Hives": "Mizinga Yote",
};

/**
 * Merged master Kamusi phrase table across all 6 domain modules.
 * Domain modules override base defaults where more specific context exists.
 */
export const EXACT_SWAHILI_PHRASES: Record<string, string> = {
  ...BASE_SWAHILI_PHRASES,
  ...KAMUSI_BLOOM_FLIGHT.phrases,
  ...KAMUSI_POLLINATION_YIELD.phrases,
  ...KAMUSI_DIAGNOSTICS_AI.phrases,
  ...KAMUSI_OPERATIONS_LOGS.phrases,
  ...KAMUSI_APIARIES_WEATHER_HIVES.phrases,
  ...KAMUSI_CORE_OPS.phrases,
};

const BASE_PATTERNS: SwahiliPatternRule[] = [
  { regex: /^Highest Mite Level \((\d+)d\)$/i, replace: (m) => `Kiwango cha Juu cha Kupe (Siku ${m[1]})` },
  { regex: /^Needs treatment by Day (\d+)$/i, replace: (m) => `Inahitaji tiba kufikia Siku ya ${m[1]}` },
  { regex: /^At Risk \(Day (\d+)\)$/i, replace: (m) => `Hatarini (Siku ya ${m[1]})` },
  { regex: /^Treatments \((\d+)\)$/i, replace: (m) => `Tiba (${m[1]})` },
  { regex: /^How to Fix \((\d+)\)$/i, replace: (m) => `Jinsi ya Kurekebisha (${m[1]})` },
  { regex: /^Urgent Field Actions \((\d+)\)$/i, replace: (m) => `Hatua za Haraka Shambani (${m[1]})` },
  { regex: /^Hive Drop Spots \((\d+)\)$/i, replace: (m) => `Vituo vya Mizinga (${m[1]})` },
  { regex: /^All Hives \((\d+)\)$/i, replace: (m) => `Mizinga Yote (${m[1]})` },
  { regex: /^Pad #(\d+) · (\d+) hives$/i, replace: (m) => `Kituo #${m[1]} · Mizinga ${m[2]}` },
  { regex: /^Pad #(\d+)$/i, replace: (m) => `Kituo #${m[1]}` },
  { regex: /^(\d+) live hives$/i, replace: (m) => `Mizinga ${m[1]} hai` },
  { regex: /^(\d+) hives$/i, replace: (m) => `Mizinga ${m[1]}` },
  { regex: /^Target (.+)$/i, replace: (m) => `Lengo: ${m[1]}` },
  { regex: /^At risk: (.+)$/i, replace: (m) => `Hatarini: ${m[1]}` },
  { regex: /^\+([\d.]+)% from bees$/i, replace: (m) => `+${m[1]}% kutokana na nyuki` },
  { regex: /^\+([\d,]+) kg you can still gain$/i, replace: (m) => `+${m[1]} kg zaidi unazoweza kuvuna` },
];

const ALL_DYNAMIC_PATTERNS: SwahiliPatternRule[] = [
  ...KAMUSI_CORE_OPS.patterns,
  ...KAMUSI_APIARIES_WEATHER_HIVES.patterns,
  ...KAMUSI_OPERATIONS_LOGS.patterns,
  ...KAMUSI_DIAGNOSTICS_AI.patterns,
  ...KAMUSI_POLLINATION_YIELD.patterns,
  ...KAMUSI_BLOOM_FLIGHT.patterns,
  ...BASE_PATTERNS,
];

// Fast O(1) normalized lookup tables (exact whitespace-collapsed & lowercase)
const NORMALIZED_EXACT_MAP = new Map<string, string>();
const LOWERCASE_EXACT_MAP = new Map<string, string>();

for (const [en, sw] of Object.entries(EXACT_SWAHILI_PHRASES)) {
  const norm = en.trim().replace(/\s+/g, " ");
  if (!norm) continue;
  NORMALIZED_EXACT_MAP.set(norm, sw);
  const lower = norm.toLowerCase();
  if (!LOWERCASE_EXACT_MAP.has(lower)) {
    LOWERCASE_EXACT_MAP.set(lower, sw);
  }
}

// Comprehensive Kamusi ya Kiswahili Sanifu sub-phrase & lexicon fallback
const SUBPHRASE_SWAHILI: Array<[RegExp, string]> = [
  [/\bBeeYield Dashboard\b/g, "Ubao wa Udhibiti wa BeeYield"],
  [/\bHoney bees?\b/gi, "nyuki wa asali"],
  [/\bQueen bee\b/gi, "malkia wa nyuki"],
  [/\bWorker bees?\b/gi, "nyuki wafanyakazi"],
  [/\bDrone bees?\b/gi, "nyuki madume"],
  [/\bCapped brood\b/gi, "kizazi kilichofunikwa kwa nta"],
  [/\bSealed brood\b/gi, "kizazi kilichofunikwa kwa nta"],
  [/\bOpen brood\b/gi, "kizazi wazi"],
  [/\bHoneycomb\b/gi, "sega la asali"],
  [/\bBeeswax\b/gi, "nta ya nyuki"],
  [/\bPropolis\b/gi, "gundi ya nyuki"],
  [/\bRelative humidity\b/gi, "unyevunyevu wa hewa"],
  [/\bBarometric pressure\b/gi, "shinikizo la angahewa"],
  [/\bWind speed\b/gi, "kasi ya upepo"],
  [/\bFruit set\b/gi, "kushika kwa matunda"],
  [/\bYield lift\b/gi, "ongezeko la mavuno"],
  [/\bAction plan\b/gi, "mpango wa utekelezaji"],
  [/\bNo data\b/gi, "Hakuna takwimu"],
  [/\bView all\b/gi, "Tazama zote"],
  [/\bShow all\b/gi, "Onyesha zote"],
  [/\bLearn more\b/gi, "Jifunze zaidi"],
  [/\bExport PDF\b/gi, "Pakua PDF"],
  [/\bExport CSV\b/gi, "Pakua CSV"],
  [/\bPollination\b/g, "Uchavushaji"],
  [/\bpollination\b/g, "uchavushaji"],
  [/\bPollinators?\b/g, "Wachavushaji"],
  [/\bpollinators?\b/g, "wachavushaji"],
  [/\bPollen\b/g, "Chavua"],
  [/\bpollen\b/g, "chavua"],
  [/\bNectar\b/g, "Mbochi"],
  [/\bnectar\b/g, "mbochi"],
  [/\bHarvests?\b/g, "Mavuno"],
  [/\bharvests?\b/g, "mavuno"],
  [/\bYield\b/g, "Mavuno"],
  [/\byield\b/g, "mavuno"],
  [/\bHoney\b/g, "Asali"],
  [/\bhoney\b/g, "asali"],
  [/\bColonies\b/g, "Makundi ya nyuki"],
  [/\bcolonies\b/g, "makundi ya nyuki"],
  [/\bColony\b/g, "Kundi la nyuki"],
  [/\bcolony\b/g, "kundi la nyuki"],
  [/\bHives\b/g, "Mizinga"],
  [/\bhives\b/g, "mizinga"],
  [/\bHive\b/g, "Mzinga"],
  [/\bhive\b/g, "mzinga"],
  [/\bApiaries\b/g, "Mashamba ya nyuki"],
  [/\bapiaries\b/g, "mashamba ya nyuki"],
  [/\bApiary\b/g, "Shamba la nyuki"],
  [/\bapiary\b/g, "shamba la nyuki"],
  [/\bQueen\b/g, "Malkia"],
  [/\bqueen\b/g, "malkia"],
  [/\bBrood\b/g, "Kizazi"],
  [/\bbrood\b/g, "kizazi"],
  [/\bFrames\b/g, "Masega"],
  [/\bframes\b/g, "masega"],
  [/\bFrame\b/g, "Sega"],
  [/\bframe\b/g, "sega"],
  [/\bMites?\b/g, "Kupe"],
  [/\bmites?\b/g, "kupe"],
  [/\bSwarming\b/g, "Kuhama kwa kundi"],
  [/\bswarming\b/g, "kuhama kwa kundi"],
  [/\bAbsconding\b/g, "Kutoroka kwa kundi"],
  [/\babsconding\b/g, "kutoroka kwa kundi"],
  [/\bWeather\b/g, "Hali ya hewa"],
  [/\bweather\b/g, "hali ya hewa"],
  [/\bTemperature\b/g, "Halijoto"],
  [/\btemperature\b/g, "halijoto"],
  [/\bHumidity\b/g, "Unyevunyevu"],
  [/\bhumidity\b/g, "unyevunyevu"],
  [/\bPressure\b/g, "Shinikizo"],
  [/\bpressure\b/g, "shinikizo"],
  [/\bWind\b/g, "Upepo"],
  [/\bwind\b/g, "upepo"],
  [/\bRain\b/g, "Mvua"],
  [/\brain\b/g, "mvua"],
  [/\bFlowers\b/g, "Maua"],
  [/\bflowers\b/g, "maua"],
  [/\bFlower\b/g, "Ua"],
  [/\bflower\b/g, "ua"],
  [/\bBloom\b/g, "Kuchanua"],
  [/\bbloom\b/g, "kuchanua"],
  [/\bForage\b/g, "Malisho"],
  [/\bforage\b/g, "malisho"],
  [/\bForaging\b/g, "Kutafuta mbochi"],
  [/\bforaging\b/g, "kutafuta mbochi"],
  [/\bOrchard\b/g, "Shamba la miti ya matunda"],
  [/\borchard\b/g, "shamba la matunda"],
  [/\bField\b/g, "Shamba"],
  [/\bfield\b/g, "shamba"],
  [/\bCrops\b/g, "Mazao"],
  [/\bcrops\b/g, "mazao"],
  [/\bCrop\b/g, "Zao"],
  [/\bcrop\b/g, "zao"],
  [/\bForecast\b/g, "Utabiri"],
  [/\bforecast\b/g, "utabiri"],
  [/\bAlerts?\b/g, "Tahadhari"],
  [/\balerts?\b/g, "tahadhari"],
  [/\bInspections?\b/g, "Ukaguzi"],
  [/\binspections?\b/g, "ukaguzi"],
  [/\bReports?\b/g, "Ripoti"],
  [/\breports?\b/g, "ripoti"],
  [/\bSettings\b/g, "Mipangilio"],
  [/\bSearch\b/g, "Tafuta"],
  [/\bFilter\b/g, "Chuja"],
  [/\bStatus\b/g, "Hali"],
  [/\bActive\b/g, "Inafanya kazi"],
  [/\bHealthy\b/g, "Afya njema"],
  [/\bWarning\b/g, "Tahadhari"],
  [/\bCritical\b/g, "Hatari kuu"],
  [/\bOptimal\b/g, "Bora zaidi"],
  [/\bStrong\b/g, "Imara"],
  [/\bWeak\b/g, "Dhaifu"],
  [/\bToday\b/g, "Leo"],
  [/\bYesterday\b/g, "Jana"],
  [/\bTomorrow\b/g, "Kesho"],
  [/\bDays?\b/g, "Siku"],
  [/\bHours?\b/g, "Saa"],
  [/\bMinutes?\b/g, "Dakika"],
  [/\bWeight\b/g, "Uzito"],
  [/\bBattery\b/g, "Betri"],
  [/\bSensors\b/g, "Vihisi"],
  [/\bSensor\b/g, "Kihisi"],
  [/\bDevices\b/g, "Vifaa"],
  [/\bDevice\b/g, "Kifaa"],
  [/\bLocation\b/g, "Mahali"],
  [/\bNotes\b/g, "Maelezo"],
  [/\bSummary\b/g, "Muhtasari"],
  [/\bCompare\b/g, "Linganisha"],
  [/\bCalculate\b/g, "Kokotoa"],
  [/\bRecommended\b/g, "Inayopendekezwa"],
  [/\bUpload\b/g, "Pakia"],
  [/\bDownload\b/g, "Pakua"],
  [/\bJanuary\b/g, "Januari"],
  [/\bFebruary\b/g, "Februari"],
  [/\bMarch\b/g, "Machi"],
  [/\bApril\b/g, "Aprili"],
  [/\bMay\b/g, "Mei"],
  [/\bJune\b/g, "Juni"],
  [/\bJuly\b/g, "Julai"],
  [/\bAugust\b/g, "Agosti"],
  [/\bSeptember\b/g, "Septemba"],
  [/\bOctober\b/g, "Oktoba"],
  [/\bNovember\b/g, "Novemba"],
  [/\bDecember\b/g, "Desemba"],
];

// Memoization cache for instant repeat DOM passes (bounded to 8,000 entries)
const TRANSLATION_CACHE = new Map<string, string>();
const MAX_CACHE_SIZE = 8000;

function lookupExact(normalized: string): string | undefined {
  const exact = NORMALIZED_EXACT_MAP.get(normalized);
  if (exact) return exact;

  const lower = LOWERCASE_EXACT_MAP.get(normalized.toLowerCase());
  if (lower) return lower;

  // Strip trailing colon/punctuation (e.g., "Temperature:" -> "Halijoto:")
  const punctMatch = normalized.match(/^(.+?)([:!?…])$/);
  if (punctMatch) {
    const base = punctMatch[1].trim();
    const punct = punctMatch[2];
    const baseHit = NORMALIZED_EXACT_MAP.get(base) ?? LOWERCASE_EXACT_MAP.get(base.toLowerCase());
    if (baseHit) {
      return baseHit.endsWith(punct) ? baseHit : `${baseHit}${punct}`;
    }
  }
  return undefined;
}

/**
 * Translates any BeeYield Dashboard UI string into pure Kamusi ya Kiswahili Sanifu.
 * Preserves pure numbers, units, emails, URLs, and GPS coordinates untouched.
 */
export function translateToSwahili(input: string): string {
  if (!input) return input;
  const trimmed = input.trim();
  if (!trimmed) return input;

  // Skip pure numbers, currencies, coordinates, emails, URLs, or single punctuation
  if (
    /^[\d.,+\-%°$€£/:\s()–—·×•|]+$/.test(trimmed) ||
    trimmed.includes("@") ||
    trimmed.startsWith("http") ||
    /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(trimmed)
  ) {
    return input;
  }

  const cached = TRANSLATION_CACHE.get(trimmed);
  if (cached !== undefined) {
    return cached === trimmed ? input : input.replace(trimmed, cached);
  }

  const normalized = trimmed.replace(/\s+/g, " ");
  let result: string | undefined = lookupExact(normalized);

  // 2. Dynamic Kamusi pattern templates across all 6 domain modules
  if (result === undefined) {
    for (const rule of ALL_DYNAMIC_PATTERNS) {
      try {
        const m = normalized.match(rule.regex);
        if (m) {
          result = rule.replace(m);
          break;
        }
      } catch {
        // Ignore malformed runtime match edge cases safely
      }
    }
  }

  // 3. Fallback Kamusi ya Kiswahili Sanifu sub-phrase & lexicon
  if (result === undefined) {
    let out = normalized;
    let changed = false;
    for (const [rx, sw] of SUBPHRASE_SWAHILI) {
      if (rx.test(out)) {
        out = out.replace(rx, sw);
        changed = true;
      }
    }
    result = changed ? out : trimmed;
  }

  if (TRANSLATION_CACHE.size >= MAX_CACHE_SIZE) {
    TRANSLATION_CACHE.clear();
  }
  TRANSLATION_CACHE.set(trimmed, result);

  return result === trimmed ? input : input.replace(trimmed, result);
}

/** Diagnostic stats helper for QA / verification */
export const SWAHILI_KAMUSI_STATS = {
  exactPhraseCount: NORMALIZED_EXACT_MAP.size,
  dynamicPatternCount: ALL_DYNAMIC_PATTERNS.length,
  subphraseRuleCount: SUBPHRASE_SWAHILI.length,
};
