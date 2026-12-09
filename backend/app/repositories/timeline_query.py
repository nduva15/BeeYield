"""
CloudNativePG Read-Replica Timeline Query (PRD-07).

Downsamples `ai_inference_events` and `fusion_decisions` using PostgreSQL 14+
`date_bin()` anchored to Unix epoch so all 4 tracks align identically in
`HivePhenologyTimeline.tsx`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

try:
    from app.db.models.beeyield_ai import FusionDecisionModel
    from app.schemas.beeyield_ai import (
        ActiveDecisionSummarySchema,
        HiveAnalysisTimelineResponseSchema,
        PhenologyDataPointSchema,
        PhenologyWindow,
    )
except ImportError:  # pragma: no cover
    from backend.app.db.models.beeyield_ai import FusionDecisionModel
    from backend.app.schemas.beeyield_ai import (
        ActiveDecisionSummarySchema,
        HiveAnalysisTimelineResponseSchema,
        PhenologyDataPointSchema,
        PhenologyWindow,
    )


WINDOW_SPECS: Dict[PhenologyWindow, Tuple[timedelta, timedelta, str]] = {
    "24h": (timedelta(hours=24), timedelta(minutes=10), "10 minutes"),
    "7d": (timedelta(days=7), timedelta(hours=1), "1 hour"),
    "30d": (timedelta(days=30), timedelta(hours=3), "3 hours"),
}


TIMELINE_DATE_BIN_SQL = sa.text(
    """
    WITH event_buckets AS (
        SELECT
            date_bin(
                :bucket_stride,
                captured_at,
                TIMESTAMPTZ '1970-01-01 00:00:00+00'
            ) AS bucket_ts,

            -- Track 1: PLIP Scale Weight Phenology (Meikle 25h)
            AVG((metrics_json->>'raw_weight_kg')::double precision)
                FILTER (WHERE modality = 'weight') AS raw_weight_kg,
            AVG((metrics_json->>'running_avg_25h_kg')::double precision)
                FILTER (WHERE modality = 'weight') AS running_avg_25h_kg,
            AVG((metrics_json->>'wcraw_g_per_day')::double precision)
                FILTER (WHERE modality = 'weight') AS wcraw_g_per_day,
            AVG((metrics_json->>'wa_amplitude_kg')::double precision)
                FILTER (WHERE modality = 'weight') AS wa_amplitude_kg,
            COALESCE(
                BOOL_OR((metrics_json->>'sudden_exodus_detected')::boolean)
                    FILTER (WHERE modality = 'weight'),
                FALSE
            ) AS evt_sudden_exodus,
            MIN((metrics_json->>'delta_60m_kg')::double precision)
                FILTER (
                    WHERE modality = 'weight'
                      AND COALESCE((metrics_json->>'sudden_exodus_detected')::boolean, FALSE) IS TRUE
                ) AS exodus_drop_kg,

            -- Track 2: ApiSense Brood Thermoregulation (Ta / TI / Ferrari drop)
            AVG((metrics_json->>'brood_temp_c')::double precision)
                FILTER (WHERE modality = 'thermal') AS brood_temp_c,
            AVG((metrics_json->>'external_temp_c')::double precision)
                FILTER (WHERE modality = 'thermal') AS external_temp_c,
            AVG((metrics_json->>'thermoregulation_index')::double precision)
                FILTER (WHERE modality = 'thermal') AS thermoregulation_index,
            COALESCE(
                BOOL_OR((metrics_json->>'ferrari_swarm_signature')::boolean)
                    FILTER (WHERE modality = 'thermal'),
                FALSE
            ) AS ferrari_thermal_drop_event,

            -- Track 3: Edge Sound v5.0 (only average accepted audio; flag fully rejected buckets)
            MAX((metrics_json->>'audio_drift_z')::double precision)
                FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS FALSE
                ) AS audio_drift_z,
            AVG((metrics_json->>'aci')::double precision)
                FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS FALSE
                ) AS aci,
            AVG((metrics_json->>'adi')::double precision)
                FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS FALSE
                ) AS adi,
            (
                COUNT(*) FILTER (WHERE modality = 'sound') > 0
                AND COUNT(*) FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS FALSE
                ) = 0
            ) AS audio_rejected,
            (
                ARRAY_AGG(metrics_json->>'audio_rejection_reason' ORDER BY captured_at DESC)
                FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS TRUE
                      AND metrics_json->>'audio_rejection_reason' IS NOT NULL
                )
            )[1] AS audio_rejection_reason,
            COALESCE(
                BOOL_OR(
                    COALESCE((calibrated_probs_json->>'prime_swarm_500_600hz')::double precision, 0.0) >= 0.85
                ) FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS FALSE
                ),
                FALSE
            ) AS evt_ferrari_swarm_500hz,
            COALESCE(
                BOOL_OR(
                    GREATEST(
                        COALESCE((calibrated_probs_json->>'queen_tooting')::double precision, 0.0),
                        COALESCE((calibrated_probs_json->>'queen_quacking')::double precision, 0.0)
                    ) >= 0.80
                ) FILTER (
                    WHERE modality = 'sound'
                      AND COALESCE((metrics_json->>'audio_rejected')::boolean, FALSE) IS FALSE
                ),
                FALSE
            ) AS evt_michelsen_piping,

            -- Track 4: BeeVision v3.0 (NULL preserved during nighttime camera sleep)
            MAX((metrics_json->>'ile_mites_per_100_bees')::double precision)
                FILTER (WHERE modality = 'vision') AS ile_mites_per_100_bees,
            AVG((metrics_json->>'forager_flux_per_min')::double precision)
                FILTER (WHERE modality = 'vision') AS forager_flux_per_min,
            AVG(
                COALESCE(
                    (metrics_json->>'pollen_return_pct')::double precision,
                    (metrics_json->>'pollen_return_ratio')::double precision * 100.0
                )
            ) FILTER (WHERE modality = 'vision') AS pollen_return_pct,
            AVG((metrics_json->>'brood_solidity_pct')::double precision)
                FILTER (
                    WHERE modality = 'vision'
                      AND metrics_json ? 'brood_solidity_pct'
                ) AS brood_solidity_pct
        FROM ai_inference_events
        WHERE hive_id = :hive_id
          AND captured_at >= :since_ts
          AND captured_at <= :until_ts
        GROUP BY 1
    ),
    decision_buckets AS (
        SELECT
            date_bin(
                :bucket_stride,
                evaluated_at,
                TIMESTAMPTZ '1970-01-01 00:00:00+00'
            ) AS bucket_ts,
            BOOL_OR(status = 'swarm_departed') AS dec_swarm_departed,
            BOOL_OR(status = 'swarm_urgent') AS dec_swarm_urgent,
            BOOL_OR(status = 'cast_swarm_alert') AS dec_cast_swarm,
            MIN((evidence_json->>'delta_60m_kg')::double precision)
                FILTER (WHERE status = 'swarm_departed') AS dec_exodus_drop_kg
        FROM fusion_decisions
        WHERE hive_id = :hive_id
          AND evaluated_at >= :since_ts
          AND evaluated_at <= :until_ts
        GROUP BY 1
    )
    SELECT
        (EXTRACT(EPOCH FROM COALESCE(e.bucket_ts, d.bucket_ts)) * 1000)::bigint AS timestamp_ms,
        e.raw_weight_kg,
        e.running_avg_25h_kg,
        e.wcraw_g_per_day,
        e.wa_amplitude_kg,
        (COALESCE(e.evt_sudden_exodus, FALSE) OR COALESCE(d.dec_swarm_departed, FALSE))
            AS sudden_exodus_event,
        COALESCE(e.exodus_drop_kg, d.dec_exodus_drop_kg) AS exodus_drop_kg,
        e.brood_temp_c,
        e.external_temp_c,
        e.thermoregulation_index,
        COALESCE(e.ferrari_thermal_drop_event, FALSE) AS ferrari_thermal_drop_event,
        e.audio_drift_z,
        e.aci,
        e.adi,
        COALESCE(e.audio_rejected, FALSE) AS audio_rejected,
        e.audio_rejection_reason,
        (COALESCE(e.evt_ferrari_swarm_500hz, FALSE) OR COALESCE(d.dec_swarm_urgent, FALSE))
            AS ferrari_swarm_500hz_event,
        (COALESCE(e.evt_michelsen_piping, FALSE) OR COALESCE(d.dec_cast_swarm, FALSE))
            AS michelsen_piping_event,
        e.ile_mites_per_100_bees,
        e.forager_flux_per_min,
        e.pollen_return_pct,
        e.brood_solidity_pct
    FROM event_buckets e
    FULL OUTER JOIN decision_buckets d ON e.bucket_ts = d.bucket_ts
    ORDER BY COALESCE(e.bucket_ts, d.bucket_ts) ASC
    """
).bindparams(
    sa.bindparam("hive_id", type_=sa.String),
    sa.bindparam("since_ts", type_=sa.DateTime(timezone=True)),
    sa.bindparam("until_ts", type_=sa.DateTime(timezone=True)),
    sa.bindparam("bucket_stride", type_=sa.Interval),
)


def _round_opt(val: Optional[float], ndigits: int = 3) -> Optional[float]:
    return round(float(val), ndigits) if val is not None else None


async def fetch_hive_analysis_timeline(
    ro_db: AsyncSession,
    hive_id: str,
    window: PhenologyWindow = "7d",
    end_at: Optional[datetime] = None,
) -> HiveAnalysisTimelineResponseSchema:
    """
    Executes the date_bin downsampling query against the CloudNativePG `-ro`
    replica and pairs it with the hive's latest corroborated FusionDecision.
    """
    span, stride_td, stride_label = WINDOW_SPECS[window]
    until_ts = (
        end_at.astimezone(timezone.utc)
        if end_at is not None and end_at.tzinfo is not None
        else (
            end_at.replace(tzinfo=timezone.utc)
            if end_at is not None
            else datetime.now(timezone.utc)
        )
    )
    since_ts = until_ts - span

    result = await ro_db.execute(
        TIMELINE_DATE_BIN_SQL,
        {
            "hive_id": hive_id,
            "since_ts": since_ts,
            "until_ts": until_ts,
            "bucket_stride": stride_td,
        },
    )
    rows = result.mappings().all()

    points: List[PhenologyDataPointSchema] = [
        PhenologyDataPointSchema(
            timestampMs=int(row["timestamp_ms"]),
            rawWeightKg=_round_opt(row["raw_weight_kg"], 3),
            runningAvg25hKg=_round_opt(row["running_avg_25h_kg"], 3),
            wcrawGPerDay=_round_opt(row["wcraw_g_per_day"], 1),
            waAmplitudeKg=_round_opt(row["wa_amplitude_kg"], 3),
            suddenExodusEvent=bool(row["sudden_exodus_event"]),
            exodusDropKg=_round_opt(row["exodus_drop_kg"], 2),
            broodTempC=_round_opt(row["brood_temp_c"], 2),
            externalTempC=_round_opt(row["external_temp_c"], 2),
            thermoregulationIndex=_round_opt(row["thermoregulation_index"], 3),
            ferrariThermalDropEvent=bool(row["ferrari_thermal_drop_event"]),
            audioDriftZ=_round_opt(row["audio_drift_z"], 2),
            aci=_round_opt(row["aci"], 2),
            adi=_round_opt(row["adi"], 3),
            audioRejected=bool(row["audio_rejected"]),
            audioRejectionReason=row["audio_rejection_reason"],
            ferrariSwarm500HzEvent=bool(row["ferrari_swarm_500hz_event"]),
            michelsenPipingEvent=bool(row["michelsen_piping_event"]),
            ileMitesPer100Bees=_round_opt(row["ile_mites_per_100_bees"], 2),
            foragerFluxPerMin=_round_opt(row["forager_flux_per_min"], 1),
            pollenReturnPct=_round_opt(row["pollen_return_pct"], 1),
            broodSolidityPct=_round_opt(row["brood_solidity_pct"], 1),
        )
        for row in rows
    ]

    latest_stmt = (
        sa.select(FusionDecisionModel)
        .where(FusionDecisionModel.hive_id == hive_id)
        .order_by(FusionDecisionModel.evaluated_at.desc())
        .limit(1)
    )
    latest_dec = (await ro_db.execute(latest_stmt)).scalar_one_or_none()
    active_decision = (
        ActiveDecisionSummarySchema(
            decisionId=str(latest_dec.decision_id),
            status=latest_dec.status,
            severity=latest_dec.severity,
            fusedProbability=round(float(latest_dec.fused_prob), 4),
            activeModalities=list(latest_dec.active_modalities),
            corroborated=bool(latest_dec.corroborated),
            recommendedAction=latest_dec.recommended_action,
            evaluatedAtIso=latest_dec.evaluated_at.astimezone(timezone.utc).isoformat(),
        )
        if latest_dec is not None
        else None
    )

    return HiveAnalysisTimelineResponseSchema(
        hiveId=hive_id,
        window=window,
        bucketStride=stride_label,
        windowStartIso=since_ts.isoformat(),
        windowEndIso=until_ts.isoformat(),
        activeDecision=active_decision,
        points=points,
    )
