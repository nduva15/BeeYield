"""
SQLAlchemy 2.0 ORM Models for JsonLogic CEBA Recipes & Trigger Ledger.

Mirrors `backend/migrations/007_ceba_recipes_cnpg.sql` 1:1:
  1. `ceba_recipes` — farmer/cooperative JsonLogic recipe definitions
  2. `ceba_recipe_triggers` — per-(recipe_id, hive_id) firing & cooldown ledger

Follows `backend/app/db/models/whatsapp_v27.py` conventions:
- Explicit primary keys on every table
- Timezone-aware UTC TIMESTAMPTZ columns (`DateTime(timezone=True)`)
- TEXT + CHECK constraints rather than native PG ENUMs
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


NAMING_CONVENTION: Dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


# ---------------------------------------------------------------------------
# 1. ceba_recipes
# ---------------------------------------------------------------------------


class CebaRecipe(Base):
    __tablename__ = "ceba_recipes"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    farmer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    hive_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    slug: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pack_code: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    trigger_type: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="fusion_telemetry",
        server_default=text("'fusion_telemetry'"),
    )
    rule_ast: Mapped[Dict[str, Any]] = mapped_column(JSONB, nullable=False)
    natural_language_rule: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    severity: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="ADVISORY",
        server_default=text("'ADVISORY'"),
    )
    action_type: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="send_alert",
        server_default=text("'send_alert'"),
    )
    action_template_en: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="",
        server_default=text("''"),
    )
    action_template_sw: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cooldown_minutes: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=360,
        server_default=text("360"),
    )
    enabled: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        CheckConstraint("length(trim(name)) > 0", name="ceba_recipes_name_nonempty"),
        CheckConstraint(
            "trigger_type IN ('fusion_telemetry', 'webhook_event', 'weather_threshold', "
            "'forage_dearth', 'schedule', 'spray_schedule', 'iot_telemetry')",
            name="ceba_recipes_trigger_type_check",
        ),
        CheckConstraint(
            "severity IN ('CRITICAL', 'HIGH', 'ADVISORY', 'MEDIUM', 'LOW')",
            name="ceba_recipes_severity_check",
        ),
        CheckConstraint(
            "cooldown_minutes >= 0",
            name="ceba_recipes_cooldown_minutes_check",
        ),
        Index("idx_ceba_recipes_farmer_enabled", "farmer_id", "enabled"),
        Index("idx_ceba_recipes_pack_code", "pack_code"),
        Index("idx_ceba_recipes_hive_id", "hive_id"),
    )


# ---------------------------------------------------------------------------
# 2. ceba_recipe_triggers
# ---------------------------------------------------------------------------


class CebaRecipeTrigger(Base):
    __tablename__ = "ceba_recipe_triggers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    recipe_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ceba_recipes.id", ondelete="CASCADE"),
        nullable=False,
    )
    farmer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    hive_id: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, nullable=False)
    telemetry_snapshot: Mapped[Dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    alert_payload: Mapped[Dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    dispatched: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    dispatch_status: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="pending",
        server_default=text("'pending'"),
    )
    triggered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    cooldown_until: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "severity IN ('CRITICAL', 'HIGH', 'ADVISORY', 'MEDIUM', 'LOW')",
            name="ceba_recipe_triggers_severity_check",
        ),
        CheckConstraint(
            "dispatch_status IN ('pending', 'dispatched', 'suppressed_cooldown', "
            "'deferred_quiet_hours', 'routed_shadow_mode', 'no_verified_session', "
            "'tenant_mismatch', 'send_failed')",
            name="ceba_recipe_triggers_dispatch_status_check",
        ),
        Index(
            "idx_ceba_recipe_triggers_recipe_hive_time",
            "recipe_id",
            "hive_id",
            triggered_at.desc(),
        ),
        Index(
            "idx_ceba_recipe_triggers_farmer_hive_time",
            "farmer_id",
            "hive_id",
            triggered_at.desc(),
        ),
    )
