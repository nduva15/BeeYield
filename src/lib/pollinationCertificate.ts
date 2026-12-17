/**
 * BeeYield QR-Verified Commercial Pollination Certificate Generator (Step #4)
 * ===========================================================================
 * Turns FrameSense 4-layer comb biometrics + COLOSS Liebefeld bee counts into a
 * print-ready / PDF-exportable B2B Pollination Strength Certificate for mango,
 * avocado, macadamia, coffee, and berry orchards.
 */

import type { FrameSenseAnalysis } from "@/lib/framesense-engine";
import type { PollinationHealthAssessment } from "@/lib/healthPollinationBridge";
import { escapeHtml } from "@/lib/sanitizeHtml";

export type PollinationGrade =
  | "Grade A — Export Ready"
  | "Grade B — Standard"
  | "Grade C — Needs Strengthening";

export interface PollinationCertificateInput {
  orchardName: string;
  cropType: string;
  county: string;
  hiveId: string;
  hiveType: "langstroth" | "ktbh" | "log";
  hivesDeployed?: number;
  acreage?: number;
  analysis: FrameSenseAnalysis;
  liebefeldMin?: number;
  liebefeldMax?: number;
  /** Optional 4-modality BeeSound + BeeVision + BeeTrack + ApiSense/PLIP health assessment */
  healthAssessment?: PollinationHealthAssessment | null;
}

export interface PollinationCertificateData {
  certificateCode: string;
  verificationUrl: string;
  verificationHash: string;
  grade: PollinationGrade;
  issuedAtIso: string;
  validUntilIso: string;
  summary: string;
  epuPerHive?: number | null;
  epuEfficiencyPct?: number | null;
  activeModalities?: string[];
}

export function gradePollinationStrength(analysis: FrameSenseAnalysis): PollinationGrade {
  const strongBrood = analysis.broodAreaPct >= 30;
  const strongReserves = analysis.reservesAreaPct >= 15;
  const activeBees = analysis.totalBees >= 40 || analysis.readablePct >= 60;
  const noSwarmPanic = analysis.queenCellCount === 0;

  if (strongBrood && strongReserves && activeBees && noSwarmPanic) {
    return "Grade A — Export Ready";
  }
  if (analysis.broodAreaPct >= 15 && analysis.combFound) {
    return "Grade B — Standard";
  }
  return "Grade C — Needs Strengthening";
}

function simpleDeterministicHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).toUpperCase();
}

export function buildPollinationCertificate(
  input: PollinationCertificateInput,
): PollinationCertificateData {
  const now = new Date();
  const validUntil = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
  const grade = gradePollinationStrength(input.analysis);
  const dateStamp = now.toISOString().slice(0, 10).replace(/-/g, "");
  const rawSeed = `${input.hiveId}|${input.orchardName}|${dateStamp}|${input.analysis.broodAreaPct}|${input.analysis.totalBees}`;
  const hash = simpleDeterministicHash(rawSeed);
  const certificateCode = `BEE-POL-${dateStamp}-${hash.slice(0, 6)}`;
  const verificationUrl = `https://www.beeyield.com/verify/pollination/${certificateCode}`;

  const epuPerHive = input.healthAssessment?.multipliers.epuPerHive ?? null;
  const epuEfficiencyPct = input.healthAssessment?.multipliers.epuEfficiencyPct ?? null;
  const activeModalities = input.healthAssessment?.activeModalities ?? ["BeeVision"];

  return {
    certificateCode,
    verificationUrl,
    verificationHash: hash,
    grade,
    issuedAtIso: now.toISOString(),
    validUntilIso: validUntil.toISOString(),
    epuPerHive,
    epuEfficiencyPct,
    activeModalities,
    summary: `Verified ${input.hiveType.toUpperCase()} colony (${input.hiveId}) for ${input.cropType} pollination in ${input.county}: ${input.analysis.broodAreaPct}% brood, ${input.analysis.reservesAreaPct}% reserves, ${input.analysis.totalBees} visible bees${epuEfficiencyPct != null ? `, ${epuEfficiencyPct}% EPU efficiency` : ""}.`,
  };
}

export function openPrintablePollinationCertificate(
  input: PollinationCertificateInput,
): PollinationCertificateData {
  const cert = buildPollinationCertificate(input);
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(
    cert.verificationUrl,
  )}`;

  const win = window.open("", "_blank", "width=840,height=960");
  if (!win) return cert;
  try {
    win.opener = null;
  } catch {
    // Ignore read-only opener errors in restricted environments
  }

  const modalitiesText = (cert.activeModalities || ["BeeVision"]).map((m) => escapeHtml(m)).join(" • ");
  const epuHtml =
    cert.epuPerHive != null
      ? `<strong>${escapeHtml(cert.epuPerHive.toFixed(2))} EPU</strong> (${escapeHtml(cert.epuEfficiencyPct)}% of Grade-A standard)`
      : "Not audited (pair BeeSound/BeeTrack/IoT for full EPU)";

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>BeeYield Pollination Certificate — ${escapeHtml(cert.certificateCode)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1c1917; margin: 0; padding: 32px; background: #fafaf9; }
    .card { max-width: 740px; margin: 0 auto; background: #fff; border: 2px solid #d97706; border-radius: 16px; padding: 32px; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #fef3c7; padding-bottom: 16px; }
    .brand { font-size: 22px; font-weight: 800; color: #92400e; }
    .sub { font-size: 12px; color: #57534e; margin-top: 4px; }
    .badge { display: inline-block; background: #065f46; color: #fff; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; margin-top: 8px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0; }
    .kpi { background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 12px; text-align: center; }
    .kpi .v { font-size: 20px; font-weight: 800; color: #78350f; }
    .kpi .l { font-size: 11px; color: #57534e; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
    td { padding: 8px 10px; border-bottom: 1px solid #e7e5e4; }
    td.k { font-weight: 600; color: #44403c; width: 42%; }
    .foot { margin-top: 24px; display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: #57534e; border-top: 1px solid #e7e5e4; padding-top: 14px; }
    @media print { body { background: #fff; padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div>
        <div class="brand">BeeYield Precision Pollination Certificate</div>
        <div class="sub">COLOSS BEEBOOK &amp; Liebefeld FrameSense Verified Colony Strength</div>
        <div class="badge">${escapeHtml(cert.grade)}</div>
      </div>
      <img src="${escapeHtml(qrImgUrl)}" alt="Verification QR" width="110" height="110" />
    </div>

    <div class="grid">
      <div class="kpi"><div class="v">${escapeHtml(input.analysis.broodAreaPct)}%</div><div class="l">Comb Brood Area</div></div>
      <div class="kpi"><div class="v">${escapeHtml(input.analysis.reservesAreaPct)}%</div><div class="l">Honey &amp; Pollen Reserves</div></div>
      <div class="kpi"><div class="v">${escapeHtml(input.analysis.totalBees)}</div><div class="l">Visible Bees (Frame)</div></div>
    </div>

    <table>
      <tr><td class="k">Certificate Code</td><td><strong>${escapeHtml(cert.certificateCode)}</strong></td></tr>
      <tr><td class="k">Orchard / Farm Partner</td><td>${escapeHtml(input.orchardName)} (${escapeHtml(input.county)})</td></tr>
      <tr><td class="k">Target Crop</td><td>${escapeHtml(input.cropType)}</td></tr>
      <tr><td class="k">Hive ID &amp; Architecture</td><td>${escapeHtml(input.hiveId)} (${escapeHtml(input.hiveType.toUpperCase())})</td></tr>
      <tr><td class="k">Cells Classified / Readable Area</td><td>${escapeHtml(input.analysis.totalCells)} cells • ${escapeHtml(input.analysis.readablePct)}% readable comb</td></tr>
      <tr><td class="k">Queen &amp; Swarm Indicators</td><td>Queen spotted: ${input.analysis.queenDetected ? "Yes" : "Not visible (normal)"} • Queen cells: ${escapeHtml(input.analysis.queenCellCount)} • Eggs (&lt;3d): ${input.analysis.indicators.eggsPresent ? "Yes" : "Check physically"}</td></tr>
      <tr><td class="k">Effective Pollination Unit (EPU)</td><td>${epuHtml}</td></tr>
      <tr><td class="k">Verified Sensing Modalities</td><td>${modalitiesText}</td></tr>
      <tr><td class="k">Verification Hash</td><td><code>${escapeHtml(cert.verificationHash)}</code></td></tr>
      <tr><td class="k">Issued / Valid Until</td><td>${escapeHtml(cert.issuedAtIso.slice(0, 10))} → ${escapeHtml(cert.validUntilIso.slice(0, 10))}</td></tr>
    </table>

    <div class="foot">
      <div>Verify online: ${escapeHtml(cert.verificationUrl)}<br/>Standard: Imdorf et al. (1987) Liebefeld &amp; Delaplane et al. (2013) COLOSS BEEBOOK</div>
      <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#d97706;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Print / Save PDF</button>
    </div>
  </div>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return cert;
}
