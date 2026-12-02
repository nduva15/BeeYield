import { jsPDF } from "jspdf";
import BEEYIELD_LOGO from "@/assets/Logo.png";
import { YEAR_PLANS, DISTRIBUTION_HUBS } from "@/data/canonicalHarvests";

export interface ImpactLiveStats {
  hive_count?: number | string;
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

export const IMPACT_REPORT_FILENAME = "BeeYield-Impact-Report-2020-2026.pdf";
export const IMPACT_REPORT_ID = "BY-IMP-2026-R4";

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

export const IMPACT_PROBLEM_PILLARS: ImpactProblemPillar[] = [
  {
    id: "colony-health-climate",
    number: "01",
    category: "Colony Losses, Disease & Dryland Heat Stress",
    problem:
      "Kenya loses 27.2% of managed honey bee colonies in a single active season (icipe 2023/24 survey — highest among surveyed countries), while Sub-Saharan Africa averages 21.3% losses (PLOS ONE 2022/23) and localized East African losses reach 66.4%. Late manual inspections miss Foulbrood, Nosema, Chalkbrood (triggered when brood cools near 30 C), Varroa, pesticide drift, predators, and >40 C dryland heatwaves.",
    solution:
      "Proactive, non-invasive colony health surveillance combined with zero-chemical mechanical biosecurity (anti-termite elevated stands, metal honey-badger trunk guards) and indigenous canopy shade restoration under Project Panda Miti.",
    technology:
      "20 ApiSense VitalSensor in-hive probes (deployed by BeeYield via our official partnership with ApiSense, Poland) monitoring brood temperature (34–36 C), humidity, VOC/pheromones, and bioacoustics, paired with Ceba AI (up to 95% disease recognition & 85% spread prediction) and BeeYield Dashboard.",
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
      "1 In-Land PLIP field station, 2 continuous under-hive load-cell weight scales (Intelligent Hives & ApiSense partner fleet), solar LTE gateways with offline buffering, weather/satellite overlays, and BeeYield Grower Dashboard tracking daily temperature averages, pre-swarm (+1.5–3.4 C) spikes, and weight changes.",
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
      "HoneyTrace QR batch verification (/verify), live BeeYield Dashboard integration (apiary, hive, farmer, forage, weather, daily temperature averages, humidity, weight changes & colony health inspections—zero made-up data), refractometer moisture certification (<18%), and downloadable 3-page per-batch PDF certificates.",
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

const COLORS = {
  green: [27, 145, 87] as const,
  darkGreen: [20, 83, 45] as const,
  amber: [180, 83, 9] as const,
  ink: [23, 23, 23] as const,
  body: [68, 64, 60] as const,
  muted: [115, 115, 115] as const,
  surface: [250, 249, 245] as const,
  surfaceAlt: [243, 247, 244] as const,
  border: [229, 226, 218] as const,
};

const TOTAL_PAGES = 6;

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

function bodyParagraph(doc: jsPDF, text: string, y: number, fontSize = 9.2): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(...COLORS.body);
  const lines = doc.splitTextToSize(text, pageWidth - 28);
  doc.text(lines, 14, y);
  return y + lines.length * (fontSize * 0.47) + 4.5;
}

/**
 * Generates the official 6-page BeeYield Comprehensive Impact Report PDF (2020–2026),
 * including the 3-Category Problem -> Solution -> Technology -> Achieved matrix,
 * Honey Production & Sales (2020–2026), Farmers & Pollination, Field Media,
 * 23 Live IoT Devices, Project Panda Miti, and UN SDGs.
 */
export function buildImpactReportPdf(liveStats?: ImpactLiveStats | null): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const tableW = pageWidth - 28;
  const hiveCount = liveStats?.hive_count ? `${liveStats.hive_count}` : IMPACT_REPORT_METRICS.managedHives;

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
  doc.text("2020–2026 Comprehensive Impact & Precision Pollination Report", 39, 25.5);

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

  y = sectionHeading(doc, "2. Verified 2020–2026 Headline Impact Metrics", y + 2);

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
  const cardH = 15.5;
  kpiCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 14 + col * (colW + 6);
    const cy = y + row * (cardH + 4);

    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(x, cy, colW, cardH, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, cy, colW, cardH, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(card.label.toUpperCase(), x + 4, cy + 5.3);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.2);
    doc.setTextColor(...COLORS.green);
    doc.text(card.value, x + 4, cy + 11.8);
  });

  y += Math.ceil(kpiCards.length / 2) * (cardH + 4) + 8;

  y = sectionHeading(doc, "3. The 50/50 Ethical Harvest Anchor", y);
  y = bodyParagraph(
    doc,
    `For every kilogram harvested (${HONEY_SALES_TOTALS.totalHarvestedKg.toFixed(1)} kg cumulative 2020–2026), BeeYield leaves an equal 50% honey reserve (${HONEY_SALES_TOTALS.totalBeeReserveKg.toFixed(1)} kg) inside the hives so colonies stay resilient through semi-arid dry seasons. Zero added sugar, zero overheating (cold-spun <35 C), and zero harsh chemical shortcuts.`,
    y,
    9.2,
  );

  y = sectionHeading(doc, "4. Three Core Challenges Addressed (Detailed on Page 2)", y + 2);
  y = bodyParagraph(
    doc,
    "01. Colony Losses, Disease & Dryland Heat Stress  |  02. Blind Pollination & Unrealized Farm Yields  |  03. Honey Adulteration & Unfair Beekeeper Markets.\nEach challenge is paired on Page 2 with BeeYield's Solution, Deployed Technology, and Verified Field Achievements.",
    y,
    9,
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

  y = 32;
  IMPACT_PROBLEM_PILLARS.forEach((pillar) => {
    const startY = y;
    // Measure required lines dynamically so boxes never clip or overlap
    doc.setFontSize(8.2);
    const pLines = doc.splitTextToSize(`Problem: ${pillar.problem}`, tableW - 8);
    const sLines = doc.splitTextToSize(`Solution: ${pillar.solution}`, tableW - 8);
    const tLines = doc.splitTextToSize(`Technology: ${pillar.technology}`, tableW - 8);
    const aLines = doc.splitTextToSize(`What We Achieved: ${pillar.achieved}`, tableW - 8);

    const boxH =
      11 +
      pLines.length * 3.8 +
      sLines.length * 3.8 +
      tLines.length * 3.8 +
      aLines.length * 3.8 +
      11;

    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, startY, tableW, boxH, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY, tableW, boxH, 2.5, 2.5, "S");

    // Category Title Strip
    doc.setFillColor(...COLORS.darkGreen);
    doc.roundedRect(14, startY, tableW, 8, 2.5, 2.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.2);
    doc.setTextColor(255, 255, 255);
    doc.text(`CATEGORY ${pillar.number} — ${pillar.category.toUpperCase()}`, 18, startY + 5.5);

    let cy = startY + 12.5;
    const renderSub = (lines: string[], color: readonly [number, number, number]) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.2);
      doc.setTextColor(...color);
      doc.text(lines, 18, cy);
      cy += lines.length * 3.8 + 2.4;
    };

    renderSub(pLines, COLORS.amber);
    renderSub(sLines, COLORS.ink);
    renderSub(tLines, COLORS.body);
    renderSub(aLines, COLORS.darkGreen);

    y = startY + boxH + 5;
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
    doc.setTextColor(...(row.year === 2026 ? COLORS.darkGreen : COLORS.ink));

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
    "BeeYield replaces blind box placement with calibrated Hives-Per-Acre modeling (In-Land Pollination) and continuous colony-strength telemetry (In-Hive Pollination). Across 105+ pollinated acres and 7 crop families (mango, oranges, citrus, maize, vegetables, beans, and sunflower), growers receive auditable proof of colony vitality during peak bloom.",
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
     PAGE 5: IoT Devices Fleet & Project Panda Miti
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "IoT Telemetry Fleet & Project Panda Miti",
    "23 Live Partner Field Devices (Since June 2026) & 45,000-Tree Reforestation Mission",
  );

  y = 33;
  y = sectionHeading(doc, "10. Live Field IoT Devices & Biological Intelligence Stack", y);
  y = bodyParagraph(
    doc,
    "Since June 2026, BeeYield operates 23 live partner IoT units directly inside Kenyan apiaries under official partnerships with ApiSense (Poland — Global Field Partner Program) and Intelligent Hives (Poland). ApiSense's Biological Intelligence and VitalSensor hardware are deployed in the field by BeeYield alongside our BeeYield Dashboard and Ceba AI analytics.",
    y,
    8.9,
  );

  const iotRows = [
    {
      unit: "20x ApiSense VitalSensor In-Hive Probes",
      role: "Continuous brood-nest thermoregulation (34–36 C target vs. ~30 C chalkbrood risk & >40 C heat stress), relative humidity, VOC/pheromone air composition, and bioacoustics (pre-swarm +1.5–3.4 C spikes). Validated in both Langstroth and Kenyan log hives.",
    },
    {
      unit: "1x In-Land PLIP Field Station",
      role: "Captures ambient microclimate, weather conditions, floral bloom context, and field-level pollination coverage across partner farm boundaries.",
    },
    {
      unit: "2x Precision Under-Hive Load-Cell Scales",
      role: "Tracks daily nectar-flow weight gains, harvest-readiness curves, and sudden biomass drops indicating swarming or absconding (Intelligent Hives & ApiSense partner hardware).",
    },
    {
      unit: "Solar LTE Gateways, Ceba AI & BeeYield Dashboard",
      role: "2,000+ daily telemetry datapoints at 99.9% uptime with offline buffering for remote dryland wards. Supports up to 95% early disease recognition & 85% spread prediction (Foulbrood, Nosema, Chalkbrood, Varroa), with BeeYield Sense expansion in development.",
    },
  ];

  iotRows.forEach((item) => {
    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, y, tableW, 21.5, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(14, y, tableW, 21.5, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.2);
    doc.setTextColor(...COLORS.green);
    doc.text(item.unit, 18, y + 6.2);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.body);
    const rLines = doc.splitTextToSize(item.role, tableW - 8);
    doc.text(rLines, 18, y + 11.4);
    y += 24.5;
  });

  y += 4;
  y = sectionHeading(doc, "11. Project Panda Miti: Restoring 45,000 Indigenous Trees", y);
  y = bodyParagraph(
    doc,
    "Panda Miti ('Plant Trees' in Swahili) is BeeYield's ecological restoration commitment linking every honey harvest and pollination contract to dryland reforestation in Kibwezi and Makueni County. Over 2,500 native trees are already planted and growing toward our 45,000-tree horizon.",
    y,
    9,
  );

  doc.setFillColor(...COLORS.surfaceAlt);
  doc.roundedRect(14, y, tableW, 44, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.green);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, y, tableW, 44, 2.5, 2.5, "S");

  const pandaPoints = [
    "• Progress & Horizon: 2,500+ indigenous trees planted to date -> 45,000 mature dryland trees target.",
    "• Priority Native Species: Acacia tortilis, Acacia mellifera, Melia volkensii (Mukau), Commiphora, and Moringa oleifera.",
    "• Microclimate & Soil Impact: Deep taproots (15m+) break sun-baked dryland crust to recharge aquifers; acacia canopy shade keeps hive surfaces up to 6 C cooler than open ground.",
    "• Climate & Biodiversity Value: ~3.0 tons CO2 sequestered annually today (scaling with canopy maturity), expanding multi-season floral nectar corridors for over 85% of surrounding flowering shrubs and smallholder crops.",
    "• Community Stewardship: Youth and women tree nurseries propagate seedlings locally, creating green dryland incomes alongside beekeeping.",
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.3);
  doc.setTextColor(...COLORS.ink);
  let py = y + 6.5;
  pandaPoints.forEach((pt) => {
    const ptLines = doc.splitTextToSize(pt, tableW - 8);
    doc.text(ptLines, 18, py);
    py += ptLines.length * 4 + 2;
  });

  drawFooter(doc, 5, TOTAL_PAGES);

  /* ═══════════════════════════════════════════════════════════════
     PAGE 6: Journey (2020–2026), UN SDGs, Links & Sign-Off
  ═══════════════════════════════════════════════════════════════ */
  doc.addPage();
  drawHeader(
    doc,
    "Operational Journey, UN SDGs & Public Verification",
    "Accountable Records from Kibwezi to Global Partners",
  );

  y = 33;
  y = sectionHeading(doc, "12. Operational Journey (December 2020 – 2026)", y);
  const milestones = [
    "• Dec 2020: Timothy Nduva starts with 4 inherited traditional log hives on 1/2 acre in Kibwezi (13.0 kg pioneer harvest).",
    "• 2021–2022: Sisters Carole Mumbe (COO) and Agatha Ndinda (CTO) join; harvests grow to 60.0 kg (2021) and 55.0 kg (2022).",
    "• 2023–2024: Expanded Langstroth yards on anti-termite stands; harvests reach 105.0 kg (2023) and 250.0 kg (2024); Panda Miti tree planting scales.",
    "• 2025: Record 300.0 kg harvest (150 batches). After pesticide drift threatened local colonies, Timothy transitions full-time to build precision pollination and colony health infrastructure.",
    "• June–July 2026: Official partnerships launched with ApiSense (Poland) and Intelligent Hives (Poland). 23 live IoT devices active in field, 184+ hives, 105+ pollinated acres, and 60.0 kg Jan 2026 traceable reserve live on BeeYield Verify.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.7);
  doc.setTextColor(...COLORS.body);
  milestones.forEach((m) => {
    const mLines = doc.splitTextToSize(m, tableW);
    doc.text(mLines, 14, y);
    y += mLines.length * 4.3 + 2.2;
  });

  y += 3;
  y = sectionHeading(doc, "13. Alignment with UN Sustainable Development Goals (SDGs)", y);
  const sdgs = [
    "• SDG 1 — No Poverty: 50+ local beekeepers and farmers trained with +35% traceable single-origin honey premium.",
    "• SDG 2 — Zero Hunger: 105+ acres pollinated across 7 crops delivering 9–18% observed yield lift.",
    "• SDG 5 — Gender Equality: 2 of 3 co-founders are women executives (Carole Mumbe, COO & Agatha Ndinda, CTO).",
    "• SDG 6 & 13 — Clean Water & Climate Action: 2,500+ native dryland trees (45,000 goal) & 3.0 tons CO2/yr offset.",
    "• SDG 7 — Clean Energy: Solar-powered LTE gateways and low-power in-hive monitoring nodes.",
    "• SDG 12 & 15 — Responsible Production & Life on Land: 50/50 ethical harvest rule, HoneyTrace QR provenance, and early disease detection protecting 2.4M+ bees.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.7);
  doc.setTextColor(...COLORS.body);
  sdgs.forEach((s) => {
    const sLines = doc.splitTextToSize(s, tableW);
    doc.text(sLines, 14, y);
    y += sLines.length * 4.3 + 2;
  });

  y += 4;
  y = sectionHeading(doc, "14. Official Public Verification & Field Archive", y);
  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(14, y, tableW, 38, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.border);
  doc.roundedRect(14, y, tableW, 38, 2.5, 2.5, "S");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  doc.setTextColor(...COLORS.body);
  doc.text("• Impact & Live Metrics: https://www.beeyield.com/impact", 18, y + 7);
  doc.text("• Verify 2026 60 kg Honey Batches: https://www.beeyield.com/verify", 18, y + 12.5);
  doc.text("• Field Media Archive (41+ Authentic Photos): https://www.beeyield.com/media", 18, y + 18);
  doc.text("• Pollination Intelligence (In-Land & In-Hive): https://www.beeyield.com/precision-pollination", 18, y + 23.5);
  doc.text("• Project Panda Miti (45,000 Trees): https://www.beeyield.com/panda-miti", 18, y + 29);
  doc.text("• Field Research Blog & Partnerships: https://www.beeyield.com/blogs", 18, y + 34.5);

  y += 45;
  y = sectionHeading(doc, "Official Sign-Off", y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.7);
  doc.setTextColor(...COLORS.body);
  doc.text("Issued by BeeYield Agronomy & Engineering Directorate • Kibwezi, Makueni County, Kenya", 14, y);
  doc.text("Leadership: Timothy Nduva (CEO & Co-Founder) • Carole Mumbe (COO & Co-Founder) • Agatha Ndinda (CTO & Co-Founder)", 14, y + 5.5);
  doc.text("Contact: info@beeyield.com • timothy@beeyield.com • +254 742 004 187 • https://www.beeyield.com", 14, y + 11);

  drawFooter(doc, 6, TOTAL_PAGES);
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
