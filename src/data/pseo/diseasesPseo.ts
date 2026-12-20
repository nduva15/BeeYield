import { beeHealthData, type SymptomDetail } from "@/data/beeHealthData";

export type DiseaseCategory = "Parasite" | "Bacterial" | "Fungal" | "Viral" | "Pest";

export interface DiseaseFaqItem {
  question: string;
  answer: string;
}

export interface DiseasePseoEntry {
  slug: string;
  sourceKey: keyof typeof beeHealthData;
  name: string;
  title: string;
  metaDescription: string;
  category: DiseaseCategory;
  scientificName: string;
  signs: string;
  symptoms: string;
  detection: string;
  treatment: string;
  prevention: string;
  transmission: string;
  riskLevel: SymptomDetail["riskLevel"];
  steps: string[];
  summaryAnswer: string;
  sensorSignature: string;
  eastAfricaNotes: string;
  differentialSlugs: string[];
  relatedBlogSlug: string;
  relatedBlogTitle: string;
  faqs: DiseaseFaqItem[];
}

interface DiseasePseoSeed {
  slug: string;
  sourceKey: string;
  name: string;
  scientificNameFallback?: string;
  title: string;
  metaDescription: string;
  category: DiseaseCategory;
  summaryAnswer: string;
  sensorSignature: string;
  eastAfricaNotes: string;
  differentialSlugs: string[];
  relatedBlogSlug: string;
  relatedBlogTitle: string;
  faqs: DiseaseFaqItem[];
}

const DISEASE_PSEO_SEEDS: DiseasePseoSeed[] = [
  {
    slug: "varroa-destructor",
    sourceKey: "Varroa Destructor (Generic)",
    name: "Varroa Destructor",
    title: "Varroa Destructor: Signs, Testing & IPM",
    metaDescription:
      "Identify Varroa destructor mites fast with alcohol wash thresholds, organic acid IPM treatments, and early IoT sensor detection for East African hives.",
    category: "Parasite",
    summaryAnswer:
      "Varroa destructor is a parasitic mite that feeds on honey bee fat bodies and vectors lethal viruses such as DWV. Confirm infestation with a 300-bee alcohol wash (>3% triggers action) and treat using integrated organic acids, thymol, or amitraz rotated with VSH genetics and drone culling.",
    sensorSignature:
      "Apisense tracks subtle brood-chamber thermal instability and elevated humidity as pupae weaken. BeeSound flags rising agitation harmonics and declining foraging flight rhythms, while BeeVision counts phoretic mites and damaged wing emergence on entrance and frame captures before colony crash.",
    eastAfricaNotes:
      "Apis mellifera scutellata colonies in Makueni and Kibwezi often show stronger grooming and shorter post-capping periods than European bees, keeping some feral hives resilient. However, commercial pollination yards with high hive density and dry-season dearth still face rapid mite spikes through robbing and drifting.",
    differentialSlugs: ["deformed-wing-virus", "nosema-ceranae", "american-foulbrood"],
    relatedBlogSlug: "varroa-treatment-guide-methods-timing-and-best-practices",
    relatedBlogTitle: "Varroa Treatment Guide: Methods, Timing & Best Practices",
    faqs: [
      {
        question: "What Varroa mite count requires immediate treatment?",
        answer:
          "A 300-bee alcohol wash exceeding 3% (9 or more mites) signals a critical threshold requiring prompt IPM treatment. Keeping levels under 1% protects emerging brood from viral amplification.",
      },
      {
        question: "How do Varroa mites spread between hives in an apiary?",
        answer:
          "Mites spread horizontally through drifting foragers, robbing of collapsing colonies, and inter-apiary transport of infested brood frames or nuclei.",
      },
      {
        question: "What are the most effective organic Varroa treatments?",
        answer:
          "Organic acids such as oxalic acid and formic acid, plus thymol-based treatments, suppress mites with minimal wax residue when rotated alongside drone brood culling and hygienic queens.",
      },
      {
        question: "Can IoT hive sensors detect Varroa pressure early?",
        answer:
          "Yes. Continuous brood-temperature drift, abnormal acoustic frequency profiles, and visual frame screening flag stress weeks before classic Parasitic Mite Syndrome or crippled bees appear.",
      },
    ],
  },
  {
    slug: "american-foulbrood",
    sourceKey: "American Foulbrood (AFB)",
    name: "American Foulbrood (AFB)",
    title: "American Foulbrood (AFB): Signs & Control",
    metaDescription:
      "Spot American Foulbrood (Paenibacillus larvae) using the Rope Test, sunken capping cues, and strict biosecurity steps to protect commercial bee yards.",
    category: "Bacterial",
    summaryAnswer:
      "American Foulbrood (AFB) is a fatal, spore-forming bacterial disease of honey bee brood caused by Paenibacillus larvae. Diagnosis relies on sunken perforated cappings, decayed-fish odor, and a positive Rope Test; confirmed hives must be reported to an apiary inspector and destroyed by incineration to halt spore spread.",
    sensorSignature:
      "Apisense gas and VOC arrays detect atypical brood-nest fermentation and decay odors alongside sustained cooling drops around dead, perforated brood patches. BeeVision highlights sunken, dark cappings and irregular brood patterns during routine frame scans.",
    eastAfricaNotes:
      "In warm, dry Kenyan apiaries like Makueni, robbing pressure during prolonged droughts accelerates AFB spore movement across tightly spaced yards. Strict tool scorching, avoiding shared extracted comb from unknown sources, and rapid quarantine prevent catastrophic losses across neighboring smallholder hives.",
    differentialSlugs: ["european-foulbrood", "sacbrood-virus", "chalkbrood"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "How do you perform the Rope Test for American Foulbrood?",
        answer:
          "Insert a clean matchstick into a sunken, dark capped cell containing coffee-brown larval remains, stir gently, and pull slowly outward. If the tissue stretches into a glossy, elastic thread (rope), AFB is strongly suspected.",
      },
      {
        question: "Why can't American Foulbrood spores be cured with antibiotics?",
        answer:
          "Paenibacillus larvae spores remain viable in wax, soil, and woodenware for decades. Antibiotics only mask active symptoms without killing spores, allowing rapid relapse and spread via robbing.",
      },
      {
        question: "How is AFB different from European Foulbrood?",
        answer:
          "AFB kills pupae mostly after capping, produces a positive Rope Test and decayed-fish odor, and requires incineration. EFB kills larvae before capping in a twisted C-shape with a sour smell and is non-ropy.",
      },
      {
        question: "How should beekeeping equipment be sterilized after suspected AFB?",
        answer:
          "Burn infected bees, comb, and wooden frames inside a pit per local regulations. Scorch non-combustible hive bodies and flame-sterilize hive tools before visiting healthy apiaries.",
      },
    ],
  },
  {
    slug: "european-foulbrood",
    sourceKey: "European Foulbrood (EFB)",
    name: "European Foulbrood (EFB)",
    title: "European Foulbrood (EFB): Signs & Care",
    metaDescription:
      "Recognize European Foulbrood (Melissococcus plutonius) by twisted yellow larvae and sour odor. Learn shook swarm, feeding, and re-queening recovery steps.",
    category: "Bacterial",
    summaryAnswer:
      "European Foulbrood (EFB) is a bacterial brood disease caused by Melissococcus plutonius that kills uncapped larvae, leaving them twisted in a yellow-brown C-shape with a sour, yeasty smell. Manage EFB by boosting colony nutrition, executing a shook swarm or brood break, and re-queening with hygienic stock.",
    sensorSignature:
      "Apisense monitors brood-nest temperature volatility and elevated CO2 fluctuations as nurse bees abandon stressed larvae. BeeSound picks up increased fanning and restless brood-care acoustics when spotty brood patterns emerge.",
    eastAfricaNotes:
      "EFB frequently surfaces in East African Apis mellifera scutellata colonies following erratic rains or sudden pollen shortages between acacia and mango bloom cycles. Timely supplemental protein feeding and strong colony siting in Kibwezi help workers clear infected larvae naturally.",
    differentialSlugs: ["american-foulbrood", "sacbrood-virus", "chalkbrood"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "What are the earliest field signs of European Foulbrood?",
        answer:
          "Look for a spotty brood pattern and uncapped larvae that lose their pearly white sheen, turning yellow or brown and twisting into an abnormal C-shape with a sour, yeasty odor.",
      },
      {
        question: "Does European Foulbrood pass the Rope Test?",
        answer:
          "No. EFB-infected larvae appear melted or rubbery rather than forming the long, elastic coffee-brown thread characteristic of American Foulbrood.",
      },
      {
        question: "Can a colony recover from EFB without antibiotics?",
        answer:
          "Often yes. Mild cases can be cleared by strengthening nutrition with syrup and pollen, removing heavily infected frames, introducing a brief brood break (shook swarm), and re-queening.",
      },
      {
        question: "What triggers EFB outbreaks in commercial apiaries?",
        answer:
          "Nutritional stress, chilling of brood, high nurse-bee workload, and seasonal pollen dearth weaken larval immunity and allow Melissococcus plutonius to multiply rapidly.",
      },
    ],
  },
  {
    slug: "chalkbrood",
    sourceKey: "Chalkbrood",
    name: "Chalkbrood",
    title: "Chalkbrood in Bees: Mummies & Control",
    metaDescription:
      "Identify chalkbrood (Ascosphaera apis) white and grey mummies on the bottom board. Fix dampness, boost airflow, and strengthen colonies with proven steps.",
    category: "Fungal",
    summaryAnswer:
      "Chalkbrood is a fungal brood disease caused by Ascosphaera apis that turns larvae into hard, white or grey chalk-like mummies often found on the bottom board and hive entrance. Resolve it by scraping debris, improving hive ventilation, tilting hives forward for drainage, and removing heavily infected frames.",
    sensorSignature:
      "Apisense flags persistent high relative humidity (>75%) paired with brood-edge chilling (<32°C), the exact microclimate that activates Ascosphaera apis spores. BeeVision helps spot chalky mummies on landing boards and bottom-board inspection photos.",
    eastAfricaNotes:
      "During Kenya's long and short rainy seasons, shaded or low-lying apiary sites around Makueni trap ground moisture inside timber hives. Raising Langstroth stands off damp soil and clearing overhanging bush sharply reduces chalkbrood recurrence.",
    differentialSlugs: ["stonebrood", "european-foulbrood", "sacbrood-virus"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "What do chalkbrood mummies look like?",
        answer:
          "They are hard, shrunken, chalk-like larval remains (white when uninfected by fruiting bodies, or speckled grey-black when fungal spores are present) scattered in cells or on the bottom board.",
      },
      {
        question: "Is chalkbrood fatal to a honey bee colony?",
        answer:
          "Rarely on its own, though severe infections reduce worker population and honey yield. Strong colonies usually outgrow chalkbrood once dry airflow and warmth are restored.",
      },
      {
        question: "Why do some hives keep getting chalkbrood?",
        answer:
          "Damp or shaded apiary sites, poor bottom-board drainage, chilled brood after cold snaps, and genetics with low hygienic uncapping behavior allow fungal spores to persist.",
      },
      {
        question: "How quickly should infected frames be removed?",
        answer:
          "Scrape mummies from the bottom board immediately and replace badly affected old comb when strengthening the colony or rotating out dark brood frames.",
      },
    ],
  },
  {
    slug: "stonebrood",
    sourceKey: "Stonebrood",
    name: "Stonebrood",
    title: "Stonebrood (Aspergillus): Risks & Action",
    metaDescription:
      "Learn how to spot stonebrood (Aspergillus flavus) rock-hard mummies, protect human lungs from airborne spores, and restore dry airflow across your apiary.",
    category: "Fungal",
    summaryAnswer:
      "Stonebrood is a rare but high-risk fungal disease caused by Aspergillus flavus that kills both larvae and adults, leaving rock-hard greenish-yellow mummies. Always wear a mask during inspection due to human lung irritation risk, incinerate severely infected frames, improve drainage, and relocate hives into full sun.",
    sensorSignature:
      "Apisense detects prolonged high internal humidity combined with stagnant airflow and mold-linked VOC spikes. Early thermal drops warn of adult paralysis and dwindling brood warmth before visible greenish conidiophores coat the comb.",
    eastAfricaNotes:
      "Although uncommon in arid Kibwezi zones, damp riverine apiaries and poorly stored pollen combs during wet months can harbor Aspergillus flavus. Keeping hives elevated on zinc-collared stands in bright sunlight prevents moldy pollen traps.",
    differentialSlugs: ["chalkbrood", "american-foulbrood", "nosema-ceranae"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "Is stonebrood dangerous to beekeepers?",
        answer:
          "Yes. Aspergillus flavus carries zoonotic risk and can cause human lung irritation or respiratory infection if airborne spores are inhaled. Always wear a protective mask when handling suspected frames.",
      },
      {
        question: "How can you tell stonebrood apart from chalkbrood?",
        answer:
          "Chalkbrood produces white-to-grey, relatively brittle larval mummies. Stonebrood produces rock-hard greenish-yellow mummies and can also kill and paralyze adult honey bees.",
      },
      {
        question: "What causes stonebrood to appear in a hive?",
        answer:
          "Moldy pollen stores, damp or deeply shaded hive locations, poor water drainage, and airborne fungal spores entering weakened colonies.",
      },
      {
        question: "What is the safest treatment for severe stonebrood?",
        answer:
          "Put on a mask, remove and incinerate heavily infected frames, sanitize equipment, maximize hive ventilation, and move the stand into a dry, full-sun location.",
      },
    ],
  },
  {
    slug: "nosema-ceranae",
    sourceKey: "Nosema ceranae (Disappearing)",
    name: "Nosema ceranae",
    title: "Nosema ceranae: Silent Collapse Guide",
    metaDescription:
      "Detect Nosema ceranae disappearing syndrome without dysentery. Use PCR testing, protein nutrition, and stress reduction to protect foraging bee lifespans.",
    category: "Fungal",
    summaryAnswer:
      "Nosema ceranae is a microsporidian fungal pathogen that damages the adult bee midgut and suppresses immunity, causing quiet dwindling without obvious dysentery. Confirm via PCR or quantitative microscopy, keep colonies strong with diverse pollen and probiotics, and minimize pesticide and transport stress.",
    sensorSignature:
      "Apisense hive scales record gradual biomass decline without sudden robbing drops, while entrance traffic sensors show fewer returning foragers. BeeSound detects weakened, thinner chorus energy compared to healthy peak-bloom colonies.",
    eastAfricaNotes:
      "Commercial orchard pollination moves expose East African colonies to pesticide mixtures and temporary forage monocultures that amplify Nosema ceranae immune fatigue. Providing clean shared waterers and diverse native flora borders keeps gut immunity strong.",
    differentialSlugs: ["varroa-destructor", "deformed-wing-virus", "stonebrood"],
    relatedBlogSlug: "beeyield-x-apisense-partnership-20-devices-live-in-field",
    relatedBlogTitle: "BeeYield x Apisense Partnership: 20 Devices Live in Field",
    faqs: [
      {
        question: "Why is Nosema ceranae called the disappearing disease?",
        answer:
          "Unlike classic Nosema apis, it rarely leaves brown dysentery streaks on the hive face. Infected foragers simply fail to return from flight, causing the adult population to dwindle silently.",
      },
      {
        question: "How is Nosema ceranae accurately diagnosed?",
        answer:
          "Field inspection alone cannot confirm it. Definitive diagnosis requires laboratory PCR testing or quantitative spore-count microscopy of sampled adult foragers.",
      },
      {
        question: "How do beekeepers prevent Nosema ceranae spread?",
        answer:
          "Maintain clean water sources, minimize drifting and pesticide exposure, buy disease-free queens, and ensure diverse pollen nutrition across every bloom gap.",
      },
      {
        question: "What supports a hive affected by Nosema ceranae?",
        answer:
          "Keep colonies populous and low-stress, supplement with quality protein and vetted probiotics during dearth periods, and rotate old dark comb on a regular schedule.",
      },
    ],
  },
  {
    slug: "small-hive-beetle",
    sourceKey: "Small Hive Beetle",
    name: "Small Hive Beetle (SHB)",
    scientificNameFallback: "Aethina tumida",
    title: "Small Hive Beetle: Traps & Prevention",
    metaDescription:
      "Stop Small Hive Beetle (Aethina tumida) slime-outs and honey fermentation. Deploy oil traps, full-sun siting, and strong bee-to-comb ratios fast.",
    category: "Pest",
    summaryAnswer:
      "Small Hive Beetle (Aethina tumida) is an invasive scavenger pest whose larvae tunnel through comb, ferment honey, and trigger slimy frames and colony absconding. Control SHB with in-hive oil traps, ground drenching, freezing infested frames, full-sun hive placement, and maintaining a strong bee-to-comb ratio.",
    sensorSignature:
      "Apisense VOC sensors detect early acetic/fermentation odors from slimed honey frames, while BeeVision monitors dark beetle silhouettes patrolling entrance cracks and top bars. Sudden scale weight loss warns of imminent absconding.",
    eastAfricaNotes:
      "Native to sub-Saharan Africa, Aethina tumida co-evolved with Apis mellifera scutellata, which aggressively corrals beetles with propolis jails. Still, weakened hives, wet sandy-loam soils, or unguarded empty supers during Makueni dry spells invite rapid slime-outs.",
    differentialSlugs: ["wax-moth", "american-foulbrood", "varroa-destructor"],
    relatedBlogSlug: "beeyield-problem-solution-technology-guide-2026",
    relatedBlogTitle: "BeeYield Problem-Solution & Technology Guide 2026",
    faqs: [
      {
        question: "What causes a Small Hive Beetle slime-out?",
        answer:
          "When adult bees cannot patrol all comb space, beetle larvae hatch in pollen and brood frames, defecating in honey and introducing yeast that ferments stores into a foul, runny slime.",
      },
      {
        question: "Why does moving hives to full sun deter hive beetles?",
        answer:
          "Adult beetles prefer cool, shaded interiors and moist soil for pupation. Full-sun siting dries surrounding soil and helps healthy bees police the hive more actively.",
      },
      {
        question: "How do you salvage frames with early SHB eggs or larvae?",
        answer:
          "Remove affected frames promptly and freeze them solid for 24 to 48 hours to kill eggs and larvae. Heavily slimed comb should be washed or rendered rather than returned wet.",
      },
      {
        question: "What is the best preventive ratio against Small Hive Beetle?",
        answer:
          "Avoid over-supering. Keep a tight bee-to-comb ratio so workers densely cover every frame, seal cracks with propolis, and run oil traps along top bars in high-pressure yards.",
      },
    ],
  },
  {
    slug: "wax-moth",
    sourceKey: "Greater Wax Moth",
    scientificNameFallback: "Galleria mellonella",
    title: "Wax Moth Control: Webbing & Storage",
    metaDescription:
      "Eliminate Greater Wax Moth (Galleria mellonella) silken tunnels and frass. Freeze drawn comb, apply BT safely, and keep strong colonies protected.",
    category: "Pest",
    summaryAnswer:
      "Greater Wax Moth (Galleria mellonella) lays eggs in dark wax comb, where larvae chew silken tunnels, scatter dark frass, and cause bald brood in weak colonies. Stop damage by removing infested frames, freezing comb, applying Bacillus thuringiensis (BT) in storage, and maintaining strong populous colonies.",
    sensorSignature:
      "BeeVision flags silken webbing, dark frass trails, and bald-brood cell patterns on inspection imagery. Apisense load-cell trends expose weak, dwindling bee coverage that creates ideal openings for nocturnal moth entry.",
    eastAfricaNotes:
      "Warm year-round temperatures in Kibwezi and Makueni allow Galleria mellonella to reproduce continuously without a winter freeze. Stored Langstroth supers and empty hives must be kept well-lit, ventilated, and regularly inspected to avoid total comb destruction.",
    differentialSlugs: ["small-hive-beetle", "varroa-destructor", "chalkbrood"],
    relatedBlogSlug: "beeyield-problem-solution-technology-guide-2026",
    relatedBlogTitle: "BeeYield Problem-Solution & Technology Guide 2026",
    faqs: [
      {
        question: "Do wax moths destroy healthy, strong honey bee hives?",
        answer:
          "Rarely. Greater Wax Moth is primarily a secondary pest that explodes when a colony is already weakened by Varroa, queenlessness, starvation, or excess unpatrolled comb.",
      },
      {
        question: "How do you identify Greater Wax Moth damage on frames?",
        answer:
          "Look for dense silken tunnels laced through dark comb, pellet-like black frass along the bottom board, chewed cell walls, and white cocoon clusters wedged into wooden frame edges.",
      },
      {
        question: "What is the safest way to protect stored drawn comb?",
        answer:
          "Freeze frames first to kill hidden eggs, then store supers stacked with strong airflow and bright light exposure, or treat with approved BT (Bacillus thuringiensis) products.",
      },
      {
        question: "How does bald brood relate to wax moth larvae?",
        answer:
          "Wax moth larvae tunneling beneath capped worker pupae irritate nurses into uncapping the cells, leaving rows of exposed white pupal heads known as bald brood.",
      },
    ],
  },
  {
    slug: "deformed-wing-virus",
    sourceKey: "Deformed Wing Virus (DWV)",
    name: "Deformed Wing Virus (DWV)",
    title: "Deformed Wing Virus (DWV): Signs & Fix",
    metaDescription:
      "Understand Deformed Wing Virus (DWV-A/B) shriveled wings, its direct link to Varroa destructor mites, and how aggressive mite suppression saves colonies.",
    category: "Viral",
    summaryAnswer:
      "Deformed Wing Virus (DWV-A/B) is a honey bee virus primarily vectored by Varroa destructor mites, causing emerging bees to have shriveled wings, truncated abdomens, and shortened lifespans. There is no direct antiviral cure; save the colony by running an alcohol wash, applying aggressive Varroa control, and re-testing mite counts.",
    sensorSignature:
      "BeeVision identifies emerging workers with shriveled, crumpled wings and truncated abdomens on frame and landing-board captures. Apisense correlates falling foraging flight volume and brood-temp instability with rising acoustic stress markers.",
    eastAfricaNotes:
      "Even resilient Africanized and scutellata stocks suffer DWV amplification when Varroa counts climb during dry-season brood shifts or intensive pollination contracts. Monitoring mite counts prior to mango and avocado bloom protects peak field-force longevity.",
    differentialSlugs: ["varroa-destructor", "nosema-ceranae", "sacbrood-virus"],
    relatedBlogSlug: "varroa-treatment-timeline-when-beekeepers-treat-and-what-delays-cost",
    relatedBlogTitle: "Varroa Treatment Timeline: What Delays Actually Cost",
    faqs: [
      {
        question: "Can honey bees recover from Deformed Wing Virus?",
        answer:
          "Individual bees born with shriveled wings cannot recover and die early. However, the colony rebounds once Varroa mites are knocked below 1% so subsequent brood emerges healthy.",
      },
      {
        question: "How is Deformed Wing Virus transmitted?",
        answer:
          "Varroa destructor is the primary vector, injecting DWV directly into developing pupae while feeding. Vertical transmission from infected queens or drones also occurs at lower levels.",
      },
      {
        question: "Does seeing one bee with deformed wings mean collapse?",
        answer:
          "Even a handful of visibly deformed bees indicates high underlying Varroa pressure. Treat immediately after confirming mite load with an alcohol wash.",
      },
      {
        question: "What genetics help reduce DWV impact?",
        answer:
          "Selecting Varroa Sensitive Hygiene (VSH) queens that detect and uncap mite-infested brood interrupts mite reproduction and sharply lowers DWV transmission.",
      },
    ],
  },
  {
    slug: "sacbrood-virus",
    sourceKey: "Sacbrood Virus (SBV)",
    name: "Sacbrood Virus (SBV)",
    title: "Sacbrood Virus (SBV): Signs & Recovery",
    metaDescription:
      "Identify Sacbrood Virus (SBV) fluid-filled larvae in upright cells. Learn when colonies self-resolve and how frame rotation breaks the brood cycle.",
    category: "Viral",
    summaryAnswer:
      "Sacbrood Virus (SBV) is a low-risk viral disease of honey bee larvae that causes failed pupation inside a pointed, fluid-filled upright sac. Most colonies self-resolve; speed recovery by removing heavily infected frames, stimulating brood care with syrup, cycling old wax, and favoring hygienic queens.",
    sensorSignature:
      "BeeVision spots uncapped cells containing upright, slipper-shaped larval sacs with pointed heads. Apisense tracks mild brood-patch thermal dips that distinguish localized SBV from acute, systemic bacterial collapse.",
    eastAfricaNotes:
      "In Kenya's seasonal foraging rhythm, mild Sacbrood occasionally appears during sudden nectar-flow transitions when nurse bees are stretched thin. Strong Apis mellifera scutellata colonies rapidly uncap and clear affected larvae once steady pollen resumes.",
    differentialSlugs: ["european-foulbrood", "american-foulbrood", "chalkbrood"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "How do you identify Sacbrood Virus in the field?",
        answer:
          "Infected larvae fail to pupate and die stretched upright in their cell with a darkened, pointed head. Gently lifted with tweezers, the outer skin holds together like a tiny fluid-filled sac.",
      },
      {
        question: "Is Sacbrood Virus contagious like American Foulbrood?",
        answer:
          "No. While nurse bees can spread SBV via ingestion, it is far less destructive than AFB, carries no foul decayed-fish odor, and usually clears without colony destruction.",
      },
      {
        question: "When should you intervene for Sacbrood?",
        answer:
          "Light cases self-resolve. If many frames are affected, remove the worst combs, feed light syrup to stimulate cleaning, and introduce a brief brood break or hygienic queen.",
      },
      {
        question: "How does wax rotation prevent Sacbrood recurrence?",
        answer:
          "Replacing old, darkened brood comb removes accumulated pathogens and encourages fresher, more hygienic brood-rearing conditions year-round.",
      },
    ],
  },
];

function buildDiseasePseoEntry(seed: DiseasePseoSeed): DiseasePseoEntry {
  const detail = beeHealthData[seed.sourceKey];
  if (!detail) {
    throw new Error(
      `Missing beeHealthData entry for key "${seed.sourceKey}" (slug: "${seed.slug}")`
    );
  }
  return {
    slug: seed.slug,
    sourceKey: seed.sourceKey,
    name: seed.name,
    title: seed.title,
    metaDescription: seed.metaDescription,
    category: seed.category,
    scientificName:
      detail.scientificName ?? seed.scientificNameFallback ?? seed.name,
    signs: detail.signs,
    symptoms: detail.symptoms,
    detection: detail.detection,
    treatment: detail.treatment,
    prevention: detail.prevention,
    transmission: detail.transmission,
    riskLevel: detail.riskLevel,
    steps: detail.steps,
    summaryAnswer: seed.summaryAnswer,
    sensorSignature: seed.sensorSignature,
    eastAfricaNotes: seed.eastAfricaNotes,
    differentialSlugs: seed.differentialSlugs,
    relatedBlogSlug: seed.relatedBlogSlug,
    relatedBlogTitle: seed.relatedBlogTitle,
    faqs: seed.faqs,
  };
}

export const DISEASE_PSEO_PAGES: DiseasePseoEntry[] =
  DISEASE_PSEO_SEEDS.map(buildDiseasePseoEntry);

export const DISEASE_PSEO_SLUGS: string[] = DISEASE_PSEO_PAGES.map(
  (entry) => entry.slug
);

export function getDiseasePseoBySlug(
  slug?: string
): DiseasePseoEntry | undefined {
  if (!slug) return undefined;
  return DISEASE_PSEO_PAGES.find((entry) => entry.slug === slug);
}
