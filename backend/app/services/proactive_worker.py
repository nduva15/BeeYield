"""
Proactive WhatsApp Alert Dispatcher (`ProactiveWorker`) for BeeYield.

Implements R2:
  - Consumes `FusionDecision` / `multimodal_fusion.py` events and scheduled digest jobs.
  - Deterministic severity mapping to `wa_alert_cooldowns` severities:
      CRITICAL (4h cooldown, bypasses quiet hours), HIGH, ADVISORY, MEDIUM, LOW (12h cooldown).
  - East Africa quiet hours (21:00-05:00 EAT / UTC+3): defers non-critical alerts to the
    06:30 EAT morning digest while dispatching CRITICAL alerts immediately.
  - 24-hour customer service window routing via `wa_farmer_sessions`:
      open window -> `send_interactive_buttons` (24h interactive reply buttons)
      closed/expired window -> `send_utility_template` (`ceba_hive_critical_alert` / `ceba_daily_apiary_brief`)
"""

from __future__ import annotations

import copy
from dataclasses import is_dataclass
from datetime import datetime, timedelta, timezone
import logging
import math
import re
from typing import Any, Awaitable, Callable, Dict, List, Optional, Sequence, Tuple, Union

logger = logging.getLogger("beeyield.proactive_worker")

EAT_TZ = timezone(timedelta(hours=3))
CRITICAL_COOLDOWN_SECONDS = 4 * 3600
NON_CRITICAL_COOLDOWN_SECONDS = 12 * 3600
SESSION_WINDOW_DELTA = timedelta(hours=24)

_SEVERITY_MAP = {
    "critical_sms": "CRITICAL",
    "critical": "CRITICAL",
    "urgent_sms": "HIGH",
    "urgent": "HIGH",
    "high": "HIGH",
    "advisory": "ADVISORY",
    "watch_list": "MEDIUM",
    "medium": "MEDIUM",
    "active_learning_queue": "LOW",
    "active_learning": "LOW",
    "low": "LOW",
    "none": None,
    "healthy": None,
}

_SEVERITY_RANK = {
    "CRITICAL": 5,
    "HIGH": 4,
    "ADVISORY": 3,
    "MEDIUM": 2,
    "LOW": 1,
}

_DUAL_TRACK_TIER_MAP: Dict[str, Optional[str]] = {
    "none": None,
    "watch": "MEDIUM",
    "prepare": "HIGH",
    "imminent": "CRITICAL",
}

_SHADOW_VERDICT_RE = re.compile(
    r"^\s*(SHADOW_APPROVE|SHADOW_FALSE_POS)\s*:\s*([A-Za-z0-9._-]+)\s*$",
    re.IGNORECASE,
)


def parse_shadow_verdict_token(raw_token: Optional[str]) -> Optional[Tuple[str, str]]:
    """Parse `SHADOW_APPROVE:<event_id>` or `SHADOW_FALSE_POS:<event_id>` callbacks."""
    if not isinstance(raw_token, str):
        return None
    match = _SHADOW_VERDICT_RE.match(raw_token)
    if not match:
        return None
    prefix = match.group(1).upper()
    event_id = match.group(2).strip()
    if not event_id:
        return None
    verdict = "approve" if prefix == "SHADOW_APPROVE" else "false_positive"
    return verdict, event_id


def _ensure_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_datetime(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return _ensure_utc(value)
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        try:
            return _ensure_utc(datetime.fromisoformat(raw))
        except ValueError:
            return None
    return None


def classify_alert_severity(raw_severity: Any) -> Optional[str]:
    """
    Deterministically map `AlertSeverity` enum values or strings to
    `('CRITICAL', 'HIGH', 'ADVISORY', 'MEDIUM', 'LOW')`, or `None` for non-alerts.
    """
    if raw_severity is None:
        return None
    val = getattr(raw_severity, "value", raw_severity)
    key = str(val).strip().lower()
    if key.startswith("alertseverity."):
        key = key.split(".", 1)[1]
    if key in _SEVERITY_MAP:
        return _SEVERITY_MAP[key]
    return "ADVISORY"


def cooldown_seconds_for_severity(canonical_severity: str) -> int:
    return CRITICAL_COOLDOWN_SECONDS if canonical_severity == "CRITICAL" else NON_CRITICAL_COOLDOWN_SECONDS


def is_quiet_hours_eat(now_utc: Optional[datetime] = None) -> bool:
    """Return True during East Africa quiet hours (21:00 to 05:00 EAT)."""
    local_eat = _ensure_utc(now_utc).astimezone(EAT_TZ)
    return local_eat.hour >= 21 or local_eat.hour < 5


def next_06_30_eat_utc(now_utc: Optional[datetime] = None) -> datetime:
    """
    Compute the target 06:30 EAT timestamp in UTC:
      - 00:00 <= local_eat < 05:00 -> same-day 06:30 EAT
      - local_eat >= 21:00 -> next-day (+1 day) 06:30 EAT
      - otherwise -> next upcoming 06:30 EAT
    """
    local_eat = _ensure_utc(now_utc).astimezone(EAT_TZ)
    target_date = local_eat.date()
    if local_eat.hour >= 21:
        target_date = target_date + timedelta(days=1)
    elif local_eat.hour >= 5 and (local_eat.hour, local_eat.minute) >= (6, 30):
        target_date = target_date + timedelta(days=1)
    target_eat = datetime(
        target_date.year,
        target_date.month,
        target_date.day,
        6,
        30,
        0,
        tzinfo=EAT_TZ,
    )
    return target_eat.astimezone(timezone.utc)


def is_24h_window_open(session: Optional[Dict[str, Any]], now_utc: Optional[datetime] = None) -> bool:
    """Open iff `last_inbound_at` is within [now - 24h, now] and before `window_expires_at`."""
    if not isinstance(session, dict):
        return False
    now = _ensure_utc(now_utc)
    last_inbound = _parse_datetime(session.get("last_inbound_at"))
    if last_inbound is None:
        return False
    elapsed = now - last_inbound
    if elapsed < timedelta(0) or elapsed >= SESSION_WINDOW_DELTA:
        return False
    expires_at = _parse_datetime(session.get("window_expires_at"))
    if expires_at is not None and now >= expires_at:
        return False
    return True


def _sanitize_factual_text(text: Any, fallback: str, max_len: int = 180) -> str:
    cleaned = str(text or "").replace("!", ".").strip()
    if not cleaned:
        cleaned = fallback
    return cleaned[:max_len]


def _finite_float(value: Any) -> Optional[float]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        fval = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return fval if math.isfinite(fval) else None


def _format_evidence_summary(evidence: Any, fused_prob: Any) -> str:
    parts: List[str] = []
    prob_val = _finite_float(fused_prob)
    if prob_val is not None:
        parts.append(f"confidence {round(prob_val * 100)} pct")
    if isinstance(evidence, dict):
        for key in ("summary", "detail", "reason", "primary_signal"):
            if evidence.get(key):
                parts.append(str(evidence[key]))
                break
        if len(parts) <= 1:
            numeric_bits = []
            for k, v in list(evidence.items())[:2]:
                if isinstance(v, (int, float, str)) and not isinstance(v, bool):
                    numeric_bits.append(f"{k}={v}")
            if numeric_bits:
                parts.append(", ".join(numeric_bits))
    summary = "; ".join(parts) if parts else "sensor corroboration active"
    return _sanitize_factual_text(summary, "sensor corroboration active", max_len=140)


def _normalize_dual_track_token(raw: Any, prefix: str, default: str) -> str:
    val = getattr(raw, "value", raw)
    text_val = str(val if val is not None else default).strip()
    if text_val.lower().startswith(prefix):
        text_val = text_val.split(".", 1)[1].strip()
    return (text_val or default).upper()


def _is_dual_track_object(event: Any) -> bool:
    if isinstance(event, dict):
        return False
    if callable(getattr(event, "to_contract_dict", None)):
        return True
    return hasattr(event, "track") and hasattr(event, "tier") and hasattr(event, "shadow_mode")


def _normalize_fusion_event(event: Any) -> Dict[str, Any]:
    if _is_dual_track_object(event) or (
        isinstance(event, dict) and "track" in event and "tier" in event
    ):
        if isinstance(event, dict):
            contract_payload = copy.deepcopy(event)
        elif callable(getattr(event, "to_contract_dict", None)):
            contract_payload = copy.deepcopy(event.to_contract_dict())
        else:
            p_swarm_attr = getattr(event, "p_swarm_reproductive", None)
            p_abscond_attr = getattr(event, "p_abscond_stress", None)
            posteriors_attr = getattr(event, "posteriors", None)
            if not isinstance(posteriors_attr, dict):
                posteriors_attr = {
                    "p_swarm_reproductive": p_swarm_attr,
                    "p_abscond_stress": p_abscond_attr,
                }
            contract_payload = {
                "event_id": getattr(event, "event_id", None),
                "timestamp_utc": getattr(event, "timestamp_utc", None),
                "farmer_id": getattr(event, "farmer_id", None),
                "hive_id": getattr(event, "hive_id", ""),
                "track": getattr(event, "track", "NORMAL"),
                "tier": getattr(event, "tier", "NONE"),
                "shadow_mode": bool(getattr(event, "shadow_mode", False)),
                "posteriors": copy.deepcopy(posteriors_attr),
                "evidence": copy.deepcopy(dict(getattr(event, "evidence", {}) or {})),
                "llr_breakdown": copy.deepcopy(dict(getattr(event, "llr_breakdown", {}) or {})),
                "recommended_action_en": getattr(event, "recommended_action_en", None),
                "recommended_action_sw": getattr(event, "recommended_action_sw", None),
            }

        track = _normalize_dual_track_token(contract_payload.get("track"), "risktrack.", "NORMAL")
        tier = _normalize_dual_track_token(contract_payload.get("tier"), "alerttier.", "NONE")
        contract_payload["track"] = track
        contract_payload["tier"] = tier
        shadow_mode = bool(contract_payload.get("shadow_mode", False))
        contract_payload["shadow_mode"] = shadow_mode

        posteriors = (
            contract_payload.get("posteriors")
            if isinstance(contract_payload.get("posteriors"), dict)
            else {}
        )
        p_swarm_f = _finite_float(posteriors.get("p_swarm_reproductive"))
        p_abscond_f = _finite_float(posteriors.get("p_abscond_stress"))
        if track == "SWARM_REPRODUCTIVE" and p_swarm_f is not None:
            fused_probability: Optional[float] = p_swarm_f
        elif track == "ABSCOND_STRESS" and p_abscond_f is not None:
            fused_probability = p_abscond_f
        elif p_swarm_f is not None or p_abscond_f is not None:
            fused_probability = max(
                p_swarm_f if p_swarm_f is not None else 0.0,
                p_abscond_f if p_abscond_f is not None else 0.0,
            )
        else:
            fused_probability = None

        mapped_severity = _DUAL_TRACK_TIER_MAP.get(tier.lower(), "ADVISORY")
        severity_val = "NONE" if mapped_severity is None else mapped_severity
        action_en = contract_payload.get("recommended_action_en")
        action_sw = contract_payload.get("recommended_action_sw")
        hive_id = str(contract_payload.get("hive_id") or "")
        evidence = (
            copy.deepcopy(contract_payload.get("evidence"))
            if isinstance(contract_payload.get("evidence"), dict)
            else {}
        )
        return {
            "is_dual_track": True,
            "contract_payload": contract_payload,
            "event_id": contract_payload.get("event_id"),
            "track": track,
            "tier": tier,
            "shadow_mode": shadow_mode,
            "p_swarm_reproductive": p_swarm_f,
            "p_abscond_stress": p_abscond_f,
            "hive_id": hive_id,
            "hive_name": str(
                contract_payload.get("hive_name")
                or contract_payload.get("hive_code")
                or hive_id
            ),
            "status": track.lower(),
            "severity": severity_val,
            "fused_probability": fused_probability,
            "recommended_action_en": action_en,
            "recommended_action_sw": action_sw,
            "recommended_action": action_en or contract_payload.get("recommended_action"),
            "evidence": evidence,
            "wa_id": contract_payload.get("wa_id"),
            "farmer_id": contract_payload.get("farmer_id"),
            "preferred_language": contract_payload.get("preferred_language"),
            "county": contract_payload.get("county") or evidence.get("county"),
            "hive_uuid": contract_payload.get("hive_uuid"),
            "apiary_id": contract_payload.get("apiary_id"),
            "occurrence_count": contract_payload.get("occurrence_count", 1),
        }

    if is_dataclass(event):
        status_val = getattr(event, "status", "alert")
        severity_val = getattr(event, "severity", None)
        return {
            "is_dual_track": False,
            "hive_id": str(getattr(event, "hive_id", "") or ""),
            "hive_name": str(getattr(event, "hive_id", "") or ""),
            "status": str(getattr(status_val, "value", status_val) or "alert"),
            "severity": getattr(severity_val, "value", severity_val),
            "fused_probability": _finite_float(getattr(event, "fused_probability", None)),
            "recommended_action": getattr(event, "recommended_action", None),
            "evidence": dict(getattr(event, "evidence", {}) or {}),
            "timestamp_s": getattr(event, "timestamp_s", None),
        }
    if isinstance(event, dict):
        status_val = event.get("status") or event.get("alert_type") or "alert"
        severity_val = event.get("severity")
        hive_id = str(event.get("hive_id") or "")
        return {
            "is_dual_track": False,
            "hive_id": hive_id,
            "hive_name": str(event.get("hive_name") or event.get("hive_code") or hive_id),
            "status": str(getattr(status_val, "value", status_val) or "alert"),
            "severity": getattr(severity_val, "value", severity_val),
            "fused_probability": _finite_float(event.get("fused_probability")),
            "recommended_action": event.get("recommended_action"),
            "evidence": dict(event.get("evidence") or {}) if isinstance(event.get("evidence"), dict) else {},
            "wa_id": event.get("wa_id"),
            "farmer_id": event.get("farmer_id"),
            "preferred_language": event.get("preferred_language"),
            "occurrence_count": event.get("occurrence_count", 1),
        }
    raise TypeError("event must be a FusionDecision, FusionEvent, or dict")


async def _default_hive_owner_resolver(hive_id: str) -> Tuple[Optional[str], Optional[str]]:
    clean_hive_id = (hive_id or "").strip()
    if not clean_hive_id:
        return None, None
    try:
        from app.core.config import settings
        from app.db.supabase_db import db_select

        service_token = settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_KEY or None
        rows = await db_select(
            "hives",
            columns="farmer_id,user_id",
            filters={"id": clean_hive_id},
            limit=1,
            token=service_token,
        )
        if isinstance(rows, list) and rows:
            row = rows[0] if isinstance(rows[0], dict) else {}
            fid = str(row["farmer_id"]) if row.get("farmer_id") else None
            uid = str(row["user_id"]) if row.get("user_id") else None
            return fid, uid
    except Exception as exc:
        logger.warning("Default hive_owner_resolver failed for hive_id=%s: %s", clean_hive_id, type(exc).__name__)
    return None, None


async def _default_hive_farmer_resolver(hive_id: str) -> Optional[str]:
    fid, uid = await _default_hive_owner_resolver(hive_id)
    return fid or uid


class ProactiveWorker:
    """Dispatches fusion alerts and daily digests across WhatsApp 24h windows and Meta Utility Templates."""

    def __init__(
        self,
        *,
        repo: Optional[Any] = None,
        client: Optional[Any] = None,
        hive_farmer_resolver: Optional[Callable[[str], Awaitable[Optional[str]]]] = None,
        recipe_repo: Optional[Any] = None,
        fusion_engine: Optional[Any] = None,
    ) -> None:
        if repo is None:
            from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository

            repo = WhatsAppV27Repository()
        if client is None:
            from app.services.whatsapp_client import WhatsAppClient

            client = WhatsAppClient()

        self.repo = repo
        self.client = client
        self._custom_hive_farmer_resolver = hive_farmer_resolver
        self._hive_farmer_resolver = hive_farmer_resolver or _default_hive_farmer_resolver
        self.recipe_repo = recipe_repo
        self.fusion_engine = fusion_engine

    @staticmethod
    def _unpack_owner(resolved: Any) -> Tuple[Optional[str], Optional[str]]:
        if isinstance(resolved, tuple):
            fid = str(resolved[0]) if len(resolved) > 0 and resolved[0] else None
            uid = str(resolved[1]) if len(resolved) > 1 and resolved[1] else None
            return fid, uid
        if resolved:
            return str(resolved), None
        return None, None

    @staticmethod
    def _session_matches_owner(
        session: Dict[str, Any],
        owner_fid: Optional[str],
        owner_uid: Optional[str],
    ) -> bool:
        sess_fid = str(session.get("farmer_id") or "")
        sess_uid = str(session.get("user_id") or "")
        if owner_fid is not None:
            return sess_fid == owner_fid
        if owner_uid is not None:
            return bool(sess_uid and sess_uid == owner_uid)
        return True

    async def _resolve_session_with_owner_check(
        self,
        *,
        hive_id: str,
        wa_id: Optional[str] = None,
        farmer_id: Optional[str] = None,
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
        session = await self._resolve_verified_session(
            hive_id=hive_id,
            wa_id=wa_id,
            farmer_id=farmer_id,
        )
        if session is None:
            return None, "no_verified_session"

        if self._custom_hive_farmer_resolver is not None and hive_id and (wa_id or farmer_id):
            resolved = await self._custom_hive_farmer_resolver(hive_id)
            owner_fid, owner_uid = self._unpack_owner(resolved)
            if (owner_fid is not None or owner_uid is not None) and not self._session_matches_owner(
                session, owner_fid, owner_uid
            ):
                return None, "tenant_mismatch"

        return session, None

    async def _resolve_verified_session(
        self,
        *,
        hive_id: str,
        wa_id: Optional[str] = None,
        farmer_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        session: Optional[Dict[str, Any]] = None
        if wa_id:
            clean_wa = str(wa_id).strip().lstrip("+").replace(" ", "").replace("-", "")
            if clean_wa:
                session = await self.repo.get_session_by_wa_id(clean_wa)
        elif farmer_id:
            session = await self.repo.get_verified_session_by_farmer_id(str(farmer_id))
        elif hive_id:
            if self._custom_hive_farmer_resolver is not None:
                resolved = await self._custom_hive_farmer_resolver(hive_id)
                if isinstance(resolved, tuple):
                    fid, uid = resolved
                    if fid:
                        session = await self.repo.get_verified_session_by_farmer_id(str(fid))
                    if session is None and uid:
                        session = await self.repo.get_verified_session_by_user_id(str(uid))
                elif resolved:
                    session = await self.repo.get_verified_session_by_farmer_id(str(resolved))
            else:
                fid, uid = await _default_hive_owner_resolver(hive_id)
                if fid:
                    session = await self.repo.get_verified_session_by_farmer_id(str(fid))
                if session is None and uid:
                    session = await self.repo.get_verified_session_by_user_id(str(uid))

        if not isinstance(session, dict) or not session.get("verified"):
            return None
        return session

    def _template_lang(self, session: Dict[str, Any], preferred_language: Optional[str]) -> str:
        raw = str(preferred_language or session.get("preferred_language") or "en").strip().lower()
        return "sw" if raw == "sw" else "en"

    def _interactive_buttons_for_alert(self, lang: str) -> List[Dict[str, str]]:
        if lang == "sw":
            return [
                {"id": "ALERT_ACK_INSPECT", "title": "Nakagua Sasa"},
                {"id": "ALERT_CONFIRM_1", "title": "Thibitisha 1/Kweli"},
                {"id": "ALERT_ESCALATE", "title": "Mtaalamu Wa Mzinga"},
            ]
        return [
            {"id": "ALERT_ACK_INSPECT", "title": "Inspecting Now"},
            {"id": "ALERT_CONFIRM_1", "title": "Confirm Finding"},
            {"id": "ALERT_ESCALATE", "title": "Field Officer"},
        ]

    async def _dispatch_alert_payload(
        self,
        *,
        session: Dict[str, Any],
        hive_id: str,
        hive_name: str,
        alert_type: str,
        canonical_severity: str,
        evidence_summary: str,
        recommended_action: str,
        preferred_language: Optional[str],
        now: datetime,
        occurrence_count: int = 1,
        cooldown_seconds: Optional[int] = None,
    ) -> Dict[str, Any]:
        wa_id = str(session["wa_id"])
        farmer_id = str(session["farmer_id"])
        user_id = str(session["user_id"]) if session.get("user_id") else None
        lang = self._template_lang(session, preferred_language)

        hive_label = _sanitize_factual_text(hive_name or hive_id, "Hive", max_len=48)
        alert_label = _sanitize_factual_text(alert_type.replace("_", " "), "colony alert", max_len=48)
        summary_text = _sanitize_factual_text(evidence_summary, "sensor corroboration active", max_len=140)
        if occurrence_count > 1:
            summary_text = _sanitize_factual_text(
                f"{summary_text}; {occurrence_count} events", summary_text, max_len=140
            )
        action_text = _sanitize_factual_text(
            recommended_action, "Inspect brood frames and confirm status", max_len=140
        )

        if is_24h_window_open(session, now):
            if lang == "sw":
                body_text = (
                    f"Taarifa ya BeeYield ({canonical_severity}) kwa {hive_label}: "
                    f"{alert_label} ({summary_text}). Hatua: {action_text}."
                )
            else:
                body_text = (
                    f"BeeYield Alert ({canonical_severity}) for {hive_label}: "
                    f"{alert_label} ({summary_text}). Action: {action_text}."
                )
            provider_result = await self.client.send_interactive_buttons(
                to_wa_id=wa_id,
                body_text=body_text[:1024],
                buttons=self._interactive_buttons_for_alert(lang),
            )
            delivery_mode = "interactive_24h"
        else:
            provider_result = await self.client.send_utility_template(
                to_wa_id=wa_id,
                template_name="ceba_hive_critical_alert",
                language_code=lang,
                body_params=[hive_label, alert_label, summary_text, action_text],
            )
            delivery_mode = "utility_template"

        if isinstance(provider_result, dict) and provider_result.get("ok") is False:
            return {
                "status": "send_failed",
                "delivery_mode": delivery_mode,
                "severity": canonical_severity,
                "hive_id": hive_id,
                "alert_type": alert_type,
                "wa_id": wa_id,
                "farmer_id": farmer_id,
                "provider_result": provider_result,
            }

        cooldown_s = (
            max(0, int(cooldown_seconds))
            if cooldown_seconds is not None
            else cooldown_seconds_for_severity(canonical_severity)
        )
        await self.repo.record_alert_sent(
            farmer_id=farmer_id,
            user_id=user_id,
            wa_id=wa_id,
            hive_id=hive_id,
            alert_type=alert_type,
            severity=canonical_severity,
            cooldown_seconds=cooldown_s,
            now_utc=now,
        )
        return {
            "status": "dispatched",
            "delivery_mode": delivery_mode,
            "severity": canonical_severity,
            "cooldown_seconds": cooldown_s,
            "hive_id": hive_id,
            "alert_type": alert_type,
            "wa_id": wa_id,
            "farmer_id": farmer_id,
            "provider_result": provider_result,
        }

    async def _resolve_farmer_id_for_recipes(
        self,
        *,
        hive_id: str,
        wa_id: Optional[str],
        farmer_id: Optional[str],
    ) -> Optional[str]:
        session, resolution_err = await self._resolve_session_with_owner_check(
            hive_id=hive_id,
            wa_id=wa_id,
            farmer_id=farmer_id,
        )
        if resolution_err == "tenant_mismatch":
            return None
        if session is not None and session.get("farmer_id"):
            return str(session["farmer_id"])
        if self._custom_hive_farmer_resolver is not None and hive_id:
            resolved = await self._custom_hive_farmer_resolver(hive_id)
            owner_fid, owner_uid = self._unpack_owner(resolved)
            owner = owner_fid or owner_uid
            if owner is not None:
                if farmer_id and str(farmer_id) != owner:
                    return None
                return owner
        if farmer_id:
            return str(farmer_id)
        if hive_id:
            owner_fid, owner_uid = await _default_hive_owner_resolver(hive_id)
            return owner_fid or owner_uid
        return None

    async def _evaluate_and_dispatch_recipes(
        self,
        *,
        event: Any,
        hive_id: str,
        wa_id: Optional[str],
        farmer_id: Optional[str],
        preferred_language: Optional[str],
        now: datetime,
        resolved_farmer_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        if self.recipe_repo is None:
            return []
        eff_farmer_id = resolved_farmer_id or await self._resolve_farmer_id_for_recipes(
            hive_id=hive_id,
            wa_id=wa_id,
            farmer_id=farmer_id,
        )
        if not eff_farmer_id or not hive_id:
            return []

        from app.services.ceba_recipes_engine import (
            build_telemetry_context_from_fusion,
            evaluate_farmer_recipes,
        )

        telemetry_context = build_telemetry_context_from_fusion(event)
        alerts = await evaluate_farmer_recipes(
            farmer_id=eff_farmer_id,
            hive_id=hive_id,
            telemetry_context=telemetry_context,
            repo=self.recipe_repo,
            now_utc=now,
        )
        dispatched: List[Dict[str, Any]] = []
        for alert in alerts:
            res = await self.dispatch_hive_alert(
                alert,
                wa_id=wa_id,
                farmer_id=eff_farmer_id,
                preferred_language=preferred_language,
                now_utc=now,
            )
            dispatched.append(res)
        return dispatched

    async def dispatch_hive_alert(
        self,
        alert: Union[Any, Dict[str, Any]],
        *,
        wa_id: Optional[str] = None,
        farmer_id: Optional[str] = None,
        preferred_language: Optional[str] = None,
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Dispatch a `RecipeAlert` (or compatible dict) with per-recipe cooldown & quiet hours."""
        now = _ensure_utc(now_utc)
        if isinstance(alert, dict):
            recipe_id = str(alert.get("recipe_id") or "")
            recipe_name = str(alert.get("recipe_name") or "CEBA Recipe")
            pack_code = alert.get("pack_code")
            alert_farmer_id = str(alert.get("farmer_id") or "") or None
            hive_id = str(alert.get("hive_id") or "")
            alert_type = str(
                alert.get("alert_type")
                or f"recipe:{str(pack_code or recipe_id or 'alert').lower()}"
            )
            raw_severity = alert.get("severity")
            evidence_summary = str(
                alert.get("evidence_summary") or "recipe condition matched"
            )
            action_en = str(
                alert.get("recommended_action_en")
                or alert.get("recommended_action")
                or "Inspect hive conditions."
            )
            action_sw = str(alert.get("recommended_action_sw") or action_en)
            cooldown_minutes = max(
                0,
                int(
                    alert["cooldown_minutes"]
                    if alert.get("cooldown_minutes") is not None
                    else 360
                ),
            )
            trigger_id = str(alert["trigger_id"]) if alert.get("trigger_id") else None
        else:
            recipe_id = str(getattr(alert, "recipe_id", "") or "")
            recipe_name = str(getattr(alert, "recipe_name", "") or "CEBA Recipe")
            pack_code = getattr(alert, "pack_code", None)
            alert_farmer_id = str(getattr(alert, "farmer_id", "") or "") or None
            hive_id = str(getattr(alert, "hive_id", "") or "")
            alert_type = str(
                getattr(alert, "alert_type", None)
                or f"recipe:{str(pack_code or recipe_id or 'alert').lower()}"
            )
            raw_severity = getattr(alert, "severity", None)
            evidence_summary = str(
                getattr(alert, "evidence_summary", None) or "recipe condition matched"
            )
            action_en = str(
                getattr(alert, "recommended_action_en", None)
                or "Inspect hive conditions."
            )
            action_sw = str(getattr(alert, "recommended_action_sw", None) or action_en)
            raw_cd = getattr(alert, "cooldown_minutes", None)
            cooldown_minutes = max(0, int(raw_cd if raw_cd is not None else 360))
            raw_tid = getattr(alert, "trigger_id", None)
            trigger_id = str(raw_tid) if raw_tid else None

        canonical_severity = classify_alert_severity(raw_severity) or "ADVISORY"
        eff_farmer_id = farmer_id or alert_farmer_id

        session, resolution_err = await self._resolve_session_with_owner_check(
            hive_id=hive_id,
            wa_id=wa_id,
            farmer_id=eff_farmer_id,
        )
        if session is None:
            status = resolution_err or "no_verified_session"
            if trigger_id and self.recipe_repo is not None:
                await self.recipe_repo.update_trigger_dispatch(
                    trigger_id,
                    dispatched=False,
                    dispatch_status=status,
                    clear_cooldown=True,
                )
            return {
                "status": status,
                "hive_id": hive_id,
                "alert_type": alert_type,
                "recipe_id": recipe_id,
            }

        resolved_farmer_id = str(session["farmer_id"])
        resolved_user_id = str(session["user_id"]) if session.get("user_id") else None
        resolved_wa_id = str(session["wa_id"])
        lang = self._template_lang(session, preferred_language)

        in_cooldown = await self.repo.is_in_cooldown(
            farmer_id=resolved_farmer_id,
            hive_id=hive_id,
            alert_type=alert_type,
            now_utc=now,
        )
        if in_cooldown:
            if trigger_id and self.recipe_repo is not None:
                await self.recipe_repo.update_trigger_dispatch(
                    trigger_id,
                    dispatched=False,
                    dispatch_status="suppressed_cooldown",
                )
            return {
                "status": "suppressed_cooldown",
                "hive_id": hive_id,
                "alert_type": alert_type,
                "severity": canonical_severity,
                "recipe_id": recipe_id,
            }

        recommended_action = _sanitize_factual_text(
            action_sw if (lang == "sw" and action_sw) else action_en,
            "Inspect brood frames and confirm status",
        )

        if canonical_severity != "CRITICAL" and is_quiet_hours_eat(now):
            deferred_until = next_06_30_eat_utc(now)
            deferred_payload = {
                "hive_id": hive_id,
                "hive_name": hive_id,
                "alert_type": alert_type,
                "severity": canonical_severity,
                "evidence_summary": evidence_summary,
                "recommended_action": recommended_action,
                "preferred_language": lang,
                "recipe_id": recipe_id,
                "recipe_name": recipe_name,
            }
            await self.repo.enqueue_deferred_alert(
                farmer_id=resolved_farmer_id,
                user_id=resolved_user_id,
                wa_id=resolved_wa_id,
                hive_id=hive_id,
                alert_type=alert_type,
                severity=canonical_severity,
                deferred_until=deferred_until,
                payload=deferred_payload,
            )
            if trigger_id and self.recipe_repo is not None:
                cd_until = (
                    now + timedelta(minutes=cooldown_minutes)
                    if cooldown_minutes > 0
                    else None
                )
                await self.recipe_repo.update_trigger_dispatch(
                    trigger_id,
                    dispatched=False,
                    dispatch_status="deferred_quiet_hours",
                    cooldown_until=cd_until,
                    clear_cooldown=(cooldown_minutes <= 0),
                )
            return {
                "status": "deferred_quiet_hours",
                "deferred_until": deferred_until.isoformat(),
                "hive_id": hive_id,
                "alert_type": alert_type,
                "severity": canonical_severity,
                "wa_id": resolved_wa_id,
                "recipe_id": recipe_id,
            }

        res = await self._dispatch_alert_payload(
            session=session,
            hive_id=hive_id,
            hive_name=hive_id,
            alert_type=alert_type,
            canonical_severity=canonical_severity,
            evidence_summary=evidence_summary,
            recommended_action=recommended_action,
            preferred_language=preferred_language,
            now=now,
            cooldown_seconds=cooldown_minutes * 60,
        )
        if trigger_id and self.recipe_repo is not None:
            if res.get("status") == "dispatched":
                cd_until = (
                    now + timedelta(minutes=cooldown_minutes)
                    if cooldown_minutes > 0
                    else None
                )
                await self.recipe_repo.update_trigger_dispatch(
                    trigger_id,
                    dispatched=True,
                    dispatch_status="dispatched",
                    cooldown_until=cd_until,
                    clear_cooldown=(cooldown_minutes <= 0),
                )
            else:
                await self.recipe_repo.update_trigger_dispatch(
                    trigger_id,
                    dispatched=False,
                    dispatch_status="send_failed",
                    clear_cooldown=True,
                )

        out = {**res, "recipe_id": recipe_id}
        if trigger_id:
            out["trigger_id"] = trigger_id
        return out

    async def evaluate_hive_with_recipes(
        self,
        *,
        farmer_id: str,
        hive_id: str,
        season: Any = None,
        acoustics: Any = None,
        plip: Any = None,
        framesense: Any = None,
        extra_telemetry_context: Optional[Dict[str, Any]] = None,
        wa_id: Optional[str] = None,
        preferred_language: Optional[str] = None,
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Run `DualTrackFusionEngine.evaluate()` and immediately evaluate CEBA recipes."""
        now = _ensure_utc(now_utc)
        from app.fusion.multimodal_fusion import DualTrackFusionEngine, ForageSeason
        from app.services.ceba_recipes_engine import (
            build_telemetry_context_from_fusion,
            evaluate_farmer_recipes,
        )

        engine = self.fusion_engine or DualTrackFusionEngine()
        eff_season = season if season is not None else ForageSeason.TRANSITION
        fusion_event = engine.evaluate(
            farmer_id=farmer_id,
            hive_id=hive_id,
            season=eff_season,
            acoustics=acoustics,
            plip=plip,
            framesense=framesense,
            now_utc=now,
        )
        fusion_result = await self.process_fusion_event(
            fusion_event,
            wa_id=wa_id,
            farmer_id=farmer_id,
            preferred_language=preferred_language,
            now_utc=now,
            evaluate_recipes=False,
        )
        telemetry_context = build_telemetry_context_from_fusion(
            fusion_event, extra_telemetry_context
        )

        recipe_dispatch_results: List[Dict[str, Any]] = []
        if self.recipe_repo is not None:
            alerts = await evaluate_farmer_recipes(
                farmer_id=farmer_id,
                hive_id=hive_id,
                telemetry_context=telemetry_context,
                repo=self.recipe_repo,
                now_utc=now,
            )
            for alert in alerts:
                recipe_dispatch_results.append(
                    await self.dispatch_hive_alert(
                        alert,
                        wa_id=wa_id,
                        farmer_id=farmer_id,
                        preferred_language=preferred_language,
                        now_utc=now,
                    )
                )

        fusion_contract = (
            fusion_event.to_contract_dict()
            if callable(getattr(fusion_event, "to_contract_dict", None))
            else copy.deepcopy(fusion_event)
        )
        return {
            "fusion_event": fusion_contract,
            "fusion_result": fusion_result,
            "telemetry_context": telemetry_context,
            "recipe_alerts": recipe_dispatch_results,
        }

    async def process_fusion_event(
        self,
        event: Union[Any, Dict[str, Any]],
        *,
        wa_id: Optional[str] = None,
        farmer_id: Optional[str] = None,
        preferred_language: Optional[str] = None,
        now_utc: Optional[datetime] = None,
        evaluate_recipes: bool = True,
    ) -> Dict[str, Any]:
        """Process a `FusionDecision`, dual-track `FusionEvent`, or dict event."""
        now = _ensure_utc(now_utc)
        norm = _normalize_fusion_event(event)
        hive_id = norm["hive_id"]
        alert_type = str(norm["status"] or "alert").strip().lower()
        is_dual_track = bool(norm.get("is_dual_track"))

        save_fn = getattr(self.repo, "save_fusion_event", None)
        if is_dual_track and callable(save_fn):
            try:
                await save_fn(norm["contract_payload"])
            except Exception as exc:
                logger.warning("save_fusion_event failed (best-effort): %s", exc)

        canonical_severity = classify_alert_severity(norm.get("severity"))

        if canonical_severity is None:
            ignored: Dict[str, Any] = {"status": "ignored_none", "hive_id": hive_id}
            if is_dual_track:
                ignored["event_id"] = norm.get("event_id")
            if evaluate_recipes and self.recipe_repo is not None:
                ignored["recipe_alerts"] = await self._evaluate_and_dispatch_recipes(
                    event=event,
                    hive_id=hive_id,
                    wa_id=wa_id,
                    farmer_id=farmer_id,
                    preferred_language=preferred_language or norm.get("preferred_language"),
                    now=now,
                )
            return ignored

        if is_dual_track and norm.get("shadow_mode") is True:
            enqueue_fn = getattr(self.repo, "enqueue_officer_shadow_alert", None)
            if callable(enqueue_fn):
                try:
                    await enqueue_fn(norm["contract_payload"])
                except Exception as exc:
                    logger.warning("enqueue_officer_shadow_alert failed (best-effort): %s", exc)

            gt_id = str(norm.get("event_id") or "")
            officer_notified = False
            event_type = (
                str(norm.get("track"))
                if norm.get("track") in ("SWARM_REPRODUCTIVE", "ABSCOND_STRESS")
                else "SWARM_REPRODUCTIVE"
            )
            p_swarm = float(norm.get("p_swarm_reproductive") or 0.0)
            p_abscond = float(norm.get("p_abscond_stress") or 0.0)
            p_nominal = max(0.0, min(1.0, 1.0 - max(p_swarm, p_abscond)))
            fused_prob = float(
                norm.get("fused_probability")
                if isinstance(norm.get("fused_probability"), (int, float))
                else max(p_swarm, p_abscond)
            )
            county = norm.get("county")
            if not county and norm.get("farmer_id") and hasattr(self.repo, "resolve_farmer_county"):
                try:
                    county = await self.repo.resolve_farmer_county(
                        farmer_id=str(norm["farmer_id"]),
                        hive_id=hive_id,
                    )
                except Exception as exc:
                    logger.warning("resolve_farmer_county failed (best-effort): %s", exc)

            officer: Optional[Dict[str, Any]] = None
            if county and hasattr(self.repo, "get_active_extension_officer_for_county"):
                try:
                    officer = await self.repo.get_active_extension_officer_for_county(str(county))
                except Exception as exc:
                    logger.warning("get_active_extension_officer_for_county failed: %s", exc)

            evidence_summary = _format_evidence_summary(
                norm.get("evidence"), norm.get("fused_probability")
            )
            recommended_action = _sanitize_factual_text(
                norm.get("recommended_action_en") or norm.get("recommended_action"),
                "Inspect brood frames and confirm status",
            )
            recommended_action_sw = _sanitize_factual_text(
                norm.get("recommended_action_sw") or recommended_action,
                "Kagua fremu za watoto na uthibitishe hali",
            )

            if norm.get("farmer_id") and hasattr(self.repo, "create_swarm_ground_truth_event"):
                try:
                    gt_row = await self.repo.create_swarm_ground_truth_event(
                        farmer_id=str(norm["farmer_id"]),
                        hive_id=hive_id,
                        hive_uuid=norm.get("hive_uuid"),
                        apiary_id=norm.get("apiary_id"),
                        event_type=event_type,
                        p_swarm_reproductive=p_swarm,
                        p_abscond_stress=p_abscond,
                        p_nominal=p_nominal,
                        fused_prob=fused_prob,
                        shadow_mode=True,
                        officer_assignment_id=(
                            str(officer["id"]) if isinstance(officer, dict) and officer.get("id") else None
                        ),
                        evidence_json={
                            "fusion_event_id": norm.get("event_id"),
                            "hive_name": norm.get("hive_name") or hive_id,
                            "alert_type": alert_type,
                            "canonical_severity": canonical_severity,
                            "evidence_summary": evidence_summary,
                            "recommended_action": recommended_action,
                            "recommended_action_sw": recommended_action_sw,
                            "preferred_language": preferred_language or norm.get("preferred_language"),
                            "fused_probability": fused_prob,
                            "county": county,
                            "wa_id": wa_id or norm.get("wa_id"),
                            "raw_evidence": norm.get("evidence") or {},
                        },
                    )
                    if isinstance(gt_row, dict) and gt_row.get("id"):
                        gt_id = str(gt_row["id"])
                except Exception as exc:
                    logger.warning("create_swarm_ground_truth_event failed (best-effort): %s", exc)

            if isinstance(officer, dict) and officer.get("whatsapp_e164") and gt_id:
                officer_wa = str(officer["whatsapp_e164"]).strip()
                hive_label = _sanitize_factual_text(norm.get("hive_name") or hive_id, "Hive", max_len=48)
                officer_body = (
                    f"Shadow Alert Review ({event_type}, {canonical_severity}) for Hive {hive_label} "
                    f"[{county}]: {evidence_summary}. Action: {recommended_action}."
                )[:1024]
                officer_buttons = [
                    {"id": f"SHADOW_APPROVE:{gt_id}", "title": "Approve & Forward"},
                    {"id": f"SHADOW_FALSE_POS:{gt_id}", "title": "Mark False Positive"},
                ]
                try:
                    send_res = await self.client.send_interactive_buttons(
                        to_wa_id=officer_wa,
                        body_text=officer_body,
                        buttons=officer_buttons,
                    )
                    if isinstance(send_res, dict) and send_res.get("ok") is False:
                        send_res = await self.client.send_utility_template(
                            to_wa_id=officer_wa,
                            template_name="ceba_hive_critical_alert",
                            language_code="en",
                            body_params=[
                                hive_label,
                                f"SHADOW {event_type}",
                                evidence_summary,
                                recommended_action,
                            ],
                            quick_reply_payloads=[
                                f"SHADOW_APPROVE:{gt_id}",
                                f"SHADOW_FALSE_POS:{gt_id}",
                                "ALERT_ESCALATE",
                            ],
                        )
                    officer_notified = not (
                        isinstance(send_res, dict) and send_res.get("ok") is False
                    )
                except Exception as exc:
                    logger.warning("Shadow officer dispatch failed: %s", exc)

            shadow_out: Dict[str, Any] = {
                "status": "routed_shadow_mode",
                "shadow_mode": True,
                "hive_id": hive_id,
                "track": norm.get("track"),
                "tier": norm.get("tier"),
                "severity": canonical_severity,
                "event_id": norm.get("event_id"),
            }
            if officer_notified:
                shadow_out["officer_notified"] = True
                shadow_out["ground_truth_event_id"] = gt_id
            if evaluate_recipes and self.recipe_repo is not None:
                shadow_out["recipe_alerts"] = await self._evaluate_and_dispatch_recipes(
                    event=event,
                    hive_id=hive_id,
                    wa_id=wa_id,
                    farmer_id=farmer_id,
                    preferred_language=preferred_language or norm.get("preferred_language"),
                    now=now,
                )
            return shadow_out

        # Never trust wa_id or farmer_id from untrusted event payloads.
        effective_wa_id = wa_id
        effective_farmer_id = farmer_id
        effective_lang = preferred_language or norm.get("preferred_language")

        session, resolution_err = await self._resolve_session_with_owner_check(
            hive_id=hive_id,
            wa_id=effective_wa_id,
            farmer_id=effective_farmer_id,
        )
        if session is None:
            err_out: Dict[str, Any] = {
                "status": resolution_err or "no_verified_session",
                "hive_id": hive_id,
            }
            if evaluate_recipes and self.recipe_repo is not None and resolution_err != "tenant_mismatch":
                err_out["recipe_alerts"] = await self._evaluate_and_dispatch_recipes(
                    event=event,
                    hive_id=hive_id,
                    wa_id=effective_wa_id,
                    farmer_id=effective_farmer_id,
                    preferred_language=effective_lang,
                    now=now,
                )
            return err_out

        resolved_farmer_id = str(session["farmer_id"])
        resolved_user_id = str(session["user_id"]) if session.get("user_id") else None
        resolved_wa_id = str(session["wa_id"])
        lang = self._template_lang(session, effective_lang)

        in_cooldown = await self.repo.is_in_cooldown(
            farmer_id=resolved_farmer_id,
            hive_id=hive_id,
            alert_type=alert_type,
            now_utc=now,
        )
        if in_cooldown:
            cd_out: Dict[str, Any] = {
                "status": "suppressed_cooldown",
                "hive_id": hive_id,
                "alert_type": alert_type,
                "severity": canonical_severity,
            }
            if evaluate_recipes and self.recipe_repo is not None:
                cd_out["recipe_alerts"] = await self._evaluate_and_dispatch_recipes(
                    event=event,
                    hive_id=hive_id,
                    wa_id=effective_wa_id,
                    farmer_id=resolved_farmer_id,
                    preferred_language=effective_lang,
                    now=now,
                    resolved_farmer_id=resolved_farmer_id,
                )
            return cd_out

        evidence_summary = _format_evidence_summary(norm.get("evidence"), norm.get("fused_probability"))
        if is_dual_track:
            raw_action = (
                norm.get("recommended_action_sw")
                if lang == "sw" and norm.get("recommended_action_sw")
                else (norm.get("recommended_action_en") or norm.get("recommended_action"))
            )
        else:
            raw_action = norm.get("recommended_action")
        recommended_action = _sanitize_factual_text(
            raw_action,
            "Inspect brood frames and confirm status",
        )

        if canonical_severity != "CRITICAL" and is_quiet_hours_eat(now):
            deferred_until = next_06_30_eat_utc(now)
            deferred_payload = {
                "hive_id": hive_id,
                "hive_name": norm.get("hive_name") or hive_id,
                "alert_type": alert_type,
                "severity": canonical_severity,
                "evidence_summary": evidence_summary,
                "recommended_action": recommended_action,
                "preferred_language": lang,
                "fused_probability": norm.get("fused_probability"),
                "evidence": norm.get("evidence") or {},
            }
            await self.repo.enqueue_deferred_alert(
                farmer_id=resolved_farmer_id,
                user_id=resolved_user_id,
                wa_id=resolved_wa_id,
                hive_id=hive_id,
                alert_type=alert_type,
                severity=canonical_severity,
                deferred_until=deferred_until,
                payload=deferred_payload,
            )
            def_out: Dict[str, Any] = {
                "status": "deferred_quiet_hours",
                "deferred_until": deferred_until.isoformat(),
                "hive_id": hive_id,
                "alert_type": alert_type,
                "severity": canonical_severity,
                "wa_id": resolved_wa_id,
            }
            if evaluate_recipes and self.recipe_repo is not None:
                def_out["recipe_alerts"] = await self._evaluate_and_dispatch_recipes(
                    event=event,
                    hive_id=hive_id,
                    wa_id=effective_wa_id,
                    farmer_id=resolved_farmer_id,
                    preferred_language=effective_lang,
                    now=now,
                    resolved_farmer_id=resolved_farmer_id,
                )
            return def_out

        dispatch_res = await self._dispatch_alert_payload(
            session=session,
            hive_id=hive_id,
            hive_name=norm.get("hive_name") or hive_id,
            alert_type=alert_type,
            canonical_severity=canonical_severity,
            evidence_summary=evidence_summary,
            recommended_action=recommended_action,
            preferred_language=effective_lang,
            now=now,
        )
        if evaluate_recipes and self.recipe_repo is not None:
            dispatch_res["recipe_alerts"] = await self._evaluate_and_dispatch_recipes(
                event=event,
                hive_id=hive_id,
                wa_id=effective_wa_id,
                farmer_id=resolved_farmer_id,
                preferred_language=effective_lang,
                now=now,
                resolved_farmer_id=resolved_farmer_id,
            )
        return dispatch_res

    async def flush_deferred_digest(self, *, now_utc: Optional[datetime] = None) -> List[Dict[str, Any]]:
        """Atomically pop due quiet-hour deferred alerts and dispatch them with 12h cooldown."""
        now = _ensure_utc(now_utc)
        due_rows = await self.repo.pop_due_digest_alerts(now_utc=now)
        results: List[Dict[str, Any]] = []

        for row in due_rows:
            if not isinstance(row, dict):
                continue
            payload = row.get("deferred_payload") if isinstance(row.get("deferred_payload"), dict) else {}
            latest = payload.get("latest_event") if isinstance(payload.get("latest_event"), dict) else {}
            hive_id = str(row.get("hive_id") or payload.get("hive_id") or latest.get("hive_id") or "")
            alert_type = str(row.get("alert_type") or payload.get("alert_type") or latest.get("alert_type") or "alert")
            raw_sev = (
                payload.get("highest_severity")
                or payload.get("severity")
                or latest.get("severity")
                or row.get("severity")
                or "ADVISORY"
            )
            canonical_severity = classify_alert_severity(raw_sev) or "ADVISORY"
            farmer_id = str(row.get("farmer_id") or payload.get("farmer_id") or "")
            wa_id = str(row.get("wa_id") or payload.get("wa_id") or "")

            session = await self._resolve_verified_session(
                hive_id=hive_id,
                wa_id=wa_id or None,
                farmer_id=farmer_id or None,
            )
            if session is None:
                results.append({"status": "no_verified_session", "hive_id": hive_id, "alert_type": alert_type})
                continue

            resolved_farmer_id = str(session["farmer_id"])
            row_cd_until = _parse_datetime(row.get("cooldown_until"))
            if (row_cd_until is not None and now < row_cd_until) or await self.repo.is_in_cooldown(
                farmer_id=resolved_farmer_id,
                hive_id=hive_id,
                alert_type=alert_type,
                now_utc=now,
            ):
                results.append(
                    {
                        "status": "suppressed_cooldown",
                        "hive_id": hive_id,
                        "alert_type": alert_type,
                        "severity": canonical_severity,
                    }
                )
                continue

            occurrence_count = int(payload.get("occurrence_count") or 1)
            evidence_summary = (
                latest.get("evidence_summary")
                or payload.get("evidence_summary")
                or _format_evidence_summary(latest.get("evidence") or payload.get("evidence"), latest.get("fused_probability"))
            )
            recommended_action = (
                latest.get("recommended_action")
                or payload.get("recommended_action")
                or "Inspect brood frames and confirm status"
            )
            hive_name = str(latest.get("hive_name") or payload.get("hive_name") or hive_id)
            lang = latest.get("preferred_language") or payload.get("preferred_language")

            dispatched = await self._dispatch_alert_payload(
                session=session,
                hive_id=hive_id,
                hive_name=hive_name,
                alert_type=alert_type,
                canonical_severity=canonical_severity,
                evidence_summary=str(evidence_summary),
                recommended_action=str(recommended_action),
                preferred_language=lang,
                now=now,
                occurrence_count=occurrence_count,
            )
            results.append(dispatched)

        return results

    async def run_daily_digest(
        self,
        *,
        briefs: Sequence[Dict[str, Any]] = (),
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Flush any deferred quiet-hour alerts and send scheduled daily apiary briefs."""
        now = _ensure_utc(now_utc)
        flushed = await self.flush_deferred_digest(now_utc=now)
        brief_results: List[Dict[str, Any]] = []
        sent_count = 0

        for brief in briefs:
            if not isinstance(brief, dict):
                continue
            session = await self._resolve_verified_session(
                hive_id=str(brief.get("hive_id") or ""),
                wa_id=brief.get("wa_id"),
                farmer_id=brief.get("farmer_id"),
            )
            if session is None:
                brief_results.append(
                    {"status": "no_verified_session", "farmer_id": brief.get("farmer_id"), "wa_id": brief.get("wa_id")}
                )
                continue

            target_wa_id = str(session["wa_id"])
            date_label = _sanitize_factual_text(
                brief.get("date_label") or now.astimezone(EAT_TZ).strftime("%Y-%m-%d"),
                "Today",
                max_len=32,
            )
            hive_count = _sanitize_factual_text(str(brief.get("hive_count") or "0"), "0", max_len=16)
            alert_count = _sanitize_factual_text(str(brief.get("alert_count") or "0"), "0", max_len=16)
            weather_summary = _sanitize_factual_text(
                brief.get("weather_summary") or "Normal dry foraging conditions",
                "Normal conditions",
                max_len=120,
            )

            if is_24h_window_open(session, now):
                body_text = (
                    f"Daily Apiary Brief ({date_label}): {hive_count} hives monitored, "
                    f"{alert_count} active alerts. Conditions: {weather_summary}."
                )
                provider_result = await self.client.send_interactive_buttons(
                    to_wa_id=target_wa_id,
                    body_text=body_text[:1024],
                    buttons=[
                        {"id": "BRIEF_TELEMETRY", "title": "Hive Telemetry"},
                        {"id": "BRIEF_ALERTS", "title": "Active Alerts"},
                        {"id": "BRIEF_LOG_ACTION", "title": "Log Inspection"},
                    ],
                )
                delivery_mode = "interactive_24h"
            else:
                provider_result = await self.client.send_utility_template(
                    to_wa_id=target_wa_id,
                    template_name="ceba_daily_apiary_brief",
                    language_code="en",
                    body_params=[date_label, hive_count, alert_count, weather_summary],
                )
                delivery_mode = "utility_template"

            sent_count += 1
            brief_results.append(
                {
                    "status": "dispatched",
                    "delivery_mode": delivery_mode,
                    "wa_id": target_wa_id,
                    "farmer_id": str(session["farmer_id"]),
                    "provider_result": provider_result,
                }
            )

        return {
            "status": "completed",
            "flushed_count": len(flushed),
            "flushed": flushed,
            "briefs_sent": sent_count,
            "briefs": brief_results,
        }

    async def handle_officer_shadow_verdict(
        self,
        *,
        sender_wa_id: str,
        action_token: str,
        officer_notes: Optional[str] = None,
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """
        Fail-closed processing of `SHADOW_APPROVE:<event_id>` or
        `SHADOW_FALSE_POS:<event_id>` interactive button callbacks from an
        authorized, active county extension officer.
        """
        parsed = parse_shadow_verdict_token(action_token)
        if parsed is None:
            return {"status": "invalid_shadow_token"}

        verdict, event_ref = parsed
        now = _ensure_utc(now_utc)

        if not hasattr(self.repo, "get_active_extension_officer_by_wa_id"):
            return {"status": "unauthorized_officer", "wa_id": sender_wa_id}

        officer = await self.repo.get_active_extension_officer_by_wa_id(sender_wa_id)
        if not isinstance(officer, dict) or officer.get("active") is not True:
            return {"status": "unauthorized_officer", "wa_id": sender_wa_id}

        if not hasattr(self.repo, "get_swarm_ground_truth_event"):
            return {"status": "shadow_event_not_found", "event_id": event_ref}

        gt_event = await self.repo.get_swarm_ground_truth_event(event_ref)
        if not isinstance(gt_event, dict):
            return {"status": "shadow_event_not_found", "event_id": event_ref}

        assigned_id = str(gt_event.get("officer_assignment_id") or "").strip()
        ev_meta = (
            gt_event.get("evidence_json")
            if isinstance(gt_event.get("evidence_json"), dict)
            else {}
        )
        event_county = str(ev_meta.get("county") or "").strip()
        officer_county = str(officer.get("county") or "").strip()

        if not assigned_id and not event_county:
            return {
                "status": "unauthorized_officer_assignment",
                "event_id": str(gt_event.get("id") or event_ref),
            }
        if assigned_id and assigned_id != str(officer.get("id") or "").strip():
            return {
                "status": "unauthorized_officer_assignment",
                "event_id": str(gt_event.get("id") or event_ref),
            }
        if event_county and (
            not officer_county or officer_county.lower() != event_county.lower()
        ):
            return {
                "status": "unauthorized_officer_assignment",
                "event_id": str(gt_event.get("id") or event_ref),
            }

        if gt_event.get("status") != "pending_officer_review":
            return {
                "status": "already_resolved",
                "event_id": str(gt_event.get("id") or event_ref),
                "current_status": gt_event.get("status"),
            }

        gt_id = str(gt_event["id"])
        officer_id = str(officer["id"]) if officer.get("id") else None

        if verdict == "false_positive":
            updated = await self.repo.resolve_swarm_ground_truth_event(
                event_ref=gt_id,
                status="marked_false_positive",
                officer_assignment_id=officer_id,
                officer_notes=officer_notes,
                resolved_at=now,
            )
            try:
                await self.client.send_text(
                    to_wa_id=sender_wa_id,
                    body=(
                        f"Logged shadow alert {gt_id} for hive {gt_event.get('hive_id')} "
                        "as false positive. Farmer notification suppressed."
                    ),
                )
            except Exception as exc:
                logger.warning("Officer ack failed: %s", exc)
            return {
                "status": "marked_false_positive",
                "event_id": gt_id,
                "hive_id": gt_event.get("hive_id"),
                "farmer_notified": False,
                "ground_truth_event": updated,
            }

        ev_meta = (
            gt_event.get("evidence_json")
            if isinstance(gt_event.get("evidence_json"), dict)
            else {}
        )
        farmer_id = str(gt_event.get("farmer_id") or "")
        hive_id = str(gt_event.get("hive_id") or "")
        hive_name = str(ev_meta.get("hive_name") or hive_id)
        alert_type = str(
            ev_meta.get("alert_type")
            or str(gt_event.get("event_type") or "swarm_reproductive").lower()
        )
        canonical_severity = str(ev_meta.get("canonical_severity") or "HIGH")
        evidence_summary = str(
            ev_meta.get("evidence_summary")
            or f"confidence {round(float(gt_event.get('fused_prob') or 0.0) * 100)} pct"
        )
        pref_lang = ev_meta.get("preferred_language")

        session = await self._resolve_verified_session(
            hive_id=hive_id,
            wa_id=ev_meta.get("wa_id"),
            farmer_id=farmer_id or None,
        )
        lang = self._template_lang(session or {}, pref_lang) if session else "en"
        recommended_action = str(
            (ev_meta.get("recommended_action_sw") if lang == "sw" else None)
            or ev_meta.get("recommended_action")
            or "Inspect brood frames and confirm status"
        )

        dispatch_result: Dict[str, Any]
        if session is not None:
            dispatch_result = await self._dispatch_alert_payload(
                session=session,
                hive_id=hive_id,
                hive_name=hive_name,
                alert_type=alert_type,
                canonical_severity=canonical_severity,
                evidence_summary=evidence_summary,
                recommended_action=recommended_action,
                preferred_language=pref_lang,
                now=now,
            )
        else:
            dispatch_result = {"status": "no_verified_session", "hive_id": hive_id}

        updated = await self.repo.resolve_swarm_ground_truth_event(
            event_ref=gt_id,
            status="approved_forwarded",
            officer_assignment_id=officer_id,
            officer_notes=officer_notes,
            forwarded_to_farmer_at=now,
            resolved_at=now,
        )

        try:
            await self.client.send_text(
                to_wa_id=sender_wa_id,
                body=(
                    f"Approved shadow alert {gt_id} for hive {hive_name}. "
                    f"Farmer dispatch status: {dispatch_result.get('status')}."
                ),
            )
        except Exception as exc:
            logger.warning("Officer ack failed: %s", exc)

        return {
            "status": "approved_forwarded",
            "event_id": gt_id,
            "hive_id": hive_id,
            "farmer_notified": dispatch_result.get("status") == "dispatched",
            "dispatch_result": dispatch_result,
            "ground_truth_event": updated,
        }
