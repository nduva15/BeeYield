"""Tests for BeeYield Full-Stack Training Pipeline (Phases 1-3)."""

from __future__ import annotations

import json
from pathlib import Path
import numpy as np
import pytest

from ml.training.phase1_dataset_and_pretrain import (
    PHASE1_DATASET_CATALOG,
    build_loho_splits,
    export_phase1_plan,
    verify_zero_hive_leakage,
)
from ml.training.phase2_kenyan_domain_adapt import (
    build_phase2_adaptation_package,
    classify_coloss_varroa_band,
    load_verified_active_learning_jsonl,
)
from ml.training.phase3_calibrate_quantize_ota import (
    build_atomic_ota_manifest,
    compute_brier,
    compute_ece_10bin,
    evaluate_release_gates,
    fit_temperature_scalar,
    sigmoid,
)


def test_phase1_loho_zero_hive_leakage(tmp_path: Path) -> None:
    records = [
        {"sample_id": f"s-{h}-{i}", "hive_id": f"KBZ-KTBH-00{h}"}
        for h in range(1, 6)
        for i in range(4)
    ]
    folds = build_loho_splits(records, n_folds=5)
    assert len(folds) == 5
    for fold in folds:
        verify_zero_hive_leakage(fold["train"], fold["val"])
        assert len(fold["train"]) == 16
        assert len(fold["val"]) == 4

    manifest = export_phase1_plan(tmp_path)
    data = json.loads(manifest.read_text(encoding="utf-8"))
    assert len(data["datasets"]) == len(PHASE1_DATASET_CATALOG)


def test_phase1_leakage_guard_raises_on_overlap() -> None:
    with pytest.raises(ValueError, match="Data leakage detected"):
        verify_zero_hive_leakage(
            [{"hive_id": "HIVE-1"}, {"hive_id": "HIVE-2"}],
            [{"hive_id": "HIVE-2"}],
        )


def test_phase2_coloss_wash_and_kenyan_adaptation(tmp_path: Path) -> None:
    assert classify_coloss_varroa_band(3)["risk_band"] == "acceptable"  # 1.0%
    assert classify_coloss_varroa_band(7.5)["risk_band"] == "caution"  # 2.5%
    assert classify_coloss_varroa_band(12)["risk_band"] == "colony_loss_risk"  # 4.0%

    jsonl_file = tmp_path / "verified.jsonl"
    lines = []
    for h in range(1, 6):
        for i in range(5):
            lines.append(
                json.dumps(
                    {
                        "sample_id": f"al-{h}-{i}",
                        "hive_id": f"KBZ-KTBH-0{h}",
                        "hive_type": "ktbh",
                        "lighting_bucket": "dawn",
                        "verdict": "confirmed" if i % 2 == 0 else "false_alarm",
                        "wash_mites_per_300_bees": 6,
                    }
                )
            )
    lines.append(json.dumps({"sample_id": "skip-unsure", "hive_id": "KBZ-1", "verdict": "unsure"}))
    jsonl_file.write_text("\n".join(lines), encoding="utf-8")

    records = load_verified_active_learning_jsonl(jsonl_file)
    assert len(records) == 25  # 'unsure' excluded
    summary = build_phase2_adaptation_package(records, tmp_path / "out")
    assert summary["ready_for_finetune"] is True
    assert summary["distinct_hives"] == 5
    assert len(summary["loho_folds"]) == 5


def test_phase3_temperature_calibration_and_ota_manifest() -> None:
    rng = np.random.default_rng(42)
    true_logits = rng.normal(0.0, 1.5, size=400)
    targets = (rng.uniform(0.0, 1.0, size=400) < sigmoid(true_logits)).astype(np.float64)
    overconfident_logits = true_logits * 2.4

    t_opt = fit_temperature_scalar(overconfident_logits, targets)
    assert t_opt > 1.5

    brier_before = compute_brier(sigmoid(overconfident_logits), targets)
    brier_after = compute_brier(sigmoid(overconfident_logits / t_opt), targets)
    assert brier_after < brier_before

    ece_after = compute_ece_10bin(sigmoid(overconfident_logits / t_opt), targets)
    audit = evaluate_release_gates(
        temperature_t=t_opt,
        fp32_macro_f1=0.925,
        int8_macro_f1=0.920,
        fp32_ece=min(0.03, ece_after),
        int8_ece=min(0.035, ece_after),
        brier_before=brier_before,
        brier_after=brier_after,
    )
    assert audit.passed is True

    manifest = build_atomic_ota_manifest(model_version="bv-v3.1.0-kenya", audit=audit)
    assert manifest["release_gate_passed"] is True
    assert manifest["rollout_policy"]["canary_cohort_pct"] == 10
    assert manifest["rollout_policy"]["shadow_duration_days"] == 7
    assert len(manifest["manifest_sha256"]) == 64
