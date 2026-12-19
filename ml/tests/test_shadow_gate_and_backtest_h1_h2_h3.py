"""
Regression & Static Audit Tests for Squad P1-E:
  - ``ml/fusion/shadow_gate.py`` (DualTrackTemporalDecay + ShadowReleaseGateEvaluator)
  - ``ml/fusion/backtest_h1_h2_h3.py`` (H1/H2/H3 proofs + anti-leakage + Markdown report)
  - ``supabase/migrations/20261219180000_prd15_prd16_framesense_swarm_shadow_triage.sql``
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any, Dict

import numpy as np
import pytest

from ml.fusion.backtest_h1_h2_h3 import (
    evaluate_h1_dual_pass_vision,
    evaluate_h2_swarm_lead_time,
    evaluate_h3_swarm_vs_absconding,
    format_proof_markdown,
    run_full_scientific_proof_suite,
)
from ml.fusion.shadow_gate import (
    DEFAULT_DECAY_SPECS,
    ROLLOUT_PRODUCTION_SMS,
    ROLLOUT_SHADOW,
    DualTrackTemporalDecay,
    ShadowGateInputs,
    ShadowReleaseGateEvaluator,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
MIGRATION_PATH = (
    REPO_ROOT
    / "supabase"
    / "migrations"
    / "20261219180000_prd15_prd16_framesense_swarm_shadow_triage.sql"
)


def _valid_gate_inputs(**overrides: Any) -> ShadowGateInputs:
    base: Dict[str, Any] = {
        "verified_episodes": 36,
        "disjoint_apiaries": 3,
        "hive_types": 2,
        "swarm_recall_5_7d": 0.82,
        "false_alerts_per_hive_month": 0.6,
        "critical_false_sms_per_hive_month": 0.2,
        "swarm_abscond_f1": 0.90,
        "track_confusion_rate": 0.05,
        "ece_10bin": 0.025,
        "brier_cal": 0.045,
        "brier_raw": 0.110,
        "clock_sync_valid_pct": 0.992,
    }
    base.update(overrides)
    return ShadowGateInputs(**base)


def _build_passing_proof_kwargs() -> Dict[str, Any]:
    # H1: 100 comb frames, 3-pass beats equalized with >= 10 discordant wins
    y_comb = ([0] * 34) + ([1] * 33) + ([2] * 33)
    comb_3pass = list(y_comb)
    comb_3pass[0] = 1
    comb_3pass[34] = 2
    comb_eq = list(y_comb)
    for idx in (1, 2, 3, 4, 35, 36, 37, 38, 67, 68, 69, 70):
        comb_eq[idx] = (comb_eq[idx] + 1) % 3
    comb_raw = list(comb_eq)
    for idx in (5, 6, 7, 8, 9, 39, 40, 41, 42, 71, 72, 73):
        comb_raw[idx] = (comb_raw[idx] + 2) % 3

    y_var = ([1] * 25) + ([0] * 25)
    p_var = list(y_var)
    p_var[0] = 0
    p_var[25] = 1

    y_lar = ([1] * 20) + ([0] * 20)
    p_lar = list(y_lar)
    p_lar[0] = 0
    p_lar[20] = 1

    h1_kwargs = {
        "y_comb_true": y_comb,
        "comb_pred_raw": comb_raw,
        "comb_pred_eq": comb_eq,
        "comb_pred_3pass": comb_3pass,
        "y_varroa_true_hd": y_var,
        "varroa_pred_3pass_hd": p_var,
        "y_larvae_true": y_lar,
        "larvae_pred_3pass": p_lar,
    }

    # H2: 80 samples across 8 hives; candidate strongly outperforms baseline at 7d and 14d
    rng = np.random.default_rng(7)
    y7 = np.array(([1] * 40) + ([0] * 40), dtype=np.int64)
    hive_ids = [f"HIVE-{i % 8:02d}" for i in range(80)]
    cand_7d = np.clip(
        np.where(y7 == 1, rng.normal(0.84, 0.08, 80), rng.normal(0.16, 0.08, 80)),
        0.01,
        0.99,
    )
    base_7d = np.clip(
        np.where(y7 == 1, rng.normal(0.58, 0.18, 80), rng.normal(0.42, 0.18, 80)),
        0.01,
        0.99,
    )
    cand_14d = np.clip(
        np.where(y7 == 1, rng.normal(0.76, 0.12, 80), rng.normal(0.24, 0.12, 80)),
        0.01,
        0.99,
    )
    base_14d = np.clip(
        np.where(y7 == 1, rng.normal(0.55, 0.20, 80), rng.normal(0.45, 0.20, 80)),
        0.01,
        0.99,
    )
    h2_kwargs = {
        "y_true_7d": y7.tolist(),
        "scores_baseline_7d": base_7d.tolist(),
        "scores_candidate_7d": cand_7d.tolist(),
        "y_true_14d": y7.tolist(),
        "scores_baseline_14d": base_14d.tolist(),
        "scores_candidate_14d": cand_14d.tolist(),
        "hive_ids_7d": hive_ids,
        "hive_ids_14d": hive_ids,
        "n_bootstraps": 200,
    }

    # H3: 100 samples: 60 nominal, 20 swarm_reproductive, 20 abscond_stress
    y3 = (["nominal"] * 60) + (["swarm_reproductive"] * 20) + (["abscond_stress"] * 20)
    pred_fus = list(y3)
    pred_fus[0] = "swarm_reproductive"  # 1 false alert
    pred_fus[60] = "abscond_stress"     # 1 cross-track confusion (1/40 = 0.025 < 0.10)
    pred_fus[80] = "nominal"            # 1 missed abscond

    pred_aud = list(y3)
    for idx in (1, 2, 3, 4, 5, 61, 62, 63, 64, 65, 81, 82, 83, 84):
        pred_aud[idx] = "abscond_stress" if y3[idx] != "abscond_stress" else "swarm_reproductive"

    # Well-calibrated binary event probabilities (true mean = 0.40)
    # 60 nominals at ~0.04, 40 events at ~0.95 -> empirical ~0.016/0.983 with tiny ECE
    probs_cal = ([0.03] * 59) + [0.95] + ([0.97] * 38) + [0.05, 0.95]
    probs_raw = ([0.28] * 60) + ([0.62] * 40)

    h3_kwargs = {
        "y_true": y3,
        "pred_fusion": pred_fus,
        "pred_audio_baseline": pred_aud,
        "probs_cal_event": probs_cal,
        "probs_raw_event": probs_raw,
        "hive_months": 10.0,
        "critical_false_sms_count": 1,
    }

    train_records = [
        {"apiary_id": "API-A", "hive_id": "H-01", "captured_at_utc": "2026-01-01T00:00:00Z"},
        {"apiary_id": "API-A", "hive_id": "H-01", "captured_at_utc": "2026-01-01T01:00:00Z"},
        {"apiary_id": "API-A", "hive_id": "H-02", "captured_at_utc": "2026-01-01T00:00:00Z"},
    ]
    test_records = [
        {"apiary_id": "API-B", "hive_id": "H-10", "captured_at_utc": "2026-02-01T00:00:00Z"},
        {"apiary_id": "API-B", "hive_id": "H-10", "captured_at_utc": "2026-02-01T02:00:00Z"},
        {"apiary_id": "API-C", "hive_id": "H-20", "captured_at_utc": "2026-02-01T00:00:00Z"},
    ]

    return {
        "train_records": train_records,
        "test_records": test_records,
        "h1_kwargs": h1_kwargs,
        "h2_kwargs": h2_kwargs,
        "h3_kwargs": h3_kwargs,
        "verified_episodes": 40,
        "disjoint_apiaries": 3,
        "hive_types": 2,
        "clock_sync_valid_pct": 0.995,
    }


def test_dual_track_temporal_decay_exact_prd16_contract() -> None:
    decay = DualTrackTemporalDecay()
    expected_specs = {
        "acoustic_14_28d": (72.0, 336.0),
        "acoustic_3_7d": (24.0, 120.0),
        "acoustic_0_72h_piping": (6.0, 48.0),
        "vision_queen_cells": (72.0, 168.0),
        "vision_comb_metrics": (96.0, 240.0),
        "plip_weight": (6.0, 36.0),
        "apisense_env": (6.0, 36.0),
    }
    assert set(DEFAULT_DECAY_SPECS.keys()) == set(expected_specs.keys())

    for key, (hl, ttl) in expected_specs.items():
        spec = decay.decay_spec(key)
        assert spec.half_life_h == hl
        assert spec.ttl_h == ttl
        # Exact half-life check: w(dt == H, q) == 0.5 * q
        assert decay.weight(key, hl, 0.80) == pytest.approx(0.40, abs=1e-12)
        # Quality clamped to [0, 1]
        assert decay.weight(key, hl, 1.8) == pytest.approx(0.50, abs=1e-12)
        # Zero age
        assert decay.weight(key, 0.0, 0.9) == pytest.approx(0.9, abs=1e-12)
        # At TTL boundary still active; past TTL returns 0.0
        assert decay.weight(key, ttl, 1.0) > 0.0
        assert decay.weight(key, ttl + 0.001, 1.0) == 0.0
        # Negative future dt guard
        assert decay.weight(key, -0.01, 1.0) == 0.0
        # Low quality guard (< 0.35)
        assert decay.weight(key, 0.0, 0.349) == 0.0
        assert decay.weight(key, 0.0, 0.35) == pytest.approx(0.35, abs=1e-12)
        # Non-finite guards & bool guard
        assert decay.weight(key, math.nan, 0.9) == 0.0
        assert decay.weight(key, math.inf, 0.9) == 0.0
        assert decay.weight(key, 1.0, math.nan) == 0.0
        assert decay.weight(key, 1.0, -math.inf) == 0.0
        assert decay.weight(key, True, 0.9) == 0.0  # type: ignore[arg-type]

    with pytest.raises(KeyError):
        decay.weight("unknown_signal", 1.0, 0.9)


def test_shadow_release_gate_passes_all_six_and_fails_closed_individually() -> None:
    evaluator = ShadowReleaseGateEvaluator()

    ok = evaluator.evaluate(_valid_gate_inputs())
    assert ok.gate_passed is True
    assert ok.recommended_rollout_mode == ROLLOUT_PRODUCTION_SMS
    assert ok.failed_reasons == ()
    assert len(ok.checks) == 6
    assert all(ok.checks.values())

    # Clock sync None fails closed by default, passes only with explicit opt-out
    v_no_sync = evaluator.evaluate(_valid_gate_inputs(clock_sync_valid_pct=None))
    assert v_no_sync.gate_passed is False
    assert v_no_sync.recommended_rollout_mode == ROLLOUT_SHADOW
    assert v_no_sync.checks["gate_6_clock_sync"] is False

    v_waived = evaluator.evaluate(
        _valid_gate_inputs(clock_sync_valid_pct=None), require_clock_sync=False
    )
    assert v_waived.gate_passed is True
    assert v_waived.recommended_rollout_mode == ROLLOUT_PRODUCTION_SMS

    # Each individual violated gate + invalid numeric inputs must fail closed
    failing_cases = [
        ("gate_1_cohort_coverage", {"verified_episodes": 29}),
        ("gate_1_cohort_coverage", {"verified_episodes": 0}),
        ("gate_1_cohort_coverage", {"verified_episodes": -5}),
        ("gate_1_cohort_coverage", {"disjoint_apiaries": 1}),
        ("gate_1_cohort_coverage", {"hive_types": 1}),
        ("gate_2_swarm_recall_5_7d", {"swarm_recall_5_7d": 0.699}),
        ("gate_2_swarm_recall_5_7d", {"swarm_recall_5_7d": math.nan}),
        ("gate_3_false_alarm_sla", {"false_alerts_per_hive_month": 1.01}),
        ("gate_3_false_alarm_sla", {"false_alerts_per_hive_month": -0.1}),
        ("gate_3_false_alarm_sla", {"critical_false_sms_per_hive_month": 0.51}),
        ("gate_3_false_alarm_sla", {"critical_false_sms_per_hive_month": math.inf}),
        ("gate_4_track_separation", {"swarm_abscond_f1": 0.849}),
        ("gate_4_track_separation", {"track_confusion_rate": 0.10}),
        ("gate_5_calibration_brier", {"ece_10bin": 0.041}),
        ("gate_5_calibration_brier", {"brier_cal": 0.110, "brier_raw": 0.110}),
        ("gate_5_calibration_brier", {"brier_cal": 0.120, "brier_raw": 0.110}),
        ("gate_5_calibration_brier", {"brier_raw": math.nan}),
        ("gate_6_clock_sync", {"clock_sync_valid_pct": 0.979}),
        ("gate_6_clock_sync", {"clock_sync_valid_pct": math.nan}),
    ]
    for gate_key, override in failing_cases:
        verdict = evaluator.evaluate(_valid_gate_inputs(**override))
        assert verdict.gate_passed is False, f"Expected fail for {override}"
        assert verdict.recommended_rollout_mode == ROLLOUT_SHADOW
        assert verdict.checks[gate_key] is False
        assert len(verdict.failed_reasons) >= 1


def test_backtest_h1_h2_h3_full_suite_and_markdown() -> None:
    kwargs = _build_passing_proof_kwargs()

    h1 = evaluate_h1_dual_pass_vision(**kwargs["h1_kwargs"])
    assert h1["passed"] is True
    assert h1["comb_macro_f1"] >= 0.92
    assert h1["varroa_f1_hd"] >= 0.90
    assert h1["larvae_accuracy"] > 0.85
    assert h1["mcnemar_vs_single_pass_eq"]["candidate_better"] is True
    assert h1["p_value"] < 0.05

    h2 = evaluate_h2_swarm_lead_time(**kwargs["h2_kwargs"])
    assert h2["passed"] is True
    assert h2["roc_auc_7d"] >= 0.88
    assert h2["roc_auc_14d"] >= 0.78
    assert h2["swarm_recall_5_7d"] >= 0.70
    assert h2["delong_7d"]["p_value"] < 0.05
    assert "ci_low" in h2["cluster_ci_7d"] and "ci_high" in h2["cluster_ci_7d"]

    h3 = evaluate_h3_swarm_vs_absconding(**kwargs["h3_kwargs"])
    assert h3["passed"] is True
    assert h3["macro_f1"] >= 0.85
    assert h3["track_confusion_rate"] < 0.10
    assert h3["false_alerts_per_hive_month"] <= 1.0
    assert h3["ece_10bin"] <= 0.04
    assert h3["brier_cal"] < h3["brier_raw"]
    assert {"reliability", "resolution", "uncertainty"}.issubset(h3.keys())
    assert h3["mcnemar_vs_audio_baseline"]["candidate_better"] is True
    assert set(h3["confusion_matrix"].keys()) == {"nominal", "swarm_reproductive", "abscond_stress"}

    report = run_full_scientific_proof_suite(**kwargs)
    assert report["all_hypotheses_passed"] is True
    assert report["shadow_gate_verdict"]["gate_passed"] is True
    assert report["shadow_gate_verdict"]["recommended_rollout_mode"] == ROLLOUT_PRODUCTION_SMS
    # Confirm report is fully JSON-serializable
    json.dumps(report)

    md = format_proof_markdown(report)
    assert "## H1" in md and "## H2" in md and "## H3" in md
    assert "production_farmer_sms" in md
    assert "`PASS`" in md


def test_backtest_rejects_leakage_and_negative_timestamps() -> None:
    kwargs = _build_passing_proof_kwargs()

    # Train/test (apiary_id, hive_id) overlap -> ValueError
    leaky_test = [
        {"apiary_id": "API-A", "hive_id": "H-01", "captured_at_utc": "2026-02-01T00:00:00Z"},
    ]
    with pytest.raises(ValueError, match="leakage"):
        run_full_scientific_proof_suite(**{**kwargs, "test_records": leaky_test})

    # Decreasing UTC timestamp within a hive -> ValueError
    bad_time_test = [
        {"apiary_id": "API-B", "hive_id": "H-10", "captured_at_utc": "2026-02-01T05:00:00Z"},
        {"apiary_id": "API-B", "hive_id": "H-10", "captured_at_utc": "2026-02-01T04:59:59Z"},
    ]
    with pytest.raises(ValueError, match="Non-monotonic"):
        run_full_scientific_proof_suite(**{**kwargs, "test_records": bad_time_test})


def test_sql_migration_static_security_and_schema_audit() -> None:
    assert MIGRATION_PATH.exists(), f"Missing migration: {MIGRATION_PATH}"
    sql = MIGRATION_PATH.read_text(encoding="utf-8")

    # Transaction wrapping
    assert re.search(r"^\s*BEGIN;\s*$", sql, flags=re.MULTILINE)
    assert re.search(r"^\s*COMMIT;\s*$", sql, flags=re.MULTILINE)

    # hive_id TEXT convention (no UUID mismatch)
    assert "hive_id             TEXT" in sql or re.search(r"\bhive_id\s+TEXT\b", sql)
    assert not re.search(r"\bhive_id\s+UUID\b", sql, flags=re.IGNORECASE)

    # Required ALTER TABLE columns
    for col in (
        "resolution_mode",
        "pipeline_mode",
        "target_status_json",
        "image_width",
        "image_height",
        "overlay_storage_path",
        "overlay_media_id",
        "pass_timings_ms",
        "inference_tier",
        "visible_cells",
        "bee_occluded_cells",
        "total_frame_cells",
        "bee_coverage_pct",
        "drone_brood_pct",
        "brood_solidity_pct",
        "bundle_id",
        "alert_track",
        "horizon_bucket",
        "p_swarm_reproductive",
        "p_abscond_stress",
        "swarm_stage",
        "abscond_stage",
        "modality_llr_breakdown",
        "shadow_mode",
        "dispatched_tier",
        "farmer_verdict",
        "verdict_source",
        "verdict_at",
        "captured_at",
        "evaluated_at",
        "clock_skew_s",
    ):
        assert re.search(rf"\b{col}\b", sql), f"Missing column {col}"

    # Stage CHECK constraints
    assert "'none', 'watch', 'prepare', 'imminent', 'departed'" in sql

    # All 7 new tables created
    group_a_tables = [
        "hive_acoustic_telemetry",
        "hive_acoustic_baselines",
        "hive_fusion_state",
        "colony_event_logs",
        "triage_active_learning_queue",
    ]
    gov_tables = [
        "alert_rollout_policies",
        "shadow_release_gate_runs",
    ]
    all_new_tables = group_a_tables + gov_tables
    for tbl in all_new_tables:
        assert re.search(
            rf"CREATE TABLE IF NOT EXISTS public\.{tbl}\b", sql
        ), f"Missing table {tbl}"

    # ENABLE + FORCE ROW LEVEL SECURITY on all 7 new tables
    for tbl in group_a_tables:
        assert f"'{tbl}'" in sql
    assert "ENABLE ROW LEVEL SECURITY" in sql
    assert "FORCE ROW LEVEL SECURITY" in sql
    for tbl in gov_tables:
        assert f"ALTER TABLE public.{tbl} ENABLE ROW LEVEL SECURITY;" in sql
        assert f"ALTER TABLE public.{tbl} FORCE ROW LEVEL SECURITY;" in sql
        assert f"REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.{tbl} FROM authenticated;" in sql
        assert f"GRANT SELECT ON public.{tbl} TO authenticated;" in sql
        # ZERO FOR ALL policy for authenticated / PUBLIC on governance tables
        assert not re.search(
            rf"CREATE POLICY\s+\S+\s+ON\s+public\.{tbl}\s+FOR ALL\s+TO\s+(authenticated|PUBLIC)",
            sql,
            flags=re.IGNORECASE | re.DOTALL,
        ), f"Forbidden FOR ALL policy for authenticated/PUBLIC on {tbl}"

    # Zero-drift sync beacon & BIGINT generated columns
    for token in (
        "sync_beacon_rx_utc",
        "sync_device_rtc_utc",
        "chk_sync_beacon_pair",
        "upload_latency_ms",
        "clock_offset_ms",
        "clock_drift_flag",
    ):
        assert token in sql, f"Missing token {token}"
    assert re.search(r"upload_latency_ms\s+BIGINT\s+GENERATED ALWAYS AS", sql)
    assert re.search(r"clock_offset_ms\s+BIGINT\s+GENERATED ALWAYS AS", sql)

    # ZERO generated-column cross-references (Postgres 15+ requirement)
    gen_pattern = re.compile(
        r"(\w+)\s+(?:BIGINT|BOOLEAN|INTEGER|INT|REAL|DOUBLE PRECISION)\s+GENERATED ALWAYS AS\s*\((.*?)\)\s*STORED",
        flags=re.DOTALL | re.IGNORECASE,
    )
    gen_defs = gen_pattern.findall(sql)
    assert len(gen_defs) == 3, f"Expected 3 generated columns, found {len(gen_defs)}"
    gen_names = {name.lower() for name, _ in gen_defs}
    for name, expr in gen_defs:
        others = gen_names - {name.lower()}
        for other in others:
            assert not re.search(rf"\b{other}\b", expr, flags=re.IGNORECASE), (
                f"Generated column {name} illegally references generated column {other}"
            )
