"""
BeeYield Scientific Bioacoustics Analyzer (v2.0)
================================================
Matches the browser TypeScript STFT + Welch PSD + YIN engine (`src/lib/bee-sound.ts`):
  - Pre-filter clipping & 50/60 Hz AC mains hum inspection
  - Zero-phase 4th-order Butterworth bandpass (100 Hz – 8 kHz via sosfiltfilt)
  - 2.0 s windows (0.5 s overlap) analyzed with frame-level STFT (N_FFT=1024, hop=256)
  - Welch PSD for low-variance band ratios, centroid, rolloff, Wiener flatness, entropy
  - 128-band Slaney log-mel -> 13 MFCCs + true temporal delta-MFCC energy
  - YIN harmonic fundamental frequency (f0 median/IQR) & Harmonic-to-Noise Ratio (HNR)
  - Harmonic overtone-verified queen piping SED (Tooting vs. Quacking) & hissing detector
  - Gain-invariant 13-D Bee/Not-Bee gate + SNR/clipping abstention gate
  - Optional ONNX / PyTorch checkpoint loading if present under `backend/brain/`

Zero silent mock fallbacks: never fabricates a hardcoded 0.95 "healthy" response.
"""
from __future__ import annotations

import json
import logging
import math
import os
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import librosa
import numpy as np
from scipy.signal import butter, sosfiltfilt, welch

logger = logging.getLogger(__name__)

HEALTH_CLASSES = ["Healthy", "Queenless", "Swarming", "Stressed"]
BANDS: Dict[str, Tuple[float, float]] = {
    "100-200": (100.0, 200.0),
    "200-300": (200.0, 300.0),
    "300-500": (300.0, 500.0),
    "500-800": (500.0, 800.0),
    "800-1500": (800.0, 1500.0),
    "1500-3000": (1500.0, 3000.0),
    "3000-8000": (3000.0, 8000.0),
}
OSBH_ALERT_RATIO = 0.60

# Gain-invariant 13-D corpus-informed Gaussian priors (bit-aligned with src/lib/bee-sound-model.ts)
CLASS_MODELS: Dict[str, Dict[str, Any]] = {
    "Healthy": {
        "mean": np.array([1.15, 0.085, 2.25, 0.16, 0.42, 0.14, 0.28, 0.16, 0.35, -0.14, 0.08, 0.22, 0.68], dtype=np.float64),
        "std": np.array([0.55, 0.035, 0.85, 0.09, 0.14, 0.07, 0.11, 0.10, 0.35, 0.30, 0.24, 0.14, 0.16], dtype=np.float64),
        "prior": 0.42,
    },
    "Queenless": {
        "mean": np.array([0.78, 0.062, 1.55, 0.14, 0.56, 0.12, 0.22, 0.10, 0.52, -0.32, -0.05, 0.16, 0.58], dtype=np.float64),
        "std": np.array([0.42, 0.028, 0.70, 0.08, 0.14, 0.06, 0.10, 0.08, 0.35, 0.30, 0.24, 0.12, 0.16], dtype=np.float64),
        "prior": 0.22,
    },
    "Swarming": {
        "mean": np.array([1.45, 0.135, 3.05, 0.24, 0.28, 0.28, 0.26, 0.18, 0.25, 0.05, 0.15, 0.46, 0.74], dtype=np.float64),
        "std": np.array([0.60, 0.040, 0.95, 0.10, 0.12, 0.10, 0.11, 0.10, 0.35, 0.30, 0.24, 0.18, 0.15], dtype=np.float64),
        "prior": 0.16,
    },
    "Stressed": {
        "mean": np.array([1.55, 0.125, 2.95, 0.36, 0.30, 0.12, 0.26, 0.32, 0.40, -0.08, 0.20, 0.42, 0.40], dtype=np.float64),
        "std": np.array([0.60, 0.042, 0.95, 0.12, 0.13, 0.07, 0.11, 0.13, 0.36, 0.30, 0.24, 0.18, 0.18], dtype=np.float64),
        "prior": 0.20,
    },
}

BEE_GATE_W = np.array([-0.20, -1.20, -0.15, -3.20, 1.85, 1.50, 1.25, -1.65, 0.0, 0.0, 0.0, -0.25, 2.80], dtype=np.float64)
BEE_GATE_B = -0.95

# Promotion-gate constants aligned with src/lib/bee-sound-runtime.ts & api/_acoustic_edge.py
MIN_PROMOTION_LOHO_MACRO_F1 = 0.65
MIN_PROMOTION_BEE_GATE_ROC_AUC = 0.70
MIN_MAGNITUDE_FLATNESS_MEAN = 0.005


def _get_checkpoint_quarantine_reason(artifact: Optional[Dict[str, Any]]) -> Optional[str]:
    if not artifact:
        return None
    loho = artifact.get("lohoBenchmark") if isinstance(artifact.get("lohoBenchmark"), dict) else None
    macro_f1 = loho.get("macroF1") if loho else None
    if not isinstance(macro_f1, (int, float)) or not math.isfinite(float(macro_f1)):
        return "Missing verified hive-disjoint LOHO benchmark metadata"
    if float(macro_f1) < MIN_PROMOTION_LOHO_MACRO_F1:
        return f"LOHO Macro-F1 {float(macro_f1):.4f} below {MIN_PROMOTION_LOHO_MACRO_F1:.2f} promotion floor"
    return None


def _is_bee_gate_trusted(gate: Optional[Dict[str, Any]]) -> bool:
    if not isinstance(gate, dict):
        return False
    roc_auc = gate.get("lohoRocAuc")
    if not isinstance(roc_auc, (int, float)) or float(roc_auc) < MIN_PROMOTION_BEE_GATE_ROC_AUC:
        return False
    means = gate.get("scalerMean")
    if not isinstance(means, list) or len(means) <= 3:
        return False
    flat_mean = means[3]
    if not isinstance(flat_mean, (int, float)) or float(flat_mean) < MIN_MAGNITUDE_FLATNESS_MEAN:
        return False
    return True


def _score_trained_bee_gate(vec: np.ndarray, gate: Dict[str, Any]) -> float:
    means = np.array(gate.get("scalerMean") or np.zeros(len(vec)), dtype=np.float64)
    stds = np.maximum(np.array(gate.get("scalerStd") or np.ones(len(vec)), dtype=np.float64), 1e-6)
    weights = np.array(gate.get("weights") or np.zeros(len(vec)), dtype=np.float64)
    bias = float(gate.get("bias") or 0.0)
    z = bias + float(np.dot((vec - means) / stds, weights))
    return round(_sigmoid(z), 4)


def _compute_log_mel_32x32(mel_spec: np.ndarray) -> Optional[np.ndarray]:
    """
    Build [32 mels x 32 time frames] segment-global normalized Log-Mel patch
    (pre-dB 4-mel pooling + area-averaged time pooling, scale-relative -80 dB floor
    bit-aligned with `melPowerToNormDb()` in `src/lib/bee-sound-model.ts`).
    """
    if mel_spec.ndim != 2 or mel_spec.shape[0] != 128 or mel_spec.shape[1] < 2:
        return None
    mel_32 = mel_spec.reshape(32, 4, mel_spec.shape[1]).mean(axis=1)
    t_count = mel_32.shape[1]
    raw_patch = np.zeros((32, 32), dtype=np.float64)
    for t_idx in range(32):
        t_start = int((t_idx * t_count) // 32)
        t_end = max(t_start + 1, int(((t_idx + 1) * t_count) // 32))
        raw_patch[:, t_idx] = np.mean(mel_32[:, t_start:t_end], axis=1)
    patch_peak = max(float(np.max(raw_patch)), 1e-30)
    patch_floor = max(patch_peak * 1e-8, 1e-30)
    return (np.maximum(10.0 * np.log10(np.maximum(raw_patch, patch_floor) / patch_peak), -80.0) + 40.0) / 40.0


def _run_cnn2d_logits(cnn: Dict[str, Any], log_mel_32x32: np.ndarray) -> np.ndarray:
    """Pure-NumPy 2D Log-Mel ConvNet matching runCnn2dLogits() in src/lib/bee-sound-runtime.ts."""
    shape = cnn.get("inputShape") or [1, 32, 32]
    c_in = int(shape[0]) if len(shape) > 0 else 1
    h = int(shape[1]) if len(shape) > 1 else 32
    w = int(shape[2]) if len(shape) > 2 else 32
    cur = np.asarray(log_mel_32x32, dtype=np.float64).reshape(c_in, h, w)

    for blk in cnn.get("convBlocks") or []:
        c_out = int(blk["outChannels"])
        k = max(1, int(blk.get("kernelSize") or 3))
        pad = k // 2
        weights = np.asarray(blk["weight"], dtype=np.float64).reshape(c_out, c_in, k, k)
        bias = np.asarray(blk["bias"], dtype=np.float64).reshape(c_out, 1, 1)

        padded = np.pad(cur, ((0, 0), (pad, pad), (pad, pad)), mode="constant")
        conv_out = np.broadcast_to(bias, (c_out, h, w)).copy()
        for ky in range(k):
            for kx in range(k):
                patch = padded[:, ky : ky + h, kx : kx + w]
                conv_out += np.tensordot(weights[:, :, ky, kx], patch, axes=([1], [0]))
        conv_out = np.maximum(conv_out, 0.0)

        if blk.get("pool2"):
            nh = h >> 1
            nw = w >> 1
            cur = conv_out[:, : 2 * nh, : 2 * nw].reshape(c_out, nh, 2, nw, 2).max(axis=(2, 4))
            h, w = nh, nw
        else:
            cur = conv_out
        c_in = c_out

    gap = np.mean(cur, axis=(1, 2))
    fc = cnn["fc"]
    return np.asarray(fc["weights"], dtype=np.float64) @ gap + np.asarray(fc["bias"], dtype=np.float64)


def _sigmoid(x: float) -> float:
    x = max(-30.0, min(30.0, float(x)))
    return 1.0 / (1.0 + math.exp(-x))


def _yin_track_and_hnr(
    seg: np.ndarray,
    sr: int,
    frame_length: int = 1024,
    hop_length: int = 256,
    fmin: float = 100.0,
    fmax: float = 650.0,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Pure vectorized NumPy YIN pitch & harmonicity estimator (de Cheveigné & Kawahara 2002),
    bit-aligned with `yinPitch()` in `src/lib/bee-sound.ts` without Numba JIT overhead.
    Returns (f0_track_hz, harmonicity_track) per STFT frame.
    """
    n = seg.size
    if n < frame_length:
        padded = np.zeros(frame_length, dtype=np.float64)
        padded[:n] = seg
        seg_f64 = padded
    else:
        seg_f64 = seg.astype(np.float64, copy=False)

    half = frame_length // 2
    min_tau = max(2, int(math.floor(sr / fmax)))
    max_tau = min(half - 1, int(math.ceil(sr / fmin)))
    n_frames = 1 + max(0, (seg_f64.size - frame_length) // hop_length)

    f0_out = np.zeros(n_frames, dtype=np.float64)
    harm_out = np.zeros(n_frames, dtype=np.float64)
    if max_tau <= min_tau:
        return f0_out, harm_out

    fft_size = 1
    while fft_size < frame_length * 2:
        fft_size <<= 1

    # Frame matrix: shape (n_frames, frame_length)
    starts = np.arange(n_frames) * hop_length
    idx = starts[:, None] + np.arange(frame_length)[None, :]
    frames = seg_f64[idx]
    frames = frames - np.mean(frames, axis=1, keepdims=True)

    # Energy per frame
    sq = frames * frames
    total_energy = np.sum(sq[:, :half], axis=1)

    # Cumulative power for sliding window energy terms:
    # d(tau) = sum_{j=0}^{W-1} (x[j] - x[j+tau])^2 = E0 + E_tau - 2 * r(tau)
    csum = np.concatenate([np.zeros((n_frames, 1), dtype=np.float64), np.cumsum(sq, axis=1)], axis=1)
    taus = np.arange(half)
    e_tau = csum[:, taus + half] - csum[:, taus]  # shape (n_frames, half)

    # Cross-correlation via FFT: sum_{j=0}^{W-1} x[j] * x[j+tau]
    x_first = np.zeros((n_frames, fft_size), dtype=np.float64)
    x_first[:, :half] = frames[:, :half]
    x_full = np.zeros((n_frames, fft_size), dtype=np.float64)
    x_full[:, :frame_length] = frames
    r = np.fft.irfft(np.conj(np.fft.rfft(x_first, axis=1)) * np.fft.rfft(x_full, axis=1), n=fft_size, axis=1)[:, :half]

    diff = np.maximum(0.0, total_energy[:, None] + e_tau - 2.0 * r)

    # Cumulative mean normalized difference function (CMNDF) with scale-relative epsilon
    cmnd = np.ones_like(diff)
    running = np.cumsum(diff[:, 1:], axis=1)
    tau_idx = np.arange(1, half, dtype=np.float64)[None, :]
    running_eps = np.maximum(total_energy[:, None] * 1e-12, 1e-30)
    cmnd[:, 1:] = np.where(running > running_eps, diff[:, 1:] * tau_idx / np.maximum(running, running_eps), 1.0)

    for fi in range(n_frames):
        if total_energy[fi] < 1e-12:
            continue
        row = cmnd[fi]
        best_tau = -1
        best_val = 1.0
        for tau in range(min_tau, max_tau + 1):
            v = float(row[tau])
            if v < 0.18:
                while tau + 1 <= max_tau and float(row[tau + 1]) < v:
                    tau += 1
                    v = float(row[tau])
                best_tau = tau
                best_val = v
                break
            if v < best_val:
                best_val = v
                best_tau = tau

        if best_tau > 0:
            # Parabolic interpolation around best_tau
            refined = float(best_tau)
            if 1 <= best_tau < half - 1:
                s0, s1, s2 = float(row[best_tau - 1]), float(row[best_tau]), float(row[best_tau + 1])
                denom = 2.0 * (2.0 * s1 - s2 - s0)
                if abs(denom) > 1e-12:
                    refined = best_tau + (s2 - s0) / denom
            harm = max(0.0, min(1.0, 1.0 - best_val))
            harm_out[fi] = harm
            if best_val < 0.45 and refined > 0.0:
                f0_out[fi] = sr / refined

    return f0_out, harm_out


def _load_v3_ensemble_artifact() -> Optional[Dict[str, Any]]:
    backend_root = Path(__file__).parent.parent.parent
    repo_root = backend_root.parent
    for candidate in (
        backend_root / "brain" / "beesound_v3_ensemble.json",
        repo_root / "public" / "models" / "beesound_v3_ensemble.json",
    ):
        if candidate.exists():
            try:
                data = json.loads(candidate.read_text(encoding="utf-8"))
                if isinstance(data, dict) and data.get("format") == "beeyield-ensemble-v3":
                    return data
            except Exception as exc:
                logger.warning("Failed to load ensemble artifact %s: %s", candidate, exc)
    return None


_V3_ENSEMBLE_CACHE: Optional[Dict[str, Any]] = _load_v3_ensemble_artifact()


def _softmax_temp(logits: np.ndarray, temperature: float) -> np.ndarray:
    t = max(0.25, float(temperature))
    shifted = (logits - float(np.max(logits))) / t
    exps = np.exp(shifted)
    return exps / max(float(np.sum(exps)), 1e-12)


def _gaussian_class_probs(vec: np.ndarray, temperature: float = 4.5) -> np.ndarray:
    logp = []
    for cls in HEALTH_CLASSES:
        m = CLASS_MODELS[cls]
        z = (vec - m["mean"]) / np.maximum(m["std"], 0.01)
        ll = math.log(max(m["prior"], 1e-6)) + float(np.sum(-0.5 * z * z - np.log(np.maximum(m["std"], 0.01))))
        logp.append(ll)
    return _softmax_temp(np.array(logp, dtype=np.float64), temperature)


def _classify_feature_vector(
    vec: np.ndarray,
    temperature: float = 4.5,
    log_mel_32x32: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    gauss_probs = _gaussian_class_probs(vec, temperature)

    artifact = _V3_ENSEMBLE_CACHE
    bee_gate = artifact.get("beeGate") if isinstance(artifact, dict) else None
    if _is_bee_gate_trusted(bee_gate):
        bee_conf = _score_trained_bee_gate(vec, bee_gate)  # type: ignore[arg-type]
    else:
        bee_conf = round(_sigmoid(float(np.dot(vec, BEE_GATE_W) + BEE_GATE_B)), 4)

    quarantine_reason = _get_checkpoint_quarantine_reason(artifact)
    if artifact is not None and quarantine_reason is None:
        scaler = artifact.get("scaler") or {}
        mean = np.array(scaler.get("mean") or np.zeros(len(vec)), dtype=np.float64)
        std = np.maximum(np.array(scaler.get("std") or np.ones(len(vec)), dtype=np.float64), 1e-6)
        scaled = (vec - mean) / std
        t_art = float(artifact.get("temperature") or 1.0)
        weights = artifact.get("ensembleWeights") or {}

        cnn_probs: Optional[np.ndarray] = None
        if artifact.get("cnn2d") and log_mel_32x32 is not None:
            shape = artifact["cnn2d"].get("inputShape") or [1, 32, 32]
            expected_len = int(shape[0]) * int(shape[1]) * int(shape[2])
            if log_mel_32x32.size == expected_len:
                cnn_logits = _run_cnn2d_logits(artifact["cnn2d"], log_mel_32x32)
                cnn_probs = _softmax_temp(cnn_logits, t_art)

        mlp_probs: Optional[np.ndarray] = None
        if artifact.get("mlp"):
            m_cfg = artifact["mlp"]
            h1 = np.maximum(0.0, np.array(m_cfg["w1"], dtype=np.float64) @ scaled + np.array(m_cfg["b1"], dtype=np.float64))
            h2 = np.maximum(0.0, np.array(m_cfg["w2"], dtype=np.float64) @ h1 + np.array(m_cfg["b2"], dtype=np.float64))
            logits = np.array(m_cfg["w3"], dtype=np.float64) @ h2 + np.array(m_cfg["b3"], dtype=np.float64)
            mlp_probs = _softmax_temp(logits, t_art)

        lin_probs: Optional[np.ndarray] = None
        if artifact.get("linear"):
            l_cfg = artifact["linear"]
            l_logits = np.array(l_cfg["weights"], dtype=np.float64) @ scaled + np.array(l_cfg["bias"], dtype=np.float64)
            lin_probs = _softmax_temp(l_logits, t_art)

        w_cnn = float(weights.get("cnn2d", 0.70)) if cnn_probs is not None else 0.0
        w_mlp = float(weights.get("mlp", 0.15 if cnn_probs is not None else 0.60)) if mlp_probs is not None else 0.0
        w_lin = float(weights.get("linear", 0.10 if cnn_probs is not None else 0.30)) if lin_probs is not None else 0.0
        w_g = float(weights.get("gaussian", 0.05 if cnn_probs is not None else 0.10))
        w_tot = max(w_cnn + w_mlp + w_lin + w_g, 1e-6)

        art_classes = artifact.get("classes") if isinstance(artifact.get("classes"), list) and artifact.get("classes") else HEALTH_CLASSES
        cls_index_map = {str(c): idx for idx, c in enumerate(art_classes)}
        probs = np.zeros(len(HEALTH_CLASSES), dtype=np.float64)
        for out_i, cls in enumerate(HEALTH_CLASSES):
            src_i = cls_index_map.get(cls, out_i)
            p_c = float(cnn_probs[src_i]) if cnn_probs is not None and src_i < len(cnn_probs) else 0.0
            p_m = float(mlp_probs[src_i]) if mlp_probs is not None and src_i < len(mlp_probs) else 0.0
            p_l = float(lin_probs[src_i]) if lin_probs is not None and src_i < len(lin_probs) else 0.0
            p_g = float(gauss_probs[out_i])
            probs[out_i] = (w_cnn * p_c + w_mlp * p_m + w_lin * p_l + w_g * p_g) / w_tot
    else:
        probs = gauss_probs

    prob_map = {cls: round(float(probs[i]), 4) for i, cls in enumerate(HEALTH_CLASSES)}
    best_idx = int(np.argmax(probs))

    return {
        "state": HEALTH_CLASSES[best_idx],
        "confidence": round(float(probs[best_idx]), 4),
        "probabilities": prob_map,
        "bee_confidence": bee_conf,
    }


class AcousticAnalyzer:
    SAMPLE_RATE = 22050
    MAX_ANALYSIS_SECONDS = 30
    WINDOW_SEC = 2.0
    OVERLAP_SEC = 0.5
    N_FFT = 1024
    HOP_LENGTH = 256
    BAND_LOW = 100.0
    BAND_HIGH = 8000.0

    def __init__(self):
        self.model_inventory = self._build_model_inventory()

    def _build_model_inventory(self) -> Dict[str, Any]:
        backend_root = Path(__file__).parent.parent.parent
        pth_path = backend_root / "brain" / "beesound_best.pth"
        onnx_path = backend_root / "brain" / "beesound_v3.onnx"
        ens_path = backend_root / "brain" / "beesound_v3_ensemble.json"
        quarantine_reason = _get_checkpoint_quarantine_reason(_V3_ENSEMBLE_CACHE)
        has_active_ens = _V3_ENSEMBLE_CACHE is not None and quarantine_reason is None
        bee_gate = _V3_ENSEMBLE_CACHE.get("beeGate") if isinstance(_V3_ENSEMBLE_CACHE, dict) else None
        bee_gate_quarantined = bool(bee_gate and not _is_bee_gate_trusted(bee_gate))
        return {
            "runtime_mode": (
                ("cnn2d_edge_v3" if (_V3_ENSEMBLE_CACHE or {}).get("cnn2d") else "trained_ensemble_v3")
                if has_active_ens
                else "scientific_stft_yin_dsp_v3"
            ),
            "dsp_version": "3.0.0",
            "ensemble_checkpoint": str(ens_path),
            "ensemble_checkpoint_present": _V3_ENSEMBLE_CACHE is not None,
            "checkpoint_loaded": has_active_ens,
            "checkpoint_quarantined": bool(_V3_ENSEMBLE_CACHE is not None and quarantine_reason is not None),
            "quarantine_reason": quarantine_reason,
            "bee_gate_quarantined": bee_gate_quarantined,
            "loho_benchmark": (_V3_ENSEMBLE_CACHE or {}).get("lohoBenchmark"),
            "expected_backend_checkpoint": str(pth_path),
            "expected_backend_checkpoint_present": pth_path.exists(),
            "onnx_checkpoint": str(onnx_path),
            "onnx_checkpoint_present": onnx_path.exists(),
            "pipeline": "22.05kHz mono -> zero-phase sosfiltfilt 100-8000Hz -> 2s/0.5s windows -> STFT(1024/256) Welch PSD + 128-mel MFCC + temporal delta-MFCC + YIN f0/HNR -> calibrated edge ensemble",
        }

    def _resolve_suffix(self, filename: Optional[str], content_type: Optional[str]) -> str:
        extension = Path(filename or "").suffix.lower()
        if extension:
            return extension
        mapping = {
            "audio/wav": ".wav",
            "audio/x-wav": ".wav",
            "audio/wave": ".wav",
            "audio/mpeg": ".mp3",
            "audio/mp3": ".mp3",
            "audio/ogg": ".ogg",
            "audio/webm": ".webm",
            "audio/mp4": ".m4a",
            "audio/x-m4a": ".m4a",
            "audio/flac": ".flac",
        }
        return mapping.get((content_type or "").lower(), ".wav")

    def _load_audio(
        self,
        audio_bytes: bytes,
        filename: Optional[str] = None,
        content_type: Optional[str] = None,
    ) -> Tuple[np.ndarray, int]:
        if not audio_bytes:
            raise ValueError("Empty audio payload received")

        temp_path: Optional[str] = None
        try:
            suffix = self._resolve_suffix(filename, content_type)
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(audio_bytes)
                tmp.flush()
                temp_path = tmp.name

            # librosa.load uses soxr/kaiser anti-aliased resampling by default
            audio, sr = librosa.load(
                temp_path,
                sr=self.SAMPLE_RATE,
                mono=True,
                duration=self.MAX_ANALYSIS_SECONDS,
            )
        finally:
            if temp_path and os.path.exists(temp_path):
                try:
                    os.unlink(temp_path)
                except OSError:
                    logger.warning("Could not remove temporary acoustic file: %s", temp_path)

        if audio.size == 0:
            raise ValueError("Unable to decode a usable audio signal from the uploaded file")

        audio = np.nan_to_num(audio.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
        return audio, int(sr)

    def _inspect_raw_quality(self, raw_audio: np.ndarray, sr: int) -> Dict[str, Any]:
        clipping_ratio = float(np.mean(np.abs(raw_audio) >= 0.99)) if raw_audio.size else 0.0
        nperseg = min(4096, max(256, raw_audio.size))
        freqs, psd = welch(raw_audio, fs=sr, nperseg=nperseg)

        def _band_mean(lo: float, hi: float) -> float:
            mask = (freqs >= lo) & (freqs <= hi)
            return float(np.mean(psd[mask])) if np.any(mask) else 0.0

        p50 = _band_mean(47.0, 53.0)
        p60 = _band_mean(57.0, 63.0)
        pref = max(_band_mean(70.0, 120.0), 1e-12)
        hum_detected = (p50 / pref > 12.0) or (p60 / pref > 12.0)
        hum_hz = (50 if p50 >= p60 else 60) if hum_detected else None

        return {
            "clipping_ratio": round(clipping_ratio, 4),
            "mains_hum_detected": hum_detected,
            "mains_hum_hz": hum_hz,
        }

    def _zero_phase_bandpass(self, audio: np.ndarray, sr: int) -> np.ndarray:
        if audio.size < 32:
            return audio.copy()
        nyq = 0.5 * sr
        lo = max(1e-4, min(0.99, self.BAND_LOW / nyq))
        hi = max(lo + 1e-4, min(0.99, self.BAND_HIGH / nyq))
        sos = butter(4, [lo, hi], btype="bandpass", output="sos")
        return sosfiltfilt(sos, audio).astype(np.float32)

    def _segment_audio(self, audio: np.ndarray, sr: int) -> Tuple[List[np.ndarray], List[float]]:
        win = int(self.WINDOW_SEC * sr)
        hop = max(1, win - int(self.OVERLAP_SEC * sr))
        if audio.size <= win:
            return [audio], [0.0]
        segments: List[np.ndarray] = []
        timestamps: List[float] = []
        start = 0
        while start + win <= audio.size:
            segments.append(audio[start : start + win])
            timestamps.append(round(start / float(sr), 2))
            start += hop
        return segments, timestamps

    def _analyze_segment(self, seg: np.ndarray, sr: int, timestamp_sec: float) -> Dict[str, Any]:
        rms = float(np.sqrt(np.mean(seg * seg))) if seg.size else 0.0
        zcr = float(np.mean(seg[:-1] * seg[1:] < 0.0)) if seg.size > 1 else 0.0

        # Frame-level STFT & Welch PSD
        stft_mag = np.abs(librosa.stft(seg, n_fft=self.N_FFT, hop_length=self.HOP_LENGTH, window="hann"))
        stft_pow = stft_mag ** 2
        freqs = librosa.fft_frequencies(sr=sr, n_fft=self.N_FFT)

        welch_psd = np.mean(stft_pow, axis=1)
        welch_mag = np.sqrt(np.maximum(welch_psd, 0.0))
        floor = float(np.percentile(welch_mag, 10)) if welch_mag.size else 0.0
        clean_mag = np.maximum(welch_mag - floor, 0.0)
        clean_psd = clean_mag ** 2

        in_band = (freqs >= self.BAND_LOW) & (freqs <= self.BAND_HIGH)
        band_freqs = freqs[in_band]
        band_psd = clean_psd[in_band]

        total_power = float(np.sum(band_psd, dtype=np.float64))
        centroid = float(np.sum(band_freqs * band_psd) / total_power) if total_power > 0 else 0.0
        cum_power = np.cumsum(band_psd)
        rolloff_idx = int(np.searchsorted(cum_power, 0.85 * total_power)) if total_power > 0 else 0
        rolloff = float(band_freqs[min(rolloff_idx, len(band_freqs) - 1)]) if band_freqs.size else 0.0
        dominant_freq = float(band_freqs[int(np.argmax(band_psd))]) if band_psd.size and total_power > 0 else 0.0

        # Gain-invariant Wiener spectral flatness on un-zeroed Welch PSD with scale-relative epsilon
        # (bit-aligned with src/lib/bee-sound.ts)
        raw_band_psd = np.maximum(welch_psd[in_band], 0.0)
        arith_mean_psd = float(np.mean(raw_band_psd)) if raw_band_psd.size else 0.0
        flatness_eps = max(arith_mean_psd * 1e-12, 1e-30)
        geo_mean_psd = float(np.exp(np.mean(np.log(raw_band_psd + flatness_eps)))) if raw_band_psd.size else 0.0
        flatness = min(1.0, geo_mean_psd / arith_mean_psd) if arith_mean_psd > 0.0 else 0.0

        if total_power > 0 and band_psd.size > 1:
            p_norm = band_psd / total_power
            p_pos = p_norm[p_norm > 0]
            entropy = float(min(1.0, -np.sum(p_pos * np.log2(p_pos)) / math.log2(band_psd.size)))
        else:
            entropy = 0.0

        # Spectral flux across STFT frames
        if stft_mag.shape[1] > 1:
            diffs = np.maximum(np.diff(stft_mag, axis=1), 0.0)
            frame_sums = np.maximum(np.sum(stft_mag[:, 1:], axis=0), 1e-12)
            spectral_flux = float(np.mean(np.sum(diffs, axis=0) / frame_sums))
        else:
            spectral_flux = 0.0

        band_energy: Dict[str, float] = {}
        for label, (lo, hi) in BANDS.items():
            if hi >= self.BAND_HIGH:
                mask = (freqs >= lo) & (freqs <= hi)
            else:
                mask = (freqs >= lo) & (freqs < hi)
            band_energy[label] = (
                float(np.sum(clean_psd[mask], dtype=np.float64) / total_power) if total_power > 0 else 0.0
            )

        osbh_low = float(np.sum(clean_psd[(freqs >= 200.0) & (freqs < 300.0)]))
        osbh_high = float(np.sum(clean_psd[(freqs >= 450.0) & (freqs < 550.0)]))

        # 128-mel MFCC + TRUE temporal delta-MFCC (pure NumPy regression matching bee-sound.ts)
        mel_spec = librosa.feature.melspectrogram(
            S=stft_pow,
            sr=sr,
            n_mels=128,
            fmin=self.BAND_LOW,
            fmax=self.BAND_HIGH,
            htk=False,
            norm="slaney",
        )
        mel_peak = float(np.max(mel_spec)) if mel_spec.size else 0.0
        mel_amin = max(mel_peak * 1e-8, 1e-30)
        mel_db = (
            np.maximum(
                librosa.power_to_db(mel_spec, ref=max(mel_peak, 1e-30), amin=mel_amin, top_db=80.0),
                -80.0,
            )
            + 40.0
        ) / 40.0
        mfcc = librosa.feature.mfcc(S=mel_db, n_mfcc=13)
        mean_mfcc = np.mean(mfcc, axis=1)
        if mfcc.shape[1] >= 5:
            # 5-frame temporal regression slope: (c[t+1] - c[t-1] + 2*(c[t+2] - c[t-2])) / 10
            m_sub = mfcc[1:]
            d_t = (
                (m_sub[:, 3:-1] - m_sub[:, 1:-3])
                + 2.0 * (m_sub[:, 4:] - m_sub[:, :-4])
            ) / 10.0
            delta_mfcc_energy = float(np.mean(np.sqrt(np.mean(d_t ** 2, axis=0))))
        elif mfcc.shape[1] >= 2:
            d_t = np.diff(mfcc[1:], axis=1)
            delta_mfcc_energy = float(np.mean(np.sqrt(np.mean(d_t ** 2, axis=0))))
        else:
            delta_mfcc_energy = 0.0

        # Vectorized NumPy YIN harmonic pitch & HNR (bit-aligned with bee-sound.ts, zero Numba crash)
        f0_track, harm_track = _yin_track_and_hnr(
            seg, sr=sr, frame_length=self.N_FFT, hop_length=self.HOP_LENGTH, fmin=100.0, fmax=650.0
        )
        harmonicity = float(np.mean(harm_track)) if harm_track.size else 0.0
        h_clamped = max(1e-4, min(1.0 - 1e-4, harmonicity))
        hnr_db = float(max(-20.0, min(30.0, 10.0 * math.log10(h_clamped / (1.0 - h_clamped)))))

        valid_f0 = f0_track[(f0_track >= 100.0) & (f0_track <= 620.0) & np.isfinite(f0_track)]
        if valid_f0.size > 0 and harmonicity >= 0.30:
            fundamental_hz = float(np.median(valid_f0))
            fundamental_iqr_hz = float(np.percentile(valid_f0, 75) - np.percentile(valid_f0, 25))
        else:
            fundamental_hz = 0.0
            fundamental_iqr_hz = 0.0

        # Harmonic overtone-verified queen piping (Tooting vs. Quacking) & defensive hissing
        frame_sec = self.HOP_LENGTH / float(sr)
        toot_flags: List[bool] = []
        quack_flags: List[bool] = []
        hiss_flags: List[bool] = []
        max_piping_support = 0.0
        n_frames = min(len(f0_track), stft_mag.shape[1])

        def _peak_around(mag_col: np.ndarray, freq_hz: float, tol_hz: float) -> float:
            mask = (freqs >= freq_hz - tol_hz) & (freqs <= freq_hz + tol_hz)
            return float(np.max(mag_col[mask])) if np.any(mask) else 0.0

        high_mask = (freqs >= 1500.0) & (freqs <= 8000.0)
        for fi in range(n_frames):
            f0_i = float(f0_track[fi])
            col = stft_mag[:, fi]
            col_pow = stft_pow[:, fi]
            if 200.0 <= f0_i <= 600.0 and harmonicity >= 0.42:
                p1 = _peak_around(col, f0_i, 25.0)
                p2 = _peak_around(col, f0_i * 2.0, 40.0)
                noise_ref = _peak_around(col, f0_i * 1.5, 35.0) + max(p1 * 1e-6, 1e-12)
                support = (p1 + 0.7 * p2) / (2.0 * noise_ref)
                if 320.0 <= f0_i <= 600.0 and support >= 1.65:
                    toot_flags.append(True)
                    quack_flags.append(False)
                    max_piping_support = max(max_piping_support, min(1.0, (support - 1.3) / 2.2))
                elif 200.0 <= f0_i < 355.0 and support >= 1.55:
                    toot_flags.append(False)
                    quack_flags.append(True)
                    max_piping_support = max(max_piping_support, min(1.0, (support - 1.3) / 2.4))
                else:
                    toot_flags.append(False)
                    quack_flags.append(False)
            else:
                toot_flags.append(False)
                quack_flags.append(False)

            col_tot = float(np.sum(col_pow)) + 1e-30
            high_frac = float(np.sum(col_pow[high_mask])) / col_tot
            hiss_flags.append(high_frac > 0.42 and harmonicity < 0.38)

        def _count_pulses(flags: List[bool], min_s: float, max_s: float) -> int:
            cnt = 0
            run = 0
            for i in range(len(flags) + 1):
                if i < len(flags) and flags[i]:
                    run += 1
                elif run > 0:
                    dur = run * frame_sec
                    if min_s <= dur <= max_s:
                        cnt += 1
                    run = 0
            return cnt

        tooting_events = _count_pulses(toot_flags, 0.22, 2.0)
        quacking_events = 1 if _count_pulses(quack_flags, 0.06, 0.24) >= 2 else 0
        hissing_detected = _count_pulses(hiss_flags, 0.18, 2.0) > 0
        hissing_score = round(min(1.0, (sum(hiss_flags) / max(1, len(hiss_flags))) * 2.2 + (0.35 if hissing_detected else 0.0)), 3)

        piping_band = band_energy["300-500"]
        band_contrast = max(0.0, piping_band - (band_energy["200-300"] + band_energy["500-800"]) * 0.35)
        piping_score = round(
            max(0.0, min(1.0, max_piping_support * 0.65 + (0.35 if (tooting_events > 0 or quacking_events > 0) else 0.0) + band_contrast * 0.4)),
            3,
        )

        # Gain-invariant 13-D feature vector
        vec = np.array(
            [
                centroid / 1000.0,
                zcr,
                rolloff / 1000.0,
                flatness,
                band_energy["100-200"] + band_energy["200-300"],
                band_energy["300-500"],
                band_energy["500-800"] + band_energy["800-1500"],
                band_energy["1500-3000"] + band_energy["3000-8000"],
                float(mean_mfcc[1]) / 10.0,
                float(mean_mfcc[2]) / 10.0,
                float(mean_mfcc[3]) / 10.0,
                min(1.5, delta_mfcc_energy / 4.0),
                harmonicity,
            ],
            dtype=np.float64,
        )

        # Build [32 mels x 32 time frames] segment-global normalized Log-Mel patch
        # (pre-dB 4-mel pooling + area-averaged time pooling, matching src/lib/bee-sound.ts)
        log_mel_32x32 = _compute_log_mel_32x32(mel_spec)

        clf = _classify_feature_vector(vec, log_mel_32x32=log_mel_32x32)
        is_bee = clf["bee_confidence"] >= 0.45

        # Clade estimation with abstention
        if not is_bee or harmonicity < 0.35 or fundamental_hz < 100.0 or fundamental_hz > 550.0:
            species_name = "Uncertain / Non-harmonic signal"
            species_conf = round(max(0.1, clf["bee_confidence"] * harmonicity), 3)
        elif 180.0 <= fundamental_hz <= 270.0:
            species_name = "Apis mellifera (Honey bee clade)"
            species_conf = round(min(0.92, 0.55 + 0.37 * harmonicity), 3)
        elif 115.0 <= fundamental_hz < 180.0:
            species_name = "Bombus spp. (Bumblebee clade)"
            species_conf = round(min(0.88, 0.50 + 0.35 * harmonicity), 3)
        else:
            species_name = "Meliponini (Stingless bee clade)"
            species_conf = round(min(0.85, 0.45 + 0.35 * harmonicity), 3)

        alert_level = "NORMAL"
        if tooting_events > 0 or quacking_events > 0 or piping_score >= 0.65:
            alert_level = "CRITICAL"
        elif hissing_detected or clf["state"] in ("Queenless", "Stressed"):
            alert_level = "WARNING"

        return {
            "timestamp_sec": timestamp_sec,
            "rms": rms,
            "zcr": zcr,
            "centroid_hz": centroid,
            "rolloff_hz": rolloff,
            "flatness": flatness,
            "entropy": entropy,
            "spectral_flux": spectral_flux,
            "dominant_freq_hz": dominant_freq,
            "fundamental_hz": fundamental_hz,
            "fundamental_iqr_hz": fundamental_iqr_hz,
            "harmonicity": harmonicity,
            "hnr_db": hnr_db,
            "band_energy": band_energy,
            "osbh_low": osbh_low,
            "osbh_high": osbh_high,
            "state": clf["state"],
            "confidence": clf["confidence"],
            "probabilities": clf["probabilities"],
            "bee_confidence": clf["bee_confidence"],
            "is_bee": is_bee,
            "piping": tooting_events > 0 or quacking_events > 0 or piping_score >= 0.60,
            "piping_score": piping_score,
            "tooting_events": tooting_events,
            "quacking_events": quacking_events,
            "hissing_detected": hissing_detected,
            "hissing_score": hissing_score,
            "species": species_name,
            "species_confidence": species_conf,
            "alert_level": alert_level,
            "model_vector": [round(float(x), 4) for x in vec],
        }

    def extract_13d_vectors_from_audio(
        self,
        audio: np.ndarray,
        sr: int,
        max_windows: Optional[int] = None,
    ) -> List[List[float]]:
        """
        Extracts canonical 13-D feature vectors (2.0 s windows, 1.5 s hop, 128-band Slaney Mel,
        YIN harmonicity, gain-invariant Wiener flatness) bit-aligned with live runtime inference.
        """
        arr = np.nan_to_num(np.asarray(audio, dtype=np.float32), nan=0.0, posinf=0.0, neginf=0.0)
        if arr.size == 0:
            return []
        if sr != self.SAMPLE_RATE and sr > 0:
            arr = librosa.resample(arr, orig_sr=sr, target_sr=self.SAMPLE_RATE).astype(np.float32)
            sr = self.SAMPLE_RATE
        cleaned = self._zero_phase_bandpass(arr, sr)
        segments, timestamps = self._segment_audio(cleaned, sr)
        vectors: List[List[float]] = []
        for seg, ts in zip(segments, timestamps, strict=True):
            if max_windows is not None and len(vectors) >= max_windows:
                break
            if seg.size == 0 or float(np.sqrt(np.mean(seg * seg))) < 1e-4:
                continue
            res = self._analyze_segment(seg, sr, ts)
            vectors.append([float(v) for v in res["model_vector"]])
        return vectors

    def _build_recommended_actions(
        self,
        state: str,
        alert_level: str,
        quality: Dict[str, Any],
        tooting_events: int,
        quacking_events: int,
        hissing_detected: bool,
        bee_coverage: float,
        osbh_state: str,
    ) -> List[str]:
        actions: List[str] = []
        if quality.get("inconclusive"):
            actions.append(
                quality.get("inconclusive_reason")
                or "Recording quality was insufficient for reliable acoustic classification; capture 15–30 s at the entrance in calm weather."
            )
            return actions

        if tooting_events > 0 or quacking_events > 0 or state == "Swarming":
            actions.append(
                f"Harmonic queen piping detected ({tooting_events} tooting, {quacking_events} quacking). Inspect brood frames for capped swarm cells within 24–48 hours."
            )
            actions.append("Prepare a colony split or swarm-control super before departure.")
        elif state == "Queenless" or osbh_state == "QUEEN_MISSING":
            actions.append("OSBH / acoustic marker indicates possible queenlessness. Inspect brood frames for day-old eggs and emergency queen cells.")
        elif hissing_detected:
            actions.append("Defensive hissing bursts detected. Check entrance for robbing, ants, hive beetles, or physical disturbance.")
        elif state == "Stressed":
            actions.append("Non-specific acoustic stress detected. Perform a physical brood inspection and alcohol/sugar-roll Varroa wash (acoustics alone cannot diagnose AFB, Nosema, or mites).")
        else:
            actions.append("Acoustic signature is within normal active range. Archive this scan to strengthen this hive's longitudinal diurnal baseline.")

        if quality.get("mains_hum_detected"):
            actions.append(f"Detected {quality.get('mains_hum_hz')} Hz electrical hum; keep phone away from solar inverters or AC lines.")
        if bee_coverage < 0.5:
            actions.append("Place the microphone ~10 cm from the hive entrance to raise bee-to-background ratio.")
        return actions[:4]

    def analyze_audio_file(
        self,
        audio_bytes: bytes,
        filename: Optional[str] = None,
        content_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        raw_audio, sr = self._load_audio(audio_bytes, filename=filename, content_type=content_type)
        raw_quality = self._inspect_raw_quality(raw_audio, sr)
        cleaned = self._zero_phase_bandpass(raw_audio, sr)

        segments, timestamps = self._segment_audio(cleaned, sr)
        seg_results = [
            self._analyze_segment(seg, sr, ts)
            for seg, ts in zip(segments, timestamps, strict=True)
            if seg.size > 0
        ]
        if not seg_results:
            raise ValueError("No analyzable audio segments were produced from the uploaded file")

        # Clip-level aggregates
        duration_s = round(float(cleaned.size) / float(sr), 2)
        rms_vals = [r["rms"] for r in seg_results]
        rms_mean = float(np.mean(rms_vals))
        rms_db = round(20.0 * math.log10(max(rms_mean, 1e-6)), 2)

        valid_f0s = [r["fundamental_hz"] for r in seg_results if r["fundamental_hz"] > 0]
        fundamental_hz = round(float(np.median(valid_f0s)), 2) if valid_f0s else 0.0
        fundamental_iqr_hz = round(float(np.percentile(valid_f0s, 75) - np.percentile(valid_f0s, 25)), 2) if len(valid_f0s) >= 2 else 0.0
        harmonicity_mean = float(np.mean([r["harmonicity"] for r in seg_results]))
        hnr_db_mean = float(np.mean([r["hnr_db"] for r in seg_results]))

        # Dynamic SNR + HNR floor check
        frame_rms = librosa.feature.rms(y=cleaned, frame_length=self.N_FFT, hop_length=self.HOP_LENGTH)[0]
        frame_pow = frame_rms ** 2
        p10 = float(np.percentile(frame_pow, 10)) if frame_pow.size else 1e-10
        p85 = float(np.percentile(frame_pow, 85)) if frame_pow.size else 1e-10
        dyn_snr_db = 10.0 * math.log10(max(p85, 1e-10) / max(p10, 1e-10))
        effective_snr_db = round(max(dyn_snr_db, hnr_db_mean + 6.0), 1)

        bee_segments = [r for r in seg_results if r["is_bee"]]
        bee_coverage = len(bee_segments) / max(len(seg_results), 1)

        inconclusive = False
        inconclusive_reason: Optional[str] = None
        if duration_s < 1.8:
            inconclusive = True
            inconclusive_reason = "Recording is shorter than 2 seconds; capture 10–30 s at the hive entrance."
        elif raw_quality["clipping_ratio"] > 0.05:
            inconclusive = True
            inconclusive_reason = f"Heavy clipping detected ({raw_quality['clipping_ratio'] * 100:.1f}% samples); move microphone slightly back."
        elif rms_mean < 1e-4:
            inconclusive = True
            inconclusive_reason = "Signal is near-silent; verify microphone connection and hive proximity."
        elif bee_coverage < 0.25:
            inconclusive = True
            inconclusive_reason = "Fewer than 25% of windows passed the bee/not-bee acoustic gate."
        elif effective_snr_db < 3.5 and harmonicity_mean < 0.35:
            inconclusive = True
            inconclusive_reason = f"Low SNR ({effective_snr_db} dB) and weak harmonicity; re-record in calmer conditions."

        quality_grade = (
            "poor"
            if inconclusive or raw_quality["mains_hum_detected"]
            else ("good" if effective_snr_db >= 10.0 and raw_quality["clipping_ratio"] < 0.01 and harmonicity_mean >= 0.45 else "fair")
        )

        quality = {
            "snr_db": effective_snr_db,
            "clipping_ratio": raw_quality["clipping_ratio"],
            "mains_hum_detected": raw_quality["mains_hum_detected"],
            "mains_hum_hz": raw_quality["mains_hum_hz"],
            "hnr_db": round(hnr_db_mean, 1),
            "quality_grade": quality_grade,
            "inconclusive": inconclusive,
            "inconclusive_reason": inconclusive_reason,
        }

        # Bee-weighted soft voting over gated windows
        used = bee_segments if bee_segments else seg_results
        w_sum = sum(max(0.1, r["bee_confidence"]) for r in used)
        clip_probs = {
            cls: round(sum(r["probabilities"][cls] * max(0.1, r["bee_confidence"]) for r in used) / max(w_sum, 1e-6), 4)
            for cls in HEALTH_CLASSES
        }
        state = max(clip_probs.items(), key=lambda kv: kv[1])[0]
        confidence = min(clip_probs[state], 0.44) if inconclusive else clip_probs[state]

        tooting_total = sum(r["tooting_events"] for r in seg_results)
        quacking_total = sum(r["quacking_events"] for r in seg_results)
        piping_segments = sum(1 for r in seg_results if r["piping"])
        hissing_detected = any(r["hissing_detected"] for r in seg_results)

        osbh_low_sum = sum(r["osbh_low"] for r in seg_results)
        osbh_high_sum = sum(r["osbh_high"] for r in seg_results)
        osbh_ratio = round(osbh_high_sum / max(osbh_low_sum, 1e-9), 3)
        osbh_state = "QUEEN_MISSING" if osbh_ratio >= OSBH_ALERT_RATIO else ("LOW_ACTIVITY" if inconclusive else "ACTIVE")
        osbh_summary = {
            "state": osbh_state,
            "ratio_500_250": osbh_ratio,
            "threshold": OSBH_ALERT_RATIO,
            "threshold_met": osbh_ratio >= OSBH_ALERT_RATIO,
        }

        if inconclusive:
            state = "Unknown"
        elif (tooting_total > 0 or quacking_total > 0) and state == "Healthy":
            state = "Swarming"

        alert_level = "NORMAL"
        if not inconclusive:
            if tooting_total > 0 or quacking_total > 0 or state == "Swarming":
                alert_level = "CRITICAL"
            elif hissing_detected or state in ("Queenless", "Stressed") or osbh_state == "QUEEN_MISSING":
                alert_level = "WARNING"

        # Breakdown & species summary
        state_votes: Dict[str, int] = {}
        state_confs: Dict[str, List[float]] = {}
        species_votes: Dict[str, int] = {}
        species_confs: Dict[str, List[float]] = {}
        for r in seg_results:
            state_votes[r["state"]] = state_votes.get(r["state"], 0) + 1
            state_confs.setdefault(r["state"], []).append(r["confidence"])
            species_votes[r["species"]] = species_votes.get(r["species"], 0) + 1
            species_confs.setdefault(r["species"], []).append(r["species_confidence"])

        primary_species = max(species_votes.items(), key=lambda kv: kv[1])[0]

        signal_metrics = {
            "duration_seconds": duration_s,
            "rms_db": rms_db,
            "spectral_centroid_hz": round(float(np.mean([r["centroid_hz"] for r in seg_results])), 2),
            "spectral_rolloff_hz": round(float(np.mean([r["rolloff_hz"] for r in seg_results])), 2),
            "spectral_flatness": round(float(np.mean([r["flatness"] for r in seg_results])), 4),
            "spectral_entropy": round(float(np.mean([r["entropy"] for r in seg_results])), 4),
            "spectral_flux": round(float(np.mean([r["spectral_flux"] for r in seg_results])), 4),
            "zero_crossing_rate": round(float(np.mean([r["zcr"] for r in seg_results])), 4),
            "dominant_frequency_hz": round(float(np.mean([r["dominant_freq_hz"] for r in seg_results])), 2),
            "fundamental_hz": fundamental_hz,
            "fundamental_iqr_hz": fundamental_iqr_hz,
            "harmonic_ratio": round(harmonicity_mean, 3),
            "hnr_db": round(hnr_db_mean, 1),
            "snr_db": effective_snr_db,
            "signal_quality": quality_grade,
        }

        return {
            "state": state,
            "confidence": round(confidence, 4),
            "probabilities": clip_probs,
            "segments_analyzed": len(used),
            "segments_rejected": len(seg_results) - len(used),
            "piping_segments": piping_segments,
            "tooting_events": tooting_total,
            "quacking_events": quacking_total,
            "hissing_detected": hissing_detected,
            "alert_level": alert_level,
            "alert": alert_level != "NORMAL" or piping_segments > 0,
            "quality": quality,
            "signal_metrics": signal_metrics,
            "classification_breakdown": {
                k: {"segments": v, "share": round(v / len(seg_results), 3)} for k, v in state_votes.items()
            },
            "details": {
                k: {"segments": len(v), "avg_confidence": round(float(np.mean(v)), 4)} for k, v in state_confs.items()
            },
            "recommended_actions": self._build_recommended_actions(
                state,
                alert_level,
                quality,
                tooting_total,
                quacking_total,
                hissing_detected,
                bee_coverage,
                osbh_state,
            ),
            "primary_species": primary_species,
            "species_summary": {
                k: {
                    "segments": v,
                    "share": round(v / len(seg_results), 3),
                    "avg_confidence": round(float(np.mean(species_confs[k])), 4),
                }
                for k, v in species_votes.items()
            },
            "bee_coverage": round(bee_coverage, 3),
            "osbh_summary": osbh_summary,
            "segment_timeline": [
                {
                    "timestamp_sec": r["timestamp_sec"],
                    "species": r["species"],
                    "is_bee": r["is_bee"],
                    "state": r["state"],
                    "confidence": r["confidence"],
                    "fundamental_hz": round(r["fundamental_hz"], 1),
                    "harmonicity": round(r["harmonicity"], 3),
                    "tooting_events": r["tooting_events"],
                    "quacking_events": r["quacking_events"],
                    "hissing_detected": r["hissing_detected"],
                    "alert_level": r["alert_level"],
                }
                for r in seg_results
            ],
            "model_inventory": self.model_inventory,
        }


_analyzer_instance: Optional[AcousticAnalyzer] = None


def get_analyzer() -> AcousticAnalyzer:
    global _analyzer_instance
    if _analyzer_instance is None:
        _analyzer_instance = AcousticAnalyzer()
    return _analyzer_instance


def initialize_analyzer() -> AcousticAnalyzer:
    return get_analyzer()
