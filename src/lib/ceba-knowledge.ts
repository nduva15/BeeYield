/**
 * Client-Side Unified Lovable + BeeYield Apicultural Knowledge Engine for Ceba AI.
 *
 * Mirrors `api/_ceba_knowledge.py` for instant offline / fallback responses so Ceba AI
 * ALWAYS answers general apiculture, disease, species, honey, pollination, florage,
 * hive-type, waggle-dance, and apitherapy questions — instead of hijacking them with
 * a personal hive summary table.
 */

import { beeHealthData } from "@/data/beeHealthData";
import { beeSpeciesData } from "@/data/beeSpeciesData";
import { beePollinationData } from "@/data/beePollinationData";
import { retrieveScientificCorpusEntries } from "@/lib/ceba-scientific-corpus";

const PERSONAL_PHRASES = [
  "my hive",
  "my hives",
  "my apiary",
  "my apiaries",
  "my harvest",
  "my harvests",
  "my batch",
  "my batches",
  "my honey yield",
  "my yield",
  "my sensor",
  "my sensors",
  "my device",
  "my devices",
  "my synced",
  "my bees",
  "my colony",
  "my colonies",
  "my weather",
  "my workspace",
  "my account",
  "outside weather for each hive",
  "weather for each hive",
  "status of my",
  "activity of my",
  "foraging flight viability",
  "synced apisense",
  "my daily report",
  "my hourly",
  "my data points",
  "mzinga wangu",
  "mizinga yangu",
  "shamba langu",
  "mavuno yangu",
  "ripoti yangu",
  "nyuki wangu",
];

const KNOWLEDGE_TRIGGERS = [
  "varroa",
  "foulbrood",
  "afb",
  "efb",
  "nosema",
  "chalkbrood",
  "stonebrood",
  "sacbrood",
  "deformed wing",
  "dwv",
  "tropilaelaps",
  "small hive beetle",
  "wax moth",
  "tracheal mite",
  "colony collapse",
  "ccd",
  "waggle dance",
  "von frisch",
  "manuka",
  "sidr",
  "tupelo",
  "buckwheat",
  "honey varieties",
  "types of honey",
  "make honey",
  "bee venom",
  "apitherapy",
  "propolis",
  "royal jelly",
  "bee pollen",
  "beeswax",
  "langstroth",
  "warré",
  "warre",
  "flow hive",
  "top-bar",
  "top bar",
  "hive types",
  "types of beehives",
  "types of honey bees",
  "bee species",
  "bumblebee",
  "stingless bee",
  "mason bee",
  "carpenter bee",
  "africanized",
  "scutellata",
  "endangered",
  "world records",
  "megachile",
  "genome",
  "florage",
  "forage plant",
  "melliferous",
  "pollination data",
  "which crops need bees",
  "economic value",
  "bee disease",
  "bee diseases",
  "treatment options",
  "oxalic acid",
  "formic acid",
  "thymol",
  "bloom calendar",
  "east africa bloom",
  "kenya bloom",
  "miombo",
  "brachystegia",
  "julbernardia",
  "croton",
  "grevillea",
  "schefflera",
  "vernonia",
  "guizotia",
  "vitellaria",
  "shea",
  "parkia",
  "fynbos",
  "meliponula",
  "hypotrigona",
  "refractometer",
  "brix",
  "ippm",
  "spray safety",
  "barometric",
  "storm rush",
  "ks eas 36",
  "eas 36",
  "kebs",
  "hmf",
  "diastase",
  "baringo",
  "prosopis",
  "mathenge",
  "uganda",
  "rwanda",
  "apiary siting",
  "apiary location",
  "beehive location",
  "locations of beehives",
  "where to put hives",
  "hive placement",
  "distance decay",
  "bee space",
  "4.9mm",
  "4.9 mm",
  "cell size",
  "cashew",
  "passionfruit",
  "sesame",
  "blueberry",
  "almond",
  "apple",
  "coloss",
  "icipe",
  "ropy test",
  "alcohol wash",
  "windbreak",
  "pesticide buffer",
  "nectar viscosity",
  "burundi",
  "calliandra",
  "kalro",
  "honey potential",
  "swarm",
  "swarming",
  "bait hive",
  "swarm trap",
  "seeley",
  "demaree",
  "lemongrass",
  "queen rearing",
  "laying worker",
  "drone-laying queen",
  "drone laying queen",
  "de groot",
  "essential amino acid",
  "tropilaelaps",
  "cbpv",
  "chronic bee paralysis",
  "sacbrood",
  "stonebrood",
  "aspergillus",
  "tracheal mite",
  "acarapis woodi",
  "vespa velutina",
  "yellow-legged hornet",
  "k-wing",
  "neonicotinoid",
  "imidacloprid",
  "pyrethroid",
  "fungicide",
  "chlorothalonil",
  "propiconazole",
  "ld50",
  "p450",
  "meikle",
  "detrending",
  "ndir",
  "garibaldi",
  "wild pollinator",
  "meliponula",
  "pollination contract",
  "yield audit",
  "pesticide indemnity",
  "pesticide",
  "pesticides",
  "spray",
  "spraying",
  "orient",
  "orientation flight",
  "kupe",
  "siafu",
  "nyegere",
  "malkia",
  "masika",
  "vuli",
  "kiangazi",
  "kuchavusha",
];

export function isClientPersonalAccountQuery(query: string): boolean {
  const lower = (query || "").trim().toLowerCase();
  if (!lower) return true;
  if (/\b(?:hive|kib|bee)-\d+/i.test(lower)) return true;

  const hasPersonal = PERSONAL_PHRASES.some((p) => lower.includes(p));
  const hasKnowledge = KNOWLEDGE_TRIGGERS.some((k) => lower.includes(k));

  if (hasPersonal && !hasKnowledge) return true;
  if (
    hasPersonal &&
    /(status|activity|records|show|check|summary|synced|outside weather)/.test(lower)
  ) {
    return true;
  }
  return false;
}

const CORE_TOPICS: Array<{ match: string[]; answer: string }> = [
  {
    match: ["varroa", "varroa destructor", "phoretic", "mite lifecycle"],
    answer: `### 🐝 Varroa destructor — Complete Lifecycle, Damage & All Treatment Options

#### 1. Biology & Lifecycle
* **Dispersal (Phoretic) Phase (4–13 days):** Adult female mites ride between abdominal sternites of adult bees, feeding on **fat-body tissue** (Ramsey et al. 2019), suppressing immunity and spreading via drifting/robbing.
* **Reproductive Phase (inside capped brood):** Foundresses enter cells just before capping (~15–20h before worker capping, ~40–50h before drone capping — strongly preferring drone brood 8–10×). One male egg is laid first, followed by 4–5 female eggs that mate inside the cell:
  * **Worker brood (12 days capped):** ~**1.3–1.8** mature mated daughters per cycle.
  * **Drone brood (14.5 days capped):** ~**2.2–2.6** mature mated daughters per cycle (populations double every ~3–4 weeks).

#### 2. Colony Damage & Action Thresholds
* **Fat-Body Depletion & Viral Vectoring:** Amplifies **Deformed Wing Virus (DWV)**, **ABPV**, and **IAPV**; shortens worker lifespan by up to 50%; triggers Parasitic Mite Syndrome (spotty brood, chewed cappings, crawling wingless bees).
* **Monitoring (Alcohol Wash / Sugar Roll on ~300 nurse bees):**
  * **< 1%:** Low risk — continue monthly checks.
  * **1–2%:** Caution — apply biotechnical IPM / plan post-flow treatment.
  * **≥ 2–3% (≥ 3 mites / 100 bees):** **Treat promptly** (Rosenkranz et al. 2010).

#### 3. All Treatment Options (IPM)
* **Organic & Acids:**
  1. **Formic Acid (Formic Pro / MAQS):** *Only organic treatment that penetrates capped brood* (65–90% efficacy; strictly 10°C–29.5°C ambient; honey-super compatible per label).
  2. **Oxalic Acid (Vaporization or 3.2% Dribble):** 90–95%+ efficacy on **phoretic mites only**; ideal during broodless breaks or 3–4× vapor cycles spaced 5–7 days apart.
  3. **Thymol Gels (Apiguard / ApiLife Var):** 70–85% efficacy over 4–6 weeks (15°C–30°C; **remove honey supers** to avoid taint).
  4. **Hop Beta Acids (HopGuard III):** Organic phoretic option usable in warm weather.
* **Biotechnical (Zero Chemical):** Drone brood trapping & freezing, screened bottom boards, induced brood breaks / splits, and hygienic **VSH / Russian / *A. m. scutellata*** queens.
* **Synthetic Miticides (Restricted):** Amitraz (Apivar), tau-fluvalinate (Apistan), flumethrin (Bayvarol), coumaphos (CheckMite+) — rotate to avoid resistance and wax accumulation.
* **MANDATORY BIOSECURITY RULE:** **NEVER apply synthetic chemical miticides during an active honey flow or with honey supers on.**`,
  },
  {
    match: ["300", "honey varieties", "types of honey", "manuka", "mgo", "umf", "sidr honey", "crystallization"],
    answer: `### 🍯 300+ Honey Varieties, Chemistry & Medicinal Properties

Over **300 distinct monofloral and multifloral honeys** exist worldwide, shaped by nectar flora, fructose-to-glucose ratio, polyphenols, and minerals:
* **Manuka (*Leptospermum scoparium*):** Non-peroxide antibacterial **Methylglyoxal (MGO)** — UMF 10+ ≈ MGO 263 mg/kg (Mavric et al. 2008).
* **Sidr (*Ziziphus spina-christi*):** Premium arid-zone monofloral (Yemen, Saudi Arabia, East Africa) rich in antioxidants and prebiotics.
* **Acacia (*Acacia tortilis / senegal* & *Robinia pseudoacacia*):** High fructose-to-glucose ratio (>1.5), stays liquid 1–2+ years, delicate extra-light amber export grade.
* **Neem (*Azadirachta indica*):** East African dryland medicinal honey with antimicrobial phytochemicals.
* **Buckwheat (*Fagopyrum esculentum*):** Very dark, malty, among the highest polyphenol/ORAC antioxidant levels.
* **Tupelo (*Nyssa ogeche*) & Heather (*Calluna vulgaris*):** Tupelo is virtually non-crystallizing; Heather forms a unique thixotropic gel.
* **Purity & Quality Standards (Codex CXS 12-1981 / White 1975):** Moisture **≤ 18.6%** (fermentation-safe), cold-extracted **< 35°C** to protect diastase/invertase and keep HMF low (< 15 mg/kg raw), verified against syrup adulteration via **NMR / EA-IRMS** and hive-to-jar QR traceability.`,
  },
  {
    match: ["colony collapse", "ccd"],
    answer: `### ⚠️ Colony Collapse Disorder (CCD) — Causes & Solutions

**Defining Signs (vanEngelsdorp et al. 2009):** Sudden disappearance of adult worker bees with few/no dead bees nearby, leaving a live queen, capped brood, and intact honey/pollen stores.

**Multifactorial Causes:**
1. **Varroa + Viruses & *Nosema ceranae*:** Fat-body destruction, DWV/IAPV amplification, and silent forager dwindling.
2. **Sub-Lethal Pesticides:** Systemic neonicotinoids and fungicide synergies impair navigation, memory, and immunity.
3. **Nutritional & Climate Stress:** Monoculture pollen dearths and >38–40°C dryland heatwaves (Kenya recorded **27.2%** seasonal colony loss per *icipe 2023/24*).

**Proven Solutions:** Monthly Varroa monitoring (<2–3% threshold) with organic IPM rotation, spray-free bloom windows, all-season native forage corridors (Acacia/Mukau/Moringa shade cooling hives up to 6°C), leaving **50% honey reserves**, and continuous non-invasive hive monitoring.`,
  },
  {
    match: ["waggle", "von frisch", "round dance"],
    answer: `### 💃 The Waggle Dance & Karl von Frisch's Discovery (1973 Nobel Prize)

Austrian ethologist **Karl von Frisch** decoded the honey bee's symbolic dance language performed on dark vertical combs:
* **Round Dance (< 50–100 m):** Signals nearby flowers; recruits follow floral scent on the dancer.
* **Waggle Dance (> 100 m, up to 10–13 km):** A figure-eight circuit where:
  1. **Direction** is encoded by the angle of the central **waggle run relative to straight UP** (straight up = sun's current azimuth; bees adjust ~15°/hr with their circadian clock).
  2. **Distance** is encoded by **waggle-run duration** (~**1 second ≈ 1 km**), measured in flight via **optic flow** across compound eyes.
  3. **Profitability** is encoded by vigor and repetition count, recruiting more foragers to richer blooms.
* Recruits sense dances in pitch darkness via **antennal vibration sensors (Johnston's organ)**, ~250–280 Hz wing-buzz bursts, comb vibrations, and trophallaxis nectar tastes.`,
  },
  {
    match: ["hive types", "types of beehives", "warré", "warre", "flow hive", "top-bar", "top bar", "british national"],
    answer: `### 🏡 Comparison of Major Beehive Types

| Hive Type | Design Principle | Typical Yield/Yr | Best For | Key Tradeoff |
|:---|:---|:---|:---|:---|
| **Langstroth (8/10-Frame)** | Stacked movable frames (6–9 mm bee space) | **25–60+ kg** | Commercial honey, precision pollination, IoT scales | Heavy supers (20–30 kg); needs extractor |
| **Kenyan Top-Bar (KTBH)** | Horizontal sloped trough with top bars | **12–25 kg** + wax | Low-cost smallholder & dryland management | Fragile comb (crush-and-strain only) |
| **Warré** | Small vertical boxes added from bottom ("nadiring") | **10–20 kg** | Treatment-light / cold climates | Harder frame-by-frame disease checks |
| **Flow Hive** | Langstroth brood box + split-cell tap super | **20–45 kg** | Gentle backyard harvesting | High cost; still needs full brood & Varroa care |
| **British National / Dadant** | Modular square (UK) / deep brood (EU) boxes | **20–60 kg** | Regional temperate apiaries | Regional sizing standards |
| **Traditional Kenyan Log** | Hollowed timber hung in Acacia canopy | **8–15 kg** | Heritage savanna & badger/termite protection | Fixed comb limits inspection |`,
  },
  {
    match: ["bee venom", "apitherapy", "apitoxin", "propolis", "royal jelly", "bee pollen", "apilarnil"],
    answer: `### 🌱 Bee Products & Apitherapy Research

* **Bee Venom (Apitoxin):** Contains **melittin (~40–50%)**, apamin, and phospholipase A₂. Standardized **Venom Immunotherapy (VIT)** protects >90% of sting-allergic patients; bee-venom acupuncture is studied for arthritis inflammation and melittin showed selective cancer-cell activity *in vitro* (Duffy et al. 2020 — preclinical only). **Safety:** Live-sting therapy carries real anaphylaxis risk and requires medical supervision.
* **Propolis:** Tree resins + beeswax rich in >300 polyphenols including **CAPE**; antimicrobial, wound-healing, and oral-health properties.
* **Royal Jelly:** Queen-larva secretion containing unique **10-HDA** fatty acid and royalactin/MRJPs; studied for metabolic, skin, and antioxidant support.
* **Bee Pollen & Bee Bread:** 20–30% complete protein with all essential amino acids, B-vitamins, and beneficial lactic-acid bacteria.
* **Beeswax & Apilarnil:** Pure wax for cosmetics/ointments/food wraps; freeze-dried drone brood extract (apilarnil) studied in Eastern European apitherapy.`,
  },
  {
    match: ["world records", "oldest honey", "largest bee", "smallest bee", "fastest bee", "genome", "crispr"],
    answer: `### 🌍 Global Bee Industry Statistics, World Records & Genomics

* **Global Scale:** **20,000+ bee species** worldwide (~85% solitary), **~91–102M managed hives**, **~1.9M MT/yr honey** (#1 China at ~446,000 MT/yr), and **$235B–$577B USD/yr** in agricultural pollination value (IPBES).
* **World Records:** Oldest honey **~5,500 years old** (Georgia, predating 3,000-year Egyptian tomb honey); largest bee ***Megachile pluto*** (63.5 mm wingspan); smallest bee ***Perdita minima*** (<2 mm); fastest flyer **Carpenter bee (*Xylocopa*)** (~30 mph).
* **Genomics & Cognition:** *Apis mellifera* genome has **~236M base pairs** (16 chromosomes, ~170 odorant receptors); with ~960,000 neurons, honey bees can count and understand **zero** (Howard et al. 2018, *Science*).`,
  },
  {
    match: ["how do bees make honey", "make honey step"],
    answer: `### 🍯 How Honey Bees Make Honey — Step by Step

1. **Nectar Collection:** Foragers drink watery floral nectar (60–80% water) into their honey stomach (crop).
2. **Enzymatic Inversion:** Head glands add **invertase** (splitting sucrose into glucose + fructose) and **glucose oxidase** (generating antimicrobial hydrogen peroxide).
3. **Trophallaxis:** House bees pass and bubble nectar droplets mouth-to-mouth for 15–20 minutes to begin ripening.
4. **Wing-Fanning Evaporation:** Spread across open wax cells and fanned at ~35°C brood warmth until moisture drops below **18.6%**.
5. **Beeswax Capping:** Sealed airtight with white beeswax; ethically harvested only at **≥75% capped**, cold-spun **<35°C**, leaving **50% for the colony**.`,
  },
  {
    match: ["precision pollination data", "which crops need bees", "economic value", "stocking rate", "hives per acre"],
    answer: `### 🌸 Precision Pollination Stocking Rates & Economic Value

Roughly **75% of leading food crops** depend on animal pollination (**$235B–$577B USD/yr**, IPBES). Recommended stocking benchmarks:

| Crop | Hives / Acre | Hives / Hectare | Min Colony Strength | Bloom Window |
|:---|:---|:---|:---|:---|
| **Almonds** | 2.0–2.5 | 5.0–6.2 | 8 frames | 14–21 days |
| **Mango** | 1.0–2.0 (up to 4 mature) | 2.5–5.0 | 6–8 frames | 14–28 days |
| **Avocado (Hass)** | 1.5–2.5 | 3.7–6.2 | 8 frames | 21–28 days |
| **Sunflower (Hybrid)** | 1.5–3.0 | 3.7–7.5 | 6 frames | 14–21 days |
| **Blueberries** | 3.0–4.0 | 7.5–10.0 | 8 frames | 14–21 days |
| **Macadamia** | 4.0–8.0 | 10.0–20.0 | 8 frames | 21–35 days |
| **Apples / Coffee** | 1.0–2.0 | 2.5–5.0 | 5–6 frames | 7–14 days |
| **Watermelon / Cucumber** | 1.0–3.0 | 2.5–7.5 | 6 frames | 30–60 days |`,
  },
  {
    match: [
      "east africa bloom",
      "kenya bloom",
      "africa bloom",
      "bloom calendar",
      "miombo",
      "croton",
      "grevillea",
      "schefflera",
      "fynbos",
      "shea",
      "kalenda ya maua",
    ],
    answer: `### 🌍 Africa & East Africa Melliferous Bloom & Honey Flow Calendar

| Region & System | Peak Bloom & Flow Windows | Flagship Melliferous Flora | Management & Harvest Timing |
|:---|:---|:---|:---|
| **Kenya Bimodal (Long Rains *Masika*)** | **Mar–Jun** | *Coffea arabica* (Mar 1–2 wk burst), *Grevillea robusta* (Mar–Apr), *Croton megalocarpus* (May–Jun), *Eucalyptus* (Jun), Sunflower | High swarm risk Mar–Apr (add supers / split); **1st Major Harvest May–Jun** (>=75–85% capped, <18.5% moisture). |
| **Kenya Bimodal (Short Rains *Vuli* & ASALs)** | **Sep–Dec** | *Mangifera indica* (Jul–Oct), *Bidens pilosa* (Sep–Nov), *Acacia mellifera* / *A. tortilis* (Baringo, Kitui, Kibwezi, Makueni), 2nd Sunflower | **2nd Major Harvest Nov–Dec**; leave 50% stores ahead of **Jan–Feb** *kiangazi* dearth. |
| **Tanzania Miombo Woodlands** | **Nov–Jan** & **Apr–Jun** | *Brachystegia* (Dark Miombo), *Julbernardia globiflora* (Light Miombo), *Isoberlinia* (Tabora, Katavi, Kigoma, Rukwa) | Two major organic woodland flows; harvest capped comb only (<18.5% moisture). |
| **Ethiopia (Tigray vs. Kaffa Forest)** | **Sep–Dec** (Tigray) / **Jan, Mar, Apr, Jun** (Kaffa) | Tigray: *Guizotia abyssinica* (Noug) & *Bidens*. Kaffa: Jan *Vernonia* → Mar *Coffee* → Apr *Schefflera abyssinica* → Jun *Croton macrostachyus* | Guard against Jan–Jun Tigray dearth; separate sequential Kaffa monoflorals. |
| **West Africa Savanna (Dry-Season Flow)** | **Oct–Apr** | *Adansonia digitata* (Baobab Oct–Dec), *Parkia biglobosa* (Nov–Feb), *Vitellaria paradoxa* (Shea Dec–Mar), *Anacardium occidentale* (Cashew Jan–Apr) | Deep-taproot trees drive dry-season honey flows; cashew bees boost nut set +30–50%. |
| **Southern Africa (Fynbos & Citrus)** | **Feb–May**, **Apr–Oct**, **Aug–Oct** | *Eucalyptus* (Feb–May), Cape *Erica*/*Protea* Fynbos (Apr–Oct winter), *Citrus* (Aug–Oct spring) | Stock 2–5 hives/ha on spring citrus; Fynbos sustains Western Cape winter colonies. |`,
  },
  {
    match: [
      "honey harvesting",
      "refractometer",
      "capping percentage",
      "fermentation",
      "when to harvest",
      "harvest ready",
      "codex moisture",
    ],
    answer: `### 🍯 African Tropical Honey Harvesting & Refractometer QC Protocol

1. **Timing:** Harvest immediately at the tail end of the main flow (e.g., May–Jun / Nov–Dec in Kenya) before rains dilute uncapped nectar or dearth triggers consumption.
2. **75–85% Wax Capping Rule:** Only extract combs **>=75–85% sealed** with wax cappings.
3. **Refractometer Moisture Limits:**
   * **Target Export / KEBS / EAS 36:** **16.0% – 18.5% moisture** (~80–82.5 °Bx).
   * **Codex Alimentarius Hard Ceiling:** **20.0%**. Above **19.0%**, osmophilic yeasts ferment honey (especially in humid Lake Victoria / Coastal zones).
4. **Ethical 50/50 & Brood-Safe Rule:** Never cut brood comb; leave **>=50% stores** ahead of dry-season dearths to prevent *Apis mellifera scutellata* absconding.`,
  },
];

export function matchClientKnowledgeAnswer(query: string): string | null {
  const lower = (query || "").trim().toLowerCase();
  if (!lower) return null;

  // 1. Broad catalog queries
  if (
    lower.includes("list every bee disease") ||
    lower.includes("all bee diseases") ||
    lower.includes("every bee disease")
  ) {
    const entries = Object.entries(beeHealthData).slice(0, 20);
    const rows = entries
      .map(
        ([name, d]) =>
          `| **${name}**${d.scientificName ? ` (*${d.scientificName}*)` : ""} | ${d.riskLevel} | ${d.signs} | ${d.treatment} |`
      )
      .join("\n");
    return `### 🛡️ Bee Diseases & Pests Reference (${Object.keys(beeHealthData).length} Documented Conditions)\n\n| Condition | Risk | Key Signs | Treatment |\n|:---|:---|:---|:---|\n${rows}\n\n**Biosecurity Rule:** Never apply synthetic miticides during an active honey flow, and never open brood chambers below 12°C.`;
  }

  if (
    lower.includes("all the types of honey bees") ||
    lower.includes("all major bee species") ||
    lower.includes("types of honey bees") ||
    lower.includes("all bee species")
  ) {
    const entries = Object.entries(beeSpeciesData).slice(0, 15);
    const rows = entries
      .map(
        ([name, s]) =>
          `| **${name}** (*${s.scientificName}*) | ${s.origin} | ${s.temperament} | ${s.honeyYield} |`
      )
      .join("\n");
    return `### 🐝 Major Bee Species & Subspecies (${Object.keys(beeSpeciesData).length} Profiles, 20,000+ Worldwide)\n\n| Species | Origin | Temperament | Honey Yield |\n|:---|:---|:---|:---|\n${rows}`;
  }

  // 2. Peer-reviewed scientific corpus retrieval (Precision Pollination, Hive Placement,
  //    Beehive Engineering, Apiary Siting, Swarming, Diseases/IPM, Toxicology & IoT Telemetry)
  const corpusHits = retrieveScientificCorpusEntries(lower, 3);
  if (corpusHits.length > 0) {
    return corpusHits
      .map((hit) => {
        const md = hit.summaryMarkdown.trim();
        const hasVerdict = md.includes("> **Summary / Verdict:**");
        const prefix = hasVerdict ? "" : `> **Summary / Verdict:** ${hit.title}\n\n`;
        return `${prefix}${md}\n\n*Scientific References: ${hit.citations.join(" · ")}*`;
      })
      .join("\n\n---\n\n");
  }

  // 3. Core Lovable encyclopedia topics
  for (const topic of CORE_TOPICS) {
    if (topic.match.some((kw) => lower.includes(kw))) {
      return topic.answer;
    }
  }

  // 3. Specific disease lookup in beeHealthData (~100 conditions)
  for (const [name, d] of Object.entries(beeHealthData)) {
    const nLow = name.toLowerCase();
    const sLow = (d.scientificName || "").toLowerCase();
    if (lower.includes(nLow) || (sLow.length >= 5 && lower.includes(sLow))) {
      return `### 🛡️ ${name}${d.scientificName ? ` (*${d.scientificName}*)` : ""} — Risk: ${d.riskLevel}\n\n* **Visual Signs:** ${d.signs}\n* **Symptoms:** ${d.symptoms}\n* **Detection:** ${d.detection}\n* **Treatment:** ${d.treatment}\n* **Prevention:** ${d.prevention}\n* **Transmission:** ${d.transmission}\n* **Action Steps:** ${d.steps.join(" → ")}`;
    }
  }

  // 4. Specific species lookup in beeSpeciesData
  for (const [name, s] of Object.entries(beeSpeciesData)) {
    const nLow = name.toLowerCase();
    const sLow = (s.scientificName || "").toLowerCase();
    if (lower.includes(nLow) || (sLow.length >= 6 && lower.includes(sLow))) {
      return `### 🐝 ${name} (*${s.scientificName}*)\n\n* **Origin & Climate:** ${s.origin} — ${s.climateSuitability}\n* **Characteristics:** ${s.characteristics}\n* **Temperament:** ${s.temperament}\n* **Honey Yield:** ${s.honeyYield}\n* **Pros:** ${s.pros.join("; ")}\n* **Cons:** ${s.cons.join("; ")}\n* **Overview:** ${s.description}`;
    }
  }

  // 5. Specific crop pollination lookup in beePollinationData
  for (const [name, c] of Object.entries(beePollinationData)) {
    if (lower.includes(name.toLowerCase())) {
      return `### 🌸 ${c.cropName} Precision Pollination Guide\n\n* **Bee Dependence:** ${c.beeDependence}\n* **Optimal Stocking Rate:** ${c.optimalHivesPerAcre}${c.targetFPA ? ` (Target: ${c.targetFPA} frames/acre)` : ""}\n* **Agronomic Advantage:** ${c.beeyieldAdvantage}\n* **Economic Impact:** ${c.economicImpact || "Improves fruit set, seed uniformity, and marketable grade."}`;
    }
  }

  return null;
}
