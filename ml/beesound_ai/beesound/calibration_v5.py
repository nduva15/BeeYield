"""
BeeSound v5.0 Calibration & Deterministic Validation Suite (PRD-04 / R1)
========================================================================
Pure-NumPy deterministic benchmark and temperature-scaling calibration verifier
across reproducible synthetic bioacoustic fixtures covering both:
  - Track A (In-Hive): healthy hum, prime swarm 550 Hz, queen tooting/quacking,
    Varroa 122-396 Hz advisory band, entrance hornet 100 Hz hover, and hard
    negatives (wind noise, 3.5-7.5 kHz cicada chorus).
  - Track B (Field/Orchard PAM): 220 Hz flight buzz, 340 Hz floral sonication,
    and hard negatives (wind noise, cicada chorus).

Evaluates:
  - Track A continuous probabilities via `EdgeSoundPipelineV5.process_window`
  - 10-bin Expected Calibration Error (`ece_10bin <= 0.04`), Brier score, and
    temperature-scaling optimization on logits
  - Environmental quality gate False Alarm Rate (`FAR <= 0.03`) and `0.005x`
    gain-invariance via `evaluate_acoustic_quality`
  - Discrete state accuracy mapping via `classify_bioacoustic_state`
  - Track B 1-s Pollination PAM precision (`>= 0.90`) via
    `analyze_orchard_pollination_pam`
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

from .pipeline_v5 import (
    AcousticConfig,
    CircadianAcousticBaseline,
    EdgeSoundPipelineV5,
    SoundAnalysisResult,
    classify_bioacoustic_state,
    compute_stft_magnitude,
    evaluate_acoustic_quality,
)
from .pollination_pam import PollinationPamConfig, analyze_orchard_pollination_pam

REQUIRED_FIXTURE_NAMES: Tuple[str, ...] = (
    "healthy_hum",
    "prime_swarm_550hz",
    "queen_tooting_quacking",
    "varroa_122_396hz",
    "hornet_hover_100hz",
    "wind_noise",
    "cicada_3500_7500hz",
    "orchard_flight_buzz_220hz",
    "floral_sonication_340hz",
)


@dataclass(frozen=True)
class AcousticBenchmarkFixture:
    name: str
    waveform: np.ndarray
    sample_rate: int
    track: str  # "track_a" | "track_b" | "hard_negative"
    expected_bioacoustic_state: str
    expected_quality_pass: bool
    expected_active_event: bool  # True if an acute Track A alert probability should be high
    expected_track_b_buzz: bool
    expected_track_b_sonication: bool
    target_prob_field: Optional[str] = None
    mic_placement: str = "entrance"


def _sigmoid(x: float) -> float:
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    z = math.exp(x)
    return z / (1.0 + z)


def _logit(p: float, eps: float = 1e-6) -> float:
    clipped = min(max(float(p), eps), 1.0 - eps)
    return math.log(clipped / (1.0 - clipped))


def _make_harmonic_signal(
    t: np.ndarray,
    f0_hz: float,
    amp: float,
    h2_ratio: float = 0.40,
    h3_ratio: float = 0.15,
) -> np.ndarray:
    return (
        amp * np.sin(2.0 * math.pi * f0_hz * t)
        + (amp * h2_ratio) * np.sin(2.0 * math.pi * 2.0 * f0_hz * t)
        + (amp * h3_ratio) * np.sin(2.0 * math.pi * 3.0 * f0_hz * t)
    )


def generate_r1_acoustic_fixtures(
    *,
    sample_rate: int = 16000,
    duration_s: float = 6.0,
    seed: int = 2026,
) -> Dict[str, AcousticBenchmarkFixture]:
    """Generate deterministic reproducible synthetic fixtures for Track A, Track B, and hard negatives."""
    rng = np.random.default_rng(seed)
    n = int(round(sample_rate * duration_s))
    t = np.arange(n, dtype=np.float64) / float(sample_rate)

    # 1. Healthy steady brood hum (~190 Hz fundamental + gentle broadband hive floor)
    healthy = (
        0.24 * np.sin(2.0 * math.pi * 190.0 * t)
        + 0.035 * rng.normal(size=n)
    )

    # 2. Prime swarm 550 Hz surge (Ferrari et al. 500-600 Hz) + broadening
    prime_swarm = (
        0.10 * np.sin(2.0 * math.pi * 195.0 * t)
        + 0.36 * np.sin(2.0 * math.pi * 550.0 * t)
        + 0.14 * np.sin(2.0 * math.pi * 300.0 * t)
        + 0.005 * rng.normal(size=n)
    )

    # 3. Queen tooting (440 Hz pulses 0.7-1.1s) & quacking (280 Hz pulses 0.15s)
    piping = 0.12 * np.sin(2.0 * math.pi * 195.0 * t) + 0.004 * rng.normal(size=n)
    for start_s in (0.4, 2.0, 3.6):
        mask = (t >= start_s) & (t < start_s + 0.9)
        piping[mask] += 0.30 * np.sin(2.0 * math.pi * 440.0 * t[mask])
    for start_s in (1.5, 3.1, 4.7, 5.1, 5.5):
        mask = (t >= start_s) & (t < start_s + 0.14)
        piping[mask] += 0.26 * np.sin(2.0 * math.pi * 280.0 * t[mask])

    # 4. Varroa 122-396 Hz correlative advisory signature (strong concentration in 122-396 Hz + dynamic modulation)
    varroa_mod = np.maximum(0.15, 0.55 + 0.45 * np.sin(2.0 * math.pi * 11.0 * t))
    varroa_sig = (
        varroa_mod
        * (
            0.22 * np.sin(2.0 * math.pi * 145.0 * t)
            + 0.20 * np.sin(2.0 * math.pi * 175.0 * t)
            + 0.14 * np.sin(2.0 * math.pi * 195.0 * t)
        )
        + 0.032 * rng.normal(size=n)
    )

    # 5. Entrance hornet hover (~115 Hz strong narrowband + 185 Hz bee flight hum)
    hornet_sig = (
        0.35 * np.sin(2.0 * math.pi * 115.0 * t)
        + 0.15 * np.sin(2.0 * math.pi * 185.0 * t)
        + 0.004 * rng.normal(size=n)
    )

    # 6. Broadband wind noise (hard negative)
    wind_sig = 0.25 * rng.normal(size=n)

    # 7. High-frequency cicada/cricket chorus (3.5-7.5 kHz, hard negative)
    cicada_sig = (
        0.30 * np.sin(2.0 * math.pi * 4800.0 * t)
        + 0.20 * np.sin(2.0 * math.pi * 6200.0 * t)
        + 0.01 * rng.normal(size=n)
    )

    # 8. Orchard flight buzz (220 Hz + 440 Hz harmonic)
    flight_buzz = _make_harmonic_signal(t, 220.0, 0.22, h2_ratio=0.45, h3_ratio=0.20) + 0.003 * rng.normal(size=n)

    # 9. Floral sonication (340 Hz + 680 Hz strong 2nd harmonic)
    sonication = _make_harmonic_signal(t, 340.0, 0.24, h2_ratio=0.55, h3_ratio=0.20) + 0.003 * rng.normal(size=n)

    return {
        "healthy_hum": AcousticBenchmarkFixture(
            name="healthy_hum",
            waveform=healthy,
            sample_rate=sample_rate,
            track="track_a",
            expected_bioacoustic_state="normal_colony_hum",
            expected_quality_pass=True,
            expected_active_event=False,
            expected_track_b_buzz=True,
            expected_track_b_sonication=False,
            target_prob_field=None,
        ),
        "prime_swarm_550hz": AcousticBenchmarkFixture(
            name="prime_swarm_550hz",
            waveform=prime_swarm,
            sample_rate=sample_rate,
            track="track_a",
            expected_bioacoustic_state="prime_swarm_excitation",
            expected_quality_pass=True,
            expected_active_event=True,
            expected_track_b_buzz=False,
            expected_track_b_sonication=False,
            target_prob_field="prime_swarm_500_600hz_prob",
        ),
        "queen_tooting_quacking": AcousticBenchmarkFixture(
            name="queen_tooting_quacking",
            waveform=piping,
            sample_rate=sample_rate,
            track="track_a",
            expected_bioacoustic_state="queen_tooting_quacking",
            expected_quality_pass=True,
            expected_active_event=True,
            expected_track_b_buzz=False,
            expected_track_b_sonication=False,
            target_prob_field="queen_tooting_prob",
        ),
        "varroa_122_396hz": AcousticBenchmarkFixture(
            name="varroa_122_396hz",
            waveform=varroa_sig,
            sample_rate=sample_rate,
            track="track_a",
            expected_bioacoustic_state="normal_colony_hum",
            expected_quality_pass=True,
            expected_active_event=True,
            expected_track_b_buzz=False,
            expected_track_b_sonication=False,
            target_prob_field="varroa_acoustic_risk_prob",
        ),
        "hornet_hover_100hz": AcousticBenchmarkFixture(
            name="hornet_hover_100hz",
            waveform=hornet_sig,
            sample_rate=sample_rate,
            track="track_a",
            expected_bioacoustic_state="hornet_predator_hover",
            expected_quality_pass=True,
            expected_active_event=True,
            expected_track_b_buzz=False,
            expected_track_b_sonication=False,
            target_prob_field="hornet_predator_hover_100hz_prob",
        ),
        "wind_noise": AcousticBenchmarkFixture(
            name="wind_noise",
            waveform=wind_sig,
            sample_rate=sample_rate,
            track="hard_negative",
            expected_bioacoustic_state="external_noise",
            expected_quality_pass=False,
            expected_active_event=False,
            expected_track_b_buzz=False,
            expected_track_b_sonication=False,
            target_prob_field=None,
        ),
        "cicada_3500_7500hz": AcousticBenchmarkFixture(
            name="cicada_3500_7500hz",
            waveform=cicada_sig,
            sample_rate=sample_rate,
            track="hard_negative",
            expected_bioacoustic_state="external_noise",
            expected_quality_pass=False,
            expected_active_event=False,
            expected_track_b_buzz=False,
            expected_track_b_sonication=False,
            target_prob_field=None,
        ),
        "orchard_flight_buzz_220hz": AcousticBenchmarkFixture(
            name="orchard_flight_buzz_220hz",
            waveform=flight_buzz,
            sample_rate=sample_rate,
            track="track_b",
            expected_bioacoustic_state="normal_colony_hum",
            expected_quality_pass=True,
            expected_active_event=False,
            expected_track_b_buzz=True,
            expected_track_b_sonication=False,
            target_prob_field=None,
        ),
        "floral_sonication_340hz": AcousticBenchmarkFixture(
            name="floral_sonication_340hz",
            waveform=sonication,
            sample_rate=sample_rate,
            track="track_b",
            expected_bioacoustic_state="normal_colony_hum",
            expected_quality_pass=True,
            expected_active_event=False,
            expected_track_b_buzz=False,
            expected_track_b_sonication=True,
            target_prob_field=None,
        ),
    }


def compute_binary_ece_and_brier(
    y_true: Sequence[int],
    probs: Sequence[float],
    n_bins: int = 10,
) -> Dict[str, Any]:
    """Compute 10-bin Expected Calibration Error (ECE_10), MCE, and Brier score for binary probabilities."""
    yt = np.asarray(y_true, dtype=np.float64)
    p = np.clip(np.asarray(probs, dtype=np.float64), 0.0, 1.0)
    n = yt.size
    if n == 0:
        return {"ece_10bin": 0.0, "mce_10bin": 0.0, "brier_score": 0.0, "bins": []}

    brier = float(np.mean((p - yt) ** 2))
    # Confidence-based 10-bin ECE (standard Guo et al. 2017 binary reliability formulation)
    conf = np.where(p >= 0.5, p, 1.0 - p)
    pred = (p >= 0.5).astype(np.float64)
    acc = (pred == yt).astype(np.float64)

    ece = 0.0
    mce = 0.0
    bins_report: List[Dict[str, Any]] = []
    for b in range(n_bins):
        lo, hi = b / float(n_bins), (b + 1) / float(n_bins)
        mask = (conf > lo) & (conf <= hi) if b > 0 else (conf >= lo) & (conf <= hi)
        cnt = int(np.sum(mask))
        if cnt > 0:
            bin_acc = float(np.mean(acc[mask]))
            bin_conf = float(np.mean(conf[mask]))
            gap = abs(bin_acc - bin_conf)
            ece += (cnt / float(n)) * gap
            mce = max(mce, gap)
            bins_report.append(
                {
                    "bin": b,
                    "range": [round(lo, 2), round(hi, 2)],
                    "count": cnt,
                    "accuracy": round(bin_acc, 4),
                    "confidence": round(bin_conf, 4),
                    "gap": round(gap, 4),
                }
            )

    return {
        "ece_10bin": round(ece, 6),
        "mce_10bin": round(mce, 6),
        "brier_score": round(brier, 6),
        "bins": bins_report,
    }


def fit_temperature_scaling(
    logits: Sequence[float],
    y_true: Sequence[int],
    *,
    t_min: float = 0.25,
    t_max: float = 6.0,
    steps: int = 240,
) -> Dict[str, Any]:
    """
    Pure-NumPy deterministic temperature scaling (Guo et al., 2017):
    minimizes negative log-likelihood over T in [t_min, t_max] on logits z -> sigmoid(z / T).
    """
    z = np.asarray(logits, dtype=np.float64)
    y = np.asarray(y_true, dtype=np.float64)
    if z.size == 0:
        return {"temperature": 1.0, "nll_before": 0.0, "nll_after": 0.0}

    def _nll(temp: float) -> float:
        scaled = z / max(temp, 1e-6)
        # Stable binary cross-entropy from logits: max(s, 0) - s * y + log(1 + exp(-|s|))
        loss = np.maximum(scaled, 0.0) - scaled * y + np.log1p(np.exp(-np.abs(scaled)))
        return float(np.mean(loss))

    nll_before = _nll(1.0)
    candidates = np.linspace(t_min, t_max, steps)
    best_t = 1.0
    best_nll = nll_before
    for cand in candidates:
        cand_f = float(cand)
        val = _nll(cand_f)
        if val < best_nll:
            best_nll = val
            best_t = cand_f

    # Local refinement around best_t
    step = (t_max - t_min) / max(1, steps - 1)
    fine_grid = np.linspace(max(t_min, best_t - step), min(t_max, best_t + step), 81)
    for cand in fine_grid:
        cand_f = float(cand)
        val = _nll(cand_f)
        if val < best_nll:
            best_nll = val
            best_t = cand_f

    return {
        "temperature": round(best_t, 4),
        "nll_before": round(nll_before, 6),
        "nll_after": round(best_nll, 6),
    }


def _seed_healthy_baseline(
    pipeline: EdgeSoundPipelineV5,
    healthy_wave: np.ndarray,
    cfg: AcousticConfig,
) -> CircadianAcousticBaseline:
    baseline = CircadianAcousticBaseline()
    for i in range(4):
        pipeline.process_window(
            "CAL-SEED",
            healthy_wave,
            1700000000.0 + i * 600.0,
            local_hour=11.0,
            ambient_temp_c=27.0,
            baseline=baseline,
        )
    return baseline


def run_calibration_benchmark(
    *,
    sample_rate: int = 16000,
    duration_s: float = 6.0,
    seed: int = 2026,
    n_jitter_replicates: int = 4,
) -> Dict[str, Any]:
    """
    Execute the deterministic BeeSound v5.0 calibration & validation benchmark across
    all required synthetic fixtures and return structured Track A & Track B diagnostics.
    """
    cfg = AcousticConfig(sample_rate=sample_rate)
    pipeline = EdgeSoundPipelineV5(config=cfg)
    pam_cfg = PollinationPamConfig(sample_rate=sample_rate)
    fixtures = generate_r1_acoustic_fixtures(
        sample_rate=sample_rate, duration_s=duration_s, seed=seed
    )

    seeded_baseline = _seed_healthy_baseline(pipeline, fixtures["healthy_hum"].waveform, cfg)

    fixture_reports: Dict[str, Dict[str, Any]] = {}
    discrete_correct = 0
    discrete_total = 0

    hard_negative_total = 0
    hard_negative_false_accepts = 0

    # Collect Track A continuous binary detection pairs (event prob vs label) across replicates
    track_a_logits: List[float] = []
    track_a_raw_probs: List[float] = []
    track_a_labels: List[int] = []

    # Gain-invariance check at 0.005x scaling on healthy hum
    healthy_wave = fixtures["healthy_hum"].waveform
    mag_1x, freqs_1x = compute_stft_magnitude(
        healthy_wave, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop
    )
    mag_low, freqs_low = compute_stft_magnitude(
        healthy_wave * 0.005, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop
    )
    q_1x = evaluate_acoustic_quality(healthy_wave, mag_1x * mag_1x, freqs_1x, cfg)
    q_low = evaluate_acoustic_quality(healthy_wave * 0.005, mag_low * mag_low, freqs_low, cfg)
    gain_invariance_flatness_delta = round(abs(q_1x.spectral_flatness - q_low.spectral_flatness), 6)
    gain_invariance_passed = bool(q_1x.passed and q_low.passed and gain_invariance_flatness_delta < 1e-3)

    # Track B Pollination PAM metrics
    pam_tp = 0
    pam_fp = 0
    pam_fn = 0
    pam_tn = 0
    pam_sonication_tp = 0
    pam_sonication_total = 0

    rng = np.random.default_rng(seed + 17)

    for name in REQUIRED_FIXTURE_NAMES:
        fx = fixtures[name]
        # Fresh copy of seeded baseline per fixture to avoid cross-fixture EWMA contamination
        fx_baseline = CircadianAcousticBaseline.from_dict(seeded_baseline.to_dict())

        mag, freqs = compute_stft_magnitude(
            fx.waveform, cfg.sample_rate, cfg.narrow_n_fft, cfg.narrow_hop
        )
        quality = evaluate_acoustic_quality(fx.waveform, mag * mag, freqs, cfg)
        res: SoundAnalysisResult = pipeline.process_window(
            hive_id=f"CAL-{name}",
            waveform=fx.waveform,
            timestamp_s=1700010000.0,
            local_hour=11.0,
            ambient_temp_c=27.0,
            baseline=fx_baseline,
            mic_placement=fx.mic_placement,
        )
        cls_out = classify_bioacoustic_state(
            fx.waveform, sr=cfg.sample_rate, config=cfg, mic_placement=fx.mic_placement
        )

        state_match = cls_out.get("state") == fx.expected_bioacoustic_state
        if fx.track in ("track_a", "hard_negative"):
            discrete_total += 1
            if state_match:
                discrete_correct += 1

        if fx.track == "hard_negative":
            hard_negative_total += 1
            if quality.passed:
                hard_negative_false_accepts += 1

        # Track B evaluation
        pam_rep = analyze_orchard_pollination_pam(
            fx.waveform, sample_rate=cfg.sample_rate, config=pam_cfg
        )
        if name in ("orchard_flight_buzz_220hz", "floral_sonication_340hz"):
            pam_tp += pam_rep.verified_buzz_windows
            pam_fn += max(0, pam_rep.total_windows - pam_rep.verified_buzz_windows)
            if fx.expected_track_b_sonication:
                pam_sonication_total += pam_rep.total_windows
                pam_sonication_tp += pam_rep.sonication_windows
        elif fx.track == "hard_negative":
            pam_fp += pam_rep.verified_buzz_windows
            pam_tn += max(0, pam_rep.total_windows - pam_rep.verified_buzz_windows)

        # Track A continuous calibration pairs across heads on each primary Track A / hard-negative fixture
        event_heads = (
            ("prime_swarm_550hz", "prime_swarm_500_600hz_prob"),
            ("queen_tooting_quacking", "queen_tooting_prob"),
            ("varroa_122_396hz", "varroa_acoustic_risk_prob"),
            ("hornet_hover_100hz", "hornet_predator_hover_100hz_prob"),
        )
        if fx.track in ("track_a", "hard_negative"):
            for rep_idx in range(n_jitter_replicates):
                if rep_idx == 0:
                    eval_wave = fx.waveform
                else:
                    scale = 0.85 + 0.10 * rep_idx
                    jitter = 0.001 * rng.normal(size=fx.waveform.size)
                    eval_wave = fx.waveform * scale + jitter
                rep_baseline = CircadianAcousticBaseline.from_dict(seeded_baseline.to_dict())
                rep_res = pipeline.process_window(
                    hive_id=f"CAL-{name}-R{rep_idx}",
                    waveform=eval_wave,
                    timestamp_s=1700010000.0 + rep_idx * 600.0,
                    local_hour=11.0,
                    ambient_temp_c=27.0,
                    baseline=rep_baseline,
                    mic_placement=fx.mic_placement,
                )
                for target_fx_name, attr_name in event_heads:
                    # Evaluate target head positive on its matching fixture, and negative on healthy/hard-negative
                    if name == target_fx_name or name in ("healthy_hum", "wind_noise", "cicada_3500_7500hz"):
                        p_raw = float(getattr(rep_res, attr_name))
                        y_bin = 1 if name == target_fx_name else 0
                        track_a_raw_probs.append(p_raw)
                        track_a_logits.append(_logit(p_raw, eps=1e-5))
                        track_a_labels.append(y_bin)

        fixture_reports[name] = {
            "track": fx.track,
            "quality_passed": quality.passed,
            "expected_quality_pass": fx.expected_quality_pass,
            "vad_state": quality.vad_state.value,
            "spectral_flatness": round(quality.spectral_flatness, 4),
            "cicada_ratio": round(quality.cicada_ratio, 4),
            "classified_state": cls_out.get("state"),
            "expected_state": fx.expected_bioacoustic_state,
            "state_match": state_match,
            "probabilities": {
                "prime_swarm_500_600hz_prob": round(res.prime_swarm_500_600hz_prob, 4),
                "queen_tooting_prob": round(res.queen_tooting_prob, 4),
                "queen_quacking_prob": round(res.queen_quacking_prob, 4),
                "queenless_roaring_prob": round(res.queenless_roaring_prob, 4),
                "varroa_acoustic_risk_prob": round(res.varroa_acoustic_risk_prob, 4),
                "hornet_predator_hover_100hz_prob": round(res.hornet_predator_hover_100hz_prob, 4),
            },
            "track_b_pam": pam_rep.to_dict(),
        }

    # Temperature scaling fit & calibration diagnostics
    raw_cal = compute_binary_ece_and_brier(track_a_labels, track_a_raw_probs, n_bins=10)
    ts_fit = fit_temperature_scaling(track_a_logits, track_a_labels)
    best_temp = float(ts_fit["temperature"])
    calibrated_probs = [_sigmoid(z_val / best_temp) for z_val in track_a_logits]
    post_cal = compute_binary_ece_and_brier(track_a_labels, calibrated_probs, n_bins=10)

    noise_far = round(
        float(hard_negative_false_accepts) / max(1, hard_negative_total), 6
    )
    discrete_accuracy = round(
        float(discrete_correct) / max(1, discrete_total), 4
    )
    pam_precision = round(
        float(pam_tp) / max(1, pam_tp + pam_fp), 4
    )
    pam_recall = round(
        float(pam_tp) / max(1, pam_tp + pam_fn), 4
    )
    sonication_recall = round(
        float(pam_sonication_tp) / max(1, pam_sonication_total), 4
    )

    gates = {
        "ece_10bin_le_0_04": post_cal["ece_10bin"] <= 0.04,
        "noise_far_le_0_03": noise_far <= 0.03,
        "gain_invariance_0_005x": gain_invariance_passed,
        "pam_precision_ge_0_90": pam_precision >= 0.90,
        "discrete_state_accuracy_ge_0_85": discrete_accuracy >= 0.85,
    }

    return {
        "schema_version": "beesound-calibration-v5.0",
        "seed": seed,
        "sample_rate_hz": sample_rate,
        "duration_s": duration_s,
        "track_a": {
            "n_calibration_pairs": len(track_a_labels),
            "discrete_state_accuracy": discrete_accuracy,
            "discrete_correct": discrete_correct,
            "discrete_total": discrete_total,
            "noise_far": noise_far,
            "hard_negative_total": hard_negative_total,
            "hard_negative_false_accepts": hard_negative_false_accepts,
            "gain_invariance_0_005x_passed": gain_invariance_passed,
            "gain_invariance_flatness_delta": gain_invariance_flatness_delta,
            "raw_calibration": raw_cal,
            "temperature_scaling": ts_fit,
            "calibrated": post_cal,
            "ece_10bin": post_cal["ece_10bin"],
            "brier_score": post_cal["brier_score"],
        },
        "track_b_pam": {
            "precision_1s": pam_precision,
            "recall_1s": pam_recall,
            "sonication_recall": sonication_recall,
            "true_positives": pam_tp,
            "false_positives": pam_fp,
            "false_negatives": pam_fn,
            "true_negatives": pam_tn,
            "pam_weights_loaded": False,
            "evidence_tier": "pollination-telemetry",
        },
        "gates": gates,
        "all_gates_passed": all(gates.values()),
        "fixtures": fixture_reports,
    }


__all__ = [
    "REQUIRED_FIXTURE_NAMES",
    "AcousticBenchmarkFixture",
    "compute_binary_ece_and_brier",
    "fit_temperature_scaling",
    "generate_r1_acoustic_fixtures",
    "run_calibration_benchmark",
]
