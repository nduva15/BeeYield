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

export type CebaBeeSoundReport = {
  hive_label?: string;
  apiary_name?: string;
  dominant_hz: number;
  fundamental_iqr_hz: number;
  hnr_db: number;
  spectral_centroid_hz: number;
  osbh_ratio: number;
  predicted_state: string;
  confidence: number;
  inconclusive: boolean;
  inconclusive_reason?: string | null;
  queenless_prob: number;
  swarm_prob: number;
  stressed_prob: number;
  healthy_prob: number;
  piping_detected: boolean;
  piping_tooting_events: number;
  piping_quacking_events: number;
  hissing_detected: boolean;
  hissing_events: number;
  snr_db: number;
  clipping_ratio: number;
  quality_grade: string;
  mains_hum_hz: number | null;
  bee_coverage_pct: number;
  epistemic_tier: "A" | "B" | "C";
  cross_apiary_uncertainty: "medium" | "high";
  model_disclosure: string;
  requires_physical_confirmation: true;
  summary_text: string;
};

/**
 * Normalizes a client-side BeeSound DSP `AnalysisResult` into the structured
 * `telemetryContext.beeSoundReport` payload (PRD v3 MultimodalFactSchema).
 */
export function buildCebaAcousticSummary(
  analysis: AnalysisResult,
  options?: {
    hiveLabel?: string;
    apiaryName?: string;
    ambientTempC?: number | null;
    modelDisclosure?: string;
  },
): CebaBeeSoundReport {
  const totalWindows = Math.max(1, analysis.health.windowsAnalyzed + analysis.health.windowsRejected);
  const beeCoveragePct = Math.round((analysis.health.windowsAnalyzed / totalWindows) * 100);
  const probs = analysis.health.probabilities || {};
  const queenlessProb = Number((probs.Queenless ?? 0).toFixed(3));
  const swarmProb = Number((probs.Swarming ?? 0).toFixed(3));
  const stressedProb = Number((probs.Stressed ?? 0).toFixed(3));
  const healthyProb = Number((probs.Healthy ?? 0).toFixed(3));

  const state = analysis.health.inconclusive ? "Inconclusive" : analysis.health.state;
  const epistemicTier: "A" | "B" | "C" = analysis.health.inconclusive
    ? "B"
    : state === "Queenless" || state === "Swarming" || analysis.piping.detected || analysis.hissing.detected
      ? "A"
      : "B";
  const crossApiaryUncertainty: "medium" | "high" =
    analysis.health.inconclusive || analysis.quality.snrDb < 6 ? "high" : "medium";
  const modelDisclosure =
    options?.modelDisclosure ||
    "corpus-calibrated Gaussian MFCC (unbenchmarked screening; cross-apiary domain shift applies — confirm physically before re-queening or splitting)";

  const summaryText = [
    `[BeeSound Acoustic Screening${options?.hiveLabel ? ` — ${options.hiveLabel}` : ""}]`,
    `State: ${state} (${Math.round(analysis.health.confidence * 100)}% calibrated score; Tier ${epistemicTier})`,
    `Probs: Healthy ${Math.round(healthyProb * 100)}%, Queenless ${Math.round(queenlessProb * 100)}%, Swarming ${Math.round(swarmProb * 100)}%, Stressed ${Math.round(stressedProb * 100)}%`,
    `DSP: f0=${analysis.aggregate.fundamentalHz}±${analysis.aggregate.fundamentalIqrHz} Hz, HNR=${analysis.aggregate.hnrDb} dB, OSBH 500/250Hz=${analysis.osbh.ratio}, SNR=${analysis.quality.snrDb} dB (${analysis.quality.qualityGrade}), clipping=${(analysis.quality.clippingRatio * 100).toFixed(1)}%, bee_coverage=${beeCoveragePct}%`,
    `Events: piping=${analysis.piping.detected ? `${analysis.piping.tootingEvents}T/${analysis.piping.quackingEvents}Q` : "none"}, hissing=${analysis.hissing.detected ? `${analysis.hissing.events} bursts` : "none"}`,
    `Disclosure: ${modelDisclosure}. Acoustics alone cannot diagnose Varroa, AFB, EFB, or Nosema.`,
  ].join(" | ");

  return {
    hive_label: options?.hiveLabel,
    apiary_name: options?.apiaryName,
    dominant_hz: analysis.aggregate.fundamentalHz,
    fundamental_iqr_hz: analysis.aggregate.fundamentalIqrHz,
    hnr_db: analysis.aggregate.hnrDb,
    spectral_centroid_hz: analysis.aggregate.spectralCentroid,
    osbh_ratio: analysis.osbh.ratio,
    predicted_state: state,
    confidence: Number(analysis.health.confidence.toFixed(3)),
    inconclusive: Boolean(analysis.health.inconclusive),
    inconclusive_reason: analysis.health.inconclusiveReason || null,
    queenless_prob: queenlessProb,
    swarm_prob: swarmProb,
    stressed_prob: stressedProb,
    healthy_prob: healthyProb,
    piping_detected: Boolean(analysis.piping.detected),
    piping_tooting_events: analysis.piping.tootingEvents,
    piping_quacking_events: analysis.piping.quackingEvents,
    hissing_detected: Boolean(analysis.hissing.detected),
    hissing_events: analysis.hissing.events,
    snr_db: analysis.quality.snrDb,
    clipping_ratio: Number(analysis.quality.clippingRatio.toFixed(4)),
    quality_grade: analysis.quality.qualityGrade,
    mains_hum_hz: analysis.quality.mainsHumDetected ? analysis.quality.mainsHumHz : null,
    bee_coverage_pct: beeCoveragePct,
    epistemic_tier: epistemicTier,
    cross_apiary_uncertainty: crossApiaryUncertainty,
    model_disclosure: modelDisclosure,
    requires_physical_confirmation: true,
    summary_text: summaryText,
  };
}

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

  return `You are Ceba AI, BeeYield's peer-reviewed apicultural bioacoustics specialist. Produce a rigorous, evidence-graded scientific interpretation of this Edge Acoustic Scan.

STRICT SCIENTIFIC & EPISTEMIC RULES:
1. Evidence Tiers — explicitly distinguish:
   - **Tier A (Validated Acoustic Biomarkers)**: Queenlessness roar (OSBH 500/250 Hz ratio >= 0.60; Terenzi et al. 2020; Nolasco et al. 2019), Queen Piping (tooting 320–550 Hz & quacking 200–355 Hz overtone SED; Michelsen et al. 1986; Ferrari et al. 2008), Defensive Hissing (broadband 1.5–8 kHz low-HNR bursts), and Per-Hive Longitudinal Diurnal Drift (>=2.0σ z-score).
   - **Tier B (Physiological & Environmental Confounders)**: Midday thermoregulation fanning (>=31°C ambient), *Apis mellifera scutellata* natural +25–35 Hz wingbeat shift vs. European corpora (Hepburn & Radloff 1998), Kenyan Top-Bar / Log Hive cavity damping, wind rumble (<100 Hz), and 50/60 Hz inverter hum.
   - **Tier C (Requires Physical Confirmation)**: NEVER claim to diagnose AFB, EFB, Varroa load, Nosemosis, or Chalkbrood from sound alone — always prescribe the exact physical brood check or COLOSS BEEBOOK 300-bee alcohol/sugar wash (>=2–3% phoretic threshold).
2. If the recording is Inconclusive or Poor quality, abstain from colony diagnosis and provide exact acoustic re-capture steps.
3. Respect East African / Kenyan honey-flow safety: NEVER recommend synthetic acaricides while honey supers are on.

ACOUSTIC TELEMETRY PACKET:
- Hive: ${packet.hiveLabel}${packet.apiaryName ? ` (Apiary: ${packet.apiaryName})` : ""}
- Engine: ${runtime.engine} (${runtime.version})${runtime.lohoBenchmark ? ` | Verified Hive-Disjoint LOHO Macro-F1: ${(runtime.lohoBenchmark.macroF1 * 100).toFixed(1)}%, PR-AUC: ${(runtime.lohoBenchmark.macroPrAuc * 100).toFixed(1)}%, Calibration ECE: ${runtime.lohoBenchmark.ece10Bin.toFixed(3)} (${runtime.lohoBenchmark.windowCount.toLocaleString()} clips across ${runtime.lohoBenchmark.hiveCount} hives)` : " | Screening Disclosure: corpus-calibrated Gaussian MFCC (unbenchmarked; never quote unverified accuracy/F1 percentages)"}${runtime.beeGateBenchmark ? ` | TBON Bee Gate PR-AUC: ${(runtime.beeGateBenchmark.lohoPrAuc * 100).toFixed(1)}%` : ""}
- Cross-Apiary Uncertainty: Even validated hive-audio models exhibit domain shift across unseen apiaries, hive geometries, and ambient noise — ALWAYS require physical frame/egg/queen-cell confirmation before any re-queening or split directive.
- Hive Context: type=${conditioning.hiveType || "Langstroth"}, subspecies=${conditioning.subspecies || "apis_mellifera_scutellata"}, mic=${conditioning.micPlacement || "entrance"}${typeof conditioning.ambientTempC === "number" ? `, ambient_temp=${conditioning.ambientTempC}°C` : ""}
- Predicted State: ${analysis.health.inconclusive ? "Inconclusive" : analysis.health.state} (${Math.round(analysis.health.confidence * 100)}% calibrated confidence)
- Class Probabilities: ${probs}
- Signal Quality: grade=${analysis.quality.qualityGrade}, SNR=${analysis.quality.snrDb} dB, clipping=${(analysis.quality.clippingRatio * 100).toFixed(1)}%, mains_hum=${analysis.quality.mainsHumDetected ? `${analysis.quality.mainsHumHz} Hz` : "none"}, bee_coverage=${beeCoveragePct}%
- Spectral & Pitch Biomarkers: fundamental f0=${analysis.aggregate.fundamentalHz} ± ${analysis.aggregate.fundamentalIqrHz} Hz, HNR=${analysis.aggregate.hnrDb} dB, centroid=${analysis.aggregate.spectralCentroid} Hz, flatness=${analysis.aggregate.spectralFlatness}, OSBH 500/250 Hz ratio=${analysis.osbh.ratio} (threshold >= 0.60)
- Sound Events: queen_piping=${analysis.piping.detected ? `${analysis.piping.tootingEvents} tooting / ${analysis.piping.quackingEvents} quacking` : "none"}, defensive_hissing=${analysis.hissing.detected ? `detected (${analysis.hissing.events} bursts)` : "none"}
- Longitudinal Diurnal Baseline: status=${drift.status}, drift_score=${drift.driftScore}σ (${drift.severity}), summary="${drift.summary}"
- Apiary Cross-Hive Differential: pattern=${crossHive.pattern}, summary="${crossHive.summary}"

RECENT PHYSICAL INSPECTIONS:
${inspectionLines}${triageSection}

Provide a structured, publication-grade Markdown field report with these EXACT sections:
1. **Scientific Verdict & Calibrated Confidence** (state Primary Hypothesis, Evidence Tier A/B/C, and any plausible confounders like heat fanning or hive acoustics)
2. **Quantitative Acoustic Biomarker Table** (Markdown table: Biomarker | Measured Value | Reference Range / Threshold | Clinical Meaning)
3. **Differential Diagnosis & Cross-Hive Correlation** (compare top 2–3 biological explanations against inspection history and sibling hives)
4. **Prioritized Field Intervention Protocol (Immediate → 24h → 72h)** (concrete, honey-flow-safe IPM steps tailored to East African beekeeping)
5. **Physical Verification Checklist** (exact comb/brood/mite observations that confirm or rule out this acoustic reading)
6. **Peer-Reviewed Scientific Basis** (cite 2–4 relevant studies: e.g., Michelsen et al. 1986; Ferrari et al. 2008; Nolasco et al. 2019; Terenzi et al. 2020; Hepburn & Radloff 1998; COLOSS BEEBOOK 2013)`;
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

  const osbhStatus = analysis.osbh.ratio >= 0.6 ? "Elevated (≥ 0.60 alert)" : "Normal (< 0.60)";
  const f0Status =
    analysis.aggregate.fundamentalHz >= 180 && analysis.aggregate.fundamentalHz <= 285
      ? "Normal A. mellifera brood buzz"
      : analysis.aggregate.fundamentalHz > 285
        ? "Elevated wingbeat / piping shift"
        : "Low-frequency fanning / resonance";
  const hnrStatus =
    analysis.aggregate.hnrDb >= 6
      ? "Clear harmonic colony hum"
      : "Broadband / noisy spectrum";
  const engineProvenance = packet.runtime.lohoBenchmark
    ? `${packet.runtime.engine} \`${packet.runtime.version}\` (Hive-disjoint LOHO ECE **${packet.runtime.lohoBenchmark.ece10Bin.toFixed(3)}**, PR-AUC **${(packet.runtime.lohoBenchmark.macroPrAuc * 100).toFixed(1)}%**)`
    : `${packet.runtime.engine} \`${packet.runtime.version}\` *(corpus-calibrated Gaussian MFCC screening — not independently benchmarked)*`;

  const differential =
    analysis.health.state === "Swarming" || analysis.piping.detected
      ? [
          "**Primary (Tier A):** Pre-swarming / virgin-queen emergence preparation (elevated 300–550 Hz band energy and/or piping overtones).",
          "**Differential (Tier B):** Supersedure requeening transition or peak midday brood-nest congestion.",
        ]
      : analysis.health.state === "Queenless"
        ? [
            "**Primary (Tier A):** Queen absence / failing queen acoustic shift (elevated OSBH 500/250 Hz warble ratio).",
            "**Differential (Tier B):** Temporary post-inspection disturbance or young virgin queen not yet laying.",
          ]
        : analysis.health.state === "Stressed"
          ? [
              "**Primary (Tier A/B):** Acute colony agitation (predator/ant raid, robbing, or hive-box disturbance).",
              typeof conditioning.ambientTempC === "number" && conditioning.ambientTempC >= 31
                ? `**Confounder (Tier B):** Midday heatwave thermoregulation fanning (${conditioning.ambientTempC}°C ambient).`
                : "**Differential (Tier C — physical check required):** High *Varroa destructor* load (≥2–3%) or brood pathogen stress.",
            ]
          : [
              "**Primary (Tier A):** Stable queenright brood-rearing homeostasis with normal harmonic buzz.",
              "**Note (Tier C):** Healthy acoustics do not exclude sub-clinical Varroa or early brood disease — maintain routine 14-day comb checks.",
            ];

  const verifyChecklist =
    analysis.health.state === "Swarming" || analysis.piping.detected
      ? "Inspect bottom bars of central brood frames for **capped peanut-shaped swarm cells** and check whether >80% of brood comb is backfilled with nectar."
      : analysis.health.state === "Queenless"
        ? "Check central brood frames for **single upright day-old eggs** (presence rules out queenlessness within 72h) and look for **emergency queen cells** drawn on worker comb face."
        : analysis.health.state === "Stressed"
          ? "Check stand legs/entrance for **safari ants (siafu), robbing, or SHB**, then run a **COLOSS BEEBOOK 300-bee alcohol/sugar-roll mite wash** (action threshold ≥2–3% phoretic mites)."
          : "Verify steady pollen intake at entrance and archive this scan to tighten this hive's **diurnal baseline z-score**.";

  return `### Ceba AI Scientific Acoustic Report — ${stateHeadline}

* **Engine & Calibration Provenance:** ${engineProvenance}
* **Domain Context:** ${conditioning.hiveType || "Langstroth"} · *${conditioning.subspecies || "apis_mellifera_scutellata"}* · Mic: ${conditioning.micPlacement || "entrance"}${typeof conditioning.ambientTempC === "number" ? ` · Ambient: ${conditioning.ambientTempC}°C` : ""}

#### 1. Quantitative Acoustic Biomarker Table
| Biomarker | Measured | Reference / Threshold | Interpretation |
|---|---|---|---|
| Fundamental Wingbeat ($f_0$) | **${analysis.aggregate.fundamentalHz} ± ${analysis.aggregate.fundamentalIqrHz} Hz** | 180–285 Hz (*A. m. scutellata*) | ${f0Status} |
| Harmonic-to-Noise Ratio (HNR) | **${analysis.aggregate.hnrDb} dB** | ≥ 6.0 dB | ${hnrStatus} |
| OSBH 500/250 Hz Ratio | **${analysis.osbh.ratio}** | < 0.60 normal / ≥ 0.60 alert | ${osbhStatus} |
| Queen Piping (Toot / Quack) | **${analysis.piping.detected ? `${analysis.piping.tootingEvents}T / ${analysis.piping.quackingEvents}Q` : "None"}** | 320–550 Hz / 200–355 Hz | ${analysis.piping.detected ? "Active piping pulse" : "Absent"} |
| Defensive Hissing | **${analysis.hissing.detected ? `${analysis.hissing.events} bursts` : "None"}** | 1.5–8 kHz broadband | ${analysis.hissing.detected ? "Acute disturbance" : "Calm"} |
| Signal Quality / Bee Gate | **${analysis.quality.qualityGrade}** (SNR ${analysis.quality.snrDb} dB) | SNR ≥ 4 dB · Bee ≥ 45% | ${beeCoveragePct}% bee-gated windows |

#### 2. Differential Diagnosis & Cross-Hive Correlation
${differential.map((d) => `* ${d}`).join("\n")}
* **Per-Hive Diurnal Baseline:** ${drift.summary}
* **Apiary Cross-Hive Differential:** ${crossHive.summary}
* **Inspection History:** ${inspText}

#### 3. Prioritized Field Intervention Protocol (24–72 Hours)
${actions.map((a, i) => `${i + 1}. ${a}`).join("\n")}

#### 4. Physical Verification Target
* ${verifyChecklist}

#### 5. Peer-Reviewed Scientific Basis
* *Michelsen et al. (1986)* — Queen piping harmonic structure (tooting/quacking) in *Apis mellifera*.
* *Ferrari et al. (2008, Comput. Electron. Agric.)* — Acoustic frequency shifts preceding swarming.
* *Nolasco et al. (2019, IEEE/ACM TASLP — NU-Hive)* & *Terenzi et al. (2020, Ecol. Inform. — OSBH)* — Queen-absence spectral ratio validation.
* *Hepburn & Radloff (1998)* — *Apis mellifera scutellata* wingbeat & swarming ecology; *Dietemann et al. (2013, COLOSS BEEBOOK)* — Physical brood & Varroa verification standards.

> *Evidence & Cross-Apiary Uncertainty Boundary:* Acoustic screening is subject to cross-apiary domain shift (ambient noise, hive construction, subspecies). Always verify physically (day-old eggs, queen cells, brood pattern, or 300-bee wash) before re-queening, splitting, or treating for Varroa/brood pathogens.`;
}
