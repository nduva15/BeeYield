"""
R1 Validation Tests:
  - BeeSound v5.0 Calibration & Temperature Scaling (`ml/beesound_ai/beesound/calibration_v5.py`)
  - Coupled Sensor + Acoustic + Satellite Benchmark (`ml/fusion/benchmark_sensor_acoustic_satellite.py`)
  - Persisted Validation Artifact (`ml/fusion/artifacts/sensor_acoustic_satellite_validation.json`)
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
for p in (
    REPO_ROOT,
    REPO_ROOT / "ml",
    REPO_ROOT / "ml" / "beesound_ai",
    REPO_ROOT / "ml" / "beehealth_ai",
):
    sp = str(p)
    if sp not in sys.path:
        sys.path.insert(0, sp)

from ml.beesound_ai.beesound.calibration_v5 import (  # noqa: E402
    REQUIRED_FIXTURE_NAMES,
    compute_binary_ece_and_brier,
    fit_temperature_scaling,
    generate_r1_acoustic_fixtures,
    run_calibration_benchmark,
)
from ml.fusion.benchmark_sensor_acoustic_satellite import (  # noqa: E402
    DEFAULT_ARTIFACT_PATH,
    run_sensor_acoustic_satellite_benchmark,
)


def test_r1_acoustic_fixtures_and_calibration_gates() -> None:
    fixtures = generate_r1_acoustic_fixtures(sample_rate=16000, duration_s=3.0)
    assert set(REQUIRED_FIXTURE_NAMES).issubset(fixtures.keys())

    report = run_calibration_benchmark(
        sample_rate=16000,
        duration_s=3.0,
        seed=2026,
        n_jitter_replicates=2,
    )
    assert report["schema_version"] == "beesound-calibration-v5.0"
    assert report["track_a"]["ece_10bin"] <= 0.04
    assert report["track_a"]["noise_far"] <= 0.03
    assert report["track_a"]["gain_invariance_0_005x_passed"] is True
    assert report["track_a"]["discrete_state_accuracy"] >= 0.85
    assert report["track_b_pam"]["precision_1s"] >= 0.90
    assert report["track_b_pam"]["pam_weights_loaded"] is False
    assert report["track_b_pam"]["evidence_tier"] == "pollination-telemetry"
    assert report["all_gates_passed"] is True
    assert all(report["gates"].values())


def test_temperature_scaling_and_binary_ece_helpers() -> None:
    # Overconfident logits: +4 for negatives? No: +6 for positives, -6 when sometimes wrong
    logits = [6.0, 6.0, 6.0, 6.0, -6.0, -6.0, -6.0, 6.0]
    labels = [1, 1, 1, 1, 0, 0, 0, 0]
    fit = fit_temperature_scaling(logits, labels)
    assert fit["temperature"] > 1.0
    assert fit["nll_after"] <= fit["nll_before"]

    cal = compute_binary_ece_and_brier([1, 0, 1, 0], [0.95, 0.05, 0.90, 0.10])
    assert 0.0 <= cal["ece_10bin"] <= 0.10
    assert cal["brier_score"] == pytest.approx(0.00625, abs=1e-4)


def test_coupled_sensor_acoustic_satellite_benchmark_and_artifact(tmp_path: Path) -> None:
    tmp_out = tmp_path / "validation.json"
    report = run_sensor_acoustic_satellite_benchmark(artifact_path=tmp_out)
    assert tmp_out.exists()
    assert report["sensors_connected"] is False
    assert report["summary"]["total_scenarios"] == 6
    assert report["summary"]["passed_scenarios"] == 6
    assert report["summary"]["all_passed"] is True

    scenario_ids = [s["scenario_id"] for s in report["scenarios"]]
    assert scenario_ids == [
        "healthy_nectar_flow",
        "prime_swarm_coupled_thermo_acoustic",
        "dearth_absconding_pathway_a_satellite_corroborated",
        "disturbance_absconding_pathway_b",
        "false_alarm_suppression_single_sensor_noise",
        "missing_sensor_graceful_degradation",
    ]
    assert all(s["passed"] is True for s in report["scenarios"])

    # Verify committed repository artifact matches schema and passes all 6 scenarios
    assert DEFAULT_ARTIFACT_PATH.exists(), f"Missing {DEFAULT_ARTIFACT_PATH}"
    persisted = json.loads(DEFAULT_ARTIFACT_PATH.read_text(encoding="utf-8"))
    assert persisted["sensors_connected"] is False
    assert persisted["summary"]["total_scenarios"] == 6
    assert persisted["summary"]["passed_scenarios"] == 6
    assert persisted["summary"]["all_passed"] is True
    assert all(s["passed"] is True for s in persisted["scenarios"])
