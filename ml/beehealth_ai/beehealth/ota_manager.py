"""
PRD-03: Edge Quantization Guard, Thermal/Solar Governor & Safe Atomic OTA (BV-EDGE-v3.0)
========================================================================================
Implements:
  1. Mixed-Precision Sensitivity Guard for Static INT8 QDQ PTQ & QAT fallback
     (<= 1.0% Macro-F1 drop, <= 0.008 ECE shift, <= 1.5% YOLO mAP@50 drop).
  2. Solar Daylight Burst Schedule (06:30-18:30, 5s bursts every 10 min; camera
     ISP & NPU powered down at night while <0.4W audio/thermal runs 24/7).
  3. 3-Stage Dryland Thermal & Battery Governor (<72C nominal 10 FPS; 72-80C
     throttle 2 FPS + defer SAHI; >=80C or battery <20% suspend vision until
     <=68C and battery >=30%).
  4. Atomic Cryptographic SHA-256 OTA Manifest (`model_manifest.json`) bundling
     weights, Temperature Scaling scalar T, optical thresholds, and config.
  5. 10% Shadow Canary Rollout Health Evaluator with automatic rollback to N-1.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Optional


# ---------------------------------------------------------------------------
# 1. Static INT8 QDQ Sensitivity Guard & QAT Fallback
# ---------------------------------------------------------------------------

def evaluate_quantization_sensitivity_guard(
    fp32_macro_f1: float,
    int8_macro_f1: float,
    fp32_ece: float,
    int8_ece: float,
    fp32_yolo_map50: Optional[float] = None,
    int8_yolo_map50: Optional[float] = None,
    max_f1_drop: float = 0.010,
    max_ece_shift: float = 0.008,
    max_map50_drop: float = 0.015,
) -> Dict[str, Any]:
    """
    PRD-03 Automated Mixed-Precision Sensitivity Guard:
    Verifies Static INT8 QDQ fidelity against FP32 baseline and prescribes
    FP16/FP32 stem+head protection or QAT fallback when thresholds are exceeded.
    """
    f1_drop = round(float(fp32_macro_f1 - int8_macro_f1), 5)
    ece_shift = round(float(int8_ece - fp32_ece), 5)
    map50_drop = (
        round(float(fp32_yolo_map50 - int8_yolo_map50), 5)
        if (fp32_yolo_map50 is not None and int8_yolo_map50 is not None)
        else None
    )

    f1_ok = f1_drop <= max_f1_drop
    ece_ok = ece_shift <= max_ece_shift
    map_ok = map50_drop is None or map50_drop <= max_map50_drop

    action = "promote_static_int8_qdq"
    nodes_to_keep_fp16: List[str] = []
    if not f1_ok or not ece_ok:
        action = "apply_mixed_precision_stem_head_fp16"
        nodes_to_keep_fp16 = ["stem_conv", "final_classifier_head", "final_detection_head"]
    if not map_ok:
        action = "fallback_to_qat_yolo11n_p2"

    return {
        "passed": bool(f1_ok and ece_ok and map_ok),
        "f1_drop": f1_drop,
        "ece_shift": ece_shift,
        "map50_drop": map50_drop,
        "recommended_action": action,
        "nodes_to_keep_fp16": nodes_to_keep_fp16,
    }


# ---------------------------------------------------------------------------
# 2. Solar Daylight Burst Schedule & 3-Stage Thermal / Battery Governor
# ---------------------------------------------------------------------------

def is_daylight_vision_window(
    hour: int,
    minute: int = 0,
    start_hhmm: tuple[int, int] = (6, 30),
    end_hhmm: tuple[int, int] = (18, 30),
) -> Dict[str, Any]:
    """
    PRD-03 Daylight Burst Schedule:
    Entrance camera runs 5-second bursts every 10 minutes during 06:30-18:30;
    camera ISP & NPU power down completely at night while audio/thermal runs 24/7.
    """
    now_mins = (int(hour) % 24) * 60 + (int(minute) % 60)
    start_mins = start_hhmm[0] * 60 + start_hhmm[1]
    end_mins = end_hhmm[0] * 60 + end_hhmm[1]
    active = start_mins <= now_mins <= end_mins
    return {
        "vision_window_active": active,
        "camera_isp_powered": active,
        "npu_powered": active,
        "audio_thermal_active": True,
        "burst_duration_sec": 5 if active else 0,
        "burst_interval_min": 10 if active else 0,
    }


def evaluate_thermal_battery_governor(
    soc_temp_c: float,
    battery_pct: float = 100.0,
    was_suspended: bool = False,
) -> Dict[str, Any]:
    """
    PRD-03 3-Stage Thermal & Battery Governor for East African dryland enclosures:
      - SoC < 72C (and battery healthy): Nominal 10 FPS bursts, SAHI enabled.
      - 72C <= SoC < 80C: Throttle to 2 FPS bursts; defer SAHI & background compression.
      - SoC >= 80C OR Battery < 20%: Suspend vision completely until SoC <= 68C
        AND Battery >= 30%; preserve audio + brood temperature logging (<0.4 W).
    """
    if soc_temp_c >= 80.0 or battery_pct < 20.0:
        return {
            "stage": "suspended",
            "vision_enabled": False,
            "target_fps": 0,
            "sahi_allowed": False,
            "defer_background_compression": True,
            "audio_thermal_preserved": True,
            "estimated_power_w": 0.35,
            "reason": "soc_overheat_or_low_battery",
        }

    if was_suspended and (soc_temp_c > 68.0 or battery_pct < 30.0):
        return {
            "stage": "suspended_hysteresis",
            "vision_enabled": False,
            "target_fps": 0,
            "sahi_allowed": False,
            "defer_background_compression": True,
            "audio_thermal_preserved": True,
            "estimated_power_w": 0.35,
            "reason": "awaiting_cooldown_68c_and_battery_30pct",
        }

    if soc_temp_c >= 72.0:
        return {
            "stage": "throttled",
            "vision_enabled": True,
            "target_fps": 2,
            "sahi_allowed": False,
            "defer_background_compression": True,
            "audio_thermal_preserved": True,
            "estimated_power_w": 1.6,
            "reason": "soc_thermal_throttle_72_to_80c",
        }

    return {
        "stage": "nominal",
        "vision_enabled": True,
        "target_fps": 10,
        "sahi_allowed": True,
        "defer_background_compression": False,
        "audio_thermal_preserved": True,
        "estimated_power_w": 2.2,
        "reason": "nominal_operating_envelope",
    }


# ---------------------------------------------------------------------------
# 3. Atomic Cryptographic SHA-256 OTA Manifest & Shadow Canary Rollout
# ---------------------------------------------------------------------------

def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _manifest_payload_hash(manifest_body: Dict[str, Any]) -> str:
    canonical = json.dumps(manifest_body, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def build_atomic_manifest(
    model_version: str,
    weights_path: Path,
    temperature_t: float | List[float],
    optical_thresholds: Dict[str, Any],
    runtime_config: Dict[str, Any],
    manifest_out_path: Optional[Path] = None,
    previous_version: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Bundle model weights SHA-256, Temperature Scaling T, optical thresholds, and
    runtime config into an atomic SHA-256 signed `model_manifest.json`.
    """
    w_path = Path(weights_path)
    weights_sha256 = sha256_file(w_path)
    body: Dict[str, Any] = {
        "schema_version": "BV-EDGE-v3.0",
        "model_version": model_version,
        "previous_version": previous_version,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "weights_filename": w_path.name,
        "weights_bytes": w_path.stat().st_size,
        "weights_sha256": weights_sha256,
        "temperature_t": temperature_t,
        "optical_thresholds": optical_thresholds,
        "runtime_config": runtime_config,
        "canary_policy": {
            "cohort_pct": 10,
            "shadow_days": 7,
            "suppress_farmer_sms_in_shadow": True,
            "max_p95_latency_ms": 250.0,
            "max_ram_pct": 75.0,
            "max_alert_rate_multiplier": 3.0,
        },
    }
    manifest = {
        **body,
        "manifest_sha256": _manifest_payload_hash(body),
    }
    if manifest_out_path is not None:
        out = Path(manifest_out_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def verify_atomic_manifest(manifest_path: Path, weights_dir: Optional[Path] = None) -> Dict[str, Any]:
    """Verify both manifest integrity SHA-256 and bundled weights file SHA-256."""
    m_path = Path(manifest_path)
    data = json.loads(m_path.read_text(encoding="utf-8"))
    claimed_manifest_hash = data.get("manifest_sha256")
    body = {k: v for k, v in data.items() if k != "manifest_sha256"}
    actual_manifest_hash = _manifest_payload_hash(body)
    manifest_ok = bool(claimed_manifest_hash and claimed_manifest_hash == actual_manifest_hash)

    base_dir = Path(weights_dir) if weights_dir else m_path.parent
    w_path = base_dir / str(data.get("weights_filename", ""))
    weights_ok = w_path.is_file() and sha256_file(w_path) == data.get("weights_sha256")

    return {
        "valid": bool(manifest_ok and weights_ok),
        "manifest_hash_valid": manifest_ok,
        "weights_hash_valid": weights_ok,
        "model_version": data.get("model_version"),
    }


def evaluate_canary_health(
    p95_latency_ms: float,
    ram_pct: float,
    canary_alert_rate_per_hive_day: float,
    baseline_alert_rate_per_hive_day: float,
    shadow_days_elapsed: float = 7.0,
    previous_version: str = "N-1",
) -> Dict[str, Any]:
    """
    PRD-03 Shadow Canary Rollout Gate:
    Auto-rollbacks to N-1 if p95 latency > 250 ms, RAM > 75%, or alert rate
    spikes >= 3x over baseline. Keeps farmer SMS suppressed during 7-day shadow mode.
    """
    ratio = canary_alert_rate_per_hive_day / max(baseline_alert_rate_per_hive_day, 1e-6)
    violations: List[str] = []
    if p95_latency_ms > 250.0:
        violations.append(f"p95_latency_ms={p95_latency_ms:.1f} > 250.0")
    if ram_pct > 75.0:
        violations.append(f"ram_pct={ram_pct:.1f}% > 75.0%")
    if ratio >= 3.0:
        violations.append(f"alert_rate_spike={ratio:.2f}x >= 3.0x")

    if violations:
        return {
            "decision": "rollback",
            "target_version": previous_version,
            "send_farmer_sms": False,
            "violations": violations,
            "alert_rate_multiplier": round(ratio, 3),
        }

    if shadow_days_elapsed < 7.0:
        return {
            "decision": "continue_shadow_canary",
            "target_version": "candidate",
            "send_farmer_sms": False,
            "violations": [],
            "alert_rate_multiplier": round(ratio, 3),
        }

    return {
        "decision": "promote_fleet",
        "target_version": "candidate",
        "send_farmer_sms": True,
        "violations": [],
        "alert_rate_multiplier": round(ratio, 3),
    }
