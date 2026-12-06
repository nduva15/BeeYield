/**
 * Ceba AI Multi-Modal Acoustic Co-Pilot Engine
 * ============================================
 * Bridges BeeYield's deterministic Edge DSP / ONNX acoustic outputs with:
 *   1. Per-hive longitudinal diurnal baseline drift z-scores
 *   2. Live Supabase inspection memory (last 3 physical inspections)
 *   3. Apiary-wide cross-hive differential analysis (±24h sibling scans)
 *   4. Ambient temperature & hive-type/subspecies context
 *   5. Interactive 3-question field triage + strict evidence-tier guardrails
 */

import type { AnalysisResult } from "./bee-sound";
import type { HiveBaselineDriftReport, HistoricalAcousticScan } from "./bee-sound-baseline";
import type { AcousticConditioningContext, EdgeRuntimeStatus } from "./bee-sound-runtime";

export type RecentInspectionSummary = {
  id?: string;
  date: string;
  health_status?: string | null;
  health_rating?: number | null;
  queen_seen?: boolean | null;
  eggs_seen?: boolean | null;
  queen_cells_seen?: boolean | null;
  varroa_mite_count?: number | null;
  brood_pattern?: string | null;
  notes?: string | null;
};

export type ApiaryCrossHiveDifferential = {
  siblingScans24h: number;
  siblingAlertCount: number;
  pattern: "isolated_hive" | "apiary_wide" | "insufficient_siblings";
  summary: string;
};

export type CebaTriageQuestion = {
  id: string;
  question: string;
  whyItMatters: string;
};

export type CebaAcousticContextPacket = {
  hiveLabel: string;
  apiaryName?: string;
  analysis: AnalysisResult;
  drift: HiveBaselineDriftReport;
  conditioning: AcousticConditioningContext;
  runtime: EdgeRuntimeStatus;
  recentInspections: RecentInspectionSummary[];
  crossHive: ApiaryCrossHiveDifferential;
};

/**
 * Compares the current hive's acoustic state against sibling hives in the same apiary
 * scanned within ±24 hours to separate colony-specific issues from apiary-wide stressors.
 */
export function computeApiaryCrossHiveDifferential(
  currentHiveLabel: string,
  currentState: string,
  allHistory: HistoricalAcousticScan[],
  apiaryId?: string | null,
  now: Date = new Date(),
): ApiaryCrossHiveDifferential {
  const normCurrent = currentHiveLabel.trim().toLowerCase();
  const cutoffMs = now.getTime() - 24 * 60 * 60 * 1000;

  const siblings = allHistory.filter((scan) => {
    const label = (scan.hive_label || "").trim().toLowerCase();
    if (!label || label === normCurrent) return false;
    const ts = new Date(scan.recorded_at).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) return false;
    if (apiaryId && (scan as any).apiary_id && (scan as any).apiary_id !== apiaryId) return false;
    return true;
  });

  if (siblings.length === 0) {
    return {
      siblingScans24h: 0,
      siblingAlertCount: 0,
      pattern: "insufficient_siblings",
      summary: "No sibling hives scanned in the last 24h for apiary-wide cross-checking.",
    };
  }

  const siblingAlerts = siblings.filter((s) =>
    ["Queenless", "Swarming", "Stressed"].includes(s.health_state || ""),
  );
  const currentIsAlert = ["Queenless", "Swarming", "Stressed"].includes(currentState);

  if (currentIsAlert && siblingAlerts.length >= 2 && siblingAlerts.length / siblings.length >= 0.5) {
    return {
      siblingScans24h: siblings.length,
      siblingAlertCount: siblingAlerts.length,
      pattern: "apiary_wide",
      summary: `Apiary-wide anomaly: ${siblingAlerts.length}/${siblings.length} sibling hives also showed acoustic alerts in the last 24h — suspect environmental stressor (heat, safari ants, robbing, wind, or nearby pesticide drift).`,
    };
  }

  if (currentIsAlert && siblingAlerts.length === 0) {
    return {
      siblingScans24h: siblings.length,
      siblingAlertCount: 0,
      pattern: "isolated_hive",
      summary: `Isolated colony event: ${siblings.length} sibling hive(s) scanned within 24h tested Healthy — issue is likely internal to ${currentHiveLabel}.`,
    };
  }

  return {
    siblingScans24h: siblings.length,
    siblingAlertCount: siblingAlerts.length,
    pattern: "isolated_hive",
    summary: `${siblings.length} sibling hive(s) scanned in the last 24h (${siblingAlerts.length} alert(s)).`,
  };
}

/**
 * Generates targeted 3-question field verification triage questions for the detected state.
 */
export function getFieldTriageQuestions(analysis: AnalysisResult): CebaTriageQuestion[] {
  if (analysis.health.inconclusive) {
    return [
      {
        id: "placement",
        question: "Was the phone held within ~10 cm of the hive entrance out of direct wind?",
        whyItMatters: "Wind and distance lower SNR below the 4 dB scientific gate.",
      },
      {
        id: "electrical",
        question: "Are there solar inverters, generators, or AC lines nearby?",
        whyItMatters: "50/60 Hz mains hum masks low-band wingbeat harmonics.",
      },
      {
        id: "duration",
        question: "Can you capture a steady 12–15 second clip during calm weather?",
        whyItMatters: "More 2-second STFT windows boost bee-weighted voting reliability.",
      },
    ];
  }

  if (analysis.health.state === "Swarming" || analysis.piping.detected) {
    return [
      {
        id: "swarm_cells",
        question: "Are there peanut-shaped queen/swarm cells along the bottom edges of brood combs?",
        whyItMatters: "Confirms active swarm preparation alongside queen piping.",
      },
      {
        id: "congestion",
        question: "Is the brood nest backfilled with nectar or are bees bearding heavily at the entrance?",
        whyItMatters: "Congestion triggers swarm departure within 24–72 hours.",
      },
      {
        id: "split_ready",
        question: "Do you have a spare brood box/nuc ready to perform a preemptive colony split?",
        whyItMatters: "Splitting preserves honey yield and prevents colony loss.",
      },
    ];
  }

  if (analysis.health.state === "Queenless") {
    return [
      {
        id: "eggs",
        question: "Do you see single day-old upright eggs in the center brood frames?",
        whyItMatters: "Presence of day-old eggs rules out queenlessness within the last 3 days.",
      },
      {
        id: "emergency_cells",
        question: "Are there emergency queen cells drawn on the middle face of worker comb?",
        whyItMatters: "Emergency cells + elevated OSBH 500/250 Hz roar confirm queen loss.",
      },
      {
        id: "roar_response",
        question: "When you tap the hive wall, does the buzz stay sustained/wailing instead of dying down in 2s?",
        whyItMatters: "Classic physical confirmation of the queenless acoustic roar.",
      },
    ];
  }

  if (analysis.health.state === "Stressed") {
    return [
      {
        id: "pests_robbing",
        question: "Are there signs of fighting at the entrance, safari ants, small hive beetles, or wax moths?",
        whyItMatters: "Acute broadband hissing/stress is frequently triggered by external intruders.",
      },
      {
        id: "heat_fanning",
        question: "Is ambient temperature above 31°C with bees lined up fanning at the entrance?",
        whyItMatters: "Separates healthy thermoregulation from acute colony distress.",
      },
      {
        id: "varroa_brood",
        question: "Have you run a 300-bee alcohol/sugar wash or checked brood cappings for pinholes?",
        whyItMatters: "Acoustics alone cannot diagnose Varroa, AFB, EFB, or Nosema — physical verification is required.",
      },
    ];
  }

  return [
    {
      id: "foraging",
      question: "Are returning foragers bringing steady pollen loads at the entrance?",
      whyItMatters: "Pollen intake confirms active brood rearing.",
    },
    {
      id: "space",
      question: "Are 70–80% of frames drawn and covered with bees?",
      whyItMatters: "Adding a super early prevents swarm pressure during Kenyan nectar flows.",
    },
    {
      id: "archive",
      question: "Have you verified this healthy scan to strengthen this hive's diurnal baseline?",
      whyItMatters: "Each verified scan sharpens future anomaly z-score detection.",
    },
  ];
}

/**
 * Builds the structured multi-modal prompt sent to Ceba AI (`streamBeeGpt`).
 */
export function buildCebaAcousticPrompt(
  packet: CebaAcousticContextPacket,
  triageAnswers?: Record<string, string>,
): string {
  const { analysis, drift, conditioning, runtime, recentInspections, crossHive } = packet;
  const probs = Object.entries(analysis.health.probabilities)
    .map(([k, v]) => `${k}: ${Math.round(v * 100)}%`)
    .join(", ");

  const inspectionLines =
    recentInspections.length > 0
      ? recentInspections
          .slice(0, 3)
          .map(
            (ins) =>
              `- ${ins.date}: health=${ins.health_status || "n/a"}, queen_seen=${ins.queen_seen ?? "unknown"}, eggs=${ins.eggs_seen ?? "unknown"}, queen_cells=${ins.queen_cells_seen ?? "unknown"}, varroa=${ins.varroa_mite_count ?? "n/a"}${ins.notes ? ` (${ins.notes.slice(0, 100)})` : ""}`,
          )
          .join("\n")
      : "- No prior physical inspections logged for this hive yet.";

  const triageSection =
    triageAnswers && Object.keys(triageAnswers).length > 0
      ? `\nBeekeeper Field Observations:\n${Object.entries(triageAnswers)
          .map(([k, v]) => `- ${k}: ${v}`)
          .join("\n")}`
      : "";

  const totalWindows = Math.max(1, analysis.health.windowsAnalyzed + analysis.health.windowsRejected);
  const beeCoveragePct = Math.round((analysis.health.windowsAnalyzed / totalWindows) * 100);

  return `You are Ceba AI, BeeYield's scientific apicultural specialist. Perform a rigorous, evidence-tiered interpretation of this Edge Acoustic Scan.

STRICT SCIENTIFIC RULES:
- Respect the acoustic engine's evidence tiers: queenlessness (OSBH 500/250 Hz ratio >= 0.60), queen piping (tooting/quacking overtone SED), defensive hissing, and per-hive longitudinal drift are peer-reviewed acoustic markers.
- NEVER claim to diagnose AFB, EFB, Nosemosis, Chalkbrood, or Varroa counts from sound alone — always specify physical brood inspection or 300-bee alcohol/sugar wash when stress is nonspecific.
- If the recording is Inconclusive or Poor quality, prioritize re-recording instructions over speculation.

ACOUSTIC TELEMETRY PACKET:
- Hive: ${packet.hiveLabel}${packet.apiaryName ? ` (Apiary: ${packet.apiaryName})` : ""}
- Engine: ${runtime.engine} (${runtime.version})${runtime.lohoBenchmark ? ` | Verified LOHO Macro-F1: ${(runtime.lohoBenchmark.macroF1 * 100).toFixed(1)}% (ECE: ${runtime.lohoBenchmark.ece10Bin.toFixed(3)})` : ""}
- Hive Context: type=${conditioning.hiveType || "Langstroth"}, subspecies=${conditioning.subspecies || "apis_mellifera_scutellata"}, mic=${conditioning.micPlacement || "entrance"}${typeof conditioning.ambientTempC === "number" ? `, ambient_temp=${conditioning.ambientTempC}°C` : ""}
- Predicted State: ${analysis.health.inconclusive ? "Inconclusive" : analysis.health.state} (${Math.round(analysis.health.confidence * 100)}% confidence)
- Class Probabilities: ${probs}
- Signal Quality: grade=${analysis.quality.qualityGrade}, SNR=${analysis.quality.snrDb} dB, clipping=${(analysis.quality.clippingRatio * 100).toFixed(1)}%, mains_hum=${analysis.quality.mainsHumDetected ? `${analysis.quality.mainsHumHz} Hz` : "none"}, bee_coverage=${beeCoveragePct}%
- Spectral & Pitch Biomarkers: fundamental f0=${analysis.aggregate.fundamentalHz} ± ${analysis.aggregate.fundamentalIqrHz} Hz, HNR=${analysis.aggregate.hnrDb} dB, centroid=${analysis.aggregate.spectralCentroid} Hz, flatness=${analysis.aggregate.spectralFlatness}, OSBH 500/250 Hz ratio=${analysis.osbh.ratio} (threshold 0.60)
- Sound Events: queen_piping=${analysis.piping.detected ? `${analysis.piping.tootingEvents} tooting / ${analysis.piping.quackingEvents} quacking` : "none"}, defensive_hissing=${analysis.hissing.detected ? `detected (${analysis.hissing.events} bursts)` : "none"}
- Longitudinal Diurnal Baseline: status=${drift.status}, drift_score=${drift.driftScore}σ (${drift.severity}), summary="${drift.summary}"
- Apiary Cross-Hive Differential: pattern=${crossHive.pattern}, summary="${crossHive.summary}"

RECENT PHYSICAL INSPECTIONS:
${inspectionLines}${triageSection}

Provide a concise, actionable Markdown response with these exact sections:
1. **Scientific Acoustic Verdict & Confidence Interpretation** (explain what the frequencies/OSBH/piping/drift actually mean in context of hive type, subspecies, and weather)
2. **Cross-Hive & Historical Correlation** (connect with recent inspections and sibling hives)
3. **Prioritized Field Actions (Next 24–48 Hours)** (numbered, practical steps for an East African / modern apiarist)
4. **Physical Verification Target** (what exact frame check confirms or refutes this acoustic reading)`;
}

/**
 * Deterministic, scientifically grounded offline Ceba AI acoustic briefing when
 * live LLM streaming is unavailable.
 */
export function buildDeterministicCebaAcousticBriefing(
  packet: CebaAcousticContextPacket,
): string {
  const { analysis, drift, conditioning, crossHive, recentInspections } = packet;
  const confPct = Math.round(analysis.health.confidence * 100);

  const totalWindows = Math.max(1, analysis.health.windowsAnalyzed + analysis.health.windowsRejected);
  const beeCoveragePct = Math.round((analysis.health.windowsAnalyzed / totalWindows) * 100);

  if (analysis.health.inconclusive) {
    return `### Ceba AI Acoustic Triage — Recording Inconclusive

#### 1. Signal Quality Assessment
* **Reason:** ${analysis.health.inconclusiveReason || "Insufficient bee-to-noise ratio for reliable classification."}
* **Measured Quality:** SNR **${analysis.quality.snrDb} dB** · Clipping **${(analysis.quality.clippingRatio * 100).toFixed(1)}%** · Bee-gate coverage **${beeCoveragePct}%**${analysis.quality.mainsHumDetected ? ` · **${analysis.quality.mainsHumHz} Hz mains hum detected**` : ""}.

#### 2. Recommended Re-Capture Protocol
1. Hold the microphone **~10 cm from the hive entrance** angled slightly downward to shield against wind.
2. Record **12–15 seconds** continuously while the Live Quality Coach shows **Good** green lock.
3. Step away from solar inverters or AC equipment if mains hum is flagged.`;
  }

  const stateHeadline =
    analysis.health.state === "Swarming"
      ? `Pre-Swarm Acoustic Alert (${confPct}% confidence)`
      : analysis.health.state === "Queenless"
        ? `Possible Queenless Acoustic Shift (${confPct}% confidence)`
        : analysis.health.state === "Stressed"
          ? `Colony Stress / Agitation Marker (${confPct}% confidence)`
          : `Healthy Active Colony Profile (${confPct}% confidence)`;

  const lastInsp = recentInspections[0];
  const inspText = lastInsp
    ? `Last logged inspection (${lastInsp.date}): health **${lastInsp.health_status || "recorded"}**, queen seen: **${lastInsp.queen_seen === true ? "Yes" : lastInsp.queen_seen === false ? "No" : "Not noted"}**.`
    : "No prior physical inspections are linked to this hive yet — verifying this scan will start your ground-truth history.";

  const actions =
    analysis.health.state === "Swarming" || analysis.piping.detected
      ? [
          "Inspect the bottom bars of brood frames within **24 hours** for capped swarm cells.",
          "Check brood nest congestion and prepare a **preemptive split / nuc** or add a drawn super immediately.",
          "Log the physical finding below so BeeYield learns your colony's exact pre-swarm frequency profile.",
        ]
      : analysis.health.state === "Queenless"
        ? [
            "Open the central brood frames and check for **single day-old upright eggs** (rules out recent queen loss).",
            "Look for **emergency queen cells** on the face of worker comb and verify whether the colony roars persistently when tapped.",
            "If confirmed queenless, introduce a mated queen or transfer a frame of young open brood from a strong donor hive.",
          ]
        : analysis.health.state === "Stressed"
          ? [
              "Check the hive entrance and stand legs for **safari ants, robbing bees, small hive beetles, or physical disturbance**.",
              typeof conditioning.ambientTempC === "number" && conditioning.ambientTempC >= 31
                ? `Ambient temperature is **${conditioning.ambientTempC}°C** — verify shade and water supply to distinguish heat-fanning from colony distress.`
                : "Perform a **physical brood comb check and 300-bee alcohol/sugar wash** (acoustics alone cannot diagnose Varroa, AFB, EFB, or Nosema).",
              "Re-scan after dusk or early morning to compare against this hive's calm diurnal baseline.",
            ]
          : [
              "Colony buzz and harmonicity sit within normal active range — no emergency opening needed.",
              "Archive and verify this scan to lock in **diurnal baseline tracking** for early drift alerts.",
              "Continue standard 7–14 day supering and nectar-flow monitoring.",
            ];

  return `### Ceba AI Acoustic Briefing — ${stateHeadline}

#### 1. Scientific Acoustic Biomarkers
* **Fundamental Wingbeat ($f_0$):** **${analysis.aggregate.fundamentalHz} ± ${analysis.aggregate.fundamentalIqrHz} Hz** (HNR **${analysis.aggregate.hnrDb} dB**, Centroid **${analysis.aggregate.spectralCentroid} Hz**).
* **OSBH Queen-Missing Ratio (500/250 Hz):** **${analysis.osbh.ratio}** (validated alert threshold ≥ 0.60).
* **Acoustic Events:** ${analysis.piping.detected ? `**Queen piping detected** (${analysis.piping.tootingEvents} tooting, ${analysis.piping.quackingEvents} quacking)` : "No queen piping pulses"} · ${analysis.hissing.detected ? `**Defensive hissing detected** (${analysis.hissing.events} bursts)` : "No defensive hissing"}.
* **Domain Context:** ${conditioning.hiveType || "Langstroth"} · ${conditioning.subspecies || "apis_mellifera_scutellata"} · Mic: ${conditioning.micPlacement || "entrance"}.

#### 2. Longitudinal Drift & Cross-Hive Correlation
* **Per-Hive Diurnal Baseline:** ${drift.summary}
* **Apiary Cross-Hive Differential:** ${crossHive.summary}
* **Inspection History:** ${inspText}

#### 3. Prioritized Field Actions (Next 24–48 Hours)
${actions.map((a, i) => `${i + 1}. ${a}`).join("\n")}

> *Evidence Boundary:* Validated acoustic markers screen queenlessness, piping, hissing, and longitudinal drift. Pathogen or Varroa confirmation always requires physical brood and mite inspection.`;
}
