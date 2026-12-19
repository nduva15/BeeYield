"""
PRD-16 / BS-SWARM-v5.1 Layer-3 Queen Piping Detector, Harmonicity QA & Fold-Internal Augmentation
==================================================================================================

Features:
  - Narrowband STFT helper (`N_FFT=512 @ 4 kHz = 7.8125 Hz/bin`) + 15th-percentile
    minimum-statistics noise floor & gain-clamped Wiener gating (PRD-16 Section 3.4).
  - Optional PyTorch `PipingCNNBiLSTM` and `BinaryFocalLoss(gamma=2.0, alpha=0.75)`
    guarded behind `try / except ImportError` so DSP/QA/augmentation/split utilities
    run cleanly without PyTorch installed.
  - `HarmonicityPhysicsQAFilter`: Validates `[n_freq, n_time]` narrowband log-STFT
    patches for *A. m. scutellata* (or *european*) tooting/quacking fundamental band,
    `2*f0` overtone prominence `>= 4.0 dB` above `1.5*f0` trough (when `2*f0 <= f_max`),
    and biological contiguous pulse duration bounds.
  - `FoldInternalPipingAugmenter`: Enforces zero apiary/hive overlap between
    `train_fold` and `val_test_fold`, filters synthetic/GAN patches through
    `HarmonicityPhysicsQAFilter`, mixes accepted patches with real hive hum/noise at
    SNR `[3.0, 15.0]` dB (`is_synthetic=True`), and enforces `evaluate_real_only()`.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple, TypeVar

import numpy as np

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F

    TORCH_AVAILABLE = True
except ImportError:  # pragma: no cover - optional runtime dependency
    torch = None  # type: ignore[assignment]
    nn = None  # type: ignore[assignment]
    F = None  # type: ignore[assignment]
    TORCH_AVAILABLE = False

T = TypeVar("T")

SUBSPECIES_BAND_PRESETS: Dict[str, Dict[str, Tuple[float, float]]] = {
    "scutellata": {
        "toot": (340.0, 580.0),
        "quack": (220.0, 380.0),
    },
    "european": {
        "toot": (310.0, 540.0),
        "quack": (190.0, 345.0),
    },
}

PULSE_DURATION_BOUNDS_S: Dict[str, Tuple[float, float]] = {
    "toot": (0.35, 2.50),
    "quack": (0.06, 0.35),
}


def compute_narrowband_stft(
    signal: np.ndarray,
    *,
    sample_rate: int = 4000,
    n_fft: int = 512,
    hop_length: int = 128,
    eps: float = 1e-12,
) -> Tuple[np.ndarray, np.ndarray, float]:
    """
    Compute narrowband log-power STFT (`N_FFT=512 @ 4 kHz = 7.8125 Hz/bin`).

    Returns:
        `(log_stft_db [n_freq, n_time], freqs_hz [n_freq], hop_sec)`.
    """
    wav = np.asarray(signal, dtype=np.float64).reshape(-1)
    if wav.size == 0:
        raise ValueError("signal must be non-empty")
    if not np.all(np.isfinite(wav)):
        raise ValueError("signal contains non-finite values")
    if sample_rate <= 0 or n_fft <= 0 or hop_length <= 0:
        raise ValueError("sample_rate, n_fft, and hop_length must be positive")

    if wav.size < n_fft:
        wav = np.pad(wav, (0, n_fft - wav.size), mode="constant")

    n_frames = 1 + (wav.size - n_fft) // hop_length
    window = np.hanning(n_fft)
    n_freq = n_fft // 2 + 1
    power = np.empty((n_freq, n_frames), dtype=np.float64)
    for t in range(n_frames):
        start = t * hop_length
        frame = wav[start : start + n_fft] * window
        spec = np.fft.rfft(frame, n=n_fft)
        power[:, t] = spec.real * spec.real + spec.imag * spec.imag

    log_stft_db = 10.0 * np.log10(np.maximum(power, eps))
    freqs_hz = np.fft.rfftfreq(n_fft, d=1.0 / float(sample_rate))
    hop_sec = float(hop_length) / float(sample_rate)
    return log_stft_db, freqs_hz, hop_sec


def apply_wiener_15th_floor_gate(
    log_stft_db: np.ndarray,
    *,
    floor_percentile: float = 15.0,
    min_gain: float = 0.15,
    eps: float = 1e-12,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Apply PRD-16 Section 3.4 15th-percentile minimum-statistics floor & Wiener gate.

    Returns `(gated_db, floor_db)` preserving sustained queen toots up to 84%
    of a 5.0-second clip without median self-cancellation.
    """
    arr = np.asarray(log_stft_db, dtype=np.float64)
    if arr.ndim != 2 or arr.size == 0:
        raise ValueError("log_stft_db must be a non-empty 2D [n_freq, n_time] array")
    floor_db = np.percentile(arr, floor_percentile, axis=1, keepdims=True)
    power = np.power(10.0, arr / 10.0)
    noise_power = np.power(10.0, floor_db / 10.0)
    gain = np.clip(1.0 - noise_power / (power + eps), min_gain, 1.0)
    gated_power = np.maximum(power * gain, eps)
    return 10.0 * np.log10(gated_power), floor_db


@dataclass(frozen=True)
class PipingQAVerdict:
    """Structured verdict emitted by `HarmonicityPhysicsQAFilter.evaluate()`."""

    passed: bool
    kind: str  # "toot", "quack", or "rejected"
    peak_f0_hz: float
    harmonic_prominence_db: Optional[float]
    pulse_duration_s: float
    reasons: Tuple[str, ...] = ()


def _longest_true_run(mask: np.ndarray) -> Tuple[int, int, int]:
    """Return `(best_len, best_start, best_end_exclusive)` for a 1D boolean array."""
    best_len = 0
    best_start = 0
    best_end = 0
    cur_len = 0
    cur_start = 0
    for i, flag in enumerate(mask):
        if flag:
            if cur_len == 0:
                cur_start = i
            cur_len += 1
            if cur_len > best_len:
                best_len = cur_len
                best_start = cur_start
                best_end = i + 1
        else:
            cur_len = 0
    return best_len, best_start, best_end


class HarmonicityPhysicsQAFilter:
    """
    Physics-based QA filter validating candidate narrowband log-STFT piping patches
    (PRD-16 Section 3.4).

    Enforces:
      1. Fundamental peak `f0` inside subspecies tooting or quacking band.
      2. Second harmonic `2*f0` prominence >= `min_harmonic_db` (default 4.0 dB) above
         `1.5*f0` trough whenever `2*f0 <= freqs_hz[-1]` (cleanly skipped if above Nyquist).
      3. Contiguous pulse duration within biological bounds:
         - toot: `0.35–2.50 s`
         - quack: `0.06–0.35 s`
    """

    def __init__(
        self,
        *,
        subspecies: str = "scutellata",
        min_peak_prominence_db: float = 4.0,
        min_harmonic_db: float = 4.0,
        pulse_threshold_db: float = 4.0,
        harmonic_window_hz: float = 15.0,
        floor_percentile: float = 15.0,
    ) -> None:
        key = subspecies.strip().lower()
        if key not in SUBSPECIES_BAND_PRESETS:
            raise ValueError(
                f"Unknown subspecies {subspecies!r}; expected one of {sorted(SUBSPECIES_BAND_PRESETS)}"
            )
        self.subspecies = key
        self.toot_band_hz = SUBSPECIES_BAND_PRESETS[key]["toot"]
        self.quack_band_hz = SUBSPECIES_BAND_PRESETS[key]["quack"]
        self.min_peak_prominence_db = float(min_peak_prominence_db)
        self.min_harmonic_db = float(min_harmonic_db)
        self.pulse_threshold_db = float(pulse_threshold_db)
        self.harmonic_window_hz = float(harmonic_window_hz)
        self.floor_percentile = float(floor_percentile)

    def evaluate(
        self,
        log_stft_db: np.ndarray,
        freqs_hz: np.ndarray,
        hop_sec: float,
    ) -> PipingQAVerdict:
        """Evaluate a `[n_freq, n_time]` narrowband log-STFT patch against piping physics."""
        patch = np.asarray(log_stft_db, dtype=np.float64)
        freqs = np.asarray(freqs_hz, dtype=np.float64).reshape(-1)

        if patch.ndim != 2 or patch.shape[0] == 0 or patch.shape[1] == 0:
            return PipingQAVerdict(False, "rejected", 0.0, None, 0.0, ("invalid_patch_shape",))
        if freqs.shape[0] != patch.shape[0]:
            raise ValueError(
                f"freqs_hz length ({freqs.shape[0]}) must match patch n_freq ({patch.shape[0]})"
            )
        if not np.all(np.isfinite(patch)) or not np.all(np.isfinite(freqs)):
            return PipingQAVerdict(False, "rejected", 0.0, None, 0.0, ("non_finite_values",))
        if not math.isfinite(hop_sec) or hop_sec <= 0.0:
            raise ValueError("hop_sec must be finite and > 0")

        reasons: List[str] = []
        f_min_piping = min(self.quack_band_hz[0], self.toot_band_hz[0])
        f_max_piping = max(self.quack_band_hz[1], self.toot_band_hz[1])
        piping_mask = (freqs >= f_min_piping) & (freqs <= f_max_piping)
        if not np.any(piping_mask):
            return PipingQAVerdict(False, "rejected", 0.0, None, 0.0, ("piping_band_unavailable",))

        # 15th-percentile temporal noise floor (avoids median self-cancellation on long toots)
        floor_db = np.percentile(patch, self.floor_percentile, axis=1, keepdims=True)
        temp_excess = patch - floor_db
        global_spec_med = float(np.median(patch))

        piping_indices = np.flatnonzero(piping_mask)
        sub_excess = temp_excess[piping_indices, :]
        # Per-frequency peak temporal excess inside piping band
        max_temp_excess = float(np.max(sub_excess))
        use_spectral_fallback = max_temp_excess < 1.0

        if not use_spectral_fallback:
            flat_idx = int(np.argmax(sub_excess))
            rel_f, peak_t = divmod(flat_idx, sub_excess.shape[1])
            f0_idx = int(piping_indices[rel_f])
            peak_prom_db = float(sub_excess[rel_f, peak_t])
            ref_floor = float(floor_db[f0_idx, 0])
        else:
            # Handle steady-occupancy patches where pulse spans the entire window
            spec_mean = np.mean(patch, axis=1)
            sub_spec = spec_mean[piping_indices] - global_spec_med
            rel_f = int(np.argmax(sub_spec))
            f0_idx = int(piping_indices[rel_f])
            peak_prom_db = float(sub_spec[rel_f])
            ref_floor = global_spec_med

        peak_f0_hz = float(freqs[f0_idx])

        # Also check if a much stronger non-harmonic out-of-band peak dominates (pure out-of-band noise)
        out_band_mask = ~piping_mask
        if np.any(out_band_mask):
            in_band_abs_peak = float(np.max(patch[piping_indices, :]))
            out_band_abs_peak = float(np.max(patch[out_band_mask, :]))
            if peak_prom_db < self.min_peak_prominence_db and out_band_abs_peak > in_band_abs_peak:
                reasons.append("f0_out_of_band")

        if peak_prom_db < self.min_peak_prominence_db:
            if "f0_out_of_band" not in reasons:
                reasons.append("insufficient_peak_prominence")

        # Determine contiguous pulse duration at f0 (±1 frequency bin tolerance)
        lo_idx = max(0, f0_idx - 1)
        hi_idx = min(patch.shape[0], f0_idx + 2)
        f0_env_db = np.max(patch[lo_idx:hi_idx, :], axis=0)
        active_mask = f0_env_db >= (ref_floor + self.pulse_threshold_db)
        best_len, best_start, best_end = _longest_true_run(active_mask)
        pulse_duration_s = float(best_len * hop_sec)

        if best_len == 0:
            reasons.append("no_active_pulse")
            return PipingQAVerdict(False, "rejected", peak_f0_hz, None, 0.0, tuple(reasons))

        # Classify candidate kind (toot vs quack) from band membership & pulse duration
        in_toot_band = self.toot_band_hz[0] <= peak_f0_hz <= self.toot_band_hz[1]
        in_quack_band = self.quack_band_hz[0] <= peak_f0_hz <= self.quack_band_hz[1]

        if in_toot_band and in_quack_band:
            kind = "toot" if pulse_duration_s >= PULSE_DURATION_BOUNDS_S["toot"][0] else "quack"
        elif in_toot_band:
            kind = "toot"
        elif in_quack_band:
            kind = "quack"
        else:
            kind = "rejected"
            reasons.append("f0_out_of_band")

        # Biological pulse duration check
        if kind in PULSE_DURATION_BOUNDS_S:
            min_dur, max_dur = PULSE_DURATION_BOUNDS_S[kind]
            if pulse_duration_s < min_dur or pulse_duration_s > max_dur:
                reasons.append(
                    f"pulse_duration_out_of_bounds:{pulse_duration_s:.3f}s_not_in_[{min_dur:.2f},{max_dur:.2f}]"
                )

        # 2*f0 harmonic overtone check vs 1.5*f0 trough (skipped cleanly if 2*f0 > Nyquist)
        harmonic_prom_db: Optional[float] = None
        f_max = float(freqs[-1])
        f_2 = 2.0 * peak_f0_hz
        f_15 = 1.5 * peak_f0_hz
        if f_2 <= f_max:
            active_spec = np.mean(patch[:, best_start:best_end], axis=1)
            win = max(self.harmonic_window_hz, float(freqs[1] - freqs[0]) if freqs.size > 1 else 15.0)
            m_2f0 = np.abs(freqs - f_2) <= win
            m_15f0 = np.abs(freqs - f_15) <= win
            if np.any(m_2f0) and np.any(m_15f0):
                p_2f0 = float(np.max(active_spec[m_2f0]))
                p_15f0 = float(np.median(active_spec[m_15f0]))
                harmonic_prom_db = round(p_2f0 - p_15f0, 4)
                if harmonic_prom_db < self.min_harmonic_db:
                    reasons.append(f"harmonic_2f0_below_threshold:{harmonic_prom_db:.2f}dB")

        passed = len(reasons) == 0 and kind in ("toot", "quack")
        return PipingQAVerdict(
            passed=passed,
            kind=kind if passed else "rejected",
            peak_f0_hz=round(peak_f0_hz, 3),
            harmonic_prominence_db=harmonic_prom_db,
            pulse_duration_s=round(pulse_duration_s, 4),
            reasons=tuple(reasons),
        )


def _extract_group_value(sample: Any, field_name: str) -> Optional[str]:
    if isinstance(sample, dict):
        val = sample.get(field_name)
    else:
        val = getattr(sample, field_name, None)
    if val is None:
        return None
    cleaned = str(val).strip()
    return cleaned if cleaned else None


def _is_sample_synthetic(sample: Any) -> bool:
    if isinstance(sample, dict):
        return bool(sample.get("is_synthetic", False))
    return bool(getattr(sample, "is_synthetic", False))


class FoldInternalPipingAugmenter:
    """
    Leakage-proof fold-internal synthetic piping augmentation & real-only evaluation guard.

    Enforces:
      - Zero `apiary_id` / `hive_id` overlap between `train_fold` and `val_test_fold`.
      - All synthetic/GAN patches must pass `HarmonicityPhysicsQAFilter`.
      - Accepted patches are mixed with real hive hum/noise at SNR `[3.0, 15.0]` dB and
        tagged `is_synthetic=True`.
      - `evaluate_real_only()` raises `ValueError` if ANY synthetic sample enters evaluation.
    """

    def __init__(
        self,
        qa_filter: Optional[HarmonicityPhysicsQAFilter] = None,
        *,
        snr_range_db: Tuple[float, float] = (3.0, 15.0),
    ) -> None:
        low, high = float(snr_range_db[0]), float(snr_range_db[1])
        if not (math.isfinite(low) and math.isfinite(high) and low <= high):
            raise ValueError(f"Invalid snr_range_db: {snr_range_db}")
        self.qa_filter = qa_filter or HarmonicityPhysicsQAFilter(subspecies="scutellata")
        self.snr_range_db = (low, high)

    @staticmethod
    def assert_fold_disjointness(
        train_fold: Sequence[Any],
        val_test_fold: Sequence[Any],
    ) -> None:
        """Raise ValueError on ANY apiary_id or hive_id overlap between folds."""
        train_apiaries = {
            v for s in train_fold if (v := _extract_group_value(s, "apiary_id")) is not None
        }
        val_apiaries = {
            v for s in val_test_fold if (v := _extract_group_value(s, "apiary_id")) is not None
        }
        apiary_overlap = sorted(train_apiaries & val_apiaries)
        if apiary_overlap:
            raise ValueError(f"Apiary leakage detected between train and val/test folds: {apiary_overlap}")

        train_hives = {
            v for s in train_fold if (v := _extract_group_value(s, "hive_id")) is not None
        }
        val_hives = {
            v for s in val_test_fold if (v := _extract_group_value(s, "hive_id")) is not None
        }
        hive_overlap = sorted(train_hives & val_hives)
        if hive_overlap:
            raise ValueError(f"Hive leakage detected between train and val/test folds: {hive_overlap}")

    @staticmethod
    def mix_log_stft_at_snr(
        piping_db: np.ndarray,
        noise_db: np.ndarray,
        snr_db: float,
        *,
        eps: float = 1e-12,
    ) -> np.ndarray:
        """Mix signal and background noise log-STFT patches in linear power domain at `snr_db`."""
        sig_p = np.power(10.0, np.asarray(piping_db, dtype=np.float64) / 10.0)
        noi_p = np.power(10.0, np.asarray(noise_db, dtype=np.float64) / 10.0)
        if sig_p.shape != noi_p.shape:
            raise ValueError(f"Shape mismatch: piping {sig_p.shape} vs noise {noi_p.shape}")
        sig_mean = float(np.mean(sig_p))
        noi_mean = float(np.mean(noi_p))
        if sig_mean <= eps or noi_mean <= eps:
            return np.asarray(piping_db, dtype=np.float64).copy()
        desired_ratio = 10.0 ** (float(snr_db) / 10.0)
        scale = math.sqrt((noi_mean * desired_ratio) / sig_mean)
        mixed_p = np.maximum(noi_p + (scale * scale) * sig_p, eps)
        return 10.0 * np.log10(mixed_p)

    def augment_fold(
        self,
        train_fold: Sequence[Dict[str, Any]],
        val_test_fold: Sequence[Dict[str, Any]],
        candidate_synthetic_patches: Sequence[np.ndarray],
        *,
        freqs_hz: np.ndarray,
        hop_sec: float,
        seed: int = 42,
    ) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
        """
        Verify fold disjointness, QA-filter candidate synthetic patches, and mix
        accepted patches with real `train_fold` background noise patches.
        """
        self.assert_fold_disjointness(train_fold, val_test_fold)

        rng = np.random.default_rng(seed)
        bg_pool = [s for s in train_fold if not _is_sample_synthetic(s) and "patch_db" in s]
        accepted: List[Dict[str, Any]] = []
        rejected_reasons: Dict[str, int] = {}

        for idx, patch in enumerate(candidate_synthetic_patches):
            verdict = self.qa_filter.evaluate(patch, freqs_hz=freqs_hz, hop_sec=hop_sec)
            if not verdict.passed:
                for r in verdict.reasons:
                    rejected_reasons[r] = rejected_reasons.get(r, 0) + 1
                continue

            snr_db = float(rng.uniform(self.snr_range_db[0], self.snr_range_db[1]))
            if bg_pool:
                bg = bg_pool[int(rng.integers(0, len(bg_pool)))]
                mixed_db = self.mix_log_stft_at_snr(patch, bg["patch_db"], snr_db=snr_db)
                apiary_id = bg.get("apiary_id")
                hive_id = bg.get("hive_id")
            else:
                mixed_db = np.asarray(patch, dtype=np.float64).copy()
                apiary_id = None
                hive_id = None

            accepted.append(
                {
                    "id": f"synth_piping_{idx}",
                    "patch_db": mixed_db,
                    "label": verdict.kind,
                    "is_synthetic": True,
                    "snr_db": round(snr_db, 3),
                    "apiary_id": apiary_id,
                    "hive_id": hive_id,
                    "qa_verdict": verdict,
                }
            )

        stats = {
            "candidates": len(candidate_synthetic_patches),
            "accepted": len(accepted),
            "rejected": len(candidate_synthetic_patches) - len(accepted),
            "rejected_reasons": rejected_reasons,
        }
        return accepted, stats

    @staticmethod
    def evaluate_real_only(
        samples: Sequence[Any],
        score_fn: Callable[[Sequence[Any]], T],
    ) -> T:
        """
        Execute validation/test scoring while strictly blocking ANY synthetic clip.

        Raises ValueError immediately if any sample carries `is_synthetic=True`.
        """
        synthetic_count = sum(1 for s in samples if _is_sample_synthetic(s))
        if synthetic_count > 0:
            raise ValueError(
                f"Evaluation contamination blocked: {synthetic_count} synthetic sample(s) "
                "passed to evaluate_real_only()"
            )
        return score_fn(samples)


if TORCH_AVAILABLE:

    class BinaryFocalLoss(nn.Module):
        """Binary focal loss on raw logits (`gamma=2.0, alpha=0.75`)."""

        def __init__(self, gamma: float = 2.0, alpha: float = 0.75, reduction: str = "mean") -> None:
            super().__init__()
            self.gamma = float(gamma)
            self.alpha = float(alpha)
            self.reduction = reduction

        def forward(self, logits: torch.Tensor, targets: torch.Tensor) -> torch.Tensor:
            targets_f = targets.to(dtype=logits.dtype)
            bce = F.binary_cross_entropy_with_logits(logits, targets_f, reduction="none")
            probs = torch.sigmoid(logits)
            pt = torch.where(targets_f >= 0.5, probs, 1.0 - probs)
            alpha_t = torch.where(targets_f >= 0.5, self.alpha, 1.0 - self.alpha)
            loss = alpha_t * ((1.0 - pt).clamp(min=0.0) ** self.gamma) * bce
            if self.reduction == "sum":
                return loss.sum()
            if self.reduction == "none":
                return loss
            return loss.mean()

    class PipingCNNBiLSTM(nn.Module):
        """Lightweight 2D-CNN + BiLSTM detector for narrowband queen piping patches."""

        def __init__(self, num_classes: int = 1, hidden_size: int = 64, dropout: float = 0.2) -> None:
            super().__init__()
            self.cnn = nn.Sequential(
                nn.Conv2d(1, 16, kernel_size=3, padding=1),
                nn.BatchNorm2d(16),
                nn.ReLU(inplace=True),
                nn.MaxPool2d(kernel_size=(2, 1)),
                nn.Conv2d(16, 32, kernel_size=3, padding=1),
                nn.BatchNorm2d(32),
                nn.ReLU(inplace=True),
                nn.AdaptiveAvgPool2d((4, None)),
            )
            self.lstm = nn.LSTM(
                input_size=32 * 4,
                hidden_size=hidden_size,
                num_layers=1,
                batch_first=True,
                bidirectional=True,
            )
            self.dropout = nn.Dropout(dropout)
            self.head = nn.Linear(hidden_size * 2, num_classes)

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            # x: [B, 1, F, T]
            feat = self.cnn(x)  # [B, C, 4, T]
            b, c, f, t = feat.shape
            seq = feat.permute(0, 3, 1, 2).reshape(b, t, c * f)
            out, _ = self.lstm(seq)
            pooled = out.mean(dim=1)
            return self.head(self.dropout(pooled))


__all__ = [
    "FoldInternalPipingAugmenter",
    "HarmonicityPhysicsQAFilter",
    "PULSE_DURATION_BOUNDS_S",
    "PipingQAVerdict",
    "SUBSPECIES_BAND_PRESETS",
    "TORCH_AVAILABLE",
    "apply_wiener_15th_floor_gate",
    "compute_narrowband_stft",
]
if TORCH_AVAILABLE:
    __all__.extend(["BinaryFocalLoss", "PipingCNNBiLSTM"])
