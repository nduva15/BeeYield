"""
SQLAlchemy 2.0 ORM Models for PRD-07 BeeYield AI & Assisted Analysis Platform.

Designed for CloudNativePG (PostgreSQL 15/16+):
- Explicit primary keys on every table for streaming/logical replication safety.
- Timezone-aware UTC TIMESTAMPTZ columns with server-side defaults.
- VARCHAR + CHECK constraints instead of native PG ENUMs for zero-downtime schema evolution.
- Optimistic locking (`version`) on `hive_persistence_state` to protect rolling
  fusion/queen timers under multi-pod FastAPI writes.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from ml.fusion.multimodal_fusion import HivePersistenceState


NAMING_CONVENTION: Dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def _epoch_to_utc(epoch_s: Optional[float]) -> Optional[datetime]:
    if epoch_s is None:
        return None
    return datetime.fromtimestamp(epoch_s, tz=timezone.utc)


def _utc_to_epoch(dt: Optional[datetime]) -> Optional[float]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).timestamp()
    return dt.timestamp()


# ---------------------------------------------------------------------------
# 1. ai_inference_events (Append-Only Per-Modality Edge & Cloud Inferences)
# ---------------------------------------------------------------------------


class AIInferenceEvent(Base):
    __tablename__ = "ai_inference_events"

    event_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    hive_id: Mapped[str] = mapped_column(String(64), nullable=False)
    device_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    bundle_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    modality: Mapped[str] = mapped_column(String(16), nullable=False)
    model_sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    optical_tier: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    thermal_mode: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    quality_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    calibrated_probs_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    metrics_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    evidence_asset_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "modality IN ('vision', 'sound', 'thermal', 'weight')",
            name="valid_modality",
        ),
        CheckConstraint(
            "optical_tier IS NULL OR optical_tier IN ('optimal', 'fair', 'rejected')",
            name="valid_optical_tier",
        ),
        CheckConstraint(
            "thermal_mode IS NULL OR thermal_mode IN ('nominal', 'throttled', 'suspended', 'night_sleep')",
            name="valid_thermal_mode",
        ),
        CheckConstraint(
            "quality_score >= 0.0 AND quality_score <= 1.0",
            name="quality_score_range",
        ),
        Index(
            "ix_ai_inference_events_hive_mod_captured",
            "hive_id",
            "modality",
            captured_at.desc(),
        ),
        Index(
            "ix_ai_inference_events_captured_brin",
            "captured_at",
            postgresql_using="brin",
        ),
        Index("ix_ai_inference_events_bundle_id", "bundle_id"),
    )


# ---------------------------------------------------------------------------
# 2. fusion_decisions (Immutable Corroborated PRD-05 Decision Audit Log)
# ---------------------------------------------------------------------------


class FusionDecisionModel(Base):
    __tablename__ = "fusion_decisions"

    decision_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    bundle_id: Mapped[str] = mapped_column(String(128), nullable=False)
    hive_id: Mapped[str] = mapped_column(String(64), nullable=False)
    device_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(32), nullable=False)
    fused_prob: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    active_modalities: Mapped[List[str]] = mapped_column(
        ARRAY(String(32)), nullable=False, server_default=text("'{}'::varchar[]")
    )
    disagreement_score: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0
    )
    corroborated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    route_to_active_learning: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    sms_dispatched: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    sms_suppression_reason: Mapped[Optional[str]] = mapped_column(
        String(64), nullable=True
    )
    propolis_maintenance_flagged: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    evidence_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    clinical_disclosure: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    active_learning_samples: Mapped[List["ActiveLearningSample"]] = relationship(
        back_populates="source_decision"
    )
    copilot_logs: Mapped[List["CopilotAnalysisLog"]] = relationship(
        back_populates="decision"
    )

    __table_args__ = (
        UniqueConstraint("bundle_id", name="uq_fusion_decisions_bundle_id"),
        CheckConstraint(
            "status IN ('healthy', 'swarm_urgent', 'swarm_departed', "
            "'cast_swarm_alert', 'queenless_alert', 'dearth_absconding_risk', "
            "'disturbance_urgent', 'robbing_critical', 'varroa_action', "
            "'watch_list', 'active_learning_queue')",
            name="valid_status",
        ),
        CheckConstraint(
            "severity IN ('none', 'watch_list', 'active_learning_queue', "
            "'advisory', 'urgent_sms', 'critical_sms')",
            name="valid_severity",
        ),
        CheckConstraint(
            "fused_prob >= 0.0 AND fused_prob <= 1.0",
            name="fused_prob_range",
        ),
        Index(
            "ix_fusion_decisions_hive_evaluated",
            "hive_id",
            evaluated_at.desc(),
        ),
        Index(
            "ix_fusion_decisions_sms_cooldown",
            "hive_id",
            "status",
            evaluated_at.desc(),
            postgresql_where=text("sms_dispatched IS TRUE"),
        ),
        Index(
            "ix_fusion_decisions_evaluated_brin",
            "evaluated_at",
            postgresql_using="brin",
        ),
    )


# ---------------------------------------------------------------------------
# 3. hive_persistence_state (Rolling Timers, Queen/Cell Anchors & Baselines)
# ---------------------------------------------------------------------------


class HivePersistenceStateModel(Base):
    __tablename__ = "hive_persistence_state"

    hive_id: Mapped[str] = mapped_column(String(64), primary_key=True)

    # PRD-05 rolling persistence timers
    consecutive_piping_windows: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    queenless_roaring_hours: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0
    )
    low_ti_hours: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    absconding_agitation_hours: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0
    )
    consecutive_varroa_alerts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    last_eval_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Visual Queen Confirmation (7-day suppression) & Queen-Cell Swarm Risk (5-day)
    last_queen_confirmed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_queen_cell_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    recent_queen_cell_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    recent_queen_cell_quality: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0
    )

    # Serialized Edge Sound v5.0 circadian EWMA baseline, Propolis monitor & SMS cooldown map
    circadian_baseline_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    propolis_monitor_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    last_sms_by_status_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )

    # Optimistic concurrency version column for multi-replica FastAPI safety
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    __mapper_args__ = {"version_id_col": version}

    __table_args__ = (
        CheckConstraint(
            "recent_queen_cell_count >= 0",
            name="non_negative_queen_cells",
        ),
        CheckConstraint(
            "recent_queen_cell_quality >= 0.0 AND recent_queen_cell_quality <= 1.0",
            name="queen_cell_quality_range",
        ),
        Index(
            "ix_hive_persistence_state_queen_confirmed",
            "last_queen_confirmed_at",
            postgresql_where=text("last_queen_confirmed_at IS NOT NULL"),
        ),
        Index(
            "ix_hive_persistence_state_queen_cells",
            "last_queen_cell_at",
            postgresql_where=text("recent_queen_cell_count > 0"),
        ),
    )

    def to_runtime_state(self) -> HivePersistenceState:
        """Converts DB row directly into PRD-05 HivePersistenceState dataclass."""
        return HivePersistenceState(
            consecutive_piping_windows=self.consecutive_piping_windows,
            queenless_roaring_hours=self.queenless_roaring_hours,
            low_ti_hours=self.low_ti_hours,
            absconding_agitation_hours=self.absconding_agitation_hours,
            consecutive_varroa_alerts=self.consecutive_varroa_alerts,
            last_eval_epoch_s=_utc_to_epoch(self.last_eval_at),
            last_queen_confirmed_epoch_s=_utc_to_epoch(self.last_queen_confirmed_at),
            last_queen_cell_epoch_s=_utc_to_epoch(self.last_queen_cell_at),
            recent_queen_cell_count=self.recent_queen_cell_count,
            recent_queen_cell_quality=self.recent_queen_cell_quality,
        )

    def apply_runtime_state(self, state: HivePersistenceState) -> None:
        """Writes updated PRD-05 HivePersistenceState back onto this ORM row."""
        self.consecutive_piping_windows = state.consecutive_piping_windows
        self.queenless_roaring_hours = state.queenless_roaring_hours
        self.low_ti_hours = state.low_ti_hours
        self.absconding_agitation_hours = state.absconding_agitation_hours
        self.consecutive_varroa_alerts = state.consecutive_varroa_alerts
        self.last_eval_at = _epoch_to_utc(state.last_eval_epoch_s)
        self.last_queen_confirmed_at = _epoch_to_utc(state.last_queen_confirmed_epoch_s)
        self.last_queen_cell_at = _epoch_to_utc(state.last_queen_cell_epoch_s)
        self.recent_queen_cell_count = state.recent_queen_cell_count
        self.recent_queen_cell_quality = state.recent_queen_cell_quality


# ---------------------------------------------------------------------------
# 4. active_learning_samples (1-Tap Farmer Verifications & COLOSS Wash Labels)
# ---------------------------------------------------------------------------


class ActiveLearningSample(Base):
    __tablename__ = "active_learning_samples"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    sample_id: Mapped[str] = mapped_column(String(128), nullable=False)
    hive_id: Mapped[str] = mapped_column(String(64), nullable=False)
    apiary_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    hive_type: Mapped[str] = mapped_column(String(16), nullable=False)
    lighting_bucket: Mapped[str] = mapped_column(String(16), nullable=False)
    stratum_key: Mapped[str] = mapped_column(String(40), nullable=False)

    source_decision_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("fusion_decisions.decision_id", ondelete="SET NULL"),
        nullable=True,
    )
    image_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    audio_uri: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    tentative_hypothesis_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )

    verification_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending"
    )
    wash_mites_per_300_bees: Mapped[Optional[int]] = mapped_column(
        SmallInteger, nullable=True
    )
    coloss_wash_infestation_pct: Mapped[Optional[float]] = mapped_column(
        Float, nullable=True
    )
    coloss_risk_band: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    queen_or_eggs_seen: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    verified_by_actor: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    exported_to_split_fold: Mapped[Optional[str]] = mapped_column(
        String(32), nullable=True
    )

    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    verified_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    source_decision: Mapped[Optional[FusionDecisionModel]] = relationship(
        back_populates="active_learning_samples"
    )

    __table_args__ = (
        UniqueConstraint("sample_id", name="uq_active_learning_samples_sample_id"),
        CheckConstraint(
            "hive_type IN ('langstroth', 'ktbh', 'log')",
            name="valid_hive_type",
        ),
        CheckConstraint(
            "lighting_bucket IN ('dawn', 'noon_glare', 'shade', 'dusk')",
            name="valid_lighting_bucket",
        ),
        CheckConstraint(
            "verification_status IN ('pending', 'confirmed', 'false_alarm', 'unsure')",
            name="valid_verification_status",
        ),
        CheckConstraint(
            "wash_mites_per_300_bees IS NULL OR (wash_mites_per_300_bees >= 0 AND wash_mites_per_300_bees <= 300)",
            name="valid_wash_count",
        ),
        CheckConstraint(
            "coloss_risk_band IS NULL OR coloss_risk_band IN ('acceptable', 'caution', 'treatment_urgent')",
            name="valid_coloss_risk_band",
        ),
        Index(
            "ix_active_learning_samples_pending_hive",
            "hive_id",
            captured_at.desc(),
            postgresql_where=text("verification_status = 'pending'"),
        ),
        Index(
            "ix_active_learning_samples_export_strata",
            "verification_status",
            "stratum_key",
            "hive_id",
        ),
    )


# ---------------------------------------------------------------------------
# 5. copilot_analysis_logs (Grounded EN/SW Analysis Audit & Faithfulness Log)
# ---------------------------------------------------------------------------


class CopilotAnalysisLog(Base):
    __tablename__ = "copilot_analysis_logs"

    log_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    hive_id: Mapped[str] = mapped_column(String(64), nullable=False)
    decision_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("fusion_decisions.decision_id", ondelete="SET NULL"),
        nullable=True,
    )
    actor_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    locale: Mapped[str] = mapped_column(String(8), nullable=False, default="en")
    workflow: Mapped[str] = mapped_column(String(32), nullable=False)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    grounded_snapshot_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False
    )
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    citations_json: Mapped[List[Dict[str, str]]] = mapped_column(
        JSONB, nullable=False, server_default=text("'[]'::jsonb")
    )
    requires_clinical_disclosure: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    faithfulness_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True
    )
    fallback_used: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    user_rating: Mapped[Optional[int]] = mapped_column(SmallInteger, nullable=True)
    latency_ms: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    decision: Mapped[Optional[FusionDecisionModel]] = relationship(
        back_populates="copilot_logs"
    )

    __table_args__ = (
        CheckConstraint("locale IN ('en', 'sw')", name="valid_locale"),
        CheckConstraint(
            "workflow IN ('triage_briefing', 'root_cause_trend', 'ipm_playbook', 'custom')",
            name="valid_workflow",
        ),
        CheckConstraint(
            "user_rating IS NULL OR (user_rating >= 1 AND user_rating <= 5)",
            name="valid_user_rating",
        ),
        Index(
            "ix_copilot_analysis_logs_hive_created",
            "hive_id",
            created_at.desc(),
        ),
        Index(
            "ix_copilot_analysis_logs_faithfulness_audit",
            "created_at",
            postgresql_where=text("faithfulness_verified IS FALSE"),
        ),
    )
