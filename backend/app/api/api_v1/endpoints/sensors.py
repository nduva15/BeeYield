"""
Sensors API endpoint - Cloud Proxy for Apisense IoT hardware.
Enforces strict zero-fabrication telemetry contract (no seeded/synthetic sensor values).
"""

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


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
    rssi_dbm: Optional[int] = None
    battery_percentage: Optional[int] = None
    last_report: Optional[str] = None
    last_measurement: Optional[str] = None
    hardware_version: Optional[str] = None
    software_version: Optional[str] = None
    sync_status: Optional[str] = None
    temperature_c: Optional[float] = None
    humidity_pct: Optional[float] = None
    pressure_hpa: Optional[float] = None
    acoustic_hz: Optional[float] = None
    weight_kg: Optional[float] = None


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


@router.get("/{serial_number}/telemetry", response_model=SensorTelemetryResponse)
async def get_sensor_telemetry(serial_number: str):
    """
    Zero-fabrication IoT telemetry contract: never returns invented readings.
    Real telemetry is returned only after physical gateways ingest readings.
    """
    clean_serial = serial_number.strip().upper()
    if clean_serial in _SENSORS_REGISTRY:
        return _SENSORS_REGISTRY[clean_serial]
    return _empty_telemetry(clean_serial)


@router.post("/{serial_number}/telemetry", response_model=SensorTelemetryResponse)
async def update_sensor_telemetry(serial_number: str, payload: SensorTelemetryUpdate):
    """
    Receive and store incoming real sensor telemetry from Web Bluetooth or cloud sync loop.
    """
    clean_serial = serial_number.strip().upper()
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    existing = _SENSORS_REGISTRY.get(clean_serial, _empty_telemetry(clean_serial))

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

    _SENSORS_REGISTRY[clean_serial] = existing
    return existing
