#!/usr/bin/env python3
"""
Phase 2: Kenyan Apis mellifera scutellata Domain Adaptation & Paired Ground-Truth Ingestion.

Consumes farmer-verified active-learning records (exported from Phase 4
`/api/v1/active-learning/verify` or field JSONL logs), validates COLOSS 300-bee
alcohol/soap wash ground truth and hive-type/lighting strata (Langstroth, KTBH,
Log x Dawn, Noon, Dusk), enforces strict hive-disjoint train/val/calibration
splits, and emits a reproducible fine-tuning config (`lr=3e-5`, cosine decay,
frozen early backbone blocks).
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from ml.training.phase1_dataset_and_pretrain import (
    build_loho_splits,
    verify_zero_hive_leakage,
)

VALID_HIVE_TYPES = {"langstroth", "ktbh", "log"}
VALID_LIGHTING_BUCKETS = {"dawn", "noon_glare", "shade", "dusk"}
VALID_VERDICTS = {"confirmed", "false_alarm", "unsure"}
ALLOWED_TRAINING_VERIFICATION_STATUSES = {"farmer_verified", "corroborated_multimodal"}
UNTRUSTED_AUTO_SOURCES = {
    "raw_llm",
    "llm_unverified",
    "ceba_chat",
    "beevision",
    "framesense",
    "fusion_disagreement",
    "uncorroborated_single_sensor",
}


@dataclass(frozen=True)
class KenyanDomainAdaptConfig:
    learning_rate: float = 3e-5
    lr_scheduler: str = "cosine"
    freeze_backbone_layers: int = 10  # Freeze stem + early blocks; fine-tune top-2 blocks + heads
    epochs: int = 20
    batch_size: int = 16
    min_verified_samples: int = 20
    n_loho_folds: int = 5


def classify_coloss_varroa_band(mites_per_300_bees: Optional[float]) -> Dict[str, Any]:
    """
    Standardized COLOSS BEEBOOK / HBHC 300-bee alcohol/soap wash thresholds:
    - < 2.0%: acceptable
    - 2.0% - 3.0%: caution
    - > 3.0%: colony_loss_risk (action threshold)
    """
    if mites_per_300_bees is None:
        return {"infestation_pct": None, "risk_band": "unmeasured"}
    pct = round((float(mites_per_300_bees) / 300.0) * 100.0, 2)
    if pct < 2.0:
        band = "acceptable"
    elif pct <= 3.0:
        band = "caution"
    else:
        band = "colony_loss_risk"
    return {"infestation_pct": pct, "risk_band": band}


def load_verified_active_learning_jsonl(jsonl_path: Path) -> List[Dict[str, Any]]:
    """
    Loads verified Kenyan active-learning samples, enforcing PRD-08 anti-hallucination
    governance: excludes 'unsure' labels and rejects any record whose explicit
    `verification_status` is not in `{"farmer_verified", "corroborated_multimodal"}`.
    """
    if not jsonl_path.exists():
        return []
    records: List[Dict[str, Any]] = []
    for raw in jsonl_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        item = json.loads(line)
        if "verification_status" in item:
            explicit_status = item["verification_status"]
            if explicit_status is None:
                continue
            norm_status = str(explicit_status).lower().strip()
            if norm_status not in ALLOWED_TRAINING_VERIFICATION_STATUSES:
                continue
        else:
            norm_status = "farmer_verified"

        source = str(item.get("source", "")).lower().strip()
        if source in UNTRUSTED_AUTO_SOURCES and norm_status != "farmer_verified":
            continue

        verdict = str(item.get("verdict", "")).lower().strip()
        if verdict not in {"confirmed", "false_alarm"}:
            continue
        hive_id = str(item.get("hive_id", "")).strip()
        if not hive_id:
            continue
        raw_apiary_id = item.get("apiary_id")
        apiary_id = (
            str(raw_apiary_id).strip()
            if raw_apiary_id is not None and str(raw_apiary_id).strip()
            else None
        )
        hive_type = str(item.get("hive_type", "langstroth")).lower().strip()
        if hive_type not in VALID_HIVE_TYPES:
            hive_type = "langstroth"
        lighting = str(item.get("lighting_bucket", "dawn")).lower().strip()
        if lighting == "noon":
            lighting = "noon_glare"
        if lighting not in VALID_LIGHTING_BUCKETS:
            lighting = "dawn"
        wash = classify_coloss_varroa_band(item.get("wash_mites_per_300_bees"))
        records.append(
            {
                "sample_id": item.get("sample_id"),
                "hive_id": hive_id,
                "apiary_id": apiary_id,
                "hive_type": hive_type,
                "lighting_bucket": lighting,
                "stratum_key": f"{hive_type}:{lighting}",
                "verdict": verdict,
                "verification_status": norm_status,
                "coloss_infestation_pct": wash["infestation_pct"],
                "coloss_risk_band": wash["risk_band"],
                "queen_or_eggs_seen": item.get("queen_or_eggs_seen"),
            }
        )
    return records


def build_phase2_adaptation_package(
    records: Sequence[Dict[str, Any]],
    output_dir: Path,
    cfg: KenyanDomainAdaptConfig = KenyanDomainAdaptConfig(),
) -> Dict[str, Any]:
    """
    Validates strata coverage, builds hive-disjoint LOHO splits, verifies zero
    leakage, and writes the Phase 2 Kenyan fine-tuning plan.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    strata_counts: Dict[str, int] = {}
    distinct_hives = sorted({str(r["hive_id"]) for r in records if r.get("hive_id")})
    for r in records:
        key = str(r.get("stratum_key", "unknown"))
        strata_counts[key] = strata_counts.get(key, 0) + 1

    folds_summary: List[Dict[str, int]] = []
    ready_for_finetune = len(records) >= cfg.min_verified_samples and len(distinct_hives) >= 2
    if len(distinct_hives) >= 2:
        n_folds = min(cfg.n_loho_folds, len(distinct_hives))
        folds = build_loho_splits(records, hive_key="hive_id", n_folds=n_folds)
        for idx, fold in enumerate(folds):
            verify_zero_hive_leakage(fold["train"], fold["val"], hive_key="hive_id")
            folds_summary.append(
                {
                    "fold": idx,
                    "train_samples": len(fold["train"]),
                    "val_samples": len(fold["val"]),
                }
            )

    summary = {
        "phase": "phase_2_kenyan_domain_adaptation",
        "ready_for_finetune": ready_for_finetune,
        "total_verified_samples": len(records),
        "distinct_hives": len(distinct_hives),
        "strata_counts": strata_counts,
        "loho_folds": folds_summary,
        "hyperparameters": asdict(cfg),
        "stage2_command": (
            "python ml/beehealth_ai/scripts/train_yolo_p2_focal.py "
            "--config ml/beehealth_ai/configs/varroa_queen_yolo_p2.yaml "
            f"--stage 2 --lr {cfg.learning_rate} --freeze {cfg.freeze_backbone_layers}"
        ),
    }
    (output_dir / "phase2_kenyan_adaptation_plan.json").write_text(
        json.dumps(summary, indent=2),
        encoding="utf-8",
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="BeeYield Phase 2 Kenyan Domain Adaptation")
    parser.add_argument(
        "--verified-jsonl",
        type=Path,
        default=Path("data/kenyan_verified_active_learning.jsonl"),
        help="Path to verified active-learning JSONL",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path("ml/training/artifacts/phase2"),
        help="Directory to write Phase 2 adaptation plan",
    )
    args = parser.parse_args()
    records = load_verified_active_learning_jsonl(args.verified_jsonl)
    summary = build_phase2_adaptation_package(records, args.out_dir)
    print(
        f"[Phase 2] Processed {summary['total_verified_samples']} verified samples across "
        f"{summary['distinct_hives']} hives (ready={summary['ready_for_finetune']})."
    )


if __name__ == "__main__":
    main()
