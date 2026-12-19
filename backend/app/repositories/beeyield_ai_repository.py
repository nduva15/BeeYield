"""
CloudNativePG RW Repository for PRD-07 BeeYield AI Tables
=========================================================
Async SQLAlchemy Core/text repository targeting the five tables created by
`backend/alembic/versions/20261209_0001_prd07_beeyield_ai_tables.py`:
  1. `ai_inference_events`
  2. `fusion_decisions`
  3. `hive_persistence_state`
  4. `active_learning_samples`
  5. `copilot_analysis_logs`

Designed for PgBouncer `transaction` pooling (`statement_cache_size=0` via
`backend/app/db/cnpg_engines.py`). All writes are idempotent (`ON CONFLICT`).
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any, Dict, List, Optional
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


def _coerce_uuid(raw: Optional[str]) -> str:
    if raw:
        try:
            return str(uuid.UUID(str(raw)))
        except ValueError:
            return str(uuid.uuid5(uuid.NAMESPACE_URL, str(raw)))
    return str(uuid.uuid4())


def _utc_from_epoch(epoch_s: Optional[float]) -> datetime:
    if epoch_s is None:
        return datetime.now(timezone.utc)
    return datetime.fromtimestamp(float(epoch_s), tz=timezone.utc)


async def persist_inference_event(
    session: AsyncSession,
    *,
    hive_id: str,
    modality: str,
    quality_score: float,
    calibrated_probs: Dict[str, Any],
    metrics: Dict[str, Any],
    captured_at_s: Optional[float] = None,
    device_id: Optional[str] = None,
    bundle_id: Optional[str] = None,
    model_sha256: Optional[str] = None,
    optical_tier: Optional[str] = None,
    thermal_mode: Optional[str] = None,
    evidence_asset_uri: Optional[str] = None,
) -> str:
    """Inserts a single modality observation into `ai_inference_events`."""
    event_id = str(uuid.uuid4())
    stmt = text(
        """
        INSERT INTO ai_inference_events (
            event_id, hive_id, device_id, bundle_id, modality, model_sha256,
            optical_tier, thermal_mode, quality_score,
            calibrated_probs_json, metrics_json, evidence_asset_uri, captured_at
        ) VALUES (
            CAST(:event_id AS uuid), :hive_id, :device_id, :bundle_id, :modality, :model_sha256,
            :optical_tier, :thermal_mode, :quality_score,
            CAST(:calibrated_probs_json AS jsonb), CAST(:metrics_json AS jsonb),
            :evidence_asset_uri, :captured_at
        )
        """
    )
    await session.execute(
        stmt,
        {
            "event_id": event_id,
            "hive_id": hive_id,
            "device_id": device_id,
            "bundle_id": bundle_id,
            "modality": modality,
            "model_sha256": model_sha256,
            "optical_tier": optical_tier,
            "thermal_mode": thermal_mode,
            "quality_score": max(0.0, min(1.0, float(quality_score))),
            "calibrated_probs_json": json.dumps(calibrated_probs),
            "metrics_json": json.dumps(metrics),
            "evidence_asset_uri": evidence_asset_uri,
            "captured_at": _utc_from_epoch(captured_at_s),
        },
    )
    return event_id


async def persist_fusion_decision(
    session: AsyncSession,
    *,
    decision_id: str,
    bundle_id: str,
    hive_id: str,
    device_id: Optional[str],
    status: str,
    severity: str,
    fused_prob: float,
    active_modalities: List[str],
    disagreement_score: float,
    corroborated: bool,
    route_to_active_learning: bool,
    recommended_action: str,
    sms_dispatched: bool,
    sms_suppression_reason: Optional[str],
    propolis_maintenance_flagged: bool,
    evidence: Dict[str, Any],
    clinical_disclosure: Optional[str],
    evaluated_at_s: float,
) -> str:
    """Idempotently inserts a corroborated PRD-05 verdict into `fusion_decisions`."""
    dec_uuid = _coerce_uuid(decision_id)
    stmt = text(
        """
        INSERT INTO fusion_decisions (
            decision_id, bundle_id, hive_id, device_id, status, severity,
            fused_prob, active_modalities, disagreement_score, corroborated,
            route_to_active_learning, recommended_action, sms_dispatched,
            sms_suppression_reason, propolis_maintenance_flagged,
            evidence_json, clinical_disclosure, evaluated_at
        ) VALUES (
            CAST(:decision_id AS uuid), :bundle_id, :hive_id, :device_id, :status, :severity,
            :fused_prob, :active_modalities, :disagreement_score, :corroborated,
            :route_to_active_learning, :recommended_action, :sms_dispatched,
            :sms_suppression_reason, :propolis_maintenance_flagged,
            CAST(:evidence_json AS jsonb), :clinical_disclosure, :evaluated_at
        )
        ON CONFLICT (bundle_id) DO NOTHING
        """
    )
    await session.execute(
        stmt,
        {
            "decision_id": dec_uuid,
            "bundle_id": bundle_id,
            "hive_id": hive_id,
            "device_id": device_id,
            "status": status,
            "severity": severity,
            "fused_prob": max(0.0, min(1.0, float(fused_prob))),
            "active_modalities": list(active_modalities),
            "disagreement_score": float(disagreement_score),
            "corroborated": bool(corroborated),
            "route_to_active_learning": bool(route_to_active_learning),
            "recommended_action": recommended_action,
            "sms_dispatched": bool(sms_dispatched),
            "sms_suppression_reason": sms_suppression_reason,
            "propolis_maintenance_flagged": bool(propolis_maintenance_flagged),
            "evidence_json": json.dumps(evidence),
            "clinical_disclosure": clinical_disclosure,
            "evaluated_at": _utc_from_epoch(evaluated_at_s),
        },
    )
    return dec_uuid


async def upsert_hive_persistence_state(
    session: AsyncSession,
    *,
    hive_id: str,
    consecutive_piping_windows: int,
    queenless_roaring_hours: float,
    low_ti_hours: float,
    absconding_agitation_hours: float,
    consecutive_varroa_alerts: int,
    last_eval_epoch_s: Optional[float],
    circadian_baseline: Optional[Dict[str, Any]] = None,
    propolis_monitor: Optional[Dict[str, Any]] = None,
    last_sms_by_status: Optional[Dict[str, float]] = None,
    last_queen_confirmed_epoch_s: Optional[float] = None,
    last_queen_cell_epoch_s: Optional[float] = None,
    recent_queen_cell_count: int = 0,
    recent_queen_cell_quality: float = 0.0,
) -> None:
    """Upserts per-hive rolling persistence & SMS cooldown state into `hive_persistence_state`."""
    # Mirror queen persistence anchors into circadian_baseline_json["_queen_persistence"]
    # so zero queen state is lost and no non-existent SQL columns are referenced.
    baseline_payload: Dict[str, Any] = dict(circadian_baseline) if circadian_baseline else {}
    baseline_payload["_queen_persistence"] = {
        "last_queen_confirmed_epoch_s": (
            float(last_queen_confirmed_epoch_s)
            if last_queen_confirmed_epoch_s is not None
            else None
        ),
        "last_queen_cell_epoch_s": (
            float(last_queen_cell_epoch_s)
            if last_queen_cell_epoch_s is not None
            else None
        ),
        "recent_queen_cell_count": max(0, int(recent_queen_cell_count)),
        "recent_queen_cell_quality": max(0.0, min(1.0, float(recent_queen_cell_quality))),
    }
    stmt = text(
        """
        INSERT INTO hive_persistence_state (
            hive_id, consecutive_piping_windows, queenless_roaring_hours,
            low_ti_hours, absconding_agitation_hours, consecutive_varroa_alerts,
            last_eval_at, circadian_baseline_json, propolis_monitor_json,
            last_sms_by_status_json, version, updated_at
        ) VALUES (
            :hive_id, :consecutive_piping_windows, :queenless_roaring_hours,
            :low_ti_hours, :absconding_agitation_hours, :consecutive_varroa_alerts,
            :last_eval_at, CAST(:circadian_baseline_json AS jsonb),
            CAST(:propolis_monitor_json AS jsonb),
            CAST(:last_sms_by_status_json AS jsonb), 1, now()
        )
        ON CONFLICT (hive_id) DO UPDATE SET
            consecutive_piping_windows = EXCLUDED.consecutive_piping_windows,
            queenless_roaring_hours = EXCLUDED.queenless_roaring_hours,
            low_ti_hours = EXCLUDED.low_ti_hours,
            absconding_agitation_hours = EXCLUDED.absconding_agitation_hours,
            consecutive_varroa_alerts = EXCLUDED.consecutive_varroa_alerts,
            last_eval_at = EXCLUDED.last_eval_at,
            circadian_baseline_json = EXCLUDED.circadian_baseline_json,
            propolis_monitor_json = EXCLUDED.propolis_monitor_json,
            last_sms_by_status_json = EXCLUDED.last_sms_by_status_json,
            version = hive_persistence_state.version + 1,
            updated_at = now()
        """
    )
    await session.execute(
        stmt,
        {
            "hive_id": hive_id,
            "consecutive_piping_windows": int(consecutive_piping_windows),
            "queenless_roaring_hours": float(queenless_roaring_hours),
            "low_ti_hours": float(low_ti_hours),
            "absconding_agitation_hours": float(absconding_agitation_hours),
            "consecutive_varroa_alerts": int(consecutive_varroa_alerts),
            "last_eval_at": _utc_from_epoch(last_eval_epoch_s) if last_eval_epoch_s else None,
            "circadian_baseline_json": json.dumps(baseline_payload),
            "propolis_monitor_json": json.dumps(propolis_monitor or {}),
            "last_sms_by_status_json": json.dumps(last_sms_by_status or {}),
        },
    )


async def upsert_active_learning_verification(
    session: AsyncSession,
    *,
    sample_id: str,
    hive_id: str,
    hive_type: str,
    lighting_bucket: str,
    stratum_key: str,
    verdict: str,
    wash_mites_per_300_bees: Optional[int],
    coloss_wash_infestation_pct: Optional[float],
    coloss_risk_band: Optional[str],
    queen_or_eggs_seen: Optional[bool],
    notes: str,
    verified_by_actor: str,
    captured_at_iso: Optional[str] = None,
    apiary_id: Optional[str] = None,
) -> str:
    """Upserts 1-tap farmer ground-truth verification into `active_learning_samples`."""
    row_uuid = _coerce_uuid(sample_id)
    captured_dt = datetime.now(timezone.utc)
    if captured_at_iso:
        try:
            captured_dt = datetime.fromisoformat(captured_at_iso.replace("Z", "+00:00"))
        except ValueError:
            pass

    stmt = text(
        """
        INSERT INTO active_learning_samples (
            id, sample_id, hive_id, apiary_id, hive_type, lighting_bucket, stratum_key,
            verification_status, wash_mites_per_300_bees, coloss_wash_infestation_pct,
            coloss_risk_band, queen_or_eggs_seen, notes, verified_by_actor,
            captured_at, verified_at
        ) VALUES (
            CAST(:id AS uuid), :sample_id, :hive_id, :apiary_id, :hive_type, :lighting_bucket, :stratum_key,
            :verification_status, :wash_mites_per_300_bees, :coloss_wash_infestation_pct,
            :coloss_risk_band, :queen_or_eggs_seen, :notes, :verified_by_actor,
            :captured_at, now()
        )
        ON CONFLICT (sample_id) DO UPDATE SET
            verification_status = EXCLUDED.verification_status,
            wash_mites_per_300_bees = EXCLUDED.wash_mites_per_300_bees,
            coloss_wash_infestation_pct = EXCLUDED.coloss_wash_infestation_pct,
            coloss_risk_band = EXCLUDED.coloss_risk_band,
            queen_or_eggs_seen = EXCLUDED.queen_or_eggs_seen,
            notes = EXCLUDED.notes,
            verified_by_actor = EXCLUDED.verified_by_actor,
            verified_at = now()
        """
    )
    await session.execute(
        stmt,
        {
            "id": row_uuid,
            "sample_id": sample_id,
            "hive_id": hive_id,
            "apiary_id": apiary_id,
            "hive_type": hive_type,
            "lighting_bucket": lighting_bucket,
            "stratum_key": stratum_key,
            "verification_status": verdict,
            "wash_mites_per_300_bees": wash_mites_per_300_bees,
            "coloss_wash_infestation_pct": coloss_wash_infestation_pct,
            "coloss_risk_band": coloss_risk_band,
            "queen_or_eggs_seen": queen_or_eggs_seen,
            "notes": notes,
            "verified_by_actor": verified_by_actor,
            "captured_at": captured_dt,
        },
    )
    return row_uuid


async def persist_copilot_analysis_log(
    session: AsyncSession,
    *,
    hive_id: str,
    decision_id: Optional[str],
    actor_id: Optional[str],
    locale: str,
    workflow: str,
    question: str,
    grounded_snapshot: Dict[str, Any],
    answer: str,
    citations: List[Dict[str, Any]],
    requires_clinical_disclosure: bool,
    faithfulness_verified: bool,
    fallback_used: bool,
    latency_ms: Optional[int] = None,
) -> str:
    """Logs CEBA Copilot output + numerical faithfulness audit to `copilot_analysis_logs`."""
    log_id = str(uuid.uuid4())
    stmt = text(
        """
        INSERT INTO copilot_analysis_logs (
            log_id, hive_id, decision_id, actor_id, locale, workflow, question,
            grounded_snapshot_json, answer, citations_json,
            requires_clinical_disclosure, faithfulness_verified, fallback_used, latency_ms
        ) VALUES (
            CAST(:log_id AS uuid), :hive_id, CAST(:decision_id AS uuid), :actor_id,
            :locale, :workflow, :question, CAST(:grounded_snapshot_json AS jsonb),
            :answer, CAST(:citations_json AS jsonb),
            :requires_clinical_disclosure, :faithfulness_verified, :fallback_used, :latency_ms
        )
        """
    )
    await session.execute(
        stmt,
        {
            "log_id": log_id,
            "hive_id": hive_id,
            "decision_id": _coerce_uuid(decision_id) if decision_id else None,
            "actor_id": actor_id,
            "locale": locale if locale in ("en", "sw") else "en",
            "workflow": workflow
            if workflow in ("triage_briefing", "root_cause_trend", "ipm_playbook", "custom")
            else "custom",
            "question": question,
            "grounded_snapshot_json": json.dumps(grounded_snapshot),
            "answer": answer,
            "citations_json": json.dumps(citations),
            "requires_clinical_disclosure": bool(requires_clinical_disclosure),
            "faithfulness_verified": bool(faithfulness_verified),
            "fallback_used": bool(fallback_used),
            "latency_ms": latency_ms,
        },
    )
    return log_id
