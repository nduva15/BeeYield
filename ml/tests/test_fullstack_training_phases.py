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


def test_phase2_lighting_strata_apiary_id_and_anti_hallucination_guard(tmp_path: Path) -> None:
    jsonl_file = tmp_path / "kenyan_strata.jsonl"
    rows = [
        {
            "sample_id": "s-noon-glare",
            "hive_id": "KBZ-01",
            "apiary_id": "APIARY-KIBWEZI",
            "hive_type": "ktbh",
            "lighting_bucket": "noon_glare",
            "verdict": "confirmed",
            "verification_status": "farmer_verified",
        },
        {
            "sample_id": "s-shade",
            "hive_id": "KBZ-02",
            "apiary_id": "APIARY-MAKUENI",
            "hive_type": "log",
            "lighting_bucket": "shade",
            "verdict": "false_alarm",
            "verification_status": "corroborated_multimodal",
        },
        {
            "sample_id": "s-legacy-noon",
            "hive_id": "KBZ-03",
            "apiary_id": "APIARY-KITUI",
            "hive_type": "langstroth",
            "lighting_bucket": "noon",
            "verdict": "confirmed",
        },
        # Must be rejected by PRD-08 anti-hallucination guard despite verdict="confirmed"
        {
            "sample_id": "s-rejected-unverified",
            "hive_id": "KBZ-04",
            "apiary_id": "APIARY-KITUI",
            "hive_type": "ktbh",
            "lighting_bucket": "dawn",
            "verdict": "confirmed",
            "verification_status": "unverified",
        },
        {
            "sample_id": "s-rejected-null-status",
            "hive_id": "KBZ-05",
            "apiary_id": "APIARY-KITUI",
            "hive_type": "ktbh",
            "lighting_bucket": "dawn",
            "verdict": "confirmed",
            "verification_status": None,
        },
        {
            "sample_id": "s-rejected-ceba-auto",
            "hive_id": "KBZ-06",
            "apiary_id": "APIARY-KITUI",
            "hive_type": "ktbh",
            "lighting_bucket": "shade",
            "verdict": "confirmed",
            "source": "ceba_chat",
            "verification_status": "corroborated_multimodal",
        },
    ]
    jsonl_file.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")

    records = load_verified_active_learning_jsonl(jsonl_file)
    by_id = {r["sample_id"]: r for r in records}
    assert set(by_id.keys()) == {"s-noon-glare", "s-shade", "s-legacy-noon"}
    assert by_id["s-noon-glare"]["lighting_bucket"] == "noon_glare"
    assert by_id["s-noon-glare"]["stratum_key"] == "ktbh:noon_glare"
    assert by_id["s-noon-glare"]["apiary_id"] == "APIARY-KIBWEZI"
    assert by_id["s-shade"]["lighting_bucket"] == "shade"
    assert by_id["s-shade"]["stratum_key"] == "log:shade"
    assert by_id["s-legacy-noon"]["lighting_bucket"] == "noon_glare"


def test_phase3_release_gate_requires_strict_brier_improvement() -> None:
    equal_brier = evaluate_release_gates(
        temperature_t=1.0,
        fp32_macro_f1=0.930,
        int8_macro_f1=0.925,
        fp32_ece=0.025,
        int8_ece=0.028,
        brier_before=0.075,
        brier_after=0.075,
    )
    assert equal_brier.passed is False
    assert any("Brier" in reason for reason in equal_brier.reasons)


def test_active_learning_verify_request_schema_coercions() -> None:
    from backend.app.schemas.beeyield_ai import ActiveLearningVerifyRequest

    req_canonical = ActiveLearningVerifyRequest(
        sample_id="sample-001",
        hive_id="KBZ-KTBH-01",
        apiary_id="APIARY-01",
        hive_type="ktbh",
        lighting_bucket="noon_glare",
        verdict="confirmed",
        notes=None,
        captured_at="2026-12-18T09:00:00Z",
    )
    assert req_canonical.lighting_bucket == "noon_glare"
    assert req_canonical.notes == ""
    assert req_canonical.apiary_id == "APIARY-01"

    req_legacy = ActiveLearningVerifyRequest(
        sample_id="sample-002",
        hive_id="KBZ-LG-02",
        hive_type="langstroth",
        lighting_bucket="noon",
        verdict="false_alarm",
        notes=None,
        captured_at="2026-12-18T12:00:00Z",
    )
    assert req_legacy.lighting_bucket == "noon_glare"
    assert req_legacy.notes == ""

    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        ActiveLearningVerifyRequest(
            sample_id="sample-003",
            hive_id="KBZ-LG-03",
            hive_type="langstroth",
            lighting_bucket="midnight_invalid",
            verdict="confirmed",
            notes="x" * 501,
            captured_at="2026-12-18T12:00:00Z",
        )
