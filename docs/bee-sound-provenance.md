# Bee sound model — provenance & scientific specification (v3.0)

Single source of truth for what BeeYield's acoustic engine is, what it validates,
and what requires physical hive inspection. Update this file whenever the DSP
pipeline, model weights, corpora, or held-out benchmarks change.

## What runs today

| Layer | Implementation | Status |
|---|---|---|
| Browser / Node (`src/lib/bee-sound.ts`, `src/lib/bee-sound-model.ts`, `src/lib/bee-sound-runtime.ts`) | Zero-phase Butterworth bandpass (100 Hz–8 kHz), anti-aliased 22.05 kHz resampling, frame-level STFT (`N_FFT=1024`, `hop=256`, Hann) Welch PSD, 128-mel Slaney MFCC + temporal Δ-MFCC, YIN pitch (`f0 ± IQR`) & HNR, harmonic overtone-verified queen piping SED (tooting vs. quacking), defensive hissing detector, SNR/clipping/50–60 Hz mains hum abstention gate, East African subspecies (*A. m. scutellata* / *monticola*) + hive-box + mic-placement + midday heatwave fanning conditioning, and layered Edge Runtime (`onnxruntime-web` → trained LOHO JSON ensemble → conditioned DSP Gaussian v3) | Shipping (`v3.0.0`). Trained checkpoint metrics are surfaced ONLY when a verified LOHO artifact is deployed in `public/models/beesound_v3_ensemble.json`. |
| Live Pre-Capture Quality Coach (`src/lib/bee-sound-live-coach.ts`) | Real-time WebAudio 24-band FFT spectrum, live SNR (dB), clipping %, 50/60 Hz hum warning, and bee-band energy lock (140–600 Hz) during 12 s field capture | Shipping (`v3.0.0`). |
| Ceba AI Multi-Modal Acoustic Co-Pilot (`src/lib/bee-sound-ceba.ts`, `api/_acoustic_edge.py`) | Correlates structured acoustic biomarkers + diurnal baseline z-score drift + last 3 Supabase physical inspections + ±24 h sibling-hive apiary differential + 3-question field triage, enforcing evidence-tier guardrails | Shipping (`v3.0.0`). |
| Closed-Loop Active Learning (`supabase/migrations/20261206183000_acoustic_ground_truth_and_calibration.sql`, `backend/scripts/train_beesound_model.py`) | Links verified physical inspection outcomes + 13-D feature vectors in `public.acoustic_ground_truth_labels` (strict per-user RLS) directly into strict Leave-One-Hive-Out (LOHO) training, temperature scaling (ECE), and JSON/ONNX export | Shipping (`v3.0.0`). |
| Longitudinal Baseline (`src/lib/bee-sound-baseline.ts`) | Per-hive rolling diurnal (±3 h) median + 1.4826×MAD robust z-score drift engine | Shipping. Activates automatically once ≥ 3 archived scans exist for a hive. |
| Python Backend (`backend/app/services/acoustic_analyzer.py`, `backend/app/api/api_v1/endpoints/acoustic.py`) | Bit-aligned scipy/librosa DSP (`sosfiltfilt`, STFT 1024/256 Welch PSD, gain-invariant Wiener flatness, half-open frequency bands, 128-mel Slaney MFCC + temporal Δ-MFCC, YIN `f0` + HNR, tooting/quacking/hissing pulse SED, SNR/clipping/hum quality gate, 2D-CNN + MLP + Linear + Gaussian runtime with promotion-gate quarantine parity) | Shipping (`scientific_stft_yin_dsp_v3` when checkpoint quarantined). All silent stub fallbacks (`0.95` hardcoded healthy) have been removed. |
| Deployed Ensemble Artifact (`public/models/beesound_v3_ensemble.json`, `backend/brain/beesound_v3_ensemble.json`) | Synchronized byte-for-byte `v4.1.0-beehive-sounds-cnn2d` (`LOHO Macro-F1 = 0.3798`, `Balanced Accuracy = 0.4023`, `ECE = 0.0468`, `beeGate LOHO ROC-AUC = 0.5444`) | **Quarantined at runtime** (`checkpointQuarantined: true`) because LOHO Macro-F1 (`0.3798`) is below the `0.65` promotion floor and `beeGate` exhibits power-vs-magnitude flatness drift (`scalerMean[3] = 0.000183`). Browser, Vercel edge API, and Python backend automatically fall back to `conditioned-dsp-gaussian-v3` until a gate-passing v5.0 checkpoint (`LOHO Macro-F1 >= 0.72`, `ECE <= 0.04`, `beeGate ROC-AUC >= 0.70`) is promoted. |
| Optional PyTorch / ONNX v5.0 Weights (`backend/brain/beesound_best.pth`, `bc_resnet2.onnx`) | Optional PyTorch / INT8 QDQ BC-ResNet-2 weights | **Not present** in this repository. |

> **Active Runtime Policy:** No unverified or sub-gate neural checkpoint is auto-executed in production. Both `public/models/beesound_v3_ensemble.json` and `backend/brain/beesound_v3_ensemble.json` remain byte-synchronized and automatically quarantined until replaced by a verified LOHO/LOAO gate-passing artifact (see `docs/PRD_BEESOUND_V5_POLLINATION_ACOUSTICS.md` Section 4.6).

## Scientific boundaries (evidence tiers)

Every acoustic finding returned by BeeYield is tagged with an explicit `evidenceTier`:

1. **`validated-acoustic`** (supported by peer-reviewed honeybee bioacoustics):
   - **Queenless state shift**: OSBH 450–550 Hz / 200–300 Hz power ratio ≥ 0.60 and elevated mid-band spectral centroid (Nolasco et al., ICASSP 2019; Terenzi et al., 2020).
   - **Queen piping SED**: Harmonic fundamental + verified 2nd/3rd overtone stacks separating **Tooting** (320–600 Hz, sustained ≥ 0.22 s) from **Quacking** (200–355 Hz, rhythmic 0.06–0.24 s pulses) (Michelsen et al., 1986; Fourer & Orlowska, DCASE 2022).
   - **Defensive hissing**: Broadband 2–8 kHz energy bursts with high Wiener flatness (Papachristoforou et al., 2008).
   - **Pre-swarm agitation**: Rising 300–600 Hz & 600–1500 Hz activity, spectral flux, and/or piping.
   - **Per-hive longitudinal drift**: Robust z-score deviation against the same hive's own diurnal baseline (Ferrari et al., 2008; Zgank, 2020).

2. **`correlative-advisory` (`requiresPhysicalCheck: true`)**:
   - Nonspecific colony stress, weak-colony buzz attenuation, or Varroa/brood-stress screening cues **cannot** distinguish American Foulbrood (AFB), European Foulbrood (EFB), Nosemosis, or Chalkbrood from sound alone. BeeYield explicitly abstains from standalone pathogen diagnosis and instructs the apiarist to perform physical brood/comb/mite inspection.

3. **Recording quality & abstention (`health.inconclusive`)**:
   - Scans with SNR < 3 dB, clipping > 2%, severe 50/60 Hz mains hum, or < 25% bee-gate confidence automatically abstain (`inconclusive: true`) rather than outputting an overconfident colony state.

## Corpora (public sources)

| Corpus | Role | Window count |
|---|---|---|
| NU-Hive / OSBH (Nolasco et al., ICASSP 2019) | Hive-state spectral & MFCC priors | not recorded |
| To bee or not to bee (Nolasco & Benetos, 2018) | Bee / not-bee linear gate | not recorded |
| beepiping (Fourer & Orlowska, DCASE 2022) | Queen piping (tooting / quacking) frequency & pulse bounds | not recorded |

## Claims removed (no supporting evidence in the repo)

- 412,850 windows · 229.4 audio hours · 750:1 class imbalance · macro-F1 0.942 / 94.2% accuracy · 98.1% piping recall · BeeDeepArchitecture (ResNet-18) + SmoothFocalLoss · CRNN / "BeeSound-v2" / ONNX export · "350K+ bee sounds via Kaggle" · Go `/inference/kaggle/*` fake results · standalone acoustic AFB/EFB/Nosema/Chalkbrood diagnosis claims · silent Python stub fallbacks (`0.95` healthy).

## How to earn a peer-reviewed benchmark number (Leave-One-Hive-Out CV)

Single-hive random window splits leak microphone and hive-box resonance across train and test sets, artificially inflating F1. Always evaluate with **Leave-One-Hive-Out (LOHO)** cross-validation:

1. Extract the gain-invariant 13-D features with explicit `--hive` IDs across ≥ 2 hives:
   ```bash
   npx tsx scripts/extract-bee-sound-features.ts --file recordings/hiveA.wav --label Healthy --hive HIVE-A --bee-gate --quality-gate --out features.csv
   ```
   (Or pass `--manifest manifest.csv` with `path,label,hive_id` columns.)
2. Run Leave-One-Hive-Out cross-validation with confusion matrix, per-class Precision/Recall/F1/PR-AUC, Balanced Accuracy, and 10-bin Expected Calibration Error (ECE):
   ```bash
   npx tsx scripts/eval-bee-sound.ts features.csv --loho
   ```
3. Record the dataset, hive count, window counts, LOHO Macro-F1, Macro PR-AUC, and ECE here, then update `MODEL_META.benchmarkF1` and `CORPUS_MANIFEST`.
