"""
CEBA AI Colony & Farm Watchdog + Per-Hive Episodic Memory (Pillar 4, Vercel-Native).

Self-contained inside `api/` (zero top-level imports of `numpy`, `scipy`, or `/backend`).
Implements:
  - Pure-Python stdlib multimodal telemetry fusion (Meikle weight drop, ApiSense
    brood thermoregulation swing/chilling/heat-stress, 100-1,000 Hz acoustic risk,
    FrameSense Varroa/brood/queen-cell history, Bayesian log-odds pooling,
    asymmetric 7-day queen visual confirmation suppression, 5-day queen-cell persistence)
  - Optional `ml.fusion.multimodal_fusion` bridge inside `try/except ImportError`
  - Per-hive episodic memory (`public.ceba_hive_episodes` + `_MEM_HIVE_EPISODES`)
    with automatic +14d Varroa and +3d queen-cell follow-up scheduling
  - Due follow-up nudge sweeper (`check_due_episode_followups`)
  - One-tap WhatsApp interactive button helpers & action handler
    (`build_watchdog_buttons`, `handle_watchdog_button_action`)
  - JWT-protected FastAPI routes (`register_watchdog_routes`)
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import ipaddress
import logging
import math
import os
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple
from urllib.parse import quote, urlparse
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._action_playbook import build_watchdog_alert_playbook, select_top_watchdog_playbook
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._security_guards import check_rate_limit, strict_cors_headers
except ImportError:
    from _action_playbook import build_watchdog_alert_playbook, select_top_watchdog_playbook  # type: ignore
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_watchdog")

# ---------------------------------------------------------------------------
# Constants & Bounded In-Memory Fallbacks
# ---------------------------------------------------------------------------

EPSILON = 1e-6
SECONDS_PER_DAY = 86400.0
QUEEN_CONFIRMED_SUPPRESSION_S = 7.0 * SECONDS_PER_DAY
QUEEN_CELL_SWARM_WINDOW_S = 5.0 * SECONDS_PER_DAY
WATCHDOG_COOLDOWN_MINUTES = 180

CLINICAL_DISCLOSURE = (
    "Screening alert only: BeeVision and Edge Sound do not replace confirmatory "
    "physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa "
    "treatment thresholds or matchstick ropiness/microscopy for AFB/EFB)."
)

WATCHDOG_ACTION_BUTTONS: Tuple[Dict[str, str], ...] = (
    {"id": "wd_full_metrics", "title": "Full Metrics"},
    {"id": "wd_log_inspection", "title": "Log Inspection"},
    {"id": "wd_call_officer", "title": "Call Field Officer"},
)

VALID_EPISODE_TYPES = frozenset(
    {
        "varroa_elevated",
        "queen_cells",
        "brood_chilling",
        "ant_intrusion",
        "treatment_applied",
        "absconding_risk",
        "weight_drop",
        "swarming_risk",
        "queenless_risk",
        "weather_forage_conflict",
        "inspection_note",
        "queen_confirmed_visual",
    }
)

VALID_FOLLOWUP_STATUSES = frozenset({"none", "scheduled", "nudged", "completed", "dismissed"})
VALID_SEVERITIES = frozenset({"low", "medium", "high", "critical"})
SIGNIFICANT_AUTO_EPISODE_TYPES = frozenset(
    {"absconding_risk", "swarming_risk", "brood_chilling", "varroa_elevated"}
)

_MEM_HIVE_EPISODES: Dict[str, List[Dict[str, Any]]] = {}
_MEM_WATCHDOG_COOLDOWNS: Dict[Tuple[str, str, str], float] = {}
_MEM_EXTENSION_OFFICERS: List[Dict[str, Any]] = []
_MEM_SWARM_GROUND_TRUTH_EVENTS: Dict[str, Dict[str, Any]] = {}
_MEM_MAX_USERS = 1000
_MEM_MAX_EPISODES_PER_USER = 200
_MEM_MAX_COOLDOWNS = 2000
_MEM_MAX_SHADOW_EVENTS = 1000

_HARDWARE_METRIC_KEYS = (
    "weight_kg",
    "weight_delta_24h_kg",
    "weight_drop_24h_kg",
    "delta_60m_kg",
    "brood_temp_c",
    "brood_temp_swing_c",
    "acoustic_peak_hz",
    "hourly_weights_kg",
    "hourly_brood_temps_c",
)

_EVENT_PRIORS: Dict[str, float] = {
    "prime_swarm": 0.05,
    "queenless": 0.06,
    "disturbance_absconding": 0.05,
    "varroa": 0.12,
}


# ---------------------------------------------------------------------------
# Helpers: JSON Safety, URL SSRF Validation, Datetime, Pure-Python Math
# ---------------------------------------------------------------------------


def _json_safe(val: Any) -> Any:
    if val is None or isinstance(val, (bool, str, int)):
        return val
    if isinstance(val, float):
        return val if math.isfinite(val) else None
    item_fn = getattr(val, "item", None)
    if callable(item_fn) and not isinstance(val, (dict, list, tuple)):
        try:
            return _json_safe(item_fn())
        except Exception:
            return str(val)
    if isinstance(val, dict):
        return {str(k): _json_safe(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [_json_safe(v) for v in val]
    return str(val)


def _to_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _to_int(val: Any) -> Optional[int]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def _parse_utc_dt(raw: Any, default: Optional[datetime] = None) -> Optional[datetime]:
    if raw is None or raw == "":
        return default
    if isinstance(raw, datetime):
        dt = raw
    else:
        text = str(raw).strip()
        if not text:
            return default
        try:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return default
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _clean_hive_name(raw: Any, fallback: str = "Primary Hive") -> str:
    cleaned = re.sub(r"[\r\n\t]+", " ", str(raw or "")).strip()
    return cleaned[:80] if cleaned else fallback


def _validate_outbound_https_url(raw_url: Any) -> Optional[str]:
    """Validate outbound URL against SSRF (HTTPS only, reject localhost/private/reserved IPs)."""
    if not raw_url:
        return None
    url = str(raw_url).strip()
    if not url:
        return None
    try:
        parsed = urlparse(url)
    except Exception:
        return None
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        return None
    host = parsed.hostname.strip().lower().rstrip(".")
    if host in ("localhost", "localhost.localdomain") or host.endswith(".local") or host.endswith(".internal"):
        return None
    try:
        ip_obj = ipaddress.ip_address(host)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_reserved
            or ip_obj.is_multicast
            or ip_obj.is_unspecified
        ):
            return None
    except ValueError:
        pass
    return url[:500]


def _sb_creds() -> Tuple[str, str]:
    return _beeyield_url(), _beeyield_service_key()


def _sb_headers(service_key: str, prefer: str = "") -> Dict[str, str]:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


async def _sb_get_rows(path: str) -> Optional[List[Dict[str, Any]]]:
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return None
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(f"{sb_url}/rest/v1/{path}", headers=_sb_headers(sb_key))
            if resp.status_code < 400:
                data = resp.json()
                return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("Supabase GET %s failed: %s", path.split("?")[0], exc)
    return None


async def _sb_write_row(
    path: str,
    method: str,
    payload: Dict[str, Any],
    *,
    prefer: str = "return=representation",
) -> Tuple[int, Any]:
    try:
        try:
            from api._whatsapp_ceba import _sb_write_with_column_retry
        except ImportError:
            from _whatsapp_ceba import _sb_write_with_column_retry  # type: ignore
        return await _sb_write_with_column_retry(path, method, payload, prefer=prefer)
    except Exception:
        sb_url, sb_key = _sb_creds()
        if not sb_url or not sb_key:
            return 0, None
        clean = {k: v for k, v in payload.items() if not str(k).startswith("_")}
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.request(
                    method,
                    f"{sb_url}/rest/v1/{path}",
                    headers=_sb_headers(sb_key, prefer=prefer),
                    json=clean,
                )
                data = resp.json() if resp.content else []
                return resp.status_code, data
        except Exception as exc:
            logger.warning("Supabase %s %s failed: %s", method, path.split("?")[0], exc)
            return 500, None


def _trim_mem_episodes(user_id: str) -> None:
    if len(_MEM_HIVE_EPISODES) > _MEM_MAX_USERS:
        _MEM_HIVE_EPISODES.clear()
    rows = _MEM_HIVE_EPISODES.get(user_id)
    if rows and len(rows) > _MEM_MAX_EPISODES_PER_USER:
        del rows[_MEM_MAX_EPISODES_PER_USER:]


def _trim_mem_cooldowns() -> None:
    if len(_MEM_WATCHDOG_COOLDOWNS) > _MEM_MAX_COOLDOWNS:
        _MEM_WATCHDOG_COOLDOWNS.clear()


_WATCHDOG_SEVERITY_DB_MAP: Dict[str, str] = {
    "critical": "CRITICAL",
    "high": "HIGH",
    "medium": "MEDIUM",
    "low": "LOW",
}


def _map_watchdog_severity_to_db(sev: str) -> str:
    """Map watchdog lowercase severity to `wa_alert_cooldowns.severity` CHECK enum."""
    return _WATCHDOG_SEVERITY_DB_MAP.get(str(sev or "").strip().lower(), "ADVISORY")


def _is_valid_uuid_str(val: str) -> bool:
    """Return True only when `val` is a valid UUID string (safe for uuid SQL columns)."""
    text = str(val or "").strip()
    if not text:
        return False
    try:
        uuid.UUID(text)
        return True
    except (ValueError, TypeError, AttributeError):
        return False


async def _fetch_durable_cooldown_until_epoch(
    uid: str,
    hive_key: str,
    alert_type: str,
) -> Optional[float]:
    """Fetch `wa_alert_cooldowns.cooldown_until` epoch seconds from Supabase (service-role REST)."""
    if not _is_valid_uuid_str(uid):
        return None
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return None
    q_uid = quote(str(uid).strip(), safe="")
    q_hive = quote(str(hive_key).strip(), safe="")
    q_type = quote(str(alert_type).strip(), safe="")
    url = (
        f"{sb_url.rstrip('/')}/rest/v1/wa_alert_cooldowns"
        f"?farmer_id=eq.{q_uid}&hive_id=eq.{q_hive}&alert_type=eq.{q_type}"
        "&select=last_sent_at,cooldown_until"
    )
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(url, headers=_sb_headers(sb_key))
            if resp.status_code >= 400:
                return None
            rows = resp.json() if resp.content else []
            if not isinstance(rows, list) or not rows:
                return None
            row = rows[0] if isinstance(rows[0], dict) else None
            if not row:
                return None
            cd_until_dt = _parse_utc_dt(row.get("cooldown_until"), default=None)
            return cd_until_dt.timestamp() if cd_until_dt is not None else None
    except Exception as exc:
        logger.warning("Durable cooldown GET failed for hive=%s type=%s: %s", hive_key, alert_type, exc)
        return None


async def _persist_durable_cooldown(
    uid: str,
    wa_id: str,
    hive_key: str,
    alert_type: str,
    severity: str,
    sent_dt: datetime,
    cooldown_minutes: int,
) -> bool:
    """Upsert an alert cooldown row into `public.wa_alert_cooldowns`; returns True on 2xx."""
    if not _is_valid_uuid_str(uid):
        return False
    sb_url, sb_key = _sb_creds()
    if not sb_url or not sb_key:
        return False
    cd_min = max(0, int(cooldown_minutes))
    if cd_min <= 0:
        return False
    sent_utc = _parse_utc_dt(sent_dt, default=datetime.now(timezone.utc)) or datetime.now(timezone.utc)
    cooldown_until_dt = sent_utc + timedelta(minutes=cd_min)
    raw_wa = str(wa_id or "").strip()
    if raw_wa.lower().startswith("whatsapp:"):
        raw_wa = raw_wa[9:].strip()
    clean_wa_id = raw_wa.lstrip("+").strip() or "unknown"
    payload: Dict[str, Any] = {
        "user_id": str(uid).strip(),
        "farmer_id": str(uid).strip(),
        "wa_id": clean_wa_id,
        "hive_id": str(hive_key).strip() or "unknown",
        "alert_type": str(alert_type).strip() or "unknown",
        "severity": _map_watchdog_severity_to_db(severity),
        "last_sent_at": sent_utc.isoformat(),
        "cooldown_until": cooldown_until_dt.isoformat(),
    }
    url = f"{sb_url.rstrip('/')}/rest/v1/wa_alert_cooldowns?on_conflict=farmer_id,hive_id,alert_type"
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.post(
                url,
                headers=_sb_headers(sb_key, prefer="resolution=merge-duplicates,return=minimal"),
                json=payload,
            )
            return 200 <= resp.status_code < 300
    except Exception as exc:
        logger.warning("Durable cooldown upsert failed for hive=%s type=%s: %s", hive_key, alert_type, exc)
        return False


# ---------------------------------------------------------------------------
# Pure-Python Signal Processing & Bayesian Log-Odds Fusion
# ---------------------------------------------------------------------------


def _logit(p: float) -> float:
    clamped = min(max(p, EPSILON), 1.0 - EPSILON)
    return math.log(clamped / (1.0 - clamped))


def _sigmoid(x: float) -> float:
    if x >= 0.0:
        z = math.exp(-x)
        return 1.0 / (1.0 + z)
    z = math.exp(x)
    return z / (1.0 + z)


def _centered_moving_average_25h_py(hourly_weights: Sequence[float]) -> List[float]:
    n = len(hourly_weights)
    if n == 0:
        return []
    avg: List[float] = []
    half = 12
    for i in range(n):
        if i >= half and i + half < n:
            window = hourly_weights[i - half : i + half + 1]
        else:
            start = max(0, i - 24) if i >= n - half else 0
            end = min(n, i + 1) if i >= n - half else min(n, i + half + 1)
            window = hourly_weights[start:end]
        avg.append(sum(window) / max(1, len(window)))
    return avg


def _bayesian_log_odds_fuse_py(
    prior: float,
    evidences: Sequence[Tuple[str, float, float, float]],
    *,
    min_quality: float = 0.35,
) -> Dict[str, Any]:
    """
    Pure-Python quality-weighted Bayesian log-odds opinion pool.
    Each evidence tuple is `(name, probability, quality, weight)`.
    """
    safe_prior = prior if math.isfinite(prior) else 0.5
    prior_logit = _logit(safe_prior)
    fused_logit = prior_logit
    active_names: List[str] = []
    active_probs: List[float] = []
    total_possible_w = 0.0
    effective_w = 0.0

    for name, prob, qual, weight in evidences:
        if not (math.isfinite(prob) and math.isfinite(qual) and math.isfinite(weight)):
            continue
        total_possible_w += max(weight, 0.0)
        if qual < min_quality or weight <= 0.0:
            continue
        p = min(max(prob, 0.0), 1.0)
        q = min(max(qual, 0.0), 1.0)
        fused_logit += weight * q * (_logit(p) - prior_logit)
        effective_w += weight * q
        active_names.append(name)
        active_probs.append(p)

    fused_prob = _sigmoid(fused_logit)
    disagreement = (max(active_probs) - min(active_probs)) if len(active_probs) >= 2 else 0.0
    weight_ratio = min(effective_w / total_possible_w, 1.0) if total_possible_w > EPSILON else 0.0

    return {
        "fused_probability": round(fused_prob, 4),
        "active_modalities": active_names,
        "disagreement_score": round(disagreement, 4),
        "effective_weight_ratio": round(weight_ratio, 4),
    }


def _try_ml_multimodal_bridge(
    *,
    hive_name: str,
    now_epoch_s: float,
    telemetry: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Optional bridge to `ml.fusion.multimodal_fusion`; gracefully returns None in Vercel serverless."""
    try:
        from ml.fusion.multimodal_fusion import (  # type: ignore
            BayesianLogOddsFuser,
            ModalityEvidence,
        )
    except ImportError:
        return None
    try:
        fuser = BayesianLogOddsFuser()
        ev = []
        if telemetry.get("varroa_prob") is not None:
            ev.append(ModalityEvidence("vision", float(telemetry["varroa_prob"]), 0.85, 1.0))
        if telemetry.get("prime_swarm_500_600hz_prob") is not None:
            ev.append(ModalityEvidence("sound", float(telemetry["prime_swarm_500_600hz_prob"]), 0.85, 1.1))
        if not ev:
            return {"available": True, "hive_name": hive_name, "timestamp_s": now_epoch_s}
        res = fuser.fuse(prior=0.05, evidences=ev)
        return {
            "available": True,
            "fused_probability": round(float(res.fused_prob), 4),
            "active_modalities": list(res.active_modalities),
        }
    except Exception:
        return None


# ---------------------------------------------------------------------------
# 2. Constants & One-Tap Watchdog Buttons
# ---------------------------------------------------------------------------


def build_watchdog_buttons(hive_name: str) -> List[Dict[str, str]]:
    """Build WhatsApp interactive reply buttons (max 3 buttons, titles <= 20 chars)."""
    clean = re.sub(r"[\r\n\t:]+", " ", str(hive_name or "Hive")).strip()[:40] or "Hive"
    return [
        {"id": f"wd_full_metrics:{clean}", "title": "Full Metrics"},
        {"id": f"wd_log_inspection:{clean}", "title": "Log Inspection"},
        {"id": f"wd_call_officer:{clean}", "title": "Call Field Officer"},
    ]


# ---------------------------------------------------------------------------
# 3. Per-Hive Episodic Memory CRUD (`public.ceba_hive_episodes`)
# ---------------------------------------------------------------------------


async def record_hive_episode(user_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Record a per-hive episodic memory event with automatic follow-up scheduling."""
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")

    raw_hive = payload.get("hive_name") or payload.get("hive_code") or payload.get("hive")
    hive_name = re.sub(r"[\r\n\t]+", " ", str(raw_hive or "")).strip()[:80]
    if not hive_name:
        raise ValueError("hive_name is required")

    episode_type = str(payload.get("episode_type") or "").strip().lower()
    if episode_type not in VALID_EPISODE_TYPES:
        raise ValueError(f"Unsupported episode_type: {episode_type or '(empty)'}")

    now_dt = datetime.now(timezone.utc)
    now_iso = now_dt.isoformat()
    observed_dt = _parse_utc_dt(payload.get("observed_at"), default=now_dt) or now_dt
    observed_iso = observed_dt.isoformat()

    severity = str(payload.get("severity") or "").strip().lower()
    if severity not in VALID_SEVERITIES:
        severity = "high" if episode_type in ("absconding_risk", "swarming_risk", "brood_chilling") else "medium"

    summary = re.sub(r"\s+", " ", str(payload.get("summary") or "")).strip()[:1000]
    if not summary:
        summary = f"{episode_type.replace('_', ' ').title()} recorded for {hive_name}."

    raw_metrics = payload.get("metrics_json") if isinstance(payload.get("metrics_json"), dict) else {}
    safe_metrics = dict(_json_safe(raw_metrics) or {})
    if "media_url" in safe_metrics:
        safe_url = _validate_outbound_https_url(safe_metrics.get("media_url"))
        if safe_url:
            safe_metrics["media_url"] = safe_url
        else:
            safe_metrics.pop("media_url", None)

    raw_followup_due = payload.get("followup_due_at")
    followup_due_dt = _parse_utc_dt(raw_followup_due, default=None)
    if raw_followup_due is not None and raw_followup_due != "" and followup_due_dt is None:
        raise ValueError("followup_due_at must be a valid ISO-8601 timestamp")

    raw_status = str(payload.get("followup_status") or "").strip().lower()
    if raw_status and raw_status not in VALID_FOLLOWUP_STATUSES:
        raise ValueError(f"Unsupported followup_status: {raw_status}")

    followup_prompt = str(payload.get("followup_prompt") or "").strip()[:1000] or None
    followup_due_iso: Optional[str] = followup_due_dt.isoformat() if followup_due_dt else None
    followup_status = raw_status or ("scheduled" if followup_due_iso else "none")

    if episode_type == "varroa_elevated" and not followup_due_iso:
        followup_due_iso = (observed_dt + timedelta(days=14)).isoformat()
        followup_status = raw_status or "scheduled"
        if not followup_prompt:
            followup_prompt = (
                f"Two weeks ago FrameSense flagged elevated Varroa on {hive_name}. "
                "Snap a follow-up comb photo today to verify treatment worked."
            )
    elif episode_type == "queen_cells" and not followup_due_iso:
        followup_due_iso = (observed_dt + timedelta(days=3)).isoformat()
        followup_status = raw_status or "scheduled"
        if not followup_prompt:
            followup_prompt = (
                f"Queen cells were spotted on {hive_name} 3 days ago. "
                "Inspect the colony now to prevent unexpected swarming."
            )

    hive_id_val = str(payload.get("hive_id") or "").strip()[:80] or None
    source_val = str(payload.get("source") or "watchdog").strip()[:48] or "watchdog"

    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "hive_id": hive_id_val,
        "hive_name": hive_name,
        "episode_type": episode_type,
        "severity": severity,
        "summary": summary,
        "metrics_json": safe_metrics,
        "observed_at": observed_iso,
        "followup_due_at": followup_due_iso,
        "followup_status": followup_status,
        "followup_prompt": followup_prompt,
        "resolved_at": None,
        "source": source_val,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, db_data = await _sb_write_row("ceba_hive_episodes", "POST", record)
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            record = {**record, **db_data[0]}

    bucket = _MEM_HIVE_EPISODES.setdefault(uid, [])
    bucket.insert(0, dict(record))
    _trim_mem_episodes(uid)

    # Treatment applied: ensure prior open varroa_elevated episodes for this hive have a +14d verification nudge
    if episode_type == "treatment_applied":
        prior = await list_hive_episodes(uid, hive_name=hive_name, limit=50)
        verify_due_iso = (observed_dt + timedelta(days=14)).isoformat()
        verify_prompt = (
            f"Two weeks ago treatment was applied on {hive_name} after elevated Varroa. "
            "Snap a follow-up comb photo today to verify treatment worked."
        )
        for ep in prior:
            if (
                ep.get("episode_type") == "varroa_elevated"
                and str(ep.get("followup_status") or "none").lower() in ("none", "scheduled", "nudged")
                and not ep.get("resolved_at")
            ):
                await update_hive_episode(
                    uid,
                    str(ep["id"]),
                    {
                        "followup_status": "scheduled",
                        "followup_due_at": verify_due_iso,
                        "followup_prompt": verify_prompt,
                    },
                )

    return dict(record)


async def list_hive_episodes(
    user_id: str,
    hive_name: Optional[str] = None,
    followup_status: Optional[str] = None,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    """List per-hive episodic memories strictly scoped to `user_id`."""
    uid = str(user_id or "").strip()
    if not uid:
        return []
    cap = max(1, min(200, int(limit)))
    hive_filter = str(hive_name or "").strip().lower()
    status_filter = str(followup_status or "").strip().lower()

    sb_rows = await _sb_get_rows(
        f"ceba_hive_episodes?user_id=eq.{quote(uid, safe='')}&order=observed_at.desc&limit=200"
    )
    source_rows = sb_rows if sb_rows is not None else [dict(r) for r in _MEM_HIVE_EPISODES.get(uid, [])]

    filtered: List[Dict[str, Any]] = []
    for row in source_rows:
        if hive_filter and str(row.get("hive_name") or "").strip().lower() != hive_filter:
            continue
        if status_filter and str(row.get("followup_status") or "").strip().lower() != status_filter:
            continue
        filtered.append(dict(row))

    filtered.sort(key=lambda r: str(r.get("observed_at") or r.get("created_at") or ""), reverse=True)
    return filtered[:cap]


async def update_hive_episode(
    user_id: str,
    episode_id: str,
    patch: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    """Update a hive episode strictly owned by `user_id`."""
    uid = str(user_id or "").strip()
    eid = str(episode_id or "").strip()
    if not uid or not eid or not isinstance(patch, dict):
        return None

    clean_patch: Dict[str, Any] = {}
    if "followup_status" in patch and patch["followup_status"] is not None:
        st = str(patch["followup_status"]).strip().lower()
        if st not in VALID_FOLLOWUP_STATUSES:
            raise ValueError(f"Unsupported followup_status: {st}")
        clean_patch["followup_status"] = st
        if st in ("completed", "dismissed") and "resolved_at" not in patch:
            clean_patch["resolved_at"] = datetime.now(timezone.utc).isoformat()

    if "followup_due_at" in patch:
        if patch["followup_due_at"] is None or patch["followup_due_at"] == "":
            clean_patch["followup_due_at"] = None
        else:
            dt = _parse_utc_dt(patch["followup_due_at"], default=None)
            if dt is None:
                raise ValueError("followup_due_at must be a valid ISO-8601 timestamp")
            clean_patch["followup_due_at"] = dt.isoformat()

    if "followup_prompt" in patch:
        clean_patch["followup_prompt"] = str(patch["followup_prompt"] or "").strip()[:1000] or None

    if "severity" in patch and patch["severity"] is not None:
        sev = str(patch["severity"]).strip().lower()
        if sev not in VALID_SEVERITIES:
            raise ValueError(f"Unsupported severity: {sev}")
        clean_patch["severity"] = sev

    if "summary" in patch and patch["summary"] is not None:
        clean_patch["summary"] = re.sub(r"\s+", " ", str(patch["summary"])).strip()[:1000]

    if "resolved_at" in patch:
        if patch["resolved_at"] is None or patch["resolved_at"] == "":
            clean_patch["resolved_at"] = None
        else:
            rdt = _parse_utc_dt(patch["resolved_at"], default=None)
            if rdt is None:
                raise ValueError("resolved_at must be a valid ISO-8601 timestamp")
            clean_patch["resolved_at"] = rdt.isoformat()

    if "metrics_json" in patch and isinstance(patch["metrics_json"], dict):
        clean_patch["metrics_json"] = _json_safe(patch["metrics_json"])

    if not clean_patch:
        raise ValueError("No valid fields provided to update")

    clean_patch["updated_at"] = datetime.now(timezone.utc).isoformat()

    updated: Optional[Dict[str, Any]] = None
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, db_data = await _sb_write_row(
            f"ceba_hive_episodes?id=eq.{quote(eid, safe='')}&user_id=eq.{quote(uid, safe='')}",
            "PATCH",
            clean_patch,
            prefer="return=representation",
        )
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            updated = dict(db_data[0])

    bucket = _MEM_HIVE_EPISODES.get(uid, [])
    for idx, row in enumerate(bucket):
        if str(row.get("id") or "") == eid:
            merged = {**row, **clean_patch}
            bucket[idx] = merged
            if updated is None:
                updated = dict(merged)
            break

    return updated


# ---------------------------------------------------------------------------
# Channel Resolution & Dispatch Helpers
# ---------------------------------------------------------------------------


async def _resolve_user_channel(user_id: str) -> Optional[Dict[str, Any]]:
    try:
        try:
            from api._ceba_recipes import _resolve_user_bindings_and_fallback
        except ImportError:
            from _ceba_recipes import _resolve_user_bindings_and_fallback  # type: ignore
        bindings = await _resolve_user_bindings_and_fallback(user_id)
        if not bindings:
            return None
        by_ch = {str(b.get("channel") or "").lower(): b for b in bindings}
        for pref in ("whatsapp", "telegram", "sms", "imessage"):
            if pref in by_ch:
                return by_ch[pref]
        return bindings[0]
    except Exception:
        return None


async def _is_user_in_quiet_hours(binding: Optional[Dict[str, Any]], now_utc: datetime) -> bool:
    if not binding:
        return False
    try:
        try:
            from api._ceba_recipes import _in_quiet_hours, resolve_user_local_time
        except ImportError:
            from _ceba_recipes import _in_quiet_hours, resolve_user_local_time  # type: ignore
        local_now = resolve_user_local_time(
            now_utc,
            tz_name=binding.get("timezone"),
            tz_offset_minutes=binding.get("timezone_offset_minutes"),
        )
        return bool(_in_quiet_hours(binding, local_now.hour))
    except Exception:
        return False


def _is_swarm_shadow_mode() -> bool:
    """Shadow-mode gate for `swarming_risk` farmer dispatches (defaults to True)."""
    return os.environ.get("SWARM_ALERT_SHADOW_MODE", "true").strip().lower() in (
        "1",
        "true",
        "yes",
    )


def _normalize_e164_for_officer(raw: Any) -> Optional[str]:
    text = str(raw or "").strip()
    if text.lower().startswith("whatsapp:"):
        text = text[9:].strip()
    cleaned = re.sub(r"[\s\-()]", "", text)
    if (cleaned.startswith("07") or cleaned.startswith("01")) and len(cleaned) == 10 and cleaned.isdigit():
        cleaned = "+254" + cleaned[1:]
    elif cleaned.startswith("254") and len(cleaned) == 12 and cleaned.isdigit():
        cleaned = "+" + cleaned
    return cleaned if re.match(r"^\+[1-9]\d{8,14}$", cleaned) else None


def build_shadow_officer_buttons(event_id: str) -> List[Dict[str, str]]:
    """Build Meta WhatsApp interactive quick-reply buttons (<=20 char titles) for shadow-mode officer review."""
    eid = str(event_id or "").strip()
    return [
        {"id": f"SHADOW_APPROVE:{eid}", "title": "Approve & Forward"},
        {"id": f"SHADOW_FALSE_POS:{eid}", "title": "Mark False Positive"},
    ]


def _trim_mem_shadow_events() -> None:
    if len(_MEM_SWARM_GROUND_TRUTH_EVENTS) > _MEM_MAX_SHADOW_EVENTS:
        oldest = list(_MEM_SWARM_GROUND_TRUTH_EVENTS.keys())[: len(_MEM_SWARM_GROUND_TRUTH_EVENTS) - _MEM_MAX_SHADOW_EVENTS]
        for k in oldest:
            _MEM_SWARM_GROUND_TRUTH_EVENTS.pop(k, None)


async def register_extension_officer_assignment(
    *,
    full_name: str,
    county: str,
    whatsapp_e164: str,
    officer_user_id: Optional[str] = None,
    active: bool = True,
    assignment_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Register an extension officer county assignment (Supabase + bounded in-memory fallback)."""
    phone = _normalize_e164_for_officer(whatsapp_e164)
    if not phone:
        raise ValueError("Valid whatsapp_e164 is required for extension officer")
    clean_county = str(county or "").strip()
    clean_name = str(full_name or "").strip()
    if not clean_county or not clean_name:
        raise ValueError("full_name and county are required")

    row: Dict[str, Any] = {
        "id": assignment_id or str(uuid.uuid4()),
        "officer_user_id": str(officer_user_id).strip() if officer_user_id else None,
        "full_name": clean_name[:120],
        "county": clean_county[:80],
        "whatsapp_e164": phone,
        "active": bool(active),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, db_data = await _sb_write_row("extension_officer_assignments", "POST", row)
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            row = {**row, **db_data[0]}
    _MEM_EXTENSION_OFFICERS[:] = [
        o for o in _MEM_EXTENSION_OFFICERS if str(o.get("id") or "") != row["id"]
    ]
    _MEM_EXTENSION_OFFICERS.append(dict(row))
    return dict(row)


async def list_active_extension_officers(county: Optional[str] = None) -> List[Dict[str, Any]]:
    """List active county extension officer assignments from Supabase or in-memory store."""
    county_norm = str(county or "").strip().lower()
    rows = await _sb_get_rows("extension_officer_assignments?active=is.true&order=created_at.asc&limit=100")
    source = rows if rows is not None else [dict(o) for o in _MEM_EXTENSION_OFFICERS if o.get("active", True)]
    if not county_norm:
        return [dict(o) for o in source if o.get("active", True)]
    matched = [
        dict(o)
        for o in source
        if o.get("active", True) and str(o.get("county") or "").strip().lower() == county_norm
    ]
    return matched


async def find_active_extension_officer(
    county: Optional[str] = None,
    *,
    whatsapp_e164: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Find an active extension officer by county or verified WhatsApp E.164 phone."""
    officers = await list_active_extension_officers(county=county if not whatsapp_e164 else None)
    if whatsapp_e164:
        norm_phone = _normalize_e164_for_officer(whatsapp_e164)
        if not norm_phone:
            return None
        for o in officers:
            if _normalize_e164_for_officer(o.get("whatsapp_e164")) == norm_phone:
                if county and str(o.get("county") or "").strip().lower() != str(county).strip().lower():
                    continue
                return o
        return None
    return officers[0] if officers else None


def _normalize_shadow_event_type(raw_type: str) -> str:
    low = str(raw_type or "").strip().upper()
    if low in ("SWARM_REPRODUCTIVE", "SWARMING_RISK", "SWARM_URGENT", "CAST_SWARM_ALERT"):
        return "SWARM_REPRODUCTIVE"
    if low in ("ABSCOND_STRESS", "ABSCONDING_RISK"):
        return "ABSCOND_STRESS"
    return "ABSCOND_STRESS" if "ABSCOND" in low else "SWARM_REPRODUCTIVE"


async def _get_swarm_ground_truth_event(event_id: str) -> Optional[Dict[str, Any]]:
    eid = str(event_id or "").strip()
    if not eid:
        return None
    rows = await _sb_get_rows(f"swarm_ground_truth_events?id=eq.{quote(eid, safe='')}&limit=1")
    if rows:
        return dict(rows[0])
    mem_row = _MEM_SWARM_GROUND_TRUTH_EVENTS.get(eid)
    return dict(mem_row) if mem_row is not None else None


async def _update_swarm_ground_truth_event(event_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    eid = str(event_id or "").strip()
    if not eid:
        return None
    sb_url, sb_key = _sb_creds()
    updated: Optional[Dict[str, Any]] = None
    if sb_url and sb_key:
        sc, db_data = await _sb_write_row(
            f"swarm_ground_truth_events?id=eq.{quote(eid, safe='')}",
            "PATCH",
            patch,
            prefer="return=representation",
        )
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            updated = dict(db_data[0])
    if eid in _MEM_SWARM_GROUND_TRUTH_EVENTS:
        _MEM_SWARM_GROUND_TRUTH_EVENTS[eid] = {**_MEM_SWARM_GROUND_TRUTH_EVENTS[eid], **patch}
        if updated is None:
            updated = dict(_MEM_SWARM_GROUND_TRUTH_EVENTS[eid])
    return updated


async def route_shadow_mode_swarm_event(
    *,
    farmer_id: str,
    hive_id: str,
    hive_name: Optional[str] = None,
    event_type: str = "SWARM_REPRODUCTIVE",
    p_swarm_reproductive: float = 0.0,
    p_abscond_stress: float = 0.0,
    p_nominal: float = 0.0,
    fused_prob: float = 0.0,
    county: Optional[str] = None,
    apiary_id: Optional[str] = None,
    hive_uuid: Optional[str] = None,
    evidence_json: Optional[Dict[str, Any]] = None,
    farmer_message: Optional[str] = None,
    lang: str = "en",
) -> Dict[str, Any]:
    """
    Persist a shadow-mode `swarm_ground_truth_events` record and route interactive
    Approve/False-Positive verification to the assigned active county extension officer.
    """
    canonical_type = _normalize_shadow_event_type(event_type)
    display_hive = _clean_hive_name(hive_name or hive_id, fallback="Primary Hive")
    officer = await find_active_extension_officer(county=county)
    event_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()

    ev_payload = dict(_json_safe(evidence_json or {}) or {})
    if county:
        ev_payload.setdefault("county", str(county).strip())
    ev_payload.setdefault("hive_name", display_hive)
    if farmer_message:
        ev_payload.setdefault("farmer_message", farmer_message[:600])
    ev_payload.setdefault("lang", "sw" if str(lang or "en").lower().startswith("sw") else "en")

    record: Dict[str, Any] = {
        "id": event_id,
        "farmer_id": str(farmer_id),
        "hive_uuid": hive_uuid,
        "hive_id": str(hive_id or display_hive),
        "apiary_id": apiary_id,
        "event_type": canonical_type,
        "p_swarm_reproductive": float(p_swarm_reproductive),
        "p_abscond_stress": float(p_abscond_stress),
        "p_nominal": float(p_nominal),
        "fused_prob": float(fused_prob),
        "shadow_mode": True,
        "status": "pending_officer_review",
        "officer_assignment_id": officer["id"] if officer else None,
        "officer_notes": None,
        "evidence_json": ev_payload,
        "forwarded_to_farmer_at": None,
        "resolved_at": None,
        "created_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        sc, db_data = await _sb_write_row("swarm_ground_truth_events", "POST", record)
        if sc and sc < 400 and isinstance(db_data, list) and db_data:
            record = {**record, **db_data[0]}
            event_id = str(record["id"])

    _MEM_SWARM_GROUND_TRUTH_EVENTS[event_id] = dict(record)
    _trim_mem_shadow_events()

    buttons = build_shadow_officer_buttons(event_id)
    officer_delivery: Optional[Dict[str, Any]] = None
    officer_notified = False
    county_label = str(county or ev_payload.get("county") or "Assigned County")
    review_body = (
        f"🐝 *CEBA Shadow-Mode Officer Review*\n"
        f"• *Event*: {canonical_type}\n"
        f"• *Hive*: {display_hive} ({county_label})\n"
        f"• *Posteriors*: Swarm={float(p_swarm_reproductive):.2f}, "
        f"Abscond={float(p_abscond_stress):.2f}, Fused={float(fused_prob):.2f}\n"
        f"• *Farmer Alert Held*: Pending your field verification."
    )
    if officer and officer.get("whatsapp_e164"):
        try:
            from api._whatsapp_ceba import send_whatsapp_interactive_buttons
        except ImportError:
            from _whatsapp_ceba import send_whatsapp_interactive_buttons  # type: ignore
        officer_delivery = await send_whatsapp_interactive_buttons(
            str(officer["whatsapp_e164"]),
            review_body,
            buttons,
        )
        officer_notified = bool(officer_delivery.get("ok"))

    return {
        "ok": True,
        "shadow_mode": True,
        "status": "pending_officer_review",
        "event_id": event_id,
        "event": dict(record),
        "officer": dict(officer) if officer else None,
        "officer_notified": officer_notified,
        "delivery": officer_delivery,
        "buttons": buttons,
        "review_body": review_body,
    }


async def handle_shadow_mode_officer_callback(
    sender_phone_e164: str,
    callback_id: str,
) -> Dict[str, Any]:
    """
    Fail-closed adjudication of `SHADOW_APPROVE:<event_id>` / `SHADOW_FALSE_POS:<event_id>`
    by an active assigned county extension officer.
    """
    raw_cb = str(callback_id or "").strip()
    if ":" not in raw_cb:
        return {"ok": False, "authorized": False, "error": "Malformed shadow callback id", "reply": "Invalid shadow review action."}
    prefix, event_id = raw_cb.split(":", 1)
    action = prefix.strip().upper()
    eid = event_id.strip()
    if action not in ("SHADOW_APPROVE", "SHADOW_FALSE_POS") or not eid:
        return {"ok": False, "authorized": False, "error": "Unsupported shadow callback action", "reply": "Unsupported shadow review action."}

    sender_phone = _normalize_e164_for_officer(sender_phone_e164)
    if not sender_phone:
        return {
            "ok": False,
            "authorized": False,
            "error": "Unauthorized sender phone",
            "reply": "Unauthorized: invalid sender phone number.",
        }

    event = await _get_swarm_ground_truth_event(eid)
    if not event:
        return {
            "ok": False,
            "authorized": False,
            "event_id": eid,
            "error": "Shadow event not found",
            "reply": "Shadow alert event not found or expired.",
        }

    ev_meta = event.get("evidence_json") if isinstance(event.get("evidence_json"), dict) else {}
    event_county = str(ev_meta.get("county") or "").strip() or None
    assigned_id = str(event.get("officer_assignment_id") or "").strip() or None

    # Fail-closed officer verification: sender must match an active extension officer assignment
    officer = await find_active_extension_officer(whatsapp_e164=sender_phone)
    if not officer or not officer.get("active", True):
        return {
            "ok": False,
            "authorized": False,
            "event_id": eid,
            "error": "Unauthorized sender: not an active extension officer",
            "reply": "Unauthorized: only active assigned county extension officers can verify shadow alerts.",
        }

    if not assigned_id and not event_county:
        return {
            "ok": False,
            "authorized": False,
            "event_id": eid,
            "error": "Unauthorized: unassigned shadow event without county scope",
            "reply": "Unauthorized: shadow alert has no assigned extension officer or county scope.",
        }

    if assigned_id and str(officer.get("id") or "") != assigned_id:
        if not event_county or str(officer.get("county") or "").strip().lower() != event_county.lower():
            return {
                "ok": False,
                "authorized": False,
                "event_id": eid,
                "error": "Officer not assigned to this county/event",
                "reply": "Unauthorized: this alert is assigned to a different county extension officer.",
            }
    elif event_county and str(officer.get("county") or "").strip().lower() != event_county.lower():
        return {
            "ok": False,
            "authorized": False,
            "event_id": eid,
            "error": "Officer county mismatch",
            "reply": "Unauthorized: officer county does not match this hive's county.",
        }

    if str(event.get("status") or "") != "pending_officer_review":
        return {
            "ok": True,
            "authorized": True,
            "already_resolved": True,
            "event_id": eid,
            "status": event.get("status"),
            "farmer_dispatched": False,
            "reply": f"ℹ️ Shadow event {eid} was already resolved as '{event.get('status')}'.",
        }

    now_iso = datetime.now(timezone.utc).isoformat()
    hive_label = _clean_hive_name(ev_meta.get("hive_name") or event.get("hive_id"), fallback="Hive")
    ev_type = str(event.get("event_type") or "SWARM_REPRODUCTIVE")

    if action == "SHADOW_FALSE_POS":
        updated = await _update_swarm_ground_truth_event(
            eid,
            {
                "status": "marked_false_positive",
                "officer_assignment_id": officer["id"],
                "resolved_at": now_iso,
            },
        )
        return {
            "ok": True,
            "authorized": True,
            "action": "marked_false_positive",
            "event_id": eid,
            "status": "marked_false_positive",
            "event": updated or event,
            "farmer_dispatched": False,
            "reply": (
                f"📝 Ground truth recorded: *{ev_type}* on *{hive_label}* marked as false positive. "
                "Farmer was NOT alerted."
            ),
        }

    # SHADOW_APPROVE:<event_id> -> mark approved_forwarded and immediately dispatch to farmer
    farmer_id = str(event.get("farmer_id") or "").strip()
    lang = "sw" if str(ev_meta.get("lang") or "en").lower().startswith("sw") else "en"
    farmer_msg = str(ev_meta.get("farmer_message") or "").strip()
    if not farmer_msg:
        if ev_type == "SWARM_REPRODUCTIVE":
            farmer_msg = (
                f"{hive_label} inaonyesha dalili za kugawanyika kwa kundi (verified by officer). Kagua seli za malkia na ongeza super au gawa mzinga."
                if lang == "sw"
                else f"Officer-verified alert for {hive_label}: Reproductive swarming signal confirmed. Inspect queen cells and split or super today."
            )
        else:
            farmer_msg = (
                f"{hive_label} ina hatari ya kuhama kwa msongo (verified by officer). USIGAWE mzinga — kagua siafu, joto na chakula leo."
                if lang == "sw"
                else f"Officer-verified alert for {hive_label}: Absconding/stress risk confirmed. DO NOT split the hive — check ants, shade, and food today."
            )

    farmer_delivery = await _dispatch_watchdog_message(
        farmer_id,
        farmer_msg,
        build_watchdog_buttons(hive_label),
        category="hive_alert",
        metadata={
            "hive_name": hive_label,
            "alert_types": ["swarm_reproductive_alert" if ev_type == "SWARM_REPRODUCTIVE" else "absconding_risk"],
            "allow_swarm_template": True,
            "bypass_shadow_mode": True,
            "shadow_event_id": eid,
            "verified_by_officer_id": officer["id"],
            "lang": lang,
        },
    )
    updated = await _update_swarm_ground_truth_event(
        eid,
        {
            "status": "approved_forwarded",
            "officer_assignment_id": officer["id"],
            "forwarded_to_farmer_at": now_iso,
            "resolved_at": now_iso,
        },
    )
    return {
        "ok": True,
        "authorized": True,
        "action": "approved_forwarded",
        "event_id": eid,
        "status": "approved_forwarded",
        "event": updated or event,
        "farmer_dispatched": bool(farmer_delivery.get("ok")),
        "farmer_delivery": farmer_delivery,
        "reply": (
            f"✅ Approved & forwarded *{ev_type}* alert for *{hive_label}* to the farmer."
        ),
    }


async def _dispatch_watchdog_message(
    user_id: str,
    body: str,
    buttons: List[Dict[str, str]],
    *,
    category: str = "hive_alert",
    metadata: Optional[Dict[str, Any]] = None,
    last_inbound_at: Optional[Any] = None,
) -> Dict[str, Any]:
    meta_dict = dict(metadata or {})
    alert_types = [str(a).lower() for a in (meta_dict.get("alert_types") or ())]
    shadow_suppressed_types: List[str] = [
        str(t).lower() for t in (meta_dict.get("shadow_suppressed_types") or ())
    ]
    if _is_swarm_shadow_mode() and not meta_dict.get("bypass_shadow_mode") and "swarming_risk" in alert_types:
        non_swarm_types = [t for t in alert_types if t != "swarming_risk"]
        if not non_swarm_types:
            logger.info("Watchdog swarming_risk alert held in shadow mode for user=%s", user_id)
            return {
                "ok": True,
                "sent": False,
                "dispatched": False,
                "shadow_mode": True,
                "dry_run": True,
                "status": "shadow_suppressed",
                "reason": "swarm_alert_shadow_mode",
                "alert_types": alert_types,
                "shadow_suppressed_types": list(dict.fromkeys([*shadow_suppressed_types, "swarming_risk"])),
                "formatted_body": body,
                "buttons": buttons,
            }
        # Never mask critical/non-swarm alerts when swarming_risk is co-present in shadow mode.
        logger.info(
            "Watchdog suppressing swarming_risk while dispatching non-swarm alerts=%s for user=%s",
            non_swarm_types,
            user_id,
        )
        alert_types = non_swarm_types
        meta_dict["alert_types"] = non_swarm_types
        shadow_suppressed_types = list(dict.fromkeys([*shadow_suppressed_types, "swarming_risk"]))
        meta_dict["shadow_suppressed_types"] = shadow_suppressed_types

    binding = await _resolve_user_channel(user_id)
    if not binding or not binding.get("address"):
        out_dry: Dict[str, Any] = {
            "ok": True,
            "sent": False,
            "dry_run": True,
            "status": "dry_run",
            "reason": "no_verified_channel",
            "formatted_body": body,
            "buttons": buttons,
        }
        if shadow_suppressed_types:
            out_dry["shadow_suppressed_types"] = shadow_suppressed_types
        return out_dry

    ch = str(binding.get("channel") or "whatsapp").lower()
    address = str(binding["address"])

    if ch == "whatsapp":
        window_closed = False
        if last_inbound_at is not None:
            try:
                try:
                    from api._whatsapp_media_pipeline import is_within_whatsapp_24h_window
                except ImportError:
                    from _whatsapp_media_pipeline import is_within_whatsapp_24h_window  # type: ignore
                win = is_within_whatsapp_24h_window(last_inbound_at)
                window_closed = not bool(win.get("open"))
            except Exception as win_exc:
                logger.warning("24h WhatsApp window check failed: %s", win_exc)

        if window_closed:
            if "swarming_risk" in alert_types and meta_dict.get("allow_swarm_template"):
                template_name = "swarm_reproductive_alert"
            elif "absconding_risk" in alert_types:
                template_name = "abscond_stress_alert"
            else:
                template_name = "hive_critical_alert"
            try:
                from api._whatsapp_ceba import send_whatsapp_template
            except ImportError:
                from _whatsapp_ceba import send_whatsapp_template  # type: ignore
            hive_label = str(meta_dict.get("hive_name") or "Hive")
            alert_label = ", ".join(alert_types) if alert_types else "colony_alert"
            delivery = await send_whatsapp_template(
                address,
                template_name,
                language_code=str(meta_dict.get("lang") or "en"),
                body_params=[hive_label, alert_label, body[:180], "Inspect colony today"],
                quick_reply_buttons=buttons,
            )
            delivery = {**dict(delivery or {}), "template_fallback": True, "template_name": template_name}
        else:
            try:
                from api._whatsapp_ceba import send_whatsapp_interactive_buttons
            except ImportError:
                from _whatsapp_ceba import send_whatsapp_interactive_buttons  # type: ignore
            delivery = await send_whatsapp_interactive_buttons(address, body, buttons)
    else:
        try:
            from api._messaging_channels import send_channel_message
        except ImportError:
            from _messaging_channels import send_channel_message  # type: ignore
        delivery = await send_channel_message(ch, address, body, buttons=buttons)

    try:
        try:
            from api._messaging_channels import insert_channel_message
        except ImportError:
            from _messaging_channels import insert_channel_message  # type: ignore
        await insert_channel_message(
            user_id=user_id,
            channel=ch,
            address=address,
            direction="outbound",
            category=category,
            body=body,
            provider=str(delivery.get("provider") or "dry_run"),
            status=str(delivery.get("status") or "dry_run"),
            provider_message_id=delivery.get("provider_message_id"),
            media_type="template" if delivery.get("template_fallback") else "interactive",
            metadata={"buttons": buttons, **meta_dict},
        )
    except Exception as exc:
        logger.warning("Watchdog insert_channel_message failed: %s", exc)

    out_delivery: Dict[str, Any] = {"channel": ch, "address": address, **dict(delivery or {})}
    if shadow_suppressed_types:
        out_delivery["shadow_suppressed_types"] = shadow_suppressed_types
    return out_delivery


# ---------------------------------------------------------------------------
# 4. Colony & Farm Watchdog Evaluator
# ---------------------------------------------------------------------------


async def evaluate_colony_watchdog(
    user_id: str,
    telemetry: Dict[str, Any],
    *,
    dispatch: bool = False,
    force: bool = False,
    lang: str = "en",
) -> Dict[str, Any]:
    """
    Evaluate colony telemetry + episodic history + weather/forage conflict using
    pure-Python Bayesian log-odds fusion and straight-talking alerts.
    """
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")
    tel = dict(telemetry or {})

    hive_name = _clean_hive_name(
        tel.get("hive_name") or tel.get("hive_code") or tel.get("hive") or tel.get("hive_id"),
        fallback="Primary Hive",
    )
    hive_id = str(tel.get("hive_id") or "").strip() or None
    now_dt = _parse_utc_dt(tel.get("observed_at"), default=datetime.now(timezone.utc)) or datetime.now(timezone.utc)
    now_epoch_s = now_dt.timestamp()
    resolved_lang = "sw" if str(lang or tel.get("lang") or tel.get("language") or "en").strip().lower().startswith("sw") else "en"

    # Grounding: sensors_connected is True ONLY if explicitly True or real hardware metrics supplied
    has_hw_metrics = any(
        tel.get(k) is not None and (not isinstance(tel.get(k), (list, tuple)) or len(tel.get(k)) > 0)
        for k in _HARDWARE_METRIC_KEYS
    )
    sensors_connected = (tel.get("sensors_connected") is True) or has_hw_metrics

    # Load per-hive episodic memory
    episodes = await list_hive_episodes(uid, hive_name=hive_name, limit=100)

    # Check 7-day queen_confirmed_visual suppression & 5-day queen_cells persistence
    queen_confirmed_7d = False
    queen_confirmed_age_days: Optional[float] = None
    active_queen_cells_5d = 0
    queen_cell_decay = 0.0

    if str(tel.get("queen_status") or "").strip().lower() == "queen_confirmed_visual" or tel.get("queen_confirmed_visual") is True:
        queen_confirmed_7d = True
        queen_confirmed_age_days = 0.0

    raw_qc = _to_int(tel.get("queen_cell_count")) or 0
    if raw_qc > 0 or str(tel.get("queen_status") or "").strip().lower() == "queen_cells_spotted":
        active_queen_cells_5d = max(raw_qc, 1)
        queen_cell_decay = 1.0

    unresolved_varroa_episodes: List[Dict[str, Any]] = []
    for ep in episodes:
        ep_type = str(ep.get("episode_type") or "").lower()
        obs_dt = _parse_utc_dt(ep.get("observed_at") or ep.get("created_at"), default=None)
        elapsed_s = (now_dt - obs_dt).total_seconds() if obs_dt else None

        if ep_type == "queen_confirmed_visual" and elapsed_s is not None and 0.0 <= elapsed_s <= QUEEN_CONFIRMED_SUPPRESSION_S:
            queen_confirmed_7d = True
            age_d = round(elapsed_s / SECONDS_PER_DAY, 2)
            if queen_confirmed_age_days is None or age_d < queen_confirmed_age_days:
                queen_confirmed_age_days = age_d

        if ep_type == "queen_cells" and elapsed_s is not None and 0.0 <= elapsed_s <= QUEEN_CELL_SWARM_WINDOW_S:
            ep_metrics = ep.get("metrics_json") if isinstance(ep.get("metrics_json"), dict) else {}
            ep_qc = _to_int(ep_metrics.get("queen_cell_count")) or 1
            active_queen_cells_5d = max(active_queen_cells_5d, ep_qc)
            decay = max(0.50, 1.0 - 0.10 * (elapsed_s / SECONDS_PER_DAY))
            queen_cell_decay = max(queen_cell_decay, decay)

        if (
            ep_type == "varroa_elevated"
            and str(ep.get("followup_status") or "none").lower() not in ("completed", "dismissed")
            and not ep.get("resolved_at")
        ):
            unresolved_varroa_episodes.append(ep)

    # --- 1. Meikle Weight-Drop & ApiSense Brood Thermoregulation ---
    hourly_weights = [w for w in (_to_float(x) for x in (tel.get("hourly_weights_kg") or [])) if w is not None]
    weight_delta_24h = _to_float(tel.get("weight_delta_24h_kg"))
    weight_drop_24h = _to_float(tel.get("weight_drop_24h_kg"))
    delta_60m = _to_float(tel.get("delta_60m_kg"))
    sudden_exodus = bool(tel.get("sudden_exodus"))

    if weight_delta_24h is None and len(hourly_weights) >= 2:
        ma25 = _centered_moving_average_25h_py(hourly_weights)
        ref_idx = max(0, len(ma25) - 25)
        weight_delta_24h = round(hourly_weights[-1] - hourly_weights[ref_idx], 3)

    drop_kg = 0.0
    if weight_drop_24h is not None and weight_drop_24h > 0:
        drop_kg = weight_drop_24h
    elif weight_delta_24h is not None and weight_delta_24h < 0:
        drop_kg = abs(weight_delta_24h)
    elif delta_60m is not None and delta_60m < 0:
        drop_kg = abs(delta_60m)

    weight_drop_hit = (
        (weight_delta_24h is not None and weight_delta_24h <= -0.8)
        or (weight_drop_24h is not None and weight_drop_24h >= 0.8)
        or sudden_exodus
        or (delta_60m is not None and delta_60m <= -0.8)
    )

    hourly_temps = [t for t in (_to_float(x) for x in (tel.get("hourly_brood_temps_c") or [])) if t is not None]
    brood_temp_c = _to_float(tel.get("brood_temp_c"))
    if brood_temp_c is None and hourly_temps:
        brood_temp_c = hourly_temps[-1]
    brood_temp_swing_c = _to_float(tel.get("brood_temp_swing_c"))
    if brood_temp_swing_c is None and len(hourly_temps) >= 2:
        recent_24t = hourly_temps[-24:]
        brood_temp_swing_c = round(max(recent_24t) - min(recent_24t), 3)

    temp_swing_hit = brood_temp_swing_c is not None and brood_temp_swing_c >= 2.5
    chilling_hit = brood_temp_c is not None and brood_temp_c < 32.0
    heat_stress_hit = brood_temp_c is not None and brood_temp_c >= 37.5
    thermal_hit = temp_swing_hit or chilling_hit or heat_stress_hit

    # --- 2. 100-1,000 Hz Acoustics ---
    acoustic_peak_hz = _to_float(tel.get("acoustic_peak_hz"))
    acoustic_event = str(tel.get("acoustic_event") or "").strip().lower()
    prime_swarm_prob = _to_float(tel.get("prime_swarm_500_600hz_prob")) or 0.0
    piping_prob = max(_to_float(tel.get("queen_tooting_prob")) or 0.0, _to_float(tel.get("queen_quacking_prob")) or 0.0)
    queenless_prob = _to_float(tel.get("queenless_roaring_prob")) or 0.0

    swarm_acoustic_hit = (
        (acoustic_peak_hz is not None and 500.0 <= acoustic_peak_hz <= 600.0)
        or acoustic_event in ("swarming", "swarm_prep", "piping", "prime_swarm", "cast_swarm", "tooting", "quacking")
        or prime_swarm_prob >= 0.70
        or piping_prob >= 0.70
    )
    queenless_acoustic_hit = (
        (acoustic_peak_hz is not None and 100.0 <= acoustic_peak_hz <= 250.0)
        or acoustic_event in ("queenless", "roaring", "queenless_roaring")
        or queenless_prob >= 0.70
    )

    # --- 3. Varroa Comb Photo History ---
    varroa_mites = _to_float(tel.get("varroa_mites_per_100"))
    varroa_prob = _to_float(tel.get("varroa_prob")) or 0.0
    varroa_current_hit = (varroa_mites is not None and varroa_mites >= 3.0) or varroa_prob >= 0.80
    varroa_history_hit = len(unresolved_varroa_episodes) > 0

    # --- 4. Weather & Forage Awareness ---
    dry_spell_days = _to_float(tel.get("dry_spell_days"))
    forage_dearth_risk = str(tel.get("forage_dearth_risk") or "").strip().lower()
    rain_mm = _to_float(tel.get("rain_mm") if tel.get("rain_mm") is not None else tel.get("precip_mm"))
    ndvi = _to_float(tel.get("ndvi"))
    planned_harvest_date = str(tel.get("planned_harvest_date") or "").strip() or None
    pollination_contract = str(tel.get("pollination_contract") or "").strip() or None

    dearth_hit = (
        (dry_spell_days is not None and dry_spell_days >= 7.0)
        or forage_dearth_risk == "high"
        or (ndvi is not None and ndvi < 0.30)
    )
    heavy_rain_hit = rain_mm is not None and rain_mm >= 15.0
    weather_forage_hit = dearth_hit or heavy_rain_hit

    # --- Pure-Python Bayesian Log-Odds Fusion Summary ---
    fusion_evidences: List[Tuple[str, float, float, float]] = []
    if weight_drop_hit:
        fusion_evidences.append(("weight", 0.88, 0.90, 1.0))
    if thermal_hit:
        fusion_evidences.append(("thermal", 0.88, 0.90, 1.0))
    if swarm_acoustic_hit:
        fusion_evidences.append(("acoustic_swarm", max(prime_swarm_prob, piping_prob, 0.85), 0.88, 1.1))
    if queenless_acoustic_hit and not queen_confirmed_7d:
        fusion_evidences.append(("acoustic_queenless", max(queenless_prob, 0.84), 0.85, 1.0))
    if active_queen_cells_5d > 0:
        qc_p = 0.72 if active_queen_cells_5d == 1 else (0.86 if active_queen_cells_5d <= 3 else 0.94)
        fusion_evidences.append(("queen_cells_5d", qc_p, max(0.50, queen_cell_decay * 0.90), 0.95))
    if varroa_current_hit:
        fusion_evidences.append(("vision_varroa", max(varroa_prob, 0.88), 0.85, 1.0))

    fusion_summary = _bayesian_log_odds_fuse_py(_EVENT_PRIORS["disturbance_absconding"], fusion_evidences)
    ml_bridge = _try_ml_multimodal_bridge(hive_name=hive_name, now_epoch_s=now_epoch_s, telemetry=tel)

    # --- Assemble Alerts ---
    alerts: List[Dict[str, Any]] = []
    suppressed_queen_confirmed_7d = False
    suppressions: List[Dict[str, Any]] = []

    if weight_drop_hit and thermal_hit:
        shown_drop = drop_kg if drop_kg > 0 else 0.8
        if resolved_lang == "sw":
            msg = (
                f"{hive_name} imepoteza kilo {shown_drop:.1f} usiku kucha na joto la kizazi linayumba. "
                "Kagua siafu na weka kivuli kwenye stendi leo."
            )
        else:
            if heat_stress_hit and brood_temp_c is not None:
                msg = (
                    f"{hive_name} dropped {shown_drop:.1f} kg overnight and brood temp hit {brood_temp_c:.1f}°C. "
                    "Check for ants and shade the stand today."
                )
            elif chilling_hit and brood_temp_c is not None:
                msg = (
                    f"{hive_name} dropped {shown_drop:.1f} kg overnight and brood temp chilled to {brood_temp_c:.1f}°C. "
                    "Check for ants, reduce entrance drafts, and shade/insulate the stand today."
                )
            else:
                msg = (
                    f"{hive_name} dropped {shown_drop:.1f} kg overnight and brood temp is swinging. "
                    "Check for ants and shade the stand today."
                )
        alerts.append(
            {
                "alert_type": "absconding_risk",
                "episode_type": "brood_chilling" if chilling_hit else "absconding_risk",
                "severity": "critical",
                "message": msg,
                "auto_record": True,
                "metrics": {"drop_kg": round(shown_drop, 2), "brood_temp_c": brood_temp_c, "brood_temp_swing_c": brood_temp_swing_c},
            }
        )
    elif chilling_hit and brood_temp_c is not None:
        msg = (
            f"{hive_name} joto la kizazi limeshuka hadi {brood_temp_c:.1f}°C (hatari ya baridi kwa kizazi). Punguza mlango na kagua leo."
            if resolved_lang == "sw"
            else f"{hive_name} brood temp dropped to {brood_temp_c:.1f}°C (brood chilling risk). Narrow the entrance and check brood coverage today."
        )
        alerts.append(
            {
                "alert_type": "brood_chilling",
                "episode_type": "brood_chilling",
                "severity": "high",
                "message": msg,
                "auto_record": True,
                "metrics": {"brood_temp_c": brood_temp_c},
            }
        )
    elif heat_stress_hit and brood_temp_c is not None:
        msg = (
            f"{hive_name} joto la kizazi limepanda hadi {brood_temp_c:.1f}°C. Weka kivuli na maji karibu leo."
            if resolved_lang == "sw"
            else f"{hive_name} brood temp reached {brood_temp_c:.1f}°C (heat stress). Shade the stand and ensure water nearby today."
        )
        alerts.append(
            {
                "alert_type": "absconding_risk",
                "episode_type": "absconding_risk",
                "severity": "high",
                "message": msg,
                "auto_record": True,
                "metrics": {"brood_temp_c": brood_temp_c},
            }
        )
    elif weight_drop_hit:
        shown_drop = drop_kg if drop_kg > 0 else 0.8
        msg = (
            f"{hive_name} imepoteza kilo {shown_drop:.1f} ndani ya saa 24. Kagua wizi wa asali au siafu leo."
            if resolved_lang == "sw"
            else f"{hive_name} dropped {shown_drop:.1f} kg in 24h. Check for robbing, ants, or exodus today."
        )
        alerts.append(
            {
                "alert_type": "weight_drop",
                "episode_type": "weight_drop",
                "severity": "high",
                "message": msg,
                "auto_record": False,
                "metrics": {"drop_kg": round(shown_drop, 2)},
            }
        )

    if swarm_acoustic_hit:
        qc_note_en = f" ({active_queen_cells_5d} queen cell(s) seen within 5 days)" if active_queen_cells_5d > 0 else ""
        qc_note_sw = f" (seli {active_queen_cells_5d} za malkia zilionekana ndani ya siku 5)" if active_queen_cells_5d > 0 else ""
        hz_txt = f" ({acoustic_peak_hz:.0f} Hz)" if acoustic_peak_hz is not None else ""
        msg = (
            f"{hive_name} inaonyesha dalili za sauti ya kugawanyika kwa kundi (swarming){hz_txt}{qc_note_sw}. Kagua seli za malkia na ongeza super au gawa mzinga."
            if resolved_lang == "sw"
            else f"{hive_name} shows swarming acoustic activity{hz_txt}{qc_note_en}. Inspect for queen cells and split or super today."
        )
        alerts.append(
            {
                "alert_type": "swarming_risk",
                "episode_type": "swarming_risk",
                "severity": "high",
                "message": msg,
                "auto_record": True,
                "metrics": {"acoustic_peak_hz": acoustic_peak_hz, "active_queen_cells_5d": active_queen_cells_5d},
            }
        )

    if queenless_acoustic_hit:
        if queen_confirmed_7d:
            suppressed_queen_confirmed_7d = True
            suppressions.append(
                {
                    "alert_type": "queenless_risk",
                    "reason": "queen_confirmed_visual_within_7_days",
                    "queen_confirmed_age_days": queen_confirmed_age_days,
                }
            )
        else:
            hz_txt = f" ({acoustic_peak_hz:.0f} Hz)" if acoustic_peak_hz is not None else ""
            msg = (
                f"{hive_name} inatoa sauti ya ukosefu wa malkia{hz_txt}. Kagua mayai mapya au malkia leo."
                if resolved_lang == "sw"
                else f"{hive_name} is roaring in the queenless band{hz_txt} with no recent visual queen confirmation. Check for eggs or a queen today."
            )
            alerts.append(
                {
                    "alert_type": "queenless_risk",
                    "episode_type": "queenless_risk",
                    "severity": "high",
                    "message": msg,
                    "auto_record": False,
                    "metrics": {"acoustic_peak_hz": acoustic_peak_hz},
                }
            )

    if varroa_current_hit or varroa_history_hit:
        if varroa_current_hit:
            rate_txt = f" ({varroa_mites:.1f} mites/100 bees)" if varroa_mites is not None else ""
            msg = (
                f"{hive_name} ina kiwango cha juu cha kupe wa Varroa{rate_txt}. Thibitisha kwa kipimo cha pombe/sabuni kabla ya matibabu."
                if resolved_lang == "sw"
                else f"{hive_name} flagged elevated Varroa{rate_txt}. Confirm with a 300-bee alcohol/soap wash and plan treatment."
            )
        else:
            msg = (
                f"{hive_name} bado ina historia ya Varroa ya hivi karibuni ambayo haijafungwa. Piga picha ya sega kuthibitisha hali."
                if resolved_lang == "sw"
                else f"{hive_name} has an unresolved elevated Varroa episode on record. Snap a follow-up comb photo to verify colony recovery."
            )
        alerts.append(
            {
                "alert_type": "varroa_elevated",
                "episode_type": "varroa_elevated",
                "severity": "high" if varroa_current_hit else "medium",
                "message": msg,
                "auto_record": bool(varroa_current_hit),
                "clinical_disclosure": CLINICAL_DISCLOSURE,
                "metrics": {"varroa_mites_per_100": varroa_mites, "unresolved_history_count": len(unresolved_varroa_episodes)},
            }
        )

    if weather_forage_hit:
        reasons_en: List[str] = []
        reasons_sw: List[str] = []
        if dry_spell_days is not None and dry_spell_days >= 7.0:
            reasons_en.append(f"{int(dry_spell_days)}-day dry spell")
            reasons_sw.append(f"ukame wa siku {int(dry_spell_days)}")
        if forage_dearth_risk == "high":
            reasons_en.append("high forage dearth risk")
            reasons_sw.append("hatari kubwa ya uhaba wa maua")
        if ndvi is not None and ndvi < 0.30:
            reasons_en.append(f"low vegetation NDVI ({ndvi:.2f})")
            reasons_sw.append(f"NDVI ndogo ({ndvi:.2f})")
        if heavy_rain_hit and rain_mm is not None:
            reasons_en.append(f"heavy rain ({rain_mm:.0f} mm)")
            reasons_sw.append(f"mvua kubwa ({rain_mm:.0f} mm)")

        schedule_en = ""
        schedule_sw = ""
        if planned_harvest_date:
            schedule_en += f" before planned harvest ({planned_harvest_date})"
            schedule_sw += f" kabla ya tarehe ya mavuno ({planned_harvest_date})"
        if pollination_contract:
            schedule_en += f" affecting pollination contract ({pollination_contract})"
            schedule_sw += f" yanayoathiri mkataba wa uchavushaji ({pollination_contract})"

        if resolved_lang == "sw":
            msg = f"Tahadhari ya hali ya hewa/malisho kwa {hive_name}: {', '.join(reasons_sw)}{schedule_sw}. Panga chakula cha ziada au rekebisha ratiba ya mavuno."
        else:
            advice = (
                "Check honey moisture (<18.5%) and postpone extraction until dry."
                if heavy_rain_hit and planned_harvest_date
                else "Provide water/shade or supplemental feeding and review harvest/contract readiness."
            )
            msg = f"Weather/forage alert for {hive_name}: {', '.join(reasons_en)}{schedule_en}. {advice}"

        alerts.append(
            {
                "alert_type": "weather_forage_conflict",
                "episode_type": "weather_forage_conflict",
                "severity": "medium",
                "message": msg,
                "auto_record": False,
                "metrics": {
                    "dry_spell_days": dry_spell_days,
                    "forage_dearth_risk": forage_dearth_risk or None,
                    "rain_mm": rain_mm,
                    "ndvi": ndvi,
                    "planned_harvest_date": planned_harvest_date,
                    "pollination_contract": pollination_contract,
                },
            }
        )

    for al in alerts:
        al["action_playbook"] = build_watchdog_alert_playbook(
            str(al.get("alert_type") or "healthy"),
            hive_name=hive_name,
            severity=str(al.get("severity") or "medium"),
            metrics=al.get("metrics") if isinstance(al.get("metrics"), dict) else None,
            sensors_connected=sensors_connected,
            queen_cell_type=str(tel.get("queen_cell_type") or "").strip() or None,
            suppressed_queen_confirmed_7d=suppressed_queen_confirmed_7d,
            active_queen_cells_5d=active_queen_cells_5d,
        )

    buttons = build_watchdog_buttons(hive_name)
    if not alerts:
        return {
            "ok": True,
            "user_id": uid,
            "hive_name": hive_name,
            "status": "healthy",
            "alerts": [],
            "alert_count": 0,
            "buttons": buttons,
            "dispatched": False,
            "suppressed_cooldown": False,
            "suppressed_quiet_hours": False,
            "suppressed_queen_confirmed_7d": suppressed_queen_confirmed_7d,
            "suppressions": suppressions,
            "active_queen_cells_5d": active_queen_cells_5d,
            "recorded_episodes": [],
            "fusion": fusion_summary,
            "ml_bridge": ml_bridge,
            "sensors_connected": sensors_connected,
            "action_playbook": select_top_watchdog_playbook(
                [],
                hive_name=hive_name,
                sensors_connected=sensors_connected,
                suppressed_queen_confirmed_7d=suppressed_queen_confirmed_7d,
                active_queen_cells_5d=active_queen_cells_5d,
            ),
        }

    # --- Cooldown Check (L1 memory -> L2 Supabase on cache miss) ---
    cooldown_minutes = _to_int(tel.get("cooldown_minutes"))
    cd_min = WATCHDOG_COOLDOWN_MINUTES if cooldown_minutes is None or cooldown_minutes < 0 else cooldown_minutes
    hive_key = hive_name.lower()
    active_alerts: List[Dict[str, Any]] = []
    cooled_down_alerts: List[Dict[str, Any]] = []

    for al in alerts:
        al_type = str(al["alert_type"])
        cd_key = (uid, hive_key, al_type)
        if not force and cd_min > 0:
            last_ts = _MEM_WATCHDOG_COOLDOWNS.get(cd_key)
            if last_ts is not None and (now_epoch_s - last_ts) < (cd_min * 60.0):
                cooled_down_alerts.append(al)
                continue
            if last_ts is None:
                db_cd_until = await _fetch_durable_cooldown_until_epoch(uid, hive_key, al_type)
                if db_cd_until is not None and db_cd_until > now_epoch_s:
                    _MEM_WATCHDOG_COOLDOWNS[cd_key] = db_cd_until - (cd_min * 60.0)
                    _trim_mem_cooldowns()
                    cooled_down_alerts.append(al)
                    continue
        active_alerts.append(al)

    if not active_alerts:
        return {
            "ok": True,
            "user_id": uid,
            "hive_name": hive_name,
            "status": "suppressed_cooldown",
            "alerts": alerts,
            "active_alerts": [],
            "alert_count": len(alerts),
            "buttons": buttons,
            "dispatched": False,
            "suppressed_cooldown": True,
            "suppressed_quiet_hours": False,
            "suppressed_queen_confirmed_7d": suppressed_queen_confirmed_7d,
            "suppressions": suppressions,
            "active_queen_cells_5d": active_queen_cells_5d,
            "recorded_episodes": [],
            "fusion": fusion_summary,
            "ml_bridge": ml_bridge,
            "sensors_connected": sensors_connected,
            "action_playbook": select_top_watchdog_playbook(
                alerts,
                hive_name=hive_name,
                sensors_connected=sensors_connected,
                suppressed_queen_confirmed_7d=suppressed_queen_confirmed_7d,
                active_queen_cells_5d=active_queen_cells_5d,
            ),
        }

    # Auto-record significant episodic memories (cooldowns are written ONLY after actual non-shadow dispatch)
    recorded_episodes: List[Dict[str, Any]] = []
    for al in active_alerts:
        ep_type = str(al.get("episode_type") or "")
        if al.get("auto_record") and ep_type in SIGNIFICANT_AUTO_EPISODE_TYPES:
            try:
                ep = await record_hive_episode(
                    uid,
                    {
                        "hive_id": hive_id,
                        "hive_name": hive_name,
                        "episode_type": ep_type,
                        "severity": al.get("severity", "high"),
                        "summary": al.get("message", ""),
                        "metrics_json": al.get("metrics") or {},
                        "observed_at": now_dt.isoformat(),
                        "source": "watchdog",
                    },
                )
                recorded_episodes.append(ep)
            except Exception as exc:
                logger.warning("Auto-record episode failed: %s", exc)

    # Partition alerts so shadow-mode `swarming_risk` (and shadow-gated `absconding_risk`) never mask non-swarm emergencies
    shadow_suppressed_alerts: List[Dict[str, Any]] = []
    dispatchable_alerts: List[Dict[str, Any]] = []
    abscond_shadow_gated = bool(tel.get("abscond_shadow_mode") or tel.get("shadow_gate_abscond"))
    if _is_swarm_shadow_mode():
        for al in active_alerts:
            al_type = str(al.get("alert_type") or "").lower()
            if al_type == "swarming_risk" or (abscond_shadow_gated and al_type == "absconding_risk"):
                shadow_suppressed_alerts.append(al)
            else:
                dispatchable_alerts.append(al)
    else:
        dispatchable_alerts = list(active_alerts)
    shadow_suppressed_types = [str(a.get("alert_type") or "").lower() for a in shadow_suppressed_alerts]

    if dispatchable_alerts:
        combined_message = "\n\n".join(str(a["message"]) for a in dispatchable_alerts)
        has_critical = any(str(a.get("severity")) == "critical" for a in dispatchable_alerts)
    else:
        combined_message = "\n\n".join(str(a["message"]) for a in active_alerts)
        has_critical = any(str(a.get("severity")) == "critical" for a in active_alerts)

    dispatched = False
    suppressed_quiet_hours = False
    delivery: Optional[Dict[str, Any]] = None
    binding: Optional[Dict[str, Any]] = None
    shadow_events: List[Dict[str, Any]] = []

    if dispatch:
        if shadow_suppressed_alerts:
            county_val = str(tel.get("county") or tel.get("region") or "").strip() or None
            apiary_val = str(tel.get("apiary_id") or "").strip() or None
            hive_uuid_val = str(tel.get("hive_uuid") or "").strip() or None
            fused_p = float(fusion_summary.get("fused_probability") or 0.0)
            for s_al in shadow_suppressed_alerts:
                s_type = str(s_al.get("alert_type") or "").lower()
                is_abscond = s_type == "absconding_risk"
                routed = await route_shadow_mode_swarm_event(
                    farmer_id=uid,
                    hive_id=hive_id or hive_name,
                    hive_name=hive_name,
                    event_type="ABSCOND_STRESS" if is_abscond else "SWARM_REPRODUCTIVE",
                    p_swarm_reproductive=0.0 if is_abscond else fused_p,
                    p_abscond_stress=fused_p if is_abscond else 0.0,
                    p_nominal=max(0.0, round(1.0 - fused_p, 4)),
                    fused_prob=fused_p,
                    county=county_val,
                    apiary_id=apiary_val,
                    hive_uuid=hive_uuid_val,
                    evidence_json=s_al.get("metrics") if isinstance(s_al.get("metrics"), dict) else {},
                    farmer_message=str(s_al.get("message") or ""),
                    lang=resolved_lang,
                )
                shadow_events.append(routed)

        if shadow_suppressed_alerts and not dispatchable_alerts:
            delivery = await _dispatch_watchdog_message(
                uid,
                combined_message,
                buttons,
                category="hive_alert",
                metadata={
                    "hive_name": hive_name,
                    "alert_types": [a["alert_type"] for a in active_alerts],
                    "shadow_suppressed_types": shadow_suppressed_types,
                    "sensors_connected": sensors_connected,
                    "lang": resolved_lang,
                },
            )
            if shadow_events:
                delivery["shadow_events"] = shadow_events
                delivery["officer_notified"] = any(e.get("officer_notified") for e in shadow_events)
            dispatched = False
        else:
            binding = await _resolve_user_channel(uid)
            in_qh = await _is_user_in_quiet_hours(binding, now_dt)
            if not force and not has_critical and in_qh:
                suppressed_quiet_hours = True
            else:
                last_inbound_at = tel.get("last_inbound_at") or (binding.get("last_inbound_at") if isinstance(binding, dict) else None)
                delivery = await _dispatch_watchdog_message(
                    uid,
                    combined_message,
                    buttons,
                    category="hive_alert",
                    metadata={
                        "hive_name": hive_name,
                        "alert_types": [a["alert_type"] for a in dispatchable_alerts],
                        "shadow_suppressed_types": shadow_suppressed_types,
                        "sensors_connected": sensors_connected,
                        "lang": resolved_lang,
                    },
                    last_inbound_at=last_inbound_at,
                )
                if shadow_events and isinstance(delivery, dict):
                    delivery["shadow_events"] = shadow_events
                    delivery["officer_notified"] = any(e.get("officer_notified") for e in shadow_events)
                if delivery.get("shadow_mode"):
                    dispatched = False
                else:
                    dispatched = bool(delivery.get("ok"))

    # Record L1 + L2 durable cooldowns ONLY for actually dispatched (non-shadow, non-failed) alerts
    delivery_failed = isinstance(delivery, dict) and (
        not bool(delivery.get("ok"))
        or (delivery.get("sent") is False and not bool(delivery.get("dry_run")))
    )
    if (
        dispatched
        and not suppressed_quiet_hours
        and not delivery_failed
        and cd_min > 0
        and dispatchable_alerts
    ):
        wa_id_val = (
            str(
                (binding.get("address") if isinstance(binding, dict) else None)
                or tel.get("wa_id")
                or tel.get("phone_e164")
                or "unknown"
            ).strip()
            or "unknown"
        )
        for al in dispatchable_alerts:
            al_type = str(al["alert_type"])
            cd_key = (uid, hive_key, al_type)
            _MEM_WATCHDOG_COOLDOWNS[cd_key] = now_epoch_s
            _trim_mem_cooldowns()
            await _persist_durable_cooldown(
                uid,
                wa_id_val,
                hive_key,
                al_type,
                str(al.get("severity") or "medium"),
                now_dt,
                cd_min,
            )

    status = "suppressed_quiet_hours" if suppressed_quiet_hours else ("dispatched" if dispatched else "alert")
    result_payload: Dict[str, Any] = {
        "ok": True,
        "user_id": uid,
        "hive_name": hive_name,
        "status": status,
        "alerts": active_alerts,
        "cooled_down_alerts": cooled_down_alerts,
        "alert_count": len(active_alerts),
        "message": combined_message,
        "buttons": buttons,
        "dispatched": dispatched,
        "delivery": delivery,
        "suppressed_cooldown": False,
        "suppressed_quiet_hours": suppressed_quiet_hours,
        "suppressed_queen_confirmed_7d": suppressed_queen_confirmed_7d,
        "suppressions": suppressions,
        "active_queen_cells_5d": active_queen_cells_5d,
        "recorded_episodes": recorded_episodes,
        "fusion": fusion_summary,
        "ml_bridge": ml_bridge,
        "sensors_connected": sensors_connected,
        "action_playbook": select_top_watchdog_playbook(
            active_alerts,
            hive_name=hive_name,
            sensors_connected=sensors_connected,
            suppressed_queen_confirmed_7d=suppressed_queen_confirmed_7d,
            active_queen_cells_5d=active_queen_cells_5d,
        ),
    }
    if shadow_suppressed_types:
        result_payload["shadow_suppressed_types"] = shadow_suppressed_types
    if shadow_events:
        result_payload["shadow_events"] = shadow_events
    return result_payload


# ---------------------------------------------------------------------------
# 5. Follow-Up Nudge Sweeper
# ---------------------------------------------------------------------------


async def check_due_episode_followups(
    user_id: Optional[str] = None,
    *,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Find scheduled hive episode follow-ups whose `followup_due_at <= now_utc`, dispatch nudges, and mark `nudged`."""
    now = _parse_utc_dt(now_utc, default=datetime.now(timezone.utc)) or datetime.now(timezone.utc)
    uid_filter = str(user_id or "").strip() or None

    candidates: List[Dict[str, Any]] = []
    if uid_filter:
        candidates = await list_hive_episodes(uid_filter, followup_status="scheduled", limit=200)
    else:
        sb_rows = await _sb_get_rows(
            "ceba_hive_episodes?followup_status=eq.scheduled&order=followup_due_at.asc&limit=200"
        )
        if sb_rows is not None:
            candidates = [dict(r) for r in sb_rows]
        else:
            for uid, rows in _MEM_HIVE_EPISODES.items():
                for r in rows:
                    if str(r.get("followup_status") or "").lower() == "scheduled":
                        candidates.append({**r, "user_id": r.get("user_id") or uid})

    checked = len(candidates)
    nudged = 0
    results: List[Dict[str, Any]] = []

    for ep in candidates:
        due_dt = _parse_utc_dt(ep.get("followup_due_at"), default=None)
        if due_dt is None or due_dt > now:
            continue
        ep_uid = str(ep.get("user_id") or uid_filter or "").strip()
        ep_id = str(ep.get("id") or "").strip()
        hive_name = _clean_hive_name(ep.get("hive_name"), fallback="Primary Hive")
        if not ep_uid or not ep_id:
            continue

        prompt = str(ep.get("followup_prompt") or "").strip() or (
            f"Follow-up check due for {hive_name} ({str(ep.get('episode_type') or 'episode').replace('_', ' ')}). "
            "Inspect or snap a photo to update colony status."
        )
        buttons = build_watchdog_buttons(hive_name)
        delivery = await _dispatch_watchdog_message(
            ep_uid,
            prompt,
            buttons,
            category="hive_alert",
            metadata={"episode_id": ep_id, "hive_name": hive_name, "followup": True},
        )
        updated = await update_hive_episode(ep_uid, ep_id, {"followup_status": "nudged"})
        nudged += 1
        results.append(
            {
                "episode_id": ep_id,
                "user_id": ep_uid,
                "hive_name": hive_name,
                "episode_type": ep.get("episode_type"),
                "followup_status": (updated or {}).get("followup_status", "nudged"),
                "prompt": prompt,
                "buttons": buttons,
                "delivery": delivery,
            }
        )

    return {
        "ok": True,
        "checked": checked,
        "nudged": nudged,
        "results": results,
        "sensors_connected": False,
    }


# ---------------------------------------------------------------------------
# 6. One-Tap Action Handler
# ---------------------------------------------------------------------------


async def _load_recent_readings_and_context(user_id: str, hive_name: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any], bool]:
    """Load real sensor readings if any exist + user context; preserve sensors_connected=False if none."""
    readings: List[Dict[str, Any]] = []
    sb_rows = await _sb_get_rows(
        f"ceba_sensor_readings?user_id=eq.{quote(user_id, safe='')}&order=recorded_at.desc&limit=10"
    )
    if not sb_rows:
        sb_rows = await _sb_get_rows(
            f"sensor_readings?user_id=eq.{quote(user_id, safe='')}&order=recorded_at.desc&limit=10"
        )
    if sb_rows:
        hive_low = hive_name.lower()
        matching = [r for r in sb_rows if str(r.get("hive_name") or r.get("hive_code") or "").strip().lower() == hive_low]
        readings = matching or sb_rows[:5]

    if not readings:
        try:
            try:
                import api._whatsapp_ceba as wa_mod
            except ImportError:
                import _whatsapp_ceba as wa_mod  # type: ignore
            mem_readings = getattr(wa_mod, "_MEM_SENSOR_READINGS", None)
            if isinstance(mem_readings, dict):
                user_rows = mem_readings.get(user_id) or []
                hive_low = hive_name.lower()
                readings = [
                    dict(r)
                    for r in user_rows
                    if not hive_low or str(r.get("hive_name") or r.get("hive_code") or "").strip().lower() in ("", hive_low)
                ][:5]
        except Exception:
            pass

    ctx: Dict[str, Any] = {}
    try:
        try:
            from api._whatsapp_ceba import _load_user_whatsapp_context
        except ImportError:
            from _whatsapp_ceba import _load_user_whatsapp_context  # type: ignore
        ctx = await _load_user_whatsapp_context(user_id)
    except Exception:
        ctx = {}

    sensors_connected = len(readings) > 0
    return readings, ctx, sensors_connected


async def handle_watchdog_button_action(
    user_id: str,
    action_id: str,
    *,
    channel: str = "whatsapp",
) -> Dict[str, Any]:
    """Handle one-tap watchdog actions: wd_full_metrics:<hive>, wd_log_inspection:<hive>, wd_call_officer:<hive>."""
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id is required")

    raw_action = str(action_id or "").strip()
    if not raw_action:
        return {"ok": False, "error": "action_id is required", "sensors_connected": False}

    parts = raw_action.split(":", 1)
    cmd = parts[0].strip().lower()
    hive_name = _clean_hive_name(parts[1] if len(parts) > 1 else "", fallback="Primary Hive")

    if cmd == "wd_full_metrics":
        readings, ctx, sensors_connected = await _load_recent_readings_and_context(uid, hive_name)
        episodes = await list_hive_episodes(uid, hive_name=hive_name, limit=10)
        wx_map = ctx.get("weatherByApiary") if isinstance(ctx.get("weatherByApiary"), dict) else {}
        wx = next(iter(wx_map.values()), {}) if wx_map else {}

        p_hpa = wx.get("pressureHpa") if wx.get("pressureHpa") is not None else wx.get("currentPressureHpa")
        p_atm = wx.get("pressureAtm")
        p_str = ""
        if p_atm is not None:
            p_str = f", pressure {int(p_atm) if p_atm == int(p_atm) else f'{float(p_atm):.2f}'} atm"
            if isinstance(p_hpa, (int, float)) and float(p_hpa) >= 50:
                p_str += f" ({round(float(p_hpa))} hPa MSL)"
        elif p_hpa is not None:
            p_str = f", pressure {p_hpa} hPa" if isinstance(p_hpa, (int, float)) and float(p_hpa) >= 50 else f", pressure {p_hpa}"

        wx_line = (
            f"Weather: {wx.get('outsideTemp', 'N/A')}°C, RH {wx.get('outsideHumidity', 'N/A')}%, wind {wx.get('outsideWind', 'N/A')} km/h{p_str}"
            if wx
            else "Weather: No live apiary weather coordinates configured"
        )
        sensor_line = (
            f"Latest hardware reading: {readings[0]}"
            if sensors_connected and readings
            else "IoT Sensors: Not connected (sensors_connected: false)"
        )
        ep_lines = (
            "; ".join(f"{e.get('episode_type')} ({str(e.get('observed_at') or '')[:10]})" for e in episodes[:3])
            if episodes
            else "No prior hive episodes recorded"
        )
        reply = (
            f"📊 *Full Metrics — {hive_name}*\n"
            f"• {wx_line}\n"
            f"• {sensor_line}\n"
            f"• Episodic History ({len(episodes)}): {ep_lines}"
        )
        return {
            "ok": True,
            "action": "wd_full_metrics",
            "hive_name": hive_name,
            "reply": reply,
            "sensor_readings": readings,
            "episodes": episodes,
            "weather": wx,
            "sensors_connected": sensors_connected,
        }

    if cmd == "wd_log_inspection":
        _, ctx, _ = await _load_recent_readings_and_context(uid, hive_name)
        tool_res: Dict[str, Any] = {}
        try:
            try:
                from api._ceba_agent_tools import execute_agent_tool
            except ImportError:
                from _ceba_agent_tools import execute_agent_tool  # type: ignore
            tool_res = await execute_agent_tool(
                uid,
                "log_inspection",
                {
                    "hive": hive_name,
                    "hive_code": hive_name,
                    "health_status": "needs_review",
                    "notes": f"One-tap Watchdog inspection logged for {hive_name}.",
                },
                channel=channel,
                ctx=ctx,
            )
        except Exception as exc:
            logger.warning("execute_agent_tool(log_inspection) failed: %s", exc)

        if tool_res.get("ok"):
            return {
                "ok": True,
                "action": "wd_log_inspection",
                "hive_name": hive_name,
                "inspection": tool_res.get("result"),
                "reply": tool_res.get("reply") or f"✅ Logged inspection for *{hive_name}*.",
                "sensors_connected": False,
            }

        # Fallback: record inspection_note in per-hive episodic memory when no hive row exists yet
        ep = await record_hive_episode(
            uid,
            {
                "hive_name": hive_name,
                "episode_type": "inspection_note",
                "severity": "low",
                "summary": f"One-tap Watchdog inspection logged for {hive_name}.",
                "source": "watchdog_action",
            },
        )
        return {
            "ok": True,
            "action": "wd_log_inspection",
            "hive_name": hive_name,
            "episode": ep,
            "reply": f"✅ Logged inspection note for *{hive_name}* in your colony timeline (sensors_connected: false).",
            "sensors_connected": False,
        }

    if cmd == "wd_call_officer":
        _, ctx, _ = await _load_recent_readings_and_context(uid, hive_name)
        episodes = await list_hive_episodes(uid, hive_name=hive_name, limit=5)
        ep_summary = "; ".join(f"{e.get('episode_type')}: {e.get('summary')}" for e in episodes[:3])
        ai_summary = f"Watchdog escalation for {hive_name}." + (f" Recent episodes: {ep_summary}" if ep_summary else "")

        try:
            from api._ceba_agent_tools import execute_agent_tool
        except ImportError:
            from _ceba_agent_tools import execute_agent_tool  # type: ignore

        esc_res = await execute_agent_tool(
            uid,
            "escalate_to_agronomist",
            {
                "hive_name": hive_name,
                "hive_code": hive_name,
                "severity": "high",
                "channel": channel,
                "reason": f"Farmer tapped Call Field Officer from Watchdog alert for {hive_name}.",
                "ai_summary": ai_summary[:1800],
            },
            channel=channel,
            ctx=ctx,
        )
        esc_obj = esc_res.get("result") if isinstance(esc_res.get("result"), dict) else {}
        esc_id = esc_obj.get("id") or esc_res.get("escalation_id")
        return {
            "ok": bool(esc_res.get("ok")),
            "action": "wd_call_officer",
            "hive_name": hive_name,
            "escalation_id": esc_id,
            "escalation": esc_obj or None,
            "reply": esc_res.get("reply")
            or f"🆘 Field Officer escalation #{esc_id} created for *{hive_name}*. An agronomist will follow up shortly.",
            "sensors_connected": False,
        }

    return {
        "ok": False,
        "action": cmd,
        "hive_name": hive_name,
        "error": f"Unknown watchdog action: {raw_action}",
        "sensors_connected": False,
    }


# ---------------------------------------------------------------------------
# 7. FastAPI Route Registration
# ---------------------------------------------------------------------------


async def _require_auth(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    try:
        from api._messaging_channels import _require_beeyield_messaging_user
    except ImportError:
        from _messaging_channels import _require_beeyield_messaging_user  # type: ignore
    return await _require_beeyield_messaging_user(request)


def register_watchdog_routes(app: FastAPI) -> None:
    """Register JWT-protected Colony Watchdog & Episodic Memory routes on `app`."""

    @app.post("/api/v1/watchdog/evaluate")
    @app.post("/api/v1/watchdog/evaluate/")
    async def watchdog_evaluate_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_auth(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"watchdog_eval:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        telemetry = body.get("telemetry") if isinstance(body.get("telemetry"), dict) else dict(body)
        dispatch = bool(body.get("dispatch", False))
        force = bool(body.get("force", False))
        lang = str(body.get("lang") or body.get("language") or telemetry.get("lang") or "en").strip().lower()

        result = await evaluate_colony_watchdog(uid, telemetry, dispatch=dispatch, force=force, lang=lang)
        return JSONResponse(content=_json_safe(result), headers=cors)

    @app.get("/api/v1/watchdog/episodes")
    @app.get("/api/v1/watchdog/episodes/")
    async def watchdog_list_episodes_endpoint(
        request: Request,
        hive_name: Optional[str] = None,
        followup_status: Optional[str] = None,
        limit: int = 50,
    ):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_auth(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"watchdog_ep_get:{uid}", max_requests=120, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        rows = await list_hive_episodes(uid, hive_name=hive_name, followup_status=followup_status, limit=limit)
        return JSONResponse(
            content={"episodes": _json_safe(rows), "count": len(rows), "sensors_connected": False},
            headers=cors,
        )

    @app.post("/api/v1/watchdog/episodes")
    @app.post("/api/v1/watchdog/episodes/")
    async def watchdog_create_episode_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_auth(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"watchdog_ep_post:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        try:
            ep = await record_hive_episode(uid, body)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        return JSONResponse(status_code=201, content=_json_safe(ep), headers=cors)

    @app.patch("/api/v1/watchdog/episodes/{episode_id}")
    @app.patch("/api/v1/watchdog/episodes/{episode_id}/")
    async def watchdog_patch_episode_endpoint(episode_id: str, request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_auth(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"watchdog_ep_patch:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        try:
            updated = await update_hive_episode(uid, episode_id, body)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        if not updated:
            return JSONResponse(status_code=404, content={"error": "Episode not found"}, headers=cors)
        return JSONResponse(content=_json_safe(updated), headers=cors)

    @app.post("/api/v1/watchdog/check-followups")
    @app.post("/api/v1/watchdog/check-followups/")
    async def watchdog_check_followups_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_auth(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"watchdog_followups:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        now_override: Optional[datetime] = None
        try:
            raw_bytes = await request.body()
            if raw_bytes:
                body = await request.json()
                if isinstance(body, dict) and body.get("now_utc"):
                    now_override = _parse_utc_dt(body.get("now_utc"), default=None)
        except Exception:
            now_override = None

        report = await check_due_episode_followups(user_id=uid, now_utc=now_override)
        return JSONResponse(content=_json_safe(report), headers=cors)

    @app.post("/api/v1/watchdog/action")
    @app.post("/api/v1/watchdog/action/")
    async def watchdog_action_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_auth(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"watchdog_action:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        action_id = str(body.get("action_id") or body.get("actionId") or "").strip()
        if not action_id:
            return JSONResponse(status_code=400, content={"error": "action_id is required"}, headers=cors)
        channel = str(body.get("channel") or "whatsapp").strip().lower() or "whatsapp"

        res = await handle_watchdog_button_action(uid, action_id, channel=channel)
        if not res.get("ok"):
            return JSONResponse(status_code=400, content=_json_safe(res), headers=cors)
        return JSONResponse(content=_json_safe(res), headers=cors)
