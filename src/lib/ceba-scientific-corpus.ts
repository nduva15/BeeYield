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
    | "flight_biophysics"
    | "swarming_biology"
    | "queen_nutrition"
    | "toxicology"
    | "iot_telemetry"
    | "pollination_contracts";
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
      "mzinga",
      "mizinga",
      "nyegere",
      "siafu",
    ],
    citations: [
      "MAAREC / University of Delaware Apiary Siting Guidelines",
      "UF/IFAS, MSU & USU Extension Best Management Practices",
      "East African Dryland Apiary Biosecurity Field Practices",
    ],
    summaryMarkdown: `### 🗺️ Scientific Apiary Siting & Beehive Location Checklist (University Extension + Tropical Dryland)

1. **Sunlight & Orientation:** Full **morning sun** with entrances facing **East / South-East (115°–135°)** triggers early foraging. In hot tropical drylands (>35°C), pair morning sun with **dappled afternoon canopy shade** (e.g. Acacia/Neem trees cool hives up to 6°C). Avoid damp, dark woods that trigger Chalkbrood and EFB.
2. **Windbreak Protection:** Site behind natural tree lines, hedges, or slatted fences to shield entrances from >20 km/h gusts without trapping stagnant moist air.
3. **Freshwater Within 40–400 m:** Colonies need continuous clean water for larval jelly and evaporative cooling. Provide shaded troughs/buckets with floating corks or stones within 40 m in drylands so bees don't congregate at livestock troughs or neighbors' taps.
4. **Drainage & Elevation:** Avoid low-lying frost pockets or swampy bottomlands (rot & *Nosema* risk). Elevate hives **45–60 cm** on sturdy stands.
5. **Predator & Ant Biosecurity:** Use galvanized tin trunk collars to deter honey badgers, grease/oil ant traps on stand legs against safari ants (*siafu*), and sturdy fencing in wildlife corridors.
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
      "kupe",
      "magonjwa ya nyuki",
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
      "asali",
      "masika",
      "vuli",
      "kiangazi",
      "kuchavusha",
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
  {
    id: "swarming-seeley-bait-hives-demaree",
    domain: "swarming_biology",
    title: "Swarming Biology, Seeley 40 L Bait Hives, Demaree Splits & Queen-Cell Diagnostics",
    keywords: [
      "swarm",
      "swarming",
      "bait hive",
      "swarm trap",
      "seeley",
      "demaree",
      "demaree split",
      "swarm cell",
      "supersedure",
      "lemongrass",
      "nasonov",
      "queen piping",
      "tooting",
      "quacking",
    ],
    citations: [
      "Seeley, T.D. (2010) Honeybee Democracy — Princeton Univ. Press & Cornell Extension",
      "Demaree (1892) Vertical Swarm-Control Split & Day-7 Audit Protocol",
    ],
    summaryMarkdown: `### 🐝 Swarming Control, Seeley 40 L Bait Hives & Demaree Splits

> **Summary / Verdict:** Stop reproductive swarming proactively via a **Demaree vertical split** with a **mandatory Day-7 upper-box queen-cell check**, and capture stray swarms using **Seeley-calibrated 40 L bait hives** mounted **3–5 m high** facing **South/Southeast** with **1–2 drops of lemongrass oil**.

| Parameter / Distinction | Verified Scientific Specification |
|---|---|
| **Seeley Bait-Hive Volume & Entrance** | **40 L cavity (1.0–1.5 cu ft)**, **10–15 cm² bottom entrance** facing South/SE, **3–5 m** off the ground, containing **1 dark old brood comb** + **1–2 drops lemongrass essential oil** (citral/geraniol Nasonov mimic). |
| **Swarm vs. Supersedure Cells** | **Swarm cells:** **8–20+ staggered cells** on **bottom frame edges** in a populous, congested hive. **Supersedure cells:** **1–3 large cells** on the **mid-frame brood face** in a colony replacing an aging/failing queen. |
| **Demaree 4-Step Split + Day 7** | Place queen on 1 open brood + 9 empty combs in bottom box → queen excluder → 1–2 honey supers → elevated brood frames on top → **inspect top box exact Day 7** to remove emergency queen cells or move them into mating nuclei. |`,
  },
  {
    id: "queen-rearing-laying-workers-degroot",
    domain: "queen_nutrition",
    title: "Queen Rearing (16-Day Cycle), Laying Workers vs. Drone Layers & De Groot Amino Acids",
    keywords: [
      "queen rearing",
      "16 day",
      "laying worker",
      "drone-laying queen",
      "drone laying queen",
      "amino acid",
      "de groot",
      "royal jelly",
      "syrup",
      "1:1",
      "2:1",
      "hmf",
      "pollen patty",
    ],
    citations: [
      "De Groot, A.P. (1953) Protein and Amino Acid Requirements of Apis mellifera",
      "Laidlaw & Page (1997) Queen Rearing and Bee Breeding",
    ],
    summaryMarkdown: `### 👑 Queen Development, Laying Worker Rescue & De Groot Essential Amino Acids

> **Summary / Verdict:** Queens emerge in **16 days** (grafting 12–24h larvae on Day 4; capped Day 8; transfer ripe cell Day 14), while **multiple eggs glued sideways on cell walls** identify **laying workers** rather than a centered single-egg **drone-laying queen**.

- **Caste Developmental Timelines (Egg → Emergence):** **Queen = 16 days** (15d *scutellata*) · **Worker = 21 days** · **Drone = 24 days**. Mating flights peak Days 22–26.
- **Laying Workers vs. Drone-Laying Queen:** Laying workers deposit **2–15+ eggs on cell walls** (never introduce a caged queen directly; shake bees **50+ m away** onto grass or introduce open young brood weekly / combine via newspaper). Drone-laying queens lay **1 centered egg per worker cell**—find/cull the failing queen first before requeening.
- **Syrup Physics & De Groot (1953) Amino Acids:** Feed **1:1 (w:w)** to stimulate wax/brood buildup and **2:1** for dearth stores, always dissolving sucrose **below 50°C** (boiling generates toxic HMF). Multi-floral pollen (or 15–20% protein patties) supplies all **10 essential amino acids** (*Thr, Val, Met, Ile, Leu, Phe, Lys, His, Arg, Trp*).`,
  },
  {
    id: "emerging-threats-tropilaelaps-cbpv-vespa",
    domain: "bee_diseases",
    title: "Emerging Threats: Tropilaelaps mercedesae, CBPV, Sacbrood, Stonebrood, Tracheal Mites & Vespa velutina",
    keywords: [
      "tropilaelaps",
      "cbpv",
      "chronic bee paralysis",
      "sacbrood",
      "sbv",
      "stonebrood",
      "aspergillus",
      "tracheal mite",
      "acarapis woodi",
      "vespa velutina",
      "yellow-legged hornet",
      "k-wing",
    ],
    citations: [
      "USDA-ARS & COLOSS BeeBook Vol. II (Tropilaelaps, CBPV, Viral & Fungal Pathology)",
      "EFSA Panel on Animal Health — Vespa velutina & Tropilaelaps Surveillance",
    ],
    summaryMarkdown: `### 🔬 Emerging Biosecurity & Pathology (*Tropilaelaps*, CBPV, SBV, Stonebrood, *Vespa velutina*)

> **Summary / Verdict:** Rapidly scurrying **elongated *Tropilaelaps mercedesae*** mites, **shiny hairless trembling bees (CBPV)**, **canoe-shaped tough fluid sacs (Sacbrood)**, **rock-hard greenish *Aspergillus* mummies (Stonebrood — wear N95 PPE)**, and **hovering *Vespa velutina*** hornets each require targeted non-contaminating intervention.

| Threat | Hallmark Field Diagnostic | Actionable Control & Biosecurity |
|---|---|---|
| ***Tropilaelaps mercedesae*** | **Elongated (<1 × 0.5 mm)** mites sprinting across comb (*Varroa* is crab-shaped 1.1 × 1.6 mm); perforated brood & wingless bees. | **Notifiable pathogen**—induce **14–21 day brood break** (queen caging) + approved organic acid strips. |
| **CBPV (Chronic Bee Paralysis)** | Syndrome 1: trembling crawlers. Syndrome 2: **shiny hairless black bees** harassed by guards. | Reduce crowding/robbing, shook-swarm onto clean comb, ventilate, requeen with hygienic stock. |
| **Sacbrood / Stonebrood / Tracheal Mite** | **SBV:** tough fluid leather sac. **Stonebrood:** hard yellow-green *Aspergillus* mummies. **Tracheal mite:** **K-wing** at cool dawn. | SBV: requeen hygienic stock. Stonebrood: **N95 mask + burn severe combs**. Tracheal mite: menthol (>18°C) or vegetable-oil patties. |
| ***Vespa velutina*** | Hornets **hover 20–40 cm off entrances**, triggering colony foraging lockdown. | Fit **5.5 mm wire entrance muzzles**, deploy **electric hornet harps**, and trap spring foundress queens. |`,
  },
  {
    id: "pesticide-ld50-fungicide-p450-synergy",
    domain: "toxicology",
    title: "Pesticide Toxicology: 48h LD50 Tiers, Fungicide CYP450 Synergy & Zero-Kill Mitigation",
    keywords: [
      "pesticide",
      "insecticide",
      "neonicotinoid",
      "imidacloprid",
      "clothianidin",
      "thiamethoxam",
      "pyrethroid",
      "fungicide",
      "chlorothalonil",
      "propiconazole",
      "ld50",
      "p450",
      "bee kill",
      "sublethal",
    ],
    citations: [
      "UC IPM Bee Precaution Pesticide Ratings",
      "Johnson et al. (2013) PLOS ONE — Fungicide Inhibition of Honey Bee Cytochrome P450",
    ],
    summaryMarkdown: `### ☣️ Pesticide Toxicology, CYP450 Fungicide Synergy & Grower Mitigation

> **Summary / Verdict:** Extreme acute toxicity occurs at **<0.15 µg/bee** (neonicotinoids & pyrethroids), while **DMI fungicides** (propiconazole, tebuconazole, chlorothalonil) block **Cytochrome P450 (CYP9Q)** enzymes and amplify insecticide/miticide lethality up to **100–1,000×**.

- **Acute 48h LD50 Reference:** **Neonicotinoids** (Imidacloprid/Clothianidin/Thiamethoxam: **0.004–0.06 µg/bee**, systemic in nectar, pollen & guttation; causes homing loss). **Pyrethroids** (Cypermethrin/Lambda-cyhalothrin/Deltamethrin: **0.02–0.13 µg/bee**). **Organophosphates/Carbamates** (Chlorpyrifos/Carbaryl: **0.06–0.4 µg/bee**).
- **Mandatory Zero-Kill Protocol:** Give **48–72h advance notice**, mow flowering weeds underneath before spraying, spray **strictly dusk-to-dawn (19:00–05:30)** below flight temperature, and **never tank-mix DMI fungicides with pyrethroids or neonicotinoids**. Collect >=100 frozen bees (-20°C) in foil if an acute spray kill occurs.`,
  },
  {
    id: "precision-apiculture-meikle-telemetry",
    domain: "iot_telemetry",
    title: "Precision Apiculture IoT: Meikle 25h Weight Detrending, Brood 34.5–35.5°C & NDIR CO2",
    keywords: [
      "meikle",
      "25h",
      "detrending",
      "hive scale",
      "weight",
      "co2",
      "ndir",
      "brood temperature",
      "telemetry",
      "iot",
      "apisense",
      "plip",
      "framesense",
      "beevision",
    ],
    citations: [
      "Meikle, W.G. et al. (2016, 2018, 2022) Apidologie & PLOS ONE — Continuous Hive Weight & CO2 Monitoring",
      "Cecchi et al. (2020) — Multi-Sensor Precision Apiculture",
    ],
    summaryMarkdown: `### 📡 Precision Apiculture Telemetry (Meikle 25h Detrending · Brood °C · NDIR CO₂)

> **Summary / Verdict:** Detrending continuous scale weights via **Meikle's 25-hour centered running average** isolates **net daily food storage** from **within-day forager departure amplitude**, while brood core stability (**34.5–35.5°C**) and **NDIR CO₂ cycles** detect swarming or spray kills days early.

- **Meikle 25h Weight Detrending:** \`Detrended(t) = Raw(t) - Mean(t-12h .. t+12h)\`. A sharp **-1.5 to -3.0 kg drop in <4h** confirms swarm departure; a flat daytime departure sine wave (<0.05 kg) on warm sunny mornings signals **spray kill, robbing lockdown, or acute paralysis**.
- **Sensor Action Thresholds:** Brood temp **34.5–35.5°C** (flag **<32.5°C** chilled brood or **>36.8°C** thermal stress) · Internal RH **50–65%** (flag **>78%** moisture) · NDIR CO₂ **400–5,000 ppm** (flag >10,000 ppm ventilation/stress). Confirm visual diagnosis with **BeeVision & FrameSense Image AI** and **PLIP scale telemetry** before opening frames.`,
  },
  {
    id: "wild-pollinator-synergy-and-contracts",
    domain: "pollination_contracts",
    title: "Wild + Managed Pollinator Synergy (Garibaldi), Pollination Contracts & Yield Audits",
    keywords: [
      "garibaldi",
      "wild pollinator",
      "meliponula",
      "stingless bee synergy",
      "pollination contract",
      "colony grade",
      "grade-a",
      "yield audit",
      "fruit set",
      "pesticide indemnity",
    ],
    citations: [
      "Garibaldi et al. (2013) Science — Wild Pollinators Enhance Fruit Set Across 41 Cropping Systems",
      "Sagili & Burgett (OSU) — Commercial Pollination Contract & Grade Standards",
    ],
    summaryMarkdown: `### 🤝 Wild + Managed Pollinator Synergy & Commercial Pollination Contracts

> **Summary / Verdict:** Pairing **Grade-A managed honey bee colonies (>=12–16 bee frames, >=6 brood frames)** with preserved wild-pollinator hedgerows (*Garibaldi et al., Science 2013*) doubles cross-row fruit-set reliability, protected by verifiable **FrameSense pre-placement audits** and **48h pesticide indemnity clauses**.

- **Multi-Guild Synergy (*Science* 2013):** Wild bees (*Meliponula* stingless bees, *Xylocopa* carpenter bees, solitary bees) startle honey bees into crossing cultivar rows rather than walking one row, lifting fruit set across 41 global cropping systems.
- **Commercial Contract Standard:** Demand **Grade-A Frame Equivalents** verified via **10–20% FrameSense frame scans** at placement (**10–20% open bloom**), prompt exit at **>=90% petal drop**, **PLIP telemetry sharing**, and a **21–30 day post-bloom fruit-set & seed-count audit**.`,
  },
];

/**
 * Scores and retrieves the most relevant peer-reviewed corpus entries for a user query.
 */
export function retrieveScientificCorpusEntries(
  query: string,
  topK = 3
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
    ? retrieveScientificCorpusEntries(query, 3)
    : [CEBA_SCIENTIFIC_CORPUS[0], CEBA_SCIENTIFIC_CORPUS[3], CEBA_SCIENTIFIC_CORPUS[7]];
  if (hits.length === 0) return "";

  return [
    "[CEBA AI PEER-REVIEWED RESEARCH & UNIVERSITY EXTENSION KNOWLEDGE]:",
    ...hits.map(
      (h) =>
        `${h.summaryMarkdown}\n*Sources: ${h.citations.join(" | ")}*`
    ),
  ].join("\n\n");
}
