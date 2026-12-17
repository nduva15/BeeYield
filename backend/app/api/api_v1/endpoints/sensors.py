"""
Sensors API endpoint - Cloud Proxy for Apisense IoT hardware.
Enforces strict zero-fabrication telemetry contract (no seeded/synthetic sensor values).
"""

from datetime import datetime, timezone
import re
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core import security

router = APIRouter()

_MAX_SENSORS_REGISTRY = 1000
_SERIAL_PATTERN = re.compile(r"[A-Z0-9_-]{3,40}")


class SensorTelemetryResponse(BaseModel):
    serial_number: str
    sensors_connected: bool = False
    telemetry_available: bool = False
    connection_type: Optional[str] = None
    rssi_dbm: Optional[int] = None
    battery_percentage: Optional[int] = None
    last_report: Optional[str] = None
    last_measurement: Optional[str] = None
    hardware_version: Optional[str] = None
    software_version: Optional[str] = None
    sync_status: str = "no_live_sensor_connected"
    temperature_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    pressure_hpa: Optional[float] = None
    acoustic_hz: Optional[float] = None
    weight_kg: Optional[float] = None


class SensorTelemetryUpdate(BaseModel):
    connection_type: Optional[str] = None
    rssi_dbm: Optional[int] = Field(default=None, ge=-140, le=0)
    battery_percentage: Optional[int] = Field(default=None, ge=0, le=100)
    last_report: Optional[str] = None
    last_measurement: Optional[str] = None
    hardware_version: Optional[str] = None
    software_version: Optional[str] = None
    sync_status: Optional[str] = None
    temperature_c: Optional[float] = Field(default=None, ge=-20, le=80)
    humidity_pct: Optional[float] = Field(default=None, ge=0, le=100)
    pressure_hpa: Optional[float] = Field(default=None, ge=700, le=1200)
    acoustic_hz: Optional[float] = Field(default=None, ge=0, le=20000)
    weight_kg: Optional[float] = Field(default=None, ge=0, le=500)


# In-memory verified registry (clean, no default hardware nodes or fake readings seeded)
_SENSORS_REGISTRY: Dict[str, Dict[str, Any]] = {}


def _empty_telemetry(clean_serial: str) -> Dict[str, Any]:
    return {
        "serial_number": clean_serial,
        "sensors_connected": False,
        "telemetry_available": False,
        "connection_type": None,
        "rssi_dbm": None,
        "battery_percentage": None,
        "last_report": None,
        "last_measurement": None,
        "hardware_version": None,
        "software_version": None,
        "sync_status": "no_live_sensor_connected",
        "temperature_c": None,
        "humidity_pct": None,
        "pressure_hpa": None,
        "acoustic_hz": None,
        "weight_kg": None,
    }


def _validate_serial(serial_number: str) -> str:
    clean_serial = serial_number.strip().upper()
    if not _SERIAL_PATTERN.fullmatch(clean_serial):
        raise HTTPException(
            status_code=400,
            detail="Invalid serial_number format. Expected 3-40 uppercase alphanumeric, '_' or '-' characters.",
        )
    return clean_serial


@router.get("/{serial_number}/telemetry", response_model=SensorTelemetryResponse)
async def get_sensor_telemetry(serial_number: str):
    """
    Zero-fabrication IoT telemetry contract: never returns invented readings.
    Real telemetry is returned only after physical gateways ingest readings.
    """
    clean_serial = _validate_serial(serial_number)
    if clean_serial in _SENSORS_REGISTRY:
        return _SENSORS_REGISTRY[clean_serial]
    return _empty_telemetry(clean_serial)


@router.post("/{serial_number}/telemetry", response_model=SensorTelemetryResponse)
async def update_sensor_telemetry(
    serial_number: str,
    payload: SensorTelemetryUpdate,
    current_user: dict = Depends(security.get_current_user),
):
    """
    Receive and store incoming real sensor telemetry from Web Bluetooth or cloud sync loop.
    """
    clean_serial = _validate_serial(serial_number)
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    existing = dict(_SENSORS_REGISTRY.get(clean_serial, _empty_telemetry(clean_serial)))

    update_dict = payload.model_dump(exclude_unset=True)
    existing.update(update_dict)
    existing["serial_number"] = clean_serial
    existing["sensors_connected"] = True
    existing["telemetry_available"] = True
    existing.setdefault("sync_status", "fully_synced")
    if existing["sync_status"] == "no_live_sensor_connected":
        existing["sync_status"] = "fully_synced"
    if existing.get("last_report") is None:
        existing["last_report"] = now_iso
    if existing.get("last_measurement") is None:
        existing["last_measurement"] = now_iso

    if clean_serial in _SENSORS_REGISTRY:
        _SENSORS_REGISTRY.pop(clean_serial, None)
    while len(_SENSORS_REGISTRY) >= _MAX_SENSORS_REGISTRY:
        oldest_key = next(iter(_SENSORS_REGISTRY))
        _SENSORS_REGISTRY.pop(oldest_key, None)

    _SENSORS_REGISTRY[clean_serial] = existing
    return existing
