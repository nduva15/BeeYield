import { jsPDF } from "jspdf";
import BEEYIELD_LOGO from "@/assets/Logo.png";
import type { ImpactLiveStats } from "./impact-report";

export const ESG_REPORT_FILENAME = "BeeYield-ESG-Report-2026.pdf";
export const ESG_REPORT_ID = "BY-ESG-2026-R2";

const COLORS = {
  green: [27, 145, 87] as const,
  amber: [180, 83, 9] as const,
  ink: [23, 23, 23] as const,
  body: [82, 82, 82] as const,
  muted: [115, 115, 115] as const,
  surface: [250, 249, 245] as const,
  border: [229, 226, 218] as const,
};

function drawFooter(doc: jsPDF, pageNum: number, totalPages: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.3);
  doc.line(14, pageHeight - 15, pageWidth - 14, pageHeight - 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.muted);
  doc.text(`BeeYield Official ESG Report 2026 • ${ESG_REPORT_ID} • www.beeyield.com`, 14, pageHeight - 9);
  doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - 14, pageHeight - 9, { align: "right" });
}

function sectionHeading(doc: jsPDF, text: string, y: number): number {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.ink);
  doc.text(text, 14, y);
  return y + 6.5;
}

function bodyParagraph(doc: jsPDF, text: string, y: number, fontSize = 9.3): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(...COLORS.body);
  const lines = doc.splitTextToSize(text, pageWidth - 28);
  doc.text(lines, 14, y);
  return y + lines.length * (fontSize * 0.48) + 5;
}

/**
 * Generates the official 2-page BeeYield 2026 ESG Report PDF with current field data.
 */
export function buildEsgReportPdf(liveStats?: ImpactLiveStats | null): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const hiveCount = liveStats?.hive_count ? `${liveStats.hive_count}` : "140+";

  /* ── PAGE 1: Executive Overview & Verified 2026 ESG KPIs ── */
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 0, pageWidth, 4, "F");

  try {
    doc.addImage(BEEYIELD_LOGO, "PNG", 14, 11, 22, 22);
  } catch {
    // Non-fatal if logo image is unavailable
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.green);
  doc.text("BeeYield", 40, 20);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.ink);
  doc.text("2026 Environmental, Social & Governance (ESG) Report", 40, 26);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text("Provenance: Kibwezi & Makueni County, Kenya • Lead Farmer & Steward: Timothy Nduva", 40, 31.5);

  doc.setDrawColor(...COLORS.green);
  doc.setLineWidth(0.7);
  doc.line(14, 37, pageWidth - 14, 37);

  let y = 45;
  y = sectionHeading(doc, "1. ESG Governance Statement", y);
  y = bodyParagraph(
    doc,
    `Every ESG metric at BeeYield is backed by live field data across ${hiveCount} active managed hives (184 total Kibwezi stands) and 21 live IoT units (20 Apisense VitalSensors and 1 PLIP cellular station paired with 2 Intelligent Hives load-cell weight scales). Across 105+ pollinated acres in Makueni County, partner orchards record 9–18% observed yield lifts using our frames-per-acre model (observational field records; results vary by crop and weather), while Project Panda Miti has planted 2,500+ native & drought-adapted trees toward a 45,000-tree goal.`,
    y,
  );

  y = sectionHeading(doc, "2. Verified 2026 ESG Highlights", y + 1);

  const kpis = [
    { label: "Live Partner IoT Units", value: "21 Live Units (20 Apisense + 1 PLIP)" },
    { label: "Managed Hives", value: `${hiveCount} Active Hives (184 Stands)` },
    { label: "Farmland Pollinated", value: "105+ Acres (9–18% Observed Lift)" },
    { label: "Trees Planted", value: "2,500+ of 45,000 Panda Miti Goal" },
    { label: "Carbon Offset (Saplings)", value: "~3.0 Tonnes CO2/yr (~1.2 kg/tree/yr)" },
    { label: "Pollinators Protected", value: "2.4M+ Bees (Synthetic-Miticide-Free)" },
    { label: "Founding Leadership", value: "66% Women Leadership" },
    { label: "Ethical Harvest Rule", value: "50/50 Reserve Left for Bees" },
  ];

  const colW = (pageWidth - 34) / 2;
  const cardH = 14.5;
  kpis.forEach((card, idx) => {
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
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.green);
    doc.text(card.value, x + 4, cy + 11.2);
  });

  y += Math.ceil(kpis.length / 2) * (cardH + 3.5) + 7;

  y = sectionHeading(doc, "3. Regional Context: Why Pollinator Protection Matters", y);
  y = bodyParagraph(
    doc,
    "Managed honey bee colonies face severe pressure across East Africa — with Kenyan beekeepers losing 27.2% of colonies in a single active season (icipe, 2023/24) and 21.3% lost across nine Sub-Saharan African countries (PLOS ONE, 2022/23). BeeYield pairs Apisense in-hive IoT devices with Ceba AI to flag brood stress, Varroa, Nosema, Foulbrood, and pre-swarm events early.",
    y,
  );

  drawFooter(doc, 1, 2);

  /* ── PAGE 2: E, S, G Pillars & Official Sign-Off ── */
  doc.addPage();
  doc.setFillColor(...COLORS.green);
  doc.rect(0, 0, pageWidth, 4, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.green);
  doc.text("E, S & G Strategic Pillars", 14, 18);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.5);
  doc.line(14, 22, pageWidth - 14, 22);

  y = 32;

  const pillars = [
    {
      tag: "E — ENVIRONMENTAL STEWARDSHIP",
      title: "Biodiversity, Panda Miti Reforestation & Carbon Offsets",
      body: "2,500+ indigenous & drought-adapted trees (Acacia tortilis, Melia volkensii, naturalized Moringa oleifera, Baobab) planted in Kibwezi toward our 45,000-tree Panda Miti goal, sequestering an estimated ~3.0 tonnes CO2/year (~1.2 kg CO2/tree/yr conservative early-establishment sapling rate, scaling with canopy maturity), cooling hive microclimates, and maintaining a 100% synthetic-miticide-free (organic IPM) apiary baseline.",
    },
    {
      tag: "S — SOCIAL IMPACT & INCLUSION",
      title: "Smallholder Prosperity & Women-Led Innovation",
      body: "Founded in Kibwezi by siblings Timothy Nduva, Agatha Ndinda, and Carole Mumbe with 66% women founding leadership. We have trained 50+ smallholder farmers and youth beekeepers and pollinate 105+ acres across partner farms (mango, avocado, oranges, citrus, vegetables, beans, sunflower, plus maize intercrops), recording 9–18% observed yield lifts on partner orchards.",
    },
    {
      tag: "G — GOVERNANCE & VERIFIABLE DATA",
      title: "Transparent Telemetry, Official Partnerships & The 50/50 Rule",
      body: "Under our official Global Field Partner agreement with Apisense (Poland, signed June 2026) and hardware partnership with Intelligent Hives (Poland), 21 live IoT units (20 Apisense VitalSensors + 1 PLIP cellular station paired with 2 load-cell weight scales) stream 2,000+ daily readings alongside Ceba AI. Every honey jar is QR-traceable to its source apiary, and our 50/50 Ethical Rule leaves at least half of all honey in the hive so bees eat first.",
    },
  ];

  pillars.forEach((p) => {
    doc.setFillColor(...COLORS.surface);
    doc.roundedRect(14, y, pageWidth - 28, 38, 2.5, 2.5, "F");
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(14, y, pageWidth - 28, 38, 2.5, 2.5, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.amber);
    doc.text(p.tag, 18, y + 6.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.ink);
    doc.text(p.title, 18, y + 13);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(...COLORS.body);
    const lines = doc.splitTextToSize(p.body, pageWidth - 36);
    doc.text(lines, 18, y + 19);

    y += 43;
  });

  y += 4;
  y = sectionHeading(doc, "UN SDG Alignment & Public Verification", y);
  y = bodyParagraph(
    doc,
    "Aligned with SDG 1 (No Poverty), SDG 2 (Zero Hunger), SDG 6 (Clean Water), SDG 7 (Clean Energy), SDG 8 (Decent Work), SDG 13 (Climate Action), and SDG 15 (Life on Land).\n\nPublic records: https://www.beeyield.com/esg • https://www.beeyield.com/impact • https://www.beeyield.com/panda-miti",
    y,
    8.8,
  );

  y += 4;
  y = sectionHeading(doc, "Official Sign-Off", y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(...COLORS.body);
  doc.text("Issued by BeeYield Engineering & Agronomy Directorate • Kibwezi & Nairobi, Kenya", 14, y);
  doc.text("Leadership: Timothy Nduva (Chief AI Officer, CEO & Co-Founder) • Carole Mumbe (COO) • Agatha Ndinda (CTO)", 14, y + 5.5);
  doc.text("Contact: info@beeyield.com • https://www.beeyield.com", 14, y + 11);

  drawFooter(doc, 2, 2);
  return doc;
}

export function downloadEsgReportPdf(liveStats?: ImpactLiveStats | null): void {
  const doc = buildEsgReportPdf(liveStats);
  doc.save(ESG_REPORT_FILENAME);
}

export function getEsgReportPdfBase64(liveStats?: ImpactLiveStats | null): string {
  const doc = buildEsgReportPdf(liveStats);
  const dataUri = doc.output("datauristring");
  const commaIdx = dataUri.indexOf(",");
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
}

