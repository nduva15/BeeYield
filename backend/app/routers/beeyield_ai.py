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
from datetime import datetime
import io
from pathlib import Path
import sys
import time
from typing import AsyncIterator, List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, UploadFile, status
import numpy as np
from sqlalchemy.ext.asyncio import AsyncSession

_BACKEND_DIR = str(Path(__file__).resolve().parents[2])
_REPO_ROOT = str(Path(__file__).resolve().parents[3])
for _p in (_REPO_ROOT, _BACKEND_DIR):
    if _p not in sys.path:
        sys.path.append(_p)

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None  # type: ignore

try:
    from app.repositories.timeline_query import fetch_hive_analysis_timeline
    from app.schemas.beeyield_ai import (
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
        OpticalGateTier,
        PhenologyDataPointSchema,
        PhenologyWindow,
        QueenAnalysisSchema,
    )
    from app.services.beeyield_ai_state import (
        BeeYieldAIService,
        get_beeyield_ai_service,
    )
except ImportError:  # pragma: no cover
    from backend.app.repositories.timeline_query import fetch_hive_analysis_timeline
    from backend.app.schemas.beeyield_ai import (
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
        OpticalGateTier,
        PhenologyDataPointSchema,
        PhenologyWindow,
        QueenAnalysisSchema,
    )
    from backend.app.services.beeyield_ai_state import (
        BeeYieldAIService,
        get_beeyield_ai_service,
    )

from ml.beehealth_ai.beehealth.framesense_dots import (  # noqa: E402
    DOT_CONF_THRESHOLDS,
    build_framesense_dots,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (  # noqa: E402
    DetectionBox,
    extract_native_bee_crop,
)
from ml.fusion.multimodal_fusion import (  # noqa: E402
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
    Lightweight bearer token hook. Replace with Keycloak JWKS verification
    enforcing Farmer / Agronomist / ML Ops RBAC claims in production.
    """
    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        if token:
            return token
    # Allow internal cluster / test override via FastAPI dependency_overrides
    return "anonymous-dev"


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
            detail=f"Invalid image upload: {exc}",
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
            detail=f"Invalid base64 PCM16 audio payload: {exc}",
        ) from exc


# ---------------------------------------------------------------------------
# Endpoint 1: Idempotent Edge Telemetry Ingestion + Multimodal Fusion
# ---------------------------------------------------------------------------


@router.post(
    "/edge/telemetry-bundle",
    response_model=EdgeTelemetryBatchResponse,
    summary="Ingest edge telemetry bundles and run PRD-05 Bayesian fusion",
)
def ingest_edge_telemetry_bundle(
    payload: EdgeTelemetryBatchRequest,
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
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
            sound_aci = sound_res.ecoacoustics.aci
            sound_adi = sound_res.ecoacoustics.adi
            sound_drift_z = sound_res.drift.max_abs_z_score
            sound_rejected = not sound_res.quality.accepted
            sound_rejection_reason = (
                sound_res.quality.rejection_reason if sound_rejected else None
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
    summary="Run server-side SAHI comb triage, 128px mite cropping, and brood solidity",
)
async def triage_comb_photo(
    image: UploadFile = File(...),
    hive_id: str = Form(...),
    hive_type: HiveType = Form("ktbh"),
    lighting_bucket: LightingBucket = Form("shade"),
    optical_tier: OpticalGateTier = Form("optimal"),
    tenengrad_score: float = Form(65.0),
    ood_prob: float = Form(0.90),
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> CombTriageApiResponseSchema:
    if optical_tier == "rejected":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Rejected optical quality frame cannot enter SAHI diagnostic inference.",
        )

    raw_bytes = await image.read()
    if not raw_bytes or len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image upload must be non-empty and under 8 MB.",
        )

    comb_rgb = _decode_upload_to_rgb(raw_bytes)
    img_h, img_w = int(comb_rgb.shape[0]), int(comb_rgb.shape[1])

    # PRD-01 Server-side Optical Quality & OOD Trust Boundary (localized EN/SW coaching on HTTP 422)
    from ml.beehealth_ai.beehealth.optical_gate import OpticalQualityGate

    server_gate_report = OpticalQualityGate().evaluate(comb_rgb)
    if not server_gate_report.passed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": server_gate_report.coaching_en,
                "opticalGate": server_gate_report.to_frontend_dict(),
            },
        )
    optical_quality = float(server_gate_report.quality_score)

    comb_result = svc.edge_runner.run_comb_inspection(
        hive_id=hive_id,
        comb_rgb=comb_rgb,
        timestamp_s=time.time(),
        optical_quality_score=optical_quality,
        hive_type=hive_type,
    )

    # Extract up to 6 native 128x128 px bee crops for visual Varroa verification
    mite_crops: List[MiteCropEvidenceSchema] = []
    verified_mite_boxes: List[DetectionBox] = []
    verified_dwv_boxes: List[DetectionBox] = []
    bee_boxes = [d for d in comb_result.detections if d.class_name == "bee_body"][:6]
    for idx, box in enumerate(bee_boxes):
        crop_arr = extract_native_bee_crop(comb_rgb, box, out_size=128)
        if svc.edge_runner.micro_classifier is not None:
            micro = svc.edge_runner.micro_classifier(crop_arr)
            v_prob, dwv_prob, cb_prob = (
                micro.phoretic_varroa,
                micro.deformed_wing,
                micro.chalkbrood_debris,
            )
            if v_prob >= DOT_CONF_THRESHOLDS["varroa_mite"]:
                verified_mite_boxes.append(
                    DetectionBox(
                        x1=box.x1,
                        y1=box.y1,
                        x2=box.x2,
                        y2=box.y2,
                        score=float(v_prob),
                        class_id=box.class_id,
                        class_name="varroa",
                    )
                )
            if dwv_prob >= DOT_CONF_THRESHOLDS["dwv_bee"]:
                verified_dwv_boxes.append(
                    DetectionBox(
                        x1=box.x1,
                        y1=box.y1,
                        x2=box.x2,
                        y2=box.y2,
                        score=float(dwv_prob),
                        class_id=box.class_id,
                        class_name="dwv_bee",
                    )
                )
        else:
            v_prob = comb_result.pathology_probs.get("varroa_visible", 0.0)
            dwv_prob = comb_result.pathology_probs.get("dwv_visible", 0.0)
            cb_prob = comb_result.pathology_probs.get("brood_anomaly", 0.0)

        mite_crops.append(
            MiteCropEvidenceSchema(
                id=f"crop-{idx + 1}",
                imageDataUrl=_encode_rgb_data_url(crop_arr),
                phoreticVarroaProb=round(float(v_prob), 4),
                deformedWingProb=round(float(dwv_prob), 4),
                chalkbroodProb=round(float(cb_prob), 4),
                sourceBox=BoxCoordsSchema(
                    x1=box.x1, y1=box.y1, x2=box.x2, y2=box.y2
                ),
            )
        )

    brood_schema = (
        BroodSoliditySchema(
            broodSolidityPct=round(comb_result.brood_report.brood_solidity_pct, 1),
            status=comb_result.brood_report.status,  # type: ignore[arg-type]
            rankedHypotheses=list(comb_result.brood_report.ranked_hypotheses),
            advisoryMessage=comb_result.brood_report.advisory_message,
        )
        if comb_result.brood_report is not None
        else None
    )

    requires_disclosure = bool(
        comb_result.pathology_probs.get("varroa_visible", 0.0) >= 0.45
        or comb_result.pathology_probs.get("dwv_visible", 0.0) >= 0.45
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

    framesense_dot_payload = build_framesense_dots(
        image_hw=(img_h, img_w),
        detections=comb_result.detections,
        verified_mite_boxes=verified_mite_boxes,
        verified_dwv_boxes=verified_dwv_boxes,
    )
    framesense_dots_schema = FrameSenseDotPayloadSchema.model_validate(
        framesense_dot_payload.to_frontend_dict()
    )

    sample_id = f"smp-{hive_id}-{hive_type}-{lighting_bucket}-{uuid.uuid4().hex[:8]}"

    return CombTriageApiResponseSchema(
        sampleId=sample_id,
        hiveId=hive_id,
        tileCount=comb_result.tile_count,
        imageWidth=img_w,
        imageHeight=img_h,
        detections=[
            DetectionBoxSchema(
                x1=d.x1,
                y1=d.y1,
                x2=d.x2,
                y2=d.y2,
                score=round(d.score, 4),
                className=d.class_name,
            )
            for d in comb_result.detections
        ],
        miteCrops=mite_crops,
        pathologyProbs={
            k: round(v, 4) for k, v in comb_result.pathology_probs.items()
        },
        broodReport=brood_schema,
        queenAnalysis=queen_schema,
        beeCount=bee_count_schema,
        framesenseDots=framesense_dots_schema,
        queuedForActiveLearning=comb_result.queued_for_active_learning,
        requiresClinicalDisclosure=requires_disclosure,
    )


# ---------------------------------------------------------------------------
# Endpoint 3: Grounded Bilingual CEBA Apiculture Copilot
# ---------------------------------------------------------------------------


@router.post(
    "/ai/copilot/analyze",
    response_model=CopilotAnalyzeResponse,
    summary="Run grounded EN/SW colony analysis bound to corroborated Fusion JSON",
)
def analyze_hive_with_copilot(
    request: CopilotAnalyzeRequest,
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> CopilotAnalyzeResponse:
    if request.hive_id != request.grounded_snapshot.hive_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="hive_id does not match grounded_snapshot.hiveId.",
        )
    return svc.run_grounded_copilot(request)


# ---------------------------------------------------------------------------
# Endpoint 4: Offline 1-Tap Farmer Ground-Truth Verification
# ---------------------------------------------------------------------------


@router.post(
    "/active-learning/verify",
    response_model=ActiveLearningVerifyResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ingest 1-tap offline farmer verification and COLOSS wash ground truth",
)
def submit_active_learning_verification(
    request: ActiveLearningVerifyRequest,
    svc: BeeYieldAIService = Depends(get_beeyield_ai_service),
    _actor: str = Depends(require_authenticated_actor),
) -> ActiveLearningVerifyResponse:
    ver_id, stratum_key, wash_pct, risk_band = svc.store_verification(request)
    return ActiveLearningVerifyResponse(
        verification_id=ver_id,
        sample_id=request.sample_id,
        hive_id=request.hive_id,
        stratum_key=stratum_key,
        coloss_wash_infestation_pct=wash_pct,
        coloss_risk_band=risk_band,  # type: ignore[arg-type]
        stored_for_hive_disjoint_export=True,
    )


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
