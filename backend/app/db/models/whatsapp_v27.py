"""
SQLAlchemy 2.0 ORM Models for WhatsApp Cloud API v27.0 Sessions, Deduplication & Cooldowns.

Mirrors `supabase/migrations/20261218060000_whatsapp_v27_sessions_dedup_cooldowns.sql`:
  1. `wa_farmer_sessions` — verified `wa_id` <-> `farmer_id` / `user_id` & 24h window tracking
  2. `wa_message_dedup` — atomic `wamid` idempotency ledger
  3. `wa_alert_cooldowns` — per-(farmer_id, hive_id, alert_type) cooldown & quiet-hours deferral

Follows `backend/app/db/models/beeyield_ai.py` conventions:
- Explicit primary keys on every table
- Timezone-aware UTC TIMESTAMPTZ columns (`DateTime(timezone=True)`)
- TEXT/VARCHAR + CHECK constraints rather than native PG ENUMs
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
import uuid

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Index,
    MetaData,
    Text,
    UniqueConstraint,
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
# 1. wa_farmer_sessions
# ---------------------------------------------------------------------------


class WaFarmerSession(Base):
    __tablename__ = "wa_farmer_sessions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    wa_id: Mapped[str] = mapped_column(Text, nullable=False)
    farmer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    # FK to auth.users(id) ON DELETE CASCADE is enforced in the SQL migration.
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    phone_e164: Mapped[str] = mapped_column(Text, nullable=False)
    preferred_language: Mapped[str] = mapped_column(
        Text, nullable=False, default="en", server_default=text("'en'")
    )
    verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    last_inbound_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    window_expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_outbound_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    session_state: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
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
        UniqueConstraint("wa_id", name="uq_wa_farmer_sessions_wa_id"),
        CheckConstraint(
            "preferred_language IN ('en', 'sw', 'sheng', 'auto')",
            name="wa_farmer_sessions_preferred_language_check",
        ),
        Index("idx_wa_farmer_sessions_farmer_id", "farmer_id"),
        Index("idx_wa_farmer_sessions_user_id", "user_id"),
        Index("idx_wa_farmer_sessions_window_expires_at", "window_expires_at"),
    )


# ---------------------------------------------------------------------------
# 2. wa_message_dedup
# ---------------------------------------------------------------------------


class WaMessageDedup(Base):
    __tablename__ = "wa_message_dedup"

    wamid: Mapped[str] = mapped_column(Text, primary_key=True)
    wa_id: Mapped[str] = mapped_column(Text, nullable=False)
    message_type: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="accepted", server_default=text("'accepted'")
    )
    payload_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    processed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("(now() + interval '7 days')"),
    )

    __table_args__ = (
        CheckConstraint(
            "message_type IN ('text', 'audio', 'image', 'interactive', 'button', 'location', 'unknown')",
            name="wa_message_dedup_message_type_check",
        ),
        CheckConstraint(
            "status IN ('accepted', 'published', 'processed', 'failed')",
            name="wa_message_dedup_status_check",
        ),
        Index(
            "idx_wa_message_dedup_wa_id_received",
            "wa_id",
            received_at.desc(),
        ),
        Index("idx_wa_message_dedup_expires_at", "expires_at"),
    )


# ---------------------------------------------------------------------------
# 3. wa_alert_cooldowns
# ---------------------------------------------------------------------------


class WaAlertCooldown(Base):
    __tablename__ = "wa_alert_cooldowns"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    # FK to auth.users(id) ON DELETE CASCADE is enforced in the SQL migration.
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    farmer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    wa_id: Mapped[str] = mapped_column(Text, nullable=False)
    hive_id: Mapped[str] = mapped_column(Text, nullable=False)
    alert_type: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, nullable=False)
    last_sent_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cooldown_until: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deferred_until: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deferred_payload: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSONB, nullable=True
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
        UniqueConstraint(
            "farmer_id",
            "hive_id",
            "alert_type",
            name="uq_wa_alert_cooldowns_farmer_hive_type",
        ),
        CheckConstraint(
            "severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'ADVISORY')",
            name="wa_alert_cooldowns_severity_check",
        ),
        Index(
            "idx_wa_alert_cooldowns_farmer_hive_type",
            "farmer_id",
            "hive_id",
            "alert_type",
        ),
        Index("idx_wa_alert_cooldowns_user_id", "user_id"),
        Index(
            "idx_wa_alert_cooldowns_deferred_until",
            "deferred_until",
            postgresql_where=text("deferred_until IS NOT NULL"),
        ),
    )
