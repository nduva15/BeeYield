"""
PRD-04 Edge Sound v5.0 Trainer — BC-ResNet-2 on 64-Band PCEN Spectrograms
=========================================================================
Trains a lightweight Broadcasted Residual Network (BC-ResNet-2, ~35k params)
on 64-band PCEN spectrograms with:
  - Multi-format audio loading (arbitrary sample rate -> 16 kHz polyphase
    resampling, stereo -> mono downmix, 8/16/24/32-bit PCM & float32 via
    soundfile with scipy/wave fallback)
  - Dryland noise-mix augmentation (wind rumble, iron-roof rain, 3.5-7.5 kHz
    cicada chorus, SpecAugment time/frequency masking, KTBH/Langstroth EQ tilt)
  - Random training crops + full-clip / sliding-window evaluation (no 6s truncation)
  - 6-head Multi-Label BCEWithLogitsLoss with train-only class-balanced pos_weight
  - Strict group-disjoint splitting (`apiary_id` / `hive_id`) with zero overlap
    across train, early-stopping val, calibration, and held-out test groups
  - Per-class Temperature Scaling fit exclusively on calibration groups and
    evaluated on held-out test groups (ECE + Brier release gate)
  - FP32 ONNX + Static INT8 QDQ export guarded by `evaluate_quantization_sensitivity_guard`

Usage:
    python ml/beesound_ai/training/train_bc_resnet2.py \
        --manifest data/sound_manifest.csv \
        --output-dir weights/beesound_v5 \
        --epochs 30
"""

from __future__ import annotations

import argparse
import copy
import json
import logging
import math
import sys
import wave
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from scipy.io import wavfile
from scipy.signal import resample_poly
from torch.utils.data import DataLoader, Dataset

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent.parent))
from ml.beehealth_ai.beehealth.ota_manager import (  # noqa: E402
    evaluate_quantization_sensitivity_guard,
)
from ml.beehealth_ai.beehealth.validation_al import (  # noqa: E402
    build_leakage_free_splits,
    compute_brier_score,
    verify_calibration_release_gate,
)
from ml.beesound_ai.beesound.dataset_registry import (  # noqa: E402
    TIER1_SINGLE_CLIP_LOHO_GATES,
    validate_manifest_corpora,
)
from ml.beesound_ai.beesound.pipeline_v5 import (  # noqa: E402
    AcousticConfig,
    EdgeSoundPipelineV5,
    build_mel_filterbank,
    compute_pcen,
    compute_stft_magnitude,
)

logger = logging.getLogger("beeyield.train_bc_resnet2")

LABELS = list(EdgeSoundPipelineV5.ONNX_LABELS)


def load_wav_mono_resampled(wav_path: Path, target_sr: int) -> np.ndarray:
    """
    Safely loads 8/16/24/32-bit PCM or float WAV/FLAC audio, downmixes multi-channel
    audio to mono, and applies anti-aliased polyphase resampling to `target_sr`.
    """
    wav: Optional[np.ndarray] = None
    sr: int = 0

    try:
        import soundfile as sf  # type: ignore

        data, sr_sf = sf.read(str(wav_path), dtype="float32", always_2d=True)
        wav = np.mean(data, axis=1, dtype=np.float64)
        sr = int(sr_sf)
    except Exception as sf_exc:
        logger.debug("soundfile read fallback for %s: %s", wav_path.name, sf_exc)

    if wav is None:
        try:
            sr_sc, data = wavfile.read(str(wav_path))
            sr = int(sr_sc)
            arr = np.asarray(data)
            if arr.ndim > 1:
                arr = np.mean(arr.astype(np.float64), axis=1)
            else:
                arr = arr.astype(np.float64)
            if np.issubdtype(data.dtype, np.unsignedinteger):
                mid = float(np.iinfo(data.dtype).max + 1) / 2.0
                wav = (arr - mid) / max(mid, 1.0)
            elif np.issubdtype(data.dtype, np.signedinteger):
                max_abs = float(abs(np.iinfo(data.dtype).min))
                wav = arr / max(max_abs, 1.0)
            else:
                wav = arr
        except Exception as sc_exc:
            logger.debug("scipy wavfile fallback to stdlib wave for %s: %s", wav_path.name, sc_exc)
            with wave.open(str(wav_path), "rb") as wf:
                sr = int(wf.getframerate())
                n_channels = max(1, int(wf.getnchannels()))
                sampwidth = int(wf.getsampwidth())
                raw = wf.readframes(wf.getnframes())
            if sampwidth == 1:
                samples = (np.frombuffer(raw, dtype=np.uint8).astype(np.float64) - 128.0) / 128.0
            elif sampwidth == 2:
                samples = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
            elif sampwidth == 3:
                raw_u8 = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
                padded = np.zeros((raw_u8.shape[0], 4), dtype=np.uint8)
                padded[:, 1:4] = raw_u8
                samples = (padded.view("<i4").reshape(-1) >> 8).astype(np.float64) / 8388608.0
            elif sampwidth == 4:
                samples = np.frombuffer(raw, dtype="<i4").astype(np.float64) / 2147483648.0
            else:
                raise ValueError(f"Unsupported WAV sample width {sampwidth} bytes in {wav_path}") from sc_exc
            if n_channels > 1:
                samples = samples.reshape(-1, n_channels).mean(axis=1)
            wav = samples

    wav = np.nan_to_num(np.asarray(wav, dtype=np.float64), nan=0.0, posinf=0.0, neginf=0.0)
    if wav.size == 0:
        return np.zeros(target_sr, dtype=np.float64)
    if sr > 0 and sr != target_sr:
        g = math.gcd(sr, target_sr)
        wav = resample_poly(wav, target_sr // g, sr // g).astype(np.float64)
    return wav


def _apply_cavity_eq_tilt(wav: np.ndarray, sr: int, tilt_db_per_oct: float) -> np.ndarray:
    """Applies a gentle spectral tilt simulating KTBH/Log vs. Langstroth hive cavity acoustics."""
    if wav.size < 32 or abs(tilt_db_per_oct) < 1e-3:
        return wav
    spec = np.fft.rfft(wav)
    freqs = np.fft.rfftfreq(wav.size, d=1.0 / float(sr))
    ref_hz = 300.0
    octaves = np.log2(np.maximum(freqs, 40.0) / ref_hz)
    gain_db = np.clip(tilt_db_per_oct * octaves, -6.0, 6.0)
    gain_lin = np.power(10.0, gain_db / 20.0)
    gain_lin[0] = 1.0
    return np.fft.irfft(spec * gain_lin, n=wav.size).astype(np.float64)


def augment_dryland_waveform(
    wav: np.ndarray,
    sr: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Simulates Kenyan dryland noise (wind rumble, iron-roof rain, cicadas, cavity EQ tilt)."""
    out = wav.astype(np.float64).copy()
    t = np.arange(out.size, dtype=np.float64) / float(sr)

    # Random gain (-6 dB to +6 dB)
    out *= float(10.0 ** (rng.uniform(-6.0, 6.0) / 20.0))

    # 40% chance: KTBH / Log / Langstroth cavity resonance EQ tilt (-2.5 to +2.5 dB/oct)
    if rng.random() < 0.40:
        out = _apply_cavity_eq_tilt(out, sr, float(rng.uniform(-2.5, 2.5)))

    # 35% chance: low-frequency wind gust rumble (25-80 Hz)
    if rng.random() < 0.35:
        freq = rng.uniform(25.0, 75.0)
        amp = rng.uniform(0.02, 0.12)
        out += amp * np.sin(2.0 * math.pi * freq * t) * (0.5 + 0.5 * np.sin(2.0 * math.pi * 0.4 * t))

    # 25% chance: broadband rain-on-iron-roof noise
    if rng.random() < 0.25:
        out += rng.uniform(0.005, 0.04) * rng.normal(size=out.size)

    # 30% chance: 4.0-6.5 kHz cicada / cricket chirp
    if rng.random() < 0.30:
        c_freq = rng.uniform(4000.0, 6500.0)
        env = (np.sin(2.0 * math.pi * rng.uniform(3.0, 8.0) * t) > 0).astype(np.float64)
        out += rng.uniform(0.02, 0.10) * env * np.sin(2.0 * math.pi * c_freq * t)

    return np.clip(out, -1.0, 1.0)


def spec_augment(pcen: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Applies lightweight SpecAugment (1 freq mask + 1 time mask)."""
    out = pcen.copy()
    n_mels, n_frames = out.shape
    f_w = int(rng.integers(2, max(3, n_mels // 8)))
    f0 = int(rng.integers(0, max(1, n_mels - f_w)))
    out[f0 : f0 + f_w, :] = 0.0
    if n_frames > 16:
        t_w = int(rng.integers(4, max(5, n_frames // 8)))
        t0 = int(rng.integers(0, max(1, n_frames - t_w)))
        out[:, t0 : t0 + t_w] = 0.0
    return out


def _raised_cosine_envelope(n_samples: int, fade_samples: int) -> np.ndarray:
    env = np.ones(n_samples, dtype=np.float64)
    if n_samples <= 0:
        return env
    fade = min(max(fade_samples, 1), n_samples // 2)
    ramp = 0.5 * (1.0 - np.cos(math.pi * np.arange(fade, dtype=np.float64) / float(fade)))
    env[:fade] *= ramp
    env[-fade:] *= ramp[::-1]
    return env


def _synth_fm_harmonic_syllable(
    n_samples: int,
    sample_rate: int,
    f_start_hz: float,
    f_end_hz: float,
    rng: np.random.Generator,
    fade_s: float = 0.012,
) -> np.ndarray:
    """Synthesizes a single FM-swept harmonic syllable (f0 + 2nd + 3rd harmonics)."""
    if n_samples <= 4:
        return np.zeros(max(n_samples, 0), dtype=np.float64)
    u = np.linspace(0.0, 1.0, n_samples, endpoint=False)
    vibrato = 4.0 * np.sin(2.0 * math.pi * float(rng.uniform(4.0, 8.0)) * u)
    f_inst = f_start_hz + (f_end_hz - f_start_hz) * np.power(u, 0.75) + vibrato
    f_inst = np.clip(f_inst, 80.0, 0.45 * float(sample_rate))
    phase = 2.0 * math.pi * np.cumsum(f_inst) / float(sample_rate)
    phase += float(rng.uniform(0.0, 2.0 * math.pi))

    sig = (
        1.00 * np.sin(phase)
        + float(rng.uniform(0.38, 0.55)) * np.sin(2.0 * phase)
        + float(rng.uniform(0.16, 0.30)) * np.sin(3.0 * phase)
    )
    fade_samples = max(4, int(round(fade_s * float(sample_rate))))
    return sig * _raised_cosine_envelope(n_samples, fade_samples)


def _synthesize_dryland_hive_noise(
    n_samples: int,
    sample_rate: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Synthesizes an A. m. scutellata dryland brood-hum + 1/f wind background floor."""
    t = np.arange(n_samples, dtype=np.float64) / float(sample_rate)
    hum_f0 = float(rng.uniform(220.0, 275.0))
    hum = (
        0.10 * np.sin(2.0 * math.pi * hum_f0 * t)
        + 0.04 * np.sin(2.0 * math.pi * 2.0 * hum_f0 * t)
        + 0.015 * np.sin(2.0 * math.pi * 3.0 * hum_f0 * t)
    )
    white = rng.normal(0.0, 1.0, size=n_samples)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n_samples, d=1.0 / float(sample_rate))
    pink_scale = 1.0 / np.sqrt(np.maximum(freqs, 25.0))
    pink_scale[0] = 0.0
    pink = np.fft.irfft(spec * pink_scale, n=n_samples)
    pink = pink / max(float(np.std(pink)), 1e-8) * 0.02
    thermal = 0.008 * rng.normal(0.0, 1.0, size=n_samples)
    return hum + pink + thermal


def synthesize_michelsen_piping_sample(
    sample_rate: int = 16000,
    duration_s: float = 12.0,
    piping_type: str = "tooting",
    background_waveform: Optional[np.ndarray] = None,
    rng: Optional[np.random.Generator] = None,
    snr_db: Optional[float] = None,
) -> np.ndarray:
    """
    Physics-grounded parametric A. m. scutellata queen piping synthesizer
    (Michelsen et al., 1986; anti-GAN-mode-collapse, train-only post-split).

    Generates:
      - `tooting`: 380-520 Hz FM sweep + 2nd/3rd harmonics with 0.5-1.5 s long
        syllable followed by 0.2-0.3 s short syllables.
      - `quacking`: 0.15-0.25 s train(s) of 0.05 s pulses (260-360 Hz FM sweep
        + 2nd/3rd harmonics).
      - `both`: combined tooting + quacking sequence.
    Mixed onto `background_waveform` (or synthetic dryland hive noise floor).
    """
    gen = rng if rng is not None else np.random.default_rng(42)
    sr = int(sample_rate)
    n_samples = max(int(round(float(duration_s) * sr)), sr)
    kind = (piping_type or "tooting").strip().lower()
    if kind not in {"tooting", "quacking", "both"}:
        raise ValueError(f"Unsupported piping_type={piping_type!r}; expected 'tooting', 'quacking', or 'both'.")

    if background_waveform is not None and background_waveform.size > 0:
        bg = np.asarray(background_waveform, dtype=np.float64).reshape(-1)
        if bg.size < n_samples:
            reps = int(math.ceil(n_samples / float(bg.size)))
            bg = np.tile(bg, reps)[:n_samples]
        elif bg.size > n_samples:
            start = int(gen.integers(0, bg.size - n_samples + 1))
            bg = bg[start : start + n_samples]
        bg = bg.copy()
    else:
        bg = _synthesize_dryland_hive_noise(n_samples, sr, gen)

    piping = np.zeros(n_samples, dtype=np.float64)

    def _add_toot_bout(cursor_s: float) -> float:
        long_dur = float(gen.uniform(0.50, 1.50))
        f_hi = float(gen.uniform(445.0, 520.0))
        f_lo = float(gen.uniform(380.0, min(435.0, f_hi - 20.0)))
        s0 = int(round(cursor_s * sr))
        n_long = int(round(long_dur * sr))
        if s0 + n_long <= n_samples:
            piping[s0 : s0 + n_long] += _synth_fm_harmonic_syllable(
                n_long, sr, f_hi, f_lo, gen, fade_s=0.015
            )
        cursor_s += long_dur + float(gen.uniform(0.18, 0.35))

        n_short = int(gen.integers(2, 5))
        for _ in range(n_short):
            short_dur = float(gen.uniform(0.20, 0.30))
            n_sh = int(round(short_dur * sr))
            idx = int(round(cursor_s * sr))
            if idx + n_sh > n_samples:
                break
            f_s_hi = float(gen.uniform(430.0, 505.0))
            f_s_lo = float(gen.uniform(380.0, min(425.0, f_s_hi - 15.0)))
            piping[idx : idx + n_sh] += _synth_fm_harmonic_syllable(
                n_sh, sr, f_s_hi, f_s_lo, gen, fade_s=0.012
            )
            cursor_s += short_dur + float(gen.uniform(0.14, 0.28))
        return cursor_s

    def _add_quack_trains(start_s: float) -> None:
        cursor_s = start_s
        n_trains = int(gen.integers(2, 5))
        for _ in range(n_trains):
            train_dur = float(gen.uniform(0.15, 0.25))
            train_end = cursor_s + train_dur
            if int(round(train_end * sr)) > n_samples:
                break
            pulse_cursor = cursor_s
            while pulse_cursor + 0.05 <= train_end + 1e-6:
                p_samples = int(round(0.05 * sr))
                idx = int(round(pulse_cursor * sr))
                if idx + p_samples > n_samples:
                    break
                qf_hi = float(gen.uniform(310.0, 365.0))
                qf_lo = float(gen.uniform(255.0, qf_hi - 15.0))
                piping[idx : idx + p_samples] += _synth_fm_harmonic_syllable(
                    p_samples, sr, qf_hi, qf_lo, gen, fade_s=0.005
                )
                pulse_cursor += 0.05 + float(gen.uniform(0.012, 0.025))
            cursor_s = train_end + float(gen.uniform(0.25, 0.55))

    if kind == "tooting":
        _add_toot_bout(float(gen.uniform(0.5, min(2.0, max(0.6, duration_s * 0.2)))))
    elif kind == "quacking":
        _add_quack_trains(float(gen.uniform(0.4, min(2.0, max(0.5, duration_s * 0.2)))))
    else:
        after_toot_s = _add_toot_bout(float(gen.uniform(0.4, min(1.5, max(0.5, duration_s * 0.15)))))
        quack_start = min(after_toot_s + 0.3, max(0.5, duration_s - 2.5))
        _add_quack_trains(quack_start)

    active_mask = np.abs(piping) > 1e-6
    piping_rms = float(np.sqrt(np.mean(piping[active_mask] ** 2))) if np.any(active_mask) else 0.0
    bg_rms = max(float(np.sqrt(np.mean(bg * bg))), 1e-4)
    target_snr = float(snr_db) if snr_db is not None else float(gen.uniform(5.0, 14.0))
    if piping_rms > 1e-8:
        desired_rms = bg_rms * (10.0 ** (target_snr / 20.0))
        piping = piping * (desired_rms / piping_rms)

    return np.clip(bg + piping, -1.0, 1.0)


def compute_effective_training_priors(
    pos_counts: Sequence[float],
    neg_counts: Sequence[float],
    pos_weights: Sequence[float],
) -> Dict[str, Dict[str, float]]:
    """
    Computes exact post-`pos_weight` effective training priors (`w * N_+ / (w * N_+ + N_-)`)
    so `multimodal_fusion.py` (`source_prior`) corrects base-rate shift mathematically.
    """
    source_prior: Dict[str, float] = {}
    raw_prev: Dict[str, float] = {}
    weights_map: Dict[str, float] = {}
    for c, label in enumerate(LABELS):
        n_pos = max(float(pos_counts[c]), 0.0)
        n_neg = max(float(neg_counts[c]), 0.0)
        w = max(float(pos_weights[c]), 1e-6)
        total = n_pos + n_neg
        raw_p = (n_pos / total) if total > 0.0 else 0.5
        eff_denom = w * n_pos + n_neg
        eff_p = (w * n_pos / eff_denom) if eff_denom > 0.0 else 0.5
        eff_p = float(min(max(eff_p, 1e-4), 1.0 - 1e-4))
        source_prior[label] = round(eff_p, 6)
        raw_prev[label] = round(float(min(max(raw_p, 1e-4), 1.0 - 1e-4)), 6)
        weights_map[label] = round(w, 6)

    return {
        "source_prior": source_prior,
        "training_prior": dict(source_prior),
        "raw_training_prevalence": raw_prev,
        "pos_weight": weights_map,
    }


def build_train_only_michelsen_samples(
    train_df: pd.DataFrame,
    cfg: AcousticConfig,
    ratio: float = 0.15,
    seed: int = 42,
    disallowed_groups: Optional[Sequence[str]] = None,
    group_key: Optional[str] = None,
) -> Tuple[List[Tuple[np.ndarray, np.ndarray]], Dict[str, Any]]:
    """
    Generates train-only parametric Michelsen piping waveforms strictly AFTER
    hive-disjoint splitting, mixing onto real `train_df` dryland hive backgrounds.
    """
    if group_key and disallowed_groups and group_key in train_df.columns:
        train_groups = set(train_df[group_key].astype(str).tolist())
        overlap = train_groups.intersection(set(disallowed_groups))
        if overlap:
            raise AssertionError(f"Train-only piping synthesis detected group leakage: {sorted(overlap)}")

    if len(train_df) == 0 or ratio <= 0.0:
        return [], {"enabled": False, "count": 0}

    rng = np.random.default_rng(seed)
    n_synth = max(1, int(math.ceil(float(ratio) * len(train_df))))
    duration_s = max(float(getattr(cfg, "clip_duration_s", 12.0)), 6.0)
    samples: List[Tuple[np.ndarray, np.ndarray]] = []
    counts_by_type = {"tooting": 0, "quacking": 0, "both": 0}

    for i in range(n_synth):
        bg_row = train_df.iloc[int(rng.integers(0, len(train_df)))]
        bg_path = Path(str(bg_row["wav_path"]))
        bg_wav = (
            load_wav_mono_resampled(bg_path, cfg.sample_rate)
            if bg_path.exists()
            else None
        )
        kind = ("tooting", "quacking", "both")[i % 3]
        counts_by_type[kind] += 1
        wav = synthesize_michelsen_piping_sample(
            sample_rate=cfg.sample_rate,
            duration_s=duration_s,
            piping_type=kind,
            background_waveform=bg_wav,
            rng=rng,
        )
        y = np.zeros(len(LABELS), dtype=np.float32)
        if kind in ("tooting", "both"):
            y[LABELS.index("queen_tooting")] = 1.0
        if kind in ("quacking", "both"):
            y[LABELS.index("queen_quacking")] = 1.0
        samples.append((wav, y))

    return samples, {
        "enabled": True,
        "count": len(samples),
        "ratio": float(ratio),
        "counts_by_type": counts_by_type,
        "train_only_post_split": True,
    }


class BroadcastedResidualBlock(nn.Module):
    """Lightweight BC-ResNet block (2D freq depthwise -> avg-pool -> 1D temporal conv -> broadcast)."""

    def __init__(self, in_ch: int, out_ch: int, stride: Tuple[int, int] = (1, 1)):
        super().__init__()
        self.proj = (
            nn.Sequential(
                nn.Conv2d(in_ch, out_ch, kernel_size=1, stride=stride, bias=False),
                nn.BatchNorm2d(out_ch),
            )
            if (in_ch != out_ch or stride != (1, 1))
            else nn.Identity()
        )
        self.f_conv = nn.Sequential(
            nn.Conv2d(in_ch, out_ch, kernel_size=(3, 1), stride=stride, padding=(1, 0), bias=False),
            nn.BatchNorm2d(out_ch),
            nn.SiLU(inplace=True),
        )
        self.t_conv = nn.Sequential(
            nn.Conv1d(out_ch, out_ch, kernel_size=3, padding=1, groups=out_ch, bias=False),
            nn.BatchNorm1d(out_ch),
            nn.SiLU(inplace=True),
            nn.Conv1d(out_ch, out_ch, kernel_size=1, bias=False),
        )
        self.act = nn.SiLU(inplace=True)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        residual = self.proj(x)
        f_out = self.f_conv(x)
        t_feat = f_out.mean(dim=2)  # Pool over frequency -> [B, C, T]
        t_out = self.t_conv(t_feat).unsqueeze(2)  # Broadcast back over frequency
        return self.act(residual + f_out + t_out)


class BCResNet2(nn.Module):
    """Edge-ready BC-ResNet-2 for [B, 1, 64, T] PCEN spectrograms."""

    def __init__(self, num_classes: int = 6, base_ch: int = 16):
        super().__init__()
        self.stem = nn.Sequential(
            nn.Conv2d(1, base_ch, kernel_size=(5, 5), stride=(2, 2), padding=(2, 2), bias=False),
            nn.BatchNorm2d(base_ch),
            nn.SiLU(inplace=True),
        )
        self.stage1 = BroadcastedResidualBlock(base_ch, base_ch)
        self.stage2 = BroadcastedResidualBlock(base_ch, base_ch * 2, stride=(2, 2))
        self.stage3 = BroadcastedResidualBlock(base_ch * 2, base_ch * 3, stride=(2, 2))
        self.stage4 = BroadcastedResidualBlock(base_ch * 3, base_ch * 4, stride=(2, 2))
        self.head = nn.Sequential(
            nn.AdaptiveAvgPool2d((1, 1)),
            nn.Flatten(),
            nn.Dropout(0.2),
            nn.Linear(base_ch * 4, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.stem(x)
        x = self.stage1(x)
        x = self.stage2(x)
        x = self.stage3(x)
        x = self.stage4(x)
        return self.head(x)


def _fit_single_temperature(logits_1d: np.ndarray, targets_1d: np.ndarray) -> float:
    """Fits scalar temperature T in [0.1, 10.0] minimizing binary NLL for one class."""
    l_t = torch.tensor(logits_1d, dtype=torch.float32)
    y_t = torch.tensor(targets_1d, dtype=torch.float32)
    log_t = torch.zeros(1, requires_grad=True)
    opt = torch.optim.LBFGS([log_t], lr=0.1, max_iter=40)
    bce = nn.BCEWithLogitsLoss()

    def closure() -> torch.Tensor:
        opt.zero_grad()
        loss = bce(l_t / torch.exp(log_t).clamp(0.1, 10.0), y_t)
        loss.backward()
        return loss

    opt.step(closure)
    return round(float(torch.exp(log_t).clamp(0.1, 10.0).item()), 4)


def fit_temperature_scales(
    cal_logits: np.ndarray,
    cal_targets: np.ndarray,
    eval_logits: Optional[np.ndarray] = None,
    eval_targets: Optional[np.ndarray] = None,
) -> Tuple[Dict[str, float], Dict[str, float]]:
    """
    Fits per-class scalar temperature T > 0 on `cal_logits`/`cal_targets` and
    computes 10-bin ECE strictly on `eval_logits`/`eval_targets` (falling back
    to calibration arrays only if no separate eval arrays are supplied).
    """
    temps: Dict[str, float] = {}
    eces: Dict[str, float] = {}
    e_logits = cal_logits if eval_logits is None else eval_logits
    e_targets = cal_targets if eval_targets is None else eval_targets

    for c, label in enumerate(LABELS):
        temp_val = _fit_single_temperature(cal_logits[:, c], cal_targets[:, c])
        probs = _sigmoid_np(e_logits[:, c] / max(temp_val, 0.05))
        temps[label] = temp_val
        eces[label] = round(_compute_ece_10bin(probs, e_targets[:, c]), 4)
    return temps, eces


def _sigmoid_np(x: np.ndarray) -> np.ndarray:
    clipped = np.clip(np.asarray(x, dtype=np.float64), -30.0, 30.0)
    return 1.0 / (1.0 + np.exp(-clipped))


def _apply_temperature_scales(logits: np.ndarray, temps: Dict[str, float]) -> np.ndarray:
    probs = np.zeros_like(logits, dtype=np.float64)
    for c, label in enumerate(LABELS):
        t_val = max(float(temps.get(label, 1.0)), 0.05)
        probs[:, c] = _sigmoid_np(logits[:, c] / t_val)
    return probs


def _compute_ece_10bin(probs: np.ndarray, y_true: np.ndarray) -> float:
    bins = np.linspace(0.0, 1.0, 11)
    ece = 0.0
    n = max(len(probs), 1)
    for i in range(10):
        mask = (probs >= bins[i]) & (probs < bins[i + 1] if i < 9 else probs <= bins[i + 1])
        if np.any(mask):
            ece += (float(np.sum(mask)) / n) * abs(float(np.mean(y_true[mask])) - float(np.mean(probs[mask])))
    return float(ece)


def _compute_multilabel_macro_f1(probs: np.ndarray, targets: np.ndarray, threshold: float = 0.5) -> Tuple[float, Dict[str, float]]:
    per_class: Dict[str, float] = {}
    active_f1s: List[float] = []
    for c, label in enumerate(LABELS):
        y_true = (targets[:, c] >= 0.5).astype(np.int32)
        y_pred = (probs[:, c] >= threshold).astype(np.int32)
        tp = int(np.sum((y_true == 1) & (y_pred == 1)))
        fp = int(np.sum((y_true == 0) & (y_pred == 1)))
        fn = int(np.sum((y_true == 1) & (y_pred == 0)))
        denom = 2 * tp + fp + fn
        f1 = (2.0 * tp / denom) if denom > 0 else 0.0
        per_class[label] = round(f1, 4)
        if int(np.sum(y_true)) > 0:
            active_f1s.append(f1)
    macro = float(np.mean(active_f1s)) if active_f1s else 0.0
    return round(macro, 4), per_class


def export_onnx(model: nn.Module, output_path: Path, n_frames: int = 938) -> None:
    model_cpu = model.to("cpu").eval()
    dummy = torch.randn(1, 1, 64, n_frames)
    torch.onnx.export(
        model_cpu,
        dummy,
        str(output_path),
        input_names=["pcen"],
        output_names=["logits"],
        dynamic_axes={"pcen": {0: "batch", 3: "frames"}, "logits": {0: "batch"}},
        opset_version=17,
    )
    print(f"Exported BC-ResNet-2 FP32 ONNX to {output_path}")


def export_static_int8_qdq(
    fp32_onnx_path: Path,
    int8_onnx_path: Path,
    cal_dataset: "PcenAudioDataset",
    eval_dataset: "PcenAudioDataset",
    temps: Dict[str, float],
    fp32_macro_f1: float,
    fp32_mean_ece: float,
    eval_window_frames: int = 938,
    max_cal_samples: int = 128,
) -> Dict[str, Any]:
    """
    Exports a Static INT8 QDQ ONNX artifact calibrated strictly on `cal_dataset`
    and verifies quantization fidelity on `eval_dataset` using PRD-03's
    `evaluate_quantization_sensitivity_guard`.
    """
    try:
        import onnxruntime as ort  # type: ignore
        from onnxruntime.quantization import (  # type: ignore
            CalibrationDataReader,
            QuantFormat,
            QuantType,
            quantize_static,
        )
    except ImportError:
        return {
            "exported": False,
            "reason": "onnxruntime / onnxruntime.quantization not installed",
            "sensitivity_guard": None,
        }

    class _PcenCalReader(CalibrationDataReader):
        def __init__(self, ds: "PcenAudioDataset", limit: int) -> None:
            self._items: List[Dict[str, np.ndarray]] = []
            for idx in range(min(len(ds), limit)):
                x_t, _ = ds[idx]
                arr = x_t.numpy()[None, :, :, :].astype(np.float32)
                if arr.shape[3] > eval_window_frames:
                    arr = arr[:, :, :, :eval_window_frames]
                self._items.append({"pcen": arr})
            self._iter = iter(self._items)

        def get_next(self) -> Optional[Dict[str, np.ndarray]]:
            return next(self._iter, None)

        def rewind(self) -> None:
            self._iter = iter(self._items)

    quantize_static(
        model_input=str(fp32_onnx_path),
        model_output=str(int8_onnx_path),
        calibration_data_reader=_PcenCalReader(cal_dataset, max_cal_samples),
        quant_format=QuantFormat.QDQ,
        activation_type=QuantType.QInt8,
        weight_type=QuantType.QInt8,
    )

    sess = ort.InferenceSession(str(int8_onnx_path), providers=["CPUExecutionProvider"])
    inp_name = sess.get_inputs()[0].name
    int8_logits_list: List[np.ndarray] = []
    targets_list: List[np.ndarray] = []
    for idx in range(len(eval_dataset)):
        x_t, y_t = eval_dataset[idx]
        pcen = x_t.numpy()  # [1, 64, T]
        t_len = pcen.shape[2]
        if t_len <= eval_window_frames:
            logits = sess.run(None, {inp_name: pcen[None, :, :, :].astype(np.float32)})[0][0]
        else:
            stride = max(1, eval_window_frames // 2)
            chunks = []
            for start in range(0, t_len - eval_window_frames + 1, stride):
                chunk = pcen[:, :, start : start + eval_window_frames]
                chunks.append(sess.run(None, {inp_name: chunk[None, :, :, :].astype(np.float32)})[0][0])
            if (t_len - eval_window_frames) % stride != 0:
                chunk = pcen[:, :, -eval_window_frames:]
                chunks.append(sess.run(None, {inp_name: chunk[None, :, :, :].astype(np.float32)})[0][0])
            logits = np.mean(np.stack(chunks, axis=0), axis=0)
        int8_logits_list.append(np.asarray(logits, dtype=np.float64))
        targets_list.append(y_t.numpy().astype(np.float64))

    int8_logits = np.stack(int8_logits_list, axis=0)
    targets_np = np.stack(targets_list, axis=0)
    int8_probs = _apply_temperature_scales(int8_logits, temps)
    int8_macro_f1, _ = _compute_multilabel_macro_f1(int8_probs, targets_np)
    int8_mean_ece = float(
        np.mean([_compute_ece_10bin(int8_probs[:, c], targets_np[:, c]) for c in range(len(LABELS))])
    )
    guard = evaluate_quantization_sensitivity_guard(
        fp32_macro_f1=fp32_macro_f1,
        int8_macro_f1=int8_macro_f1,
        fp32_ece=fp32_mean_ece,
        int8_ece=int8_mean_ece,
    )
    print(f"Exported Static INT8 QDQ ONNX to {int8_onnx_path} (guard passed={guard['passed']})")
    return {
        "exported": True,
        "path": str(int8_onnx_path),
        "int8_macro_f1": round(int8_macro_f1, 4),
        "int8_mean_ece_10bin": round(int8_mean_ece, 4),
        "sensitivity_guard": guard,
    }


class PcenAudioDataset(Dataset):
    """
    PCEN spectrogram dataset supporting:
      - Safe multi-format WAV loading (16 kHz mono float64)
      - Random `target_frames` crops when `augment=True`
      - Full-clip PCEN preservation (no 6s truncation) when `augment=False`
    """

    def __init__(
        self,
        df: pd.DataFrame,
        cfg: AcousticConfig,
        augment: bool = False,
        target_frames: Optional[int] = 375,
        seed: int = 42,
        extra_samples: Optional[Sequence[Tuple[np.ndarray, np.ndarray]]] = None,
    ):
        self.df = df.reset_index(drop=True)
        self.cfg = cfg
        self.augment = augment
        self.target_frames = target_frames
        self.extra_samples: List[Tuple[np.ndarray, np.ndarray]] = list(extra_samples or ())
        self.mel_fb = build_mel_filterbank(
            cfg.sample_rate, cfg.narrow_n_fft, cfg.n_mels, cfg.mel_fmin, cfg.mel_fmax
        )
        self.base_seed = int(seed)
        self._rng = np.random.default_rng(self.base_seed)

    def _get_rng(self) -> np.random.Generator:
        worker_info = torch.utils.data.get_worker_info()
        if worker_info is None:
            return self._rng
        attr = f"_worker_rng_{worker_info.id}"
        rng = getattr(self, attr, None)
        if rng is None:
            rng = np.random.default_rng(self.base_seed + worker_info.id * 9973)
            setattr(self, attr, rng)
        return rng

    def __len__(self) -> int:
        return len(self.df) + len(self.extra_samples)

    def __getitem__(self, idx: int) -> Tuple[torch.Tensor, torch.Tensor]:
        rng = self._get_rng()
        if idx < len(self.df):
            row = self.df.iloc[idx]
            wav = load_wav_mono_resampled(Path(str(row["wav_path"])), self.cfg.sample_rate)
            y = np.array([float(row.get(lbl, 0.0)) for lbl in LABELS], dtype=np.float32)
        else:
            wav_raw, y_raw = self.extra_samples[idx - len(self.df)]
            wav = np.asarray(wav_raw, dtype=np.float64).copy()
            y = np.asarray(y_raw, dtype=np.float32).copy()

        if self.augment:
            wav = augment_dryland_waveform(wav, self.cfg.sample_rate, rng)

        mag, _ = compute_stft_magnitude(
            wav, self.cfg.sample_rate, self.cfg.narrow_n_fft, self.cfg.narrow_hop
        )
        pcen = compute_pcen(
            self.mel_fb @ (mag * mag),
            self.cfg.sample_rate,
            self.cfg.narrow_hop,
            gain=self.cfg.pcen_gain,
            bias=self.cfg.pcen_bias,
            power=self.cfg.pcen_power,
            time_constant_s=self.cfg.pcen_time_constant_s,
            eps=self.cfg.pcen_eps,
        )

        if self.target_frames is not None:
            if pcen.shape[1] < self.target_frames:
                pcen = np.pad(pcen, ((0, 0), (0, self.target_frames - pcen.shape[1])))
            elif pcen.shape[1] > self.target_frames:
                if self.augment:
                    start = int(rng.integers(0, pcen.shape[1] - self.target_frames + 1))
                else:
                    start = 0
                pcen = pcen[:, start : start + self.target_frames]
        elif pcen.shape[1] < 16:
            pcen = np.pad(pcen, ((0, 0), (0, 16 - pcen.shape[1])))

        if self.augment:
            pcen = spec_augment(pcen, rng)

        return torch.from_numpy(np.ascontiguousarray(pcen[None, :, :], dtype=np.float32)), torch.from_numpy(y)


def predict_dataset_logits(
    model: nn.Module,
    dataset: PcenAudioDataset,
    device: torch.device,
    eval_window_frames: int = 938,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Evaluates full-length audio clips without truncation. Clips longer than
    `eval_window_frames` (~15 s at 16 kHz / hop 256) are scored via 50%-overlapping
    sliding-window logit averaging to match `EdgeSoundPipelineV5` runtime.
    """
    model.eval()
    logits_all: List[np.ndarray] = []
    targets_all: List[np.ndarray] = []
    with torch.no_grad():
        for idx in range(len(dataset)):
            x_t, y_t = dataset[idx]  # [1, 64, T]
            t_len = int(x_t.shape[2])
            if t_len <= eval_window_frames:
                out = model(x_t.unsqueeze(0).to(device)).cpu().numpy()[0]
            else:
                stride = max(1, eval_window_frames // 2)
                chunk_logits: List[np.ndarray] = []
                for start in range(0, t_len - eval_window_frames + 1, stride):
                    chunk = x_t[:, :, start : start + eval_window_frames].unsqueeze(0).to(device)
                    chunk_logits.append(model(chunk).cpu().numpy()[0])
                if (t_len - eval_window_frames) % stride != 0:
                    chunk = x_t[:, :, -eval_window_frames:].unsqueeze(0).to(device)
                    chunk_logits.append(model(chunk).cpu().numpy()[0])
                out = np.mean(np.stack(chunk_logits, axis=0), axis=0)
            logits_all.append(np.asarray(out, dtype=np.float64))
            targets_all.append(y_t.numpy().astype(np.float64))
    return np.stack(logits_all, axis=0), np.stack(targets_all, axis=0)


def build_group_disjoint_dataframes(
    df: pd.DataFrame,
    fold_idx: int = 0,
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, Dict[str, Any]]:
    """
    Builds leakage-free group-disjoint splits (`train`, `val`, `cal`, `test`)
    using `build_leakage_free_splits` grouped by `apiary_id` (preferred) or `hive_id`.
    Raises ValueError if fewer than 3 unique groups are present.
    """
    group_key: Optional[str] = None
    for candidate in ("apiary_id", "hive_id"):
        if candidate in df.columns:
            cleaned = df[candidate].fillna("").astype(str).str.strip()
            if cleaned[cleaned != ""].nunique() >= 3:
                group_key = candidate
                break

    if group_key is None:
        raise ValueError(
            "Leakage-free splitting requires 'apiary_id' or 'hive_id' with at least 3 distinct non-empty groups."
        )

    work_df = df.copy()
    work_df[group_key] = work_df[group_key].fillna("").astype(str).str.strip()
    work_df = work_df[work_df[group_key] != ""].reset_index(drop=True)

    unique_groups = sorted(work_df[group_key].unique().tolist())
    n_groups = len(unique_groups)
    records = [{group_key: g} for g in work_df[group_key].tolist()]

    n_splits = min(5, n_groups)
    folds = build_leakage_free_splits(
        records,
        group_key=group_key,
        n_splits=n_splits,
        calibration_groups=1,
    )
    selected = folds[fold_idx % len(folds)]

    test_groups = set(selected["val_groups"])
    cal_groups = set(selected["calibration_groups"])
    train_pool = list(selected["train_groups"])

    if len(train_pool) >= 2:
        val_groups = {train_pool[0]}
        train_groups = set(train_pool[1:])
    else:
        # With exactly 3 total groups, share calibration group for early stopping
        # while keeping held-out `test_groups` 100% unseen.
        val_groups = set(cal_groups)
        train_groups = set(train_pool)

    if not train_groups.isdisjoint(test_groups) or not cal_groups.isdisjoint(test_groups):
        raise AssertionError("Group overlap detected with held-out test set")
    if not train_groups.isdisjoint(cal_groups):
        raise AssertionError("Group overlap detected between train and calibration sets")

    train_df = work_df[work_df[group_key].isin(train_groups)].reset_index(drop=True)
    val_df = work_df[work_df[group_key].isin(val_groups)].reset_index(drop=True)
    cal_df = work_df[work_df[group_key].isin(cal_groups)].reset_index(drop=True)
    test_df = work_df[work_df[group_key].isin(test_groups)].reset_index(drop=True)

    split_meta = {
        "group_key": group_key,
        "total_groups": n_groups,
        "train_groups": sorted(train_groups),
        "val_groups": sorted(val_groups),
        "calibration_groups": sorted(cal_groups),
        "test_groups": sorted(test_groups),
        "counts": {
            "train": len(train_df),
            "val": len(val_df),
            "calibration": len(cal_df),
            "test": len(test_df),
        },
    }
    return train_df, val_df, cal_df, test_df, split_meta


def main(argv: Optional[Sequence[str]] = None) -> None:
    parser = argparse.ArgumentParser(description="Train PRD-04 BC-ResNet-2 on PCEN spectrograms")
    parser.add_argument(
        "--manifest",
        type=Path,
        required=True,
        help="CSV with wav_path, apiary_id/hive_id, optional corpus_id, and 6 binary label cols",
    )
    parser.add_argument("--output-dir", type=Path, default=Path("weights/beesound_v5"))
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--patience", type=int, default=8, help="Early stopping patience in epochs")
    parser.add_argument("--crop-frames", type=int, default=375, help="Random training crop length in PCEN frames (~6s)")
    parser.add_argument("--eval-frames", type=int, default=938, help="Evaluation window length in PCEN frames (~15s)")
    parser.add_argument("--fold", type=int, default=0, help="Leakage-free group fold index")
    parser.add_argument("--config", type=Path, default=None, help="Optional sound_v5.yaml path")
    parser.add_argument(
        "--piping-synth-ratio",
        type=float,
        default=0.15,
        help="Train-only post-split parametric Michelsen piping synthesis ratio (0 to disable)",
    )
    parser.add_argument("--skip-int8", action="store_true", help="Skip optional Static INT8 QDQ ONNX quantization")
    args = parser.parse_args(argv)

    df = pd.read_csv(args.manifest)
    if "corpus_id" in df.columns:
        corpus_check = validate_manifest_corpora(df["corpus_id"].dropna().astype(str).unique().tolist())
        if not corpus_check["valid"]:
            raise ValueError(
                f"Manifest failed commercial license governance check: blocked={corpus_check['blocked']} unknown={corpus_check['unknown']}"
            )

    cfg = AcousticConfig.from_yaml(args.config) if args.config is not None else AcousticConfig()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    train_df, val_df, cal_df, test_df, split_meta = build_group_disjoint_dataframes(df, fold_idx=args.fold)

    # Strictly train-only, post hive-disjoint split Michelsen piping synthesis (no val/cal/test leakage)
    disallowed_groups = list(
        set(split_meta["test_groups"]) | set(split_meta["calibration_groups"])
    )
    extra_train_samples, synth_meta = build_train_only_michelsen_samples(
        train_df=train_df,
        cfg=cfg,
        ratio=float(args.piping_synth_ratio),
        seed=42 + int(args.fold),
        disallowed_groups=disallowed_groups,
        group_key=str(split_meta["group_key"]),
    )

    train_ds = PcenAudioDataset(
        train_df,
        cfg,
        augment=True,
        target_frames=args.crop_frames,
        seed=42,
        extra_samples=extra_train_samples,
    )
    val_ds = PcenAudioDataset(val_df, cfg, augment=False, target_frames=None, seed=100)
    cal_ds = PcenAudioDataset(cal_df, cfg, augment=False, target_frames=None, seed=200)
    test_ds = PcenAudioDataset(test_df, cfg, augment=False, target_frames=None, seed=300)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True)

    # Compute class pos_weight strictly inside train_df + train-only synth samples (zero leakage)
    synth_pos = (
        np.sum(np.stack([y for _, y in extra_train_samples], axis=0), axis=0)
        if extra_train_samples
        else np.zeros(len(LABELS), dtype=np.float64)
    )
    n_train_total = len(train_df) + len(extra_train_samples)
    pos_counts = np.maximum(train_df[LABELS].sum(axis=0).values + synth_pos, 1.0)
    neg_counts = np.maximum(n_train_total - pos_counts, 1.0)
    pos_weight_np = np.clip(neg_counts / pos_counts, 1.0, 20.0)
    pos_weight = torch.tensor(pos_weight_np, dtype=torch.float32, device=device)
    prior_info = compute_effective_training_priors(pos_counts, neg_counts, pos_weight_np)

    model = BCResNet2(num_classes=len(LABELS)).to(device)
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    eval_bce = nn.BCEWithLogitsLoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-3)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(args.epochs, 1))

    best_score = (-1.0, -float("inf"))  # (val_macro_f1, -val_bce)
    best_state: Optional[Dict[str, torch.Tensor]] = None
    best_epoch = 0
    epochs_without_improve = 0

    for epoch in range(1, args.epochs + 1):
        model.train()
        total_loss = 0.0
        for x, y in train_loader:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad(set_to_none=True)
            loss = criterion(model(x), y)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            total_loss += loss.item() * x.size(0)
        scheduler.step()

        val_logits, val_targets = predict_dataset_logits(model, val_ds, device, eval_window_frames=args.eval_frames)
        val_loss = float(
            eval_bce(
                torch.tensor(val_logits, dtype=torch.float32),
                torch.tensor(val_targets, dtype=torch.float32),
            ).item()
        )
        val_probs = _sigmoid_np(val_logits)
        val_macro_f1, _ = _compute_multilabel_macro_f1(val_probs, val_targets)
        print(
            f"Epoch {epoch:02d}/{args.epochs} | train_bce={total_loss / max(len(train_df), 1):.4f} "
            f"| val_bce={val_loss:.4f} | val_macro_f1={val_macro_f1:.4f}"
        )

        score_tuple = (val_macro_f1, -val_loss)
        if score_tuple > best_score:
            best_score = score_tuple
            best_state = copy.deepcopy({k: v.detach().cpu() for k, v in model.state_dict().items()})
            best_epoch = epoch
            epochs_without_improve = 0
        else:
            epochs_without_improve += 1
            if epochs_without_improve >= max(1, args.patience):
                print(f"Early stopping at epoch {epoch} (best epoch {best_epoch}, val_macro_f1={best_score[0]:.4f})")
                break

    if best_state is not None:
        model.load_state_dict(best_state)
        model.to(device)

    # Disjoint temperature calibration on calibration_groups -> evaluation on unseen test_groups
    cal_logits, cal_targets = predict_dataset_logits(model, cal_ds, device, eval_window_frames=args.eval_frames)
    test_logits, test_targets = predict_dataset_logits(model, test_ds, device, eval_window_frames=args.eval_frames)

    temps, test_eces = fit_temperature_scales(
        cal_logits=cal_logits,
        cal_targets=cal_targets,
        eval_logits=test_logits,
        eval_targets=test_targets,
    )
    raw_test_probs = _sigmoid_np(test_logits)
    cal_test_probs = _apply_temperature_scales(test_logits, temps)
    test_macro_f1, per_class_f1 = _compute_multilabel_macro_f1(cal_test_probs, test_targets)
    mean_ece = round(float(np.mean(list(test_eces.values()))), 4)
    brier_pre = compute_brier_score(test_targets, raw_test_probs)
    brier_post = compute_brier_score(test_targets, cal_test_probs)
    cal_gate = verify_calibration_release_gate(
        test_targets,
        raw_test_probs,
        cal_test_probs,
        max_ece=TIER1_SINGLE_CLIP_LOHO_GATES["max_ece_10bin"],
    )

    args.output_dir.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": {k: v.detach().cpu() for k, v in model.state_dict().items()},
            "labels": LABELS,
            "temperature_scales": temps,
            "best_epoch": best_epoch,
            "split_meta": split_meta,
            "synthetic_piping": synth_meta,
            **prior_info,
        },
        args.output_dir / "bc_resnet2.pt",
    )
    fp32_onnx = args.output_dir / "bc_resnet2.onnx"
    export_onnx(model, fp32_onnx, n_frames=args.eval_frames)

    int8_report: Dict[str, Any] = {"exported": False, "reason": "skipped_by_flag"}
    if not args.skip_int8:
        int8_report = export_static_int8_qdq(
            fp32_onnx_path=fp32_onnx,
            int8_onnx_path=args.output_dir / "bc_resnet2_int8.onnx",
            cal_dataset=cal_ds,
            eval_dataset=test_ds,
            temps=temps,
            fp32_macro_f1=test_macro_f1,
            fp32_mean_ece=mean_ece,
            eval_window_frames=args.eval_frames,
        )

    release_gate_summary = {
        "tier1_min_macro_f1": TIER1_SINGLE_CLIP_LOHO_GATES["min_multiclass_loho_macro_f1"],
        "tier1_max_ece_10bin": TIER1_SINGLE_CLIP_LOHO_GATES["max_ece_10bin"],
        "macro_f1_passed": test_macro_f1 >= TIER1_SINGLE_CLIP_LOHO_GATES["min_multiclass_loho_macro_f1"],
        "ece_passed": mean_ece <= TIER1_SINGLE_CLIP_LOHO_GATES["max_ece_10bin"],
        "brier_strictly_improved": brier_post < brier_pre,
        "calibration_gate": cal_gate,
    }

    report = {
        "labels": LABELS,
        "best_epoch": best_epoch,
        "split_meta": split_meta,
        "temperature_scales": temps,
        "source_prior": prior_info["source_prior"],
        "training_prior": prior_info["training_prior"],
        "raw_training_prevalence": prior_info["raw_training_prevalence"],
        "pos_weight": prior_info["pos_weight"],
        "synthetic_piping": synth_meta,
        "test_macro_f1": test_macro_f1,
        "test_per_class_f1": per_class_f1,
        "ece_10bin": test_eces,
        "mean_ece_10bin": mean_ece,
        "brier_pre": brier_pre,
        "brier_post": brier_post,
        "release_gates": release_gate_summary,
        "int8_qdq": int8_report,
    }
    (args.output_dir / "calibration.json").write_text(
        json.dumps(report, indent=2),
        encoding="utf-8",
    )
    (args.output_dir / "model_metadata.json").write_text(
        json.dumps(
            {
                "labels": LABELS,
                "source_prior": prior_info["source_prior"],
                "training_prior": prior_info["training_prior"],
                "raw_training_prevalence": prior_info["raw_training_prevalence"],
                "pos_weight": prior_info["pos_weight"],
                "temperature_scales": temps,
                "synthetic_piping": synth_meta,
                "split_meta": split_meta,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(
        f"Saved BC-ResNet-2 weights & calibration -> {args.output_dir} "
        f"| test_macro_f1={test_macro_f1:.4f} | mean_ece={mean_ece:.4f} "
        f"| brier={brier_pre:.5f}->{brier_post:.5f}"
    )


if __name__ == "__main__":
    main()
