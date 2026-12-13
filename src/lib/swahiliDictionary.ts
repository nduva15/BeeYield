/**
 * BeeYield Pure Kiswahili (East African / Kenyan Apiculture) Translation Engine
 * =============================================================================
 * Covers every navigation item, dashboard tool, KPI card, form label, button,
 * chart title, weather/pollination/Varroa term, and dynamic numeric template
 * across all 33 BeeYield Dashboard pages.
 */

export const EXACT_SWAHILI_PHRASES: Record<string, string> = {
  // --- Core Navigation & Groups ---
  "Dashboard Home": "Mwanzo wa Dashibodi",
  "Home": "Mwanzo",
  "Overview": "Muhtasari",
  "Apiary Operations": "Usimamizi wa Mashamba ya Nyuki",
  "Apiaries & Hives": "Mashamba & Mizinga",
  "Apiaries & Live Weather": "Mashamba & Hali ya Hewa",
  "Apiaries": "Mashamba ya Nyuki",
  "Hives & Colonies": "Mizinga & Makundi ya Nyuki",
  "My Hives": "Mizinga Yangu",
  "Hives": "Mizinga",
  "Inspections & Diagnostics": "Ukaguzi & Uchunguzi",
  "Inspections": "Ukaguzi",
  "Harvest Logs & Verification": "Rekodi za Mavuno & Uthibitisho",
  "Harvests": "Mavuno",
  "My Tasks & Schedules": "Kazi Zangu & Ratiba",
  "My Tasks": "Kazi Zangu",
  "Tasks": "Kazi",
  "Diagnostics AI": "Uchunguzi wa AI",
  "BeeVision CV Lab": "Maabara ya Picha (BeeVision)",
  "Acoustic Monitor (BeeSound)": "Kipimo cha Sauti (BeeSound)",
  "Acoustic Monitor": "Kipimo cha Sauti",
  "Varroa Tracker & Sim": "Utabiri wa Kupe wa Varroa",
  "Varroa Simulator": "Kisimulizi cha Kupe wa Varroa",
  "Varroa Mite & Hive Health Forecast": "Utabiri wa Kupe wa Varroa na Afya ya Mzinga",
  "Hive Health Scorecard": "Alama za Afya ya Mzinga",
  "Sensor Alerts": "Arifa za Vihisi",
  "Yield & Pollination": "Mavuno & Uchavushaji",
  "Pollination & Yield": "Uchavushaji & Mavuno",
  "Pollination Planner": "Mpango wa Uchavushaji",
  "Pollination Planning": "Kupanga Uchavushaji",
  "Precision Pollination Grid": "Ramani ya Uchavushaji Sahihi",
  "Precision Pollination Spatial Drilldown": "Uchambuzi wa Kina wa Uchavushaji",
  "Precision Pollination Drilldown": "Uchambuzi wa Uchavushaji",
  "Calculator Hub": "Kituo cha Vikokotoo",
  "Beeyield Calculators": "Vikokotoo vya BeeYield",
  "Pollination & Yield Science": "Sayansi ya Uchavushaji na Mavuno",
  "Pollination Calcs": "Mahesabu ya Uchavushaji",
  "Honey Yield Projection": "Makadirio ya Mavuno ya Asali",
  "Pollination Data & Charts": "Data na Chati za Uchavushaji",
  "Pollination Data & Analytics": "Data na Uchambuzi wa Uchavushaji",
  "Stocking Density Lookup (PSI)": "Kiwango cha Mizinga kwa Shamba",
  "Stocking Density Lookup": "Kiwango cha Mizinga kwa Shamba",
  "Performance Optimizer (HPA)": "Kiboreshaji cha Mizinga kwa Ekari",
  "Pollination Audit Reports": "Ripoti za Uchavushaji",
  "Pollination Reports": "Ripoti za Uchavushaji",
  "Pollination Report": "Ripoti ya Uchavushaji",
  "Farm Pollination Report": "Ripoti ya Uchavushaji wa Shamba",
  "Bloom & Flight": "Maua & Kuruka kwa Nyuki",
  "Hive Placement Map": "Ramani ya Kuweka Mizinga",
  "Forage Zones & Floral Resources": "Maeneo ya Malisho na Maua",
  "Forage Zones": "Maeneo ya Malisho",
  "Flight Map (Live Aerial Range)": "Ramani ya Kuruka kwa Nyuki",
  "Flight Map & Activity Hub": "Ramani ya Kuruka & Shughuli za Nyuki",
  "Flight Map": "Ramani ya Kuruka",
  "Bloom Phenology": "Hatua za Kuchanua Maua",
  "Activity Counter (IoT Synced)": "Kihesabu cha Shughuli za Nyuki",
  "Activity Counter": "Kihesabu cha Nyuki",
  "Bee Activity Forecaster": "Utabiri wa Shughuli za Nyuki",
  "Activity Forecast": "Utabiri wa Nyuki",
  "Business & System": "Biashara & Mfumo",
  "Reports & Exports": "Ripoti & Kupakua",
  "Labels & QR Codes": "Lebo & Namba za QR",
  "Integrations (Shopify, QuickBooks, eTIMS)": "Viunganishi (Shopify, QuickBooks, eTIMS)",
  "Integrations": "Viunganishi",
  "Support & Tickets": "Msaada & Tiketi",
  "Support": "Msaada",
  "Contact Support": "Wasiliana na Msaada",
  "Settings — Control Center": "Mipangilio — Kituo cha Udhibiti",
  "Settings": "Mipangilio",
  "Ceba AI": "Ceba AI",

  // --- Header, Auth, Common Buttons & Actions ---
  "New Record": "Rekodi Mpya",
  "Quick jump...": "Tafuta haraka...",
  "AI Ready": "AI Tayari",
  "Sign in to continue": "Ingia ili kuendelea",
  "You need an account to access the BeeYield Dashboard.": "Unahitaji akaunti ili kufungua Dashibodi ya BeeYield.",
  "Sign in": "Ingia",
  "Back home": "Rudi Mwanzo",
  "Log out": "Toka",
  "Logout": "Toka",
  "Save": "Hifadhi",
  "Save Run": "Hifadhi Jaribio",
  "Save run": "Hifadhi jaribio",
  "Save Changes": "Hifadhi Mabadiliko",
  "Cancel": "Ghairi",
  "Close": "Funga",
  "Delete": "Futa",
  "Edit": "Hariri",
  "Edit Inputs": "Hariri Taarifa",
  "Hide Inputs": "Ficha Taarifa",
  "Add": "Ongeza",
  "Remove": "Ondoa",
  "Export": "Pakua",
  "Export CSV": "Pakua CSV",
  "Download": "Pakua",
  "Print": "Chapisha",
  "Refresh": "Onyesha Upya",
  "Retry": "Jaribu Tena",
  "Try Again": "Jaribu Tena",
  "Reload Page": "Pakia Upya Ukurasa",
  "Loading...": "Inapakia...",
  "Loading tool workspace...": "Inapakia kifaa...",
  "Something went wrong": "Hitilafu imetokea",
  "Live Weather": "Hali ya Hewa Sasa",
  "Ask Ceba": "Uliza Ceba",
  "Ask Ceba AI": "Uliza Ceba AI",
  "Report": "Ripoti",
  "Bloom": "Maua",
  "Drill-Down": "Uchambuzi",
  "Calcs": "Mahesabu",
  "Hive Map": "Ramani ya Mizinga",
  "From Apiary": "Kutoka Shambani",
  "External Field": "Shamba Lingine",
  "External Field Mode": "Hali ya Shamba Lingine",
  "MOA View": "Mwonekano wa MOA",
  "MOA Run Comparison": "Ulinganisho wa Majaribio (MOA)",
  "Feeding": "Kulisha Nyuki",
  "Equipment & sizing": "Vifaa & Vipimo",
  "Economics & ROI": "Uchumi & Faida",
  "Quizzes & decisions": "Maswali & Maamuzi",

  // --- Pollination & Crop Yield Plain-Language Labels ---
  "Harvest & Quality": "Mavuno & Ubora",
  "Weather & Bees": "Hali ya Hewa & Nyuki",
  "How to Fix": "Jinsi ya Kurekebisha",
  "Flower temp": "Joto la maua",
  "Air dryness": "Ukavu wa hewa",
  "Nectar flow": "Mtiririko wa nekta",
  "Storm shift": "Mabadiliko ya dhoruba",
  "Bee distance": "Umbali wa nyuki",
  "Bloom timing": "Wakati wa maua",
  "Temperature": "Joto",
  "Air Humidity": "Unyevu wa Hewa",
  "Humidity (VPD)": "Unyevu wa Hewa",
  "Barometric Pressure": "Shinikizo la Hewa",
  "3-Hour Pressure Trend": "Mwelekeo wa Shinikizo (Saa 3)",
  "Storm / Pressure Drop": "Dhoruba / Kushuka kwa Shinikizo",
  "Wind Speed": "Kasi ya Upepo",
  "Forage Flight Reach": "Umbali wa Kutafuta Chakula",
  "Distance From Hives": "Umbali Kutoka kwa Mizinga",
  "On target": "Kiko sawa",
  "Expected Harvest": "Mavuno Yanayotarajiwa",
  "Active Bee Hours / Day": "Saa za Kazi za Nyuki / Siku",
  "Pollination Score": "Alama ya Uchavushaji",
  "Bloom & Bee Match": "Uwiano wa Maua na Nyuki",
  "Bloom & Bee Timing Match": "Uwiano wa Wakati wa Maua na Nyuki",
  "Summary & Actions": "Muhtasari & Hatua",
  "Weather & Harvest": "Hali ya Hewa & Mavuno",
  "Crop Guides": "Mwongozo wa Mazao",
  "Verification Certificate": "Cheti cha Uthibitisho",
  "Seasonal Bee-Hours": "Saa za Nyuki kwa Msimu",
  "Colony Grade": "Daraja la Kundi la Nyuki",
  "Bloom Window": "Muda wa Kuchanua Maua",
  "Packout Effect": "Athari kwa Ubora wa Mazao",
  "Urgent Field Actions": "Hatua za Haraka Shambani",
  "Fix to protect harvest": "Rekebisha ili kulinda mavuno",
  "Everything is on track — bee activity, hive strength, coverage, and bloom timing look great.":
    "Kila kitu kiko sawa — shughuli za nyuki, nguvu ya mizinga, eneo la kazi, na wakati wa maua ni bora.",
  "How to Boost Your Harvest": "Jinsi ya Kuongeza Mavuno Yako",
  "Sorted by highest extra income": "Imepangwa kuanzia mapato ya juu zaidi",
  "Coverage": "Eneo Lililofikiwa",
  "Cold Spots": "Maeneo Yasiyofikiwa",
  "Decay λ_eff": "Umbali Bora wa Nyuki",
  "Published Crop Benchmarks": "Viwango vya Utafiti wa Mazao",
  "Tap any crop to switch audit": "Bonyeza zao lolote kubadili ripoti",
  "Crop": "Zao",
  "Bloom stage": "Hatua ya maua",
  "Area (ha)": "Ukubwa (hekta)",
  "Frames / hive": "Fremu / mzinga",
  "Temp (°C)": "Joto (°C)",
  "Yield Lift": "Ongezeko la Mavuno",
  "Harvest Boost": "Ongezeko la Mavuno",
  "Harvest Gain": "Mavuno ya Ziada",
  "Extra Harvest": "Mavuno ya Ziada",
  "Saturation": "Uchavushaji",
  "Flowers Pollinated": "Maua Yaliyochavushwa",
  "Bloom Sync": "Uwiano wa Maua",
  "90% Stocking": "Mizinga Inayohitajika",
  "Hives Needed": "Mizinga Inayohitajika",

  // --- Crop Yield Components ---
  "Panicle Fruit Retention": "Matunda Yanayoshika kwenye Tawi",
  "Export Grade-A (Non-Nubbin)": "Ubora wa Daraja A (Mauzo ya Nje)",
  "Realized Mango Yield": "Mavuno ya Embe Yanayotarajiwa",
  "Arabica Berry Set": "Kushika kwa Mbegu za Kahawa",
  "AA / Supremo Screen Packout": "Ubora wa Kahawa Daraja AA",
  "Realized Green-Bean Yield": "Mavuno ya Kahawa Yanayotarajiwa",
  "Type A/B Dichogamy Overlap": "Uwiano wa Maua ya Kike na Kiume",
  "Export Flesh Oil / Dry Matter": "Mafuta na Ubora wa Parachichi",
  "Fruitlet Retention & Yield": "Kushika kwa Matunda & Mavuno",
  "Cross-Pollinated Raceme Set": "Kushika kwa Karanga za Makadamia",
  "Sound Kernel Recovery (SKR)": "Ubora wa Kiini cha Karanga",
  "Nut-in-Shell (NIS) Yield": "Mavuno ya Makadamia",
  "Symmetrical Grade-A Melons": "Matikiti Bora ya Daraja A",
  "Estimated Flesh Sweetness": "Utamu Unaokadiriwa (Brix)",
  "Marketable Melon Yield": "Mavuno ya Matikiti Yanayouzika",
  "Grade-A Commercial Packout": "Ubora wa Daraja A wa Kibiashara",
  "Realized Marketable Yield": "Mavuno Yanayouzika",

  // --- Varroa & Hive Health Plain-Language Labels ---
  "See how mites grow on bees and inside sealed brood, and test treatments before you apply them.":
    "Ona jinsi kupe wanavyoongezeka juu ya nyuki na ndani ya kizazi, kisha jaribu tiba kabla ya kuitumia.",
  "Current Mite Level": "Kiwango cha Kupe Sasa",
  "Hive Survival & Virus Risk": "Uhai wa Mzinga & Hatari ya Virusi",
  "Safe & Strong": "Salama na Imara",
  "Pollination Ready?": "Tayari kwa Uchavushaji?",
  "Yes — Ready": "Ndiyo — Tayari",
  "Not Yet": "Bado",
  "Needs under 2% mites & strong colony": "Inahitaji kupe chini ya 2% na kundi imara",
  "Forecast Charts": "Chati za Utabiri",
  "Hive & Mite Test": "Mzinga & Kipimo cha Kupe",
  "Compare Plans": "Linganisha Mipango",
  "Mite Level Over Time (Best to Worst Case)": "Kiwango cha Kupe kwa Muda (Hali Bora hadi Mbaya)",
  "Red 3% line = time to treat · Shaded band shows normal weather & brood variation":
    "Mstari mwekundu wa 3% = muda wa kutibu · Kivuli kinaonyesha mabadiliko ya kawaida",
  "Where Mites Are: On Bees vs. Hidden in Sealed Brood": "Walipo Kupe: Juu ya Nyuki vs. Ndani ya Kizazi",
  "Oxalic acid only kills mites on adult bees — mites inside wax cells stay protected until they hatch":
    "Asidi ya Oxalic huua kupe walio juu ya nyuki pekee — kupe walio ndani ya seli hubaki salama hadi waanguliwe",
  "Bee Colony Size vs. Deformed Wing Virus Risk (%)": "Ukubwa wa Kundi vs. Hatari ya Virusi vya Mabawa (%)",
  "High mites spread wing virus that cuts bee lifespan in half — treat early before bees die off":
    "Kupe wengi husambaza virusi vinavyofupisha maisha ya nyuki kwa nusu — tibu mapema kabla nyuki hawajafa",
  "How You Checked for Mites": "Jinsi Ulivyopima Kupe",
  "Alcohol / Soap Wash (300 bees)": "Kuosha kwa Pombe / Sabuni (nyuki 300)",
  "Powdered Sugar Shake (300 bees)": "Kutingisha na Sukari ya Unga (nyuki 300)",
  "24-Hour Sticky Board Drop": "Ubao wa Gundi wa Saa 24",
  "Honeybee Subspecies / Stock": "Aina ya Nyuki",
  "Brood Rearing Intensity": "Kiwango cha Kuzaliana (Kizazi)",
  "Drone Brood Share": "Asilimia ya Kizazi cha Dume",
  "External Drift / Robbing": "Kupe Wanaoingia Kutoka Nje",
  "Ambient Temperature": "Joto la Mazingira",
  "Starting Adult Bees / Horizon": "Idadi ya Nyuki / Siku za Utabiri",
  "Honey Supers On": "Masanduku ya Asali Yako Juu",
  "Enforces super-safe miticide rules": "Inahakikisha dawa salama kwa asali",
  "Planned Treatments": "Tiba Zilizopangwa",
  "We check temperature safety, honey super safety, and whether the treatment reaches mites inside brood":
    "Tunakagua usalama wa joto, usalama wa asali, na kama tiba inafikia kupe ndani ya kizazi",
  "Apply Strategy to Simulator": "Tumia Mpango Huu",
  "Untreated Control": "Bila Tiba (Kipimo)",
  "Single OA Vapor (Day 45)": "Mvuke wa OA Mara Moja (Siku 45)",
  "Organic OA 3× Series (Days 40 & 120)": "Mvuke wa OA Mara 3 (Siku 40 & 120)",
  "Integrated IPM (Brood Break + OA + Formic)": "Mpango Kamili wa IPM",

  // --- Crop Names ---
  "Mango (Apple / Ngowe)": "Embe (Apple / Ngowe)",
  "Avocado (Hass)": "Parachichi (Hass)",
  "Citrus / Oranges": "Machungwa / Malimau",
  "Macadamia": "Makadamia",
  "Coffee (Arabica)": "Kahawa (Arabika)",
  "Sunflower (Hybrid)": "Alizeti (Chotara)",
  "Watermelon": "Tikiti Maji",
  "Almonds": "Lozi (Almonds)",
  "Apples": "Tufaha (Apples)",
  "Blueberries (Highbush)": "Bluberi",

  // --- Support & Settings ---
  "Experts available for hardware calibration, app issues, or data interpretation.":
    "Wataalamu wapo tayari kusaidia vifaa vya IoT, programu, au uchambuzi wa data.",
  "Mail": "Barua Pepe",
  "Phone": "Simu",
  "Location": "Mahali",
  "Troubleshooting": "Utatuzi wa Matatizo",
  "Export Service Form": "Pakua Fomu ya Huduma",
  "Language": "Lugha",
  "Profile": "Wasifu",
  "Notifications": "Arifa",
  "All Apiaries": "Mashamba Yote",
  "All Hives": "Mizinga Yote",
};

interface PatternRule {
  regex: RegExp;
  replace: (match: RegExpMatchArray) => string;
}

const DYNAMIC_SWAHILI_PATTERNS: PatternRule[] = [
  {
    regex: /^Expected harvest$/i,
    replace: () => "Mavuno yanayotarajiwa",
  },
  {
    regex: /^Highest Mite Level \((\d+)d\)$/i,
    replace: (m) => `Kiwango cha Juu cha Kupe (Siku ${m[1]})`,
  },
  {
    regex: /^Needs treatment by Day (\d+)$/i,
    replace: (m) => `Inahitaji tiba kufikia Siku ya ${m[1]}`,
  },
  {
    regex: /^Stays in the safe zone \(under 3%\)$/i,
    replace: () => "Inabaki salama (chini ya 3%)",
  },
  {
    regex: /^At Risk \(Day (\d+)\)$/i,
    replace: (m) => `Hatarini (Siku ${m[1]})`,
  },
  {
    regex: /^Treatments \((\d+)\)$/i,
    replace: (m) => `Tiba (${m[1]})`,
  },
  {
    regex: /^How to Fix \((\d+)\)$/i,
    replace: (m) => `Jinsi ya Kurekebisha (${m[1]})`,
  },
  {
    regex: /^Urgent Field Actions \((\d+)\)$/i,
    replace: (m) => `Hatua za Haraka Shambani (${m[1]})`,
  },
  {
    regex: /^Hive Drop Spots \((\d+)\)$/i,
    replace: (m) => `Vituo vya Mizinga (${m[1]})`,
  },
  {
    regex: /^Pad #(\d+) · (\d+) hives$/i,
    replace: (m) => `Kituo #${m[1]} · Mizinga ${m[2]}`,
  },
  {
    regex: /^Pad #(\d+)$/i,
    replace: (m) => `Kituo #${m[1]}`,
  },
  {
    regex: /^(\d+) live hives$/i,
    replace: (m) => `Mizinga ${m[1]} hai`,
  },
  {
    regex: /^(\d+) hives$/i,
    replace: (m) => `Mizinga ${m[1]}`,
  },
  {
    regex: /^Target (.+)$/i,
    replace: (m) => `Lengo: ${m[1]}`,
  },
  {
    regex: /^At risk: (.+)$/i,
    replace: (m) => `Hatarini: ${m[1]}`,
  },
  {
    regex: /^Flowers stay open ([\d.]+) days · ([\d.]+) good bee hrs\/day · Target (\d+) bee hrs\/ha$/i,
    replace: (m) =>
      `Maua hubaki wazi siku ${m[1]} · Saa ${m[2]} bora za nyuki/siku · Lengo saa ${m[3]}/ha`,
  },
  {
    regex: /^Flowers stay open ([\d.]+) days · ([\d.]+) of ([\d.]+) good bee hrs\/day · Target (\d+) bee hrs\/ha$/i,
    replace: (m) =>
      `Maua hubaki wazi siku ${m[1]} · Saa ${m[2]} kati ya ${m[3]} bora za nyuki/siku · Lengo saa ${m[4]}/ha`,
  },
  {
    regex: /^Bloom & Bee Timing Match: (\d+)% \((.+)\)$/i,
    replace: (m) => `Uwiano wa Maua na Nyuki: ${m[1]}% (${m[2]})`,
  },
  {
    regex: /^(\d+) on bees · (\d+) in brood$/i,
    replace: (m) => `${m[1]} juu ya nyuki · ${m[2]} ndani ya kizazi`,
  },
  {
    regex: /^Wing virus risk (\d+)% · ([\d,]+) bees$/i,
    replace: (m) => `Hatari ya virusi ${m[1]}% · Nyuki ${m[2]}`,
  },
  {
    regex: /^Mites Counted \((\d+) = ([\d.]+)% level\)$/i,
    replace: (m) => `Kupe Waliohesabiwa (${m[1]} = kiwango cha ${m[2]}%)`,
  },
  {
    regex: /^\+([\d.]+)% from bees$/i,
    replace: (m) => `+${m[1]}% kutokana na nyuki`,
  },
  {
    regex: /^\+([\d,]+) kg you can still gain$/i,
    replace: (m) => `+${m[1]} kg zaidi unazoweza kupata`,
  },
];

// Lightweight word/sub-phrase replacements for dynamic sentences not caught by exact matches
const SUBPHRASE_SWAHILI: Array<[RegExp, string]> = [
  [/\bBeeYield Dashboard\b/g, "Dashibodi ya BeeYield"],
  [/\bPollination\b/g, "Uchavushaji"],
  [/\bpollination\b/g, "uchavushaji"],
  [/\bHarvest\b/g, "Mavuno"],
  [/\bharvest\b/g, "mavuno"],
  [/\bColonies\b/g, "Makundi ya nyuki"],
  [/\bColony\b/g, "Kundi la nyuki"],
  [/\bHives\b/g, "Mizinga"],
  [/\bHive\b/g, "Mzinga"],
  [/\bApiaries\b/g, "Mashamba ya nyuki"],
  [/\bApiary\b/g, "Shamba la nyuki"],
  [/\bWeather\b/g, "Hali ya hewa"],
  [/\bTemperature\b/g, "Joto"],
  [/\bHumidity\b/g, "Unyevu"],
  [/\bWind\b/g, "Upepo"],
  [/\bAlerts\b/g, "Arifa"],
  [/\bAlert\b/g, "Arifa"],
  [/\bInspections\b/g, "Ukaguzi"],
  [/\bInspection\b/g, "Ukaguzi"],
  [/\bReports\b/g, "Ripoti"],
  [/\bReport\b/g, "Ripoti"],
  [/\bSettings\b/g, "Mipangilio"],
  [/\bSearch\b/g, "Tafuta"],
  [/\bFilter\b/g, "Chuja"],
  [/\bStatus\b/g, "Hali"],
  [/\bActive\b/g, "Inafanya kazi"],
  [/\bHealthy\b/g, "Afya njema"],
  [/\bWarning\b/g, "Onyo"],
  [/\bCritical\b/g, "Hatari"],
  [/\bOptimal\b/g, "Bora zaidi"],
  [/\bToday\b/g, "Leo"],
  [/\bDays\b/g, "Siku"],
  [/\bDay\b/g, "Siku"],
];

/**
 * Translates any dashboard UI string into pure Kenyan Kiswahili.
 * Preserves pure numbers, units, emails, URLs, and GPS coordinates untouched.
 */
export function translateToSwahili(input: string): string {
  if (!input) return input;
  const trimmed = input.trim();
  if (!trimmed) return input;

  // Skip pure numbers, currencies, coordinates, emails, URLs, or single punctuation
  if (
    /^[\d.,+\-%°$€£/:\s()–—·×]+$/.test(trimmed) ||
    trimmed.includes("@") ||
    trimmed.startsWith("http") ||
    /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(trimmed)
  ) {
    return input;
  }

  // 1. Exact phrase lookup (preserving leading/trailing whitespace)
  const exact = EXACT_SWAHILI_PHRASES[trimmed];
  if (exact) {
    return input.replace(trimmed, exact);
  }

  // 2. Dynamic pattern templates
  for (const rule of DYNAMIC_SWAHILI_PATTERNS) {
    const m = trimmed.match(rule.regex);
    if (m) {
      return input.replace(trimmed, rule.replace(m));
    }
  }

  // 3. Controlled sub-phrase fallback for remaining English dashboard copy
  let out = trimmed;
  let changed = false;
  for (const [rx, sw] of SUBPHRASE_SWAHILI) {
    if (rx.test(out)) {
      out = out.replace(rx, sw);
      changed = true;
    }
  }
  return changed ? input.replace(trimmed, out) : input;
}
