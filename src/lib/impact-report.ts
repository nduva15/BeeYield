import { jsPDF } from "jspdf";
import BEEYIELD_LOGO from "@/assets/Logo.png";
import { YEAR_PLANS, DISTRIBUTION_HUBS } from "@/data/canonicalHarvests";

export interface ImpactLiveStats {
  hive_count?: number | string;
  total_apiaries?: number;
  total_hives?: number;
  total_honey_kg?: number;
  beekeepers?: number;
  acres_pollinated?: number;
  pollinators?: number;
}

export interface ImpactProblemPillar {
  id: string;
  number: string;
  category: string;
  problem: string;
  solution: string;
  technology: string;
  achieved: string;
}

export interface ImpactTechnologyModule {
  id: string;
  number: string;
  name: string;
  subtitle: string;
  route: string;
  status: string;
  description: string;
  specs: string;
}

export const IMPACT_REPORT_FILENAME = "BeeYield-Impact-Report-2020-2026.pdf";
export const IMPACT_REPORT_ID = "BY-IMP-2026-R5";

/** Retail direct-sale benchmark: KES 1,000/kg (250g @ KES 250, 500g @ KES 500, 1kg @ KES 1,000) */
export const HONEY_RETAIL_KES_PER_KG = 1000;

export const HONEY_SALES_2020_2026 = [...YEAR_PLANS]
  .sort((a, b) => a.year - b.year)
  .map((plan) => ({
    year: plan.year,
    honeyType: plan.honeyType,
    harvestedKg: plan.totalKg,
    beeReserveKg: plan.totalKg, // Strict 50/50 ethical rule
    batchesCount: plan.batchesCount,
    retailBenchmarkKes: Math.round(plan.totalKg * HONEY_RETAIL_KES_PER_KG),
    status: plan.year === 2026 ? "Active • Verified (60 kg)" : "Sold & Archived",
  }));

export const HONEY_SALES_TOTALS = {
  totalHarvestedKg: HONEY_SALES_2020_2026.reduce((sum, r) => sum + r.harvestedKg, 0),
  totalBeeReserveKg: HONEY_SALES_2020_2026.reduce((sum, r) => sum + r.beeReserveKg, 0),
  totalBatches: HONEY_SALES_2020_2026.reduce((sum, r) => sum + r.batchesCount, 0),
  totalRetailBenchmarkKes: HONEY_SALES_2020_2026.reduce((sum, r) => sum + r.retailBenchmarkKes, 0),
  active2026Kg: 60.0,
  active2026Batches: 30,
};

export const IMPACT_TECHNOLOGY_STACK: ImpactTechnologyModule[] = [
  {
    id: "plip",
    number: "01",
    name: "PLIP — Pollination Landscape Intelligence Platform (In-Land)",
    subtitle: "Smart Under-Hive Electronic Scale, Microclimate & Cellular Telemetry",
    route: "/in-land-pollination",
    status: "Live in Field (1 PLIP Station + 2 Load-Cell Scales)",
    description:
      "An IP66 weatherproof electronic hive scale (aluminium frame + industrial ABS housing) that weighs each hive continuously, monitors ambient microclimate and bee acoustics up to 3 kHz, and streams nectar-flow, swarm-departure, and bloom-coverage alerts straight to the BeeYield Dashboard without Wi-Fi.",
    specs:
      "Capacity: 150 kg (0.1 kg resolution, ±1–5%) | Temp: -50 to +120 C (±0.1 C) | Humidity: 0–100% RH | Modem: LTE Cat-M1 / NB-IoT / 2G fallback + GPS/GLONASS anti-theft + BLE pairing | Power: 2x 18650 Li-Ion + 18V MPPT solar panel (up to 5 months battery autonomy).",
  },
  {
    id: "in-hive",
    number: "02",
    name: "In-Hive Intelligence — ApiSense VitalSensor & Solar LTE Gateways",
    subtitle: "ApiSense Biological Intelligence Deployed by BeeYield via Partnership",
    route: "/precision-pollination",
    status: "Live in Field (20 Probes Active Since June 2026)",
    description:
      "Through our official partnership with ApiSense (Poland), BeeYield deploys ApiSense's biocompatible VitalSensor probes vertically between brood frames in both Langstroth and traditional Kenyan log hives—delivering non-invasive internal colony visibility and frames-per-acre pollination verification (a 16-frame hive delivers ~30% stronger foraging force than two 8-frame hives).",
    specs:
      "Signals: Brood thermoregulation (34.5–35.5 C target; critical alerts >=37 C / <=32 C; pre-swarm +1.5–3.4 C spikes), relative humidity, VOC/pheromones & acoustics | Connectivity: Off-grid Solar LTE Gateways (up to 100 devices/gateway, offline buffering, 99.9% uptime).",
  },
  {
    id: "diseases",
    number: "03",
    name: "Bee Diseases & Colony Health Surveillance",
    subtitle: "Early Pathogen Screening, 25-Disease Library & Zero-Chemical Biosecurity",
    route: "/diseases",
    status: "Live Platform + Field Biosecurity Standard",
    description:
      "Combines ApiSense's Biological Intelligence stress signatures (deployed by BeeYield via partnership) with BeeYield's 25-disease and pest reference library and zero-chemical physical defenses (galvanized honey-badger trunk shields, anti-termite stands, acacia shade) to catch silent colony collapse weeks before visible frame symptoms appear.",
    specs:
      "Coverage: 25 documented bee diseases & pests | 7 priority risk targets: Varroa, American & European Foulbrood (AFB/EFB), Nosema, Chalkbrood (~30 C brood chill trigger), queen loss, swarming, and robbing/pests | Predator Proof: 0% honey-badger loss across 5+ years.",
  },
  {
    id: "edge-sound",
    number: "04",
    name: "Edge Sound Analysis — On-Device Browser Bioacoustic DSP",
    subtitle: "Privacy-First Phone & Browser Hive Audio Screening (BEE-SOUND-ANALYSIS)",
    route: "/beeyield-dashboard",
    status: "Live Client-Side Engine (Zero Cloud Audio Upload)",
    description:
      "Runs BeeYield's full bioacoustic signal-processing pipeline directly on the farmer's phone or browser—audio recordings never leave the device. Classifies colonies into Healthy, Queenless, Swarming, or Stressed states, flags raised distress hum (>=270 Hz), detects queen piping, and scores 7 acoustic disease risks in seconds.",
    specs:
      "DSP Chain: 22.05 kHz sample rate, 2.0 s windows (0.5 s overlap), 100 Hz–8 kHz Butterworth-equivalent bandpass, 128-mel MFCC + corpus Gaussian classifier | Markers: 300–500 Hz queen piping & OSBH AudioHealth 500 Hz / 250 Hz ratio (alert >=0.6).",
  },
  {
    id: "ceba-ai",
    number: "05",
    name: "Ceba AI — Farm & Apiary Intelligence Assistant",
    subtitle: "Real-Data Agronomy Reasoning, Weather Flight Windows & Biosecurity Guardrails",
    route: "/beeyield-dashboard",
    status: "Live (Claude Primary + Gemini Backup; On-Farm Edge LLM in Development)",
    description:
      "Connects exclusively to each user's own ApiSense sensors, live Open-Meteo apiary weather (10-min cache), edge sound scans, and harvest logs under strict per-account database row-level security (RLS). Automatically escalates serious disease queries, enforces bee safety rules, and never fabricates missing telemetry (renders N/A).",
    specs:
      "Models: Anthropic Claude primary + Google Gemini backup (16 auto-escalated biosecurity triggers) | Flight Rules: Grounded (<10 C, >35 km/h wind, rain), Restricted (<15 C or >25 km/h), Optimal (>18 C) | Guardrails: Blocks miticides during honey flow & brood opening <12 C | Offline cache + action queue (on-farm Llama 3.1 8B / Qwen 2.5 7B gateway model in development).",
  },
];

export const IMPACT_PROBLEM_PILLARS: ImpactProblemPillar[] = [
  {
    id: "colony-health-climate",
    number: "01",
    category: "Colony Losses, Disease & Dryland Heat Stress",
    problem:
      "Kenya loses 27.2% of managed honey bee colonies in a single active season (icipe 2023/24 survey — highest among surveyed countries), while Sub-Saharan Africa averages 21.3% losses (PLOS ONE 2022/23) and localized East African losses reach 66.4%. Late manual inspections miss Foulbrood (AFB/EFB), Nosema, Chalkbrood (triggered near 30 C brood chill), Varroa, pesticide drift, predators, and >40 C dryland heatwaves.",
    solution:
      "Proactive, non-invasive colony health surveillance combined with zero-chemical mechanical biosecurity (anti-termite elevated stands, metal honey-badger trunk guards) and indigenous canopy shade restoration under Project Panda Miti.",
    technology:
      "In-Hive ApiSense VitalSensor probes (20 live units deployed by BeeYield via our ApiSense partnership), Bee Diseases surveillance (25-disease library & 7 acoustic risk targets), On-Device Edge Sound Analysis (22.05 kHz / 128-mel MFCC DSP), and Ceba AI (16 biosecurity triggers & strict bee safety guardrails).",
    achieved:
      "184+ managed hives scaled from 4 (Dec 2020), 2.4M+ honey bees protected, 0% honey-badger loss over 5+ years on protected trees, 2,500+ native Panda Miti trees planted (up to 6 C canopy cooling, 3.0 tons CO2/yr offset toward our 45,000-tree goal), and 20 live in-hive probes operating since June 2026 in both Langstroth and Kenyan log hives.",
  },
  {
    id: "blind-pollination",
    number: "02",
    category: "Blind Pollination & Unrealized Farm Yields",
    problem:
      "Roughly 75% of high-value crops depend on insect pollination, yet East African orchards and smallholder farms routinely place unmonitored hives by guesswork—with zero visibility into frames-per-acre strength, pre-swarm biomass departure, or whether bees are actively foraging during peak bloom.",
    solution:
      "Data-backed Pollination Intelligence uniting calibrated In-Land Hives-Per-Acre placement modeling with real-time In-Hive vitality verification so farmers receive auditable pollination proof from drop-off to harvest.",
    technology:
      "PLIP (In-Land IP66 150 kg electronic scale, LTE-M/NB-IoT/2G, GPS & solar MPPT), In-Hive VitalSensor & under-hive load-cell scales (23 live partner IoT units), Ceba AI live Open-Meteo flight-window scoring (Grounded/Restricted/Optimal), and BeeYield Dashboard tracking daily temperature averages, pre-swarm (+1.5–3.4 C) spikes, and weight drops (>=1.0 kg/24h).",
    achieved:
      "105+ acres pollinated across 7 crops (mango, oranges, citrus, maize, vegetables, beans, sunflower), 9–18% observed yield lift in Makueni orchards (plus 30% stronger bean pod development reported in Kitui), 50+ farmers & beekeepers trained, and 2,000+ daily telemetry datapoints at 99.9% uptime.",
  },
  {
    id: "honey-fraud-markets",
    number: "03",
    category: "Honey Adulteration & Unfair Beekeeper Markets",
    problem:
      "Honey is the third most adulterated food globally—European Commission 'From the Hives' testing found nearly 46% of imported honey samples suspected of cheap corn, rice, or beet syrup dilution and origin laundering. Opaque middlemen strip honest rural beekeepers of fair margins while misleading consumers.",
    solution:
      "End-to-end hive-to-jar traceability (HoneyTrace) backed by our strict 50/50 Ethical Harvest Rule (leaving half the honey in every hive for the bees), gentle cold extraction (<35 C), and direct retail access.",
    technology:
      "HoneyTrace QR batch verification (/verify), live BeeYield Dashboard & Ceba AI zero-guesswork data integration (apiary, hive, farmer, forage, weather, daily temperature averages, humidity, weight changes & colony health inspections—missing sensors always show N/A), refractometer moisture certification (<18%), and downloadable 3-page per-batch PDF certificates.",
    achieved:
      "843.0 kg of 100% pure raw honey harvested across 423 batches (2020–2026) with an equal 843.0 kg left for bees (KES 843,000 direct retail benchmark), 30 active 2026 batches (60.0 kg, 16.8% moisture) live for QR scanning across 6 distribution hubs, and 41+ authentic field media dispatches openly published at beeyield.com/media.",
  },
];

export const IMPACT_REPORT_METRICS = {
  managedHives: "184+",
  livePartnerIoTUnits: "23",
  ioTBreakdown: "20 ApiSense VitalSensor in-hive probes, 1 in-land PLIP unit, 2 under-hive load-cell weight scales",
  acresPollinated: "105+",
  yieldLift: "9–18%",
  dailyDatapoints: "2,000+",
  treesPlanted: "2,500+",
  pandaMitiGoal: "45,000",
  carbonOffset: "3.0 tons CO2/yr",
  beesProtected: "2.4M+",
  farmersTrained: "50+",
  fieldMediaPhotos: "41+",
  uptime: "99.9%",
  kenyaColonyLoss: "27.2% (icipe, 2023/24)",
  africaColonyLoss: "21.3% across 9 Sub-Saharan countries (PLOS ONE, 2022/23)",
} as const;

type RgbTuple = readonly [number, number, number];

const COLORS = {
  green: [27, 145, 87] as RgbTuple,
  darkGreen: [20, 83, 45] as RgbTuple,
  amber: [180, 83, 9] as RgbTuple,
  blue: [12, 74, 110] as RgbTuple,
  ink: [23, 23, 23] as RgbTuple,
  body: [68, 64, 60] as RgbTuple,
  muted: [115, 115, 115] as RgbTuple,
  surface: [250, 249, 245] as RgbTuple,
  surfaceAlt: [243, 247, 244] as RgbTuple,
  border: [229, 226, 218] as RgbTuple,
};

const TOTAL_PAGES = 7;

function drawHeader(doc: jsPDF, title: string, subtitle?: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 0, pageWidth, 4, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...COLORS.darkGreen);
  doc.text(title, 14, 16.5);

  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.muted);
    doc.text(subtitle, 14, 22);
  }

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.45);
  doc.line(14, subtitle ? 25.5 : 21, pageWidth - 14, subtitle ? 25.5 : 21);
}

function drawFooter(doc: jsPDF, pageNum: number, totalPages: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.3);
  doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    `BeeYield Comprehensive Impact Report (2020–2026) • ${IMPACT_REPORT_ID} • www.beeyield.com`,
    14,
    pageHeight - 8.5,
  );
  doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - 14, pageHeight - 8.5, { align: "right" });
}

function sectionHeading(doc: jsPDF, text: string, y: number): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  doc.setTextColor(...COLORS.ink);
  doc.text(text, 14, y);
  return y + 6;
}

function bodyParagraph(doc: jsPDF, text: string, y: number, fontSize = 9.1): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(...COLORS.body);
  const lines = doc.splitTextToSize(text, pageWidth - 28);
  doc.text(lines, 14, y);
  return y + lines.length * (fontSize * 0.46) + 4.2;
}

/**
 * Generates the official 7-page BeeYield Comprehensive Impact Report PDF (2020–2026),
 * including the 3-Category Problem -> Solution -> Technology -> Achieved matrix,
 * Honey Production & Sales (2020–2026), Farmers & Pollination, Field Media,
 * Full 5-Pillar Technology Stack (PLIP, In-Hive, Diseases, Edge Sound Analysis, Ceba AI),
 * 23 Live IoT Devices, Project Panda Miti, Journey, and UN SDGs.
 */
export function buildImpactReportPdf(liveStats?: ImpactLiveStats | null): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const tableW = pageWidth - 28;
  const rawLiveHives =
    liveStats?.hive_count ??
    (liveStats?.total_hives && liveStats.total_hives > 0 ? liveStats.total_hives : undefined);
  const hiveCount = rawLiveHives ? `${rawLiveHives}` : IMPACT_REPORT_METRICS.managedHives;

  /* ═══════════════════════════════════════════════════════════════
     PAGE 1: Executive Summary & Core Verified KPIs
  ═══════════════════════════════════════════════════════════════ */
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 0, pageWidth, 4, "F");

  try {
    doc.addImage(BEEYIELD_LOGO, "PNG", 14, 11, 21, 21);
  } catch {
    // Non-fatal if logo image is unavailable in a headless context
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(21);
  doc.setTextColor(...COLORS.darkGreen);
  doc.text("BeeYield", 39, 19.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.ink);
  doc.text("2020–2026 Comprehensive Impact & Technology Report", 39, 25.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  doc.setTextColor(...COLORS.muted);
  doc.text("Your Partner in Pollination & Traceable Honey • Kibwezi, Makueni County, Kenya", 39, 30.8);

  doc.setDrawColor(...COLORS.green);
  doc.setLineWidth(0.7);
  doc.line(14, 36, pageWidth - 14, 36);

  let y = 44;
  y = sectionHeading(doc, "1. Executive Summary & Mission", y);
  y = bodyParagraph(
    doc,
    `BeeYield is an East African precision pollination, bee health, and traceable honey enterprise founded in Kibwezi, Makueni County in December 2020 from 4 inherited log hives. Today BeeYield manages ${hiveCount} hives, pollinates ${IMPACT_REPORT_METRICS.acresPollinated} acres across 7 crop groups, has harvested ${HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(1)} kg of pure raw honey across 2020–2026 (${HONEY_SALES_TOTALS.totalBatches} verified batches), operates ${IMPACT_REPORT_METRICS.livePartnerIoTUnits} live partner IoT devices, and has planted ${IMPACT_REPORT_METRICS.treesPlanted} indigenous trees under Project Panda Miti.`,
    y,
  );

  y = sectionHeading(doc, "2. Verified 2020–2026 Headline Impact Metrics", y + 1.5);

  const kpiCards = [
    { label: "Managed Hives (4 -> 184+)", value: `${hiveCount} Active Hives` },
    { label: "Honey Harvested (2020–2026)", value: `${HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(1)} kg (${HONEY_SALES_TOTALS.totalBatches} Batches)` },
    { label: "Live Partner IoT Fleet", value: "23 Units (ApiSense + Intelligent Hives)" },
    { label: "Farmland Pollinated", value: "105+ Acres • 9–18% Yield Lift" },
    { label: "Farmers & Keepers Trained", value: "50+ Makueni & Kitui Growers" },
    { label: "Project Panda Miti Trees", value: "2,500+ Planted (45,000 Goal)" },
    { label: "Bees Protected & Carbon", value: "2.4M+ Bees • 3.0 Tons CO2/yr" },
    { label: "Authentic Field Media", value: "41+ Verified Apiary & IoT Photos" },
  ];

  const colW = (pageWidth - 34) / 2;
  const cardH = 15.2;
  kpiCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 14 + col * (colW + 6);
    const cy = y + row * (cardH + 3.8);

    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(x, cy, colW, cardH, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, cy, colW, cardH, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(card.label.toUpperCase(), x + 4, cy + 5.2);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.1);
    doc.setTextColor(...COLORS.green);
    doc.text(card.value, x + 4, cy + 11.5);
  });

  y += Math.ceil(kpiCards.length / 2) * (cardH + 3.8) + 6;

  y = sectionHeading(doc, "3. The 50/50 Ethical Harvest Anchor", y);
  y = bodyParagraph(
    doc,
    `For every kilogram harvested (${HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(1)} kg cumulative 2020–2026), BeeYield leaves an equal 50% honey reserve (${HONEY_SALES_TOTALS.totalBeeReserveKg.toFixed(1)} kg) inside the hives so colonies stay resilient through semi-arid dry seasons. Zero added sugar, zero overheating (cold-spun <35 C), and zero harsh chemical shortcuts.`,
    y,
    9,
  );

  y = sectionHeading(doc, "4. Three Core Challenges & Five-Pillar Technology Stack", y + 1);
  y = bodyParagraph(
    doc,
    "Challenges (Page 2): 01. Colony Losses, Disease & Heat Stress  |  02. Blind Pollination & Unrealized Farm Yields  |  03. Honey Adulteration & Unfair Markets.\nTechnology Stack (Page 5): 01. PLIP (In-Land Smart Scale)  |  02. In-Hive (ApiSense VitalSensor)  |  03. Bee Diseases Surveillance  |  04. Edge Sound Analysis (22.05 kHz Browser DSP)  |  05. Ceba AI.",
    y,
    8.7,
  );

  drawFooter(doc, 1, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 2: 3 Problem Categories -> Solution -> Technology -> Achieved
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "Three Problems, Our Solutions, Technology & Achievements",
    "Structured Category-by-Category Breakdown of BeeYield's Field Execution",
  );

  y = 31;
  IMPACT_PROBLEM_PILLARS.forEach((pillar) => {
    const startY = y;
    doc.setFontSize(8.0);
    const pLines = doc.splitTextToSize(`Problem: ${pillar.problem}`, tableW - 8);
    const sLines = doc.splitTextToSize(`Solution: ${pillar.solution}`, tableW - 8);
    const tLines = doc.splitTextToSize(`Technology: ${pillar.technology}`, tableW - 8);
    const aLines = doc.splitTextToSize(`What We Achieved: ${pillar.achieved}`, tableW - 8);

    const lineStep = 3.65;
    const boxH =
      10.5 +
      pLines.length * lineStep +
      sLines.length * lineStep +
      tLines.length * lineStep +
      aLines.length * lineStep +
      10.5;

    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, startY, tableW, boxH, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY, tableW, boxH, 2.5, 2.5, "S");

    doc.setFillColor(...COLORS.darkGreen);
    doc.roundedRect(14, startY, tableW, 7.6, 2.5, 2.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text(`CATEGORY ${pillar.number} — ${pillar.category.toUpperCase()}`, 18, startY + 5.2);

    let cy = startY + 11.8;
    const renderSub = (lines: string[], color: readonly [number, number, number]) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.0);
      doc.setTextColor(...color);
      doc.text(lines, 18, cy);
      cy += lines.length * lineStep + 2.1;
    };

    renderSub(pLines, COLORS.amber);
    renderSub(sLines, COLORS.ink);
    renderSub(tLines, COLORS.blue);
    renderSub(aLines, COLORS.darkGreen);

    y = startY + boxH + 4.5;
  });

  drawFooter(doc, 2, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 3: Honey Production & Sales Ledger (2020–2026)
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "Honey Production, Sales & Traceability (2020–2026)",
    "Complete 7-Year Verified Harvest Ledger & Active 2026 60 kg Season",
  );

  y = 33;
  y = sectionHeading(doc, "5. Year-by-Year Honey Harvest & Direct Retail Ledger (2020–2026)", y);
  y = bodyParagraph(
    doc,
    "All honey batches are cold-extracted (<35 C) in food-grade stainless centrifuges, refractometer-tested (<18% moisture), and sold in 250g (KES 250), 500g (KES 500), and 1kg (KES 1,000) glass jars (KES 1,000/kg direct retail benchmark). Pre-2026 harvests are fully sold and archived; active QR verification covers the January 2026 60.0 kg reserve.",
    y,
    8.8,
  );

  const tableX = 14;
  const cols = [15, 43, 21, 22, 16, 30, 35];
  const headers = ["Year", "Honey Variety", "Harvest", "50% Bees", "Batches", "Retail (KES)", "Season Status"];

  doc.setFillColor(...COLORS.darkGreen);
  doc.roundedRect(tableX, y, tableW, 8, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(255, 255, 255);
  let cx = tableX + 2;
  headers.forEach((h, i) => {
    doc.text(h, cx, y + 5.3);
    cx += cols[i];
  });
  y += 8.5;

  HONEY_SALES_2020_2026.forEach((row, idx) => {
    const rowH = 7.5;
    if (idx % 2 === 1) {
      doc.setFillColor(...COLORS.surface);
      doc.rect(tableX, y, tableW, rowH, "F");
    }
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(tableX, y + rowH, tableX + tableW, y + rowH);

    doc.setFont("helvetica", row.year === 2026 ? "bold" : "normal");
    doc.setFontSize(8);
    const rowColor: RgbTuple = row.year === 2026 ? COLORS.darkGreen : COLORS.ink;
    doc.setTextColor(rowColor[0], rowColor[1], rowColor[2]);

    const vals = [
      String(row.year),
      row.honeyType,
      `${row.harvestedKg.toFixed(1)} kg`,
      `${row.beeReserveKg.toFixed(1)} kg`,
      String(row.batchesCount),
      `KES ${row.retailBenchmarkKes.toLocaleString()}`,
      row.status,
    ];
    let rx = tableX + 2;
    vals.forEach((v, i) => {
      doc.text(v, rx, y + 5);
      rx += cols[i];
    });
    y += rowH;
  });

  doc.setFillColor(...COLORS.surfaceAlt);
  doc.rect(tableX, y, tableW, 8.5, "F");
  doc.setDrawColor(...COLORS.green);
  doc.setLineWidth(0.45);
  doc.line(tableX, y, tableX + tableW, y);
  doc.line(tableX, y + 8.5, tableX + tableW, y + 8.5);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(...COLORS.darkGreen);
  const totalVals = [
    "TOTAL",
    "7 Verified Seasons",
    `${HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(1)} kg`,
    `${HONEY_SALES_TOTALS.totalBeeReserveKg.toFixed(1)} kg`,
    String(HONEY_SALES_TOTALS.totalBatches),
    `KES ${HONEY_SALES_TOTALS.totalRetailBenchmarkKes.toLocaleString()}`,
    "100% Pure Raw",
  ];
  let tx = tableX + 2;
  totalVals.forEach((v, i) => {
    doc.text(v, tx, y + 5.7);
    tx += cols[i];
  });
  y += 14;

  y = sectionHeading(doc, "6. Active 2026 60.0 kg Season Reserve & Distribution Hubs", y);
  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(14, y, tableW, 38, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.border);
  doc.roundedRect(14, y, tableW, 38, 2.5, 2.5, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.green);
  doc.text("BEE-2026-01-0401 to BEE-2026-01-0430 (30 Active Batches • 60.0 kg Total)", 18, y + 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.body);
  const season2026Text =
    "Harvest Window: Jan 3–10, 2026 | Origin: BeeYield Apiary, Kibwezi (Hives KIB-001 to KIB-030) | Variety: Early Spring Acacia Blossom (Acacia, Neem, Maize, Mango & Forest Multifloral) | Moisture: 16.8% (Export Grade A <18%) | Grade: Extra Light Amber | Extraction: Cold Spun (<35 C), Double Strained (200 um). Every 2026 jar carries a scannable HoneyTrace QR seal linked directly to real BeeYield Dashboard data and a 3-page downloadable PDF certificate.";
  const sLines = doc.splitTextToSize(season2026Text, tableW - 8);
  doc.text(sLines, 18, y + 13);
  y += 43;

  y = sectionHeading(doc, "7. Active Sales & Distribution Channels", y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.7);
  doc.setTextColor(...COLORS.body);
  DISTRIBUTION_HUBS.forEach((hub) => {
    doc.text(`• ${hub}`, 16, y);
    y += 5.2;
  });

  drawFooter(doc, 3, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 4: Farmers, Precision Pollination & Field Media Archive
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "Farmers, Precision Pollination & Field Media Archive",
    "Verified Grower Impact Across Makueni, Kibwezi & Kitui + Authentic Documentation",
  );

  y = 33;
  y = sectionHeading(doc, "8. Partner Farmers & Commercial Pollination Outcomes", y);
  y = bodyParagraph(
    doc,
    "BeeYield replaces blind box placement with calibrated Hives-Per-Acre modeling (In-Land PLIP Pollination) and continuous colony-strength telemetry (In-Hive Pollination). Across 105+ pollinated acres and 7 crop families (mango, oranges, citrus, maize, vegetables, beans, and sunflower), growers receive auditable proof of colony vitality during peak bloom.",
    y,
  );

  const farmerCases = [
    {
      region: "Makueni County — Mango & Citrus Orchards",
      summary:
        "Deployed monitored Langstroth colonies on anti-termite stands during peak flowering. Partner orchards observed 9–18% higher mango yields alongside 50+ local beekeepers and stewards trained in sustainable pollination and colony health.",
    },
    {
      region: "Kitui County — Smallholder Vegetables & Beans",
      summary:
        "Combined under-hive load-cell scales and targeted placement for bean and tomato farmers, who reported 30% better pod development and more uniform fruit sizing compared to unpollinated blocks.",
    },
    {
      region: "Kibwezi Dryland Corridor — Acacia & Multi-Flora Stewardship",
      summary:
        "184+ managed hives (modern sheltered Langstroth rows + traditional suspended Kamba log hives) coexisting with wild dryland flora, protecting 2.4M+ African honey bees (Apis mellifera scutellata) while delivering direct honey income to local stewards.",
    },
  ];

  farmerCases.forEach((fc) => {
    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, y, tableW, 24, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(14, y, tableW, 24, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.darkGreen);
    doc.text(fc.region, 18, y + 6.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.body);
    const fcLines = doc.splitTextToSize(fc.summary, tableW - 8);
    doc.text(fcLines, 18, y + 12.2);
    y += 28;
  });

  y += 2;
  y = sectionHeading(doc, "9. Authentic Field Media & Transparency Archive (beeyield.com/media)", y);
  y = bodyParagraph(
    doc,
    "BeeYield maintains a strict zero-stock, zero-AI-render documentation policy. Every stage of our field operations—from ancestral acacia canopy beekeeping to live sensor colonies and cold-extraction bottling—is documented in our public Media Archive (41+ high-resolution Kibwezi/Makueni field dispatches plus live hardware telemetry photographs):",
    y,
    8.9,
  );

  const mediaCategories = [
    "• Canopy & Heritage Apiculture (Photos 01–15, 27–33, 37–40): Traditional wire-hung log hives in Kibwezi acacia trees buffering midday heat up to 6 C cooler than open ground.",
    "• Modern Langstroth Yards & Biosecurity (Photos 06, 17, 21, 29, 34, 36, 41): Yellow Langstroth hives on grease/zinc anti-termite stands under timber shade shelters and galvanized trunk collars achieving 0% honey-badger casualties over 5+ years.",
    "• Live Colony & Sensor Validation (/images/story/ & /images/pollination/): Close-up proof of African honey bees clustering naturally on biocompatible ApiSense probes, solar LTE gateways, and under-hive load-cell scales without alarm behavior.",
    "• Traceable Harvest & Cold Extraction (Media Dispatches): End-to-end visual records of peak acacia bloom migration, room-temperature (<35 C) centrifugal spinning, 16.8% moisture refractometer checks, and HoneyTrace QR jar sealing.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.6);
  doc.setTextColor(...COLORS.body);
  mediaCategories.forEach((mc) => {
    const mcLines = doc.splitTextToSize(mc, tableW - 4);
    doc.text(mcLines, 16, y);
    y += mcLines.length * 4.3 + 2.8;
  });

  drawFooter(doc, 4, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 5: Complete Technology Stack (PLIP, In-Hive, Diseases, Edge Sound Analysis, Ceba AI)
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "BeeYield Technology Stack",
    "PLIP • In-Hive • Diseases • Edge Sound Analysis • Ceba AI (23 Live Partner IoT Devices)",
  );

  y = 31;
  y = sectionHeading(doc, "10. Five Integrated Technology Modules in Field & Production", y);
  y = bodyParagraph(
    doc,
    "Since June 2026, BeeYield operates 23 live partner IoT units inside Kenyan apiaries under official partnerships with ApiSense (Poland) and Intelligent Hives (Poland). ApiSense's Biological Intelligence and VitalSensor hardware are deployed by BeeYield through our partnership alongside BeeYield's PLIP platform, Bee Diseases intelligence, on-device Edge Sound Analysis, and Ceba AI.",
    y,
    8.3,
  );

  IMPACT_TECHNOLOGY_STACK.forEach((mod) => {
    const startY = y;
    doc.setFontSize(7.8);
    const descLines = doc.splitTextToSize(mod.description, tableW - 8);
    const specLines = doc.splitTextToSize(`Specs: ${mod.specs}`, tableW - 8);

    const lineStep = 3.5;
    const boxH = 12 + descLines.length * lineStep + specLines.length * lineStep + 4.5;

    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, startY, tableW, boxH, 2.2, 2.2, "F");
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.32);
    doc.roundedRect(14, startY, tableW, boxH, 2.2, 2.2, "S");

    // Top bar
    doc.setFillColor(...COLORS.darkGreen);
    doc.roundedRect(14, startY, tableW, 7.2, 2.2, 2.2, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.4);
    doc.setTextColor(255, 255, 255);
    doc.text(`${mod.number}. ${mod.name}`, 17.5, startY + 4.9);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(209, 250, 229);
    doc.text(mod.status, pageWidth - 17.5, startY + 4.9, { align: "right" });

    let cy = startY + 11;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...COLORS.ink);
    doc.text(descLines, 17.5, cy);
    cy += descLines.length * lineStep + 1.8;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.blue);
    doc.text(specLines, 17.5, cy);

    y = startY + boxH + 3.4;
  });

  drawFooter(doc, 5, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 6: Project Panda Miti & Operational Journey (2020–2026)
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "Project Panda Miti & Operational Journey",
    "45,000-Tree Dryland Restoration & Growth from 4 Log Hives (2020) to 184+ Hives (2026)",
  );

  y = 33;
  y = sectionHeading(doc, "11. Project Panda Miti: Restoring 45,000 Indigenous Trees", y);
  y = bodyParagraph(
    doc,
    "Panda Miti ('Plant Trees' in Swahili) is BeeYield's ecological restoration commitment linking every honey harvest and pollination contract to dryland reforestation in Kibwezi and Makueni County. Over 2,500 native trees are already planted and growing toward our 45,000-tree horizon.",
    y,
    9,
  );

  doc.setFillColor(...COLORS.surfaceAlt);
  doc.roundedRect(14, y, tableW, 47, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.green);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, y, tableW, 47, 2.5, 2.5, "S");

  const pandaPoints = [
    "• Progress & Horizon: 2,500+ indigenous trees planted to date -> 45,000 mature dryland trees target.",
    "• Priority Native Species: Acacia tortilis, Acacia mellifera, Melia volkensii (Mukau), Commiphora, and Moringa oleifera.",
    "• Microclimate & Soil Impact: Deep taproots (15m+) break sun-baked dryland crust to recharge aquifers; acacia canopy shade keeps hive surfaces up to 6 C cooler than open ground.",
    "• Climate & Biodiversity Value: ~3.0 tons CO2 sequestered annually today (scaling with canopy maturity), expanding multi-season floral nectar corridors for over 85% of surrounding flowering shrubs and smallholder crops.",
    "• Community Stewardship: Youth and women tree nurseries propagate seedlings locally, creating green dryland incomes alongside beekeeping.",
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  doc.setTextColor(...COLORS.ink);
  let py = y + 6.5;
  pandaPoints.forEach((pt) => {
    const ptLines = doc.splitTextToSize(pt, tableW - 8);
    doc.text(ptLines, 18, py);
    py += ptLines.length * 4.1 + 2.2;
  });

  y += 55;
  y = sectionHeading(doc, "12. Operational Journey (December 2020 – 2026)", y);
  const milestones = [
    "• Dec 2020: Timothy Nduva starts with 4 inherited traditional log hives on 1/2 acre in Kibwezi (13.0 kg pioneer harvest).",
    "• 2021–2022: Sisters Carole Mumbe (COO) and Agatha Ndinda (CTO) join; harvests grow to 60.0 kg (2021) and 55.0 kg (2022).",
    "• 2023–2024: Expanded Langstroth yards on anti-termite stands; harvests reach 105.0 kg (2023) and 250.0 kg (2024); Panda Miti tree planting scales.",
    "• 2025: Record 300.0 kg harvest (150 batches). After pesticide drift threatened local colonies, Timothy transitions full-time to build precision pollination and colony health infrastructure.",
    "• June–July 2026: Official partnerships launched with ApiSense (Poland) and Intelligent Hives (Poland). 23 live IoT devices active in field (20 In-Hive probes, 1 PLIP station, 2 scales), Edge Sound Analysis & Ceba AI live, 184+ hives, 105+ pollinated acres, and 60.0 kg Jan 2026 traceable reserve live on BeeYield Verify.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.7);
  doc.setTextColor(...COLORS.body);
  milestones.forEach((m) => {
    const mLines = doc.splitTextToSize(m, tableW);
    doc.text(mLines, 14, y);
    y += mLines.length * 4.4 + 2.6;
  });

  y += 4;
  y = sectionHeading(doc, "13. Live Hardware Fleet & Partner Attribution", y);
  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(14, y, tableW, 28, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.border);
  doc.roundedRect(14, y, tableW, 28, 2.5, 2.5, "S");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  doc.setTextColor(...COLORS.body);
  const attrText =
    "BeeYield deploys 23 live partner IoT units (20 ApiSense VitalSensor in-hive probes, 1 in-land PLIP station, 2 under-hive load-cell scales) streaming 2,000+ daily telemetry datapoints at 99.9% uptime. Biological Intelligence and VitalSensor hardware are ApiSense proprietary technology deployed by BeeYield through our official partnership, integrated with BeeYield's Dashboard, Edge Sound Analysis, HoneyTrace, and Ceba AI.";
  const attrLines = doc.splitTextToSize(attrText, tableW - 8);
  doc.text(attrLines, 18, y + 6.5);

  drawFooter(doc, 6, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 7: UN SDGs, Public Verification Links & Official Sign-Off
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "UN SDGs, Public Verification & Official Sign-Off",
    "Accountable Records from Kibwezi to Global Partners",
  );

  y = 33;
  y = sectionHeading(doc, "14. Alignment with UN Sustainable Development Goals (SDGs)", y);
  const sdgs = [
    "• SDG 1 — No Poverty: 50+ local beekeepers and farmers trained with +35% traceable single-origin honey premium.",
    "• SDG 2 — Zero Hunger: 105+ acres pollinated across 7 crops delivering 9–18% observed yield lift via PLIP & In-Hive intelligence.",
    "• SDG 5 — Gender Equality: 2 of 3 co-founders are women executives (Carole Mumbe, COO & Agatha Ndinda, CTO).",
    "• SDG 6 & 13 — Clean Water & Climate Action: 2,500+ native dryland trees (45,000 goal) & 3.0 tons CO2/yr offset.",
    "• SDG 7 — Clean Energy: Solar-powered LTE gateways and MPPT solar PLIP scales operating off-grid in dryland wards.",
    "• SDG 12 & 15 — Responsible Production & Life on Land: 50/50 ethical harvest rule, HoneyTrace QR provenance, Edge Sound Analysis, and early disease detection protecting 2.4M+ bees.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.body);
  sdgs.forEach((s) => {
    const sLines = doc.splitTextToSize(s, tableW);
    doc.text(sLines, 14, y);
    y += sLines.length * 4.5 + 2.5;
  });

  y += 5;
  y = sectionHeading(doc, "15. Official Public Verification & Technology Pages", y);
  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(14, y, tableW, 50, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.border);
  doc.roundedRect(14, y, tableW, 50, 2.5, 2.5, "S");

  const publicLinks = [
    "• Impact & Live Metrics: https://www.beeyield.com/impact",
    "• In-Land Pollination & PLIP Device: https://www.beeyield.com/in-land-pollination",
    "• In-Hive Pollination & ApiSense Partnership: https://www.beeyield.com/precision-pollination",
    "• Bee Diseases & Colony Health: https://www.beeyield.com/diseases",
    "• Verify 2026 60 kg Honey Batches: https://www.beeyield.com/verify",
    "• Field Media Archive (41+ Authentic Photos): https://www.beeyield.com/media",
    "• Project Panda Miti (45,000 Trees): https://www.beeyield.com/panda-miti",
    "• Field Research Blog & Partnerships: https://www.beeyield.com/blogs",
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  doc.setTextColor(...COLORS.body);
  let ly = y + 7;
  publicLinks.forEach((lnk) => {
    doc.text(lnk, 18, ly);
    ly += 5.5;
  });

  y += 58;
  y = sectionHeading(doc, "Official Sign-Off", y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.body);
  doc.text("Issued by BeeYield Agronomy & Engineering Directorate • Kibwezi, Makueni County, Kenya", 14, y);
  doc.text("Leadership: Timothy Nduva (CEO & Co-Founder) • Carole Mumbe (COO & Co-Founder) • Agatha Ndinda (CTO & Co-Founder)", 14, y + 5.8);
  doc.text("Contact: info@beeyield.com • timothy@beeyield.com • +254 742 004 187 • https://www.beeyield.com", 14, y + 11.6);

  drawFooter(doc, 7, TOTAL_PAGES);
  return doc;
}

export function downloadImpactReportPdf(liveStats?: ImpactLiveStats | null): void {
  const doc = buildImpactReportPdf(liveStats);
  doc.save(IMPACT_REPORT_FILENAME);
}

/**
 * Returns the raw base64 PDF payload (without data URI prefix) for email attachment.
 */
export function getImpactReportPdfBase64(liveStats?: ImpactLiveStats | null): string {
  const doc = buildImpactReportPdf(liveStats);
  const dataUri = doc.output("datauristring");
  const commaIdx = dataUri.indexOf(",");
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
}
