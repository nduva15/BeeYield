"""
FastAPI Router for PRD-07 BeeYield Software AI & Assisted Analysis Platform.

Endpoints:
- POST /api/v1/edge/telemetry-bundle              (Pi / Jetson / ApiSense / PLIP batch ingest)
- POST /api/v1/ai/triage/comb-photo               (SAHI tiled comb inspection + 128px mite crops)
- POST /api/v1/ai/copilot/analyze                 (Grounded bilingual EN/SW CEBA analysis copilot)
- POST /api/v1/active-learning/verify             (Offline-synced 1-tap farmer ground-truth)
- GET  /api/v1/hives/{hive_id}/analysis-timeline  (Downsampled 4-track synchronized phenology)
"""

from __future__ import annotations

import base64
from dataclasses import replace as dataclass_replace
from datetime import datetime, timezone
import io
import logging
from pathlib import Path
import sys
import time
from typing import Any, AsyncIterator, Dict, List, Optional
import uuid
import wave

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, UploadFile, status
import numpy as np
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

logger = logging.getLogger(__name__)

_BACKEND_DIR = str(Path(__file__).resolve().parents[2])
_REPO_ROOT = str(Path(__file__).resolve().parents[3])
for _p in (_REPO_ROOT, _BACKEND_DIR):
    if _p not in sys.path:
        sys.path.append(_p)

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None  # type: ignore

from ..repositories.beeyield_ai_repository import (  # noqa: E402
    persist_copilot_analysis_log,
    persist_fusion_decision,
    upsert_active_learning_verification,
    upsert_hive_persistence_state,
)
from ..repositories.timeline_query import fetch_hive_analysis_timeline  # noqa: E402
from ..services.beeyield_ai_integrations import (  # noqa: E402
    verify_production_bearer_token,
)
from ..schemas.beeyield_ai import (  # noqa: E402
    ActiveLearningVerifyRequest,
    ActiveLearningVerifyResponse,
    BeeCountSchema,
    BoxCoordsSchema,
    BroodSoliditySchema,
    CombTriageApiResponseSchema,
    CopilotAnalyzeRequest,
    CopilotAnalyzeResponse,
    DetectionBoxSchema,
    EdgeTelemetryBatchRequest,
    EdgeTelemetryBatchResponse,
    FrameSenseDotPayloadSchema,
    FusionDecisionResultSchema,
    HiveAnalysisTimelineResponseSchema,
    HiveType,
    LightingBucket,
    MiteCropEvidenceSchema,
    OpticalGateReportSchema,
    OpticalGateTier,
    PhenologyDataPointSchema,
    PhenologyWindow,
    QueenAnalysisSchema,
)
from ..services.beeyield_ai_state import (  # noqa: E402
    BeeYieldAIService,
    get_beeyield_ai_service,
)

from ml.beehealth_ai.beehealth.cell_analyzer import (  # noqa: E402
    PASS1_CELL_CENSUS_CLASSES,
    normalize_cell_label,
)
from ml.beehealth_ai.beehealth.framesense import (  # noqa: E402
    BeeCensusBox,
    CombCellDot,
    FrameSenseResult,
    QueenCellDetection,
    segment_comb_area,
)
from ml.beehealth_ai.beehealth.framesense_dots import (  # noqa: E402
    CellPrediction,
    DOT_CONF_THRESHOLDS,
    build_framesense_dots,
    estimate_px_per_mm,
)
from ml.beehealth_ai.beehealth.framesense_render import (  # noqa: E402
    render_framesense_overlay,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (  # noqa: E402
    DetectionBox,
    IoTEdgeRunner,
    PASS3_PATHOLOGY_CLASSES,
    extract_native_bee_crop,
    normalize_pass3_class_name,
)
from ml.beehealth_ai.beehealth.optical_gate import (  # noqa: E402
    OpticalGateTier as OpticalGateTierEnum,
    OpticalQualityGate,
)
from ml.fusion.multimodal_fusion import (  # noqa: E402
    CLINICAL_DISCLOSURE,
    SoundObservation,
    ThermalPhenology,
    VisionObservation,
    WeightPhenology,
    compute_thermal_phenology,
    compute_weight_phenology,
)


router = APIRouter(prefix="/api/v1", tags=["BeeYield AI v3.0"])

MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB hard guard against malformed uploads


# ---------------------------------------------------------------------------
# Auth Hook (Wire to Keycloak OIDC / JWT verifier in production)
# ---------------------------------------------------------------------------


def require_authenticated_actor(
    authorization: Optional[str] = Header(default=None),
) -> str:
    """
    Production JWT bearer verification hook (falls back to anonymous dev mode
    unless BEEYIELD_STRICT_JWT_AUTH=true).
    """
    try:
        return verify_production_bearer_token(authorization)
    except ValueError as exc:
        logger.warning("Authentication token verification failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
        ) from exc


async def get_optional_rw_db_session() -> AsyncIterator[Optional[AsyncSession]]:
    """
    Yields a CloudNativePG RW PgBouncer AsyncSession when POSTGRES_RW_DSN or
    POSTGRES_URL is configured; otherwise yields None (in-memory/test mode).
    """
    try:
        from ..db.cnpg_engines import get_rw_engine

        engine = get_rw_engine()
    except Exception:
        engine = None

    if engine is None:
        yield None
        return

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session


# ---------------------------------------------------------------------------
# Helpers: Image & Audio Encoding
# ---------------------------------------------------------------------------


def _decode_upload_to_rgb(raw_bytes: bytes) -> np.ndarray:
    if Image is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Pillow is required on the API server to decode comb images.",
        )
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            return np.asarray(img.convert("RGB"), dtype=np.uint8)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image upload.",
        ) from exc


def _encode_rgb_data_url(rgb_array: np.ndarray, quality: int = 90) -> str:
    if Image is None:
        return ""
    buf = io.BytesIO()
    Image.fromarray(rgb_array).save(buf, format="JPEG", quality=quality)
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


def _decode_pcm16_b64(audio_b64: str) -> np.ndarray:
    try:
        raw = base64.b64decode(audio_b64, validate=True)
        pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float64)
        return pcm / 32768.0
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 PCM16 audio payload.",
        ) from exc


# ---------------------------------------------------------------------------
# Endpoint 1: Idempotent Edge Telemetry Ingestion + Multimodal Fusion
# ---------------------------------------------------------------------------


@router.post(
    "/edge/telemetry-bundle",
    response_model=EdgeTelemetryBatchResponse,
    summary="Ingest edge telemetry bundles and run PRD-05 Bayesian fusion",
)
async def ingest_edge_telemetry_bundle(
    payload: EdgeTelemetryBatchRequest,
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    rw_db: Optional[AsyncSession] = Depends(get_optional_rw_db_session),
    _actor: str = Depends(require_authenticated_actor),
) -> EdgeTelemetryBatchResponse:
    results: List[FusionDecisionResultSchema] = []

    for item in payload.bundles:
        cached = svc.get_cached_bundle(item.bundle_id)
        if cached is not None:
            results.append(cached)
            continue

        # 1. Vision Observation (from BeeVision v3.0 entrance burst or comb scan)
        vision_obs = (
            VisionObservation(**item.vision.model_dump())
            if item.vision is not None
            else VisionObservation(available=False)
        )

        # 2. Sound Observation (pre-scored on node OR raw PCM16 run through Sound v5.0)
        propolis_flagged = False
        duty_cycle_min: Optional[int] = None
        is_day = 6.5 <= item.local_hour <= 18.5
        sound_aci: Optional[float] = None
        sound_adi: Optional[float] = None
        sound_drift_z: Optional[float] = None
        sound_rejected = False
        sound_rejection_reason: Optional[str] = None

        if item.audio_pcm16_b64:
            waveform = _decode_pcm16_b64(item.audio_pcm16_b64)
            sound_res = svc.sound_pipeline.process_window(
                hive_id=item.hive_id,
                waveform=waveform,
                timestamp_s=item.timestamp_s,
                local_hour=item.local_hour,
                ambient_temp_c=item.ambient_temp_c,
                baseline=svc.get_sound_baseline(item.hive_id),
                propolis_monitor=svc.get_propolis_monitor(item.hive_id),
            )
            propolis_flagged = sound_res.propolis_occlusion_suspected
            duty_cycle_min = sound_res.drift.recommended_duty_cycle_min
            sound_aci = sound_res.features.aci
            sound_adi = sound_res.features.adi
            sound_drift_z = sound_res.drift.overall_z
            sound_rejected = not sound_res.quality.passed
            sound_rejection_reason = (
                ", ".join(sound_res.quality.rejection_reasons)
                if (sound_rejected and sound_res.quality.rejection_reasons)
                else None
            )
            sound_obs = SoundObservation(
                **sound_res.to_fusion_observation_kwargs(is_daytime=is_day)
            )
        elif item.sound is not None:
            sound_obs = SoundObservation(**item.sound.model_dump())
            sound_drift_z = item.sound.robbing_z_score if item.sound.available else None
        else:
            sound_obs = SoundObservation(available=False, is_daytime=is_day)

        # 3. PLIP Scale Weight Phenology (Meikle 25h detrending: WCRAW, Wa, exodus)
        if item.hourly_weights_kg:
            weight_phen = compute_weight_phenology(
                hourly_weights_kg=item.hourly_weights_kg,
                recent_subhourly_kg=item.recent_subhourly_kg or None,
                sensor_quality=item.weight_sensor_quality,
            )
        else:
            weight_phen = WeightPhenology(
                available=False,
                quality_score=0.0,
                current_weight_kg=0.0,
                running_avg_25h_kg=0.0,
                wcraw_g_per_day=0.0,
                wcraw_kg_per_week=0.0,
                negative_wcraw_days=0,
                wa_amplitude_kg=0.0,
                wa_r2=0.0,
                delta_60m_kg=0.0,
                sudden_exodus_detected=False,
                robbing_weight_rate_g_per_hr=0.0,
            )

        # 4. ApiSense Thermal Phenology (Ta, TI, Ferrari pre-swarm drop, heat stress)
        if item.hourly_internal_c and item.hourly_external_c:
            thermal_phen = compute_thermal_phenology(
                hourly_internal_c=item.hourly_internal_c,
                hourly_external_c=item.hourly_external_c,
                recent_internal_5min_c=item.recent_internal_5min_c or None,
                sensor_quality=item.thermal_sensor_quality,
            )
        else:
            thermal_phen = ThermalPhenology(
                available=False,
                quality_score=0.0,
                current_brood_temp_c=0.0,
                mean_brood_temp_24h_c=0.0,
                ta_internal_c=0.0,
                ta_external_c=0.0,
                thermoregulation_index=None,
                brood_mass_proxy=0.0,
                ferrari_swarm_temp_drop_c=0.0,
                ferrari_swarm_signature=False,
                heat_stress_active=False,
            )

        # 5. PRD-05 Calibrated Bayesian Fusion & SMS Cooldown Governance
        decision = svc.fusion_engine.evaluate(
            hive_id=item.hive_id,
            timestamp_s=item.timestamp_s,
            vision=vision_obs,
            sound=sound_obs,
            thermal=thermal_phen,
            weight=weight_phen,
            state=svc.get_hive_fusion_state(item.hive_id),
        )
        sms_sent, suppression_reason = svc.evaluate_sms_dispatch(
            decision, now_s=item.timestamp_s
        )

        result = FusionDecisionResultSchema(
            bundle_id=item.bundle_id,
            decision_id=f"dec-{uuid.uuid4().hex[:12]}",
            hive_id=decision.hive_id,
            timestamp_s=decision.timestamp_s,
            idempotent_replay=False,
            status=decision.status.value,
            severity=decision.severity.value,
            fused_probability=round(decision.fused_probability, 4),
            active_modalities=list(decision.active_modalities),
            disagreement_score=round(decision.disagreement_score, 4),
            corroborated=decision.corroborated,
            route_to_active_learning=decision.route_to_active_learning,
            recommended_action=decision.recommended_action,
            sms_dispatched=sms_sent,
            sms_suppression_reason=suppression_reason,
            propolis_maintenance_flagged=propolis_flagged,
            recommended_audio_duty_cycle_min=duty_cycle_min,
            evidence=decision.evidence,
            clinical_disclosure=decision.clinical_disclosure,
        )
        svc.cache_bundle_result(result)
        svc.record_node_health(
            device_id=item.device_id,
            hive_id=item.hive_id,
            thermal_mode=item.thermal_mode,
            propolis_flagged=propolis_flagged,
            duty_cycle_min=duty_cycle_min,
            timestamp_s=item.timestamp_s,
        )
        if decision.route_to_active_learning:
            svc.enqueue_active_learning_sample(
                {
                    "sample_id": f"al-{item.bundle_id}",
                    "hive_id": item.hive_id,
                    "hive_type": "ktbh",
                    "lighting_bucket": "shade",
                    "tentative_hypothesis": {
                        "status": decision.status.value,
                        "fused_probability": round(decision.fused_probability, 4),
                        "disagreement_score": round(decision.disagreement_score, 4),
                        "recommended_action": decision.recommended_action,
                    },
                    "captured_at": datetime.fromtimestamp(
                        item.timestamp_s, tz=timezone.utc
                    ).isoformat(),
                }
            )

        if rw_db is not None:
            hive_state = svc.get_hive_fusion_state(item.hive_id)
            await persist_fusion_decision(
                rw_db,
                decision_id=result.decision_id,
                bundle_id=result.bundle_id,
                hive_id=result.hive_id,
                device_id=item.device_id,
                status=result.status,
                severity=result.severity,
                fused_prob=result.fused_probability,
                active_modalities=result.active_modalities,
                disagreement_score=result.disagreement_score,
                corroborated=result.corroborated,
                route_to_active_learning=result.route_to_active_learning,
                recommended_action=result.recommended_action,
                sms_dispatched=result.sms_dispatched,
                sms_suppression_reason=result.sms_suppression_reason,
                propolis_maintenance_flagged=result.propolis_maintenance_flagged,
                evidence=result.evidence,
                clinical_disclosure=result.clinical_disclosure,
                evaluated_at_s=result.timestamp_s,
            )
            await upsert_hive_persistence_state(
                rw_db,
                hive_id=item.hive_id,
                consecutive_piping_windows=hive_state.consecutive_piping_windows,
                queenless_roaring_hours=hive_state.queenless_roaring_hours,
                low_ti_hours=hive_state.low_ti_hours,
                absconding_agitation_hours=hive_state.absconding_agitation_hours,
                consecutive_varroa_alerts=hive_state.consecutive_varroa_alerts,
                last_eval_epoch_s=hive_state.last_eval_epoch_s,
            )
            await rw_db.commit()

        # Persist synchronized 4-track phenology point (preserving sensor-off nulls)
        cam_awake = vision_obs.available and item.thermal_mode != "night_sleep"
        svc.record_timeline_point(
            item.hive_id,
            PhenologyDataPointSchema(
                timestampMs=int(item.timestamp_s * 1000),
                rawWeightKg=(
                    weight_phen.current_weight_kg
                    if weight_phen.available
                    else (item.hourly_weights_kg[-1] if item.hourly_weights_kg else None)
                ),
                runningAvg25hKg=weight_phen.running_avg_25h_kg if weight_phen.available else None,
                wcrawGPerDay=weight_phen.wcraw_g_per_day if weight_phen.available else None,
                waAmplitudeKg=weight_phen.wa_amplitude_kg if weight_phen.available else None,
                suddenExodusEvent=weight_phen.sudden_exodus_detected if weight_phen.available else False,
                exodusDropKg=(
                    weight_phen.delta_60m_kg
                    if (weight_phen.available and weight_phen.sudden_exodus_detected)
                    else None
                ),
                broodTempC=(
                    thermal_phen.current_brood_temp_c
                    if thermal_phen.available
                    else (item.hourly_internal_c[-1] if item.hourly_internal_c else None)
                ),
                externalTempC=item.ambient_temp_c,
                thermoregulationIndex=(
                    thermal_phen.thermoregulation_index if thermal_phen.available else None
                ),
                ferrariThermalDropEvent=(
                    thermal_phen.ferrari_swarm_signature if thermal_phen.available else False
                ),
                audioDriftZ=sound_drift_z if sound_obs.available else None,
                aci=sound_aci if sound_obs.available else None,
                adi=sound_adi if sound_obs.available else None,
                audioRejected=sound_rejected,
                audioRejectionReason=sound_rejection_reason,
                ferrariSwarm500HzEvent=(
                    sound_obs.available and sound_obs.prime_swarm_500_600hz_prob >= 0.65
                ),
                michelsenPipingEvent=(
                    sound_obs.available
                    and (
                        sound_obs.queen_tooting_prob >= 0.65
                        or sound_obs.queen_quacking_prob >= 0.65
                    )
                ),
                ileMitesPer100Bees=(
                    vision_obs.mites_per_100_bees_ile if cam_awake else None
                ),
                foragerFluxPerMin=(
                    vision_obs.forager_flux_ratio if cam_awake else None
                ),
                pollenReturnPct=(
                    round(vision_obs.pollen_return_ratio * 100.0, 1)
                    if (cam_awake and vision_obs.pollen_return_ratio is not None)
                    else None
                ),
                broodSolidityPct=(
                    vision_obs.brood_solidity_pct if vision_obs.available else None
                ),
            ),
        )
        results.append(result)

    return EdgeTelemetryBatchResponse(
        processed_count=len(results),
        results=results,
    )


# ---------------------------------------------------------------------------
# Endpoint 2: Comb Photo Triage (SAHI + Native 128px Mite Crops + Brood Solidity)
# ---------------------------------------------------------------------------


@router.post(
    "/ai/triage/comb-photo",
    response_model=CombTriageApiResponseSchema,
    response_model_by_alias=True,
    summary="Run SAHI comb triage, 128px mite crops, brood solidity & FrameSense dots",
)
async def triage_comb_photo(
    image: Optional[UploadFile] = File(default=None),
    file: Optional[UploadFile] = File(default=None),
    hive_id: str = Form("default-hive"),
    hive_type: HiveType = Form("ktbh"),
    lighting_bucket: LightingBucket = Form("shade"),
    optical_tier: OpticalGateTier = Form("optimal"),
    tenengrad_score: float = Form(65.0),
    ood_prob: float = Form(0.90),
    explicit_px_per_mm: Optional[float] = Form(default=None),
    include_overlay: bool = Form(default=False),
    mode: Optional[str] = Form(default=None),
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> CombTriageApiResponseSchema:
    if optical_tier == "rejected":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Rejected optical quality frame cannot enter SAHI diagnostic inference.",
        )

    upload = image if image is not None else file
    if upload is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing 'image' (or 'file') multipart upload.",
        )

    raw_bytes = await upload.read()
    if not raw_bytes or len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image upload must be non-empty and under 8 MB.",
        )

    comb_rgb = _decode_upload_to_rgb(raw_bytes)
    img_h, img_w = int(comb_rgb.shape[0]), int(comb_rgb.shape[1])

    optical_gate_eval = OpticalQualityGate(
        custom_ood_fn=lambda _img: float(ood_prob),
    )
    forced_mode_arg = (
        "mode_a" if (mode and mode.strip().lower() == "mode_a") else None
    )
    gate_report = optical_gate_eval.evaluate(
        comb_rgb,
        px_per_mm=explicit_px_per_mm,
        force_mode=forced_mode_arg,
    )
    if gate_report.tier == OpticalGateTierEnum.REJECTED:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "message": "Optical quality gate rejected frame.",
                "opticalGate": gate_report.to_frontend_dict(),
            },
        )

    eff_mode = (
        mode.strip().lower()
        if mode and mode.strip().lower() in ("mode_a", "mode_b")
        else str(gate_report.pipeline_mode)
    )

    optical_quality = (
        min(1.0, max(0.75, ood_prob))
        if (optical_tier == "optimal" and gate_report.tier == OpticalGateTierEnum.OPTIMAL)
        else min(0.70, max(0.45, ood_prob * 0.75))
    )

    runner = svc.edge_runner
    enable_hybrid_clahe = eff_mode == "mode_b" and max(img_w, img_h) >= 1600
    if runner.cfg.enable_clahe != enable_hybrid_clahe:
        temp_runner = IoTEdgeRunner(
            cfg=dataclass_replace(runner.cfg, enable_clahe=enable_hybrid_clahe),
            entrance_detector=runner.entrance_detector,
            micro_classifier=runner.micro_classifier,
            pathology_classifier=runner.pathology_classifier,
            brood_segmenter=runner.brood_segmenter,
            optical_gate=runner.optical_gate,
            cell_predictor=getattr(runner, "cell_predictor", None),
        )
        temp_runner._varroa_burst_history = runner._varroa_burst_history
        runner = temp_runner

    comb_found, comb_area_frac, comb_polygon, comb_mask = segment_comb_area(comb_rgb)
    comb_result = runner.run_comb_inspection(
        hive_id=hive_id,
        comb_rgb=comb_rgb,
        timestamp_s=time.time(),
        optical_quality_score=optical_quality,
        hive_type=hive_type,
        px_per_mm=explicit_px_per_mm,
    )

    # Layer-2 hexagonal cell-grid analyzer (CombCellAnalyzer or custom cell_predictor hook)
    pass1_census: Dict[str, int] = {c: 0 for c in PASS1_CELL_CENSUS_CLASSES}
    drone_brood_pct = 0.0
    calibrated_px_per_mm: Optional[float] = explicit_px_per_mm
    cell_predictor = getattr(runner, "cell_predictor", None)
    if callable(cell_predictor):
        try:
            cell_predictions: List[CellPrediction] = list(
                cell_predictor(comb_rgb, bee_boxes=comb_result.detections)
            )
        except TypeError:
            cell_predictions = list(cell_predictor(comb_rgb))
    elif getattr(svc, "cell_analyzer", None) is not None and (
        svc.cell_analyzer.cell_tile_detector is not None
    ):
        cell_report = svc.cell_analyzer.analyze(
            comb_rgb,
            bee_boxes=comb_result.detections,
            explicit_px_per_mm=explicit_px_per_mm,
        )
        cell_predictions = list(cell_report.cells)
        pass1_census = dict(cell_report.pass1_census_counts)
        drone_brood_pct = float(cell_report.drone_brood_pct)
        if explicit_px_per_mm is None and cell_report.calibrated_px_per_mm is not None:
            calibrated_px_per_mm = cell_report.calibrated_px_per_mm
    else:
        cell_predictions = []

    if cell_predictions and not any(pass1_census.values()):
        for cp in cell_predictions:
            canon = normalize_cell_label(cp.label, target="pass1")
            if canon in pass1_census:
                pass1_census[canon] += 1
        brood_cnt = (
            pass1_census["capped_worker_brood"]
            + pass1_census["open_larvae"]
            + pass1_census["eggs"]
            + pass1_census["drone_brood"]
        )
        drone_brood_pct = (
            round(100.0 * pass1_census["drone_brood"] / brood_cnt, 1)
            if brood_cnt > 0
            else 0.0
        )

    pre_scale = estimate_px_per_mm(
        comb_result.detections, cell_predictions, calibrated_px_per_mm
    )
    eff_px_mm = pre_scale.px_per_mm
    long_edge = max(img_w, img_h)
    pass3_scale_ok = (
        (eff_mode == "mode_b")
        and (long_edge >= 1600)
        and (eff_px_mm is not None)
        and (eff_px_mm >= 4.5)
    )

    filtered_detections = (
        list(comb_result.detections)
        if pass3_scale_ok
        else [
            d
            for d in comb_result.detections
            if normalize_pass3_class_name(d.class_name) not in PASS3_PATHOLOGY_CLASSES
        ]
    )

    # Evaluate native 128x128 px bee crops for Stage-2 Varroa & DWV localization (Mode B + >=4.5 px/mm only)
    mite_crops: List[MiteCropEvidenceSchema] = []
    candidate_mite_boxes: List[DetectionBox] = []
    candidate_dwv_boxes: List[DetectionBox] = []

    bee_boxes = [d for d in filtered_detections if d.class_name == "bee_body"]
    for idx, box in enumerate(bee_boxes[:12]):
        crop_arr = extract_native_bee_crop(comb_rgb, box, out_size=128)
        if runner.micro_classifier is not None:
            micro = runner.micro_classifier(crop_arr)
            v_prob = float(micro.phoretic_varroa)
            dwv_prob = float(micro.deformed_wing)
            cb_prob = float(micro.chalkbrood_debris)
        else:
            v_prob = float(comb_result.pathology_probs.get("varroa_visible", 0.0))
            dwv_prob = float(comb_result.pathology_probs.get("dwv_visible", 0.0))
            cb_prob = float(comb_result.pathology_probs.get("brood_anomaly", 0.0))

        # Only promote Stage-2 verified boxes above calibrated dot thresholds
        if v_prob >= DOT_CONF_THRESHOLDS["varroa_mite"]:
            candidate_mite_boxes.append(
                DetectionBox(
                    x1=box.x1,
                    y1=box.y1,
                    x2=box.x2,
                    y2=box.y2,
                    score=v_prob,
                    class_id=90,
                    class_name="varroa_mite",
                )
            )
        if dwv_prob >= DOT_CONF_THRESHOLDS["dwv_bee"]:
            candidate_dwv_boxes.append(
                DetectionBox(
                    x1=box.x1,
                    y1=box.y1,
                    x2=box.x2,
                    y2=box.y2,
                    score=dwv_prob,
                    class_id=91,
                    class_name="dwv_bee",
                )
            )

        # Cap thumbnail gallery payload to top 6 crops for rural 3G bandwidth (Mode B + >=4.5 px/mm only)
        if pass3_scale_ok and idx < 6:
            mite_crops.append(
                MiteCropEvidenceSchema(
                    id=f"crop-{idx + 1}",
                    imageDataUrl=_encode_rgb_data_url(crop_arr),
                    phoreticVarroaProb=round(v_prob, 4),
                    deformedWingProb=round(dwv_prob, 4),
                    chalkbroodProb=round(cb_prob, 4),
                    sourceBox=BoxCoordsSchema(
                        x1=box.x1, y1=box.y1, x2=box.x2, y2=box.y2
                    ),
                )
            )

    verified_mite_boxes = candidate_mite_boxes if pass3_scale_ok else []
    verified_dwv_boxes = candidate_dwv_boxes if pass3_scale_ok else []

    framesense_payload = build_framesense_dots(
        image_hw=(img_h, img_w),
        detections=filtered_detections,
        verified_mite_boxes=verified_mite_boxes,
        verified_dwv_boxes=verified_dwv_boxes,
        cell_predictions=cell_predictions,
        explicit_px_per_mm=calibrated_px_per_mm,
        pipeline_mode=eff_mode,
    )
    framesense_dict = framesense_payload.to_frontend_dict()
    if not pass3_scale_ok:
        suppressed_set = set(framesense_dict.get("suppressedCategories") or [])
        if candidate_mite_boxes:
            suppressed_set.add("varroa_mite")
        if candidate_dwv_boxes:
            suppressed_set.add("dwv_bee")
        pass3_to_dot_cat = {
            "varroa_mite": "varroa_mite",
            "deformed_wing_bee": "dwv_bee",
            "abnormal_larva": "suspected_disease_cell",
            "chalkbrood_mummy": "suspected_disease_cell",
            "wax_moth_gallery": "hive_pest",
        }
        for d in comb_result.detections:
            canon = normalize_pass3_class_name(d.class_name)
            if canon in pass3_to_dot_cat:
                suppressed_set.add(pass3_to_dot_cat[canon])
        framesense_dict["suppressedCategories"] = sorted(suppressed_set)
    framesense_schema = FrameSenseDotPayloadSchema.model_validate(framesense_dict)

    eff_px_mm = framesense_payload.scale.px_per_mm
    if eff_px_mm is not None:
        gate_report = optical_gate_eval.evaluate(
            comb_rgb,
            px_per_mm=eff_px_mm,
            force_mode=("mode_a" if eff_mode == "mode_a" else None),
        )
        if gate_report.tier == OpticalGateTierEnum.REJECTED:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail={
                    "message": "Optical quality gate rejected frame.",
                    "opticalGate": gate_report.to_frontend_dict(),
                },
            )

    gate_dict = gate_report.to_frontend_dict()
    if optical_tier == "fair" and gate_dict.get("tier") == "optimal":
        gate_dict["tier"] = "fair"
        gate_dict["alertEligible"] = False

    pass3_scale_ok = (
        (eff_mode == "mode_b")
        and (long_edge >= 1600)
        and (eff_px_mm is not None)
        and (eff_px_mm >= 4.5)
    )
    eggs_scale_ok = (
        (eff_mode == "mode_b")
        and (long_edge >= 1600)
        and (eff_px_mm is not None and eff_px_mm >= 8.0)
        and bool(gate_report.egg_cone_eligible)
    )
    synced_pass3_status: Dict[str, str] = dict(comb_result.pass3_target_status)
    for cls_name in PASS3_PATHOLOGY_CLASSES:
        synced_pass3_status[cls_name] = (
            "evaluated" if pass3_scale_ok else "INSUFFICIENT_RESOLUTION"
        )
    synced_pass3_status["eggs"] = (
        "evaluated" if eggs_scale_ok else "INSUFFICIENT_RESOLUTION"
    )

    gate_target_status: Dict[str, str] = dict(gate_dict.get("target_status") or {})
    gate_target_status["varroa_mite"] = synced_pass3_status["varroa_mite"]
    gate_target_status["abnormal_larva"] = synced_pass3_status["abnormal_larva"]
    gate_target_status["eggs"] = synced_pass3_status["eggs"]
    gate_dict["target_status"] = gate_target_status
    gate_dict["pipeline_mode"] = eff_mode
    if eff_mode == "mode_a":
        gate_dict["resolution_mode"] = "standard"
        gate_dict["degraded_resolution"] = True
        gate_dict["varroa_egg_confidence"] = "low"
    gate_dict["px_per_mm"] = round(eff_px_mm, 2) if eff_px_mm is not None else None
    gate_dict["egg_cone_eligible"] = eggs_scale_ok
    optical_gate_schema = OpticalGateReportSchema.model_validate(gate_dict)

    brood_schema = (
        BroodSoliditySchema(
            broodSolidityPct=round(comb_result.brood_report.brood_solidity_pct, 1),
            status=comb_result.brood_report.status,  # type: ignore[arg-type]
            rankedHypotheses=list(comb_result.brood_report.ranked_hypotheses),
            advisoryMessage=comb_result.brood_report.advisory_message,
            droneBroodPct=drone_brood_pct,
        )
        if comb_result.brood_report is not None
        else None
    )

    requires_disclosure = bool(
        comb_result.pathology_probs.get("varroa_visible", 0.0) >= 0.45
        or comb_result.pathology_probs.get("dwv_visible", 0.0) >= 0.45
        or framesense_payload.counts_by_category.get("varroa_mite", 0) > 0
        or framesense_payload.counts_by_category.get("suspected_disease_cell", 0) > 0
        or (
            comb_result.brood_report is not None
            and comb_result.brood_report.status == "colony_comb_stress_advisory"
        )
    )

    # Extract dedicated 128x128 native Queen Verification Crop when queen spotted
    q_rep = comb_result.queen_report
    queen_crop_url: Optional[str] = None
    queen_box_schema: Optional[BoxCoordsSchema] = None
    if q_rep and q_rep.queen_detected and q_rep.best_candidate is not None:
        qb = q_rep.best_candidate.box
        q_crop = extract_native_bee_crop(comb_rgb, qb, out_size=128, margin_ratio=0.22)
        queen_crop_url = _encode_rgb_data_url(q_crop)
        queen_box_schema = BoxCoordsSchema(x1=qb.x1, y1=qb.y1, x2=qb.x2, y2=qb.y2)

    queen_cell_type = (
        q_rep.queen_cell_type
        if (
            q_rep
            and q_rep.queen_cell_type
            in ("play_cup", "swarm_margin", "supersedure_or_emergency_face", "unknown")
        )
        else "unknown"
    )
    queen_schema = QueenAnalysisSchema(
        queenDetected=bool(q_rep and q_rep.queen_detected),
        queenProb=(
            round(q_rep.best_candidate.calibrated_prob, 4)
            if (q_rep and q_rep.best_candidate)
            else None
        ),
        retinueWorkerCount=(
            q_rep.best_candidate.retinue_worker_count
            if (q_rep and q_rep.best_candidate)
            else 0
        ),
        queenCropDataUrl=queen_crop_url,
        queenBox=queen_box_schema,
        queenCellCount=q_rep.queen_cell_count if q_rep else 0,
        queenCupCount=q_rep.queen_cup_count if q_rep else 0,
        queenCellType=queen_cell_type,  # type: ignore[arg-type]
        status=q_rep.status if q_rep else "not_visible_in_frame",  # type: ignore[arg-type]
        advisoryMessage=(
            q_rep.advisory_message
            if q_rep
            else "Queen not visible in this frame — normal on a single photo."
        ),
    )

    bc = comb_result.bee_count_report
    bee_count_schema = BeeCountSchema(
        totalVisibleBees=bc.total_visible_bees if bc else 0,
        workerCount=bc.worker_count if bc else 0,
        droneCount=bc.drone_count if bc else 0,
        queenCount=bc.queen_count if bc else 0,
        combCoveragePct=bc.comb_coverage_pct if bc else 0.0,
        crowdingLevel=bc.crowding_level if bc else "sparse",  # type: ignore[arg-type]
        liebefeldEstimatedMin=bc.liebefeld_estimated_min if bc else 0,
        liebefeldEstimatedMax=bc.liebefeld_estimated_max if bc else 0,
        droneRatioPct=bc.drone_ratio_pct if bc else 0.0,
        varroaPer100VisibleBees=bc.varroa_per_100_visible_bees if bc else None,
    )

    has_detector = svc.edge_runner.entrance_detector is not None
    has_cell_det = callable(cell_predictor) or (
        getattr(svc, "cell_analyzer", None) is not None
        and svc.cell_analyzer.cell_tile_detector is not None
    )
    has_pathology_clf = svc.edge_runner.pathology_classifier is not None
    has_brood_seg = svc.edge_runner.brood_segmenter is not None
    abstained = not (has_detector or has_cell_det or has_pathology_clf or has_brood_seg)

    conf_candidates = [d.score for d in filtered_detections] + [
        v for v in comb_result.pathology_probs.values() if v > 0.0
    ]
    if q_rep and q_rep.best_candidate is not None:
        conf_candidates.append(q_rep.best_candidate.calibrated_prob)
    peak_conf = max(conf_candidates, default=0.0)
    in_uncertainty_band = 0.55 <= peak_conf < 0.85
    queued_al = bool(
        abstained or comb_result.queued_for_active_learning or in_uncertainty_band
    )

    overlay_b64: Optional[str] = None
    if include_overlay:
        fs_cells = [
            CombCellDot(
                x_norm=max(0.0, min(1.0, c.cx / max(img_w, 1))),
                y_norm=max(0.0, min(1.0, c.cy / max(img_h, 1))),
                radius_norm=max(0.004, c.radius_px / max(img_w, img_h, 1)),
                cell_class=normalize_cell_label(c.label, target="pass1"),
                confidence=c.prob,
            )
            for c in cell_predictions
        ]
        fs_bees = [
            BeeCensusBox(
                x1_norm=max(0.0, min(1.0, d.x1 / max(img_w, 1))),
                y1_norm=max(0.0, min(1.0, d.y1 / max(img_h, 1))),
                x2_norm=max(0.0, min(1.0, d.x2 / max(img_w, 1))),
                y2_norm=max(0.0, min(1.0, d.y2 / max(img_h, 1))),
                caste=(
                    "queen"
                    if d.class_name == "queen_bee"
                    else ("drone" if d.class_name == "drone_bee" else "worker")
                ),
                confidence=d.score,
            )
            for d in filtered_detections
            if d.class_name in ("bee_body", "drone_bee", "queen_bee")
        ]
        fs_qcells = [
            QueenCellDetection(
                x1_norm=max(0.0, min(1.0, d.x1 / max(img_w, 1))),
                y1_norm=max(0.0, min(1.0, d.y1 / max(img_h, 1))),
                x2_norm=max(0.0, min(1.0, d.x2 / max(img_w, 1))),
                y2_norm=max(0.0, min(1.0, d.y2 / max(img_h, 1))),
                kind="queen_cup" if d.class_name == "queen_cup" else "queen_cell",
                confidence=d.score,
            )
            for d in filtered_detections
            if d.class_name in ("queen_cell", "capped_queen_cell", "queen_cup")
        ]
        issue_boxes = [
            {
                "x1": d.x1,
                "y1": d.y1,
                "x2": d.x2,
                "y2": d.y2,
                "label": normalize_pass3_class_name(d.class_name),
                "confidence": d.score,
            }
            for d in list(filtered_detections) + verified_mite_boxes + verified_dwv_boxes
            if (
                (
                    pass3_scale_ok
                    and normalize_pass3_class_name(d.class_name) in PASS3_PATHOLOGY_CLASSES
                )
                or d.class_name in ("small_hive_beetle", "ant", "wasp_predator")
                or (pass3_scale_ok and d.class_name == "dwv_bee")
            )
        ]
        fs_res = FrameSenseResult(
            comb_found=comb_found,
            comb_area_fraction=comb_area_frac,
            comb_polygon=comb_polygon,
            total_cells_detected=len(fs_cells),
            drone_brood_pct=drone_brood_pct,
            cells=fs_cells,
            queen_cells=fs_qcells,
            queen_cell_count=q_rep.queen_cell_count if q_rep else 0,
            queen_cup_count=q_rep.queen_cup_count if q_rep else 0,
            bee_boxes=fs_bees,
            total_bees=bc.total_visible_bees if bc else len(fs_bees),
            workers_count=bc.worker_count if bc else 0,
            drones_count=bc.drone_count if bc else 0,
            queen_detected=bool(q_rep and q_rep.queen_detected),
        )
        overlay_bytes = render_framesense_overlay(
            comb_rgb,
            fs_res,
            issues=issue_boxes,
            occluded_mask=(~comb_mask if comb_found else None),
            max_dim=1920,
            pipeline_mode=eff_mode,
        )
        overlay_b64 = base64.b64encode(overlay_bytes).decode("ascii")

    sample_id = f"smp-{hive_id}-{hive_type}-{lighting_bucket}-{uuid.uuid4().hex[:8]}"

    return CombTriageApiResponseSchema(
        sampleId=sample_id,
        hiveId=hive_id,
        tileCount=comb_result.tile_count,
        imageWidth=img_w,
        imageHeight=img_h,
        opticalGate=optical_gate_schema,
        detections=[
            DetectionBoxSchema(
                x1=d.x1,
                y1=d.y1,
                x2=d.x2,
                y2=d.y2,
                score=round(d.score, 4),
                className=d.class_name,
            )
            for d in filtered_detections
        ],
        miteCrops=mite_crops,
        pathologyProbs={
            k: round(v, 4) for k, v in comb_result.pathology_probs.items()
        },
        broodReport=brood_schema,
        queenAnalysis=queen_schema,
        beeCount=bee_count_schema,
        framesenseDots=framesense_schema,
        combPolygon=[[float(x), float(y)] for x, y in comb_polygon],
        droneBroodPct=drone_brood_pct,
        pass1CellCensus=pass1_census,
        overlayImageB64=overlay_b64,
        queuedForActiveLearning=queued_al,
        requiresClinicalDisclosure=requires_disclosure,
        clinicalDisclosure=CLINICAL_DISCLOSURE,
        abstained=abstained,
        modelInfo={
            "detectorLoaded": has_detector,
            "microClassifierLoaded": runner.micro_classifier is not None,
            "pathologyClassifierLoaded": has_pathology_clf,
            "broodSegmenterLoaded": has_brood_seg,
            "cellAnalyzerLoaded": has_cell_det,
            "pipelineMode": eff_mode,
            "pass3TargetStatus": synced_pass3_status,
        },
    )


# ---------------------------------------------------------------------------
# Endpoint 3: Grounded Bilingual CEBA Apiculture Copilot
# ---------------------------------------------------------------------------


@router.post(
    "/ai/triage/audio-clip",
    summary="Analyze 15s WAV/PCM16 audio clip with EdgeSoundPipelineV5 (PRD-04/PRD-07)",
)
async def triage_audio_clip(
    audio: UploadFile = File(...),
    hive_id: str = Form(...),
    local_hour: float = Form(12.0),
    ambient_temp_c: float = Form(28.0),
    sample_rate: int = Form(16000),
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> Dict[str, Any]:
    raw_bytes = await audio.read()
    if not raw_bytes or len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Audio upload must be non-empty and under 8 MB.",
        )

    # Support standard RIFF WAV as well as raw 16-bit signed PCM
    if raw_bytes[:4] == b"RIFF":
        try:
            with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
                sample_rate = wf.getframerate()
                n_channels = wf.getnchannels()
                pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
                if n_channels > 1:
                    pcm = pcm.reshape(-1, n_channels).mean(axis=1)
                waveform = pcm.astype(np.float64) / 32768.0
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed WAV audio upload.",
            ) from exc
    else:
        pcm = np.frombuffer(raw_bytes[: len(raw_bytes) - (len(raw_bytes) % 2)], dtype=np.int16)
        waveform = pcm.astype(np.float64) / 32768.0

    if waveform.size < 512:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Audio clip is too short for spectral analysis.",
        )

    now_s = time.time()
    sound_res = svc.sound_pipeline.process_window(
        hive_id=hive_id,
        waveform=waveform,
        timestamp_s=now_s,
        local_hour=local_hour,
        ambient_temp_c=ambient_temp_c,
        baseline=svc.get_sound_baseline(hive_id),
        propolis_monitor=svc.get_propolis_monitor(hive_id),
    )
    return {
        "hiveId": hive_id,
        "sampleRate": sample_rate,
        "durationSeconds": round(waveform.size / max(float(sample_rate), 1.0), 2),
        "quality": {
            "passed": sound_res.quality.passed,
            "qualityScore": round(sound_res.quality.quality_score, 4),
            "snrDb": round(sound_res.quality.snr_db, 2),
            "spectralFlatness": round(sound_res.quality.spectral_flatness, 4),
            "hnrDb": round(sound_res.quality.hnr_db, 2),
            "vadState": sound_res.quality.vad_state.value,
            "rejectionReasons": list(sound_res.quality.rejection_reasons),
        },
        "probabilities": {
            "primeSwarm500_600Hz": round(sound_res.prime_swarm_500_600hz_prob, 4),
            "queenTooting": round(sound_res.queen_tooting_prob, 4),
            "queenQuacking": round(sound_res.queen_quacking_prob, 4),
            "queenlessRoaring": round(sound_res.queenless_roaring_prob, 4),
            "robbingAgitation": round(sound_res.robbing_agitation_600_2000hz_prob, 4),
            "abscondingAgitation": round(sound_res.absconding_agitation_prob, 4),
        },
        "drift": {
            "overallZ": round(sound_res.drift.overall_z, 3),
            "robbingZ": round(sound_res.drift.robbing_z, 3),
            "recommendedDutyCycleMin": sound_res.drift.recommended_duty_cycle_min,
        },
        "ecoacoustic": {
            "aci": round(sound_res.features.aci, 3),
            "adi": round(sound_res.features.adi, 3),
            "spectralCentroidHz": round(sound_res.features.spectral_centroid_hz, 1),
        },
        "propolisOcclusionSuspected": sound_res.propolis_occlusion_suspected,
    }


@router.post(
    "/ai/copilot/analyze",
    response_model=CopilotAnalyzeResponse,
    summary="Run grounded EN/SW colony analysis bound to corroborated Fusion JSON",
)
async def analyze_hive_with_copilot(
    request: CopilotAnalyzeRequest,
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    rw_db: Optional[AsyncSession] = Depends(get_optional_rw_db_session),
    actor: str = Depends(require_authenticated_actor),
) -> CopilotAnalyzeResponse:
    if request.hive_id != request.grounded_snapshot.hive_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="hive_id does not match grounded_snapshot.hiveId.",
        )
    t0 = time.perf_counter()
    resp = svc.run_grounded_copilot(request)
    if rw_db is not None:
        await persist_copilot_analysis_log(
            rw_db,
            hive_id=request.hive_id,
            decision_id=request.grounded_snapshot.decision_id,
            actor_id=actor,
            locale=request.locale,
            workflow=request.workflow,
            question=request.question,
            grounded_snapshot=request.grounded_snapshot.model_dump(by_alias=True, mode="json"),
            answer=resp.answer,
            citations=[c.model_dump(mode="json") for c in resp.citations],
            requires_clinical_disclosure=resp.requires_clinical_disclosure,
            faithfulness_verified=resp.faithfulness_verified,
            fallback_used=resp.fallback_used,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )
        await rw_db.commit()
    return resp


# ---------------------------------------------------------------------------
# Endpoint 4: Offline 1-Tap Farmer Ground-Truth Verification & Queue
# ---------------------------------------------------------------------------


@router.get(
    "/active-learning/queue",
    summary="List pending active-learning samples awaiting 1-tap farmer verification",
)
def get_active_learning_queue(
    hive_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> Dict[str, Any]:
    items = svc.list_pending_active_learning_samples(hive_id=hive_id, limit=limit)
    return {"count": len(items), "items": items}


@router.post(
    "/active-learning/verify",
    response_model=ActiveLearningVerifyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ingest 1-tap offline farmer verification and COLOSS wash ground truth",
)
async def submit_active_learning_verification(
    request: ActiveLearningVerifyRequest,
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    rw_db: Optional[AsyncSession] = Depends(get_optional_rw_db_session),
    actor: str = Depends(require_authenticated_actor),
) -> ActiveLearningVerifyResponse:
    resolved = svc.resolve_verification_fields(request)
    if not resolved["sample_id"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Either 'sample_id' or 'item_id' is required.",
        )

    ver_id, stratum_key, wash_pct, risk_band = svc.store_verification(request)
    if rw_db is not None:
        captured_iso = (
            request.captured_at.isoformat() if request.captured_at is not None else None
        )
        await upsert_active_learning_verification(
            rw_db,
            sample_id=resolved["sample_id"],
            hive_id=resolved["hive_id"],
            hive_type=resolved["hive_type"],
            lighting_bucket=resolved["lighting_bucket"],
            stratum_key=stratum_key,
            verdict=resolved["verdict"],
            wash_mites_per_300_bees=request.wash_mites_per_300_bees,
            coloss_wash_infestation_pct=wash_pct,
            coloss_risk_band=risk_band,
            queen_or_eggs_seen=request.queen_or_eggs_seen,
            notes=resolved["notes"],
            verified_by_actor=actor,
            captured_at_iso=captured_iso,
            apiary_id=request.apiary_id,
        )
        await rw_db.commit()
    return ActiveLearningVerifyResponse(
        success=True,
        verification_id=ver_id,
        sample_id=resolved["sample_id"],
        hive_id=resolved["hive_id"],
        stratum_key=stratum_key,
        coloss_wash_infestation_pct=wash_pct,
        coloss_risk_band=risk_band,  # type: ignore[arg-type]
        stored_for_hive_disjoint_export=True,
        item=svc.get_verification_record(ver_id),
    )


# ---------------------------------------------------------------------------
# Endpoint 6: Hardware Ops, Propolis Health & Shadow Canary OTA (PRD-07 3.5)
# ---------------------------------------------------------------------------


@router.get(
    "/ops/hardware-status",
    summary="Inspect deployed edge node thermal mode, propolis health & shadow OTA canary",
)
def get_hardware_ops_status(
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> Dict[str, Any]:
    return svc.get_hardware_ops_status()


@router.post(
    "/ops/ota/rollback",
    summary="1-click rollback of active 10% shadow canary OTA rollout",
)
def rollback_shadow_canary_ota(
    reason: str = Query(default="manual_operator_rollback"),
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> Dict[str, Any]:
    return {"ota": svc.rollback_canary_ota(reason=reason)}


async def get_ro_db_session() -> AsyncIterator[AsyncSession]:
    """
    Dependency placeholder for the CloudNativePG `-ro` AsyncSession factory
    (configured with `statement_cache_size=0` for PgBouncer transaction pooling).
    Override in `backend/app/main.py` or pytest fixtures.
    """
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Read-only PostgreSQL session factory not wired.",
    )
    yield  # pragma: no cover


# ---------------------------------------------------------------------------
# Endpoint 5: Synchronized 4-Track Hive Phenology Timeline (PRD-07)
# ---------------------------------------------------------------------------


@router.get(
    "/hives/{hive_id}/analysis-timeline",
    response_model=HiveAnalysisTimelineResponseSchema,
    response_model_by_alias=True,
    summary="Fetch date_bin downsampled 4-track phenology timeline for a hive",
)
async def get_hive_analysis_timeline(
    hive_id: str,
    window: PhenologyWindow = Query(
        default="7d",
        description="Downsampling window: 24h (10m), 7d (1h), or 30d (3h).",
    ),
    end_at: Optional[datetime] = Query(
        default=None,
        description="Optional UTC upper bound for historical replay; defaults to now.",
    ),
    ro_db: AsyncSession = Depends(get_ro_db_session),
    _actor: str = Depends(require_authenticated_actor),
) -> HiveAnalysisTimelineResponseSchema:
    return await fetch_hive_analysis_timeline(
        ro_db=ro_db,
        hive_id=hive_id,
        window=window,
        end_at=end_at,
    )
