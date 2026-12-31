import { jsPDF } from "jspdf";
import type { OrchardBloomPlanResult } from "@/data/pollinationEstimatorConfig";

export interface BloomPlanPdfInput {
  plan: OrchardBloomPlanResult;
  referenceId?: string;
  growerName?: string;
  phone?: string;
  email?: string;
  farmName?: string;
}

/**
 * Generates a clean 1-page branded BeeYield Orchard Bloom Plan & Spray-Safety Brief PDF
 * completely client-side (works offline in rural Kenyan orchards; zero invented KES/USD pricing).
 */
export function downloadOrchardBloomPlanPdf(input: BloomPlanPdfInput): void {
  const { plan, referenceId, growerName, phone, email, farmName } = input;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Top Brand Header Bar
  doc.setFillColor(18, 53, 36); // #123524 deep BeeYield green
  doc.rect(0, 0, pageWidth, 34, "F");

  doc.setTextColor(250, 247, 240);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("BeeYield — Orchard Bloom Plan & Spray-Safety Brief", margin, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(244, 208, 63);
  doc.text(
    "Precision Pollination · Frames-Per-Acre Model · Kibwezi, Makueni County, Kenya",
    margin,
    22
  );

  doc.setTextColor(230, 240, 234);
  doc.setFontSize(8.5);
  const dateStr = new Date().toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  doc.text(
    `Generated: ${dateStr}${referenceId ? `   |   Quote Ref: ${referenceId}` : ""}`,
    margin,
    29
  );

  y = 43;

  // Grower & Orchard Overview Box
  doc.setFillColor(249, 247, 242);
  doc.setDrawColor(218, 212, 198);
  doc.roundedRect(margin, y, contentWidth, 30, 3, 3, "FD");

  doc.setTextColor(18, 53, 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("1. Orchard & Contact Profile", margin + 4, y + 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(38, 38, 38);
  const col2X = margin + contentWidth / 2 + 2;
  doc.text(`Crop: ${plan.crop.label}`, margin + 4, y + 14);
  doc.text(`Acreage: ${plan.acres} acres`, col2X, y + 14);
  doc.text(`Location / County: ${plan.countyLabel}`, margin + 4, y + 20);
  doc.text(`Bloom Window: ${plan.bloomTimingLabel}`, col2X, y + 20);
  const contactLine = [
    growerName ? `Grower: ${growerName}` : null,
    farmName ? `Farm: ${farmName}` : null,
    phone ? `Tel: ${phone}` : null,
    email ? `Email: ${email}` : null,
  ]
    .filter(Boolean)
    .join("  |  ");
  if (contactLine) {
    doc.setFontSize(8.5);
    doc.setTextColor(82, 82, 82);
    doc.text(doc.splitTextToSize(contactLine, contentWidth - 8)[0] || contactLine, margin + 4, y + 26.5);
  }

  y += 37;

  // Frames-Per-Acre Calculation Box
  doc.setFillColor(236, 250, 242);
  doc.setDrawColor(27, 145, 87);
  doc.roundedRect(margin, y, contentWidth, 38, 3, 3, "FD");

  doc.setTextColor(18, 53, 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("2. Frames-Per-Acre (FPA) Colony Sizing", margin + 4, y + 7);

  doc.setFontSize(12);
  doc.setTextColor(27, 145, 87);
  doc.text(`Recommended Colonies: ${plan.hivesRangeLabel}`, margin + 4, y + 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(38, 38, 38);
  doc.text(
    `Target Strength: ${plan.targetFPA} FPA (~${plan.totalActiveFrames.toLocaleString()} active bee-covered frames)   |   Stand Clusters: ~${plan.standClusters}`,
    margin + 4,
    y + 22
  );
  if (plan.strong16FrameHives > 0) {
    doc.text(
      `Colony Force Proof: ~${plan.strong16FrameHives} strong 16-frame hives deliver ~30% more foraging force than ${plan.weak8FrameBoxes} weak 8-frame boxes (Farrar 1937; Delaplane & Mayer 2000).`,
      margin + 4,
      y + 28,
      { maxWidth: contentWidth - 8 }
    );
  } else if (plan.crop.specialAdvisory) {
    doc.setFontSize(8.5);
    doc.text(plan.crop.specialAdvisory, margin + 4, y + 27, { maxWidth: contentWidth - 8 });
  }

  y += 45;

  // 5-Driver Custom Quote Scope Breakdown
  doc.setTextColor(18, 53, 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("3. Transparent 5-Driver Custom Quote Scope (No Flat Online Rates)", margin, y);
  y += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  for (const row of plan.fiveDriverScope) {
    doc.setFillColor(252, 251, 248);
    doc.setDrawColor(232, 228, 218);
    doc.roundedRect(margin, y, contentWidth, 9.5, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setTextColor(23, 23, 23);
    doc.text(row.driver, margin + 3, y + 6);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(64, 64, 64);
    const trimmedDetail = doc.splitTextToSize(row.detail, contentWidth - 68)[0] || row.detail;
    doc.text(trimmedDetail, margin + 52, y + 6);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(27, 145, 87);
    doc.text(row.intensity, pageWidth - margin - 3, y + 6, { align: "right" });
    y += 11;
  }

  y += 3;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8.2);
  doc.setTextColor(82, 82, 82);
  doc.text(
    "Pricing Note: BeeYield issues custom written quotes tailored to your crop FPA, acreage, bloom duration, Kibwezi haul corridor, and monitoring tier. Across 105+ pollinated acres in Makueni, partner mango orchards observed 9–18% yield lifts (varies by weather, irrigation & IPM — never guaranteed).",
    margin,
    y,
    { maxWidth: contentWidth }
  );
  y += 12;

  // Spray Safety & Pre-Delivery Checklist
  doc.setTextColor(18, 53, 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("4. Pre-Delivery Spray-Safety & Stand Readiness Checklist", margin, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(38, 38, 38);

  const checklist = [
    plan.sprayPauseCutoffDate
      ? `Spray-Pause Cutoff Date: Halt broad-spectrum insecticides by ${plan.sprayPauseCutoffDate} (${plan.crop.sprayPauseDays} days prior to target bloom).`
      : `Staging Window: ${plan.crop.bloomEntryWindow}. Pause insecticides ${plan.crop.sprayPauseDays} days prior.`,
    ...plan.crop.spraySafetyChecklist,
    "Confirm evening/pre-dawn flatbed vehicle access and shaded, ant-protected stand clearings.",
    "12-Hour & 2-Hour Ceba AI WhatsApp Spray Guard alerts are included throughout active deployment.",
  ];

  for (const item of checklist) {
    const lines = doc.splitTextToSize(`[ ]  ${item}`, contentWidth - 4);
    doc.text(lines, margin + 2, y);
    y += lines.length * 4.8 + 1.5;
  }

  // Footer
  const footerY = 280;
  doc.setDrawColor(218, 212, 198);
  doc.line(margin, footerY - 6, pageWidth - margin, footerY - 6);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(18, 53, 36);
  doc.text("BeeYield Kibwezi Field Desk: +254 742 004 187 (Phone & WhatsApp)   |   info@beeyield.com", margin, footerY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(115, 115, 115);
  doc.text(
    "140+ Active Managed Langstroth Hives · 105+ Pollinated Acres · 21 Live Makueni IoT Units · www.beeyield.com/pollination-request",
    margin,
    footerY + 5
  );

  const safeCrop = plan.crop.key.replace(/[^a-z0-9-]/gi, "");
  const safeAcres = String(Math.round(plan.acres)).replace(/[^0-9]/g, "");
  doc.save(`BeeYield-Bloom-Plan-${safeCrop}-${safeAcres}ac.pdf`);
}
