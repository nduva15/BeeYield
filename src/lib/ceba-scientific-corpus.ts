/**
 * Ceba AI Comprehensive Scientific Apiculture, Precision Pollination,
 * Beehive Engineering, Apiary Siting & Honey Bee Disease Corpus
 * ===================================================================
 * Compiled from peer-reviewed journals (Science, Proc. R. Soc. B, J. Appl. Ecol.,
 * Apidologie, PNAS), USDA-ARS, FAO, COLOSS, icipe (Kenya), KEBS / Codex Alimentarius,
 * and Land-Grant University Extensions (NC State, Penn State, UF/IFAS, MSU, USU, MAAREC).
 */

export interface ScientificCorpusEntry {
  id: string;
  domain:
    | "precision_pollination"
    | "hive_placement"
    | "beehive_architecture"
    | "apiary_siting"
    | "bee_diseases"
    | "east_africa_apiculture"
    | "flight_biophysics";
  title: string;
  keywords: string[];
  citations: string[];
  summaryMarkdown: string;
}

export const CEBA_SCIENTIFIC_CORPUS: ScientificCorpusEntry[] = [
  {
    id: "crop-stocking-master-table",
    domain: "precision_pollination",
    title: "Global & East African Precision Pollination Stocking Density (Hives & Frames per Acre)",
    keywords: [
      "hives per acre",
      "frames per acre",
      "stocking density",
      "precision pollination",
      "almond",
      "apple",
      "blueberry",
      "avocado",
      "mango",
      "macadamia",
      "sunflower",
      "watermelon",
      "cucurbit",
      "coffee",
      "cashew",
      "passionfruit",
      "citrus",
      "beans",
      "sesame",
      "delaplane",
      "usda",
      "fao",
    ],
    citations: [
      "Delaplane & Mayer (2000), Crop Pollination by Bees (CABI)",
      "Klein et al. (2007), Proc. R. Soc. B 274:303–313",
      "USDA-ARS & NASS Commercial Pollination Standards",
      "FAO Global Action on Pollination Services",
    ],
    summaryMarkdown: `### 🌸 Precision Pollination Stocking Density Guide (Delaplane & Mayer / USDA-ARS / FAO)

Modern precision pollination measures **Frames of Bees (FOB)**—not just box counts—because one Grade-A colony (**6–10 frames well-covered by adult bees** + active brood + young queen) out-forages multiple weak colonies.

| Crop | Bee Dependency | Hives / Acre | Key Pollination Biology & Precision Tactic |
| :--- | :--- | :--- | :--- |
| **Avocado** (*Persea americana*) | High (65–80%) | **1.5–4.0** | Synchronous dichogamy (Type A/B flowers open twice); low nectar sugar makes bees drift to weeds—introduce at **10–15% bloom**. |
| **Mango** (*Mangifera indica*) | Mod–High (50–65%) | **1.0–2.0** | Sticky clumped pollen; place ≥8-frame colonies directly inside/adjacent to blocks for morning anthesis (07:30–11:30). |
| **Macadamia** (*M. integrifolia*) | Essential (90%) | **2.0–3.0** | Very low natural nut set (<2%); staggered interior block drops move pollen across compatible cultivars. |
| **Sunflower** (*Helianthus annuus*) | High (65–100%) | **1.0–2.0** | Target **~1 honey bee per head** continuously during peak bloom; distribute small clusters around large fields. |
| **Cucurbits / Watermelon** | Essential (70–95%) | **1.0–3.0** | Separate male/female flowers need **8–12 morning visits** (06:00–11:00) and 500–1,000 pollen grains for symmetrical fruit. |
| **Coffee** (*Coffea arabica*) | Moderate–High | **1.0–2.0** | Post-rain mass bloom (7–10d after >15 mm rain); bee visitation lifts berry weight & uniformity ~20–25%. |
| **Cashew** (*Anacardium occidentale*) | High | **1.0–2.0** | Lack of pollinators causes severe flower drop; shade hives in hot coastal/dryland zones. |
| **Passionfruit** (*Passiflora edulis*) | High | **1.0–2.0** | Heavy sticky pollen; high-density honey bees supplement large carpenter bees (*Xylocopa*). |
| **Citrus** (*Citrus* spp.) | Variable (25–50%) | **0.5–1.5** | High-Brix nectar drives strong fidelity, bigger fruit, and premium monofloral citrus honey. |
| **Beans & Sesame** | Low–Mod (20–35%) | **0.5–1.0** | Tripping keeled legume flowers boosts pod set and reduces flower abortion. |
| **Almond / Apple / Blueberry** | Essential (90–100%) | **Almond 2–3 · Apple 1–2 · Blueberry 2–4+** | Introduce at **5–10% bloom**; never spray insecticides while colonies are active. |`,
  },
  {
    id: "spatial-hive-placement-decay",
    domain: "hive_placement",
    title: "Foraging Distance Decay Curve & Precision Hive Placement Geometry",
    keywords: [
      "hive placement",
      "spacing",
      "distance decay",
      "foraging range",
      "foraging radius",
      "central place",
      "cluster",
      "pallet",
      "cold spot",
      "edge effect",
      "cunningham",
      "where to place hives",
    ],
    citations: [
      "Cunningham et al. (2016), J. Appl. Ecol. 53:350–359 — V(d) = V0 * exp(-d / lambda)",
      "Garibaldi et al. (2013/2016), Science 339 & 351 — Saturating visitation-to-yield response",
      "Optimal Central-Place Foraging Theory (WUR / QMUL / FAO)",
    ],
    summaryMarkdown: `### 📍 Scientific Hive Placement & Foraging Distance Decay

Honey bees are **central-place foragers**: visitation intensity peaks near the hive and falls off non-linearly with distance following an exponential decay curve **V(d) = V₀ · e^(−d / λ)**.

- **Neighborhood Concentration:** 50–80% of pollination effort concentrates within **100–1,000 m** of the hive, with a sharp drop in crop visitation past **200–300 m** in uniform blocks.
- **Avoid Single-Corner Drops:** Lumping 40 hives in one corner creates an asymmetric yield gradient ("cold spots" at far rows) and forces neighbor competition.
- **Optimal Cluster Spacing:** Break colonies into pallets/groups of **4–8 Grade-A hives** spaced every **150–200 m** along perimeter and interior access roads so no plant is >150–200 m from a hive.
- **Introduction Timing (5–10% Bloom Rule):** Place hives at **5–10% open bloom**—not earlier—so scouts lock onto the target crop rather than surrounding weeds.
- **Entrance Orientation:** Face entrances **East / South-East (115°–135°)** with downwind windbreak shelter to initiate foraging 30–45 minutes earlier each morning.`,
  },
  {
    id: "beehive-architecture-cell-size",
    domain: "beehive_architecture",
    title: "Beehive Types (Langstroth, KTBH, Log Hive), Bee Space & 4.9 mm Cell Size",
    keywords: [
      "beehive",
      "beehives",
      "hive types",
      "langstroth",
      "ktbh",
      "kenyan top bar",
      "top bar",
      "log hive",
      "bee space",
      "cell size",
      "4.9mm",
      "4.9 mm",
      "5.4mm",
      "foundation",
      "scutellata",
      "absconding",
      "burr comb",
    ],
    citations: [
      "L.L. Langstroth Bee Space Principle (6–9 mm)",
      "East African Apiculture Management Standards for Apis mellifera scutellata",
      "Small-Cell (4.9 mm) vs. Commercial (5.4 mm) Comb Biology",
    ],
    summaryMarkdown: `### 🐝 Beehive Engineering & *Apis mellifera scutellata* Management

| Hive Type | Design & Yield | Key Engineering & Field Tradeoffs |
| :--- | :--- | :--- |
| **Langstroth Hive** | Vertical movable wired frames; **20–40+ kg/yr** | Highest honey yield via centrifugal extraction (empty combs returned intact). For *A. m. scutellata*, 11-frame adapted brood boxes prevent excess burr comb. |
| **Kenyan Top-Bar Hive (KTBH)** | Horizontal sloped trough; **20–30 kg/yr** | Low capital cost, ergonomic (no heavy box lifting), yields pure beeswax. Top-bar width MUST be **32–33 mm** for *A. m. scutellata* to keep combs straight; keep bars vertical in heat. |
| **Traditional Log Hive** | Hollowed log in tree canopy | Excellent thermal wood buffering in >38°C drylands, but fixed combs prevent non-destructive brood inspection. |

- **Bee Space (6–9 mm):** Exact corridor bees leave open; gaps >9 mm get filled with burr comb, gaps <6 mm get sealed with propolis.
- **4.9 mm Small Cell vs. 5.4 mm Foundation:** *A. m. scutellata* naturally builds **4.9–5.0 mm** worker cells. Matching 4.9 mm foundation (or foundationless KTBH) aligns with African bee anatomy and shortens capped brood development slightly, restricting *Varroa* reproduction.
- **Preventing Absconding:** Limit inspections to every 2–3 weeks, use cool white smoke gently, keep entrances narrow against hive beetles/robbers, and follow the **50/50 Ethical Harvest Rule** (never cut brood comb; leave half of stores for dearth resilience).`,
  },
  {
    id: "apiary-siting-location-science",
    domain: "apiary_siting",
    title: "Scientific Apiary Siting & Beehive Location Guidelines",
    keywords: [
      "apiary",
      "apiaries",
      "apiary location",
      "beehive location",
      "locations of beehives",
      "where to put",
      "site selection",
      "siting",
      "windbreak",
      "water source",
      "sunlight",
      "shade",
      "honey badger",
      "predator",
      "pesticide buffer",
      "neighbor",
      "drainage",
    ],
    citations: [
      "MAAREC / University of Delaware Apiary Siting Guidelines",
      "UF/IFAS, MSU & USU Extension Best Management Practices",
      "BeeYield Dryland Biosecurity Field Validation (Kibwezi, Kenya)",
    ],
    summaryMarkdown: `### 🗺️ Scientific Apiary Siting & Beehive Location Checklist (University Extension + Tropical Dryland)

1. **Sunlight & Orientation:** Full **morning sun** with entrances facing **East / South-East (115°–135°)** triggers early foraging. In hot tropical drylands (>35°C), pair morning sun with **dappled afternoon canopy shade** (e.g. Acacia/Neem trees cool hives up to 6°C). Avoid damp, dark woods that trigger Chalkbrood and EFB.
2. **Windbreak Protection:** Site behind natural tree lines, hedges, or slatted fences to shield entrances from >20 km/h gusts without trapping stagnant moist air.
3. **Freshwater Within 40–400 m:** Colonies need continuous clean water for larval jelly and evaporative cooling. Provide shaded troughs/buckets with floating corks or stones within 40 m in drylands so bees don't congregate at livestock troughs or neighbors' taps.
4. **Drainage & Elevation:** Avoid low-lying frost pockets or swampy bottomlands (rot & *Nosema* risk). Elevate hives **45–60 cm** on sturdy stands.
5. **Predator & Ant Biosecurity:** Use galvanized tin trunk collars (0% honey-badger loss proven over 5+ years), grease/oil ant traps on stand legs, and electric fencing in wildlife corridors.
6. **Human & Pesticide Buffers:** Set back **30–60 m (100–200 ft)** from public roads/livestock pens (or install a 2 m solid hedge/fence flyway barrier to force bees upward immediately). Maintain a **1.5–3 km (1–2 mile)** buffer from routinely sprayed monocultures, or enforce a strict **48-hour spray notice** and zero daytime spraying.
7. **All-Weather Vehicle Access:** Ensure year-round truck/pickup access for carrying heavy supers and night pollination moves.`,
  },
  {
    id: "honey-bee-diseases-ipm-complete",
    domain: "bee_diseases",
    title: "Complete Honey Bee Diseases, Parasites, Viruses & Organic IPM Protocols",
    keywords: [
      "disease",
      "diseases",
      "varroa",
      "afb",
      "american foulbrood",
      "efb",
      "european foulbrood",
      "nosema",
      "vairimorpha",
      "chalkbrood",
      "small hive beetle",
      "shb",
      "wax moth",
      "dwv",
      "deformed wing",
      "sacbrood",
      "tropilaelaps",
      "ipm",
      "alcohol wash",
      "ropy test",
      "oxalic",
      "formic",
      "thymol",
    ],
    citations: [
      "USDA-ARS Bee Research Laboratory Diagnostic Manual",
      "COLOSS Standard Methods for Apis mellifera Research",
      "NC State, Penn State & UF/IFAS Apiculture Extension",
    ],
    summaryMarkdown: `### 🛡️ Honey Bee Diseases, Pests & IPM Reference (USDA-ARS / COLOSS / University Extensions)

| Threat | Pathogen / Cause | Field Diagnosis | Evidence-Based IPM & Control |
| :--- | :--- | :--- | :--- |
| **Varroa Mite** | *Varroa destructor* | COLOSS **300-bee alcohol/soap wash** (action threshold **≥2–3%**; Grade-A pollination **<1.5%**); spotty brood, mites on bees. | Drone brood trapping, screened bottom boards, hygienic queens (VSH), organic **Oxalic Acid**, **Formic Acid**, or **Thymol** (never synthetic miticides during honey flow). |
| **American Foulbrood (AFB)** | *Paenibacillus larvae* (spore-forming) | Sunken, greasy, punctured cappings; coffee-brown melted larvae; **Ropy Test stretches ≥2.5 cm**; foul glue odor; hard black scale. | **Quarantine immediately.** Spores survive decades—burn infected frames/wax & scorch woodenware per statutory veterinary law. Do not mask with antibiotics. |
| **European Foulbrood (EFB)** | *Melissococcus plutonius* | Kills **uncapped** coiled 4–5d larvae; yellowish-brown twisted larvae; pasty/watery (not ropy); sour odor. | Re-queen with vigorous hygienic stock, strengthen weak colonies, feed syrup/pollen during dearth. |
| **Nosema** | *Vairimorpha apis* & *V. ceranae* | *N. apis*: dysentery spotting; *N. ceranae*: silent dwindling & poor buildup without spotting (microscope spore count). | Replace old dark combs, young queens, dry sunny siting, strong nutrition. |
| **Chalkbrood** | *Ascosphaera apis* (fungus) | Hard white/grey/black rattling "mummies" in cells & on bottom board; triggered by damp/chilled brood. | Improve ventilation, sunny dry location, re-queen hygienic stock. |
| **Small Hive Beetle (SHB)** | *Aethina tumida* | Fast dark beetles in corners; slimy fermented combs from larvae. | Strong colonies that patrol comb, narrow entrances, food-grade oil traps (Beetle Blaster), never leave wet supers exposed. |
| **Wax Moth** | *Galleria mellonella* / *Achroia grisella* | Silken webbing & tunnels in weak/abandoned combs. | Keep colonies strong; freeze stored comb 24–48h and store in dry, ventilated bee-tight stacks. |
| **Deformed Wing Virus (DWV)** | RNA virus vectored by *Varroa* | Shrivelled/stubby wings, crawling flightless bees at entrance. | **Control Varroa mites** below 1.5%—DWV collapses once the mite vector is suppressed. |`,
  },
  {
    id: "east-africa-kenya-apiculture-standards",
    domain: "east_africa_apiculture",
    title: "East African & Kenyan Apiculture (icipe Colony Loss, Forage Calendars & KEBS / Codex Honey Standards)",
    keywords: [
      "kenya",
      "east africa",
      "icipe",
      "colony loss",
      "forage calendar",
      "acacia",
      "croton",
      "grevillea",
      "eucalyptus",
      "kebs",
      "codex",
      "ks eas 36",
      "hmf",
      "moisture",
      "fermentation",
      "adulteration",
      "makueni",
      "kibwezi",
    ],
    citations: [
      "icipe Bee Health Programme & Sub-Saharan COLOSS Loss Surveys (2023/24)",
      "Kenya Bureau of Standards (KEBS) KS EAS 36:2020 Honey Specification",
      "Codex Alimentarius Standard for Honey (CXS 12-1981)",
    ],
    summaryMarkdown: `### 🌍 East African & Kenyan Apiculture Intelligence (icipe · KEBS · Codex)

- **Colony Loss Drivers (*icipe* 2023/24):** Kenya experiences **27.2%** active-season colony losses (regional average ~21%, higher in dryland shocks). Primary drivers: drought-induced dearth & absconding, wax moths, hive beetles, predatory ants, *Varroa*, bushfires, and declining wild swarm capture rates. Movable-frame hives consistently outperform fixed-comb hives in survival and honey yield.
- **Core East African Forage Calendar Species:**
  - ***Acacia* spp. (ASAL drylands — Makueni, Kibwezi, Kitui, Baringo):** Light, slow-crystallizing, high-value premium nectar flow.
  - ***Croton megalocarpus* & *Croton pseudopulchellus*:** Heavy seasonal pollen & nectar driving rapid brood expansion.
  - ***Grevillea robusta* & *Eucalyptus* spp.:** Reliable agroforestry bridge forage between peak crop blooms.
  - ***Coffee*, *Mango*, *Avocado*, *Sunflower*, *Dombeya*:** High-value commercial pollination & honeyflow anchors.
- **KEBS (KS EAS 36:2020) & Codex Alimentarius (CXS 12-1981) Quality Limits:**
  - **Moisture Content:** Hard legal ceiling **≤20.0%**; Export Grade A target **<18.5%** (BeeYield certified **16.8%**). Extracting uncapped honey >19–20% triggers yeast fermentation.
  - **HMF (Hydroxymethylfurfural):** **≤40 mg/kg** standard (up to 80 mg/kg tropical allowance). Spikes from overheating during extraction or sugar-syrup adulteration—always cold-extract **<35°C**.`,
  },
  {
    id: "scutellata-flight-biophysics-gdd",
    domain: "flight_biophysics",
    title: "Apis mellifera scutellata Flight Envelope, Weather Thresholds & Tropical Bloom GDD",
    keywords: [
      "flight",
      "flight temperature",
      "wind speed",
      "humidity",
      "nectar viscosity",
      "diurnal",
      "gdd",
      "growing degree days",
      "rainfall",
      "heat stress",
      "water cooling",
      "forage activity",
      "bee flight",
    ],
    citations: [
      "Vicens & Bosch (2000) / Heinrich (1996) — Honey bee flight energetics",
      "Tropical Apis mellifera scutellata Thermal & Evaporative Cooling Physiology",
    ],
    summaryMarkdown: `### ☀️ *Apis mellifera scutellata* Flight & Forage Activity Biophysics

- **Temperature Envelope:** Flight begins at **12–15°C**, scales rapidly above **18–20°C**, peaks at **20–35°C**, and persists up to **38–40°C** via lower wingbeat frequency and evaporative water-cooling (above 34–35°C, foragers divert heavily to water collection—place shaded water within 40 m).
- **Wind Speed Cutoff:** Optimal **<10 km/h** (<3 m/s); speeds above **23–25 km/h** (6.5–7.0 m/s) severely compress foraging radius (~50% drop) and halt flight due to metabolic drag and landing instability.
- **Relative Humidity & Nectar Viscosity:** Moderate RH (**40–75%**) keeps floral nectar fluid for fast uptake. Very dry air (**<30–35% RH**) desiccates exposed nectar into high-viscosity sugar, while **>88–90% RH** with rain suppresses flight.
- **Diurnal & Tropical Phenology:** In semi-arid East Africa, foraging peaks in **early morning (08:00–11:00)** and **late afternoon (16:00–18:00)** to avoid midday thermal extremes. Mass flowering is triggered by the interaction of **wet-season rainfall pulses** (>15–25 mm) and **cumulative Growing Degree Days (GDD)**.`,
  },
];

/**
 * Scores and retrieves the most relevant peer-reviewed corpus entries for a user query.
 */
export function retrieveScientificCorpusEntries(
  query: string,
  topK = 2
): ScientificCorpusEntry[] {
  const q = (query || "").trim().toLowerCase();
  if (!q) return [];

  const tokens = q
    .replace(/[^a-z0-9\s.-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scored = CEBA_SCIENTIFIC_CORPUS.map((entry) => {
    let score = 0;
    for (const kw of entry.keywords) {
      if (q.includes(kw)) {
        // Multi-word exact phrase hits score highest
        score += kw.includes(" ") ? 6 : 3;
      } else {
        for (const tok of tokens) {
          if (kw.includes(tok) && tok.length >= 4) score += 1;
        }
      }
    }
    return { entry, score };
  })
    .filter((item) => item.score >= 3)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topK).map((s) => s.entry);
}

/**
 * Formats retrieved peer-reviewed research & university extension references for Ceba AI RAG context.
 */
export function buildScientificRagContext(query?: string): string {
  const hits = query
    ? retrieveScientificCorpusEntries(query, 2)
    : [CEBA_SCIENTIFIC_CORPUS[0], CEBA_SCIENTIFIC_CORPUS[3]];
  if (hits.length === 0) return "";

  return [
    "[CEBA AI PEER-REVIEWED RESEARCH & UNIVERSITY EXTENSION KNOWLEDGE]:",
    ...hits.map(
      (h) =>
        `${h.summaryMarkdown}\n*Sources: ${h.citations.join(" | ")}*`
    ),
  ].join("\n\n");
}
