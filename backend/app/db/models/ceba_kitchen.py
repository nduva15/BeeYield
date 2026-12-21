"""
SQLAlchemy 2.0 ORM Models for CEBA Kitchen External Ingestion & Spray Schedules.

Mirrors `sql/ceba_kitchen.sql` and `backend/migrations/008_ceba_kitchen_cnpg.sql` 1:1:
  1. `kitchen_api_keys`
  2. `kitchen_devices`
  3. `kitchen_external_state`
  4. `kitchen_crop_spray_schedules`
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Index,
    Integer,
    MetaData,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


NAMING_CONVENTION: Dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class KitchenBase(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class KitchenApiKey(KitchenBase):
    __tablename__ = "kitchen_api_keys"

    key_id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_farmer_id: Mapped[str] = mapped_column(Text, nullable=False)
    label: Mapped[str] = mapped_column(Text, nullable=False)
    key_hash_sha256: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    hmac_secret: Mapped[str] = mapped_column(Text, nullable=False)
    allowed_scopes: Mapped[List[str]] = mapped_column(
        ARRAY(Text),
        nullable=False,
        default=lambda: ["ingest:telemetry"],
        server_default=text("ARRAY['ingest:telemetry']::text[]"),
    )
    enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint("length(trim(owner_farmer_id)) > 0", name="kitchen_api_keys_owner_nonempty"),
        CheckConstraint("length(trim(label)) > 0", name="kitchen_api_keys_label_nonempty"),
        CheckConstraint("length(trim(key_hash_sha256)) = 64", name="kitchen_api_keys_hash_len"),
        Index(
            "idx_kitchen_api_keys_active_hash",
            "key_hash_sha256",
            postgresql_where=text("enabled = true"),
        ),
        Index("idx_kitchen_api_keys_owner", "owner_farmer_id", created_at.desc()),
    )


class KitchenDevice(KitchenBase):
    __tablename__ = "kitchen_devices"

    device_id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_farmer_id: Mapped[str] = mapped_column(Text, nullable=False)
    device_type: Mapped[str] = mapped_column(Text, nullable=False)
    protocol: Mapped[str] = mapped_column(Text, nullable=False)
    block_id: Mapped[str] = mapped_column(Text, nullable=False)
    hive_id: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    field_map_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "device_type IN ('soil_probe', 'weather_station', 'hive_scale')",
            name="kitchen_devices_device_type_check",
        ),
        CheckConstraint(
            "protocol IN ('chirpstack_v4', 'ttn_v3', 'mqtt', 'http')",
            name="kitchen_devices_protocol_check",
        ),
        Index("idx_kitchen_devices_owner_block", "owner_farmer_id", "block_id"),
        Index(
            "idx_kitchen_devices_owner_hive",
            "owner_farmer_id",
            "hive_id",
            postgresql_where=text("hive_id IS NOT NULL"),
        ),
    )


class KitchenExternalState(KitchenBase):
    __tablename__ = "kitchen_external_state"

    owner_farmer_id: Mapped[str] = mapped_column(Text, primary_key=True)
    block_id: Mapped[str] = mapped_column(Text, primary_key=True)
    hive_id: Mapped[str] = mapped_column(
        Text, primary_key=True, default="__BLOCK__", server_default=text("'__BLOCK__'")
    )
    namespace: Mapped[str] = mapped_column(Text, primary_key=True)
    metrics_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, nullable=False, default=dict, server_default=text("'{}'::jsonb")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "namespace IN ('soil', 'weather', 'spray', 'hive_external')",
            name="kitchen_external_state_namespace_check",
        ),
        Index(
            "idx_kitchen_external_state_owner_block",
            "owner_farmer_id",
            "block_id",
            updated_at.desc(),
        ),
    )


class KitchenCropSpraySchedule(KitchenBase):
    __tablename__ = "kitchen_crop_spray_schedules"

    spray_id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_farmer_id: Mapped[str] = mapped_column(Text, nullable=False)
    block_id: Mapped[str] = mapped_column(Text, nullable=False)
    chemical_name: Mapped[str] = mapped_column(Text, nullable=False)
    bee_toxicity: Mapped[str] = mapped_column(Text, nullable=False)
    starts_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reentry_hours: Mapped[int] = mapped_column(
        Integer, nullable=False, default=24, server_default=text("24")
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="SCHEDULED", server_default=text("'SCHEDULED'")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        CheckConstraint(
            "bee_toxicity IN ('LOW', 'MODERATE', 'HIGH_CONTACT')",
            name="kitchen_crop_spray_toxicity_check",
        ),
        CheckConstraint(
            "reentry_hours >= 0 AND reentry_hours <= 168",
            name="kitchen_crop_spray_reentry_hours_check",
        ),
        CheckConstraint(
            "status IN ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED')",
            name="kitchen_crop_spray_status_check",
        ),
        CheckConstraint(
            "ends_at_utc >= starts_at_utc",
            name="kitchen_crop_spray_window_order_check",
        ),
        Index(
            "idx_kitchen_crop_spray_owner_block_status",
            "owner_farmer_id",
            "block_id",
            "status",
            starts_at_utc.desc(),
        ),
        Index(
            "idx_kitchen_crop_spray_active_windows",
            "owner_farmer_id",
            "block_id",
            "ends_at_utc",
            postgresql_where=text("status IN ('SCHEDULED', 'ACTIVE')"),
        ),
    )
