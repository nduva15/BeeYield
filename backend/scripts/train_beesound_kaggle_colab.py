"""
BeeYield Edge Bioacoustics — Cloud Trainer for `annajyang/beehive-sounds` (SBCM)
================================================================================
Run this script inside **Google Colab** or a **Kaggle Notebook** so the multi-GB audio
dataset is downloaded and processed in the cloud.

What it does:
  1. Downloads `annajyang/beehive-sounds` via `kagglehub`.
  2. Extracts BeeYield's canonical 13-D gain-invariant STFT/Welch/128-Slaney-Mel/YIN
     feature vector via `backend.app.services.acoustic_analyzer.AcousticAnalyzer`
     (exact runtime parity with `src/lib/bee-sound.ts` and `--merge-csv`).
  3. Maps SBCM's verified `queen presence` + 4-state `queen status` schema accurately
     (`0 = original queen -> Healthy`, `1 = accepted -> Healthy`,
      `2 = rejected -> Stressed`, `3 = absent -> Queenless`) and enforces strict
     per-hive `hive_id` parsing without collapsing rows into parent folders.
  4. Runs strict Leave-One-Hive-Out (LOHO) CV, masked fold accounting, 4-class weight
     expansion, and runtime-aligned temperature calibration via `train_beesound_model`.
  5. Exports synchronized `beesound_v3_ensemble.json` + merged feature CSV.

Quick Start in Google Colab / Kaggle:
  !pip install -q kagglehub librosa scipy scikit-learn soundfile
  !python backend/scripts/train_beesound_kaggle_colab.py --out-json public/models/beesound_v3_ensemble.json
"""

from __future__ import annotations

import argparse
import csv
import importlib.util
import json
import logging
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from scipy.io import wavfile

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _load_canonical_acoustic_analyzer_cls():
    """Loads AcousticAnalyzer directly without triggering backend.app.services.__init__ side effects."""
    mod_path = REPO_ROOT / "backend" / "app" / "services" / "acoustic_analyzer.py"
    spec = importlib.util.spec_from_file_location("beeyield_canonical_acoustic_analyzer", mod_path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Could not locate canonical acoustic analyzer at {mod_path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.AcousticAnalyzer


AcousticAnalyzer = _load_canonical_acoustic_analyzer_cls()
from backend.scripts.train_beesound_model import (  # noqa: E402
    CLASS_TO_IDX,
    FEATURE_NAMES,
    train_and_evaluate_loho,
)

logger = logging.getLogger("beeyield.train_kaggle_colab")

TARGET_SR = AcousticAnalyzer.SAMPLE_RATE  # 22050 Hz

# Verified Smart Bee Colony Monitor (SBCM / annajyang/beehive-sounds) 4-state queen status schema
SBCM_QUEEN_STATUS_MAP: Dict[str, str] = {
    "0": "Healthy",   # original queen present
    "1": "Healthy",   # new queen present & accepted
    "2": "Stressed",  # new queen present & rejected
    "3": "Queenless", # queen absent / no queen
}


def load_wav_mono(path: Path) -> Optional[Tuple[np.ndarray, int]]:
    """
    Loads WAV/FLAC audio safely across 8/16/24/32-bit PCM, float32, and multi-channel
    files, returning `(mono_float32, sample_rate)` without silently swallowing errors.
    """
    try:
        import soundfile as sf  # type: ignore

        data, sr = sf.read(str(path), dtype="float32", always_2d=True)
        if data.size == 0 or sr <= 0:
            return None
        mono = np.mean(data, axis=1, dtype=np.float32)
        if mono.size < int(sr * 1.5):
            return None
        return np.nan_to_num(mono, nan=0.0, posinf=0.0, neginf=0.0), int(sr)
    except Exception as sf_exc:
        logger.debug("soundfile read fallback for %s: %s", path.name, sf_exc)

    try:
        sr, data = wavfile.read(str(path))
    except Exception as wav_exc:
        logger.warning("Skipping unreadable WAV %s: %s", path.name, wav_exc)
        return None

    if data is None or data.size == 0 or sr <= 0:
        return None
    arr = np.asarray(data)
    if arr.ndim > 1:
        arr = np.mean(arr.astype(np.float64), axis=1)
    else:
        arr = arr.astype(np.float64)

    if np.issubdtype(data.dtype, np.unsignedinteger):
        mid = float(np.iinfo(data.dtype).max + 1) / 2.0
        mono = ((arr - mid) / max(mid, 1.0)).astype(np.float32)
    elif np.issubdtype(data.dtype, np.signedinteger):
        max_abs = float(abs(np.iinfo(data.dtype).min))
        mono = (arr / max(max_abs, 1.0)).astype(np.float32)
    else:
        mono = arr.astype(np.float32)

    mono = np.nan_to_num(mono, nan=0.0, posinf=0.0, neginf=0.0)
    if mono.size < int(sr * 1.5):
        return None
    return mono, int(sr)


def map_kaggle_label(
    raw_label: str = "",
    filename: str = "",
    queen_presence: str = "",
    queen_status: str = "",
) -> Optional[str]:
    """
    Maps `annajyang/beehive-sounds` (SBCM) metadata and descriptive labels to BeeYield's 4 classes.

    Priority:
      1. Explicit `queen presence` absent flag (`0`/`false`/`no`/`absent`) -> `Queenless`
         (never overridden into `Healthy` by an ambiguous `queen status = 0`).
      2. Explicit `queen status` numeric SBCM schema (`0 = original queen -> Healthy`,
         `1 = accepted -> Healthy`, `2 = rejected -> Stressed`, `3 = absent -> Queenless`).
      3. Explicit `queen presence` present flag (`1`/`true`/`yes`/`present`) -> `Healthy`.
      4. Descriptive text labels / filename tokens (swarming, stressed, queenless, healthy).
    """
    qp = str(queen_presence or "").strip().lower()
    if qp in ("0", "0.0", "false", "no", "absent"):
        return "Queenless"

    qs = str(queen_status or "").strip()
    if qs.endswith(".0"):
        qs = qs[:-2]
    if qs in SBCM_QUEEN_STATUS_MAP:
        return SBCM_QUEEN_STATUS_MAP[qs]

    if qp in ("1", "1.0", "true", "yes", "present"):
        return "Healthy"

    text = f"{raw_label} {queen_status} {filename}".lower()
    if any(k in text for k in ("swarm", "piping", "toot", "quack")):
        return "Swarming"
    if any(k in text for k in ("stress", "rob", "distress", "varroa", "sick", "agitat", "rejected")):
        return "Stressed"
    if any(k in text for k in ("no_queen", "no queen", "queenless", "missing_queen", "missing queen", "absent")):
        return "Queenless"
    if any(k in text for k in ("queen_present", "queen present", "queenright", "active", "healthy", "normal", "original_queen", "accepted")):
        return "Healthy"
    return None


def infer_hive_id(row_hive: str, wav_path: Path) -> Optional[str]:
    """
    Extracts an explicit hive identifier from metadata or filename.
    Returns None instead of falling back to parent directory name (which is often
    a class folder or dataset root and causes severe LOHO hive leakage).
    """
    cleaned_hive = str(row_hive or "").strip()
    if cleaned_hive and cleaned_hive.lower() not in ("nan", "none", "unknown", "null"):
        return f"sbcm_hive_{cleaned_hive.lower()}"

    m = re.search(
        r"(hive[_\-\s]?\d+|cf\d+|cj\d+|gh\d+|colony[_\-\s]?\d+)",
        wav_path.stem,
        flags=re.IGNORECASE,
    )
    if m:
        token = re.sub(r"[\s\-]+", "_", m.group(1).lower())
        return f"sbcm_{token}"
    return None


def extract_kaggle_dataset(dataset_dir: Path, max_windows_per_file: int = 5) -> List[Dict[str, Any]]:
    """Reads metadata CSVs and extracts canonical 13-D features for every labeled WAV with a valid hive_id."""
    meta_by_relpath: Dict[str, Tuple[str, str, str, str]] = {}
    meta_by_basename: Dict[str, Tuple[str, str, str, str]] = {}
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
                    q_presence = str(row.get("queen presence") or row.get("queen_presence") or "").strip()
                    q_status = str(row.get("queen status") or row.get("queen_status") or "").strip()
                    raw_lbl = str(row.get("label") or row.get("state") or "").strip()
                    raw_hive = str(
                        row.get("hive number")
                        or row.get("hive_id")
                        or row.get("hive")
                        or row.get("hive_code")
                        or ""
                    ).strip()
                    meta_tuple = (q_presence, q_status, raw_lbl, raw_hive)
                    norm_fname = Path(fname.replace("\\", "/")).as_posix().lstrip("./").lower()
                    meta_by_relpath[norm_fname] = meta_tuple
                    try:
                        rel_from_root = (csv_file.parent / fname.replace("\\", "/")).resolve().relative_to(
                            dataset_dir.resolve()
                        )
                        meta_by_relpath[rel_from_root.as_posix().lower()] = meta_tuple
                    except ValueError:
                        pass
                    meta_by_basename[Path(norm_fname).name.lower()] = meta_tuple
        except Exception as exc:
            logger.warning("Skipping unreadable metadata CSV %s: %s", csv_file.name, exc)

    analyzer = AcousticAnalyzer()
    rows: List[Dict[str, Any]] = []
    wav_files = sorted(dataset_dir.rglob("*.wav"))
    skipped_missing_hive = 0
    skipped_unlabeled = 0
    print(f"[BeeYield] Found {len(wav_files)} WAV files in {dataset_dir}")

    for idx, wav_path in enumerate(wav_files):
        try:
            wav_rel = wav_path.resolve().relative_to(dataset_dir.resolve()).as_posix().lower()
        except ValueError:
            wav_rel = wav_path.name.lower()
        q_presence, q_status, raw_lbl, raw_hive = meta_by_relpath.get(
            wav_rel,
            meta_by_basename.get(wav_path.name.lower(), ("", "", "", "")),
        )
        label = map_kaggle_label(
            raw_label=raw_lbl,
            filename=wav_path.name,
            queen_presence=q_presence,
            queen_status=q_status,
        )
        if not label:
            skipped_unlabeled += 1
            continue

        hive_id = infer_hive_id(raw_hive, wav_path)
        if not hive_id:
            skipped_missing_hive += 1
            continue

        loaded = load_wav_mono(wav_path)
        if loaded is None:
            continue
        audio, sr = loaded

        vectors = analyzer.extract_13d_vectors_from_audio(audio, sr, max_windows=max_windows_per_file)
        for vec in vectors:
            if len(vec) != len(FEATURE_NAMES):
                continue
            item: Dict[str, Any] = {"hive_id": hive_id, "label": label}
            for fname, val in zip(FEATURE_NAMES, vec, strict=True):
                item[fname] = round(float(val), 6)
            rows.append(item)

        if (idx + 1) % 500 == 0:
            print(f"[BeeYield] Processed {idx + 1}/{len(wav_files)} files -> {len(rows)} feature windows")

    if skipped_missing_hive > 0 or skipped_unlabeled > 0:
        print(
            f"[BeeYield] Skipped {skipped_missing_hive} files without valid hive_id "
            f"and {skipped_unlabeled} unlabeled files to prevent LOHO leakage."
        )
    return rows


def train_and_export(
    rows: List[Dict[str, Any]],
    dataset_name: str,
    out_json: Path,
    out_backend: Optional[Path] = None,
    version: str = "3.4.0-canonical-loho",
) -> Dict[str, Any]:
    """
    Runs strict LOHO CV, masked fold accounting, 4-class weight expansion, and
    exact runtime-aligned calibration via `train_beesound_model.train_and_evaluate_loho`.
    """
    if not rows:
        raise ValueError("No valid feature rows available for LOHO training.")

    x = np.array([[float(r[f]) for f in FEATURE_NAMES] for r in rows], dtype=np.float64)
    y = np.array([CLASS_TO_IDX[str(r["label"])] for r in rows], dtype=np.int64)
    groups = np.array([str(r["hive_id"]) for r in rows])

    artifact = train_and_evaluate_loho(
        x=x,
        y=y,
        groups=groups,
        dataset_name=dataset_name,
        version=version,
    )

    targets = [out_json]
    if out_backend is not None and out_backend.resolve() != out_json.resolve():
        targets.append(out_backend)

    payload = json.dumps(artifact, indent=2)
    for target in targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(payload, encoding="utf-8")

    bm = artifact["lohoBenchmark"]
    print(f"[BeeYield] Exported calibrated model -> {out_json} ({out_json.stat().st_size / 1024:.1f} KB)")
    print(
        f"[BeeYield] LOHO Macro-F1={bm['macroF1']:.4f} | BalAcc={bm['balancedAccuracy']:.4f} "
        f"| ECE={bm['ece10Bin']:.4f} | Gate={'PASS' if bm['promotionGatePassed'] else 'QUARANTINED'}"
    )
    return artifact


def main() -> None:
    parser = argparse.ArgumentParser(description="Cloud trainer for annajyang/beehive-sounds + BeeTogether merge")
    parser.add_argument("--dataset-dir", type=str, default="", help="Optional local dataset dir (skips kagglehub download)")
    parser.add_argument("--merge-csv", type=str, default="", help="Optional existing canonical 13-D features CSV to merge")
    parser.add_argument("--out-csv", type=str, default="combined_beesound_features.csv", help="Output merged features CSV")
    parser.add_argument("--out-json", type=str, default="public/models/beesound_v3_ensemble.json", help="Output BeeYield v3 ensemble JSON")
    parser.add_argument("--out-backend", type=str, default="backend/brain/beesound_v3_ensemble.json", help="Synchronized backend JSON copy")
    parser.add_argument("--max-windows", type=int, default=5, help="Max 2s windows extracted per WAV clip")
    args = parser.parse_args()

    if args.dataset_dir:
        dataset_path = Path(args.dataset_dir)
    else:
        import kagglehub  # type: ignore

        dataset_path = Path(kagglehub.dataset_download("annajyang/beehive-sounds"))
    print("Path to dataset files:", dataset_path)

    rows = extract_kaggle_dataset(dataset_path, max_windows_per_file=args.max_windows)
    kaggle_count = len(rows)

    merged_count = 0
    skipped_merge_hive = 0
    if args.merge_csv and os.path.isfile(args.merge_csv):
        with open(args.merge_csv, "r", encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                lbl = (r.get("label") or r.get("verified_label") or "").strip()
                hive_id = (r.get("hive_id") or r.get("hive") or r.get("hive_code") or "").strip()
                if not hive_id or hive_id.lower() in ("unknown", "none", "nan"):
                    skipped_merge_hive += 1
                    continue
                if lbl in CLASS_TO_IDX and all((r.get(fn) not in (None, "")) for fn in FEATURE_NAMES):
                    item: Dict[str, Any] = {"hive_id": hive_id, "label": lbl}
                    for fn in FEATURE_NAMES:
                        item[fn] = float(r[fn])
                    rows.append(item)
                    merged_count += 1
        print(
            f"[BeeYield] Merged {merged_count} existing rows from {args.merge_csv} "
            f"(skipped {skipped_merge_hive} rows missing valid hive_id)"
        )

    out_csv = Path(args.out_csv)
    with out_csv.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["hive_id", "label", *FEATURE_NAMES])
        writer.writeheader()
        writer.writerows(rows)
    print(f"[BeeYield] Saved {len(rows)} total feature rows -> {out_csv}")

    ds_name = (
        f"Merged canonical CSV + Kaggle SBCM ({len(rows):,} windows)"
        if merged_count > 0
        else f"Kaggle annajyang/beehive-sounds ({kaggle_count:,} windows)"
    )
    train_and_export(
        rows,
        dataset_name=ds_name,
        out_json=Path(args.out_json),
        out_backend=Path(args.out_backend) if args.out_backend else None,
    )


if __name__ == "__main__":
    main()
