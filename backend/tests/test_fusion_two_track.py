"""Tests for PRD-05 v3.2 parallel two-track state machine (swarm_track vs absconding_track)."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.fusion.multimodal_fusion import (  # noqa: E402
    AlertSeverity,
    EventDecisionStatus,
    HivePersistenceState,
    MultimodalFusionEngine,
    SoundObservation,
    ThermalPhenology,
    TrackAssessment,
    TrackStage,
    VisionObservation,
    WeightPhenology,
)


def _baseline_thermal(**overrides) -> ThermalPhenology:
    defaults = dict(
        available=True,
        quality_score=0.95,
        current_brood_temp_c=34.8,
        mean_brood_temp_24h_c=34.7,
        ta_internal_c=0.8,
        ta_external_c=10.0,
        thermoregulation_index=0.92,
        brood_mass_proxy=61.0,
        ferrari_swarm_temp_drop_c=0.2,
        ferrari_swarm_signature=False,
        heat_stress_active=False,
    )
    defaults.update(overrides)
    return ThermalPhenology(**defaults)


def _baseline_weight(**overrides) -> WeightPhenology:
    defaults = dict(
        available=True,
        quality_score=0.95,
        current_weight_kg=32.0,
        running_avg_25h_kg=31.9,
        wcraw_g_per_day=120.0,
        wcraw_kg_per_week=0.84,
        negative_wcraw_days=0,
        wa_amplitude_kg=0.35,
        wa_r2=0.88,
        delta_60m_kg=-0.05,
        sudden_exodus_detected=False,
        robbing_weight_rate_g_per_hr=-20.0,
    )
    defaults.update(overrides)
    return WeightPhenology(**defaults)


def _baseline_vision(**overrides) -> VisionObservation:
    defaults = dict(
        available=True,
        quality_score=0.90,
        forager_flux_ratio=1.0,
        pollen_return_ratio=1.0,
        brood_solidity_pct=92.0,
        capped_brood_pct=45.0,
        open_brood_pct=25.0,
        nectar_cell_pct=35.0,
        pollen_cell_pct=15.0,
        bee_coverage_pct=60.0,
    )
    defaults.update(overrides)
    return VisionObservation(**defaults)


def _baseline_sound(**overrides) -> SoundObservation:
    defaults = dict(
        available=True,
        quality_score=0.90,
        prime_swarm_500_600hz_prob=0.04,
        queen_tooting_prob=0.02,
        queen_quacking_prob=0.02,
        queenless_roaring_prob=0.05,
        robbing_agitation_600_2000hz_prob=0.05,
        robbing_z_score=0.2,
        absconding_agitation_prob=0.05,
        low_freq_200hz_prob=0.10,
        is_daytime=True,
    )
    defaults.update(overrides)
    return SoundObservation(**defaults)


def test_healthy_baseline_yields_none_on_both_tracks() -> None:
    engine = MultimodalFusionEngine()
    state = HivePersistenceState()
    decision = engine.evaluate(
        hive_id="hive-healthy-01",
        timestamp_s=1_700_000_000.0,
        vision=_baseline_vision(),
        sound=_baseline_sound(),
        thermal=_baseline_thermal(),
        weight=_baseline_weight(),
        state=state,
    )

    assert decision.status == EventDecisionStatus.HEALTHY
    assert decision.severity == AlertSeverity.NONE
    assert isinstance(decision.swarm_track, TrackAssessment)
    assert isinstance(decision.absconding_track, TrackAssessment)
    assert decision.swarm_track.track == "swarm"
    assert decision.swarm_track.stage == TrackStage.NONE
    assert decision.swarm_track.pathway == "none"
    assert decision.absconding_track.track == "absconding"
    assert decision.absconding_track.stage == TrackStage.NONE
    assert decision.absconding_track.pathway == "none"


def test_low_freq_200hz_and_high_bee_coverage_triggers_swarm_watch() -> None:
    engine = MultimodalFusionEngine()
    state = HivePersistenceState()
    decision = engine.evaluate(
        hive_id="hive-watch-01",
        timestamp_s=1_700_000_000.0,
        vision=_baseline_vision(bee_coverage_pct=86.0),
        sound=_baseline_sound(low_freq_200hz_prob=0.68),
        thermal=_baseline_thermal(),
        weight=_baseline_weight(),
        state=state,
    )

    assert decision.swarm_track is not None
    assert decision.swarm_track.stage == TrackStage.WATCH
    assert "sound_200hz" in decision.swarm_track.active_modalities
    assert "vision" in decision.swarm_track.active_modalities
    assert decision.swarm_track.corroborated is True
    assert any("200 Hz" in r for r in decision.swarm_track.reasons)
    assert any("coverage" in r.lower() for r in decision.swarm_track.reasons)
    assert decision.absconding_track is not None
    assert decision.absconding_track.stage == TrackStage.NONE


def test_high_swarm_posterior_and_queen_piping_triggers_swarm_imminent() -> None:
    engine = MultimodalFusionEngine()
    state = HivePersistenceState()
    t0 = 1_700_000_000.0

    # Prime state with queen cells and two consecutive piping windows
    engine.evaluate(
        hive_id="hive-swarm-01",
        timestamp_s=t0,
        vision=_baseline_vision(
            queen_status="queen_cells_spotted",
            queen_cell_count=3,
            bearding_turbulence_prob=0.82,
            bee_coverage_pct=92.0,
        ),
        sound=_baseline_sound(
            prime_swarm_500_600hz_prob=0.91,
            queen_tooting_prob=0.88,
            queen_quacking_prob=0.82,
            low_freq_200hz_prob=0.74,
        ),
        thermal=_baseline_thermal(
            ferrari_swarm_temp_drop_c=2.1,
            ferrari_swarm_signature=True,
        ),
        weight=_baseline_weight(),
        state=state,
    )
    decision = engine.evaluate(
        hive_id="hive-swarm-01",
        timestamp_s=t0 + 300.0,
        vision=_baseline_vision(
            queen_status="queen_cells_spotted",
            queen_cell_count=3,
            bearding_turbulence_prob=0.85,
            bee_coverage_pct=93.0,
        ),
        sound=_baseline_sound(
            prime_swarm_500_600hz_prob=0.92,
            queen_tooting_prob=0.90,
            queen_quacking_prob=0.85,
            low_freq_200hz_prob=0.78,
        ),
        thermal=_baseline_thermal(
            ferrari_swarm_temp_drop_c=2.3,
            ferrari_swarm_signature=True,
        ),
        weight=_baseline_weight(),
        state=state,
    )

    # Legacy winner-take-all decision preserved
    assert decision.status == EventDecisionStatus.SWARM_URGENT
    assert decision.severity == AlertSeverity.URGENT_SMS
    assert decision.corroborated is True

    # Two-track swarm state machine flags IMMINENT
    assert decision.swarm_track is not None
    assert decision.swarm_track.stage == TrackStage.IMMINENT
    assert decision.swarm_track.corroborated is True
    assert decision.swarm_track.probability >= 0.80
    assert any("piping" in r.lower() or "tooting" in r.lower() for r in decision.swarm_track.reasons)
    assert decision.absconding_track is not None
    assert decision.absconding_track.stage == TrackStage.NONE


def test_dearth_triggers_absconding_prepare_or_imminent_independent_of_swarm() -> None:
    engine = MultimodalFusionEngine()
    state = HivePersistenceState(
        low_ti_hours=30.0,
        absconding_agitation_hours=50.0,
    )
    decision = engine.evaluate(
        hive_id="hive-dearth-01",
        timestamp_s=1_700_000_000.0,
        vision=_baseline_vision(
            forager_flux_ratio=0.30,
            nectar_cell_pct=8.0,
            open_brood_pct=5.0,
            bee_coverage_pct=55.0,
        ),
        sound=_baseline_sound(
            absconding_agitation_prob=0.84,
            low_freq_200hz_prob=0.05,
        ),
        thermal=_baseline_thermal(
            ta_internal_c=4.2,
            ta_external_c=12.0,
            thermoregulation_index=0.65,
        ),
        weight=_baseline_weight(
            wcraw_g_per_day=-140.0,
            wcraw_kg_per_week=-0.98,
            negative_wcraw_days=16,
        ),
        state=state,
    )

    # Legacy dearth status preserved
    assert decision.status == EventDecisionStatus.DEARTH_ABSCONDING_RISK
    assert decision.severity == AlertSeverity.ADVISORY

    # Absconding track elevated while swarm track stays NONE
    assert decision.absconding_track is not None
    assert decision.absconding_track.stage in (TrackStage.PREPARE, TrackStage.IMMINENT)
    assert decision.absconding_track.pathway == "dearth_absconding"
    assert decision.absconding_track.corroborated is True
    assert decision.swarm_track is not None
    assert decision.swarm_track.stage == TrackStage.NONE


def test_backward_compatibility_without_new_optional_fields() -> None:
    engine = MultimodalFusionEngine()
    state = HivePersistenceState()
    # Construct observations using only legacy fields (no low_freq_200hz_prob or Layer-2 % fields)
    decision = engine.evaluate(
        hive_id="hive-legacy-01",
        timestamp_s=1_700_000_000.0,
        vision=VisionObservation(available=True, quality_score=0.90),
        sound=SoundObservation(available=True, quality_score=0.90),
        thermal=_baseline_thermal(),
        weight=_baseline_weight(),
        state=state,
    )

    assert decision.hive_id == "hive-legacy-01"
    assert decision.status == EventDecisionStatus.HEALTHY
    assert decision.severity == AlertSeverity.NONE
    assert decision.fused_probability == 0.0
    assert isinstance(decision.active_modalities, tuple)
    assert isinstance(decision.evidence, dict)
    assert decision.swarm_track is not None and decision.swarm_track.stage == TrackStage.NONE
    assert decision.absconding_track is not None and decision.absconding_track.stage == TrackStage.NONE


def test_fusion_decision_track_probability_properties_decoupled() -> None:
    import math

    engine = MultimodalFusionEngine()
    state = HivePersistenceState(low_ti_hours=30.0, absconding_agitation_hours=50.0)
    decision = engine.evaluate(
        hive_id="hive-prop-01",
        timestamp_s=1_700_000_000.0,
        vision=_baseline_vision(
            forager_flux_ratio=0.30,
            nectar_cell_pct=8.0,
            open_brood_pct=5.0,
            bee_coverage_pct=55.0,
        ),
        sound=_baseline_sound(absconding_agitation_prob=0.84, low_freq_200hz_prob=0.05),
        thermal=_baseline_thermal(
            ta_internal_c=4.2,
            ta_external_c=12.0,
            thermoregulation_index=0.65,
        ),
        weight=_baseline_weight(
            wcraw_g_per_day=-140.0,
            wcraw_kg_per_week=-0.98,
            negative_wcraw_days=16,
        ),
        state=state,
    )
    assert decision.swarm_track is not None
    assert decision.absconding_track is not None
    for prob in (
        decision.p_nominal,
        decision.p_swarm_reproductive,
        decision.p_abscond_stress,
        decision.swarm_track.probability,
        decision.absconding_track.probability,
    ):
        assert prob is not None and math.isfinite(prob)
        assert 0.0 <= prob <= 1.0

    # Competing-risk posteriors and heuristic track assessments stay strongly decoupled
    assert decision.p_abscond_stress > 0.50
    assert decision.p_swarm_reproductive < 0.25
    assert decision.absconding_track.probability > 0.50
    assert decision.swarm_track.probability < 0.25

    # Exact track-polarity consistency
    assert decision.p_abscond_stress > decision.p_swarm_reproductive
    assert decision.absconding_track.probability > decision.swarm_track.probability


def test_upsert_hive_persistence_state_persists_queen_anchors_in_baseline_json(
    monkeypatch,
) -> None:
    import asyncio
    import importlib.util
    import json
    import types

    if importlib.util.find_spec("sqlalchemy") is None:
        fake_sa = types.ModuleType("sqlalchemy")
        fake_sa.text = lambda sql: sql  # type: ignore[attr-defined]
        fake_sa_ext = types.ModuleType("sqlalchemy.ext")
        fake_sa_asyncio = types.ModuleType("sqlalchemy.ext.asyncio")
        fake_sa_asyncio.AsyncSession = object  # type: ignore[attr-defined]
        monkeypatch.setitem(sys.modules, "sqlalchemy", fake_sa)
        monkeypatch.setitem(sys.modules, "sqlalchemy.ext", fake_sa_ext)
        monkeypatch.setitem(sys.modules, "sqlalchemy.ext.asyncio", fake_sa_asyncio)

    from app.repositories.beeyield_ai_repository import upsert_hive_persistence_state

    class _FakeSession:
        def __init__(self) -> None:
            self.captured_sql: str = ""
            self.captured_params: dict = {}

        async def execute(self, stmt, params) -> None:
            self.captured_sql = str(stmt)
            self.captured_params = dict(params)

    fake_session = _FakeSession()
    original_baseline = {"band_mean": 220.0}
    asyncio.run(
        upsert_hive_persistence_state(
            fake_session,  # type: ignore[arg-type]
            hive_id="hive-queen-01",
            consecutive_piping_windows=1,
            queenless_roaring_hours=0.0,
            low_ti_hours=0.0,
            absconding_agitation_hours=0.0,
            consecutive_varroa_alerts=0,
            last_eval_epoch_s=1_765_270_000.0,
            circadian_baseline=original_baseline,
            last_queen_confirmed_epoch_s=1_765_260_000.0,
            last_queen_cell_epoch_s=1_765_265_000.0,
            recent_queen_cell_count=4,
            recent_queen_cell_quality=0.91,
        )
    )
    # Must not mutate caller dict
    assert "_queen_persistence" not in original_baseline
    # Must not reference non-existent SQL column names
    assert "last_queen_confirmed_epoch_s" not in fake_session.captured_sql
    assert "last_queen_cell_epoch_s" not in fake_session.captured_sql

    payload = json.loads(fake_session.captured_params["circadian_baseline_json"])
    assert payload["band_mean"] == 220.0
    qp = payload["_queen_persistence"]
    assert qp["last_queen_confirmed_epoch_s"] == 1_765_260_000.0
    assert qp["last_queen_cell_epoch_s"] == 1_765_265_000.0
    assert qp["recent_queen_cell_count"] == 4
    assert qp["recent_queen_cell_quality"] == 0.91


def test_upsert_preserves_existing_queen_persistence_and_extract_round_trips(
    monkeypatch,
) -> None:
    import asyncio
    import importlib.util
    import json
    import types

    if importlib.util.find_spec("sqlalchemy") is None:
        fake_sa = types.ModuleType("sqlalchemy")
        fake_sa.text = lambda sql: sql  # type: ignore[attr-defined]
        fake_sa_ext = types.ModuleType("sqlalchemy.ext")
        fake_sa_asyncio = types.ModuleType("sqlalchemy.ext.asyncio")
        fake_sa_asyncio.AsyncSession = object  # type: ignore[attr-defined]
        monkeypatch.setitem(sys.modules, "sqlalchemy", fake_sa)
        monkeypatch.setitem(sys.modules, "sqlalchemy.ext", fake_sa_ext)
        monkeypatch.setitem(sys.modules, "sqlalchemy.ext.asyncio", fake_sa_asyncio)

    from app.repositories.beeyield_ai_repository import (
        extract_queen_persistence,
        upsert_hive_persistence_state,
    )

    class _FakeSession:
        def __init__(self) -> None:
            self.captured_sql: str = ""
            self.captured_params: dict = {}

        async def execute(self, stmt, params) -> None:
            self.captured_sql = str(stmt)
            self.captured_params = dict(params)

    existing_baseline = {
        "band_mean": 215.0,
        "_queen_persistence": {
            "last_queen_confirmed_epoch_s": 1_765_260_000.0,
            "last_queen_cell_epoch_s": 1_765_265_000.0,
            "recent_queen_cell_count": 3,
            "recent_queen_cell_quality": 0.87,
        },
    }
    fake_session = _FakeSession()

    # 1. Legacy caller omits all 4 queen kwargs -> existing _queen_persistence MUST be preserved
    asyncio.run(
        upsert_hive_persistence_state(
            fake_session,  # type: ignore[arg-type]
            hive_id="hive-queen-legacy",
            consecutive_piping_windows=0,
            queenless_roaring_hours=0.0,
            low_ti_hours=0.0,
            absconding_agitation_hours=0.0,
            consecutive_varroa_alerts=0,
            last_eval_epoch_s=1_765_270_000.0,
            circadian_baseline=existing_baseline,
        )
    )
    assert "EXCLUDED.circadian_baseline_json ? '_queen_persistence'" in fake_session.captured_sql
    legacy_payload = json.loads(fake_session.captured_params["circadian_baseline_json"])
    assert legacy_payload["band_mean"] == 215.0
    assert extract_queen_persistence(legacy_payload) == {
        "last_queen_confirmed_epoch_s": 1_765_260_000.0,
        "last_queen_cell_epoch_s": 1_765_265_000.0,
        "recent_queen_cell_count": 3,
        "recent_queen_cell_quality": 0.87,
    }

    # 2. Partial update updates only specified field and preserves the other 3
    asyncio.run(
        upsert_hive_persistence_state(
            fake_session,  # type: ignore[arg-type]
            hive_id="hive-queen-partial",
            consecutive_piping_windows=0,
            queenless_roaring_hours=0.0,
            low_ti_hours=0.0,
            absconding_agitation_hours=0.0,
            consecutive_varroa_alerts=0,
            last_eval_epoch_s=1_765_271_000.0,
            circadian_baseline=existing_baseline,
            recent_queen_cell_count=5,
        )
    )
    partial_payload = json.loads(fake_session.captured_params["circadian_baseline_json"])
    assert extract_queen_persistence(partial_payload) == {
        "last_queen_confirmed_epoch_s": 1_765_260_000.0,
        "last_queen_cell_epoch_s": 1_765_265_000.0,
        "recent_queen_cell_count": 5,
        "recent_queen_cell_quality": 0.87,
    }

    # 3. extract_queen_persistence handles None, empty, bool, NaN, and out-of-range safely
    empty = {
        "last_queen_confirmed_epoch_s": None,
        "last_queen_cell_epoch_s": None,
        "recent_queen_cell_count": 0,
        "recent_queen_cell_quality": 0.0,
    }
    assert extract_queen_persistence(None) == empty
    assert extract_queen_persistence({}) == empty
    assert extract_queen_persistence(
        {
            "_queen_persistence": {
                "last_queen_confirmed_epoch_s": float("nan"),
                "last_queen_cell_epoch_s": True,
                "recent_queen_cell_count": True,
                "recent_queen_cell_quality": 1.75,
            }
        }
    ) == {
        "last_queen_confirmed_epoch_s": None,
        "last_queen_cell_epoch_s": None,
        "recent_queen_cell_count": 0,
        "recent_queen_cell_quality": 1.0,
    }

