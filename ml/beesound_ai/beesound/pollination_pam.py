"""
BeeYield Track B — Field & Orchard Pollination Passive Acoustic Monitoring (PAM)
================================================================================
Implements PRD-04 / BS-ACOUSTIC-v5.0 Section 4.4 (P1-5):
  - 1-second sliding window ambient pollinator flight-buzz detector calibrated
    for high precision (>= 90% operating point per Hearon et al., 2025 `buzzdetect`)
  - Floral sonication (buzz-pollination) burst discrimination (De Luca et al.,
    2019/2020: higher-energy 250-450 Hz harmonic pulses vs. 180-270 Hz flight buzz)
  - Hard-negative rejection: 3.5-7.5 kHz cicada/cricket notch + gain-invariant
    Wiener spectral flatness wind gate (<= 0.45) + impulsive rain/drop rejection
  - Outputs Pollination Activity Index (PAI = verified flight buzzes / minute),
    Floral Sonication Ratio, and window-level audit metadata.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from .pipeline_v5 import (
    EPSILON,
    compute_stft_magnitude,
)


@dataclass(frozen=True)
class PollinationPamConfig:
    sample_rate: int = 16000
    window_sec: float = 1.0
    hop_sec: float = 1.0
    n_fft: int = 1024
    hop_length: int = 256
    # High-precision operating thresholds (Hearon et al., 2025)
    min_buzz_prob: float = 0.72
    max_wind_flatness: float = 0.45
    max_cicada_ratio: float = 2.5
    min_harmonic_prominence_db: float = 8.0
    min_rms: float = 1e-4
    max_rain_crest_db: float = 18.0


@dataclass(frozen=True)
class PollinationWindowDetection:
    start_sec: float
    end_sec: float
    flight_buzz_prob: float
    detected: bool
    is_floral_sonication: bool
    dominant_buzz_hz: float
    spectral_flatness: float
    cicada_ratio: float
    rejected_reason: Optional[str] = None


@dataclass(frozen=True)
class PollinationPamReport:
    duration_sec: float
    total_windows: int
    valid_windows: int
    rejected_noise_windows: int
    verified_buzz_windows: int
    sonication_windows: int
    pollination_activity_index: float  # verified buzzes per minute
    floral_sonication_ratio: float  # sonication_windows / max(verified_buzz_windows, 1)
    activity_tier: str  # "low" | "moderate" | "high" | "insufficient_signal"
    evidence_tier: str = "pollination-telemetry"
    pam_weights_loaded: bool = False
    domain_validation_status: str = "dsp-screening-no-pam-weights"
    windows: Tuple[PollinationWindowDetection, ...] = field(default_factory=tuple)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "duration_sec": round(self.duration_sec, 2),
            "total_windows": self.total_windows,
            "valid_windows": self.valid_windows,
            "rejected_noise_windows": self.rejected_noise_windows,
            "verified_buzz_windows": self.verified_buzz_windows,
            "sonication_windows": self.sonication_windows,
            "pollination_activity_index": round(self.pollination_activity_index, 2),
            "floral_sonication_ratio": round(self.floral_sonication_ratio, 4),
            "activity_tier": self.activity_tier,
            "evidence_tier": self.evidence_tier,
            "pam_weights_loaded": self.pam_weights_loaded,
            "domain_validation_status": self.domain_validation_status,
        }


def _sigmoid(x: float) -> float:
    if x >= 0.0:
        return 1.0 / (1.0 + math.exp(-x))
    z = math.exp(x)
    return z / (1.0 + z)


def _score_pollination_window(
    segment: np.ndarray,
    start_sec: float,
    end_sec: float,
    cfg: PollinationPamConfig,
) -> PollinationWindowDetection:
    sig = np.asarray(segment, dtype=np.float64)
    rms = float(np.sqrt(np.mean(sig * sig))) if sig.size else 0.0
    if sig.size < cfg.n_fft or rms < cfg.min_rms:
        return PollinationWindowDetection(
            start_sec=start_sec,
            end_sec=end_sec,
            flight_buzz_prob=0.0,
            detected=False,
            is_floral_sonication=False,
            dominant_buzz_hz=0.0,
            spectral_flatness=1.0,
            cicada_ratio=0.0,
            rejected_reason="near_silent",
        )

    mag, freqs = compute_stft_magnitude(sig, cfg.sample_rate, cfg.n_fft, cfg.hop_length)
    power = mag * mag
    mean_psd = np.mean(power, axis=1)

    # 1. Gain-invariant Wiener spectral flatness across 100-3500 Hz
    flat_mask = (freqs >= 100.0) & (freqs <= 3500.0)
    flat_band = np.maximum(power[flat_mask, :], 0.0)
    arith = np.mean(flat_band, axis=0)
    rel_eps = np.maximum(arith * 1e-12, 1e-30)
    geom = np.exp(np.mean(np.log(flat_band + rel_eps[None, :]), axis=0))
    flatness = float(np.clip(np.median(np.where(arith > 0.0, geom / np.maximum(arith, 1e-30), 1.0)), 0.0, 1.0))

    # 2. Cicada / cricket 3.5-7.5 kHz hard-negative notch check
    flight_mask = (freqs >= 140.0) & (freqs <= 460.0)
    cicada_mask = (freqs >= 3500.0) & (freqs <= 7500.0)
    flight_mean = float(np.mean(mean_psd[flight_mask])) if np.any(flight_mask) else EPSILON
    cicada_mean = float(np.mean(mean_psd[cicada_mask])) if np.any(cicada_mask) else 0.0
    cicada_ratio = float(cicada_mean / max(flight_mean, 1e-12))

    # 3. Rain impulse crest check (>18 dB peak-to-median broadband impulse)
    frame_energy = np.mean(power, axis=0) + 1e-12
    rain_crest_db = float(10.0 * math.log10(float(np.max(frame_energy)) / max(float(np.median(frame_energy)), 1e-12)))

    if flatness >= cfg.max_wind_flatness:
        return PollinationWindowDetection(
            start_sec=start_sec,
            end_sec=end_sec,
            flight_buzz_prob=0.0,
            detected=False,
            is_floral_sonication=False,
            dominant_buzz_hz=0.0,
            spectral_flatness=round(flatness, 4),
            cicada_ratio=round(cicada_ratio, 3),
            rejected_reason="wind_flatness",
        )
    if cicada_ratio > cfg.max_cicada_ratio:
        return PollinationWindowDetection(
            start_sec=start_sec,
            end_sec=end_sec,
            flight_buzz_prob=0.0,
            detected=False,
            is_floral_sonication=False,
            dominant_buzz_hz=0.0,
            spectral_flatness=round(flatness, 4),
            cicada_ratio=round(cicada_ratio, 3),
            rejected_reason="cicada_cricket_chorus",
        )
    if rain_crest_db > cfg.max_rain_crest_db:
        return PollinationWindowDetection(
            start_sec=start_sec,
            end_sec=end_sec,
            flight_buzz_prob=0.0,
            detected=False,
            is_floral_sonication=False,
            dominant_buzz_hz=0.0,
            spectral_flatness=round(flatness, 4),
            cicada_ratio=round(cicada_ratio, 3),
            rejected_reason="rain_impulse",
        )

    # 4. Harmonic bee flight buzz vs. floral sonication detection
    band_freqs = freqs[flight_mask]
    band_psd = mean_psd[flight_mask]
    peak_idx = int(np.argmax(band_psd))
    f0 = float(band_freqs[peak_idx])
    p_f0 = float(band_psd[peak_idx])

    # Verify 2nd harmonic support (2*f0 +/- 25 Hz) and trough at 1.5*f0
    h2_mask = (freqs >= 2.0 * f0 - 25.0) & (freqs <= 2.0 * f0 + 25.0)
    trough_mask = (freqs >= 1.4 * f0) & (freqs <= 1.6 * f0)
    p_h2 = float(np.max(mean_psd[h2_mask])) if np.any(h2_mask) else 0.0
    p_trough = float(np.median(mean_psd[trough_mask])) if np.any(trough_mask) else 1e-12

    ref_mask = (freqs >= 100.0) & (freqs <= 2000.0)
    ref_med = float(np.median(mean_psd[ref_mask])) if np.any(ref_mask) else 1e-12
    f0_prom_db = float(10.0 * math.log10(max(p_f0, 1e-12) / max(ref_med, 1e-12)))
    h2_support_db = float(10.0 * math.log10(max(p_h2, 1e-12) / max(p_trough, 1e-12)))

    # High-precision calibrated logit (penalizes flatness and non-harmonic narrowband tones)
    buzz_logit = (
        0.24 * (f0_prom_db - cfg.min_harmonic_prominence_db)
        + 0.18 * (h2_support_db - 4.0)
        - 5.5 * (flatness - 0.15)
        - 0.8 * cicada_ratio
        - 0.35
    )
    prob = float(_sigmoid(buzz_logit))
    detected = bool(
        prob >= cfg.min_buzz_prob
        and f0_prom_db >= cfg.min_harmonic_prominence_db
        and h2_support_db >= 3.0
    )

    # Floral sonication (De Luca et al., 2019/2020): higher-frequency 275-460 Hz harmonic burst
    is_sonication = bool(detected and 275.0 <= f0 <= 460.0 and h2_support_db >= 5.0)

    return PollinationWindowDetection(
        start_sec=start_sec,
        end_sec=end_sec,
        flight_buzz_prob=round(prob, 4),
        detected=detected,
        is_floral_sonication=is_sonication,
        dominant_buzz_hz=round(f0, 1),
        spectral_flatness=round(flatness, 4),
        cicada_ratio=round(cicada_ratio, 3),
        rejected_reason=None,
    )


def analyze_orchard_pollination_pam(
    waveform: np.ndarray,
    sample_rate: int = 16000,
    config: Optional[PollinationPamConfig] = None,
) -> PollinationPamReport:
    """
    Runs Track B Field/Orchard Pollination PAM over 1-s sliding windows and
    returns Pollination Activity Index (buzzes/minute) + Floral Sonication Ratio.
    """
    cfg = config or PollinationPamConfig(sample_rate=sample_rate)
    sig = np.asarray(waveform, dtype=np.float64).reshape(-1)
    duration_sec = float(sig.size) / max(float(cfg.sample_rate), 1.0)

    win_samples = max(cfg.n_fft, int(round(cfg.window_sec * cfg.sample_rate)))
    hop_samples = max(1, int(round(cfg.hop_sec * cfg.sample_rate)))

    detections: List[PollinationWindowDetection] = []
    if sig.size <= win_samples:
        detections.append(_score_pollination_window(sig, 0.0, duration_sec, cfg))
    else:
        for start in range(0, sig.size - win_samples + 1, hop_samples):
            end = start + win_samples
            detections.append(
                _score_pollination_window(
                    sig[start:end],
                    start / float(cfg.sample_rate),
                    end / float(cfg.sample_rate),
                    cfg,
                )
            )

    total = len(detections)
    rejected = sum(1 for d in detections if d.rejected_reason is not None)
    valid = total - rejected
    verified = sum(1 for d in detections if d.detected)
    sonications = sum(1 for d in detections if d.is_floral_sonication)

    valid_minutes = (valid * cfg.window_sec) / 60.0
    pai = float(verified / valid_minutes) if valid_minutes > 0.0 else 0.0
    sonication_ratio = float(sonications / verified) if verified > 0 else 0.0

    if valid == 0:
        tier = "insufficient_signal"
    elif pai >= 18.0:
        tier = "high"
    elif pai >= 6.0:
        tier = "moderate"
    else:
        tier = "low"

    return PollinationPamReport(
        duration_sec=duration_sec,
        total_windows=total,
        valid_windows=valid,
        rejected_noise_windows=rejected,
        verified_buzz_windows=verified,
        sonication_windows=sonications,
        pollination_activity_index=pai,
        floral_sonication_ratio=sonication_ratio,
        activity_tier=tier,
        windows=tuple(detections),
    )
