"""
BeeYield Edge Bioacoustics — Zero-Local-Disk Cloud Trainer for `annajyang/beehive-sounds`
=========================================================================================
Run this script inside **Google Colab** or a **Kaggle Notebook** so the multi-GB audio
dataset is downloaded and processed entirely in the cloud (0 bytes on your laptop!).

What it does:
  1. Downloads `annajyang/beehive-sounds` in the cloud via `kagglehub`.
  2. Extracts BeeYield's exact 13-D gain-invariant STFT/Welch/MFCC/harmonicity features
     matching `backend/scripts/train_beesound_model.py` and `src/lib/bee-sound-model.ts`.
  3. Optionally merges with your existing BeeTogether (40k / 400k) feature CSV via
     `--merge-csv <path>` so every audio clip is combined into one unified training set.
  4. Runs strict Leave-One-Hive-Out (LOHO) cross-validation + temperature calibration.
  5. Exports ONLY the compact `beesound_v3_ensemble.json` (~15 KB) + merged CSV so you
     can drop the JSON straight into:
       - `public/models/beesound_v3_ensemble.json`
       - `backend/brain/beesound_v3_ensemble.json`

Quick Start in Google Colab / Kaggle:
  !pip install -q kagglehub scipy scikit-learn soundfile
  !python train_beesound_kaggle_colab.py --out-json beesound_v3_ensemble.json
  # Or merge with your existing BeeTogether features CSV:
  !python train_beesound_kaggle_colab.py --merge-csv beetogether_features.csv --out-json beesound_v3_ensemble.json
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import kagglehub
import numpy as np
from scipy.fft import dct
from scipy.io import wavfile
from scipy.optimize import minimize_scalar
from scipy.signal import butter, filtfilt, resample_poly, welch
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, balanced_accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

TARGET_SR = 22050
WINDOW_SEC = 2.0
HOP_SEC = 1.0
N_FFT = 1024
HOP_LEN = 256

CLASSES = ["Healthy", "Queenless", "Swarming", "Stressed"]
CLASS_TO_IDX = {c: i for i, c in enumerate(CLASSES)}
FEATURE_NAMES = [
    "centroid_khz",
    "zcr",
    "rolloff_khz",
    "spectral_flatness",
    "band_100_300",
    "band_300_500",
    "band_500_1500",
    "band_1500_8000",
    "mfcc1_norm",
    "mfcc2_norm",
    "mfcc3_norm",
    "temporal_delta_mfcc",
    "harmonicity",
]


def _hz_to_mel(hz: np.ndarray) -> np.ndarray:
    return 2595.0 * np.log10(1.0 + hz / 700.0)


def _mel_to_hz(mel: np.ndarray) -> np.ndarray:
    return 700.0 * (10.0 ** (mel / 2595.0) - 1.0)


def _mel_filterbank(sr: int, n_fft: int, n_mels: int = 26, fmin: float = 100.0, fmax: float = 8000.0) -> np.ndarray:
    freqs = np.linspace(0, sr / 2.0, n_fft // 2 + 1)
    mel_pts = np.linspace(_hz_to_mel(np.array([fmin]))[0], _hz_to_mel(np.array([fmax]))[0], n_mels + 2)
    hz_pts = _mel_to_hz(mel_pts)
    fb = np.zeros((n_mels, len(freqs)), dtype=np.float64)
    for m in range(n_mels):
        left, center, right = hz_pts[m], hz_pts[m + 1], hz_pts[m + 2]
        up = (freqs - left) / max(center - left, 1e-9)
        down = (right - freqs) / max(right - center, 1e-9)
        fb[m] = np.maximum(0.0, np.minimum(up, down))
    return fb


MEL_FB = _mel_filterbank(TARGET_SR, N_FFT, n_mels=26, fmin=100.0, fmax=8000.0)
B_BP, A_BP = butter(4, [100.0 / (TARGET_SR / 2.0), 8000.0 / (TARGET_SR / 2.0)], btype="band")


def load_wav_mono_22k(path: Path) -> Optional[np.ndarray]:
    try:
        sr, data = wavfile.read(str(path))
    except Exception:
        return None
    if data is None or len(data) == 0:
        return None
    if data.ndim > 1:
        data = np.mean(data, axis=1)
    if np.issubdtype(data.dtype, np.integer):
        max_val = float(np.iinfo(data.dtype).max)
        audio = data.astype(np.float64) / max(max_val, 1.0)
    else:
        audio = data.astype(np.float64)
    audio = np.nan_to_num(audio, nan=0.0, posinf=0.0, neginf=0.0)
    if sr != TARGET_SR and sr > 0:
        from math import gcd

        g = gcd(int(sr), TARGET_SR)
        audio = resample_poly(audio, TARGET_SR // g, int(sr) // g)
    if len(audio) < int(TARGET_SR * 1.5):
        return None
    # Zero-phase Butterworth bandpass 100 Hz - 8 kHz
    try:
        audio = filtfilt(B_BP, A_BP, audio)
    except Exception:
        pass
    peak = float(np.max(np.abs(audio)))
    if peak < 1e-5:
        return None
    return audio / peak


def extract_13d_window_features(win: np.ndarray) -> Optional[List[float]]:
    rms = float(np.sqrt(np.mean(win * win)))
    if rms < 1e-4:
        return None
    win = win / rms

    # Zero-crossing rate
    zcr = float(np.mean(np.abs(np.diff(np.signbit(win)))))

    # Welch PSD for band ratios & spectral stats
    freqs, psd = welch(win, fs=TARGET_SR, nperseg=N_FFT, noverlap=N_FFT - HOP_LEN)
    psd = np.maximum(psd, 1e-12)
    mask = (freqs >= 100.0) & (freqs <= 8000.0)
    f_band = freqs[mask]
    p_band = psd[mask]
    total_p = float(np.sum(p_band))
    if total_p <= 1e-12:
        return None

    centroid_khz = float(np.sum(f_band * p_band) / total_p) / 1000.0
    cum_p = np.cumsum(p_band) / total_p
    rolloff_idx = int(np.searchsorted(cum_p, 0.85))
    rolloff_khz = float(f_band[min(rolloff_idx, len(f_band) - 1)]) / 1000.0
    spectral_flatness = float(np.exp(np.mean(np.log(p_band))) / np.mean(p_band))

    def band_ratio(lo: float, hi: float) -> float:
        m = (f_band >= lo) & (f_band < hi)
        return float(np.sum(p_band[m]) / total_p) if np.any(m) else 0.0

    b1 = band_ratio(100.0, 300.0)
    b2 = band_ratio(300.0, 500.0)
    b3 = band_ratio(500.0, 1500.0)
    b4 = band_ratio(1500.0, 8000.0)

    # Frame-level STFT for MFCC 1-3 + temporal delta-MFCC
    n_frames = max(1, (len(win) - N_FFT) // HOP_LEN + 1)
    hann = np.hanning(N_FFT)
    mfccs = np.zeros((n_frames, 4), dtype=np.float64)
    for i in range(n_frames):
        seg = win[i * HOP_LEN : i * HOP_LEN + N_FFT]
        if len(seg) < N_FFT:
            seg = np.pad(seg, (0, N_FFT - len(seg)))
        mag2 = np.abs(np.fft.rfft(seg * hann)) ** 2
        mel_e = np.log(np.maximum(MEL_FB @ mag2, 1e-12))
        c = dct(mel_e, type=2, norm="ortho")[:4]
        mfccs[i] = c

    mfcc_mean = np.mean(mfccs, axis=0)
    # Normalize MFCC 1..3 cleanly into compact gain-invariant range
    mfcc_norm_scale = max(float(np.linalg.norm(mfcc_mean[1:4])), 1e-6)
    mfcc1_norm = float(mfcc_mean[1] / mfcc_norm_scale)
    mfcc2_norm = float(mfcc_mean[2] / mfcc_norm_scale)
    mfcc3_norm = float(mfcc_mean[3] / mfcc_norm_scale)
    delta_mfcc = float(np.mean(np.abs(np.diff(mfccs[:, 1:4], axis=0)))) / mfcc_norm_scale if n_frames > 1 else 0.0

    # Autocorrelation-based harmonicity in bee fundamental band (120–600 Hz)
    lag_min = int(TARGET_SR / 600.0)
    lag_max = min(int(TARGET_SR / 120.0), len(win) // 2)
    ac = np.correlate(win[:2048], win[:2048], mode="full")
    ac = ac[len(ac) // 2 :]
    ac0 = max(float(ac[0]), 1e-9)
    harmonicity = float(np.clip(np.max(ac[lag_min:lag_max]) / ac0, 0.0, 1.0)) if lag_max > lag_min else 0.0

    return [
        round(centroid_khz, 6),
        round(zcr, 6),
        round(rolloff_khz, 6),
        round(spectral_flatness, 6),
        round(b1, 6),
        round(b2, 6),
        round(b3, 6),
        round(b4, 6),
        round(mfcc1_norm, 6),
        round(mfcc2_norm, 6),
        round(mfcc3_norm, 6),
        round(delta_mfcc, 6),
        round(harmonicity, 6),
    ]


def map_kaggle_label(raw_label: str, filename: str = "") -> Optional[str]:
    """Maps `annajyang/beehive-sounds` queen/colony labels to BeeYield's 4 classes."""
    text = f"{raw_label} {filename}".lower()
    if any(k in text for k in ("swarm", "piping", "toot", "quack")):
        return "Swarming"
    if any(k in text for k in ("stress", "rob", "distress", "varroa", "sick", "agitat")):
        return "Stressed"
    if any(k in text for k in ("no_queen", "no queen", "queenless", "missing_queen", "missing queen", "absent", "label_0", "queen status: 0")):
        return "Queenless"
    if any(k in text for k in ("queen_present", "queen present", "queenright", "active", "healthy", "normal", "original_queen", "new_queen", "label_1", "label_2", "label_3")):
        return "Healthy"
    # Numeric queen status conventions in Smart Bee Colony Monitor / annajyang dataset:
    # 0 = no queen (Queenless), 1/2/3 = queen present/accepted (Healthy)
    stripped = raw_label.strip()
    if stripped == "0":
        return "Queenless"
    if stripped in ("1", "2", "3"):
        return "Healthy"
    return None


def infer_hive_id(row_hive: str, wav_path: Path) -> str:
    if row_hive and row_hive.strip():
        return f"kaggle_{row_hive.strip()}"
    m = re.search(r"(hive[_\-\s]?\d+|cf\d+|cj\d+|gh\d+)", wav_path.stem, flags=re.IGNORECASE)
    if m:
        return f"kaggle_{m.group(1).lower()}"
    return f"kaggle_{wav_path.parent.name.lower()}"


def extract_kaggle_dataset(dataset_dir: Path, max_windows_per_file: int = 5) -> List[Dict[str, Any]]:
    """Reads metadata CSVs (if present) and extracts 13-D features for every WAV file."""
    meta_by_file: Dict[str, Tuple[str, str]] = {}
    for csv_file in dataset_dir.rglob("*.csv"):
        try:
            with csv_file.open("r", encoding="utf-8-sig", newline="") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    fname = (
                        row.get("file name")
                        or row.get("filename")
                        or row.get("file")
                        or row.get("wav_file")
                        or ""
                    ).strip()
                    if not fname:
                        continue
                    raw_lbl = (
                        row.get("queen status")
                        or row.get("queen_status")
                        or row.get("queen presence")
                        or row.get("label")
                        or row.get("state")
                        or ""
                    )
                    raw_hive = (row.get("hive number") or row.get("hive_id") or row.get("hive") or "").strip()
                    meta_by_file[Path(fname).name.lower()] = (str(raw_lbl), raw_hive)
        except Exception as exc:
            print(f"[BeeYield] Skipping unreadable metadata CSV {csv_file.name}: {exc}")
            continue

    rows: List[Dict[str, Any]] = []
    wav_files = sorted(dataset_dir.rglob("*.wav"))
    print(f"[BeeYield] Found {len(wav_files)} WAV files in {dataset_dir}")

    win_len = int(TARGET_SR * WINDOW_SEC)
    hop_len = int(TARGET_SR * HOP_SEC)

    for idx, wav_path in enumerate(wav_files):
        raw_lbl, raw_hive = meta_by_file.get(wav_path.name.lower(), (wav_path.parent.name, ""))
        label = map_kaggle_label(raw_lbl, wav_path.name)
        if not label:
            continue
        audio = load_wav_mono_22k(wav_path)
        if audio is None:
            continue

        hive_id = infer_hive_id(raw_hive, wav_path)
        extracted = 0
        for start in range(0, max(1, len(audio) - win_len + 1), hop_len):
            if extracted >= max_windows_per_file:
                break
            vec = extract_13d_window_features(audio[start : start + win_len])
            if vec is None:
                continue
            item: Dict[str, Any] = {"hive_id": hive_id, "label": label}
            for fname, val in zip(FEATURE_NAMES, vec):
                item[fname] = val
            rows.append(item)
            extracted += 1

        if (idx + 1) % 500 == 0:
            print(f"[BeeYield] Processed {idx + 1}/{len(wav_files)} files -> {len(rows)} feature windows")

    return rows


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    t = max(0.25, float(temperature))
    scaled = logits / t
    shifted = scaled - np.max(scaled, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.maximum(np.sum(exps, axis=1, keepdims=True), 1e-12)


def fit_temperature(oof_logits: np.ndarray, y_true: np.ndarray) -> float:
    def nll(temp: float) -> float:
        p = softmax(oof_logits, temp)
        p_true = np.clip(p[np.arange(len(y_true)), y_true], 1e-12, 1.0)
        return float(-np.mean(np.log(p_true)))

    res = minimize_scalar(nll, bounds=(0.35, 8.0), method="bounded")
    return float(res.x) if res.success else 1.0


def expected_calibration_error(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> float:
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = (predictions == y_true).astype(np.float64)
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = max(len(y_true), 1)
    for b in range(n_bins):
        lo, hi = bins[b], bins[b + 1]
        mask = (confidences > lo) & (confidences <= hi) if b > 0 else (confidences >= lo) & (confidences <= hi)
        if np.any(mask):
            ece += (np.sum(mask) / n) * abs(float(np.mean(accuracies[mask])) - float(np.mean(confidences[mask])))
    return float(ece)


def train_and_export(rows: List[Dict[str, Any]], dataset_name: str, out_json: Path) -> None:
    X = np.array([[float(r[f]) for f in FEATURE_NAMES] for r in rows], dtype=np.float64)
    y = np.array([CLASS_TO_IDX[str(r["label"])] for r in rows], dtype=np.int64)
    groups = np.array([str(r["hive_id"]) for r in rows])

    unique_hives = sorted(set(groups.tolist()))
    print(f"[BeeYield] Training LOHO ensemble on {len(X)} windows across {len(unique_hives)} hives...")

    logo = LeaveOneGroupOut()
    oof_logits = np.zeros((len(X), len(CLASSES)), dtype=np.float64)

    for tr_idx, te_idx in logo.split(X, y, groups):
        if len(np.unique(y[tr_idx])) < 2:
            continue
        scaler = StandardScaler().fit(X[tr_idx])
        Xtr, Xte = scaler.transform(X[tr_idx]), scaler.transform(X[te_idx])
        mlp = MLPClassifier(hidden_layer_sizes=(32, 16), max_iter=300, random_state=42, early_stopping=True).fit(Xtr, y[tr_idx])
        lr = LogisticRegression(max_iter=500, class_weight="balanced", random_state=42).fit(Xtr, y[tr_idx])

        p_mlp = np.full((len(te_idx), len(CLASSES)), 1e-6)
        p_mlp[:, mlp.classes_] = mlp.predict_proba(Xte)
        p_lr = np.full((len(te_idx), len(CLASSES)), 1e-6)
        p_lr[:, lr.classes_] = lr.predict_proba(Xte)
        blend = 0.65 * p_mlp + 0.35 * p_lr
        oof_logits[te_idx] = np.log(np.clip(blend, 1e-9, 1.0))

    temp = fit_temperature(oof_logits, y)
    probs = softmax(oof_logits, temp)
    preds = np.argmax(probs, axis=1)

    macro_f1 = float(f1_score(y, preds, average="macro", zero_division=0))
    bal_acc = float(balanced_accuracy_score(y, preds))
    ece = expected_calibration_error(probs, y)
    per_class = f1_score(y, preds, labels=list(range(len(CLASSES))), average=None, zero_division=0)
    cm = confusion_matrix(y, preds, labels=list(range(len(CLASSES)))).tolist()

    pr_aucs = []
    for c_idx in range(len(CLASSES)):
        y_bin = (y == c_idx).astype(np.int32)
        if np.sum(y_bin) > 0:
            pr_aucs.append(float(average_precision_score(y_bin, probs[:, c_idx])))
    macro_pr_auc = float(np.mean(pr_aucs)) if pr_aucs else 0.0

    # Fit final full-dataset artifact
    full_scaler = StandardScaler().fit(X)
    Xs = full_scaler.transform(X)
    final_mlp = MLPClassifier(hidden_layer_sizes=(32, 16), max_iter=400, random_state=42).fit(Xs, y)
    final_lr = LogisticRegression(max_iter=600, class_weight="balanced", random_state=42).fit(Xs, y)

    artifact = {
        "version": "3.3.0-kaggle-beehive-sounds-merged",
        "format": "beeyield-ensemble-v3",
        "featureDim": len(FEATURE_NAMES),
        "classes": CLASSES,
        "scaler": {
            "mean": [round(float(v), 6) for v in full_scaler.mean_],
            "std": [round(float(v), 6) for v in np.maximum(full_scaler.scale_, 1e-6)],
        },
        "mlp": {
            "w1": [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[0].T],
            "b1": [round(float(v), 6) for v in final_mlp.intercepts_[0]],
            "w2": [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[1].T],
            "b2": [round(float(v), 6) for v in final_mlp.intercepts_[1]],
            "w3": [[round(float(v), 6) for v in row] for row in final_mlp.coefs_[2].T],
            "b3": [round(float(v), 6) for v in final_mlp.intercepts_[2]],
        },
        "linear": {
            "weights": [[round(float(v), 6) for v in row] for row in final_lr.coef_],
            "bias": [round(float(v), 6) for v in final_lr.intercept_],
        },
        "ensembleWeights": {"mlp": 0.6, "linear": 0.3, "gaussian": 0.1},
        "temperature": round(temp, 4),
        "lohoBenchmark": {
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "datasetName": dataset_name,
            "hiveCount": len(unique_hives),
            "windowCount": int(len(X)),
            "macroF1": round(macro_f1, 4),
            "balancedAccuracy": round(bal_acc, 4),
            "macroPrAuc": round(macro_pr_auc, 4),
            "ece10Bin": round(ece, 4),
            "temperature": round(temp, 4),
            "perClassF1": {c: round(float(per_class[i]), 4) for i, c in enumerate(CLASSES)},
            "confusionMatrix": cm,
        },
        "onnxModelUrl": None,
    }

    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(f"[BeeYield] Exported calibrated model -> {out_json} ({out_json.stat().st_size / 1024:.1f} KB)")
    print(f"[BeeYield] LOHO Macro-F1={macro_f1:.4f} | BalAcc={bal_acc:.4f} | ECE={ece:.4f}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Cloud trainer for annajyang/beehive-sounds + BeeTogether merge")
    parser.add_argument("--merge-csv", type=str, default="", help="Optional existing BeeTogether/400k features CSV to merge")
    parser.add_argument("--out-csv", type=str, default="combined_beesound_features.csv", help="Output merged features CSV")
    parser.add_argument("--out-json", type=str, default="beesound_v3_ensemble.json", help="Output BeeYield v3 ensemble JSON")
    parser.add_argument("--max-windows", type=int, default=5, help="Max 2s windows extracted per WAV clip")
    args = parser.parse_args()

    dataset_path = Path(kagglehub.dataset_download("annajyang/beehive-sounds"))
    print("Path to dataset files:", dataset_path)

    rows = extract_kaggle_dataset(dataset_path, max_windows_per_file=args.max_windows)
    kaggle_count = len(rows)

    merged_count = 0
    if args.merge_csv and os.path.isfile(args.merge_csv):
        with open(args.merge_csv, "r", encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                lbl = (r.get("label") or r.get("verified_label") or "").strip()
                if lbl in CLASS_TO_IDX and all((r.get(fn) not in (None, "")) for fn in FEATURE_NAMES):
                    item = {"hive_id": (r.get("hive_id") or "beetogether").strip(), "label": lbl}
                    for fn in FEATURE_NAMES:
                        item[fn] = float(r[fn])
                    rows.append(item)
                    merged_count += 1
        print(f"[BeeYield] Merged {merged_count} existing rows from {args.merge_csv}")

    out_csv = Path(args.out_csv)
    with out_csv.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["hive_id", "label", *FEATURE_NAMES])
        writer.writeheader()
        writer.writerows(rows)
    print(f"[BeeYield] Saved {len(rows)} total feature rows -> {out_csv}")

    ds_name = (
        f"BeeTogether + Kaggle beehive-sounds ({len(rows):,} windows)"
        if merged_count > 0
        else f"Kaggle annajyang/beehive-sounds ({kaggle_count:,} windows)"
    )
    train_and_export(rows, dataset_name=ds_name, out_json=Path(args.out_json))


if __name__ == "__main__":
    main()
