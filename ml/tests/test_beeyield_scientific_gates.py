"""
CEBA AI v2 Scientific Acceptance & Release Gate Tests (Subsystem B)
==================================================================
Covers R2 & SPEC §3 across:
  1. `ml/beesound_ai/beesound/pipeline_v5.py` & `configs/sound_v5.yaml`:
     - `low_freq_200hz_prob` in `SoundAnalysisResult.to_fusion_observation_kwargs()`
     - Dual-timescale acoustic drift (7d circadian EWMA + 21-28d frozen-ref OLS slope)
     - 20th-percentile temporal floor for piping prominence (no 12.0 dB clamp)
     - `ferrari_500_600_surge_ratio` <= 25 dB (<= 316.23) cap
     - Log-odds blending of ONNX + physics rules
     - `AcousticConfig.from_yaml("sound_v5.yaml")` reconciliation
     - Train-only post-split Michelsen parametric piping synthesis & `source_prior`
  2. `ml/fusion/multimodal_fusion.py` & `thermal_phenology.py`:
     - `source_prior` on `ModalityEvidence` prior-mismatch fix (p=0.5 -> LLR=0)
     - Coupled 3-class competing-risk output (`sum == 1.0`, `SWARM_REPRODUCTIVE` / `ABSCOND_STRESS`, `shadow_mode`)
     - `sudden_exodus` widened to `-6.0 <= delta_60m_kg <= -0.8`
     - 24h detrended sine fit for `Ta`
     - `queen_cell_type` clinical safety gate (never cull supersedure/emergency/play_cup/queenless)
  3. `ml/beehealth_ai/beehealth/validation_al.py` & `ml/fusion/shadow_pilot_evaluator.py`:
     - Two-tier LOHO release gates (`tier1 >= 0.72`, `tier2 >= 0.85`)
     - Canonical `[0.55, 0.85)` active-learning uncertainty band
     - Event-level PR-AUC, hive-cluster bootstrap CIs, cross-confusion <= 10%, ECE <= 0.04
"""

from __future__ import annotations

import math
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
from typing import Any, Dict, List

import numpy as np
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
for _p in (
    REPO_ROOT / "ml" / "beesound_ai",
    REPO_ROOT / "ml" / "beehealth_ai",
    REPO_ROOT / "ml",
    REPO_ROOT,
):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

from ml.beehealth_ai.beehealth.validation_al import (  # noqa: E402
    ActiveLearningQueue,
    evaluate_production_release_gates,
)
from ml.beesound_ai.beesound.dataset_registry import (  # noqa: E402
    TIER1_SINGLE_CLIP_LOHO_GATES,
    TIER2_LONGITUDINAL_MULTIMODAL_TARGETS,
)
from ml.beesound_ai.beesound.pipeline_v5 import (  # noqa: E402
    AcousticConfig,
    BioacousticFeatures,
    CircadianAcousticBaseline,
    EdgeSoundPipelineV5,
    VadState,
    _detect_narrowband_pulses,
    _logit,
    _sigmoid,
    compute_stft_magnitude,
)
from ml.fusion.multimodal_fusion import (  # noqa: E402
    BayesianLogOddsFuser,
    EntranceTrafficObservation,
    EventDecisionStatus,
    HivePersistenceState,
    ModalityEvidence,
    MultimodalFusionEngine,
    NO_REQUEEN_DESTROY_WARNING,
    SoundObservation,
    TrackStage,
    VisionObservation,
    compute_thermal_phenology,
    compute_weight_phenology,
)
from ml.fusion.shadow_pilot_evaluator import (  # noqa: E402
    ABSCOND_STRESS,
    SWARM_REPRODUCTIVE,
    ShadowPilotEvent,
    evaluate_shadow_pilot,
    evaluate_swarm_ground_truth_events,
)


class _StubOnnxSession:
    def __init__(self, logits: List[float], input_name: str = "pcen_mel") -> None:
        self._logits = np.asarray(logits, dtype=np.float32)[None, :]
        self._input_name = input_name

    def get_inputs(self) -> List[SimpleNamespace]:
        return [SimpleNamespace(name=self._input_name)]

    def run(self, _outputs: Any, _feed: Dict[str, np.ndarray]) -> List[np.ndarray]:
        return [self._logits]


def _make_healthy_buzz(duration_s: float = 4.0, sr: int = 16000, seed: int = 7) -> np.ndarray:
    rng = np.random.default_rng(seed)
    t = np.arange(int(sr * duration_s), dtype=np.float64) / float(sr)
    return (
        0.22 * np.sin(2.0 * math.pi * 235.0 * t)
        + 0.08 * np.sin(2.0 * math.pi * 470.0 * t)
        + 0.006 * rng.normal(size=t.size)
    )


def _nominal_weight_and_thermal() -> tuple[Any, Any]:
    hours_w = np.arange(24 * 10, dtype=np.float64)
    weights = 24.0 + 0.045 * (hours_w / 24.0) + 0.25 * np.sin(2.0 * math.pi * hours_w / 24.0)
    w_nom = compute_weight_phenology(weights)

    hours_t = np.arange(48, dtype=np.float64)
    ext = 26.0 + 7.5 * np.sin(2.0 * math.pi * hours_t / 24.0)
    internal = 34.9 + 0.4 * np.sin(2.0 * math.pi * hours_t / 24.0)
    t_nom = compute_thermal_phenology(internal, ext)
    return w_nom, t_nom


# ===========================================================================
# 1. Subsystem B1: BeeSound v5 DSP, YAML Drift, & Michelsen Synthesis
# ===========================================================================


class TestBeeSoundV5ScientificGates:
    def test_sound_v5_yaml_reconciled_with_acoustic_config(self) -> None:
        yaml_path = REPO_ROOT / "ml" / "beesound_ai" / "configs" / "sound_v5.yaml"
        cfg = AcousticConfig.from_yaml(yaml_path)

        assert cfg.nominal_duty_cycle_min == 10
        assert cfg.escalated_duty_cycle_min == 2
        assert cfg.ewma_alpha == pytest.approx(0.03)
        assert cfg.clip_duration_s == pytest.approx(12.0)
        assert cfg.min_hnr_db == pytest.approx(1.5)
        assert cfg.long_window_days == 28
        assert cfg.frozen_ref_days == 7
        assert cfg.iot_decimated_profile is False

        iot_cfg = AcousticConfig.from_yaml(yaml_path, use_iot_decimated_profile=True, subspecies="scutellata")
        assert iot_cfg.sample_rate == 4000
        assert iot_cfg.nominal_duty_cycle_min == 10
        assert iot_cfg.clip_duration_s == pytest.approx(12.0)
        assert iot_cfg.subspecies == "scutellata"

    def test_low_freq_200hz_prob_emitted_and_zeroed_on_rejection(self) -> None:
        pipe = EdgeSoundPipelineV5(AcousticConfig(subspecies="scutellata"))
        base = CircadianAcousticBaseline()
        sr = 16000
        t = np.arange(sr * 4, dtype=np.float64) / float(sr)

        # Elevated ~195 Hz drone/pre-swarm band relative to 240 Hz hum
        low_200_sig = (
            0.35 * np.sin(2.0 * math.pi * 195.0 * t)
            + 0.08 * np.sin(2.0 * math.pi * 245.0 * t)
            + 0.005 * np.random.default_rng(3).normal(size=t.size)
        )
        res_ok = pipe.process_window("KBZ-S1", low_200_sig, 1700000000.0, 10.0, 29.0, base)
        assert res_ok.quality.passed is True
        assert res_ok.low_freq_200hz_prob > 0.50
        kwargs_ok = res_ok.to_fusion_observation_kwargs()
        assert kwargs_ok["low_freq_200hz_prob"] == pytest.approx(res_ok.low_freq_200hz_prob)

        # Deadout / silent clip must abstain honestly with low_freq_200hz_prob == 0.0
        silent = 1e-6 * np.random.default_rng(4).normal(size=t.size)
        res_dead = pipe.process_window("KBZ-S1", silent, 1700000600.0, 10.0, 29.0, base)
        assert res_dead.quality.vad_state == VadState.DEADOUT_EMPTY
        assert res_dead.to_fusion_observation_kwargs()["available"] is False
        assert res_dead.to_fusion_observation_kwargs()["low_freq_200hz_prob"] == 0.0

    def test_dual_timescale_drift_detects_28d_gradual_buildup(self) -> None:
        base = CircadianAcousticBaseline(ewma_alpha=0.03, long_window_days=28, frozen_ref_days=7)
        cfg = AcousticConfig()

        # Simulate 24 days: days 0..6 stable frozen ref (-20 dB), days 7..23 gradual +0.25 dB/day
        # rise in 180-250 Hz energy and bandwidth broadening (too slow to trip 3-sigma fast EWMA)
        last_report = None
        for day in range(24):
            inc = max(0, day - 6) * 0.28
            feat = BioacousticFeatures(
                aci=45.0,
                adi=1.5,
                band_100_250_db=-20.0 + inc,
                band_250_450_db=-24.0,
                band_300_650_db=-25.0,
                band_500_600_db=-28.0,
                band_600_2000_db=-30.0,
                high_freq_1500_3000_db=-32.0,
                spectral_centroid_hz=260.0,
                ferrari_110_300_broadening=-4.0 + 0.16 * max(0, day - 6),
                ferrari_500_600_surge_ratio=0.5,
                tooting_pulse_count=0,
                tooting_max_prominence_db=0.0,
                quacking_pulse_count=0,
                quacking_max_prominence_db=0.0,
                robbing_transient_crest=3.0,
                band_180_250_db=-19.0 + inc,
            )
            last_report = base.evaluate_and_update(
                local_hour=10.0,
                ambient_temp_c=28.0,
                features=feat,
                cfg=cfg,
                day_index=day,
            )

        assert last_report is not None
        lt = base.get_long_term_drift()
        assert lt["reference_locked"] is True
        assert lt["days_observed"] == 24
        assert lt["long_term_drift_db"] > 3.5
        assert lt["long_term_slope_db_per_day"] > 0.15
        assert lt["slow_drift_detected"] is True
        assert last_report.long_term_drift_db == pytest.approx(lt["long_term_drift_db"])
        assert last_report.long_term_slope_db_per_day == pytest.approx(lt["long_term_slope_db_per_day"])

        restored = CircadianAcousticBaseline.from_dict(base.to_dict())
        assert restored.get_long_term_drift()["slow_drift_detected"] is True

    def test_20th_percentile_piping_floor_sustains_long_toot_without_12db_clamp(self) -> None:
        sr = 16000
        duration_s = 4.0
        t = np.arange(int(sr * duration_s), dtype=np.float64) / float(sr)
        rng = np.random.default_rng(12)
        # Background hum + broadband bed
        sig = 0.08 * np.sin(2.0 * math.pi * 210.0 * t) + 0.02 * rng.normal(size=t.size)
        # Sustained 2.4 s toot (>50% of 4s clip!) at ~10.5 dB prominence (< 12 dB old clamp)
        toot_mask = (t >= 0.4) & (t < 2.8)
        sig[toot_mask] += 0.14 * np.sin(2.0 * math.pi * 440.0 * t[toot_mask])

        mag, freqs = compute_stft_magnitude(sig, sr, n_fft=1024, hop_length=256)
        count, max_prom = _detect_narrowband_pulses(
            mag * mag,
            freqs,
            hop_sec=256 / float(sr),
            f_lo=350.0,
            f_hi=500.0,
            min_dur_s=0.45,
            max_dur_s=2.85,
            prominence_db=9.0,
            require_harmonic=False,
        )
        assert count == 1
        assert max_prom >= 9.0

    def test_ferrari_surge_ratio_db_excess_cap_and_log_odds_onnx_blend(self) -> None:
        sr = 16000
        t = np.arange(sr * 4, dtype=np.float64) / float(sr)
        # Extreme single-tone artifact at 560 Hz (> 45 dB above quiet 215-300 Hz hum)
        extreme_sig = (
            0.002 * np.sin(2.0 * math.pi * 240.0 * t)
            + 0.70 * np.sin(2.0 * math.pi * 560.0 * t)
            + 0.003 * np.random.default_rng(8).normal(size=t.size)
        )
        pipe_no_onnx = EdgeSoundPipelineV5(AcousticConfig(subspecies="scutellata"))
        base = CircadianAcousticBaseline()
        res = pipe_no_onnx.process_window("KBZ-CAP", extreme_sig, 1700000000.0, 12.0, 30.0, base)

        max_linear_cap = 10.0 ** (25.0 / 10.0)
        assert res.features.ferrari_500_600_surge_ratio > 1.0
        assert res.features.ferrari_500_600_surge_ratio <= max_linear_cap + 1e-6

        # Log-odds pooling check: extreme ONNX logit (-6.0 -> ~0.0025) vs healthy buzz physics
        healthy = _make_healthy_buzz()
        base_phys = CircadianAcousticBaseline()
        res_phys = pipe_no_onnx.process_window("KBZ-LO", healthy, 1700000000.0, 12.0, 30.0, base_phys)
        p_phys = res_phys.prime_swarm_500_600hz_prob

        onnx_logits = [6.0, -4.0, -4.0, -4.0, -4.0, -4.0]
        p_onnx = _sigmoid(6.0)
        pipe_onnx = EdgeSoundPipelineV5(
            AcousticConfig(subspecies="scutellata"),
            onnx_session=_StubOnnxSession(onnx_logits),
        )
        res_blend = pipe_onnx.process_window(
            "KBZ-LO", healthy, 1700000000.0, 12.0, 30.0, CircadianAcousticBaseline()
        )
        expected_log_odds = _sigmoid(0.75 * _logit(p_onnx, 1e-4) + 0.25 * _logit(p_phys, 1e-4))
        linear_blend = 0.75 * p_onnx + 0.25 * p_phys
        assert res_blend.prime_swarm_500_600hz_prob == pytest.approx(expected_log_odds, abs=1e-4)
        assert abs(res_blend.prime_swarm_500_600hz_prob - linear_blend) > 0.05

    def test_train_only_michelsen_synthesis_post_split_and_source_prior(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        import pandas as pd

        try:
            import torch  # noqa: F401
        except ImportError:
            torch_mod = ModuleType("torch")
            nn_mod = ModuleType("torch.nn")
            nn_mod.Module = type("Module", (), {})
            f_mod = ModuleType("torch.nn.functional")
            nn_mod.functional = f_mod
            utils_mod = ModuleType("torch.utils")
            data_mod = ModuleType("torch.utils.data")
            data_mod.Dataset = type("Dataset", (), {})
            data_mod.DataLoader = type("DataLoader", (), {})
            data_mod.WeightedRandomSampler = type("WeightedRandomSampler", (), {})
            torch_mod.nn = nn_mod
            torch_mod.utils = utils_mod
            utils_mod.data = data_mod
            torch_mod.Tensor = object
            torch_mod.device = object
            monkeypatch.setitem(sys.modules, "torch", torch_mod)
            monkeypatch.setitem(sys.modules, "torch.nn", nn_mod)
            monkeypatch.setitem(sys.modules, "torch.nn.functional", f_mod)
            monkeypatch.setitem(sys.modules, "torch.utils", utils_mod)
            monkeypatch.setitem(sys.modules, "torch.utils.data", data_mod)
            monkeypatch.delitem(
                sys.modules, "ml.beesound_ai.training.train_bc_resnet2", raising=False
            )

        from ml.beesound_ai.training.train_bc_resnet2 import (
            LABELS as SOUND_LABELS,
            build_group_disjoint_dataframes,
            build_train_only_michelsen_samples,
            compute_effective_training_priors,
            synthesize_michelsen_piping_sample,
        )

        # 1. Parametric Michelsen tooting & quacking waveform properties
        rng = np.random.default_rng(101)
        toot_wav = synthesize_michelsen_piping_sample(
            sample_rate=16000, duration_s=12.0, piping_type="tooting", rng=rng
        )
        quack_wav = synthesize_michelsen_piping_sample(
            sample_rate=16000, duration_s=12.0, piping_type="quacking", rng=rng
        )
        assert toot_wav.shape == (16000 * 12,)
        assert quack_wav.shape == (16000 * 12,)
        assert np.max(np.abs(toot_wav)) <= 1.0

        # Tooting should place strong energy in 380-520 Hz + 2nd harmonic 760-1040 Hz
        spec_t = np.abs(np.fft.rfft(toot_wav)) ** 2
        freqs_t = np.fft.rfftfreq(toot_wav.size, d=1.0 / 16000.0)
        toot_f0_pow = float(np.mean(spec_t[(freqs_t >= 370) & (freqs_t <= 530)]))
        toot_h2_pow = float(np.mean(spec_t[(freqs_t >= 740) & (freqs_t <= 1060)]))
        floor_pow = float(np.mean(spec_t[(freqs_t >= 1800) & (freqs_t <= 2400)]))
        assert toot_f0_pow > floor_pow * 10.0
        assert toot_h2_pow > floor_pow * 3.0

        # 2. Strict post-split train-only synthesis & leakage assertion
        rows = []
        for g_idx in range(6):
            for s in range(3):
                row = {
                    "wav_path": f"/nonexistent/h{g_idx}_{s}.wav",
                    "apiary_id": f"APIARY-{g_idx}",
                    "hive_id": f"HIVE-{g_idx}",
                    **{lbl: int(s == 0 and lbl == "queen_tooting") for lbl in SOUND_LABELS},
                }
                rows.append(row)
        df = pd.DataFrame(rows)
        train_df, val_df, cal_df, test_df, split_meta = build_group_disjoint_dataframes(df, fold_idx=0)
        assert set(train_df["apiary_id"]).isdisjoint(set(test_df["apiary_id"]))
        assert set(train_df["apiary_id"]).isdisjoint(set(cal_df["apiary_id"]))

        synth_samples, synth_meta = build_train_only_michelsen_samples(
            train_df=train_df,
            cfg=AcousticConfig(),
            ratio=0.5,
            seed=99,
            disallowed_groups=split_meta["test_groups"] + split_meta["calibration_groups"],
            group_key="apiary_id",
        )
        assert synth_meta["enabled"] is True
        assert len(synth_samples) >= 1
        assert len(val_df) > 0 and len(test_df) > 0

        # Attempting to pass val/test groups into train-only synthesis MUST fail closed
        with pytest.raises(AssertionError, match="group leakage"):
            build_train_only_michelsen_samples(
                train_df=test_df,
                cfg=AcousticConfig(),
                ratio=0.5,
                disallowed_groups=split_meta["test_groups"],
                group_key="apiary_id",
            )

        # 3. Effective post-pos_weight source_prior metadata
        priors = compute_effective_training_priors(
            pos_counts=[10.0, 5.0, 5.0, 8.0, 6.0, 4.0],
            neg_counts=[90.0, 95.0, 95.0, 92.0, 94.0, 96.0],
            pos_weights=[9.0, 19.0, 19.0, 11.5, 15.6, 20.0],
        )
        assert priors["source_prior"]["queen_tooting"] == pytest.approx(0.5, abs=1e-3)
        assert priors["training_prior"] == priors["source_prior"]


# ===========================================================================
# 2. Subsystem B2: Multimodal Fusion, Competing Risks & Clinical Safety Gate
# ===========================================================================


class TestMultimodalFusionScientificGates:
    def test_source_prior_eliminates_phantom_alert_at_neutral_p05(self) -> None:
        fuser = BayesianLogOddsFuser()
        res = fuser.fuse(
            prior=0.05,
            evidences=[
                ModalityEvidence("sound", probability=0.5, quality=0.95, weight=1.1, source_prior=0.5),
                ModalityEvidence("vision", probability=0.5, quality=0.95, weight=1.0, source_prior=0.5),
                ModalityEvidence("entrance", probability=0.5, quality=0.95, weight=1.0, source_prior=0.5),
            ],
        )
        assert res.fused_prob == pytest.approx(0.05, abs=1e-6)

        engine = MultimodalFusionEngine()
        w_nom, t_nom = _nominal_weight_and_thermal()
        dec = engine.evaluate(
            hive_id="KBZ-NEUT-01",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                bearding_turbulence_prob=0.50,
                robbing_fighting_prob=0.50,
            ),
            sound=SoundObservation(
                available=True,
                quality_score=0.92,
                prime_swarm_500_600hz_prob=0.50,
                queen_tooting_prob=0.50,
                queenless_roaring_prob=0.50,
                robbing_agitation_600_2000hz_prob=0.50,
                absconding_agitation_prob=0.50,
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert dec.swarm_track.probability == pytest.approx(0.05, abs=0.01)
        assert dec.fused_probability < 0.05
        assert dec.p_nominal > 0.80
        assert dec.primary_event_type is None
        assert dec.status in {
            EventDecisionStatus.HEALTHY,
            EventDecisionStatus.ACTIVE_LEARNING_QUEUE,
        }

    def test_neutral_p05_all_modalities_returns_healthy_zero_disagreement(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _nominal_weight_and_thermal()
        dec = engine.evaluate(
            hive_id="KBZ-NEUT-ALL-01",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                varroa_prob=0.50,
                dwv_prob=0.50,
                ant_intrusion_prob=0.50,
                shb_prob=0.50,
                predator_wasp_prob=0.50,
                robbing_fighting_prob=0.50,
                bearding_turbulence_prob=0.50,
            ),
            sound=SoundObservation(
                available=True,
                quality_score=0.92,
                prime_swarm_500_600hz_prob=0.50,
                queen_tooting_prob=0.50,
                queen_quacking_prob=0.50,
                queenless_roaring_prob=0.50,
                robbing_agitation_600_2000hz_prob=0.50,
                absconding_agitation_prob=0.50,
                low_freq_200hz_prob=0.50,
            ),
            entrance=EntranceTrafficObservation(
                available=True,
                quality_score=0.92,
                swarm_outflow_prob=0.50,
                predator_prob=0.50,
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert dec.status == EventDecisionStatus.HEALTHY
        assert dec.disagreement_score == pytest.approx(0.0, abs=1e-6)
        assert dec.swarm_track.stage == TrackStage.NONE
        assert dec.absconding_track.stage == TrackStage.NONE
        assert dec.primary_event_type is None
        assert dec.route_to_active_learning is False

    def test_coupled_3_class_competing_risk_and_shadow_mode(self, monkeypatch: pytest.MonkeyPatch) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _nominal_weight_and_thermal()
        hours = np.arange(48, dtype=np.float64)

        # 1. Reproductive swarm scenario -> SWARM_REPRODUCTIVE, sum == 1.0, shadow_mode default True
        monkeypatch.delenv("SWARM_ALERT_SHADOW_MODE", raising=False)
        t_swarm = compute_thermal_phenology(
            35.0 + 0.4 * np.sin(2.0 * math.pi * hours / 24.0),
            26.0 + 7.5 * np.sin(2.0 * math.pi * hours / 24.0),
            recent_internal_5min_c=[34.4, 34.9, 35.3, 34.3, 33.6, 33.0],
        )
        dec_swarm = engine.evaluate(
            hive_id="KBZ-CR-SWARM",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                brood_solidity_pct=88.0,
                queen_cell_count=3,
                queen_cell_type="swarm_margin",
            ),
            sound=SoundObservation(
                available=True, quality_score=0.92, prime_swarm_500_600hz_prob=0.90
            ),
            thermal=t_swarm,
            weight=w_nom,
            state=HivePersistenceState(),
        )
        assert dec_swarm.p_swarm_reproductive is not None
        assert dec_swarm.p_abscond_stress is not None
        assert dec_swarm.p_nominal is not None
        assert (
            dec_swarm.p_swarm_reproductive + dec_swarm.p_abscond_stress + dec_swarm.p_nominal
        ) == pytest.approx(1.0, abs=1e-6)
        assert dec_swarm.primary_event_type == "SWARM_REPRODUCTIVE"
        assert dec_swarm.p_swarm_reproductive > dec_swarm.p_abscond_stress
        assert dec_swarm.shadow_mode is True

        # 2. Stress absconding scenario -> ABSCOND_STRESS, shadow_mode=False when env disabled
        monkeypatch.setenv("SWARM_ALERT_SHADOW_MODE", "false")
        hours_d = np.arange(24 * 16, dtype=np.float64)
        w_dearth = compute_weight_phenology(
            24.0 - 0.055 * (hours_d / 24.0) + 0.12 * np.sin(2.0 * math.pi * hours_d / 24.0)
        )
        t_weak = compute_thermal_phenology(
            32.5 + 3.2 * np.sin(2.0 * math.pi * hours / 24.0),
            26.0 + 7.5 * np.sin(2.0 * math.pi * hours / 24.0),
        )
        dec_abs = engine.evaluate(
            hive_id="KBZ-CR-ABS",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.90,
                brood_solidity_pct=48.0,
                forager_flux_ratio=0.25,
                mites_per_100_bees_ile=3.5,
            ),
            sound=SoundObservation(
                available=True,
                quality_score=0.90,
                absconding_agitation_prob=0.85,
                low_freq_200hz_prob=0.82,
            ),
            thermal=t_weak,
            weight=w_dearth,
            state=HivePersistenceState(low_ti_hours=36.0, absconding_agitation_hours=54.0, last_eval_epoch_s=1765266400.0),
        )
        assert (
            dec_abs.p_swarm_reproductive + dec_abs.p_abscond_stress + dec_abs.p_nominal  # type: ignore[operator]
        ) == pytest.approx(1.0, abs=1e-6)
        assert dec_abs.primary_event_type == "ABSCOND_STRESS"
        assert dec_abs.p_abscond_stress > dec_abs.p_swarm_reproductive  # type: ignore[operator]
        assert dec_abs.shadow_mode is False

    @pytest.mark.parametrize(
        ("delta_kg", "expected"),
        [
            (-0.79, False),
            (-0.80, True),
            (-2.50, True),
            (-4.20, True),
            (-6.00, True),
            (-6.01, False),
        ],
    )
    def test_sudden_exodus_window_widened_to_minus_6_kg(self, delta_kg: float, expected: bool) -> None:
        hours = np.arange(48, dtype=np.float64)
        weights = 25.0 + 0.1 * np.sin(2.0 * math.pi * hours / 24.0)
        subhourly = [(0.0, 25.0), (1800.0, 25.0), (3600.0, 25.0 + delta_kg)]
        phen = compute_weight_phenology(weights, recent_subhourly_kg=subhourly)
        assert phen.delta_60m_kg == pytest.approx(delta_kg, abs=1e-4)
        assert phen.sudden_exodus_detected is expected

    def test_24h_sine_fit_for_ta_removes_linear_drift(self) -> None:
        hours = np.arange(24, dtype=np.float64)
        # 1. Diurnal 0.5 C sine + +0.18 C/h drift (raw ptp ~4.68 C; 24h sine fit suppresses raw ptp >55%)
        internal_drifting = 34.0 + 0.18 * hours + 0.5 * np.sin(2.0 * math.pi * hours / 24.0)
        external = 25.0 + 7.0 * np.sin(2.0 * math.pi * hours / 24.0)
        phen = compute_thermal_phenology(internal_drifting, external)
        assert phen.available is True
        assert phen.ta_internal_c < float(np.ptp(internal_drifting)) * 0.45
        assert phen.ta_external_c == pytest.approx(14.0, abs=0.25)
        assert phen.thermoregulation_index is not None and phen.thermoregulation_index >= 0.85

        # 2. Orthogonal high-frequency oscillation is rejected completely by the 24h harmonic fit
        internal_hf_noise = (
            34.0
            + 0.5 * np.sin(2.0 * math.pi * hours / 24.0)
            + 0.4 * np.sin(10.0 * math.pi * hours / 24.0)
        )
        phen_hf = compute_thermal_phenology(internal_hf_noise, external)
        assert phen_hf.ta_internal_c == pytest.approx(1.0, abs=0.05)

    @pytest.mark.parametrize(
        "blocked_cell_type",
        ["supersedure_or_emergency_face", "play_cup", "unknown"],
    )
    def test_queen_cell_type_clinical_safety_gate_never_culls_non_swarm_cells(
        self, blocked_cell_type: str
    ) -> None:
        engine = MultimodalFusionEngine()
        hours = np.arange(48, dtype=np.float64)
        # Weakened thermal (TI < 0.85) + piping
        t_weak = compute_thermal_phenology(
            33.0 + 3.0 * np.sin(2.0 * math.pi * hours / 24.0),
            26.0 + 7.5 * np.sin(2.0 * math.pi * hours / 24.0),
        )
        hours_w = np.arange(24 * 10, dtype=np.float64)
        w_neg = compute_weight_phenology(24.0 - 0.04 * (hours_w / 24.0))

        dec = engine.evaluate(
            hive_id="KBZ-QC-SAFE",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                queen_status="queen_cells_spotted",
                queen_cell_count=2,
                queen_cell_type=blocked_cell_type,
            ),
            sound=SoundObservation(
                available=True,
                quality_score=0.92,
                queen_tooting_prob=0.88,
                queen_quacking_prob=0.84,
            ),
            thermal=t_weak,
            weight=w_neg,
            state=HivePersistenceState(consecutive_piping_windows=2),
        )
        assert NO_REQUEEN_DESTROY_WARNING in dec.recommended_action
        assert "cull surplus" not in dec.recommended_action.lower()
        assert dec.evidence.get("no_requeen_destroy_warning") is True

    def test_queen_cell_type_swarm_margin_allows_split_only_when_queenright_healthy(self) -> None:
        engine = MultimodalFusionEngine()
        w_nom, t_nom = _nominal_weight_and_thermal()

        # Healthy swarm_margin -> split/cull guidance allowed
        dec_ok = engine.evaluate(
            hive_id="KBZ-QC-SWARM",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                queen_status="queen_cells_spotted",
                queen_cell_count=3,
                queen_cell_type="swarm_margin",
            ),
            sound=SoundObservation(
                available=True,
                quality_score=0.92,
                queen_tooting_prob=0.88,
                queen_quacking_prob=0.85,
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(consecutive_piping_windows=2),
        )
        assert NO_REQUEEN_DESTROY_WARNING not in dec_ok.recommended_action
        assert "cull surplus swarm-margin queen cells" in dec_ok.recommended_action.lower()

        # Even if labeled swarm_margin, missing_queen_prob >= 0.45 MUST block culling
        dec_missing_q = engine.evaluate(
            hive_id="KBZ-QC-MQ",
            timestamp_s=1765270000.0,
            vision=VisionObservation(
                available=True,
                quality_score=0.92,
                queen_status="queen_cells_spotted",
                queen_cell_count=3,
                queen_cell_type="swarm_margin",
                missing_queen_prob=0.65,
            ),
            sound=SoundObservation(
                available=True,
                quality_score=0.92,
                queen_tooting_prob=0.88,
                queen_quacking_prob=0.85,
            ),
            thermal=t_nom,
            weight=w_nom,
            state=HivePersistenceState(consecutive_piping_windows=2),
        )
        assert NO_REQUEEN_DESTROY_WARNING in dec_missing_q.recommended_action
        assert "cull surplus" not in dec_missing_q.recommended_action.lower()


# ===========================================================================
# 3. Subsystem B3: Two-Tier LOHO Gates, [0.55, 0.85) AL Band & Shadow Evaluator
# ===========================================================================


class TestValidationAndShadowPilotGates:
    def test_two_tier_loho_gates_and_canonical_active_learning_band(self, tmp_path: Path) -> None:
        assert TIER1_SINGLE_CLIP_LOHO_GATES["min_multiclass_loho_macro_f1"] == pytest.approx(0.72)
        assert TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_multiclass_macro_f1"] == pytest.approx(0.85)

        t1_pass = evaluate_production_release_gates(
            {"audio_loao_macro_f1": 0.74, "ece_10bin": 0.035},
            tier="tier1",
        )
        assert t1_pass["release_approved"] is True
        assert t1_pass["evaluation_tier"] == "tier1_single_clip_loho"

        t2_fail = evaluate_production_release_gates(
            {"audio_loao_macro_f1": 0.74, "ece_10bin": 0.035},
            tier="tier2",
        )
        assert t2_fail["release_approved"] is False
        assert "audio_loao_macro_f1" in t2_fail["failed_gates"]

        t2_pass = evaluate_production_release_gates(
            {
                "audio_loao_macro_f1": 0.86,
                "ece_10bin": 0.03,
                "swarm_vs_absconding_cross_confusion_rate": 0.08,
                "shadow_pilot_false_alarms_per_hive_month": 0.20,
            },
            tier="tier2",
        )
        assert t2_pass["release_approved"] is True

        # Canonical half-open [0.55, 0.85) active learning band
        assert ActiveLearningQueue.should_queue(0.549, False) is False
        assert ActiveLearningQueue.should_queue(0.55, False) is True
        assert ActiveLearningQueue.should_queue(0.849, False) is True
        assert ActiveLearningQueue.should_queue(0.85, False) is False

        q = ActiveLearningQueue(tmp_path / "uncertain.jsonl")
        assert q.enqueue("s-low", "H1", 0.50, "swarm_urgent") is None
        assert q.enqueue("s-hi", "H1", 0.85, "swarm_urgent") is None
        assert q.enqueue("s-mid", "H1", 0.70, "swarm_urgent") is not None

    def test_shadow_pilot_pr_auc_cluster_bootstrap_cross_confusion_and_ece(self) -> None:
        # 1. Passing pilot across 10 hives: well-calibrated, zero cross-confusion, high PR-AUC
        good_events: List[ShadowPilotEvent] = []
        for h in range(10):
            hive = f"KBZ-{h:02d}"
            # Confirmed reproductive swarm (well-calibrated 0.98 confidence)
            good_events.append(
                ShadowPilotEvent(
                    hive_id=hive,
                    event_status="swarm_urgent",
                    fused_probability=0.98,
                    sms_dispatched=True,
                    ground_truth_confirmed=True,
                    predicted_event_type=SWARM_REPRODUCTIVE,
                    ground_truth_event_type=SWARM_REPRODUCTIVE,
                    p_swarm_reproductive=0.94,
                    p_abscond_stress=0.03,
                    p_nominal=0.03,
                )
            )
            # Confirmed absconding stress (well-calibrated 0.97 confidence)
            good_events.append(
                ShadowPilotEvent(
                    hive_id=hive,
                    event_status="dearth_absconding_risk",
                    fused_probability=0.97,
                    sms_dispatched=True,
                    ground_truth_confirmed=True,
                    predicted_event_type=ABSCOND_STRESS,
                    ground_truth_event_type=ABSCOND_STRESS,
                    p_swarm_reproductive=0.03,
                    p_abscond_stress=0.94,
                    p_nominal=0.03,
                )
            )
            # Well-calibrated nominal negatives (prob ~ 0.02)
            good_events.append(
                ShadowPilotEvent(
                    hive_id=hive,
                    event_status="healthy",
                    fused_probability=0.02,
                    sms_dispatched=False,
                    ground_truth_confirmed=False,
                    predicted_event_type="NOMINAL",
                    ground_truth_event_type="NOMINAL",
                    p_swarm_reproductive=0.01,
                    p_abscond_stress=0.01,
                    p_nominal=0.98,
                )
            )

        res_ok = evaluate_shadow_pilot(good_events, num_hives=10, duration_days=30.0, n_bootstraps=120)
        assert res_ok["release_ready"] is True
        assert res_ok["ece_10bin"] <= 0.04
        assert res_ok["cross_confusion_rate"] == 0.0
        assert res_ok["pr_auc"] >= 0.95
        assert res_ok["swarm_reproductive_pr_auc"] >= 0.95
        assert res_ok["abscond_stress_pr_auc"] >= 0.95
        cis = res_ok["hive_cluster_cis"]
        assert cis["pr_auc"]["num_clusters"] == 10
        assert cis["pr_auc"]["ci_low"] <= cis["pr_auc"]["point"] <= cis["pr_auc"]["ci_high"]

        # 2. Cross-confusion > 10% and ECE > 0.04 must fail release_ready
        bad_events = list(good_events)
        # Inject 4 cross-confused events out of ~24 track positives (> 10%) and overconfident FP
        for i in range(4):
            bad_events.append(
                ShadowPilotEvent(
                    hive_id=f"KBZ-{i:02d}",
                    event_status="swarm_urgent",
                    fused_probability=0.95,
                    sms_dispatched=True,
                    ground_truth_confirmed=True,
                    predicted_event_type=SWARM_REPRODUCTIVE,
                    ground_truth_event_type=ABSCOND_STRESS,
                    p_swarm_reproductive=0.88,
                    p_abscond_stress=0.07,
                    p_nominal=0.05,
                )
            )
        for i in range(6):
            bad_events.append(
                ShadowPilotEvent(
                    hive_id=f"KBZ-{i:02d}",
                    event_status="swarm_urgent",
                    fused_probability=0.95,
                    sms_dispatched=True,
                    ground_truth_confirmed=False,
                    predicted_event_type=SWARM_REPRODUCTIVE,
                    ground_truth_event_type="NOMINAL",
                    p_swarm_reproductive=0.90,
                    p_abscond_stress=0.05,
                    p_nominal=0.05,
                    shadow_mode=True,
                )
            )
        res_bad = evaluate_shadow_pilot(bad_events, num_hives=10, duration_days=30.0, n_bootstraps=80)
        assert res_bad["cross_confusion_rate"] > 0.10
        assert res_bad["ece_10bin"] > 0.04
        assert res_bad["gates"]["cross_confusion_passed"] is False
        assert res_bad["gates"]["ece_calibration_passed"] is False
        assert res_bad["release_ready"] is False

        # 3. `evaluate_swarm_ground_truth_events` excludes pending/expired rows
        gt_rows = [
            {
                "hive_id": "H-1",
                "event_type": "SWARM_REPRODUCTIVE",
                "p_swarm_reproductive": 0.91,
                "p_abscond_stress": 0.04,
                "p_nominal": 0.05,
                "fused_prob": 0.91,
                "shadow_mode": True,
                "status": "approved_forwarded",
            },
            {
                "hive_id": "H-2",
                "event_type": "ABSCOND_STRESS",
                "p_swarm_reproductive": 0.03,
                "p_abscond_stress": 0.92,
                "p_nominal": 0.05,
                "fused_prob": 0.92,
                "shadow_mode": True,
                "status": "pending_officer_review",
            },
            {
                "hive_id": "H-3",
                "event_type": "SWARM_REPRODUCTIVE",
                "p_swarm_reproductive": 0.89,
                "p_abscond_stress": 0.06,
                "p_nominal": 0.05,
                "fused_prob": 0.89,
                "shadow_mode": True,
                "status": "expired",
            },
        ]
        gt_eval = evaluate_swarm_ground_truth_events(gt_rows, num_hives=3, duration_days=30.0, n_bootstraps=40)
        assert gt_eval["total_events_evaluated"] == 1
        assert gt_eval["pending_ground_truth_excluded"] == 2
