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
      { label: "Does Beekeeping Work in Dry Areas?", path: "/does-beekeeping-work-in-dry-areas" },
      { label: "Verify a Honey Batch", path: "/traceability" },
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
      { label: "Precision Pollination Cost Drivers", path: "/how-much-does-precision-pollination-cost" },
      { label: "Does BeeYield Deliver Across Kenya?", path: "/does-beeyield-ship-honey-outside-nairobi" },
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
      { label: "Are Rented Bees Dangerous to Workers?", path: "/are-rented-bees-dangerous-to-workers" },
      { label: "Is Raw Honey Safe for Babies?", path: "/is-raw-honey-safe-for-babies" },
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
      { label: "Do Bees Increase Mango Yields?", path: "/do-bees-increase-mango-yield" },
      { label: "How Many Hives Per Acre?", path: "/how-many-hives-per-acre-do-i-need" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Research Methodology", path: "/research/methodology" },
    ],
    faqs: [
      {
        question: "Why are there no third-party star widgets on this page?",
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
      { label: "BeeYield HoneyTrace Lookup", url: "https://www.beeyield.com/traceability" },
      { label: "BeeYield WhatsApp Copilot", url: "https://www.beeyield.com/whatsapp" },
      { label: "BeeYield Contact Support", url: "https://www.beeyield.com/contact" },
    ],
    relatedRoutes: [
      { label: "Security & Data Architecture", path: "/security-and-data" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "Is BeeYield Ceba AI Free?", path: "/is-beeyield-ceba-ai-free" },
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
      { label: "How Does Apisense Sensor Work?", path: "/how-does-apisense-sensor-work" },
      { label: "Is Precision Pollination Worth It?", path: "/is-precision-pollination-worth-it" },
      { label: "BeeYield Honey Purity", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "How to Tell If Honey Is Pure in Kenya", path: "/how-to-tell-if-honey-is-pure-in-kenya" },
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
  {
    route: "/do-bees-increase-mango-yield",
    title: "Do Bees Increase Mango Yields? Kenya Field Data",
    metaDescription:
      "See how honey bee pollination supports Apple and Ngowe mango panicles across 43 tracked Makueni acres, morning anthesis, and why 9–18% lift is not guaranteed.",
    h1: "Do Bees Increase Mango Yields?",
    eyebrow: "Mango Pollination Evidence",
    category: "Pollination ROI & Safety",
    lastUpdated: "2026-12-27",
    verdict:
      "Yes, honey bees commonly improve mango fruit set when orchards have weak wild pollinator activity. Across 43 tracked acres of Apple and Ngowe mangoes in Kibarani and Kiunduani, Makueni County, BeeYield partner orchards observed 9–18% yield lifts—though final tonnage always depends on weather, irrigation, soil fertility, and pesticide timing.",
    keyFacts: [
      { label: "Tracked Mango Area", value: "43 acres (Makueni County)" },
      { label: "Primary Varieties", value: "Apple & Ngowe mangoes" },
      { label: "Florets per Panicle", value: ">2,000 florets" },
      { label: "Observed Lift Range", value: "9–18% (non-guaranteed)" },
    ],
    sections: [
      {
        heading: "Why Mango Panicles Rely on Insect Visitation",
        paragraphs: [
          "A single mango panicle carries more than 2,000 individual florets, combining male and hermaphrodite flowers that open primarily during morning anthesis. Wind alone moves very little sticky mango pollen between florets, so insect pollinators—especially honey bees, flies, and solitary bees—drive effective pollen transfer and ovule fertilization.",
          "In commercial blocks of Apple and Ngowe mangoes where surrounding bushland has been cleared or sprayed frequently, wild pollinator density often falls short during the brief peak-bloom window, leading to lower fruit retention and early fruit drop.",
        ],
      },
      {
        heading: "Kibarani & Kiunduani Makueni Observations",
        paragraphs: [
          "Within BeeYield's 105+ pollinated acres in Makueni County, 43 acres represent tracked mango orchards—primarily Apple and Ngowe varieties located in Kibarani and Kiunduani. Placing strong, bloom-timed Langstroth colonies at 10–20% active bloom supports heavier morning panicle visitation.",
          "Partner farms recorded 9–18% observed yield lifts across bloom-period comparisons, along with more uniform fruit sizing. BeeYield reports these as real-world field observations rather than randomized controlled trials.",
        ],
        bullets: [
          "Target density: 1 to 2 strong hives/acre standard, or 2 to 4 hives/acre in dense commercial orchards (target 24 active frames per acre).",
          "Peak transfer window: morning anthesis when receptive stigmas and fresh pollen overlap.",
          "Spray protection: colonies require night-only or blossom-safe agrochemical scheduling to remain active.",
        ],
      },
      {
        heading: "When Bees Alone Will Not Lift Mango Harvests",
        paragraphs: [
          "Pollination cannot compensate for severe moisture stress, nutrient deficiency, anthracnose, powdery mildew, fruit-fly pressure, or unannounced daytime insecticide sprays. Growers achieve the strongest return when managed hives reinforce sound irrigation, pruning, and pollinator-safe integrated pest management.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Mango Pollination Dynamics: Managed Support vs. Unmanaged Bloom",
      headers: ["Factor", "Managed Bloom-Timed Hives", "Relying on Wild Pollinators Only"],
      rows: [
        {
          label: "Morning Anthesis Coverage",
          cells: ["High-density honey bee visits across >2,000 florets/panicle", "Variable and weather-dependent"],
        },
        {
          label: "Colony Grading",
          cells: ["Active frames verified pre-bloom (target 24 FPA)", "Unmeasured ambient insect population"],
        },
        {
          label: "Field Context (Makueni)",
          cells: ["43 tracked acres in Kibarani & Kiunduani (Apple & Ngowe)", "No structured baseline tracking"],
        },
        {
          label: "Yield Outcome",
          cells: ["9–18% observed lift (weather & farm-care dependent)", "Vulnerable to early fruit drop in deficit blocks"],
        },
      ],
    },
    verificationSteps: [
      "Walk your Apple or Ngowe mango blocks between 7:00 AM and 10:00 AM during bloom to count active pollinators on open panicles.",
      "Review BeeYield's methodological caveats and observational evidence framing at /research/methodology.",
      "Confirm whether neighboring plots apply insecticides during flowering before booking colonies.",
      "Request a bloom-timing and frames-per-acre assessment at /pollination-request.",
    ],
    authoritativeLinks: [
      { label: "FAO — Global Action on Pollination Services", url: "https://www.fao.org/pollination/en/" },
      { label: "icipe — African Insect Science for Food & Health", url: "https://www.icipe.org/" },
      { label: "BeeYield Research Methodology", url: "https://www.beeyield.com/research/methodology" },
    ],
    relatedRoutes: [
      { label: "How Many Hives Per Acre?", path: "/how-many-hives-per-acre-do-i-need" },
      { label: "Is Precision Pollination Worth It?", path: "/is-precision-pollination-worth-it" },
      { label: "Precision Pollination Cost Drivers", path: "/how-much-does-precision-pollination-cost" },
      { label: "Pesticide Spray Safety", path: "/does-pesticide-spraying-kill-rented-bees" },
    ],
    faqs: [
      {
        question: "Do mangoes need honey bees to set fruit?",
        answer:
          "Mangoes show high insect-pollination dependence (50–90%) because sticky pollen rarely moves well by wind across >2,000 florets per panicle. Honey bees and other floral visitors significantly support fruit set.",
      },
      {
        question: "Which mango varieties did BeeYield track in Makueni County?",
        answer:
          "BeeYield tracked 43 acres of mango orchards in Kibarani and Kiunduani, Makueni County, primarily growing Apple and Ngowe varieties.",
      },
      {
        question: "Is a 9–18% mango yield increase guaranteed?",
        answer:
          "No. The 9–18% range reflects partner-farm bloom-period observations and varies with rainfall, soil nutrition, irrigation, disease pressure, and spray practices.",
      },
      {
        question: "When should hives enter a mango orchard?",
        answer:
          "Hives are typically staged at 10–20% active bloom so worker bees orient directly to opening mango panicles during morning anthesis.",
      },
    ],
  },
  {
    route: "/how-many-hives-per-acre-do-i-need",
    title: "How Many Beehives Per Acre Do I Need?",
    metaDescription:
      "Match beehive density to crop type in Kenya—mango, avocado, citrus, sunflower, and maize intercrops—and learn why frames per acre beats box counting.",
    h1: "How Many Beehives Per Acre Do I Need?",
    eyebrow: "Stocking Density Guide",
    category: "Pollination ROI & Safety",
    lastUpdated: "2026-12-27",
    verdict:
      "Hive count per acre depends on crop dependence, canopy density, and colony strength measured in active frames—not empty boxes. In BeeYield field planning, commercial mangoes use 2–4 hives/acre (1–2 standard), avocados and vegetables use 2–4, citrus and oranges use 2–3, sunflower uses 1.5–3, and maize intercrops use 1–2.",
    keyFacts: [
      { label: "Commercial Mangoes", value: "2–4 hives/acre (24 FPA)" },
      { label: "Avocado / Vegetables", value: "2–4 hives/acre (20–32 FPA)" },
      { label: "Citrus / Oranges", value: "2–3 hives/acre (20–22 FPA)" },
      { label: "Sunflower / Maize Intercrop", value: "1.5–3 / 1–2 hives/acre" },
    ],
    sections: [
      {
        heading: "Why Frames Per Acre Beats Counting Boxes",
        paragraphs: [
          "Two wooden Langstroth boxes can hold dramatically different foraging workforces. A weak box with only 3 occupied frames delivers less than half the pollination power of a vigorous colony covering 8 or more active frames of bees and brood.",
          "BeeYield grades colonies by active frames per acre (FPA) before deployment so growers pay for actual foraging strength rather than box counts alone.",
        ],
      },
      {
        heading: "Crop-Specific Stocking Ranges",
        paragraphs: [
          "Different floral structures attract bees at different rates. Highly dependent or competing-bloom crops require denser frame coverage than self-pollinated or wind-pollinated intercrops.",
        ],
        bullets: [
          "Mangoes (50–90% dependence): 1 to 2 hives/acre standard, or 2 to 4 hives/acre for dense commercial orchards (target 24 FPA).",
          "Avocados (65–90% dependence): 2 to 4 hives/acre to cover dichogamous Type A/B daily openings (target 32 FPA).",
          "Citrus & Oranges (cultivar-dependent): 2 to 3 hives/acre on responsive cultivars (target 20–22 FPA).",
          "Sunflower (65–100% dependence): 1.5 to 3 hives/acre for disk-floret seed fill and oil yield (target 16 FPA).",
          "Maize intercrops (0% maize dependence): 1 to 2 companion hives/acre to harvest tassel pollen while pollinating intercropped beans or vegetables (target 8 FPA).",
        ],
      },
      {
        heading: "Adjusting for Field Layout & Competing Flora",
        paragraphs: [
          "Windbreaks, steep slopes, scattered flowering weeds, and surrounding Acacia or Sisal forage all change how far workers travel. Splitting hives into shaded peripheral clusters around 10–20% active bloom generally distributes foraging pressure more evenly than stacking every box at a single corner.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Reference Hive Density & Target Frames Per Acre (FPA)",
      headers: ["Crop", "Bee Dependence", "Hives / Acre", "Target FPA"],
      rows: [
        {
          label: "Mangoes",
          cells: ["High (50–90%)", "1–2 (2–4 dense commercial)", "24"],
        },
        {
          label: "Avocados",
          cells: ["High (65–90%)", "2–4", "32"],
        },
        {
          label: "Citrus / Oranges",
          cells: ["Moderate–High (cultivar)", "2–3", "20–22"],
        },
        {
          label: "Sunflower",
          cells: ["High (65–100%)", "1.5–3", "16"],
        },
        {
          label: "Maize (Intercrop)",
          cells: ["0% (wind; forage companion)", "1–2 companion", "8"],
        },
        {
          label: "Onion Seed",
          cells: ["100% (seed production)", "4–6", "48"],
        },
      ],
    },
    verificationSteps: [
      "Identify your exact crop cultivar and whether it is responsive to cross-pollination (especially for citrus and tomatoes).",
      "Request active frame-strength verification instead of comparing quotes solely by box count.",
      "Map shaded placement stands along orchard edges away from foot paths and irrigation gates.",
      "Submit acreage and expected bloom dates at /pollination-request for a tailored FPA plan.",
    ],
    authoritativeLinks: [
      { label: "FAO — Pollination Services & Crop Dependence", url: "https://www.fao.org/pollination/en/" },
      { label: "COLOSS — Honey Bee Colony Assessment Standards", url: "https://coloss.org/" },
      { label: "BeeYield Pollination Request", url: "https://www.beeyield.com/pollination-request" },
    ],
    relatedRoutes: [
      { label: "Do Bees Increase Mango Yields?", path: "/do-bees-increase-mango-yield" },
      { label: "Precision Pollination Cost Drivers", path: "/how-much-does-precision-pollination-cost" },
      { label: "Are Rented Bees Dangerous?", path: "/are-rented-bees-dangerous-to-workers" },
      { label: "Research Methodology", path: "/research/methodology" },
    ],
    faqs: [
      {
        question: "Why does BeeYield measure frames per acre instead of just hives per acre?",
        answer:
          "Because colony population varies widely between boxes, counting active frames of bees and brood reflects true foraging capacity better than counting wooden hives.",
      },
      {
        question: "How many hives per acre do maize fields need?",
        answer:
          "Maize itself is wind-pollinated (0% bee dependency). Placing 1 to 2 companion hives per acre supports honey bees collecting tassel pollen while pollinating intercropped beans or vegetables.",
      },
      {
        question: "Are 2 to 4 hives per acre always required for mangoes?",
        answer:
          "Standard mango plots often use 1 to 2 strong hives per acre, while dense commercial blocks or areas with weak wild pollinator populations step up to 2 to 4 hives per acre.",
      },
      {
        question: "Do greenhouse tomatoes use standard honey bee hives?",
        answer:
          "Tomatoes require buzz pollination to release pollen from tubular anthers; in Kenya, BeeYield supports native solitary/carpenter bee habitat and mechanical or microclimate workflows instead of restricted imported bumblebees.",
      },
    ],
  },
  {
    route: "/are-rented-bees-dangerous-to-workers",
    title: "Are Rented Bees Dangerous to Farm Workers?",
    metaDescription:
      "Learn how BeeYield safely deploys East African honey bees (Apis mellifera scutellata) using setback zones, dusk/dawn handling, signage, and calm timing.",
    h1: "Are Rented Bees Dangerous to Workers?",
    eyebrow: "Orchard & Worker Safety",
    category: "Pollination ROI & Safety",
    lastUpdated: "2026-12-27",
    verdict:
      "East African honey bees (Apis mellifera scutellata) are naturally more defensive than temperate European bees, so careless placement creates real sting risks. Managed deployments remain safe for farm crews when hives sit in marked setback zones away from walkways, are moved strictly at dusk or dawn, and stay undisturbed during midday heat.",
    keyFacts: [
      { label: "Local Subspecies", value: "Apis mellifera scutellata" },
      { label: "Movement Window", value: "Dusk / dawn only" },
      { label: "Field Controls", value: "Setback placement & signage" },
      { label: "Worker Safety", value: "Briefings + no midday disturbance" },
    ],
    sections: [
      {
        heading: "Respecting Apis mellifera scutellata Behavior",
        paragraphs: [
          "Kenya's native honey bee, Apis mellifera scutellata, is an exceptional tropical forager well suited to semi-arid heat and heavy orchard blooms. It also defends its brood nest faster than milder European subspecies if exposed to engine vibration, loud slashing, shadows across the entrance, or midday heat stress.",
          "Treating African honey bees with professional respect—rather than placing boxes beside footpaths or livestock pens—keeps both farm workers and colonies calm.",
        ],
      },
      {
        heading: "Placement Setbacks, Flight Paths & Signage",
        paragraphs: [
          "Before offloading any hive, BeeYield's Kibwezi field team walks the boundary with the farm manager to select shaded, low-traffic edges oriented away from harvest tracks, boreholes, homes, and animal troughs.",
        ],
        bullets: [
          "Setback buffers: keep hive entrances pointed toward the crop canopy or bush barrier, never into open worker footpaths.",
          "Clear warning signage: mark active stand perimeters so casual visitors and spray contractors recognize live hives.",
          "Livestock separation: secure perimeter spacing away from tethered cattle, goats, or poultry yards.",
        ],
      },
      {
        heading: "Dusk/Dawn Handling & Calm Inspection Timing",
        paragraphs: [
          "Transport, loading, and offloading happen exclusively at dusk or before sunrise when foraging bees are inside the box and ambient temperatures are cool. Routine field checks avoid stormy evenings, heavy winds, and peak midday sun—and heavy brush-clearing or tractor mowing near stands is scheduled outside active flight peaks.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Safe Commercial Deployment vs. High-Risk Hive Placement",
      headers: ["Safety Control", "BeeYield Managed Protocol", "Avoid This Mistake"],
      rows: [
        {
          label: "Placement Zone",
          cells: ["Shaded setback edge angled toward crop canopy", "Directly beside footpaths, gates, or homes"],
        },
        {
          label: "Delivery & Removal",
          cells: ["Dusk or pre-dawn with strapped, screened entrances", "Midday transport in bright heat"],
        },
        {
          label: "Site Identification",
          cells: ["Visible stand signage & crew orientation briefing", "Unmarked boxes hidden in tall grass"],
        },
        {
          label: "Nearby Farm Work",
          cells: ["Avoid loud mowing/spraying near stands during peak flight", "Running brush-cutters beside hive entrances"],
        },
      ],
    },
    verificationSteps: [
      "Walk proposed setback edges with BeeYield before bloom so crew footpaths and livestock routes stay clear.",
      "Brief farm workers on hive stand locations and confirm whether any team member has a known severe bee-venom allergy.",
      "Schedule tractor slashing, weeding, and agrochemical spraying outside peak daytime foraging hours.",
      "Call +254 742 004 187 immediately if a stand is knocked over or shows unusual defensive behavior.",
    ],
    authoritativeLinks: [
      { label: "FAO — Beekeeping Safety & Good Apiary Practice", url: "https://www.fao.org/pollination/en/" },
      { label: "icipe — East African Honey Bee Research", url: "https://www.icipe.org/" },
      { label: "BeeYield Pesticide Spray Safety", url: "https://www.beeyield.com/does-pesticide-spraying-kill-rented-bees" },
    ],
    relatedRoutes: [
      { label: "Pesticide Spray Safety", path: "/does-pesticide-spraying-kill-rented-bees" },
      { label: "How Many Hives Per Acre?", path: "/how-many-hives-per-acre-do-i-need" },
      { label: "Cancellations & Refunds", path: "/cancel-and-refunds" },
      { label: "How Does Apisense Work?", path: "/how-does-apisense-sensor-work" },
    ],
    faqs: [
      {
        question: "Are Kenyan honey bees more defensive than European bees?",
        answer:
          "Yes. Apis mellifera scutellata defends its nest more rapidly when disturbed by heat, noise, vibration, or shadows, which is why setback placement and dusk/dawn handling are essential.",
      },
      {
        question: "Can farm workers continue routine tasks while hives are in the orchard?",
        answer:
          "Yes, provided workers stay outside marked stand buffers, avoid mowing directly beside entrances during midday, and follow the pre-deployment briefing.",
      },
      {
        question: "When does BeeYield deliver and collect rented hives?",
        answer:
          "All colony transport and placement occur at dusk or dawn when bees are calm and clustered inside their hives.",
      },
      {
        question: "What should we do if someone on the crew has a severe bee allergy?",
        answer:
          "Inform the farm manager and BeeYield before deployment, assign that worker to blocks far from stand buffers, and keep appropriate emergency medical plans ready.",
      },
    ],
  },
  {
    route: "/how-much-does-precision-pollination-cost",
    title: "How Much Does Precision Pollination Cost?",
    metaDescription:
      "Understand the real cost drivers behind BeeYield precision pollination in Kenya—crop, acreage, bloom duration, distance from Kibwezi HQ, and monitoring tier.",
    h1: "How Much Does Precision Pollination Cost?",
    eyebrow: "Transparent Quote Factors",
    category: "Pollination ROI & Safety",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield does not publish a single flat per-hive rate because agricultural pollination costs depend directly on five variables: crop type, total acreage and frame density, bloom duration, transport distance from Kibwezi HQ, and whether optional IoT monitoring is included. Request a written custom quote directly at /pollination-request.",
    keyFacts: [
      { label: "Pricing Model", value: "Custom written quote" },
      { label: "Core Unit", value: "Active frames per acre (FPA)" },
      { label: "Dispatch Base", value: "Kibwezi, Makueni County" },
      { label: "Quote Intake", value: "/pollination-request" },
    ],
    sections: [
      {
        heading: "Why Flat Online Hive Prices Are Misleading",
        paragraphs: [
          "A two-acre mango orchard five kilometers from Kibwezi requires vastly different logistics than a remote high-density onion-seed block requiring double the active frames per acre. Quoting a single generic number online hides colony strength differences and transport realities.",
          "BeeYield scopes every engagement around actual farm parameters so growers see what drives the final written quote before committing.",
        ],
      },
      {
        heading: "The Five Core Cost Drivers",
        paragraphs: [
          "When preparing a pollination estimate, BeeYield evaluates five transparent operational factors:",
        ],
        bullets: [
          "Crop type & floral demand: high-dependence crops (such as avocado, dense commercial mango, or onion seed) require higher target FPA than standard intercrops.",
          "Acreage & frame density: total active frames needed across the block determines colony count and pre-bloom grading labor.",
          "Bloom duration: short single-flush blooms require fewer standing weeks than staggered multi-flush flowering windows.",
          "Transport distance from Kibwezi HQ: dusk/dawn night-haul distance, road access, and site-staging complexity directly affect logistics.",
          "Monitoring tier: standard field checkups versus live IoT telemetry (Apisense VitalSensor or PLIP scale tracking where available).",
        ],
      },
      {
        heading: "How to Get an Accurate Written Estimate",
        paragraphs: [
          "Share your county, crop variety, acreage, expected bloom start date, and recent spray schedule via /pollination-request, info@beeyield.com, or +254 742 004 187. Our Kibwezi team replies with an itemized recommendation covering target frames per acre, staging dates, and safety requirements.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Key Variables That Shape Your Precision Pollination Quote",
      headers: ["Cost Driver", "Lower Resource Demand", "Higher Resource Demand"],
      rows: [
        {
          label: "Crop & Target FPA",
          cells: ["Companion maize/beans (8–12 FPA)", "Commercial mango/avocado/onion seed (24–48 FPA)"],
        },
        {
          label: "Acreage & Stands",
          cells: ["Compact smallholder block, single stand", "Large orchard requiring distributed stand clusters"],
        },
        {
          label: "Bloom Duration",
          cells: ["Single brief flowering flush", "Extended or staggered multi-week bloom"],
        },
        {
          label: "Distance from Kibwezi",
          cells: ["Local Makueni corridor haul", "Cross-county dusk/dawn transport & escort"],
        },
        {
          label: "Monitoring Tier",
          cells: ["Scheduled physical field checkups", "Live IoT sensor telemetry overlay"],
        },
      ],
    },
    verificationSteps: [
      "Check your crop's reference hives/acre and target FPA at /how-many-hives-per-acre-do-i-need.",
      "Note your block's distance from Kibwezi HQ and expected 10–20% bloom date.",
      "Submit your details at /pollination-request to receive a written custom quote.",
      "Confirm rescheduling and spray-notice responsibilities in writing before hive dispatch.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Pollination Request Form", url: "https://www.beeyield.com/pollination-request" },
      { label: "BeeYield Contact Page", url: "https://www.beeyield.com/contact" },
      { label: "FAO — Economics of Pollination Services", url: "https://www.fao.org/pollination/en/" },
    ],
    relatedRoutes: [
      { label: "Is Precision Pollination Worth It?", path: "/is-precision-pollination-worth-it" },
      { label: "How Many Hives Per Acre?", path: "/how-many-hives-per-acre-do-i-need" },
      { label: "Do Bees Increase Mango Yields?", path: "/do-bees-increase-mango-yield" },
      { label: "Cancellations & Refunds", path: "/cancel-and-refunds" },
    ],
    faqs: [
      {
        question: "Why doesn't BeeYield list fixed KES or USD prices on this page?",
        answer:
          "Final pollination costs depend on crop type, acreage, target frames per acre, bloom duration, haul distance from Kibwezi HQ, and optional IoT monitoring—so BeeYield provides custom written quotes rather than misleading flat rates.",
      },
      {
        question: "How do I request a pollination quote from BeeYield?",
        answer:
          "Submit your crop, acreage, location, and expected bloom date at /pollination-request, or contact info@beeyield.com or +254 742 004 187.",
      },
      {
        question: "Does BeeYield charge per box or per active colony strength?",
        answer:
          "BeeYield plans and recommends deployments around active frames per acre (FPA) so growers receive verified foraging strength rather than empty boxes.",
      },
      {
        question: "Does distance from Kibwezi affect the quote?",
        answer:
          "Yes. Because live colonies move exclusively at dusk or dawn, road access and distance from BeeYield's Kibwezi HQ directly affect transport logistics.",
      },
    ],
  },
  {
    route: "/how-to-tell-if-honey-is-pure-in-kenya",
    title: "How to Tell If Honey Is Pure in Kenya",
    metaDescription:
      "Learn how to verify pure raw honey in Kenya using HoneyTrace QR (/verify), <35 °C cold extraction, <18% moisture checks—and why water/match home tests fail.",
    h1: "How to Tell If Honey Is Pure in Kenya",
    eyebrow: "Consumer Purity Guide",
    category: "Honey Purity & Traceability",
    lastUpdated: "2026-12-27",
    verdict:
      "Popular kitchen tricks—like dropping honey in water, lighting a match, or rubbing a thumb—cannot reliably detect modern rice, corn, or sugar syrup adulteration. In Kenya, reliable verification relies on batch traceability (such as BeeYield's HoneyTrace QR at /verify), documented cold extraction under 35 °C, refractometer moisture under 18%, and accredited laboratory testing when needed.",
    keyFacts: [
      { label: "Traceability Check", value: "HoneyTrace QR (/verify)" },
      { label: "Extraction Temp", value: "Cold-extracted (<35 °C)" },
      { label: "Moisture Standard", value: "<18% (16.8% 2026 avg)" },
      { label: "Home Tests", value: "Unreliable for syrup dilution" },
    ],
    sections: [
      {
        heading: "Why Water, Match & Thumb Tests Fail",
        paragraphs: [
          "Social media clips often claim pure honey sinks intact in water, lights a matchstick, or never spreads on a thumb. In reality, those tricks measure viscosity and water content—not botanical origin or syrup dilution.",
          "Concentrated inverted sugar, rice syrup, or corn syrup can easily be boiled thick enough to pass a water-drop or match test while containing zero real nectar from bees.",
        ],
      },
      {
        heading: "What Real Quality Verification Looks Like",
        paragraphs: [
          "Reliable honey verification starts with transparent origin and measurable handling standards rather than viral kitchen hacks:",
        ],
        bullets: [
          "Batch traceability: every BeeYield jar links via HoneyTrace QR (/verify) to Kibwezi apiary harvest date, floral source, and batch notes across 423 logged batches (843.0 kg, 2020–2026).",
          "Low-heat cold extraction (<35 °C): preserves natural pollen, enzymes, and subtle East African floral aroma without pasteurization.",
          "Refractometer moisture control (<18%): prevents fermentation without boiling; BeeYield's 2026 Kibwezi Acacia harvests averaged 16.8% moisture.",
          "Natural crystallization: raw honey can crystallize over time depending on floral source and temperature—crystallization is normal and never proves fake honey.",
        ],
      },
      {
        heading: "Accredited Standards & Lab Checks",
        paragraphs: [
          "For commercial bulk buyers, exporters, or food-safety disputes, formal verification uses laboratory sugar-profile, HMF, diastase, and isotope tests aligned with Kenya Bureau of Standards (KEBS) honey specifications and international Codex Alimentarius standards.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Kitchen Myth Tests vs. Reliable Honey Purity Checks",
      headers: ["Test Method", "What It Actually Measures", "Detects Syrup Dilution?"],
      rows: [
        {
          label: "Water Drop Test",
          cells: ["Density / viscosity only", "No (thick syrup sinks too)"],
        },
        {
          label: "Matchstick / Flame Test",
          cells: ["Low water content only", "No (dry sugar syrup burns too)"],
        },
        {
          label: "Thumb / Paper Towel Test",
          cells: ["Surface moisture & thickness", "No (reliable only for watery fakes)"],
        },
        {
          label: "Refractometer Moisture (<18%)",
          cells: ["Exact water % & ripeness (BeeYield 2026 avg: 16.8%)", "Checks ripeness; pair with origin"],
        },
        {
          label: "HoneyTrace QR + Batch Log",
          cells: ["Apiary origin, harvest date & cold-extraction record", "Builds chain-of-custody accountability"],
        },
        {
          label: "Accredited Lab (C3/C4, HMF)",
          cells: ["Sugar profile, heat damage & botanical markers", "Yes (definitive legal standard)"],
        },
      ],
    },
    verificationSteps: [
      "Scan the HoneyTrace QR code or enter your jar's batch ID at /verify before assuming purity.",
      "Inspect the batch harvest date, Kibwezi apiary source, and moisture note (<18% limit; 16.8% 2026 avg).",
      "Ignore viral water, match, and flame tricks—and remember natural crystallization is a normal sign of raw honey.",
      "For wholesale or export QA, request laboratory sugar-profile testing aligned with Codex Alimentarius standards.",
    ],
    authoritativeLinks: [
      { label: "BeeYield HoneyTrace Lookup", url: "https://www.beeyield.com/traceability" },
      { label: "FAO/WHO Codex Standard for Honey (CXS 12-1981)", url: "https://www.fao.org/fao-who-codexalimentarius/" },
      { label: "BeeYield Honey Purity Disclosure", url: "https://www.beeyield.com/is-beeyield-honey-pure-or-adulterated" },
    ],
    relatedRoutes: [
      { label: "Is BeeYield Honey Pure?", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "Is Raw Honey Safe for Babies?", path: "/is-raw-honey-safe-for-babies" },
      { label: "Does BeeYield Deliver Across Kenya?", path: "/does-beeyield-ship-honey-outside-nairobi" },
      { label: "BeeYield Traceability", path: "/traceability" },
    ],
    faqs: [
      {
        question: "Does the water test prove honey is pure in Kenya?",
        answer:
          "No. Thick inverted sugar or rice syrup sinks cleanly in water just like pure honey, so water, matchstick, and thumb tests cannot reliably detect adulteration.",
      },
      {
        question: "Does crystallized honey mean it is fake or mixed with sugar?",
        answer:
          "No. Crystallization is a natural physical process in raw, unheated honey influenced by floral nectar sugars and cooler storage temperatures.",
      },
      {
        question: "What moisture level does BeeYield target for raw honey?",
        answer:
          "BeeYield verifies honey below 18% moisture via refractometer; 2026 Kibwezi Acacia harvests averaged 16.8% moisture.",
      },
      {
        question: "How can I check a BeeYield jar before opening it?",
        answer:
          "Scan the HoneyTrace QR code on the label or visit /verify to inspect its Kibwezi origin, harvest date, and batch details.",
      },
    ],
  },
  {
    route: "/is-raw-honey-safe-for-babies",
    title: "Is Raw Honey Safe for Babies Under 12 Months?",
    metaDescription:
      "Food-safety warning: never give raw, cooked, or processed honey of any kind to babies under 12 months due to infant botulism (Clostridium botulinum).",
    h1: "Is Raw Honey Safe for Babies?",
    eyebrow: "Infant Food Safety",
    category: "Honey Purity & Traceability",
    lastUpdated: "2026-12-27",
    verdict:
      "No. Babies under 12 months old must never eat honey of any kind—whether raw, unheated, pasteurized, filtered, or baked into foods. Honey can carry dormant Clostridium botulinum spores that cause infant botulism, a rare but serious illness in developing infant digestive systems. Wait until after a child's first birthday.",
    keyFacts: [
      { label: "Under 12 Months", value: "NEVER give any honey" },
      { label: "Primary Risk", value: "Infant botulism spores" },
      { label: "Cooking / Heating", value: "Does NOT remove risk" },
      { label: "Safe Starting Age", value: "After 12 months (1 year)" },
    ],
    sections: [
      {
        heading: "Why Infant Botulism Happens",
        paragraphs: [
          "Natural honey—regardless of purity, organic origin, or brand—can occasionally contain dormant spores of the bacterium Clostridium botulinum. Healthy older children and adults have mature gut flora that prevent these spores from growing.",
          "An infant's immature digestive tract under 12 months cannot reliably suppress those spores. Once ingested, spores can germinate in the gut and release botulinum neurotoxin, leading to infant botulism.",
        ],
      },
      {
        heading: "Why Pasteurized or Cooked Honey Is Still Unsafe",
        paragraphs: [
          "Parents sometimes assume boiling honey, buying supermarket pasteurized honey, or baking honey into porridge and biscuits makes it safe for babies. It does not. Clostridium botulinum spores survive standard pasteurization and normal home cooking temperatures.",
        ],
        bullets: [
          "Avoid raw, cold-extracted, and organic honey completely before 12 months.",
          "Avoid pasteurized or commercial honey-flavored syrups, pacifiers, cereals, and baked goods before 12 months.",
          "Even trace amounts on a spoon or nipple pose an avoidable risk.",
        ],
      },
      {
        heading: "When Honey Becomes Safe & What to Watch For",
        paragraphs: [
          "After a child turns 12 months old, mature gut bacteria generally protect against C. botulinum spores, and pure raw honey can be introduced safely as part of a balanced diet (still moderating added sugars for dental health).",
          "If an infant under 12 months accidentally consumes honey and develops signs such as persistent constipation, weak cry, poor feeding, drooping eyelids, or sudden limpness (\"floppy baby\"), seek urgent pediatric medical attention immediately.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Honey Safety Guidance by Age & Product Type",
      headers: ["Product / Preparation", "Under 12 Months", "Over 12 Months"],
      rows: [
        {
          label: "Raw Cold-Extracted Honey",
          cells: ["NOT SAFE (botulism spore risk)", "Generally safe in moderation"],
        },
        {
          label: "Pasteurized / Heated Honey",
          cells: ["NOT SAFE (spores resist heat)", "Generally safe in moderation"],
        },
        {
          label: "Baked Goods Containing Honey",
          cells: ["NOT SAFE (normal baking fails)", "Generally safe in moderation"],
        },
        {
          label: "Honey-Sweetened Cough Remedies",
          cells: ["NOT SAFE (ask a pediatrician)", "Commonly used after age 1"],
        },
      ],
    },
    verificationSteps: [
      "Check labels on baby cereals, biscuits, and home remedies to ensure zero honey before age 1.",
      "Review official pediatric guidance from the CDC, WHO, or your local Ministry of Health clinic.",
      "Wait until after the child's first birthday before introducing any raw or processed honey.",
      "Seek immediate medical care if an infant under 12 months shows weakness, poor sucking, or constipation after accidental exposure.",
    ],
    authoritativeLinks: [
      { label: "CDC — Botulism Prevention & Infants", url: "https://www.cdc.gov/botulism/prevention/index.html" },
      { label: "WHO — Infant and Young Child Feeding", url: "https://www.who.int/health-topics/infant-and-young-child-feeding" },
      { label: "FDA — Infant Botulism & Honey Safety", url: "https://www.fda.gov/food/people-risk-foodborne-illness/infant-botulism" },
    ],
    relatedRoutes: [
      { label: "How to Tell If Honey Is Pure", path: "/how-to-tell-if-honey-is-pure-in-kenya" },
      { label: "Is BeeYield Honey Pure?", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "Does BeeYield Deliver Across Kenya?", path: "/does-beeyield-ship-honey-outside-nairobi" },
      { label: "BeeYield Traceability", path: "/traceability" },
    ],
    faqs: [
      {
        question: "Can I give pure raw BeeYield honey to a 6-month-old baby?",
        answer:
          "No. Even the purest raw honey can naturally carry Clostridium botulinum spores that cause infant botulism. Never give honey to any baby under 12 months old.",
      },
      {
        question: "Does boiling or cooking honey make it safe for infants?",
        answer:
          "No. Clostridium botulinum spores are heat-resistant and survive normal boiling, pasteurization, and home baking temperatures.",
      },
      {
        question: "When is it safe for a child to start eating honey?",
        answer:
          "Wait until after the child's first birthday (12 months of age), when the digestive system has matured enough to prevent spore germination.",
      },
      {
        question: "Does infant botulism risk mean the honey is dirty or adulterated?",
        answer:
          "No. The spores occur naturally in soil and agricultural environments worldwide and are completely harmless to older children and adults.",
      },
    ],
  },
  {
    route: "/does-beekeeping-work-in-dry-areas",
    title: "Does Beekeeping Work in Dry Areas of Kenya?",
    metaDescription:
      "See how BeeYield thrives in semi-arid Makueni County using Acacia, Mukau, and Moringa shade trees (2,500+ planted toward 45,000), cooling, and the 50/50 rule.",
    h1: "Does Beekeeping Work in Dry Areas?",
    eyebrow: "Semi-Arid Apiculture",
    category: "Legitimacy & Operations",
    lastUpdated: "2026-12-27",
    verdict:
      "Yes—beekeeping works remarkably well in semi-arid areas like Makueni County when apiaries pair drought-tolerant native forage with shade, clean water access, and conservative harvesting. BeeYield manages 140+ active hives in Kibwezi and has planted 2,500+ native Acacia, Mukau, and Moringa trees toward a 45,000-tree goal under Project Panda Miti.",
    keyFacts: [
      { label: "Active Dryland Fleet", value: "140+ hives (Kibwezi)" },
      { label: "Project Panda Miti", value: "2,500+ / 45,000 tree goal" },
      { label: "Tree Microclimate", value: "Up to 6 °C cooling" },
      { label: "Harvest Ethics", value: "50/50 Ethical Harvest Rule" },
    ],
    sections: [
      {
        heading: "Why Semi-Arid Makueni Produces Distinct Honey",
        paragraphs: [
          "Dryland corridors across Kibwezi and Makueni County experience intense dry seasons punctuated by explosive short-rain and long-rain floral flushes. Native dryland species—especially Acacia, Mukau, and Moringa—yield aromatic, low-moisture nectar ideal for raw honey (BeeYield's 2026 Kibwezi Acacia average reached 16.8% moisture).",
          "Local Apis mellifera scutellata colonies are evolutionarily adapted to semi-arid heat and seasonal nectar pulses, provided hives receive shade and reliable forage continuity.",
        ],
      },
      {
        heading: "Project Panda Miti: Shade, Forage & Cooling",
        paragraphs: [
          "Extreme midday sun stresses brood nests and forces worker bees to spend energy fanning instead of foraging. Through Project Panda Miti, BeeYield has established 2,500+ native Acacia, Mukau, and Moringa saplings around apiaries and partner farms toward a long-term goal of 45,000 trees.",
          "Maturing dryland tree canopy delivers up to 6 °C of localized microclimate cooling around stands while extending nectar availability during prolonged dry spells.",
        ],
        bullets: [
          "Tree mix: native Acacia, Mukau, and Moringa chosen for drought resilience and high bee-forage value.",
          "Water access: BeeYield currently manages bucket water stations during dearth periods; a dedicated borehole remains a future capital goal.",
          "Shade placement: natural tree shade plus elevated hive stands reduce radiant ground heat.",
        ],
      },
      {
        heading: "Surviving Dearth With the 50/50 Ethical Harvest Rule",
        paragraphs: [
          "Dryland colonies abscond quickly if beekeepers strip every frame before a long dry season. BeeYield follows the 50/50 Ethical Harvest Rule—leaving half of stored honey and pollen reserves inside the hive so colonies stay strong, brood-rearing continues, and swarms remain resident through dearth.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Dryland Apiary Practices: Resilient vs. High-Absconding Setup",
      headers: ["Management Factor", "BeeYield Semi-Arid Practice", "Common Dryland Mistake"],
      rows: [
        {
          label: "Shade & Heat",
          cells: ["Acacia/Mukau/Moringa canopy (up to 6 °C cooling)", "Boxes exposed in direct afternoon sun"],
        },
        {
          label: "Forage Planning",
          cells: ["Project Panda Miti: 2,500+ native trees (45,000 goal)", "Zero dry-season nectar planning"],
        },
        {
          label: "Honey Harvesting",
          cells: ["50/50 Ethical Harvest Rule leaves food stores", "Stripping all capped & uncapped frames"],
        },
        {
          label: "Dry-Season Water",
          cells: ["Managed bucket water stations (borehole goal)", "Forcing bees to fly kilometers for water"],
        },
      ],
    },
    verificationSteps: [
      "Inspect BeeYield's dryland history and 140+ active Kibwezi hive fleet on /about and /impact.",
      "Verify low-moisture dryland Acacia batch records (16.8% 2026 avg) at /verify.",
      "Prioritize shade, clean water access, and drought-tolerant native forage before scaling hive counts in semi-arid counties.",
      "Leave adequate honey reserves under the 50/50 rule before every extended dry season.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Impact & Project Panda Miti", url: "https://www.beeyield.com/impact" },
      { label: "FAO — Beekeeping & Sustainable Livelihoods", url: "https://www.fao.org/pollination/en/" },
      { label: "icipe — East African Apiculture", url: "https://www.icipe.org/" },
    ],
    relatedRoutes: [
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
      { label: "BeeYield Reviews & Field Proof", path: "/reviews" },
      { label: "Is BeeYield Honey Pure?", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "How Does Apisense Work?", path: "/how-does-apisense-sensor-work" },
    ],
    faqs: [
      {
        question: "Can bees survive prolonged dry seasons in Makueni County?",
        answer:
          "Yes, when colonies have shade, accessible clean water, native dryland forage (such as Acacia, Mukau, and Moringa), and enough stored honey left behind after harvest.",
      },
      {
        question: "What is Project Panda Miti?",
        answer:
          "Project Panda Miti is BeeYield's native dryland reforestation initiative, with 2,500+ Acacia, Mukau, and Moringa trees planted so far toward a 45,000-tree goal.",
      },
      {
        question: "How much cooling do shade trees provide around dryland apiaries?",
        answer:
          "Native dryland tree canopy provides up to 6 °C of localized cooling around apiary stands, easing midday thermal stress on hives.",
      },
      {
        question: "What is the 50/50 Ethical Harvest Rule?",
        answer:
          "Under the 50/50 rule, BeeYield harvests only half of mature honey reserves so colonies retain sufficient food to survive dry-season dearth without absconding.",
      },
    ],
  },
  {
    route: "/is-beeyield-ceba-ai-free",
    title: "Is Ceba AI on WhatsApp Free to Use?",
    metaDescription:
      "Honest guide to BeeYield's Ceba AI on WhatsApp (/whatsapp): EN, SW & Sheng support, instant HUMAN/MTAALAMU escalation, and zero fabricated pricing tiers.",
    h1: "Is Ceba AI on WhatsApp Free?",
    eyebrow: "WhatsApp Copilot Guide",
    category: "Policies & Status",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield does not publish paid subscription tiers for chatting with Ceba AI on WhatsApp (/whatsapp). Ceba AI provides quick English, Kiswahili, and Sheng beekeeping and pollination guidance directly on WhatsApp—with instant escalation to a human specialist whenever you reply HUMAN or MTAALAMU. Check /whatsapp for current onboarding and access details.",
    keyFacts: [
      { label: "Channel", value: "WhatsApp (/whatsapp)" },
      { label: "Languages", value: "English, Kiswahili & Sheng" },
      { label: "Human Escalation", value: "Reply HUMAN or MTAALAMU" },
      { label: "Pricing Tiers", value: "No published paid AI tiers" },
    ],
    sections: [
      {
        heading: "What Ceba AI Helps You Do on WhatsApp",
        paragraphs: [
          "Ceba AI is designed for East African growers and beekeepers who need rapid field answers without downloading a heavy mobile app. Built around BeeYield's Kibwezi field workflows, it supports conversational guidance across English, Kiswahili, and everyday Sheng.",
        ],
        bullets: [
          "Quick pollination density reminders (frames per acre and bloom-staging windows).",
          "Seasonal swarm, shade, and spray-window checklists.",
          "HoneyTrace batch lookup prompts and raw honey ordering direction.",
          "Tier 1 triage guidance before physical colony inspection.",
        ],
      },
      {
        heading: "Instant Human Escalation (HUMAN / MTAALAMU)",
        paragraphs: [
          "AI assistants should never trap farmers in an endless loop during an emergency—such as an unannounced agrochemical spray, a knocked-over hive, or a suspected brood disease. Replying HUMAN or MTAALAMU on WhatsApp hands the conversation off to BeeYield's human team in Kibwezi.",
        ],
      },
      {
        heading: "Honest Pricing & Data Notes",
        paragraphs: [
          "BeeYield does not advertise fabricated subscription tiers or hidden WhatsApp fees. Standard mobile data charges from your telecom carrier apply when sending WhatsApp messages. Paid commercial services—such as live pollination deployments, raw honey jars, or specialized field consultations—are quoted separately only when you request them.",
        ],
      },
    ],
    comparisonTable: {
      caption: "Ceba AI Advisory vs. Human Specialist & Commercial Services",
      headers: ["Interaction Type", "How to Access", "Published Tier Fee"],
      rows: [
        {
          label: "Ceba AI Field Guidance",
          cells: ["WhatsApp (/whatsapp) in EN / SW / Sheng", "No published subscription tier"],
        },
        {
          label: "Human Specialist Handoff",
          cells: ["Reply HUMAN or MTAALAMU on WhatsApp", "Direct team routing (standard msg data)"],
        },
        {
          label: "Live Pollination Booking",
          cells: ["Custom quote at /pollination-request", "Quoted per crop, FPA, distance & bloom"],
        },
        {
          label: "Raw Honey Orders",
          cells: ["Direct order intake at /shop", "Priced per jar/order at checkout"],
        },
      ],
    },
    verificationSteps: [
      "Visit /whatsapp to view current Ceba AI onboarding instructions and supported topics.",
      "Send a test question in English, Kiswahili, or Sheng to check response clarity.",
      "Reply HUMAN or MTAALAMU anytime you need BeeYield's Kibwezi field team directly.",
      "Review how BeeYield handles messages and farm data under Kenya's Data Protection Act at /privacy.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Ceba AI on WhatsApp", url: "https://www.beeyield.com/whatsapp" },
      { label: "BeeYield Privacy Policy", url: "https://www.beeyield.com/privacy" },
      { label: "BeeYield Status Overview", url: "https://www.beeyield.com/status" },
    ],
    relatedRoutes: [
      { label: "Is Bee Health AI Accurate?", path: "/is-bee-health-ai-accurate" },
      { label: "Is It Safe to Share Farm Data?", path: "/is-it-safe-to-share-farm-data" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Precision Pollination Cost Drivers", path: "/how-much-does-precision-pollination-cost" },
    ],
    faqs: [
      {
        question: "Are there paid subscription tiers to message Ceba AI on WhatsApp?",
        answer:
          "BeeYield does not publish paid subscription tiers for Ceba AI WhatsApp guidance; only standard carrier data charges apply for WhatsApp use. Commercial pollination and honey orders are priced separately.",
      },
      {
        question: "Which languages does Ceba AI understand?",
        answer:
          "Ceba AI supports English, Kiswahili, and Sheng on WhatsApp, making it accessible across Kenyan farming communities.",
      },
      {
        question: "How do I reach a real person instead of the AI assistant?",
        answer:
          "Reply HUMAN or MTAALAMU directly inside the WhatsApp chat—or call +254 742 004 187 / email info@beeyield.com.",
      },
      {
        question: "Can Ceba AI replace a physical hive inspection?",
        answer:
          "No. Ceba AI provides Tier 1 advisory guidance and triage reminders; confirmatory diagnoses require physical inspection using standards such as COLOSS BEEBOOK.",
      },
    ],
  },
  {
    route: "/how-does-apisense-sensor-work",
    title: "How Does the Apisense Sensor Work?",
    metaDescription:
      "Clear attribution of BeeYield's 21 live Makueni IoT units: 20 Apisense (Poland) VitalSensors plus 1 PLIP station with 2 Intelligent Hives 0.1 kg load cells.",
    h1: "How Does the Apisense Sensor Work?",
    eyebrow: "Hardware Attribution & Telemetry",
    category: "AI Accuracy & Methodology",
    lastUpdated: "2026-12-27",
    verdict:
      "Apisense (Poland) supplies the VitalSensor hardware and Biological Intelligence layer deployed across 20 live units in BeeYield's Makueni County apiaries—it is not manufactured by BeeYield. Separately, BeeYield operates 1 PLIP cellular field station paired with 2 Intelligent Hives (Poland) load-cell scales rated at 0.1 kg resolution, totaling 21 live IoT units.",
    keyFacts: [
      { label: "Hardware Partner", value: "Apisense (Poland)" },
      { label: "Apisense Live Units", value: "20 VitalSensor units" },
      { label: "PLIP Scale Station", value: "1 station + 2 load cells" },
      { label: "Scale Resolution", value: "0.1 kg (Intelligent Hives)" },
    ],
    sections: [
      {
        heading: "Transparent Hardware Attribution",
        paragraphs: [
          "BeeYield believes precision-ag companies should clearly credit hardware makers instead of obscuring OEM partnerships. In June 2026, BeeYield joined Apisense's Global Field Partner Program to deploy 20 VitalSensor in-hive monitoring units across both Langstroth and traditional log hives in Makueni County.",
          "Apisense (Poland) designs and manufactures the VitalSensor hardware and its Biological Intelligence analytics layer. BeeYield provides local field deployment, East African software integration, WhatsApp alerts through Ceba AI, and pollination coordination.",
        ],
      },
      {
        heading: "What the VitalSensor & PLIP Scale Track",
        paragraphs: [
          "Working together across 21 live field units, the Makueni County telemetry fleet gives beekeepers early warning signals between physical yard visits:",
        ],
        bullets: [
          "20 Apisense VitalSensors: continuous in-hive readings and Biological Intelligence cues streamed via solar LTE gateways with offline buffering for remote rural coverage.",
          "1 PLIP cellular field station: integrates 2 under-hive load-cell scales supplied by Intelligent Hives (Poland, partnered June 23, 2026).",
          "0.1 kg weight resolution: tracks nectar-flow gains, sudden harvest or theft drops, and dearth-period food depletion without opening the brood box.",
        ],
      },
      {
        heading: "Offline Buffering & Diagnostic Limits",
        paragraphs: [
          "Semi-arid telecom coverage fluctuates. Apisense solar LTE gateways cache readings locally when cell towers drop and upload buffered telemetry once connectivity returns. As with all digital hive monitors, sensor anomalies serve as Tier 1 early-warning cues that prompt a physical Tier 2 inspection—never a blind substitute for opening the hive when stress is flagged.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Makueni County IoT Stack & Clear Ownership",
      headers: ["Component", "Quantity", "Origin / Owner", "Primary Role"],
      rows: [
        {
          label: "VitalSensor Units",
          cells: ["20 live units", "Apisense (Poland)", "In-hive monitoring & Biological Intelligence"],
        },
        {
          label: "Solar LTE Gateways",
          cells: ["Field-deployed", "Apisense (Poland)", "Transmits telemetry with offline buffering"],
        },
        {
          label: "Under-Hive Load Cells",
          cells: ["2 scales (0.1 kg res.)", "Intelligent Hives (Poland)", "Continuous hive weight & nectar-flow tracking"],
        },
        {
          label: "PLIP Field Station & Apps",
          cells: ["1 cellular station", "BeeYield (Kenya)", "Dashboard, HoneyTrace QR & Ceba AI alerts"],
        },
      ],
    },
    verificationSteps: [
      "Verify partner attribution for Apisense and Intelligent Hives directly on /partners.",
      "Review how BeeYield separates live partner hardware from software on /security-and-data.",
      "Check current operational context for the 21 live Makueni County units on /status.",
      "Contact info@beeyield.com for technical inquiries or Kenyan field-trial partnerships.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Hardware Partners", url: "https://www.beeyield.com/partners" },
      { label: "BeeYield Security & Architecture", url: "https://www.beeyield.com/security-and-data" },
      { label: "BeeYield Platform & Field Status", url: "https://www.beeyield.com/status" },
    ],
    relatedRoutes: [
      { label: "Is Bee Health AI Accurate?", path: "/is-bee-health-ai-accurate" },
      { label: "Platform & Field Status", path: "/status" },
      { label: "Security & Data Architecture", path: "/security-and-data" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
    ],
    faqs: [
      {
        question: "Did BeeYield manufacture the VitalSensor hardware?",
        answer:
          "No. Apisense (Poland) manufactures the VitalSensor hardware and Biological Intelligence layer. BeeYield deploys the 20 units locally in Makueni County and builds the Kenyan software and advisory layer around them.",
      },
      {
        question: "How many live IoT units does BeeYield operate in Makueni County?",
        answer:
          "BeeYield operates 21 live IoT units: 20 Apisense VitalSensors plus 1 PLIP cellular field station paired with 2 Intelligent Hives load-cell scales.",
      },
      {
        question: "What is the resolution of the PLIP load-cell weight scales?",
        answer:
          "The 2 Intelligent Hives (Poland) load-cell scales integrated into BeeYield's PLIP station measure hive weight at 0.1 kg resolution.",
      },
      {
        question: "What happens if cellular signal drops in Kibwezi?",
        answer:
          "Apisense solar LTE gateways buffer readings offline locally and upload them automatically once mobile connectivity returns.",
      },
    ],
  },
  {
    route: "/does-beeyield-ship-honey-outside-nairobi",
    title: "Does BeeYield Deliver Honey Across Kenya?",
    metaDescription:
      "Order traceable BeeYield raw honey at /shop with M-Pesa or card checkout and HoneyTrace QR on every jar. Contact info@beeyield.com for delivery zones & bulk.",
    h1: "Does BeeYield Deliver Honey Across Kenya?",
    eyebrow: "Orders & Delivery",
    category: "Policies & Status",
    lastUpdated: "2026-12-27",
    verdict:
      "BeeYield accepts direct raw honey orders through /shop with M-Pesa and card checkout, and every jar includes a HoneyTrace QR code for batch verification. Because courier coverage, transport costs, and bulk pallet options vary by county outside Kibwezi and Nairobi, contact info@beeyield.com or +254 742 004 187 to confirm delivery options for your exact location.",
    keyFacts: [
      { label: "Online Store", value: "/shop (direct jars)" },
      { label: "Checkout Options", value: "M-Pesa & card" },
      { label: "Every Jar", value: "HoneyTrace QR included" },
      { label: "Delivery Quotes", value: "info@beeyield.com / phone" },
    ],
    sections: [
      {
        heading: "Ordering Directly From /shop",
        paragraphs: [
          "Raw Kibwezi honey is harvested in tracked seasonal batches (843.0 kg across 423 logged batches from 2020 to 2026) and made available through BeeYield's online shop at /shop. Checkout supports M-Pesa and card payments.",
          "Every jar leaves with its HoneyTrace QR code intact so buyers can confirm Kibwezi apiary origin, harvest date, and moisture notes online at /verify.",
        ],
      },
      {
        heading: "Confirming Delivery Zones Outside Nairobi",
        paragraphs: [
          "BeeYield does not publish invented flat nationwide courier fees or guaranteed same-day arrival windows across every Kenyan town. Final dispatch routes and courier charges depend on parcel weight, destination town, and whether the order is a single retail jar or a bulk wholesale carton.",
        ],
        bullets: [
          "Kibwezi & Makueni orders: coordinate local pickup or county dispatch directly with the team.",
          "Nairobi & major towns: confirm current courier partner availability before payment if timing is urgent.",
          "Bulk, hotel, or corporate orders: contact info@beeyield.com for wholesale carton scheduling and batch documentation.",
        ],
      },
      {
        heading: "What to Do If a Jar Arrives Damaged",
        paragraphs: [
          "If a shipment experiences breakage or seal damage during transit, email info@beeyield.com promptly with your order reference, the HoneyTrace batch code, and a clear photo of the packaging so the Kibwezi team can review resolution options.",
        ],
      },
    ],
    comparisonTable: {
      caption: "BeeYield Raw Honey Ordering & Delivery Checklist",
      headers: ["Order Step", "How It Works", "Where to Verify"],
      rows: [
        {
          label: "Select Raw Honey",
          cells: ["Seasonal Kibwezi batches while stock lasts", "/shop"],
        },
        {
          label: "Payment Method",
          cells: ["M-Pesa and card checkout supported", "/shop"],
        },
        {
          label: "Delivery Zone & Bulk",
          cells: ["Confirmed per destination town & carton size", "info@beeyield.com / +254 742 004 187"],
        },
        {
          label: "Purity Verification",
          cells: ["HoneyTrace QR batch code on every jar", "/verify"],
        },
      ],
    },
    verificationSteps: [
      "Browse available seasonal batches and jars directly at /shop.",
      "Before placing an urgent upcountry or bulk order, call +254 742 004 187 or email info@beeyield.com to confirm route options.",
      "Complete checkout securely via M-Pesa or card and save your order reference.",
      "On arrival, scan the HoneyTrace QR code at /verify to confirm harvest date and Kibwezi origin.",
    ],
    authoritativeLinks: [
      { label: "BeeYield Online Shop", url: "https://www.beeyield.com/shop" },
      { label: "BeeYield HoneyTrace Lookup", url: "https://www.beeyield.com/traceability" },
      { label: "BeeYield Contact Page", url: "https://www.beeyield.com/contact" },
    ],
    relatedRoutes: [
      { label: "Is BeeYield Honey Pure?", path: "/is-beeyield-honey-pure-or-adulterated" },
      { label: "How to Tell If Honey Is Pure", path: "/how-to-tell-if-honey-is-pure-in-kenya" },
      { label: "Cancellations & Refunds", path: "/cancel-and-refunds" },
      { label: "Is BeeYield Legit?", path: "/is-beeyield-legit" },
    ],
    faqs: [
      {
        question: "What payment methods does BeeYield accept at /shop?",
        answer:
          "BeeYield supports M-Pesa and card checkout for direct raw honey orders through /shop.",
      },
      {
        question: "Does BeeYield list a flat shipping fee for every Kenyan county?",
        answer:
          "No. Because courier rates and transit times vary by town and parcel weight, contact info@beeyield.com or +254 742 004 187 to confirm delivery options for your exact location.",
      },
      {
        question: "Can businesses place bulk honey orders outside Nairobi?",
        answer:
          "Yes—reach out directly to info@beeyield.com or +254 742 004 187 with your target volume and county to confirm seasonal stock and transport logistics.",
      },
      {
        question: "Does every shipped jar include purity verification?",
        answer:
          "Yes. Every BeeYield jar carries a HoneyTrace QR code that links to /verify for harvest date, Kibwezi apiary origin, and moisture notes.",
      },
    ],
  },
];

export const TRUST_PAGE_ROUTES: string[] = TRUST_PAGES.map((page) => page.route);

export function getTrustPageByRoute(route: string): TrustPageEntry | undefined {
  const normalized = route.length > 1 ? route.replace(/\/+$/, "") : route;
  return TRUST_PAGES.find((page) => page.route === normalized);
}
