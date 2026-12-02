import { jsPDF } from "jspdf";
import BEEYIELD_LOGO from "@/assets/Logo.png";

export interface ImpactLiveStats {
  hive_count?: number | string;
}

export const IMPACT_REPORT_FILENAME = "BeeYield-Impact-Report-2026.pdf";
export const IMPACT_REPORT_ID = "BY-IMP-2026-R2";

export const IMPACT_REPORT_METRICS = {
  managedHives: "184+",
  livePartnerIoTUnits: "23",
  ioTBreakdown: "20 Apisense in-hive sensors, 1 in-land PLIP unit, 2 precision weight scales",
  acresPollinated: "105+",
  yieldLift: "9–18%",
  dailyDatapoints: "2,000+",
  treesPlanted: "2,500+",
  pandaMitiGoal: "45,000",
  carbonOffset: "3.0 tons CO₂/yr",
  beesProtected: "2.4M+",
  uptime: "99.9%",
  kenyaColonyLoss: "27.2% (icipe, 2023/24)",
  africaColonyLoss: "21.3% across 9 Sub-Saharan countries (PLOS ONE, 2022/23)",
} as const;

const COLORS = {
  green: [27, 145, 87] as const,
  gold: [212, 172, 13] as const,
  ink: [23, 23, 23] as const,
  body: [82, 82, 82] as const,
  muted: [115, 115, 115] as const,
  surface: [250, 249, 245] as const,
  border: [229, 226, 218] as const,
};

function drawHeader(doc: jsPDF, title: string, subtitle?: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 0, pageWidth, 4, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.green);
  doc.text(title, 14, 18);

  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.muted);
    doc.text(subtitle, 14, 23.5);
  }

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.5);
  doc.line(14, subtitle ? 27 : 22, pageWidth - 14, subtitle ? 27 : 22);
}

function drawFooter(doc: jsPDF, pageNum: number, totalPages: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.3);
  doc.line(14, pageHeight - 15, pageWidth - 14, pageHeight - 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  doc.text(`BeeYield Official Impact Report 2026 • ${IMPACT_REPORT_ID} • www.beeyield.com`, 14, pageHeight - 9);
  doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - 14, pageHeight - 9, { align: "right" });
}

function sectionHeading(doc: jsPDF, text: string, y: number): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.ink);
  doc.text(text, 14, y);
  return y + 6.5;
}

function bodyParagraph(doc: jsPDF, text: string, y: number, fontSize = 9.5): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(...COLORS.body);
  const lines = doc.splitTextToSize(text, pageWidth - 28);
  doc.text(lines, 14, y);
  return y + lines.length * (fontSize * 0.48) + 5;
}

/**
 * Generates the official 3-page BeeYield 2026 Impact Report PDF.
 */
export function buildImpactReportPdf(liveStats?: ImpactLiveStats | null): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const hiveCount = liveStats?.hive_count ? `${liveStats.hive_count}` : IMPACT_REPORT_METRICS.managedHives;

  /* ── PAGE 1: Executive Summary, Problem Context & Core KPIs ── */
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 0, pageWidth, 4, "F");

  try {
    doc.addImage(BEEYIELD_LOGO, "PNG", 14, 11, 22, 22);
  } catch {
    // Non-fatal if logo image is unavailable in a headless context
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.green);
  doc.text("BeeYield", 40, 20);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.ink);
  doc.text("2026 Ecological Impact & Precision Pollination Report", 40, 26);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text("Your Partner in Pollination & Traceable Honey • Kibwezi, Makueni County, Kenya", 40, 31.5);

  doc.setDrawColor(...COLORS.green);
  doc.setLineWidth(0.7);
  doc.line(14, 37, pageWidth - 14, 37);

  let y = 45;
  y = sectionHeading(doc, "1. Executive Summary & Mission", y);
  y = bodyParagraph(
    doc,
    `BeeYield is an apiary technology company based in Kibwezi, Makueni County, Kenya. We help farmers pollinate commercial crops with healthy bee colonies through our frames-per-acre model while tracing every jar of honey from hive to table. Across ${hiveCount} managed hives and ${IMPACT_REPORT_METRICS.acresPollinated} acres pollinated across 7 crops (mango, oranges, citrus, maize, vegetables, beans and sunflower), partner orchards have observed ${IMPACT_REPORT_METRICS.yieldLift} yield improvements alongside ${IMPACT_REPORT_METRICS.treesPlanted} indigenous trees planted.`,
    y,
  );

  y = sectionHeading(doc, "2. The Problem We Solve", y + 1);
  y = bodyParagraph(
    doc,
    `Growers traditionally pay for hive boxes without seeing colony strength inside, while colony losses remain severe across the region: ${IMPACT_REPORT_METRICS.kenyaColonyLoss} in Kenya and ${IMPACT_REPORT_METRICS.africaColonyLoss}. Through our official partnership with Apisense (Poland, signed June 2026), BeeYield deploys ${IMPACT_REPORT_METRICS.livePartnerIoTUnits} live partner IoT devices (${IMPACT_REPORT_METRICS.ioTBreakdown}) paired with our Ceba AI and BeeYield Dashboard to spot disease, swarming, and pollination gaps while blossoms are still open.`,
    y,
  );

  y = sectionHeading(doc, "3. Verified 2026 Operational & Ecological Metrics", y + 1);

  const kpiCards = [
    { label: "Managed Hives", value: `${hiveCount} Active Hives` },
    { label: "Partner IoT Devices", value: "23 Live IoT Devices (Apisense + PLIP)" },
    { label: "Farmland Pollinated", value: "105+ Acres (Makueni County)" },
    { label: "Observed Yield Lift", value: "9–18% in Partner Orchards" },
    { label: "Daily Telemetry", value: "2,000+ Sensor Datapoints" },
    { label: "Indigenous Trees", value: "2,500+ Planted (45k Goal)" },
    { label: "Carbon Offset", value: "3.0 Tons CO2 Sequestered / yr" },
    { label: "Bees Protected", value: "2.4M+ Managed Pollinators" },
  ];

  const colW = (pageWidth - 34) / 2;
  const cardH = 14.5;
  kpiCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 14 + col * (colW + 6);
    const cy = y + row * (cardH + 3.5);

    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(x, cy, colW, cardH, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, cy, colW, cardH, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.muted);
    doc.text(card.label.toUpperCase(), x + 4, cy + 5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...COLORS.green);
    doc.text(card.value, x + 4, cy + 11.2);
  });

  y += Math.ceil(kpiCards.length / 2) * (cardH + 3.5) + 6;

  y = sectionHeading(doc, "4. Biological Quality & The 50/50 Ethical Anchor", y);
  y = bodyParagraph(
    doc,
    "Habitat fidelity: 95% • Chemical-free sanctuary baseline: 100% • Normal acoustic health baseline: 88% • Batch traceability integrity: 99.9%.\n\nOur 50/50 Ethical Rule is non-negotiable: at least 50% of honey stores remain in the hive so colonies stay resilient through semi-arid dry seasons. The bees always eat first.",
    y,
    9,
  );

  drawFooter(doc, 1, 3);

  /* ── PAGE 2: Traceability Batches, Panda Miti & Journey ── */
  doc.addPage();
  drawHeader(doc, "Traceable Honey, Panda Miti & Operational Journey", "BeeYield Provenance & Reforestation Record");

  y = 35;
  y = sectionHeading(doc, "5. Authenticated Honey Harvest Batches", y);

  const batches = [
    {
      id: "KIB-ACAC-2026-01",
      name: "100% Pure Raw Acacia Honey",
      details:
        "Origin: Kibwezi Base Apiary | Moisture: 17.2% (<18% standard) | HMF: <10 mg/kg | Unpasteurized & cold-filtered | Zero sugar adulteration | Under-hive weight telemetry verified.",
    },
    {
      id: "MAK-FLOR-2026-02",
      name: "Multi-Flora Orchard Blossom Honey",
      details:
        "Origin: Makueni Orchard Corridor (Mango & Citrus bloom) | 105+ acres pollinated | 9–18% observed yield lift | 100% chemical-free baseline | QR batch traceability encoded.",
    },
    {
      id: "KIB-COMB-125",
      name: "Pure Natural Cut Comb Honey",
      details:
        "Origin: Kibwezi North Apiary | Virgin beeswax comb | Harvested under 50/50 ethical rule | Tamper-evident food-grade seal | In-hive microclimate audited.",
    },
  ];

  batches.forEach((b) => {
    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, y, pageWidth - 28, 22, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(14, y, pageWidth - 28, 22, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...COLORS.green);
    doc.text(b.id, 18, y + 6.5);
    doc.setTextColor(...COLORS.ink);
    doc.text(`— ${b.name}`, 58, y + 6.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.body);
    const lines = doc.splitTextToSize(b.details, pageWidth - 36);
    doc.text(lines, 18, y + 12.2);

    y += 26;
  });

  y += 3;
  y = sectionHeading(doc, "6. Project Panda Miti: 45,000 Trees for Kibwezi", y);
  y = bodyParagraph(
    doc,
    "BeeYield has planted over 2,500 indigenous trees across Kibwezi and Makueni toward our 45,000-tree Panda Miti goal. Our nursery propagates drought-tolerant native species including Acacia tortilis, Melia volkensii (Mukau), and Moringa oleifera — cooling local microclimates, holding soil moisture, sequestering 3.0 tons of CO2 annually, and providing year-round floral forage for bees.",
    y,
  );

  y = sectionHeading(doc, "7. Operational Journey (Dec 2020 – 2026)", y + 1);
  const milestones = [
    "• Dec 2020: Founded by siblings Timothy, Agatha, and Carole Nduva with 4 hives on 1/2 acre in Kibwezi.",
    "• 2021–2023: Scaled to 75 hives, planted initial indigenous forage trees, and launched orchard pollination trials.",
    "• 2024–2025: Surpassed 150 hives, partnered with 40 local beekeepers, and built QR honey traceability.",
    "• 2026: Official BeeYield x Apisense Global Field Partner agreement signed (June 2026). 184+ managed hives, 23 live IoT devices (20 in-hive Apisense sensors, 1 in-land PLIP unit, 2 precision weight scales), 105+ acres pollinated across 7 crops, and Ceba AI deployed for early colony health and pollination insights.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.body);
  milestones.forEach((m) => {
    const mLines = doc.splitTextToSize(m, pageWidth - 28);
    doc.text(mLines, 14, y);
    y += mLines.length * 4.6 + 2.5;
  });

  drawFooter(doc, 2, 3);

  /* ── PAGE 3: UN SDGs, Verification Links & Sign-off ── */
  doc.addPage();
  drawHeader(doc, "UN Sustainable Development Goals & Verification", "Measurable Outcomes & Public Records");

  y = 35;
  y = sectionHeading(doc, "8. Alignment with UN Sustainable Development Goals", y);

  const sdgs = [
    "• SDG 1 — No Poverty: 50+ local smallholders trained in modern beekeeping and colony health management.",
    "• SDG 2 — Zero Hunger: 105+ acres pollinated across 7 commercial crops with 9–18% observed yield lift.",
    "• SDG 6 — Clean Water: 2,500+ native trees stabilizing catchment soils and improving groundwater retention.",
    "• SDG 7 — Clean Energy: Solar-powered field gateways and low-power in-hive IoT devices.",
    "• SDG 8 — Decent Work: Fair-trade farmer pricing and 66% women leadership in founding leadership.",
    "• SDG 13 — Climate Action: 3.0 tons CO2 sequestered annually via active semi-arid reforestation.",
    "• SDG 15 — Life on Land: Early Varroa, Nosema & Foulbrood detection and a strict chemical-free hive baseline.",
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.body);
  sdgs.forEach((s) => {
    const sLines = doc.splitTextToSize(s, pageWidth - 28);
    doc.text(sLines, 14, y);
    y += sLines.length * 4.6 + 2.5;
  });

  y += 4;
  y = sectionHeading(doc, "9. Public Verification & Field Archive", y);
  y = bodyParagraph(
    doc,
    "All field photography, telemetry benchmarks, and agronomy notes are publicly documented on beeyield.com. Explore our live work, pollination services, and traceability records below:",
    y,
    9,
  );

  doc.setFillColor(...COLORS.surface);
  doc.roundedRect(14, y, pageWidth - 28, 30, 2.5, 2.5, "F");
  doc.setDrawColor(...COLORS.border);
  doc.roundedRect(14, y, pageWidth - 28, 30, 2.5, 2.5, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.green);
  doc.text("Official Public Links", 18, y + 6.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.body);
  doc.text("• Impact & Field Evidence: https://www.beeyield.com/impact", 18, y + 12.5);
  doc.text("• Precision Pollination Services: https://www.beeyield.com/pollination-services", 18, y + 18);
  doc.text("• Honey Traceability & Batches: https://www.beeyield.com/traceability", 18, y + 23.5);
  doc.text("• Field Media & Research Blog: https://www.beeyield.com/blogs", 18, y + 29 - 0.5);

  y += 38;
  y = sectionHeading(doc, "Official Sign-Off", y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.body);
  doc.text("Issued by BeeYield Engineering & Agronomy Directorate • Kibwezi & Nairobi, Kenya", 14, y);
  doc.text("Leadership: Timothy Nduva (CEO & Lead Farmer) • Agatha Nduva (CTO) • Carole Nduva (COO)", 14, y + 5.5);
  doc.text("Contact: info@beeyield.com • https://www.beeyield.com", 14, y + 11);

  drawFooter(doc, 3, 3);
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
