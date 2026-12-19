"""Pydantic v2 schemas for PRD-07 BeeYield Software AI & Analysis API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional, Tuple, Union
from pydantic import BaseModel, ConfigDict, Field, field_validator


AppLocale = Literal["en", "sw"]
HiveType = Literal["langstroth", "ktbh", "log"]
LightingBucket = Literal["dawn", "noon_glare", "shade", "dusk"]
OpticalGateTier = Literal["optimal", "fair", "rejected"]
QueenCellType = Literal[
    "play_cup", "swarm_margin", "supersedure_or_emergency_face", "unknown"
]
VerificationVerdict = Literal["confirmed", "false_alarm", "unsure"]
ThermalModeLiteral = Literal["nominal", "throttled", "suspended", "night_sleep"]
CopilotWorkflow = Literal[
    "triage_briefing", "root_cause_trend", "ipm_playbook", "custom"
]


# ---------------------------------------------------------------------------
# 1. Edge Telemetry Bundle (/api/v1/edge/telemetry-bundle)
# ---------------------------------------------------------------------------


class EdgeVisionPayload(BaseModel):
    available: bool = False
    quality_score: float = Field(default=0.0, ge=0.0, le=1.0)
    varroa_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    dwv_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    mites_per_100_bees_ile: float = Field(default=0.0, ge=0.0)
    varroa_confirmed_bursts: int = Field(default=0, ge=0, le=5)
    ant_intrusion_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    shb_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    predator_wasp_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    robbing_fighting_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    bearding_turbulence_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    pollen_return_ratio: Optional[float] = Field(default=None, ge=0.0)
    forager_flux_ratio: Optional[float] = Field(default=None, ge=0.0)
    brood_solidity_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    queen_status: Optional[
        Literal["queen_confirmed_visual", "queen_cells_spotted", "not_visible_in_frame"]
    ] = None
    queen_confirmed_prob: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    queen_cell_count: int = Field(default=0, ge=0, le=50)


class EdgeSoundPayload(BaseModel):
    available: bool = False
    quality_score: float = Field(default=0.0, ge=0.0, le=1.0)
    prime_swarm_500_600hz_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    queen_tooting_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    queen_quacking_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    queenless_roaring_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    robbing_agitation_600_2000hz_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    robbing_z_score: float = 0.0
    absconding_agitation_prob: float = Field(default=0.0, ge=0.0, le=1.0)
    is_daytime: bool = True


class EdgeTelemetryBundleItem(BaseModel):
    bundle_id: str = Field(..., min_length=4, max_length=128)
    device_id: str = Field(..., min_length=2, max_length=64)
    hive_id: str = Field(..., min_length=2, max_length=64)
    timestamp_s: float = Field(..., gt=0)
    local_hour: float = Field(default=12.0, ge=0.0, lt=24.0)
    ambient_temp_c: float = Field(default=28.0, ge=-10.0, le=65.0)
    thermal_mode: ThermalModeLiteral = "nominal"
    soc_temp_c: Optional[float] = None
    battery_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)

    # Pre-scored edge modalities OR raw streams for gateway/cloud processing
    vision: Optional[EdgeVisionPayload] = None
    sound: Optional[EdgeSoundPayload] = None
    audio_pcm16_b64: Optional[str] = Field(
        default=None,
        description="Optional base64 16 kHz mono signed PCM16 clip run via EdgeSoundPipelineV5.",
    )

    # PLIP Scale & ApiSense time-series windows
    hourly_weights_kg: List[float] = Field(default_factory=list)
    recent_subhourly_kg: List[Tuple[float, float]] = Field(default_factory=list)
    weight_sensor_quality: float = Field(default=1.0, ge=0.0, le=1.0)

    hourly_internal_c: List[float] = Field(default_factory=list)
    hourly_external_c: List[float] = Field(default_factory=list)
    recent_internal_5min_c: List[float] = Field(default_factory=list)
    thermal_sensor_quality: float = Field(default=1.0, ge=0.0, le=1.0)


class EdgeTelemetryBatchRequest(BaseModel):
    bundles: List[EdgeTelemetryBundleItem] = Field(..., min_length=1, max_length=50)


class FusionDecisionResultSchema(BaseModel):
    bundle_id: str
    decision_id: str
    hive_id: str
    timestamp_s: float
    idempotent_replay: bool = False
    status: str
    severity: str
    fused_probability: float
    active_modalities: List[str]
    disagreement_score: float
    corroborated: bool
    route_to_active_learning: bool
    recommended_action: str
    sms_dispatched: bool
    sms_suppression_reason: Optional[str] = None
    propolis_maintenance_flagged: bool = False
    recommended_audio_duty_cycle_min: Optional[int] = None
    evidence: Dict[str, Any] = Field(default_factory=dict)
    clinical_disclosure: Optional[str] = None


class EdgeTelemetryBatchResponse(BaseModel):
    processed_count: int
    results: List[FusionDecisionResultSchema]


# ---------------------------------------------------------------------------
# 2. Comb Photo Triage (/api/v1/ai/triage/comb-photo)
#    CamelCase aliases match CombTriageApiResponse in beevision-offline-db.ts
# ---------------------------------------------------------------------------


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class BoxCoordsSchema(CamelModel):
    x1: float
    y1: float
    x2: float
    y2: float


class DetectionBoxSchema(BoxCoordsSchema):
    score: float
    class_name: str = Field(..., alias="className")


class MiteCropEvidenceSchema(CamelModel):
    id: str
    image_data_url: str = Field(..., alias="imageDataUrl")
    phoretic_varroa_prob: float = Field(..., alias="phoreticVarroaProb")
    deformed_wing_prob: float = Field(..., alias="deformedWingProb")
    chalkbrood_prob: float = Field(..., alias="chalkbroodProb")
    source_box: BoxCoordsSchema = Field(..., alias="sourceBox")


class BroodSoliditySchema(CamelModel):
    brood_solidity_pct: float = Field(..., alias="broodSolidityPct")
    status: Literal["healthy_solid", "monitor", "colony_comb_stress_advisory"]
    ranked_hypotheses: List[str] = Field(..., alias="rankedHypotheses")
    advisory_message: str = Field(..., alias="advisoryMessage")
    drone_brood_pct: float = Field(default=0.0, alias="droneBroodPct")


class QueenAnalysisSchema(CamelModel):
    queen_detected: bool = Field(..., alias="queenDetected")
    queen_prob: Optional[float] = Field(default=None, alias="queenProb")
    retinue_worker_count: int = Field(default=0, alias="retinueWorkerCount")
    queen_crop_data_url: Optional[str] = Field(default=None, alias="queenCropDataUrl")
    queen_box: Optional[BoxCoordsSchema] = Field(default=None, alias="queenBox")
    queen_cell_count: int = Field(default=0, alias="queenCellCount")
    queen_cup_count: int = Field(default=0, alias="queenCupCount")
    queen_cell_type: QueenCellType = Field(default="unknown", alias="queenCellType")
    status: Literal[
        "queen_confirmed_visual", "queen_cells_spotted", "not_visible_in_frame"
    ]
    advisory_message: str = Field(..., alias="advisoryMessage")


class BeeCountSchema(CamelModel):
    total_visible_bees: int = Field(..., alias="totalVisibleBees")
    worker_count: int = Field(..., alias="workerCount")
    drone_count: int = Field(..., alias="droneCount")
    queen_count: int = Field(..., alias="queenCount")
    comb_coverage_pct: float = Field(..., alias="combCoveragePct")
    crowding_level: Literal["sparse", "moderate", "crowded_occluded"] = Field(
        ..., alias="crowdingLevel"
    )
    liebefeld_estimated_min: int = Field(..., alias="liebefeldEstimatedMin")
    liebefeld_estimated_max: int = Field(..., alias="liebefeldEstimatedMax")
    drone_ratio_pct: float = Field(..., alias="droneRatioPct")
    varroa_per_100_visible_bees: Optional[float] = Field(
        default=None, alias="varroaPer100VisibleBees"
    )


class BilingualGuidanceSchema(BaseModel):
    en: Optional[str] = None
    sw: Optional[str] = None


FrameSenseScaleGuidanceSchema = BilingualGuidanceSchema


class OpticalGateReportSchema(CamelModel):
    tier: OpticalGateTier
    alert_eligible: bool = Field(default=False, alias="alertEligible")
    quality_score: Optional[float] = Field(default=None, alias="qualityScore")
    tenengrad_score: float = Field(..., alias="tenengradScore")
    glare_pct: float = Field(..., alias="glarePct")
    shadow_pct: float = Field(..., alias="shadowPct")
    clipped_pct: float = Field(..., alias="clippedPct")
    mean_luminance: float = Field(..., alias="meanLuminance")
    median_michelson_contrast: Optional[float] = Field(
        default=None, alias="medianMichelsonContrast"
    )
    partial_shade_spread: Optional[float] = Field(
        default=None, alias="partialShadeSpread"
    )
    harsh_partial_shade: Optional[bool] = Field(
        default=None, alias="harshPartialShade"
    )
    ood_bee_comb_prob: float = Field(..., alias="oodBeeCombProb")
    ood_source: Optional[str] = Field(default=None, alias="oodSource")
    latency_ms: Optional[float] = Field(default=None, alias="latencyMs")
    cause_code: str = Field(..., alias="causeCode")
    coaching: BilingualGuidanceSchema
    resolution_mode: Literal["standard", "hd"] = "hd"
    degraded_resolution: bool = False
    varroa_egg_confidence: Literal["normal", "low"] = "normal"
    resolution_advisory: Optional[str] = None
    pipeline_mode: Literal["mode_a", "mode_b"] = "mode_b"
    target_status: Dict[str, str] = Field(default_factory=dict)
    px_per_mm: Optional[float] = None
    egg_cone_eligible: bool = False


class FrameSenseScaleSchema(CamelModel):
    px_per_mm: Optional[float] = Field(default=None, alias="pxPerMm")
    method: str
    can_detect_bees: bool = Field(..., alias="canDetectBees")
    can_detect_mites_and_lesions: bool = Field(..., alias="canDetectMitesAndLesions")
    can_detect_eggs: bool = Field(..., alias="canDetectEggs")
    egg_parallax_zone_radius_norm: float = Field(
        ..., alias="eggParallaxZoneRadiusNorm"
    )
    guidance: BilingualGuidanceSchema


class FrameSenseDotSchema(CamelModel):
    id: str
    layer: Literal["organisms", "threats", "brood_health", "stores"]
    category: str
    x_norm: float = Field(..., alias="xNorm", ge=0.0, le=1.0)
    y_norm: float = Field(..., alias="yNorm", ge=0.0, le=1.0)
    calibrated_prob: float = Field(..., alias="calibratedProb", ge=0.0, le=1.0)
    label_en: str = Field(..., alias="labelEn")
    label_sw: str = Field(..., alias="labelSw")
    requires_physical_confirmation: bool = Field(
        default=False, alias="requiresPhysicalConfirmation"
    )
    source_box: Optional[BoxCoordsSchema] = Field(default=None, alias="sourceBox")
    sub_label: Optional[str] = Field(default=None, alias="subLabel")


class FrameSenseColonyHealthSchema(CamelModel):
    visible_bees: int = Field(..., alias="visibleBees")
    queen_spotted: bool = Field(..., alias="queenSpotted")
    eggs_confirmed: Union[bool, Literal["move_closer_macro_required"]] = Field(
        ..., alias="eggsConfirmed"
    )
    healthy_brood_cells: int = Field(..., alias="healthyBroodCells")
    drone_brood_cells: int = Field(default=0, alias="droneBroodCells")
    drone_brood_pct: float = Field(default=0.0, alias="droneBroodPct")
    suspected_disease_cells: int = Field(..., alias="suspectedDiseaseCells")
    verified_mite_dots: int = Field(..., alias="verifiedMiteDots")
    brood_cell_health_ratio: Optional[float] = Field(
        default=None, alias="broodCellHealthRatio"
    )
    brood_solidity_pct: Optional[float] = Field(
        default=None, alias="broodSolidityPct"
    )


class FrameSenseDotPayloadSchema(CamelModel):
    image_width: int = Field(..., alias="imageWidth")
    image_height: int = Field(..., alias="imageHeight")
    scale: FrameSenseScaleSchema
    counts_by_category: Dict[str, int] = Field(..., alias="countsByCategory")
    colony_health_indicators: FrameSenseColonyHealthSchema = Field(
        ..., alias="colonyHealthIndicators"
    )
    suppressed_categories: List[str] = Field(
        default_factory=list, alias="suppressedCategories"
    )
    dots: List[FrameSenseDotSchema]


class CombTriageApiResponseSchema(CamelModel):
    sample_id: str = Field(..., alias="sampleId")
    hive_id: str = Field(..., alias="hiveId")
    tile_count: int = Field(..., alias="tileCount")
    image_width: int = Field(..., alias="imageWidth")
    image_height: int = Field(..., alias="imageHeight")
    optical_gate: Optional[OpticalGateReportSchema] = Field(
        default=None, alias="opticalGate"
    )
    detections: List[DetectionBoxSchema] = Field(default_factory=list)
    mite_crops: List[MiteCropEvidenceSchema] = Field(
        default_factory=list, alias="miteCrops"
    )
    pathology_probs: Dict[str, float] = Field(
        default_factory=dict, alias="pathologyProbs"
    )
    brood_report: Optional[BroodSoliditySchema] = Field(
        default=None, alias="broodReport"
    )
    queen_analysis: QueenAnalysisSchema = Field(..., alias="queenAnalysis")
    bee_count: BeeCountSchema = Field(..., alias="beeCount")
    framesense_dots: FrameSenseDotPayloadSchema = Field(..., alias="framesenseDots")
    comb_polygon: List[List[float]] = Field(default_factory=list, alias="combPolygon")
    drone_brood_pct: float = Field(default=0.0, alias="droneBroodPct")
    pass1_cell_census: Dict[str, int] = Field(
        default_factory=dict, alias="pass1CellCensus"
    )
    overlay_image_b64: Optional[str] = Field(default=None, alias="overlayImageB64")
    queued_for_active_learning: bool = Field(..., alias="queuedForActiveLearning")
    requires_clinical_disclosure: bool = Field(
        default=True, alias="requiresClinicalDisclosure"
    )
    clinical_disclosure: Optional[str] = Field(
        default=None, alias="clinicalDisclosure"
    )
    abstained: bool = False
    model_info: Dict[str, Any] = Field(default_factory=dict, alias="modelInfo")


# ---------------------------------------------------------------------------
# 3. Grounded AI Copilot (/api/v1/ai/copilot/analyze)
# ---------------------------------------------------------------------------


class HiveSnapshotMetricsSchema(CamelModel):
    wcraw_g_per_day: Optional[float] = Field(default=None, alias="wcrawGPerDay")
    negative_wcraw_days: Optional[int] = Field(default=None, alias="negativeWcrawDays")
    wa_amplitude_kg: Optional[float] = Field(default=None, alias="waAmplitudeKg")
    thermoregulation_index: Optional[float] = Field(
        default=None, alias="thermoregulationIndex"
    )
    brood_temp_c: Optional[float] = Field(default=None, alias="broodTempC")
    ferrari_temp_drop_c: Optional[float] = Field(
        default=None, alias="ferrariTempDropC"
    )
    roaring_hours: Optional[float] = Field(default=None, alias="roaringHours")
    ile_mites_per_100_bees: Optional[float] = Field(
        default=None, alias="ileMitesPer100Bees"
    )
    confirmed_varroa_bursts: Optional[int] = Field(
        default=None, alias="confirmedVarroaBursts"
    )
    brood_solidity_pct: Optional[float] = Field(default=None, alias="broodSolidityPct")
    pollen_return_ratio: Optional[float] = Field(
        default=None, alias="pollenReturnRatio"
    )
    forager_flux_ratio: Optional[float] = Field(default=None, alias="foragerFluxRatio")


class HiveFusionSnapshotSchema(CamelModel):
    decision_id: str = Field(..., alias="decisionId")
    hive_id: str = Field(..., alias="hiveId")
    hive_name: str = Field(..., alias="hiveName")
    hive_type: HiveType = Field(..., alias="hiveType")
    timestamp_iso: str = Field(..., alias="timestampIso")
    status: str
    severity: str
    fused_probability: float = Field(..., alias="fusedProbability", ge=0.0, le=1.0)
    active_modalities: List[str] = Field(..., alias="activeModalities")
    disagreement_score: float = Field(default=0.0, alias="disagreementScore")
    corroborated: bool
    recommended_action: str = Field(..., alias="recommendedAction")
    thermal_mode: ThermalModeLiteral = Field(default="nominal", alias="thermalMode")
    metrics: HiveSnapshotMetricsSchema = Field(
        default_factory=HiveSnapshotMetricsSchema
    )


class CopilotAnalyzeRequest(BaseModel):
    hive_id: str
    decision_id: str
    locale: AppLocale = "en"
    workflow: CopilotWorkflow = "triage_briefing"
    question: str = Field(..., min_length=1, max_length=1000)
    grounded_snapshot: HiveFusionSnapshotSchema


class CopilotCitationSchema(BaseModel):
    metric: str
    value: str


class CopilotAnalyzeResponse(BaseModel):
    hive_id: str
    decision_id: str
    locale: AppLocale
    answer: str
    citations: List[CopilotCitationSchema]
    requires_clinical_disclosure: bool
    clinical_disclosure: Optional[str] = None
    faithfulness_verified: bool
    policy_override_blocked: bool = True


# ---------------------------------------------------------------------------
# 4. Offline 1-Tap Ground-Truth Verification (/api/v1/active-learning/verify)
# ---------------------------------------------------------------------------


class ActiveLearningVerifyRequest(BaseModel):
    item_id: Optional[str] = Field(default=None, min_length=1, max_length=128)
    sample_id: Optional[str] = Field(default=None, min_length=1, max_length=128)
    hive_id: Optional[str] = Field(default=None, max_length=64)
    apiary_id: Optional[str] = Field(default=None, max_length=64)
    hive_type: HiveType = "ktbh"
    lighting_bucket: LightingBucket = "shade"
    verdict: Optional[VerificationVerdict] = None
    verified_label: Optional[str] = Field(default=None, min_length=1, max_length=128)
    is_true_positive: Optional[bool] = None
    verified_by: str = "farmer"
    wash_mites_per_300_bees: Optional[int] = Field(default=None, ge=0, le=300)
    alcohol_wash_mites_per_100: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    queen_or_eggs_seen: Optional[bool] = None
    ceba_finding: Optional[str] = None
    notes: str = Field(default="", max_length=500)
    farmer_notes: Optional[str] = Field(default=None, max_length=500)
    captured_at: Optional[datetime] = None

    @field_validator("lighting_bucket", mode="before")
    @classmethod
    def _normalize_legacy_lighting_bucket(cls, value: Any) -> Any:
        if value is None:
            return "shade"
        if isinstance(value, str):
            norm = value.strip().lower()
            if norm == "noon":
                return "noon_glare"
            return norm
        return value

    @field_validator("hive_type", mode="before")
    @classmethod
    def _normalize_hive_type(cls, value: Any) -> Any:
        if value is None:
            return "ktbh"
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("notes", mode="before")
    @classmethod
    def _coerce_null_notes(cls, value: Any) -> Any:
        if value is None:
            return ""
        return value


class ActiveLearningVerifyResponse(BaseModel):
    success: bool = True
    verification_id: str
    sample_id: str
    hive_id: str
    stratum_key: str
    coloss_wash_infestation_pct: Optional[float] = None
    coloss_risk_band: Optional[Literal["acceptable", "caution", "treatment_urgent"]] = None
    stored_for_hive_disjoint_export: bool = True
    item: Optional[Dict[str, Any]] = None


# ---------------------------------------------------------------------------
# 5. Synchronized 4-Track Phenology Timeline
#    (GET /api/v1/hives/{hive_id}/analysis-timeline?window=24h|7d|30d)
# ---------------------------------------------------------------------------


PhenologyWindow = Literal["24h", "7d", "30d"]
PhenologyWindowLiteral = PhenologyWindow


class PhenologyDataPointSchema(CamelModel):
    """Exact camelCase contract for PhenologyDataPoint in HivePhenologyTimeline.tsx."""

    timestamp_ms: int = Field(..., alias="timestampMs")

    # Track 1: PLIP Scale Weight Phenology (Meikle 25h detrending)
    raw_weight_kg: Optional[float] = Field(default=None, alias="rawWeightKg")
    running_avg_25h_kg: Optional[float] = Field(default=None, alias="runningAvg25hKg")
    wcraw_g_per_day: Optional[float] = Field(default=None, alias="wcrawGPerDay")
    wa_amplitude_kg: Optional[float] = Field(default=None, alias="waAmplitudeKg")
    sudden_exodus_event: bool = Field(default=False, alias="suddenExodusEvent")
    exodus_drop_kg: Optional[float] = Field(default=None, alias="exodusDropKg")

    # Track 2: ApiSense Brood Thermoregulation (Meikle Ta/TI & Ferrari drop)
    brood_temp_c: Optional[float] = Field(default=None, alias="broodTempC")
    external_temp_c: Optional[float] = Field(default=None, alias="externalTempC")
    thermoregulation_index: Optional[float] = Field(
        default=None, alias="thermoregulationIndex"
    )
    ferrari_thermal_drop_event: bool = Field(
        default=False, alias="ferrariThermalDropEvent"
    )

    # Track 3: Edge Sound v5.0 Bioacoustics
    audio_drift_z: Optional[float] = Field(default=None, alias="audioDriftZ")
    aci: Optional[float] = None
    adi: Optional[float] = None
    audio_rejected: bool = Field(default=False, alias="audioRejected")
    audio_rejection_reason: Optional[str] = Field(
        default=None, alias="audioRejectionReason"
    )
    ferrari_swarm_500hz_event: bool = Field(
        default=False, alias="ferrariSwarm500HzEvent"
    )
    michelsen_piping_event: bool = Field(default=False, alias="michelsenPipingEvent")

    # Track 4: BeeVision v3.0 Entrance & Comb Visual Biometrics
    ile_mites_per_100_bees: Optional[float] = Field(
        default=None, alias="ileMitesPer100Bees"
    )
    forager_flux_per_min: Optional[float] = Field(
        default=None, alias="foragerFluxPerMin"
    )
    pollen_return_pct: Optional[float] = Field(default=None, alias="pollenReturnPct")
    brood_solidity_pct: Optional[float] = Field(default=None, alias="broodSolidityPct")


class ActiveDecisionSummarySchema(CamelModel):
    decision_id: str = Field(..., alias="decisionId")
    status: str
    severity: str
    fused_probability: float = Field(..., alias="fusedProbability")
    active_modalities: List[str] = Field(..., alias="activeModalities")
    corroborated: bool
    recommended_action: str = Field(..., alias="recommendedAction")
    evaluated_at_iso: str = Field(..., alias="evaluatedAtIso")


class HiveAnalysisTimelineResponseSchema(CamelModel):
    hive_id: str = Field(..., alias="hiveId")
    window: PhenologyWindow
    bucket_stride: str = Field(..., alias="bucketStride")
    window_start_iso: str = Field(..., alias="windowStartIso")
    window_end_iso: str = Field(..., alias="windowEndIso")
    active_decision: Optional[ActiveDecisionSummarySchema] = Field(
        default=None, alias="activeDecision"
    )
    points: List[PhenologyDataPointSchema]
