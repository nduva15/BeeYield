export type TrustCategory =
  | "Legitimacy & Operations"
  | "Pollination ROI & Safety"
  | "Honey Purity & Traceability"
  | "AI Accuracy & Methodology"
  | "Privacy, Security & Data"
  | "Policies & Status";

export interface TrustTableRow {
  label: string;
  cells: string[];
}

export interface TrustSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface TrustPageEntry {
  route: string;
  title: string;
  metaDescription: string;
  h1: string;
  eyebrow: string;
  category: TrustCategory;
  lastUpdated: "2026-12-27";
  verdict: string;
  keyFacts: { label: string; value: string }[];
  sections: TrustSection[];
  comparisonTable: {
    caption: string;
    headers: string[];
    rows: TrustTableRow[];
  };
  verificationSteps: string[];
  authoritativeLinks: { label: string; url: string }[];
  relatedRoutes: { label: string; path: string }[];
  faqs: { question: string; answer: string }[];
}

export const TRUST_PAGES: TrustPageEntry[] = [
  {
    route: "/is-beeyield-legit",
    title: "Is BeeYield Legit? Verified Kenya Operations",
    metaDescription:
      "Verify BeeYield's Kibwezi apiary roots since Dec 2020, 140+ managed hives, 21 live IoT units, Apisense & Intelligent Hives partners, and direct contacts.",
    h1: "Is BeeYield Legit?",
    eyebrow: "Trust & Verification",
    category: "Legitimacy & Operations",
    lastUpdated: "2026-12-27",
    verdict:
      "Yes. BeeYield is a real Kenyan precision pollination and raw honey company founded in December 2020 in Kibwezi, Makueni County by Timothy Nduva, later joined by co-founders Agatha Ndinda and Carole Mumbe. BeeYield manages 140+ active Langstroth hives, operates 21 live IoT units with European partners, and publishes verifiable batch logs.",
    keyFacts: [
      { label: "Founded", value: "Dec 2020 (Kibwezi, Makueni)" },
      { label: "Managed Fleet", value: "140+ active hives (184 stands)" },
      { label: "Live IoT Units", value: "20 Apisense + 1 PLIP station" },
      { label: "Direct Contact", value: "+254 742 004 187" },
    ],
    sections: [
      {
        heading: "Founded in Kibwezi, Makueni County",
        paragraphs: [
          "BeeYield began in December 2020 when Timothy Nduva started managing 4 inherited traditional log hives on half an acre in Kibwezi, Makueni County, Kenya. Sisters Agatha Ndinda (CTO) and Carole Mumbe (COO) joined in 2022 as the operation reinvested honey revenue into land, Langstroth hives, and farmer outreach.",
          "In July 2025, nearby agrochemical spray losses pushed BeeYield to pivot from honey-only sales into precision pollination and colony-monitoring technology. In July 2026, BeeYield formally incorporated to unite hardware telemetry, acoustic and visual screening, and frames-per-acre orchard pollination.",
        ],
        bullets: [
          "Co-founders: Timothy Nduva (CEO & Chief AI Officer), Carole Mumbe (COO), and Agatha Ndinda (CTO).",
          "Field footprint: 140+ active managed Langstroth hives across 184 Kibwezi stands and 105+ pollinated acres in Makueni County.",
          "Farmer network: 40 partner farmers enrolled for hive checkups, harvesting, and training, including 3 IoT partner farmers running live sensors.",
        ],
      },
      {
        heading: "Documented Technology Partnerships",
        paragraphs: [
          "Rather than hiding behind vague hardware claims, BeeYield discloses where its physical IoT sensors originate. In June 2026, BeeYield partnered with Apisense (Poland) under their Global Field Partner Program to deploy 20 VitalSensor in-hive monitoring units across Kenyan Langstroth and traditional log hives.",
          "On June 23, 2026, BeeYield partnered with Intelligent Hives (Poland) to integrate 2 under-hive load-cell weight scales into BeeYield's Pollination & Land Intelligence Platform (PLIP) cellular field station. BeeYield builds the East African software layer, WhatsApp copilot (Ceba AI), frames-per-acre calculators, and HoneyTrace QR ledger on top of that field telemetry.",
        ],
      },
      {
        heading: "Verifiable People & Direct Channels",
        paragraphs: [
          "BeeYield operates openly with named leadership, a physical Kibwezi apiary base, and direct phone and email support. Prospective growers, researchers, and honey buyers can reach the team via info@beeyield.com or +254 742 004 187, or inspect public team profiles and partner documentation directly on the website.",
          "Real Makueni community collaborators—including field staff such as Ngumbau and Peter George alongside local partner farmers Clement, Christopher, and Mbilu—support day-to-day inspections, harvesting, and pollination coordination.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Verification Proof vs. Anonymous Online AgTech Claims",
      headers: ["Proof Signal", "BeeYield Public Record", "Unverified Operator"],
      rows: [
        {
          label: "Operating History",
          cells: ["Documented yearly milestones from Dec 2020 to 2026 in Kibwezi", "No founding date or field timeline"],
        },
        {
          label: "Named Leadership",
          cells: ["Timothy Nduva, Carole Mumbe, and Agatha Ndinda", "Anonymous team or stock photos only"],
        },
        {
          label: "Hardware Provenance",
          cells: ["20 Apisense VitalSensors + 1 PLIP station (2 Intelligent Hives scales)", "Claims proprietary hardware with no partners"],
        },
        {
          label: "Product Traceability",
          cells: ["843.0 kg logged across 423 QR-verifiable batches (2020–2026)", "No batch codes, dates, or origin records"],
        },
        {
          label: "Direct Reachability",
          cells: ["info@beeyield.com and +254 742 004 187 (Kibwezi HQ)", "No phone number or physical county base"],
        },
      ],
    },
    verificationSteps: [
      "Read BeeYield's year-by-year founding record from 4 log hives (Dec 2020) to 140+ active hives on /about and /team.",
      "Enter or scan any HoneyTrace batch code on /verify or /traceability to inspect harvest date, Kibwezi apiary origin, and moisture notes.",
      "Cross-check BeeYield's hardware partners (Apisense and Intelligent Hives) on /partners and inspect live operational details on /status.",
      "Call +254 742 004 187 or email info@beeyield.com to request a Kibwezi site discussion, pollination assessment, or batch confirmation.",
    ],
    authoritativeLinks: [
      { label: "BeeYield About & Timeline", url: "https://www.beeyield.com/about" },
      { label: "BeeYield Leadership Team", url: "https://www.beeyield.com/team" },
      { label: "FAO Global Pollination Initiative", url: "https://www.fao.org/pollination/en/" },
      { label: "icipe — African Insect Science", url: "https://www.icipe.org/" },
    ],
    relatedRoutes: [
      { label: "BeeYield Reviews & Field Proof", path: "/reviews" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Research Methodology", path: "/research/methodology" },
      { label: "Verify a Honey Batch", path: "/verify" },
    ],
    faqs: [
      {
        question: "Where is BeeYield physically located?",
        answer:
          "BeeYield operates from Kibwezi in Makueni County, Kenya, where its managed Langstroth hives, nursery, and partner farm network are based.",
      },
      {
        question: "Who founded BeeYield?",
        answer:
          "Timothy Nduva started BeeYield in December 2020 with 4 inherited log hives. His sisters Agatha Ndinda (CTO) and Carole Mumbe (COO) joined as co-founders in 2022.",
      },
      {
        question: "Does BeeYield actually own or operate live hive sensors?",
        answer:
          "Yes. BeeYield operates 21 live IoT units in Makueni County: 20 Apisense VitalSensor in-hive devices and 1 PLIP cellular field station paired with 2 Intelligent Hives load-cell scales.",
      },
      {
        question: "How can I confirm a batch of BeeYield honey is genuine?",
        answer:
          "Scan the QR code on the jar label or enter the batch code on BeeYield's HoneyTrace verification page at /verify to check apiary origin, harvest date, and cold-extraction details.",
      },
    ],
  },
  {
    route: "/is-precision-pollination-worth-it",
    title: "Is Precision Pollination Worth It for Farms?",
    metaDescription:
      "Compare frames-per-acre precision pollination with blind box rental. See BeeYield's 9–18% observed yield lift across 105+ acres and real agronomic caveats.",
    h1: "Is Precision Pollination Worth It?",
    eyebrow: "Pollination Economics",
    category: "Pollination ROI & Safety",
    lastUpdated: "2026-12-27",
    verdict:
      "Precision pollination is worth considering for insect-dependent orchards and seed crops because colony strength drives pollen transfer more than empty box count. Across 105+ pollinated acres in Makueni County, BeeYield partner farms observed 9–18% yield lifts—though actual returns always depend on weather, soil, irrigation, and pesticide management.",
    keyFacts: [
      { label: "Observed Yield Lift", value: "9–18% on partner farms" },
      { label: "Verified Footprint", value: "105+ pollinated acres" },
      { label: "Stocking Model", value: "Frames per acre (1.5–4.5 HPA)" },
      { label: "Placement Timing", value: "10–20% active crop bloom" },
    ],
    sections: [
      {
        heading: "Why Frames-per-Acre Beats Blind Box Rental",
        paragraphs: [
          "Traditional pollination agreements price growers per wooden box without checking how many active bees occupy those frames. A weak 8-frame colony spends most of its energy warming brood rather than foraging flowers, leaving growers paying for transport and placement with inconsistent fruit set.",
          "BeeYield grades colony strength before deployment using a frames-per-acre model calibrated to canopy density and bloom phenology. As a benchmark, a strong 16-frame hive delivers roughly 30% more foraging force than two weak 8-frame hives, helping growers match biological pollination supply to actual flower demand.",
        ],
      },
      {
        heading: "What BeeYield Observed Across 105+ Acres",
        paragraphs: [
          "Across 105+ acres of mango, citrus, orange, sunflower, bean, maize, and vegetable farms in Kibwezi and Makueni County, BeeYield partner orchards recorded an observed yield lift ranging from 9% to 18% during bloom-matched deployments.",
          "Hives are placed at 10–20% crop bloom rather than weeks early or late, ensuring foragers imprint on the target crop while flowers are most receptive. On monitored yards, Apisense and PLIP sensors track foraging weather windows, internal brood temperature (34–36 °C), and hive weight changes in real time.",
        ],
      },
      {
        heading: "Honest Caveats: When Pollination Alone Won't Fix Yield",
        paragraphs: [
          "Pollen transfer is only one limiting factor in crop production. BeeYield does not guarantee fixed yield increases or profits because biological outcomes vary sharply across seasons and farm management practices.",
        ],
        bullets: [
          "Severe drought, prolonged rain during bloom, or extreme heat can halt bee flight or abort flowers regardless of hive density.",
          "Poor soil nutrition, weak irrigation, or unmanaged fungal and insect pests cap fruit retention even after successful pollination.",
          "Unannounced daytime insecticide sprays can kill active foragers mid-bloom and wipe out pollination gains immediately.",
          "Self-pollinating or wind-pollinated staple crops rarely justify dedicated commercial bee rental compared to insect-dependent fruits and cucurbits.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Frames-per-Acre Precision Pollination vs. Traditional Box Rental",
      headers: ["Dimension", "BeeYield Precision Model", "Traditional Box Rental"],
      rows: [
        {
          label: "Pricing Unit Basis",
          cells: ["Graded active frames & colony strength per acre", "Flat count of wooden boxes delivered"],
        },
        {
          label: "Bloom Timing",
          cells: ["Staged at 10–20% open bloom using phenology cues", "Delivered whenever trucks are available"],
        },
        {
          label: "In-Field Verification",
          cells: ["Pre-deployment grading + IoT telemetry on selected yards", "Rarely verified after drop-off"],
        },
        {
          label: "Spray Coordination",
          cells: ["12-hour WhatsApp spray alert & low-risk timing", "Informal or no spray notification"],
        },
        {
          label: "Outcome Transparency",
          cells: ["Reports 9–18% observed range with explicit weather caveats", "Unverified yield guarantees"],
        },
      ],
    },
    verificationSteps: [
      "Identify whether your crop is strongly insect-dependent (mango, avocado, citrus, watermelon, macadamia) on /crops-we-pollinate.",
      "Review BeeYield's frames-per-acre methodology and bloom timing requirements on /precision-pollination.",
      "Inspect the documented observational boundaries and methodology caveats on /research/methodology.",
      "Request a custom colony estimate using your acreage, county, and expected bloom dates via /pollination-request.",
    ],
    authoritativeLinks: [
      { label: "FAO Pollination & Crop Yields", url: "https://www.fao.org/pollination/en/" },
      { label: "icipe Pollination Ecology Research", url: "https://www.icipe.org/" },
      { label: "BeeYield Crops We Pollinate", url: "https://www.beeyield.com/crops-we-pollinate" },
    ],
    relatedRoutes: [
      { label: "Pesticide Spray Safety", path: "/does-pesticide-spraying-kill-rented-bees" },
      { label: "Research Methodology", path: "/research/methodology" },
      { label: "BeeYield Reviews & Field Proof", path: "/reviews" },
      { label: "Cancellations & Hive Swaps", path: "/cancel-and-refunds" },
    ],
    faqs: [
      {
        question: "Does BeeYield guarantee a 9–18% yield increase on every farm?",
        answer:
          "No. 9–18% is the observed yield lift range across BeeYield's 105+ pollinated acres in Makueni County. Actual outcomes depend on weather, soil, irrigation, crop variety, and pesticide practices.",
      },
      {
        question: "Why does colony frame count matter more than hive box count?",
        answer:
          "Active foraging force scales with brood and worker population. A strong 16-frame hive provides roughly 30% more foraging bees than two weak 8-frame hives.",
      },
      {
        question: "When should hives be placed in an orchard for pollination?",
        answer:
          "BeeYield recommends staging hives at 10–20% active crop bloom so bees orient to the target flowers immediately rather than drifting to competing forage.",
      },
      {
        question: "Which Kenyan crops benefit most from precision pollination?",
        answer:
          "Insect-dependent crops such as mango, avocado, macadamia, citrus, oranges, watermelon, sunflower, beans, and flowering vegetables see the strongest pollination benefit.",
      },
    ],
  },
  {
    route: "/does-pesticide-spraying-kill-rented-bees",
    title: "Does Pesticide Spraying Kill Rented Bees?",
    metaDescription:
      "Learn how daytime sprays kill bees and how BeeYield uses 12-hour WhatsApp alerts, evening spray protocols, and pollinator-safe IPM to protect hives.",
    h1: "Does Pesticide Spraying Kill Rented Bees?",
    eyebrow: "Pollinator Biosecurity",
    category: "Pollination ROI & Safety",
    lastUpdated: "2026-12-27",
    verdict:
      "Yes—uncoordinated daytime spraying of broad-spectrum insecticides can severely damage or kill rented honey bee colonies through direct contact, contaminated nectar, and spray drift. BeeYield prevents avoidable losses through 12-hour WhatsApp spray coordination, pollinator-safe IPM guidance, evening/low-risk spray windows, and zero synthetic miticides during active honey flow.",
    keyFacts: [
      { label: "Spray Alert Window", value: "12-hour WhatsApp notice" },
      { label: "Honey Flow Policy", value: "Zero synthetic miticides" },
      { label: "Application Timing", value: "Evening / post-flight only" },
      { label: "Origin of Policy", value: "2025 Kibwezi spray crisis" },
    ],
    sections: [
      {
        heading: "Why BeeYield Built Strict Spray Coordination",
        paragraphs: [
          "BeeYield learned the cost of agrochemical exposure firsthand in 2025 when nearby pesticide spraying devastated colonies in Kibwezi, Makueni County. That crisis prompted BeeYield to pivot toward precision pollination backed by real-time grower communication and proactive pollinator biosecurity.",
          "Broad-spectrum insecticides applied while bees are actively foraging kill field workers directly and contaminate pollen stores carried back to brood frames. Even neighboring farms can trigger drift losses if wind speed and spray timing are ignored.",
        ],
      },
      {
        heading: "The 12-Hour WhatsApp Spray Coordination Protocol",
        paragraphs: [
          "Before any scheduled crop-protection application near deployed hives, growers notify BeeYield through our WhatsApp coordination channel at least 12 hours in advance. Early notice lets our field team evaluate wind direction, verify bloom status, and temporarily shield or adjust hive entrances if needed.",
        ],
        bullets: [
          "Zero-spray bloom preference: avoid broad-spectrum insecticides entirely during peak open blossom when bees are foraging.",
          "Evening or night-time applications only: if targeted intervention is unavoidable, spray after dusk when worker bees have returned to the hive.",
          "Check neighboring drift risk: coordinate boundaries with adjacent plots when tractor sprayers or foliar mists are scheduled.",
          "Switch to pollinator-safe IPM: prioritize selective, biological, or low-residual options aligned with COLOSS BEEBOOK principles.",
        ],
      },
      {
        heading: "Protecting Honey Quality & Colony Health",
        paragraphs: [
          "Biosecurity works in both directions. Inside the hive, BeeYield prohibits synthetic miticides during active honey flow and rotates organic IPM controls strictly outside honey supering periods. Keeping both orchard sprays and in-hive treatments tightly timed protects foraging bees, fruit set, and residue-free raw honey.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Spray Risk Comparison During Active Crop Bloom",
      headers: ["Practice", "Risk to Rented Bees", "Recommended Protocol"],
      rows: [
        {
          label: "Midday Broad-Spectrum Spray",
          cells: ["Critical — kills active foragers on contact", "Prohibited during bloom deployments"],
        },
        {
          label: "No Advance Notification",
          cells: ["High — hives remain open during drift", "Send 12-hour advance WhatsApp notice"],
        },
        {
          label: "Evening Targeted IPM Spray",
          cells: ["Lower — bees inside hives after flight", "Apply post-dusk with calm wind conditions"],
        },
        {
          label: "Synthetic Miticides in Flow",
          cells: ["Wax/honey residue and colony stress risk", "Zero synthetic miticides during active flow"],
        },
      ],
    },
    verificationSteps: [
      "Read BeeYield's pesticide and agrochemical biosecurity guidance in the /diseases knowledge base.",
      "Review how Ceba AI on WhatsApp (/whatsapp) delivers spray-window reminders and foraging forecasts in English and Kiswahili.",
      "Confirm the exact spray-notice checklist before hives are delivered through /pollination-request.",
      "Cross-check pollinator-safe IPM standards published by FAO and COLOSS using the external links below.",
    ],
    authoritativeLinks: [
      { label: "FAO Pollinator-Safe Pest Management", url: "https://www.fao.org/pollination/en/" },
      { label: "COLOSS Honey Bee Research Association", url: "https://coloss.org/" },
      { label: "icipe Integrated Pest Management", url: "https://www.icipe.org/" },
    ],
    relatedRoutes: [
      { label: "Is Precision Pollination Worth It?", path: "/is-precision-pollination-worth-it" },
      { label: "Cancellations & Hive Swaps", path: "/cancel-and-refunds" },
      { label: "BeeYield Honey Purity", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "Research Methodology", path: "/research/methodology" },
    ],
    faqs: [
      {
        question: "What happens if a farm must spray pest control during bloom?",
        answer:
          "Notify BeeYield at least 12 hours ahead via WhatsApp so our field team can advise on pollinator-safe IPM timing, evening post-flight application, and temporary entrance protection.",
      },
      {
        question: "Can pesticide drift from a neighboring farm kill bees?",
        answer:
          "Yes. Spray drift carried by wind onto open flowers or hive entrances can harm colonies even when the host orchard did not spray directly.",
      },
      {
        question: "Does BeeYield use synthetic miticides during active honey flow?",
        answer:
          "No. BeeYield enforces zero synthetic miticides during active honey flow and schedules organic IPM controls strictly outside honey supering.",
      },
      {
        question: "What time of day is safest for essential low-risk sprays?",
        answer:
          "Late evening or night after worker bees have stopped foraging and returned inside the hive, using calm wind conditions to prevent drift.",
      },
    ],
  },
  {
    route: "/is-beeyield-honey-pure-or-adulterated",
    title: "Is BeeYield Honey Pure or Adulterated?",
    metaDescription:
      "Verify BeeYield raw Kenyan honey with HoneyTrace QR batch codes: 843.0 kg across 423 batches (2020–2026), cold-extracted <35 °C, and 16.8% avg moisture.",
    h1: "Is BeeYield Honey Pure or Adulterated?",
    eyebrow: "Honey Purity & Provenance",
    category: "Honey Purity & Traceability",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield honey is raw, cold-extracted below 35 °C, and traceable by batch through HoneyTrace QR verification. Between 2020 and 2026, BeeYield logged 843.0 kg across 423 verified Kibwezi batches kept under 18% moisture (16.8% average in 2026) and harvested under the 50/50 Ethical Harvest Rule.",
    keyFacts: [
      { label: "Verified Volume", value: "843.0 kg / 423 batches" },
      { label: "2026 Avg Moisture", value: "16.8% (<18% threshold)" },
      { label: "Extraction Temp", value: "Cold-extracted <35 °C" },
      { label: "Colony Rule", value: "50/50 Ethical Harvest" },
    ],
    sections: [
      {
        heading: "How HoneyTrace QR Batch Verification Works",
        paragraphs: [
          "Honey adulteration with cheap sugar syrups is a well-documented problem in retail markets where jars carry no harvest date or apiary origin. BeeYield addresses that blind spot by assigning every harvest run a batch code tied to its Kibwezi apiary stand, nectar floral source, harvest date, and bottling record.",
          "Across 2020 to 2026, BeeYield recorded 843.0 kg across 423 batches—from 13.0 kg in the pioneer 2020 season through 300.0 kg in 2025 and 60.0 kg in the January 2026 post-short-rains Kibwezi Acacia harvest.",
        ],
      },
      {
        heading: "Cold Extraction & Moisture Standards",
        paragraphs: [
          "Industrial honey processors often superheat honey to delay crystallization and speed filtration, stripping natural enzymes and aromatic compounds. BeeYield cold-extracts below 35 °C and checks moisture against a strict <18% standard (averaging 16.8% across 2026 batches) to prevent fermentation without pasteurization.",
        ],
        bullets: [
          "Zero added sugar syrups, corn syrup, or artificial colorings.",
          "Raw unheated handling (<35 °C) preserves natural pollen, enzymes, and floral character.",
          "Dryland Kibwezi nectar sources include Acacia mellifera, Commiphora, Neem, Mango, and wildflower multifloral forage.",
        ],
      },
      {
        heading: "The 50/50 Ethical Harvest Rule",
        paragraphs: [
          "Healthy colonies produce better honey and stronger pollination force. Under BeeYield's 50/50 Ethical Harvest Rule, at least half of capped surplus honey remains inside the hive so bees eat first during Makueni dry spells—never stripped bare and forced onto emergency sugar feeding to inflate sales volume.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Raw Traceable Honey vs. Unverified Commercial Honey",
      headers: ["Quality Factor", "BeeYield HoneyTrace", "Unverified Market Jar"],
      rows: [
        {
          label: "Origin Transparency",
          cells: ["Batch QR links to Kibwezi stand & harvest date", "Generic label with no apiary trace"],
        },
        {
          label: "Heat Processing",
          cells: ["Cold-extracted below 35 °C (raw)", "Often pasteurized or heated for flow"],
        },
        {
          label: "Moisture Level",
          cells: ["<18% ceiling (16.8% 2026 refractometer avg)", "Unreported or inconsistent moisture"],
        },
        {
          label: "Harvest History",
          cells: ["843.0 kg documented across 423 batches (2020–2026)", "No historical batch ledger"],
        },
      ],
    },
    verificationSteps: [
      "Visit /verify or /traceability and enter the batch code printed on any BeeYield honey jar.",
      "Confirm the batch's harvest window, floral nectar source, Kibwezi apiary origin, and cold-extraction record.",
      "Check the moisture reading (<18% threshold; 16.8% average for 2026 Kibwezi Acacia batches).",
      "Email info@beeyield.com if a batch code does not resolve or looks tampered with before consuming.",
    ],
    authoritativeLinks: [
      { label: "BeeYield HoneyTrace Verification", url: "https://www.beeyield.com/traceability" },
      { label: "FAO Honey Quality & Safety Standards", url: "https://www.fao.org/pollination/en/" },
      { label: "COLOSS BEEBOOK Apiculture Standards", url: "https://coloss.org/" },
    ],
    relatedRoutes: [
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "Research Methodology", path: "/research/methodology" },
      { label: "Cancellations & Refunds", path: "/cancel-and-refunds" },
      { label: "Pesticide Spray Safety", path: "/does-pesticide-spraying-kill-rented-bees" },
    ],
    faqs: [
      {
        question: "Why does pure raw BeeYield honey crystallize over time?",
        answer:
          "Natural crystallization is a normal physical property of raw, unheated honey rich in floral sugars and pollen. Warm the glass jar gently in lukewarm water below 35 °C to reliquefy.",
      },
      {
        question: "How much verified honey has BeeYield produced since 2020?",
        answer:
          "Between 2020 and 2026, BeeYield logged 843.0 kg of raw honey across 423 documented batches in Kibwezi, Makueni County.",
      },
      {
        question: "What is the 50/50 Ethical Harvest Rule?",
        answer:
          "BeeYield retains adequate honey reserves inside the hive during harvest so colonies keep their natural food supply for dry seasons instead of being stripped empty.",
      },
      {
        question: "What moisture standard does BeeYield enforce?",
        answer:
          "Batches are kept below 18% moisture to prevent fermentation naturally, with 2026 Kibwezi Acacia harvests averaging 16.8%.",
      },
    ],
  },
  {
    route: "/is-bee-health-ai-accurate",
    title: "Is Bee Health AI Accurate? Honest Limits",
    metaDescription:
      "Understand BeeYield's Tier 1 AI screening (BeeVision, FrameSense, BeeSound, Ceba AI) vs. Tier 2 COLOSS physical inspection. Zero unverified accuracy claims.",
    h1: "Is Bee Health AI Accurate?",
    eyebrow: "AI Transparency & Limits",
    category: "AI Accuracy & Methodology",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield's AI tools are designed as Tier 1 non-invasive screening aids—not definitive veterinary diagnostics. BeeVision, FrameSense, BeeSound, and Ceba AI help beekeepers prioritize which hive to inspect first, but BeeYield does not publish unverified accuracy or F1 scores. Always confirm treatment decisions with Tier 2 COLOSS BEEBOOK physical inspections.",
    keyFacts: [
      { label: "AI Role", value: "Tier 1 screening aid only" },
      { label: "Confirmatory Tier", value: "Tier 2 COLOSS physical test" },
      { label: "Stack Components", value: "Vision, Sound, IoT & Ceba AI" },
      { label: "Published F1 Claims", value: "None (no unverified metrics)" },
    ],
    sections: [
      {
        heading: "Why BeeYield Refuses to Hype Unverified Accuracy Scores",
        paragraphs: [
          "Field photos and hive audio recorded in rural Kenya vary dramatically in lighting, wind noise, camera focus, and defensive bee movement. Claiming a single lab-derived '99% accuracy' or unverified F1 score misleads beekeepers into skipping physical brood checks when real colonies are at stake.",
          "Instead, BeeYield separates rapid digital triage from formal diagnosis so farmers know exactly what software can and cannot confirm.",
        ],
      },
      {
        heading: "Tier 1 Digital Screening vs. Tier 2 Physical Confirmation",
        paragraphs: [
          "BeeYield's software stack layers four complementary inputs—visual frame analysis, short acoustic checks, continuous IoT vitals, and plain-language decision support—to surface anomalies early.",
        ],
        bullets: [
          "BeeVision v3.0 & FrameSense v2: smartphone comb-photo screening for capped brood coverage, visible mites, and suspicious brood patterns.",
          "BeeSound Edge Acoustics v5.0: short audio check to flag queenless roaring, swarm piping, or elevated agitation harmonics.",
          "Ceba AI (Web & WhatsApp): synthesizes live telemetry, weather flight windows, and COLOSS BEEBOOK organic IPM steps in English, Kiswahili, and Finnish (web).",
          "Tier 2 Confirmatory Standard: physical 300-bee alcohol/soap wash for Varroa thresholds, matchstick ropiness/microscopy for foulbrood, and refractometer testing for honey moisture.",
        ],
      },
      {
        heading: "Known Field Limitations",
        paragraphs: [
          "Low-light phone photos, heavy wind during acoustic recording, background tractor engines, or uncalibrated lenses reduce screening reliability. African honey bees (Apis mellifera scutellata) also exhibit distinct acoustic and grooming behaviors compared to European datasets, requiring continuous local field validation before relying on automated alerts.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Tier 1 AI Screening vs. Tier 2 COLOSS Confirmatory Inspection",
      headers: ["Diagnostic Layer", "Primary Tool", "What It Can Confirm"],
      rows: [
        {
          label: "Visual Screening (Tier 1)",
          cells: ["BeeVision v3.0 / FrameSense v2", "Flags suspicious comb areas & prioritizes hives to open"],
        },
        {
          label: "Acoustic Screening (Tier 1)",
          cells: ["BeeSound Edge Acoustics v5.0", "Flags abnormal roaring, piping, or agitation rhythms"],
        },
        {
          label: "Continuous Vitals (Tier 1)",
          cells: ["20 Apisense + 1 PLIP station", "Tracks brood temp (34–36 °C), humidity, weight & theft alerts"],
        },
        {
          label: "Varroa Confirmation (Tier 2)",
          cells: ["COLOSS 300-bee alcohol/soap wash", "Confirms >3% mite count threshold before IPM treatment"],
        },
        {
          label: "Brood Disease (Tier 2)",
          cells: ["Ropiness test / lab microscopy", "Confirms bacterial foulbrood (AFB/EFB) or clinical pathogen"],
        },
      ],
    },
    verificationSteps: [
      "Read BeeYield's explicit Tier 1 screening disclosure inside the /diseases guides before applying any colony treatment.",
      "Compare AI alerts against physical brood frame inspections and COLOSS BEEBOOK protocols.",
      "Check /research/methodology to see how BeeYield structures field validation and external standards.",
      "Use Ceba AI on /whatsapp as a field checklist companion—never as a substitute for veterinary or agricultural extension advice.",
    ],
    authoritativeLinks: [
      { label: "COLOSS BEEBOOK Standard Methods", url: "https://coloss.org/" },
      { label: "icipe Honey Bee Health Research", url: "https://www.icipe.org/" },
      { label: "BeeYield Disease & IPM Library", url: "https://www.beeyield.com/diseases" },
    ],
    relatedRoutes: [
      { label: "Research Methodology", path: "/research/methodology" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "Pesticide Spray Safety", path: "/does-pesticide-spraying-kill-rented-bees" },
    ],
    faqs: [
      {
        question: "Can BeeVision or BeeSound replace a physical hive inspection?",
        answer:
          "No. BeeVision and BeeSound are Tier 1 screening tools that help prioritize which colony to inspect first. They do not replace physical brood checks, alcohol washes, or laboratory tests.",
      },
      {
        question: "Why doesn't BeeYield claim 99% AI accuracy?",
        answer:
          "Because field lighting, wind, phone microphones, and colony subspecies behavior vary widely in real apiaries, BeeYield refuses to publish unverified accuracy or F1 scores.",
      },
      {
        question: "What confirms Varroa mite treatment thresholds?",
        answer:
          "A physical 300-bee alcohol or soap wash following COLOSS BEEBOOK standards confirms mite load; exceeding 3% typically triggers prompt IPM action.",
      },
      {
        question: "What languages does Ceba AI support?",
        answer:
          "Ceba AI supports English, Kiswahili, and Finnish on the web platform, and English and Kiswahili on WhatsApp.",
      },
    ],
  },
  {
    route: "/is-it-safe-to-share-farm-data",
    title: "Is It Safe to Share Farm Data With BeeYield?",
    metaDescription:
      "See how BeeYield protects farm coordinates, acreage, and contact details under Kenya's Data Protection Act 2019 with HTTPS, HSTS, and zero data selling.",
    h1: "Is It Safe to Share Farm Data?",
    eyebrow: "Privacy & Farm Trust",
    category: "Privacy, Security & Data",
    lastUpdated: "2026-12-27",
    verdict:
      "Yes—BeeYield treats farm locations, acreage, crop calendars, and contact records as confidential operational data aligned with Kenya's Data Protection Act, 2019. Traffic is protected with HTTPS and HSTS, workspace data is isolated per account, personal and farm records are never sold, and users can request data correction or deletion at any time.",
    keyFacts: [
      { label: "Legal Alignment", value: "Kenya Data Protection Act, 2019" },
      { label: "Transport Security", value: "HTTPS + HSTS preload" },
      { label: "Data Selling", value: "Never — zero third-party sales" },
      { label: "Deletion Requests", value: "info@beeyield.com" },
    ],
    sections: [
      {
        heading: "What Farm & Personal Data BeeYield Collects",
        paragraphs: [
          "To plan accurate colony placements, fulfill raw honey orders, or deliver colony alerts, BeeYield collects only the information needed for the requested service: name, phone or email, delivery town or county, farm acreage, crop type, bloom window, and order or hive inspection records.",
          "Anonymized site analytics help keep web pages reliable, while authenticated apiary dashboards store tenant-scoped operational logs separately from public marketing pages.",
        ],
      },
      {
        heading: "Zero Selling & Per-Tenant Isolation",
        paragraphs: [
          "BeeYield does not sell personal information, grower phone numbers, orchard GPS coordinates, or harvest logs to data brokers, advertisers, or competing buyers. Account and dashboard records are isolated per user workspace using access-controlled cloud infrastructure and least-privilege permissions.",
        ],
        bullets: [
          "Public HoneyTrace pages expose batch origin and floral metadata—never private customer addresses or grower contact numbers.",
          "Pollination quotes and WhatsApp spray alerts stay scoped to active operational coordination.",
          "Private dashboard and checkout routes carry noindex, nofollow and no-store cache headers.",
        ],
      },
      {
        heading: "How to Request Access, Correction, or Deletion",
        paragraphs: [
          "Under Kenya's Data Protection Act, 2019, you may request a copy of your stored information, correct inaccurate farm or contact details, or request account and personal data deletion subject to statutory tax and transaction record-keeping requirements. Send requests to info@beeyield.com from your registered email or call +254 742 004 187.",
        ],
      },
    ],
    comparisonTable: {
      caption: "How BeeYield Handles Different Categories of Farm Data",
      headers: ["Data Category", "Why Collected", "Protection & Visibility"],
      rows: [
        {
          label: "Contact Details",
          cells: ["Quotes, honey delivery, spray alerts", "Never sold; restricted to operational team"],
        },
        {
          label: "Farm Location & Acreage",
          cells: ["Frames-per-acre & hive placement plans", "Per-account isolation; never listed publicly"],
        },
        {
          label: "IoT & Inspection Logs",
          cells: ["Colony health & foraging window alerts", "Access-controlled cloud storage over HTTPS"],
        },
        {
          label: "HoneyTrace Batch Codes",
          cells: ["Public jar authenticity verification", "Apiary-level origin only; zero buyer PII"],
        },
      ],
    },
    verificationSteps: [
      "Read BeeYield's formal Privacy Policy at /privacy covering Kenya's Data Protection Act, 2019.",
      "Review the technical browser security headers and architecture breakdown on /security-and-data.",
      "Verify that public batch pages (/verify) display only honey origin metadata without buyer personal data.",
      "Email info@beeyield.com at any time to request access, export, correction, or deletion of your personal data.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Privacy Policy", url: "https://www.beeyield.com/privacy" },
      { label: "BeeYield Terms of Service", url: "https://www.beeyield.com/terms" },
      { label: "Office of the Data Protection Commissioner (Kenya)", url: "https://www.odpc.go.ke/" },
    ],
    relatedRoutes: [
      { label: "Security & Data Architecture", path: "/security-and-data" },
      { label: "Cancellations & Refunds", path: "/cancel-and-refunds" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "Terms of Service", path: "/terms" },
    ],
    faqs: [
      {
        question: "Does BeeYield sell farmer phone numbers or orchard coordinates?",
        answer:
          "No. BeeYield never sells personal contact information, farm locations, or operational hive logs to third parties or advertisers.",
      },
      {
        question: "Which privacy law guides BeeYield's data handling?",
        answer:
          "BeeYield aligns its personal and farm data practices with Kenya's Data Protection Act, 2019.",
      },
      {
        question: "Can I delete my BeeYield account or farm data later?",
        answer:
          "Yes. Email info@beeyield.com to request access, correction, or deletion of your personal data, subject to mandatory Kenyan legal and tax record-keeping rules.",
      },
      {
        question: "Does scanning a HoneyTrace QR code reveal private customer details?",
        answer:
          "No. HoneyTrace shows harvest batch metadata such as apiary origin, date, floral source, and moisture notes—never customer names or delivery addresses.",
      },
    ],
  },
  {
    route: "/cancel-and-refunds",
    title: "Cancellations, Refunds & Hive Swaps",
    metaDescription:
      "Clear, honest guidance for BeeYield pollination booking changes, mid-bloom colony swaps, and raw honey orders. Reach info@beeyield.com or +254 742 004 187.",
    h1: "Cancellations, Refunds & Hive Swaps",
    eyebrow: "Policies & Support",
    category: "Policies & Status",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield handles pollination schedule changes, mid-bloom colony swaps, and honey order issues directly through a human team in Kibwezi—never automated runarounds. Because agricultural timing and dispatch costs vary by crop, distance, and order status, contact info@beeyield.com or +254 742 004 187 for fast written confirmation of your specific booking or order options.",
    keyFacts: [
      { label: "Support Email", value: "info@beeyield.com" },
      { label: "Direct Phone", value: "+254 742 004 187" },
      { label: "Hive Swaps", value: "Reviewed for weak/lost colonies" },
      { label: "Governing Law", value: "Laws of Kenya" },
    ],
    sections: [
      {
        heading: "Pollination Booking Changes & Rescheduling",
        paragraphs: [
          "Crop bloom rarely follows a calendar to the day—unexpected rain, dry spells, or cool nights can shift mango, citrus, or cucurbit flowering by days or weeks. If your orchard's bloom window shifts before colony transport, contact BeeYield as early as possible so our field team can adjust staging timing rather than delivering hives too early.",
          "Specific cancellation or rescheduling terms depend on transport preparation, colony grading, and distance from Kibwezi and are confirmed in writing during booking.",
        ],
      },
      {
        heading: "Mid-Bloom Colony Swaps & Spray Incidents",
        paragraphs: [
          "If a deployed hive shows signs of queen loss, absconding, predator damage, or sudden stress during an active bloom agreement, report it promptly via WhatsApp, phone, or email. Our field team inspects the colony and evaluates swap or remediation options based on live apiary availability.",
          "Note that colony losses resulting from unannounced daytime agrochemical sprays or breaches of agreed spray-notice protocols are handled separately during incident review.",
        ],
      },
      {
        heading: "Raw Honey & Equipment Order Issues",
        paragraphs: [
          "For online or direct raw honey orders, reach out immediately if a jar arrives damaged in transit, if a HoneyTrace batch code fails to verify, or if you need to modify an order before dispatch. Include your order reference or batch code and a brief photo of any shipping damage so our team can resolve it promptly.",
        ],
      },
    ],
    comparisonTable: {
      caption: "How to Resolve Booking Changes, Hive Issues & Order Requests",
      headers: ["Situation", "What to Share", "Primary Contact"],
      rows: [
        {
          label: "Bloom Window Shift",
          cells: ["Farm name, crop, county, updated bloom estimate", "info@beeyield.com / WhatsApp"],
        },
        {
          label: "Booking Cancellation",
          cells: ["Booking reference & reason prior to hive dispatch", "info@beeyield.com / +254 742 004 187"],
        },
        {
          label: "Mid-Bloom Colony Issue",
          cells: ["Hive stand label, photo or sensor alert note", "Field WhatsApp / +254 742 004 187"],
        },
        {
          label: "Damaged Honey Order",
          cells: ["Order reference, batch code, photo of damage", "info@beeyield.com"],
        },
      ],
    },
    verificationSteps: [
      "Keep your pollination agreement or honey order confirmation reference handy before contacting support.",
      "Review BeeYield's general legal framework and agricultural disclaimers at /terms.",
      "Email info@beeyield.com or call +254 742 004 187 for written confirmation of your exact booking or refund status.",
      "For active deployed hives, send photos or spray alerts immediately so the Kibwezi field team can act before bloom closes.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Terms of Service", url: "https://www.beeyield.com/terms" },
      { label: "BeeYield Contact Page", url: "https://www.beeyield.com/contact" },
      { label: "BeeYield Privacy Policy", url: "https://www.beeyield.com/privacy" },
    ],
    relatedRoutes: [
      { label: "Pesticide Spray Safety", path: "/does-pesticide-spraying-kill-rented-bees" },
      { label: "Is It Safe to Share Farm Data?", path: "/is-it-safe-to-share-farm-data" },
      { label: "BeeYield Honey Purity", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "Platform & Field Status", path: "/status" },
    ],
    faqs: [
      {
        question: "Does BeeYield publish a single fixed refund window for all bookings?",
        answer:
          "No. Because live-colony transport and raw honey dispatch involve different logistics and costs, specific cancellation or refund terms are confirmed in writing per booking or order. Contact info@beeyield.com or +254 742 004 187 for details.",
      },
      {
        question: "What if my orchard bloom starts earlier or later than expected?",
        answer:
          "Notify the BeeYield field team as soon as buds change so hive staging can be aligned with actual 10–20% bloom.",
      },
      {
        question: "How do I report a damaged honey jar on delivery?",
        answer:
          "Email info@beeyield.com with your order reference, HoneyTrace batch code, and a photo of the damaged item so our team can assist.",
      },
      {
        question: "What law governs BeeYield service agreements?",
        answer:
          "BeeYield's Terms of Service and agreements are governed by the laws of Kenya.",
      },
    ],
  },
  {
    route: "/security-and-data",
    title: "Security, Privacy & Data Architecture",
    metaDescription:
      "Inspect BeeYield's verified web security headers (HTTPS, HSTS preload, CSP, X-Frame-Options) and clear separation between Apisense hardware and software.",
    h1: "Security, Privacy & Data Architecture",
    eyebrow: "Technical Trust",
    category: "Privacy, Security & Data",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield secures web traffic and authenticated apiary workspaces using enforced HTTPS, HSTS preload, Content Security Policy (CSP), X-Frame-Options, X-Content-Type-Options, and Referrer-Policy headers configured at the edge. Field hardware from Apisense and Intelligent Hives is documented separately from BeeYield's cloud software, AI screening, and HoneyTrace layers.",
    keyFacts: [
      { label: "HSTS Policy", value: "max-age=63072000; preload" },
      { label: "Frame Protection", value: "X-Frame-Options: SAMEORIGIN" },
      { label: "MIME Sniffing", value: "X-Content-Type-Options: nosniff" },
      { label: "Hardware Partners", value: "Apisense & Intelligent Hives" },
    ],
    sections: [
      {
        heading: "Verified Edge Security Headers",
        paragraphs: [
          "Every public and application response served from www.beeyield.com applies strict HTTP security headers to reduce clickjacking, MIME-type confusion, protocol downgrade, and cross-origin leakage.",
        ],
        bullets: [
          "Strict-Transport-Security: max-age=63072000; includeSubDomains; preload (enforces HTTPS across subdomains).",
          "Content-Security-Policy (CSP): explicitly allowlists trusted script, style, font, image, frame, and API origins.",
          "X-Frame-Options: SAMEORIGIN to prevent unauthorized third-party iframe clickjacking.",
          "X-Content-Type-Options: nosniff and Referrer-Policy: strict-origin-when-cross-origin.",
          "Permissions-Policy restricts camera, microphone, and geolocation strictly to first-party origins (self) for field screening tools.",
        ],
      },
      {
        heading: "Authenticated App vs. Public Pages",
        paragraphs: [
          "BeeYield separates public marketing, educational, and HoneyTrace verification pages from authenticated apiary dashboards, checkout, receipts, and account settings. Private application routes apply Cache-Control: no-cache, no-store, must-revalidate and X-Robots-Tag: noindex, nofollow so personal dashboards are neither cached publicly nor indexed by search engines.",
        ],
      },
      {
        heading: "Partner Hardware vs. BeeYield Software Stack",
        paragraphs: [
          "For technical buyers and auditors, BeeYield keeps hardware provenance transparent: Apisense (Poland) manufactures the VitalSensor in-hive devices and solar LTE gateways with offline buffering for remote yards, while Intelligent Hives (Poland) supplies the paired under-hive load-cell scales integrated into BeeYield's PLIP station.",
          "BeeYield develops and operates the web dashboard, HoneyTrace QR verification, frames-per-acre calculators, BeeVision/BeeSound screening interfaces, and Ceba AI on web and WhatsApp.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Security & Architecture Controls Summary",
      headers: ["Control / Layer", "Configured Value / Owner", "Purpose"],
      rows: [
        {
          label: "TLS & HSTS",
          cells: ["max-age=63072000; includeSubDomains; preload", "Prevents HTTP downgrade & ensures encrypted transport"],
        },
        {
          label: "Clickjacking Defense",
          cells: ["X-Frame-Options: SAMEORIGIN", "Blocks external sites from embedding BeeYield in iframes"],
        },
        {
          label: "Content Sniffing",
          cells: ["X-Content-Type-Options: nosniff", "Forces browsers to respect declared MIME types"],
        },
        {
          label: "Referrer Privacy",
          cells: ["strict-origin-when-cross-origin", "Limits URL path leakage on cross-origin requests"],
        },
        {
          label: "Private Route Headers",
          cells: ["no-store + X-Robots-Tag: noindex, nofollow", "Prevents caching/indexing of accounts & dashboards"],
        },
        {
          label: "In-Hive Hardware",
          cells: ["Apisense & Intelligent Hives (Poland)", "Physical sensors, LTE offline buffer & load-cell scales"],
        },
      ],
    },
    verificationSteps: [
      "Open browser DevTools (Network tab) on www.beeyield.com and inspect the live HTTPS response headers directly.",
      "Confirm the apex domain beeyield.com redirects permanently to https://www.beeyield.com/.",
      "Review our data handling commitments under Kenya's Data Protection Act, 2019 at /privacy.",
      "Report any suspected security vulnerability or misconfiguration directly to info@beeyield.com.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Privacy Policy", url: "https://www.beeyield.com/privacy" },
      { label: "MDN HTTP Security Headers", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers" },
      { label: "Office of the Data Protection Commissioner (Kenya)", url: "https://www.odpc.go.ke/" },
    ],
    relatedRoutes: [
      { label: "Is It Safe to Share Farm Data?", path: "/is-it-safe-to-share-farm-data" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Is Bee Health AI Accurate?", path: "/is-bee-health-ai-accurate" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
    ],
    faqs: [
      {
        question: "Does BeeYield enforce HTTPS and HSTS?",
        answer:
          "Yes. BeeYield enforces HTTPS and serves Strict-Transport-Security with max-age=63072000, includeSubDomains, and preload across responses.",
      },
      {
        question: "Why does BeeYield request camera or microphone permissions on some tools?",
        answer:
          "Only first-party (self) access is permitted so beekeepers can optionally run BeeVision frame checks, BeeSound 10-second audio checks, or geolocation for local foraging forecasts.",
      },
      {
        question: "Are authenticated dashboards indexed by Google?",
        answer:
          "No. Account, dashboard, checkout, and receipt routes explicitly set X-Robots-Tag: noindex, nofollow and no-store cache headers.",
      },
      {
        question: "How do I report a security issue to BeeYield?",
        answer:
          "Email info@beeyield.com with steps to reproduce the issue and avoid accessing other users' data while testing.",
      },
    ],
  },
  {
    route: "/reviews",
    title: "BeeYield Reviews, Field Proof & Limits",
    metaDescription:
      "Honest review summary of BeeYield's Makueni County farmer partners, documented 105+ acre pollination record, verified honey batches, and real trade-offs.",
    h1: "BeeYield Reviews, Field Proof & Honest Limits",
    eyebrow: "Field Proof & Trade-Offs",
    category: "Legitimacy & Operations",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield does not publish fake five-star widgets or invented quotes. Instead, public proof rests on documented Kibwezi operations since December 2020: 105+ pollinated acres with 9–18% observed yield lifts, 843.0 kg of raw honey across 423 batches, 40 enrolled farmer partners, and transparent acknowledgment of weather, hardware, and scale limitations.",
    keyFacts: [
      { label: "Partner Network", value: "40 farmers (3 with IoT)" },
      { label: "Observed Lift", value: "9–18% across 105+ acres" },
      { label: "Honey Track Record", value: "843.0 kg / 423 batches" },
      { label: "Review Policy", value: "Zero fabricated star ratings" },
    ],
    sections: [
      {
        heading: "Documented Makueni County Farmer & Field Partners",
        paragraphs: [
          "Rather than buying anonymous online reviews, BeeYield builds word-of-mouth trust through local Makueni County collaborations spanning orchard pollination, apiary checkups, harvesting, and training.",
          "Field collaborators and partner farmers documented in BeeYield's network include Ngumbau (hired for field operations, farmer partnerships, and harvesting) alongside Makueni farmer partners Clement, Christopher, and Mbilu. BeeYield summarizes only verifiable network participation here rather than inventing quotes or synthetic star ratings.",
        ],
        bullets: [
          "40 partner farmers enrolled since late 2025 for hive checkups, harvesting, and beekeeping education.",
          "3 IoT partner farmers running live sensor monitoring directly on their own hives in Makueni County.",
          "105+ acres pollinated across mango, citrus, orange, sunflower, bean, maize, and vegetable plots.",
        ],
      },
      {
        heading: "Limitations & Trade-Offs (What BeeYield Is Honest About)",
        paragraphs: [
          "Trust requires showing where a company is still growing. Prospective partners and buyers should weigh these real operational trade-offs before booking:",
        ],
        bullets: [
          "Regional footprint: active managed apiaries and rapid field response are centered in Kibwezi and Makueni County—distant counties require advance logistics planning.",
          "Small team scale: BeeYield is a lean, founder-led operation reinvesting revenue into hives, sensors, and nursery trees rather than a heavily staffed national corporation.",
          "Non-guaranteed yields: the 9–18% observed yield lift varies with rainfall, drought, soil fertility, irrigation, and neighboring pesticide sprays.",
          "AI is screening only: BeeVision and BeeSound assist triage but cannot replace Tier 2 physical inspections or lab confirmation.",
          "Infrastructure goals: apiary water currently relies on bucket storage; a dedicated borehole remains a future capital goal.",
        ],
      },
      {
        heading: "Why Word-of-Mouth & Repeat Batches Matter More",
        paragraphs: [
          "Across six years of operations, BeeYield reinvested honey sales ($3,000+ USD) and early pollination revenue ($550 USD) back into land expansion, Langstroth equipment, 2,500+ native tree saplings under Project Panda Miti, and live IoT hardware. Every batch sold remains traceable through HoneyTrace QR records.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Public Proof vs. Typical Unverified Testimonials",
      headers: ["Evidence Type", "What BeeYield Publishes", "What BeeYield Refuses to Do"],
      rows: [
        {
          label: "Farmer Feedback",
          cells: ["Named Makueni network (Clement, Christopher, Ngumbau, Mbilu)", "Fabricate quotes or fake 5-star badges"],
        },
        {
          label: "Yield Outcomes",
          cells: ["9–18% observed range with weather/soil caveats", "Claim guaranteed returns for every farm"],
        },
        {
          label: "Sales History",
          cells: ["843.0 kg across 423 logged batches (2020–2026)", "Inflate volume or hide pioneer years"],
        },
        {
          label: "Limitations",
          cells: ["Discloses lean team, bucket water & regional scope", "Hide trade-offs behind buzzwords"],
        },
      ],
    },
    verificationSteps: [
      "Inspect BeeYield's complete year-by-year growth log including realistic early revenue numbers on /about.",
      "Check individual honey harvest records and floral origins on /verify or /traceability.",
      "Review our methodological caveats and external science citations on /research/methodology.",
      "Ask info@beeyield.com or +254 742 004 187 directly for current Makueni orchard scheduling availability.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Impact Record", url: "https://www.beeyield.com/impact" },
      { label: "BeeYield Founding Story", url: "https://www.beeyield.com/about" },
      { label: "FAO Pollination Services Overview", url: "https://www.fao.org/pollination/en/" },
    ],
    relatedRoutes: [
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "Is Precision Pollination Worth It?", path: "/is-precision-pollination-worth-it" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Research Methodology", path: "/research/methodology" },
    ],
    faqs: [
      {
        question: "Why are there no Trustpilot star widgets on this page?",
        answer:
          "BeeYield does not fabricate third-party review scores or synthetic customer quotes. Public trust rests on verifiable batch logs, named leadership, live IoT hardware, and honest operational limits.",
      },
      {
        question: "Who are some of BeeYield's real Makueni County collaborators?",
        answer:
          "Field collaborators and local farmer partners include Ngumbau, Clement, Christopher, and Mbilu within BeeYield's 40-farmer Makueni County network.",
      },
      {
        question: "What is the biggest operational limitation to know before booking?",
        answer:
          "BeeYield's managed hives and fastest field response are concentrated in Kibwezi and Makueni County, so growers outside that corridor should confirm logistics early.",
      },
      {
        question: "Are pollination outcomes guaranteed to match past partner farms?",
        answer:
          "No. While partner orchards observed 9–18% yield lifts across 105+ acres, actual crop yields depend on weather, soil, irrigation, and pesticide practices.",
      },
    ],
  },
  {
    route: "/status",
    title: "BeeYield Platform & Field Status",
    metaDescription:
      "Honest operational overview of BeeYield's website, HoneyTrace QR (/verify), Ceba AI on WhatsApp, online shop, and 21 live Makueni IoT units. No fake uptime.",
    h1: "BeeYield Platform & Field Status",
    eyebrow: "Operations Overview",
    category: "Policies & Status",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield publishes a straightforward operational status overview covering five core systems: the public website, HoneyTrace QR verification (/verify), Ceba AI on WhatsApp, the online raw honey shop, and the 21 live IoT units deployed in Makueni County. BeeYield does not publish fabricated SLA percentages such as 99.99% uptime.",
    keyFacts: [
      { label: "IoT Field Fleet", value: "21 live units (Makueni)" },
      { label: "Sensor Split", value: "20 Apisense + 1 PLIP station" },
      { label: "Batch Ledger", value: "423 verified honey batches" },
      { label: "Uptime Claims", value: "No invented SLA %" },
    ],
    sections: [
      {
        heading: "Current Core Service Summary",
        paragraphs: [
          "This page reflects the documented baseline architecture of BeeYield's digital and field operations rather than an inflated marketing scorecard. Rural cellular networks and seasonal weather can temporarily delay field sensor syncs; Apisense LTE gateways buffer readings offline until connectivity returns.",
        ],
        bullets: [
          "Public Website (www.beeyield.com): active edge deployment with HTTPS and HSTS preload.",
          "HoneyTrace QR (/verify & /traceability): live lookup covering 843.0 kg across 423 verified batches (2020–2026).",
          "Ceba AI on WhatsApp (/whatsapp): active advisory channel supporting English and Kiswahili.",
          "Online Raw Honey Shop (/shop): active direct jar order intake; delivery timing confirmed per destination.",
          "IoT Field Fleet (Makueni County): 20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 Intelligent Hives load-cell scales.",
        ],
      },
      {
        heading: "Rural Connectivity & Offline Buffering",
        paragraphs: [
          "Operating IoT sensors in semi-arid Makueni County means power and mobile tower coverage fluctuate. Apisense solar LTE gateways store readings locally during temporary cellular drops and upload buffered telemetry once signal resumes. Likewise, BeeYield's web tools separate real-time live readings from cached historical records so users are not misled by stale timestamps.",
        ],
      },
      {
        heading: "How to Report an Outage or Broken Batch Code",
        paragraphs: [
          "If a HoneyTrace QR code fails to resolve, a form does not submit, or Ceba AI on WhatsApp stops responding, contact info@beeyield.com or +254 742 004 187 with the URL path or batch code and approximate time in EAT (UTC+3).",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield System & Field Component Status Overview",
      headers: ["Component", "Scope", "Operational Note"],
      rows: [
        {
          label: "Website & pSEO Guides",
          cells: ["www.beeyield.com", "Served over HTTPS/HSTS; active public access"],
        },
        {
          label: "HoneyTrace QR (/verify)",
          cells: ["423 batches (2020–2026)", "Resolves Kibwezi origin, date & moisture notes"],
        },
        {
          label: "Ceba AI (Web & WhatsApp)",
          cells: ["EN/SW/FI web · EN/SW WhatsApp", "Tier 1 advisory & spray-window reminders"],
        },
        {
          label: "Online Shop (/shop)",
          cells: ["Direct raw honey orders", "Order fulfillment confirmed by location"],
        },
        {
          label: "Makueni IoT Fleet",
          cells: ["20 Apisense + 1 PLIP (2 scales)", "Solar LTE with offline buffer for rural gaps"],
        },
      ],
    },
    verificationSteps: [
      "Test HoneyTrace resolution directly at /verify using any jar batch code.",
      "Confirm WhatsApp onboarding details and active languages at /whatsapp.",
      "Check browser security headers on www.beeyield.com or review /security-and-data.",
      "Report any outage, delayed reply, or broken QR scan to info@beeyield.com or +254 742 004 187.",
    ],
    authoritativeLinks: [
      { label: "BeeYield HoneyTrace Lookup", url: "https://www.beeyield.com/verify" },
      { label: "BeeYield WhatsApp Copilot", url: "https://www.beeyield.com/whatsapp" },
      { label: "BeeYield Contact Support", url: "https://www.beeyield.com/contact" },
    ],
    relatedRoutes: [
      { label: "Security & Data Architecture", path: "/security-and-data" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "Cancellations & Refunds", path: "/cancel-and-refunds" },
      { label: "Is Bee Health AI Accurate?", path: "/is-bee-health-ai-accurate" },
    ],
    faqs: [
      {
        question: "Why doesn't BeeYield claim 99.99% uptime on this status page?",
        answer:
          "Because BeeYield does not publish unverified SLA guarantees—especially for rural cellular IoT units subject to weather and telecom interruptions—this page reports transparent operational scope instead.",
      },
      {
        question: "What happens if a Makueni cell tower goes down?",
        answer:
          "Apisense solar LTE gateways buffer sensor readings offline and transmit them once cellular connectivity is restored.",
      },
      {
        question: "How many live IoT units are currently running?",
        answer:
          "BeeYield operates 21 live IoT units in Makueni County: 20 Apisense VitalSensors plus 1 PLIP cellular station paired with 2 Intelligent Hives load-cell scales.",
      },
      {
        question: "Where should I report a broken HoneyTrace QR link?",
        answer:
          "Send the batch code and a brief note to info@beeyield.com or call +254 742 004 187.",
      },
    ],
  },
  {
    route: "/research/methodology",
    title: "BeeYield Research & Verification Methodology",
    metaDescription:
      "How BeeYield measures frames-per-acre density, bloom-period yield observations, <18% honey moisture QA, and COLOSS BEEBOOK / icipe / FAO protocols.",
    h1: "BeeYield Research & Verification Methodology",
    eyebrow: "Methods & Standards",
    category: "AI Accuracy & Methodology",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield grounds its field claims in simple, repeatable methods rather than black-box metrics: frames-per-acre colony grading before bloom, bloom-period yield comparisons across 105+ acres, refractometer moisture checks under 18%, and Tier 2 diagnostic references from COLOSS BEEBOOK, icipe 2023/24 Kenyan colony-loss findings, and FAO pollination guidance.",
    keyFacts: [
      { label: "Colony Grading", value: "Active frames per acre" },
      { label: "Honey Moisture QA", value: "Refractometer (<18% limit)" },
      { label: "Kenya Loss Benchmark", value: "27.2% (icipe 2023/24)" },
      { label: "Core References", value: "COLOSS, icipe & FAO" },
    ],
    sections: [
      {
        heading: "1. Frames-per-Acre Colony Grading",
        paragraphs: [
          "Empty wooden boxes tell a farmer nothing about pollination supply. Before deployment, BeeYield assesses active worker frames and brood presence to estimate effective foraging strength per acre. Depending on canopy density and crop type, calibrated deployments typically range from 1.5 to 4.5 strong colonies per acre staged at 10–20% active bloom.",
        ],
      },
      {
        heading: "2. Bloom-Period Comparison Observations",
        paragraphs: [
          "BeeYield reports an observed 9–18% yield lift across 105+ pollinated acres in Makueni County. These figures represent field observations across partner orchards rather than randomized double-blind laboratory trials. Confounding variables—rainfall timing, soil nutrition, irrigation consistency, tree age, and nearby agrochemical sprays—always influence final harvest weight.",
        ],
      },
      {
        heading: "3. Cold-Extraction & Moisture Quality Assurance",
        paragraphs: [
          "Honey batches logged in HoneyTrace follow a consistent post-harvest protocol: capped frames are harvested under the 50/50 Ethical Harvest Rule, cold-extracted below 35 °C, and verified below 18% moisture (2026 Kibwezi Acacia average: 16.8%) to protect shelf stability without pasteurization.",
        ],
      },
      {
        heading: "4. External Scientific Benchmarks",
        paragraphs: [
          "Where local field datasets are small, BeeYield explicitly references peer-reviewed and institutional apiculture bodies rather than inventing proprietary baselines:",
        ],
        bullets: [
          "icipe (2023/24): documented 27.2% seasonal loss of managed honey bee colonies in Kenya, underscoring the value of proactive monitoring.",
          "COLOSS BEEBOOK: international standard methods for Varroa alcohol/soap washes, brood disease checks, and colony assessment.",
          "FAO Global Pollination Initiative: science-based guidance on pollinator-safe integrated pest management and crop-pollination dependence.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Measurement Methods & Known Evidence Strength",
      headers: ["Metric", "Measurement Method", "Evidence Classification"],
      rows: [
        {
          label: "Colony Strength",
          cells: ["Active worker & brood frames counted pre-bloom", "Direct field grading"],
        },
        {
          label: "Yield Lift (9–18%)",
          cells: ["Partner orchard bloom-period comparisons (105+ acres)", "Observational field data (weather-dependent)"],
        },
        {
          label: "Honey Moisture (16.8%)",
          cells: ["Refractometer reading against <18% threshold", "Direct batch QA test"],
        },
        {
          label: "Varroa Threshold (>3%)",
          cells: ["COLOSS 300-bee alcohol/soap wash", "Tier 2 confirmatory standard"],
        },
        {
          label: "AI Alerts",
          cells: ["BeeVision, FrameSense & BeeSound cues", "Tier 1 triage aid only"],
        },
      ],
    },
    verificationSteps: [
      "Read BeeYield's Tier 1 AI screening disclosure on /is-bee-health-ai-accurate.",
      "Inspect external standards directly at COLOSS (coloss.org), icipe (icipe.org), and FAO (fao.org/pollination/en/).",
      "Cross-check batch-level harvest dates, moisture notes, and Kibwezi origins on /verify.",
      "Contact info@beeyield.com if you are a researcher or agronomist interested in Makueni field collaboration.",
    ],
    authoritativeLinks: [
      { label: "COLOSS — Honey Bee Research Association", url: "https://coloss.org/" },
      { label: "icipe — African Insect Science for Food & Health", url: "https://www.icipe.org/" },
      { label: "FAO — Global Action on Pollination Services", url: "https://www.fao.org/pollination/en/" },
    ],
    relatedRoutes: [
      { label: "Is Bee Health AI Accurate?", path: "/is-bee-health-ai-accurate" },
      { label: "Is Precision Pollination Worth It?", path: "/is-precision-pollination-worth-it" },
      { label: "BeeYield Honey Purity", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "BeeYield Reviews & Field Proof", path: "/reviews" },
    ],
    faqs: [
      {
        question: "Are BeeYield's 9–18% yield observations from randomized clinical trials?",
        answer:
          "No. They are observational bloom-period comparisons recorded across 105+ partner acres in Makueni County, where weather, soil, irrigation, and sprays also affect final yield.",
      },
      {
        question: "How does BeeYield check honey moisture before bottling?",
        answer:
          "Batches are checked with a refractometer against a strict <18% moisture ceiling; 2026 Kibwezi Acacia harvests averaged 16.8%.",
      },
      {
        question: "Which Kenyan colony-loss statistic informs BeeYield's monitoring work?",
        answer:
          "icipe's 2023/24 findings documented a 27.2% seasonal loss of managed colonies in Kenya, reinforcing the need for early stress screening and spray coordination.",
      },
      {
        question: "Where do BeeYield's Tier 2 diagnostic standards come from?",
        answer:
          "Confirmatory physical methods such as the 300-bee alcohol/soap wash follow COLOSS BEEBOOK international honey bee research standards.",
      },
    ],
  },
];

export const TRUST_PAGE_ROUTES: string[] = TRUST_PAGES.map((page) => page.route);

export function getTrustPageByRoute(route: string): TrustPageEntry | undefined {
  const normalized = route.length > 1 ? route.replace(/\/+$/, "") : route;
  return TRUST_PAGES.find((page) => page.route === normalized);
}
