"""
BeeVision v3.0 — Clean-Room Dataset Registry, License Gate, Deduplication & Confounding Audit
=============================================================================================
Implements PRD BV-PRD-V3-IMG Sections 2.1, 2.3 (Gap #7), 4.3, and P1-6:
  1. Verified public apicultural CV dataset catalog with commercial license classifications.
  2. Automated production clean-room license allowlist gate (`MIT`, `Apache-2.0`,
     `CC-BY-4.0`, `BeeYield-Proprietary`), rejecting GPL/AGPL/CC-BY-NC/Unspecified.
  3. Exact (`sha256`) + perceptual (`dHash` Hamming distance <= 4) deduplicator.
  4. CIELAB L* lightness Hedges' g acquisition-source confounding diagnostic (Choi, 2026).
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import math
from pathlib import Path
from typing import Any, Dict, FrozenSet, List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageOps


COMMERCIAL_ALLOWED_LICENSES: FrozenSet[str] = frozenset(
    {
        "MIT",
        "Apache-2.0",
        "CC-BY-4.0",
        "BeeYield-Proprietary",
    }
)

BLOCKED_COMMERCIAL_LICENSES: FrozenSet[str] = frozenset(
    {
        "GPL-3.0",
        "AGPL-3.0",
        "CC-BY-NC-4.0",
        "CC-BY-SA-4.0",
        "Restricted",
        "Unspecified",
    }
)


@dataclass(frozen=True)
class DatasetEntry:
    dataset_id: str
    name: str
    source_url: str
    license_id: str
    commercial_safe: bool
    modality: str
    recommended_stage: str
    notes: str


# Strictly verified catalog from BV-PRD-V3-IMG Section 2.1
PUBLIC_DATASET_CATALOG: Dict[str, DatasetEntry] = {
    "varroa_dataset_2020": DatasetEntry(
        dataset_id="varroa_dataset_2020",
        name="VarroaDataset (Schurischuster & Kampel, 2020)",
        source_url="https://doi.org/10.5281/zenodo.4085043",
        license_id="MIT",
        commercial_safe=True,
        modality="entrance_cropped_bees",
        recommended_stage="stage2_micro_crop_pretraining",
        notes="13,509 cropped bees (160x280 px) + mite bounding boxes; MIT license.",
    ),
    "deepbee_beehope_2020": DatasetEntry(
        dataset_id="deepbee_beehope_2020",
        name="DeepBee DS-COMB-SEG-BEEHOPE (Alves et al., 2020)",
        source_url="https://doi.org/10.17632/db35fj73x5.1",
        license_id="MIT",
        commercial_safe=True,
        modality="temperate_langstroth_comb_cells",
        recommended_stage="framesense_stage1_pretraining",
        notes="7-class comb cell patches; omits Kenyan KTBH/Log dark wax.",
    ),
    "fairhiveframes_1k_2026": DatasetEntry(
        dataset_id="fairhiveframes_1k_2026",
        name="FAIRHiveFrames-1K (Kulyukin, Hill & Kulyukin, 2026)",
        source_url="https://doi.org/10.3390/s26082518",
        license_id="Unspecified",
        commercial_safe=False,
        modality="usda_langstroth_comb_frames",
        recommended_stage="benchmark_verify_license_before_commercial",
        notes="1,265 lossless PNG frames (124,669 labeled ROIs); verify deposit license before commercial weights.",
    ),
    "scibee_entrance": DatasetEntry(
        dataset_id="scibee_entrance",
        name="SCIBee Entrance Corridor (EU OpenAgri)",
        source_url="https://doi.org/10.21227/gwm7-m820",
        license_id="CC-BY-4.0",
        commercial_safe=True,
        modality="led_tunnel_entrance",
        recommended_stage="entrance_pretraining_with_attribution",
        notes="1,879 JPEG images (640x480), COCO boxes; glass tunnel domain gap vs open Kenyan entrances.",
    ),
    "markerless_colony_tracking_2021": DatasetEntry(
        dataset_id="markerless_colony_tracking_2021",
        name="Markerless Colony Tracking (Bozek et al., 2021)",
        source_url="https://doi.org/10.5281/zenodo.4507648",
        license_id="CC-BY-4.0",
        commercial_safe=True,
        modality="observation_hive_video",
        recommended_stage="dense_tracker_validation",
        notes="Observation-hive trajectories for dense ByteTrack association validation.",
    ),
    "pollen_dataset_2018": DatasetEntry(
        dataset_id="pollen_dataset_2018",
        name="PollenDataset (Rodriguez et al., 2018)",
        source_url="https://github.com/piperod/PollenDataset",
        license_id="CC-BY-SA-4.0",
        commercial_safe=False,
        modality="landing_board_cropped_bees",
        recommended_stage="research_only_sharealike",
        notes="ShareAlike requirement; do not mix into proprietary closed production weights without legal review.",
    ),
    "beeimage_kaggle_2018": DatasetEntry(
        dataset_id="beeimage_kaggle_2018",
        name="BeeImage (Jenny Yang, 2018)",
        source_url="https://www.kaggle.com/datasets/jenny18/honey-bee-annotated-images",
        license_id="Unspecified",
        commercial_safe=False,
        modality="single_bee_video_crops",
        recommended_stage="benchmark_research_only",
        notes="5,172 images; unspecified Kaggle license, severe imbalance, CSV typo, video-frame correlation.",
    ),
    "bee_alarmed_dataset": DatasetEntry(
        dataset_id="bee_alarmed_dataset",
        name="BeeDataset / BeeAlarmed",
        source_url="https://github.com/BeeAlarmed/BeeDataset",
        license_id="GPL-3.0",
        commercial_safe=False,
        modality="green_bg_entrance_bees",
        recommended_stage="blocked_copyleft",
        notes="GPL-3.0 copyleft hazard; DO NOT incorporate into commercial SaaS or edge weights.",
    ),
    "thehiveisreal": DatasetEntry(
        dataset_id="thehiveisreal",
        name="thehiveisreal",
        source_url="https://huggingface.co/datasets/mrkschtr/thehiveisreal",
        license_id="CC-BY-NC-4.0",
        commercial_safe=False,
        modality="entrance_video_tracks",
        recommended_stage="blocked_non_commercial",
        notes="CC-BY-NC-4.0 non-commercial only; DO NOT use for commercial production weights.",
    ),
    "beeyield_kenya_scutellata": DatasetEntry(
        dataset_id="beeyield_kenya_scutellata",
        name="BeeYield Kenyan A. m. scutellata Field Corpus",
        source_url="internal://beeyield/kenya_scutellata",
        license_id="BeeYield-Proprietary",
        commercial_safe=True,
        modality="ktbh_log_langstroth_field",
        recommended_stage="production_finetuning_and_validation",
        notes="Stratified East African hives (Langstroth, KTBH, Log) paired with COLOSS 300-bee washes.",
    ),
}


@dataclass(frozen=True)
class LicenseAuditResult:
    passed: bool
    allowed: Tuple[str, ...]
    rejected: Tuple[str, ...]
    reason: str


def verify_manifest_licenses(
    licenses: Sequence[str],
    *,
    production: bool = True,
) -> LicenseAuditResult:
    """Enforce the BV-PRD-V3-IMG clean-room license allowlist for production model artifacts."""
    cleaned = [str(lic or "").strip() for lic in licenses if str(lic or "").strip()]
    if not cleaned:
        return LicenseAuditResult(
            passed=not production,
            allowed=(),
            rejected=("Unspecified",),
            reason="No dataset licenses declared in manifest.",
        )

    allowed = tuple(sorted({lic for lic in cleaned if lic in COMMERCIAL_ALLOWED_LICENSES}))
    rejected = tuple(sorted({lic for lic in cleaned if lic not in COMMERCIAL_ALLOWED_LICENSES}))
    if production and rejected:
        return LicenseAuditResult(
            passed=False,
            allowed=allowed,
            rejected=rejected,
            reason=(
                f"Blocked non-clean-room license(s) for production release: {list(rejected)}. "
                f"Permitted: {sorted(COMMERCIAL_ALLOWED_LICENSES)}."
            ),
        )
    return LicenseAuditResult(
        passed=True,
        allowed=allowed,
        rejected=rejected,
        reason="All declared dataset licenses satisfy clean-room commercial allowlist.",
    )


def compute_dhash(image: Image.Image, hash_size: int = 8) -> int:
    """Compute a 64-bit difference perceptual hash (dHash) on EXIF-normalized grayscale pixels."""
    gray = ImageOps.exif_transpose(image).convert("L").resize(
        (hash_size + 1, hash_size),
        Image.Resampling.BILINEAR,
    )
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = 0
    for bit in diff.ravel():
        bits = (bits << 1) | int(bool(bit))
    return bits


def hamming_distance_64(h1: int, h2: int) -> int:
    """Hamming distance between two integer perceptual hashes."""
    return int((int(h1) ^ int(h2)).bit_count())


def deduplicate_image_paths(
    image_paths: Sequence[Path],
    *,
    max_hamming_dist: int = 4,
) -> Tuple[List[Path], List[Dict[str, Any]]]:
    """
    Deduplicate image paths by exact SHA-256 AND perceptual dHash (Hamming distance <= 4)
    prior to CV splitting (BV-PRD-V3-IMG Section 4.3).
    """
    kept: List[Path] = []
    dropped: List[Dict[str, Any]] = []
    seen_sha: Dict[str, str] = {}
    seen_dhashes: List[Tuple[int, str]] = []

    for path in image_paths:
        p = Path(path)
        try:
            raw = p.read_bytes()
        except OSError as exc:
            dropped.append({"path": str(p), "reason": f"read_error: {exc}"})
            continue
        sha = hashlib.sha256(raw).hexdigest()
        if sha in seen_sha:
            dropped.append({"path": str(p), "reason": "exact_duplicate_sha256", "duplicate_of": seen_sha[sha]})
            continue

        try:
            with Image.open(p) as img:
                dh = compute_dhash(img)
        except Exception as exc:
            dropped.append({"path": str(p), "reason": f"decode_error: {exc}"})
            continue

        near_match: Optional[str] = None
        for prev_dh, prev_path in seen_dhashes:
            if hamming_distance_64(dh, prev_dh) <= max_hamming_dist:
                near_match = prev_path
                break
        if near_match is not None:
            dropped.append(
                {
                    "path": str(p),
                    "reason": f"near_duplicate_dhash_le_{max_hamming_dist}",
                    "duplicate_of": near_match,
                }
            )
            continue

        seen_sha[sha] = str(p)
        seen_dhashes.append((dh, str(p)))
        kept.append(p)

    return kept, dropped


def rgb_to_cielab_lightness_mean(rgb_u8: np.ndarray) -> float:
    """Compute approximate mean CIE L* lightness (0..100) from an HxWx3 uint8 RGB array (pure NumPy)."""
    arr = np.asarray(rgb_u8, dtype=np.float64) / 255.0
    if arr.ndim != 3 or arr.shape[2] < 3:
        raise ValueError(f"Expected HxWx3 RGB array, got shape {arr.shape}")
    # sRGB -> linear RGB
    lin = np.where(arr <= 0.04045, arr / 12.92, ((arr + 0.055) / 1.055) ** 2.4)
    # Luminance Y (D65)
    y = 0.2126729 * lin[:, :, 0] + 0.7151522 * lin[:, :, 1] + 0.0721750 * lin[:, :, 2]
    eps = 216.0 / 24389.0
    kappa = 24389.0 / 27.0
    f_y = np.where(y > eps, np.cbrt(np.maximum(y, 0.0)), (kappa * y + 16.0) / 116.0)
    l_star = 116.0 * f_y - 16.0
    return float(np.mean(l_star))


def hedges_g(sample_a: Sequence[float], sample_b: Sequence[float]) -> float:
    """Small-sample bias-corrected Hedges' g effect size between two continuous distributions."""
    a = np.asarray(sample_a, dtype=np.float64)
    b = np.asarray(sample_b, dtype=np.float64)
    n1, n2 = len(a), len(b)
    if n1 < 2 or n2 < 2:
        return 0.0
    var1 = float(np.var(a, ddof=1))
    var2 = float(np.var(b, ddof=1))
    pooled_var = ((n1 - 1) * var1 + (n2 - 1) * var2) / max(n1 + n2 - 2, 1)
    pooled_sd = math.sqrt(max(pooled_var, 1e-12))
    cohens_d = (float(np.mean(a)) - float(np.mean(b))) / pooled_sd
    df = n1 + n2 - 2
    correction = 1.0 - (3.0 / max(4.0 * df - 1.0, 1.0))
    return float(cohens_d * correction)


def audit_cielab_lightness_confounding(
    lightness_by_class: Dict[str, Sequence[float]],
    *,
    max_abs_hedges_g: float = 0.80,
) -> Dict[str, Any]:
    """
    Choi (2026) CIELAB L* confounding diagnostic (BV-PRD-V3-IMG Section 4.3).
    Flags any class pair with |Hedges' g| > max_abs_hedges_g on mean lightness L*.
    """
    classes = sorted(lightness_by_class.keys())
    pairwise: Dict[str, float] = {}
    flagged: List[Dict[str, Any]] = []

    for i, c1 in enumerate(classes):
        for c2 in classes[i + 1 :]:
            g_val = hedges_g(lightness_by_class[c1], lightness_by_class[c2])
            key = f"{c1}__vs__{c2}"
            pairwise[key] = round(g_val, 4)
            if abs(g_val) > max_abs_hedges_g:
                flagged.append(
                    {
                        "pair": [c1, c2],
                        "hedges_g": round(g_val, 4),
                        "threshold": max_abs_hedges_g,
                    }
                )

    return {
        "passed": len(flagged) == 0,
        "max_abs_hedges_g_threshold": max_abs_hedges_g,
        "class_mean_l_star": {
            c: round(float(np.mean(vals)), 3) if len(vals) > 0 else 0.0
            for c, vals in lightness_by_class.items()
        },
        "pairwise_hedges_g": pairwise,
        "flagged_pairs": flagged,
    }
