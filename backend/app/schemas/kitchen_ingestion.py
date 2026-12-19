"""Pydantic v2 schemas for CEBA Kitchen Public Webhook & MQTT Ingestion."""

from __future__ import annotations

from datetime import datetime
import json
import math
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


SprayHazardTier = Literal["low", "moderate", "high", "bee_toxic"]
MqttProbeType = Literal["soil", "weather", "lorawan"]


def _coerce_finite_float(value: Any, *, field_name: str = "value") -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError(f"{field_name} must be a finite number, not boolean")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} must be a finite number") from exc
    if not math.isfinite(num):
        raise ValueError(f"{field_name} must be finite (NaN/Infinity rejected)")
    return num


def _check_bounds(
    value: Optional[float],
    *,
    field_name: str,
    ge: Optional[float] = None,
    le: Optional[float] = None,
) -> Optional[float]:
    if value is None:
        return None
    if ge is not None and value < ge:
        raise ValueError(f"{field_name} must be >= {ge}")
    if le is not None and value > le:
        raise ValueError(f"{field_name} must be <= {le}")
    return value


_NUMERIC_BOUNDS: Dict[str, tuple[Optional[float], Optional[float]]] = {
    "soil_moisture_pct": (0.0, 100.0),
    "soil_moisture": (0.0, 100.0),
    "soilMoisturePct": (0.0, 100.0),
    "soil_temp_c": (-40.0, 85.0),
    "soil_temperature_c": (-40.0, 85.0),
    "soilTempC": (-40.0, 85.0),
    "soil_ec_ds_m": (0.0, 50.0),
    "soil_ec": (0.0, 50.0),
    "soilEcDsM": (0.0, 50.0),
    "ec_ds_m": (0.0, 50.0),
    "ambient_temp_c": (-40.0, 85.0),
    "ambientTempC": (-40.0, 85.0),
    "temp_c": (-40.0, 85.0),
    "temperature_c": (-40.0, 85.0),
    "temp": (-40.0, 85.0),
    "humidity_pct": (0.0, 100.0),
    "humidityPct": (0.0, 100.0),
    "humidity": (0.0, 100.0),
    "rh_pct": (0.0, 100.0),
    "wind_kph": (0.0, 300.0),
    "windKph": (0.0, 300.0),
    "wind_speed_kph": (0.0, 300.0),
    "wind": (0.0, 300.0),
    "precip_mm": (0.0, 2000.0),
    "precipMm": (0.0, 2000.0),
    "rain_mm": (0.0, 2000.0),
    "rainfall_mm": (0.0, 2000.0),
    "precipitation_mm": (0.0, 2000.0),
    "ndvi": (-1.0, 1.0),
    "ndvi_1500m": (-1.0, 1.0),
    "solar_irradiance_wm2": (0.0, 2000.0),
    "solarIrradianceWm2": (0.0, 2000.0),
    "solar_wm2": (0.0, 2000.0),
    "brood_temp_c": (0.0, 60.0),
    "brood_temp_swing_c": (0.0, 40.0),
    "weight_kg": (0.0, 500.0),
    "weight_delta_24h_kg": (-100.0, 100.0),
    "foraging_activity_index": (0.0, 10.0),
}


def _validate_metric_dict(mapping: Dict[str, Any]) -> None:
    for key, (lo, hi) in _NUMERIC_BOUNDS.items():
        if key in mapping and mapping[key] is not None:
            num = _coerce_finite_float(mapping[key], field_name=key)
            _check_bounds(num, field_name=key, ge=lo, le=hi)


class LoRaWANProbeWebhookPayload(BaseModel):
    """
    Accepts canonical flat probe payloads, TTN v3 uplinks
    (`end_device_ids` + `uplink_message.decoded_payload`), and ChirpStack v4
    uplinks (`deviceInfo` + `object` / `objectJSON`).
    """

    model_config = ConfigDict(extra="allow", populate_by_name=True)

    protocol: Optional[str] = Field(default=None, max_length=64)
    device_id: Optional[str] = Field(default=None, max_length=128)
    dev_eui: Optional[str] = Field(default=None, max_length=64)
    hive_id: Optional[str] = Field(default=None, max_length=128)
    block: Optional[str] = Field(default=None, max_length=120)
    farm_block: Optional[str] = Field(default=None, max_length=120)
    crop: Optional[str] = Field(default=None, max_length=80)
    bloom_stage: Optional[str] = Field(default=None, max_length=64)
    recorded_at: Optional[datetime] = None

    # TTN v3 envelope fields
    end_device_ids: Optional[Dict[str, Any]] = None
    uplink_message: Optional[Dict[str, Any]] = None

    # ChirpStack v4 envelope fields
    deviceInfo: Optional[Dict[str, Any]] = None
    object: Optional[Dict[str, Any]] = None
    objectJSON: Optional[str] = None

    # Canonical probe telemetry metrics
    soil_moisture_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    soil_temp_c: Optional[float] = Field(default=None, ge=-40.0, le=85.0)
    soil_ec_ds_m: Optional[float] = Field(default=None, ge=0.0, le=50.0)
    ambient_temp_c: Optional[float] = Field(default=None, ge=-40.0, le=85.0)
    humidity_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    wind_kph: Optional[float] = Field(default=None, ge=0.0, le=300.0)
    precip_mm: Optional[float] = Field(default=None, ge=0.0, le=2000.0)
    ndvi: Optional[float] = Field(default=None, ge=-1.0, le=1.0)
    solar_irradiance_wm2: Optional[float] = Field(default=None, ge=0.0, le=2000.0)
    valve_open: Optional[bool] = None

    @field_validator(
        "soil_moisture_pct",
        "soil_temp_c",
        "soil_ec_ds_m",
        "ambient_temp_c",
        "humidity_pct",
        "wind_kph",
        "precip_mm",
        "ndvi",
        "solar_irradiance_wm2",
        mode="before",
    )
    @classmethod
    def _reject_bool_and_nonfinite(cls, value: Any, info: Any) -> Optional[float]:
        return _coerce_finite_float(value, field_name=str(getattr(info, "field_name", "metric")))

    @model_validator(mode="after")
    def _validate_nested_envelopes(self) -> "LoRaWANProbeWebhookPayload":
        if isinstance(self.model_extra, dict):
            _validate_metric_dict(self.model_extra)

        if isinstance(self.uplink_message, dict):
            decoded = self.uplink_message.get("decoded_payload")
            if decoded is None:
                decoded = self.uplink_message.get("decoded")
            if decoded is not None:
                if not isinstance(decoded, dict):
                    raise ValueError("uplink_message.decoded_payload must be an object")
                _validate_metric_dict(decoded)

        if isinstance(self.object, dict):
            _validate_metric_dict(self.object)

        if self.objectJSON is not None and self.objectJSON.strip():
            try:
                parsed = json.loads(
                    self.objectJSON,
                    parse_constant=lambda c: (_ for _ in ()).throw(
                        ValueError(f"Non-finite JSON constant '{c}' is not allowed")
                    ),
                )
            except Exception as exc:
                raise ValueError("objectJSON must be valid JSON") from exc
            if not isinstance(parsed, dict):
                raise ValueError("objectJSON must decode to a JSON object")
            _validate_metric_dict(parsed)

        return self


class CropSpraySchedulePayload(BaseModel):
    """External crop/orchard spray schedule webhook or MQTT payload."""

    model_config = ConfigDict(extra="ignore", populate_by_name=True)

    device_id: Optional[str] = Field(default=None, max_length=128)
    crop: str = Field(..., min_length=1, max_length=80)
    block: Optional[str] = Field(default=None, max_length=120)
    farm_block: Optional[str] = Field(default=None, max_length=120)
    hive_id: Optional[str] = Field(default=None, max_length=120)
    chemical_name: str = Field(..., min_length=1, max_length=160)
    hazard_tier: SprayHazardTier
    spray_window_active: bool = True
    scheduled_start_utc: Optional[datetime] = None
    reentry_hours: Optional[float] = Field(default=None, ge=0.0, le=720.0)
    bloom_stage: Optional[str] = Field(default=None, max_length=64)
    notes: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="before")
    @classmethod
    def _normalize_aliases(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        out = dict(data)
        if "chemical_name" not in out and "spray_chemical" in out:
            out["chemical_name"] = out["spray_chemical"]
        if "hazard_tier" not in out and "spray_hazard_tier" in out:
            out["hazard_tier"] = out["spray_hazard_tier"]
        if "reentry_hours" not in out and "spray_reentry_hours" in out:
            out["reentry_hours"] = out["spray_reentry_hours"]
        return out

    @field_validator("crop", "chemical_name")
    @classmethod
    def _strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        return cleaned

    @field_validator("hazard_tier", mode="before")
    @classmethod
    def _normalize_hazard_tier(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("reentry_hours", mode="before")
    @classmethod
    def _validate_reentry_hours(cls, value: Any) -> Optional[float]:
        return _coerce_finite_float(value, field_name="reentry_hours")


class MqttIngestionEnvelope(BaseModel):
    """Canonical envelope representing an inbound MQTT message before routing."""

    model_config = ConfigDict(extra="forbid")

    topic: str = Field(..., min_length=5, max_length=256)
    device_id: str = Field(..., min_length=1, max_length=128)
    kind: Literal["telemetry", "spray_schedule"]
    probe_type: Optional[MqttProbeType] = None
    qos: int = Field(default=1, ge=0, le=2)
    payload: Dict[str, Any]
    received_at_utc: Optional[datetime] = None


class NormalizedTelemetryContext(BaseModel):
    """Canonical `telemetry_context` passed to `evaluate_farmer_recipes`."""

    model_config = ConfigDict(extra="allow")

    hive_id: Optional[str] = None
    block: Optional[str] = None
    farm_block: Optional[str] = None
    crop: Optional[str] = None
    bloom_stage: Optional[str] = None
    sensors_connected: bool = True

    soil_moisture_pct: Optional[float] = None
    soil_temp_c: Optional[float] = None
    soil_ec_ds_m: Optional[float] = None
    ambient_temp_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    wind_kph: Optional[float] = None
    precip_mm: Optional[float] = None
    ndvi: Optional[float] = None
    solar_irradiance_wm2: Optional[float] = None
    valve_open: Optional[bool] = None

    spray_window_active: Optional[bool] = None
    spray_reentry_hours: Optional[float] = None
    spray_chemical: Optional[str] = None
    spray_hazard_tier: Optional[SprayHazardTier] = None


class KitchenIngestionResult(BaseModel):
    """Outcome returned by webhook and MQTT ingestion pipelines."""

    model_config = ConfigDict(extra="allow")

    status: str
    source: Literal["webhook", "mqtt"] = "webhook"
    protocol: str
    device_id: Optional[str] = None
    farmer_id: str
    hive_ids: List[str] = Field(default_factory=list)
    telemetry_context: Dict[str, Any] = Field(default_factory=dict)
    alerts_triggered: List[Dict[str, Any]] = Field(default_factory=list)
    alerts_count: int = 0
    dispatch_results: List[Dict[str, Any]] = Field(default_factory=list)
    recorded_at_utc: datetime
