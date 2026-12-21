import { beeHealthData, type SymptomDetail } from "@/data/beeHealthData";

export type DiseaseCategory =
  | "Parasite"
  | "Bacterial"
  | "Fungal"
  | "Viral"
  | "Pest"
  | "Predator"
  | "Chemical"
  | "Management";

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
      "Apisense VitalSensors track subtle brood-chamber thermal instability and elevated humidity as pupae weaken. BeeSound Edge Acoustics flags rising agitation harmonics and declining foraging flight rhythms, while BeeVision v3.0 and FrameSense v2 count phoretic mites and damaged wing emergence on entrance and frame captures weeks before colony crash. Because Varroa reproduces inside capped brood cells, continuous thermal monitoring helps beekeepers prioritize which stands require an immediate Tier 2 physical 300-bee alcohol wash.",
    eastAfricaNotes:
      "Apis mellifera scutellata colonies in Makueni and Kibwezi often show stronger grooming and shorter post-capping periods than European bees, keeping some feral hives resilient. However, commercial pollination yards with high hive density and dry-season dearth still face rapid mite spikes through robbing and drifting. Kenya lost 27.2% of managed colonies in a single active season (icipe 2023/24), making quarterly mite monitoring before August mango and avocado bloom essential. Rotate organic oxalic acid, formic acid, and thymol strictly outside active honey supering so Kibwezi raw honey remains residue-free.",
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
      "Apisense gas and VOC arrays detect atypical brood-nest fermentation and decay odors alongside sustained cooling drops around dead, perforated brood patches. BeeVision highlights sunken, dark cappings and irregular shotgun brood patterns during routine frame scans, directing field technicians to perform immediate confirmatory matchstick Rope Tests and Holst Milk Tests before opening neighboring stands.",
    eastAfricaNotes:
      "In warm, dry Kenyan apiaries like Makueni, robbing pressure during prolonged droughts accelerates Paenibacillus larvae spore movement across tightly spaced yards. Strict hive-tool scorching between colonies, avoiding shared extracted comb or second-hand frames from unverified sources, and rapid quarantine prevent catastrophic spore losses across neighboring smallholder hives. Never feed unknown commercial honey back to colonies, as imported honey often carries dormant AFB spores.",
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
      "Apisense monitors brood-nest temperature volatility and elevated CO2 fluctuations as nurse bees abandon stressed uncapped larvae. BeeSound picks up increased fanning and restless brood-care acoustics when spotty brood patterns emerge, allowing beekeepers to inspect nutritional stores, verify queen laying vigor, and intervene with pollen supplementation before secondary bacterial rot takes hold.",
    eastAfricaNotes:
      "EFB frequently surfaces in East African Apis mellifera scutellata colonies following erratic rains or sudden pollen shortages between acacia and mango bloom cycles. Timely supplemental protein feeding, shrinking oversized brood chambers to match cluster size, and strong shaded siting in Kibwezi help workers uncap and clear infected larvae naturally without antibiotic residues in raw honey.",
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
      "Apisense flags persistent high relative humidity (>75%) paired with brood-edge chilling (<32 C), the exact microclimate that activates Ascosphaera apis spores. BeeVision helps spot chalky white and grey mummies on landing boards and bottom-board inspection photos, prompting rapid airflow improvements and frame rotation before brood loss shrinks pollination strength.",
    eastAfricaNotes:
      "During Kenya's long and short rainy seasons, shaded or low-lying apiary sites around Makueni, Murang'a, and Kiambu trap ground moisture inside timber hives. Raising Langstroth stands off damp soil, tilting boxes slightly forward so rainwater drains cleanly away from the entrance, and clearing overhanging bush sharply reduce chalkbrood recurrence.",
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
      "Apisense detects prolonged high internal humidity combined with stagnant airflow and mold-linked VOC spikes. Early thermal drops warn of adult paralysis and dwindling brood warmth before visible greenish-yellow conidiophores coat the comb, giving technicians early notice to wear protective respiratory masks and isolate affected equipment safely before spores disperse.",
    eastAfricaNotes:
      "Although uncommon in arid Kibwezi zones, damp riverine apiaries and poorly stored pollen combs during wet Kenyan months can harbor Aspergillus flavus. Keeping hives elevated on zinc-collared stands in bright morning sunlight, maintaining clean dry extraction rooms, rotating out dark aged brood frames every 18 months, and discarding moldy pollen frames immediately protect both colony vigor and beekeeper respiratory health.",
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
      "Apisense hive scales and BeeYield PLIP load cells record gradual biomass decline without sudden robbing drops, while entrance traffic patterns show fewer returning foragers. BeeSound detects weakened, thinner chorus energy compared to healthy peak-bloom colonies, flagging silent mid-season dwindling early so technicians can submit adult forager samples for laboratory PCR or quantitative spore-count confirmation.",
    eastAfricaNotes:
      "Commercial orchard pollination moves expose East African colonies to subclinical pesticide mixtures and temporary forage monocultures that amplify Nosema ceranae immune fatigue. Providing clean shared water troughs within 50 m of apiary stands, cycling dark brood comb annually, avoiding unnecessary brood-nest opening during rainy cold snaps, and siting hives near diverse native flora under Project Panda Miti keep gut immunity strong.",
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
      "Apisense VOC sensors detect early acetic and fermentation odors from slimed honey frames, while BeeVision monitors dark beetle silhouettes patrolling entrance cracks and top bars. Sudden PLIP load-cell scale weight loss warns of imminent colony absconding before fermenting comb spoils neighboring supers or spreads yeast across extraction gear.",
    eastAfricaNotes:
      "Native to sub-Saharan Africa, Aethina tumida co-evolved with Apis mellifera scutellata, which aggressively corrals beetles inside propolis prisons. Still, weakened hives, wet sandy-loam soils, or unguarded empty supers during Makueni or coastal Kilifi dry spells invite rapid slime-outs. Full-sun stand placement, tight bee-to-comb ratios, and top-bar oil traps prevent losses.",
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
    name: "Greater Wax Moth",
    scientificNameFallback: "Galleria mellonella",
    title: "Wax Moth Control: Webbing & Storage",
    metaDescription:
      "Eliminate Greater Wax Moth (Galleria mellonella) silken tunnels and frass. Freeze drawn comb, apply BT safely, and keep strong colonies protected.",
    category: "Pest",
    summaryAnswer:
      "Greater Wax Moth (Galleria mellonella) lays eggs in dark wax comb, where larvae chew silken tunnels, scatter dark frass, and cause bald brood in weak colonies. Stop damage by removing infested frames, freezing comb, applying Bacillus thuringiensis (BT) in storage, and maintaining strong populous colonies.",
    sensorSignature:
      "BeeVision flags silken webbing, dark frass trails, and bald-brood cell patterns on inspection imagery. Apisense load-cell and thermal trends expose weak, dwindling bee coverage that creates ideal openings for nocturnal moth entry, guiding timely comb removal and colony consolidation before wooden frames are chewed beyond repair.",
    eastAfricaNotes:
      "Warm year-round temperatures in Kibwezi, Makueni, and coastal Kilifi allow Galleria mellonella to reproduce continuously without a winter freeze. Stored Langstroth supers and empty hives must be frozen for 48 hours to kill hidden eggs, then stacked in well-lit, ventilated sheds or protected with approved Bacillus thuringiensis (BT) sprays, while keeping active yard colonies populous enough to guard every frame edge.",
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
      "BeeVision v3.0 identifies emerging workers with shriveled, crumpled wings and truncated abdomens on frame and landing-board captures. Apisense correlates falling foraging flight volume and brood-temp instability with rising acoustic stress markers, signaling high hidden Varroa pressure weeks before widespread wing deformities cripple orchard foraging performance and force colony collapse.",
    eastAfricaNotes:
      "Even resilient Africanized and scutellata stocks suffer DWV amplification when Varroa counts climb during dry-season brood shifts or intensive pollination contracts. Monitoring mite counts via a 300-bee alcohol wash prior to August mango and avocado bloom, rotating organic acid treatments outside active honey flows, avoiding robbing between neighboring yards, and selecting Varroa Sensitive Hygiene (VSH) queens protect peak field-force longevity and prevent sudden post-bloom colony dwindle.",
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
      "BeeVision spots uncapped cells containing upright, slipper-shaped larval sacs with darkened, pointed heads. Apisense tracks mild brood-patch thermal dips that distinguish localized SBV from acute, systemic bacterial collapse, helping technicians avoid unnecessary colony destruction while reinforcing pollen nutrition, brood breaks, and clean comb rotation across active apiary yards.",
    eastAfricaNotes:
      "In Kenya's seasonal foraging rhythm, mild Sacbrood occasionally appears during sudden nectar-flow transitions when nurse bees are stretched thin across expanding spring brood. Strong Apis mellifera scutellata colonies rapidly uncap and clear affected larvae once steady pollen resumes, light 1:1 syrup stimulates hygienic housecleaning, infected brood frames are removed or rotated, and dark, aged brood comb is replaced on a regular annual schedule.",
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
  {
    slug: "african-honey-badger",
    sourceKey: "African Honey Badger",
    name: "African Honey Badger",
    scientificNameFallback: "Mellivora capensis",
    title: "African Honey Badger Hive Defense Guide",
    metaDescription:
      "Protect Kenyan beehives from African honey badger attacks using galvanized trunk collars, elevated >1m stands, and cable locks with zero chemicals.",
    category: "Predator",
    summaryAnswer:
      "The African honey badger (Mellivora capensis) smashes unsecured ground-level beehives at night to eat brood and honey, causing total colony absconding. Prevent attacks without poison by raising hives above 1 meter on metal-collared stands, locking lids with steel cables, and using acacia-canopy suspension.",
    sensorSignature:
      "Apisense accelerometer and tilt sensors trigger immediate nocturnal theft and impact alerts before a predator finishes breaching wooden supers. Sudden loss of brood warmth and frantic high-frequency defensive roaring alert beekeepers on the BeeYield Dashboard within minutes, allowing night-time security response before entire yards are smashed.",
    eastAfricaNotes:
      "Across Kibwezi and Makueni dryland apiaries, honey badgers are one of the highest-impact nocturnal threats to rural hives. BeeYield achieved 0% honey-badger casualties over 5+ years by pairing elevated stands with galvanized metal trunk collars, thorny perimeter windbreaks, and steel lid cables rather than harmful traps, preserving wildlife while safeguarding 140+ managed colonies across 184 stands.",
    differentialSlugs: ["small-hive-beetle", "starvation-acute", "wax-moth"],
    relatedBlogSlug: "beeyield-problem-solution-technology-guide-2026",
    relatedBlogTitle: "BeeYield Explained Simply: Pollination, AI & Traceable Honey",
    faqs: [
      {
        question: "How do African honey badgers destroy beehives?",
        answer:
          "Honey badgers use strong claws and thick, sting-resistant skin to pry lids off wooden boxes, knock stands over, and tear out brood comb at night, causing surviving bees to abscond.",
      },
      {
        question: "How high should beehives be raised to deter honey badgers?",
        answer:
          "Mount hives on sturdy stands at least 1 meter above ground, fit smooth galvanized metal collars around wooden posts or tree trunks so claws cannot grip, and secure lids with steel cables.",
      },
      {
        question: "Do traditional hanging log hives help protect against honey badgers?",
        answer:
          "Yes. Wire-suspended log hives hung high in thorny acacia canopies in Kibwezi keep colonies out of reach while cooling midday hive surfaces by up to 6 C.",
      },
      {
        question: "Can IoT hive sensors detect a honey badger attack in real time?",
        answer:
          "Yes. Apisense VitalSensors and BeeYield PLIP stations log sudden movement, box tilt, and acoustic distress roaring, sending immediate alerts so farmers can intervene.",
      },
    ],
  },
  {
    slug: "tracheal-mite",
    sourceKey: "Tracheal Mite (Acarapis)",
    name: "Tracheal Mite (Acarapis woodi)",
    title: "Tracheal Mite (Acarapis woodi) IPM Guide",
    metaDescription:
      "Diagnose and control honey bee Tracheal Mites (Acarapis woodi) causing K-wing crawling bees using menthol, formic acid, and hygienic queen selection.",
    category: "Parasite",
    summaryAnswer:
      "Tracheal Mites (Acarapis woodi) invade the breathing tubes of young honey bees (<4 days old), causing disorientation, shivering, and unhooked K-wings. Confirm via thoracic spiracle dissection and treat with menthol, grease patties, or formic acid rotated with resistant hygienic queen stock.",
    sensorSignature:
      "BeeSound Edge Acoustics detects subtle flight-muscle shivering and abnormal buzzing frequencies at the landing board, while Apisense entrance and thermal records expose declining foraging return rates during cool mornings when airway obstruction limits flight endurance. Combining audio screening with morning flight counts flags weak colonies early for thoracic spiracle dissection and organic treatment.",
    eastAfricaNotes:
      "Although Varroa receives primary attention in Kenyan pollination yards, cool high-altitude avocado counties like Kiambu, Murang'a, and upper Meru amplify respiratory stress when infested workers try to fly in morning mist. Maintaining strong young worker turnover, sunny east-facing hive entrances, dry ventilated inner covers, shaded rain protection, elevated wind-sheltered stands, and routine pre-bloom colony strength grading limits losses across commercial highland avocado and vegetable orchards without synthetic chemical residues.",
    differentialSlugs: ["chronic-bee-paralysis", "varroa-destructor", "nosema-ceranae"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "What does K-wing mean in honey bee tracheal mite checks?",
        answer:
          "K-wing describes bees crawling outside the entrance with their forewings and hindwings unhooked at an abnormal K-shaped angle because damaged flight muscles and blocked airways prevent normal flight.",
      },
      {
        question: "How is Acarapis woodi diagnosed accurately?",
        answer:
          "Because tracheal mites live inside the prothoracic breathing tubes and are microscopic, definitive confirmation requires dissecting the bee's first thoracic spiracle under a dissecting microscope.",
      },
      {
        question: "Which honey bees are vulnerable to tracheal mite invasion?",
        answer:
          "Mites primarily enter newly emerged adult workers under 4 days old; older workers develop stiffer spiracle hairs that block mite entry.",
      },
      {
        question: "What non-synthetic treatments control tracheal mites?",
        answer:
          "Grease patties (vegetable shortening and sugar) disrupt mite transfer to young bees, while approved menthol crystals or formic acid strips reduce airway infestations outside honey flow.",
      },
    ],
  },
  {
    slug: "chronic-bee-paralysis",
    sourceKey: "Chronic Bee Paralysis (CBPV)",
    name: "Chronic Bee Paralysis Virus (CBPV)",
    title: "Chronic Bee Paralysis (CBPV): Signs & Care",
    metaDescription:
      "Spot Chronic Bee Paralysis Virus (CBPV) by shiny black hairless trembling bees at the entrance. Reduce hive crowding and re-queen to stop spread.",
    category: "Viral",
    summaryAnswer:
      "Chronic Bee Paralysis Virus (CBPV) spreads via direct contact and crowding, turning workers shiny, hairless, black, and unable to fly while trembling at the hive entrance. Relieve overcrowding immediately by adding honey supers, clearing dead bees from bottom boards, and re-queening affected colonies.",
    sensorSignature:
      "BeeVision frame and entrance screening spots shiny, greasy-looking black workers clustered on the landing board alongside guard-bee aggression. Apisense tracks elevated internal CO2 and heat buildup associated with overcrowded brood nests that trigger CBPV outbreaks, giving beekeepers clear timing to add honey supers and expand ventilation before clinical paralysis spreads.",
    eastAfricaNotes:
      "When strong Apis mellifera scutellata colonies surge during heavy mango or acacia nectar flows without timely supering, intense indoor crowding triggers rapid worker-to-worker CBPV transmission. Adding supers early, clearing bottom-board dead bees, splitting overly congested colonies ahead of swarm season, siting hives out of damp shade, and maintaining wide screened ventilation prevent confinement stress across commercial yards.",
    differentialSlugs: ["tracheal-mite", "neonicotinoid-toxicity", "deformed-wing-virus"],
    relatedBlogSlug: "what-hive-temperature-tells-you-about-a-honey-bee-colony",
    relatedBlogTitle: "What Hive Temperature Tells You About a Honey Bee Colony",
    faqs: [
      {
        question: "Why do bees with Chronic Bee Paralysis look shiny and black?",
        answer:
          "Healthy guard bees nibble and pull the body hairs off CBPV-infected workers at the entrance, leaving their cuticles smooth, greasy, and dark black before they die crawling outside.",
      },
      {
        question: "How is CBPV different from acute pesticide poisoning?",
        answer:
          "Pesticide kills appear suddenly across many hives after a nearby spray event with curled tongues. CBPV builds up inside crowded colonies with trembling, shiny black bees rejected by guards.",
      },
      {
        question: "What is the fastest management fix for CBPV?",
        answer:
          "Immediately reduce internal crowding by adding drawn supers, maximizing ventilation, clearing bottom-board debris, and re-queening with resistant stock if symptoms persist.",
      },
      {
        question: "Does Varroa destructor vector Chronic Bee Paralysis Virus?",
        answer:
          "No. Unlike DWV, CBPV spreads mainly by direct contact between crowded bees and fecal-oral contamination inside the hive, making space and airflow critical.",
      },
    ],
  },
  {
    slug: "starvation-acute",
    sourceKey: "Starvation (Acute)",
    name: "Acute Colony Starvation",
    title: "Honey Bee Starvation: Signs & Dearth Care",
    metaDescription:
      "Prevent acute honey bee starvation during Kenyan dry-season dearths. Spot heads-in-cells early, heft hives, and uphold the 50/50 ethical harvest rule.",
    category: "Management",
    summaryAnswer:
      "Acute starvation kills honey bee colonies when nectar reserves run out during prolonged rains or dryland dearth, leaving dead workers head-first inside empty cells. Check hive weight weekly via scale or hefting, feed 2:1 syrup or fondant immediately, and always leave a 50% honey reserve.",
    sensorSignature:
      "BeeYield PLIP under-hive load-cell scales track daily weight drops down to 0.1 kg precision, flagging reserve depletion weeks before starvation occurs. Apisense brood sensors simultaneously catch sharp cooling drops below 32 C as hungry bees abandon brood thermoregulation, sending urgent low-weight alerts through Ceba AI before brood death or absconding begins.",
    eastAfricaNotes:
      "In semi-arid Makueni, Machakos, and Kajiado drylands, over-harvesting before the June-to-July or dry-season dearth causes catastrophic colony starvation and absconding. BeeYield's 50/50 Ethical Harvest Rule always leaves half of capped honey inside the hive (8 to 12 kg across 4 to 6 frames) so the bees eat first and enter peak bloom strong.",
    differentialSlugs: ["african-honey-badger", "nosema-ceranae", "neonicotinoid-toxicity"],
    relatedBlogSlug: "beeyield-problem-solution-technology-guide-2026",
    relatedBlogTitle: "BeeYield Explained Simply: Pollination, AI & Traceable Honey",
    faqs: [
      {
        question: "What does 'heads-in-cells' mean when inspecting a dead colony?",
        answer:
          "When a colony starves, exhausted bees crawl head-first deep into empty wax cells searching for final droplets of honey and die together in a tight cluster with zero capped stores nearby.",
      },
      {
        question: "How does BeeYield's 50/50 Ethical Harvest Rule prevent starvation?",
        answer:
          "Leaving 50% of capped honey stores inside every hive (roughly 8 to 12 kg across 4 to 6 capped frames) equips colonies to survive East African dry-season dearth without sugar-syrup dependence.",
      },
      {
        question: "What should you feed if a colony is already on the brink of starvation?",
        answer:
          "Provide warm 2:1 sugar syrup internally or place emergency candy fondant directly above the cluster, while narrowing entrances to prevent robbing.",
      },
      {
        question: "How do under-hive weight scales catch dearth starvation early?",
        answer:
          "BeeYield PLIP electronic scales measure 0.1 kg daily mass trends remotely, alerting beekeepers the moment net stores fall below safety thresholds.",
      },
    ],
  },
  {
    slug: "neonicotinoid-toxicity",
    sourceKey: "Neonicotinoid (Subclinical)",
    name: "Neonicotinoid Toxicity (Subclinical)",
    scientificNameFallback: "Imidacloprid & Systemic Insecticides",
    title: "Neonicotinoid Bee Toxicity: Signs & Safety",
    metaDescription:
      "Identify subclinical neonicotinoid exposure in pollination hives where foragers fail to return. Enforce 10-day pre-bloom spray stops and safe buffer zones.",
    category: "Chemical",
    summaryAnswer:
      "Subclinical neonicotinoid exposure (such as imidacloprid or thiamethoxam) impairs honey bee navigation, memory, and immunity so foragers fail to return home without leaving dead piles at the entrance. Protect hives by enforcing 10-day pre-bloom insecticide stops, flushing contaminated pollen, and relocating affected yards.",
    sensorSignature:
      "Apisense and BeeYield PLIP load-cell scales detect sudden diurnal weight stagnation as returning forager numbers drop off without classic robbing fights. BeeSound captures disoriented evening restlessness and weakened brood-nursing chorus rhythms, alerting growers and beekeepers to inspect surrounding spray schedules, provide internal clean water, and relocate exposed stands immediately.",
    eastAfricaNotes:
      "Systemic sprays and soil drenches on commercial orchards and irrigated vegetable plots across Makueni, Kirinyaga, and Kajiado can linger in nectar and pollen for weeks. In 2025, pesticide drift inspired BeeYield's strict 10-day pre-bloom insecticide halt agreements, dusk-only fungicide scheduling, neighbor buffer coordination, clean on-site water stations, Ceba AI chemical-buffer alerts, and prompt post-bloom petal-drop colony retrieval protocols to safeguard every foraging colony.",
    differentialSlugs: ["nosema-ceranae", "chronic-bee-paralysis", "varroa-destructor"],
    relatedBlogSlug: "best-practices-before-during-and-after-bloom",
    relatedBlogTitle: "Best Practices Before, During, and After Crop Bloom",
    faqs: [
      {
        question: "Why are there no piles of dead bees at the entrance after neonicotinoid exposure?",
        answer:
          "Unlike fast-acting contact organophosphates, subclinical systemic neonicotinoids scramble navigation and learning in the field, causing disoriented foragers to get lost before reaching home.",
      },
      {
        question: "How long before hive delivery must farmers stop systemic insecticides?",
        answer:
          "BeeYield requires broad-spectrum and systemic foliar insecticides to cease at least 10 to 14 days prior to introducing hives, and prohibits systemic drip applications during bloom.",
      },
      {
        question: "What should a beekeeper do immediately if pesticide drift hits an apiary?",
        answer:
          "Relocate hives at night to a clean forage buffer zone, replace heavily contaminated pollen frames if possible, and provide clean syrup and internal water.",
      },
      {
        question: "How does BeeYield prevent pesticide losses during orchard pollination?",
        answer:
          "Every pollination contract pairs pre-bloom neighbor spray mapping with Ceba AI flight-window alerts, dusk-only fungicide rules, and prompt petal-drop hive retrieval.",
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
