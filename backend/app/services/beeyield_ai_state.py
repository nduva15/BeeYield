"""
PRD-07 Stateful Orchestration Service:
- Per-hive persistence for HivePersistenceState, CircadianAcousticBaseline,
  and PropolisHealthMonitor (drop-in interface for PostgreSQL / Redis).
- Idempotent telemetry bundle replay cache.
- 6-hour SMS cooldown governance (zero SMS for watch_list / active_learning;
  bypass cooldown only on swarm_urgent -> swarm_departed escalation).
- Synchronized 4-track phenology timeline downsampling (10m / 1h / 3h buckets).
- Grounded bilingual (EN/SW) copilot responder with automated numerical
  faithfulness verification against the FusionDecision JSON.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import sys
import time
from typing import Any, Callable, Dict, List, Optional, Tuple
import uuid

_BACKEND_DIR = str(Path(__file__).resolve().parents[2])
_REPO_ROOT = str(Path(__file__).resolve().parents[3])
for _p in (_REPO_ROOT, _BACKEND_DIR):
    if _p not in sys.path:
        sys.path.append(_p)

try:
    from app.schemas.beeyield_ai import (
        ActiveLearningVerifyRequest,
        CopilotAnalyzeRequest,
        CopilotAnalyzeResponse,
        CopilotCitationSchema,
        FusionDecisionResultSchema,
        HiveFusionSnapshotSchema,
        PhenologyDataPointSchema,
        PhenologyWindowLiteral,
    )
except ImportError:  # pragma: no cover
    from backend.app.schemas.beeyield_ai import (
        ActiveLearningVerifyRequest,
        CopilotAnalyzeRequest,
        CopilotAnalyzeResponse,
        CopilotCitationSchema,
        FusionDecisionResultSchema,
        HiveFusionSnapshotSchema,
        PhenologyDataPointSchema,
        PhenologyWindowLiteral,
    )

from ml.beehealth_ai.beehealth.cell_analyzer import (  # noqa: E402
    CellAnalyzerConfig,
    CombCellAnalyzer,
)
from ml.beehealth_ai.beehealth.iot_edge_runner import (  # noqa: E402
    EdgeRunnerConfig,
    IoTEdgeRunner,
)
from .beeyield_ai_integrations import (  # noqa: E402
    SmsGatewayDispatcher,
    build_live_llm_generator,
)
from ml.beesound_ai.beesound.pipeline_v5 import (  # noqa: E402
    AcousticConfig,
    CircadianAcousticBaseline,
    EdgeSoundPipelineV5,
    PropolisHealthMonitor,
)
from ml.fusion.multimodal_fusion import (  # noqa: E402
    AlertSeverity,
    CLINICAL_DISCLOSURE,
    EventDecisionStatus,
    FusionDecision,
    HivePersistenceState,
    MultimodalFusionEngine,
)


SMS_COOLDOWN_SECONDS = 6 * 3600  # PRD-07: 6-hour per-hive identical-event cooldown

CLINICAL_DISCLOSURE_BY_LOCALE = {
    "en": CLINICAL_DISCLOSURE,
    "sw": (
        "Msaada wa uchunguzi wa awali pekee: BeeVision na Edge Sound hazichukui "
        "nafasi ya vipimo halisi vya shambani (kipimo cha COLOSS cha nyuki 300 "
        "kwa pombe/sabuni kwa Varroa, kipimo cha kijiti kwa AFB/EFB, au "
        "refractometer <18.5% kwa unyevu wa asali)."
    ),
}

# Optional async/sync LLM completion hook injected in production
LlmGeneratorFn = Callable[[str, str], str]


@dataclass
class _LastSmsRecord:
    status: str
    sent_epoch_s: float


class BeeYieldAIService:
    """Central runtime binding PRD-02, PRD-04, PRD-05, and PRD-07."""

    def __init__(
        self,
        edge_runner: Optional[IoTEdgeRunner] = None,
        sound_pipeline: Optional[EdgeSoundPipelineV5] = None,
        fusion_engine: Optional[MultimodalFusionEngine] = None,
        llm_generator: Optional[LlmGeneratorFn] = None,
        cell_analyzer: Optional[CombCellAnalyzer] = None,
        sms_dispatcher: Optional[SmsGatewayDispatcher] = None,
    ) -> None:
        self.edge_runner = edge_runner or IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None)
        )
        self.sound_pipeline = sound_pipeline or EdgeSoundPipelineV5(AcousticConfig())
        self.fusion_engine = fusion_engine or MultimodalFusionEngine()
        self.llm_generator = (
            llm_generator if llm_generator is not None else build_live_llm_generator()
        )
        if cell_analyzer is not None:
            self.cell_analyzer = cell_analyzer
        else:
            det_onnx = os.getenv("COMB_CELL_DET_ONNX", "").strip()
            cls_onnx = os.getenv("COMB_CELL_CLS_ONNX", "").strip()
            temps_raw = os.getenv("COMB_CELL_TEMPERATURES", "").strip()
            temps: float | List[float] = 1.0
            if temps_raw:
                parsed = [float(x.strip()) for x in temps_raw.split(",") if x.strip()]
                if len(parsed) == 1:
                    temps = parsed[0]
                elif len(parsed) > 1:
                    temps = parsed
            self.cell_analyzer = CombCellAnalyzer(
                CellAnalyzerConfig(),
                detector_onnx_path=det_onnx if (det_onnx and Path(det_onnx).is_file()) else None,
                classifier_onnx_path=cls_onnx if (cls_onnx and Path(cls_onnx).is_file()) else None,
                classifier_temperature=temps,
            )
        if self.edge_runner.cell_predictor is None and self.cell_analyzer.cell_tile_detector is not None:
            self.edge_runner.cell_predictor = self.cell_analyzer
        self.sms_dispatcher = sms_dispatcher or SmsGatewayDispatcher()

        # In-memory mirrors (backed by CloudNativePG RW repository when Postgres is configured)
        self._fusion_states: Dict[str, HivePersistenceState] = {}
        self._sound_baselines: Dict[str, CircadianAcousticBaseline] = {}
        self._propolis_monitors: Dict[str, PropolisHealthMonitor] = {}
        self._idempotency_cache: Dict[str, FusionDecisionResultSchema] = {}
        self._sms_history: Dict[Tuple[str, str], _LastSmsRecord] = {}
        self._last_swarm_sms_time: Dict[str, float] = {}
        self._verifications: List[Dict[str, Any]] = []
        self._pending_al_samples: Dict[str, Dict[str, Any]] = {}
        self._node_health_snapshots: Dict[str, Dict[str, Any]] = {}
        self._ota_manifest_state: Dict[str, Any] = {
            "active_version": os.getenv("BEEYIELD_OTA_ACTIVE_VERSION") or None,
            "active_sha256": os.getenv("BEEYIELD_OTA_ACTIVE_SHA256") or None,
            "canary_version": os.getenv("BEEYIELD_OTA_CANARY_VERSION") or None,
            "canary_rollout_pct": int(os.getenv("BEEYIELD_OTA_CANARY_PCT", "0")),
            "canary_status": "configured" if os.getenv("BEEYIELD_OTA_CANARY_VERSION") else "unconfigured",
            "canary_p95_latency_ms": None,
            "prod_p95_latency_ms": None,
            "canary_alert_rate_per_hive_mo": None,
            "prod_alert_rate_per_hive_mo": None,
        }
        self._timeline_points: Dict[str, List[PhenologyDataPointSchema]] = {}

    def get_hive_fusion_state(self, hive_id: str) -> HivePersistenceState:
        return self._fusion_states.setdefault(hive_id, HivePersistenceState())

    def get_sound_baseline(self, hive_id: str) -> CircadianAcousticBaseline:
        return self._sound_baselines.setdefault(hive_id, CircadianAcousticBaseline())

    def get_propolis_monitor(self, hive_id: str) -> PropolisHealthMonitor:
        return self._propolis_monitors.setdefault(hive_id, PropolisHealthMonitor())

    def get_cached_bundle(self, bundle_id: str) -> Optional[FusionDecisionResultSchema]:
        cached = self._idempotency_cache.get(bundle_id)
        if cached is None:
            return None
        return cached.model_copy(update={"idempotent_replay": True})

    def cache_bundle_result(self, result: FusionDecisionResultSchema) -> None:
        self._idempotency_cache[result.bundle_id] = result

    def evaluate_sms_dispatch(
        self, decision: FusionDecision, now_s: Optional[float] = None
    ) -> Tuple[bool, Optional[str]]:
        """
        Enforces PRD-07 SMS rate-limiting and alert-fatigue governance:
          - Only CRITICAL_SMS and URGENT_SMS may trigger SMS/WhatsApp.
          - WATCH_LIST and ACTIVE_LEARNING_QUEUE never dispatch SMS.
          - 6-hour per-hive cooldown for identical event classes, bypassed only
            on escalation from SWARM_URGENT -> SWARM_DEPARTED.
        """
        if decision.severity not in (
            AlertSeverity.CRITICAL_SMS,
            AlertSeverity.URGENT_SMS,
        ):
            return False, f"non_sms_severity:{decision.severity.value}"

        ts = now_s if now_s is not None else time.time()
        key = (decision.hive_id, decision.status.value)
        last = self._sms_history.get(key)

        if last is not None and (ts - last.sent_epoch_s) < SMS_COOLDOWN_SECONDS:
            return False, "cooldown_active_6h"

        # Escalation bypass: allow SWARM_DEPARTED immediately even if SWARM_URGENT fired recently
        if decision.status == EventDecisionStatus.SWARM_URGENT:
            self._last_swarm_sms_time[decision.hive_id] = ts

        self._sms_history[key] = _LastSmsRecord(
            status=decision.status.value, sent_epoch_s=ts
        )
        # Dispatch via configured Africa's Talking / Twilio gateway (safe dry-run if unconfigured)
        self.sms_dispatcher.send_alert_sms(
            hive_id=decision.hive_id,
            status=decision.status.value,
            recommended_action=decision.recommended_action,
        )
        return True, None

    def enqueue_active_learning_sample(self, sample: Dict[str, Any]) -> None:
        sid = str(sample.get("sample_id") or f"al-{uuid.uuid4().hex[:10]}")
        sample["sample_id"] = sid
        sample.setdefault("verification_status", "pending")
        self._pending_al_samples[sid] = sample

    def list_pending_active_learning_samples(
        self, hive_id: Optional[str] = None, limit: int = 50
    ) -> List[Dict[str, Any]]:
        items = [
            s
            for s in self._pending_al_samples.values()
            if s.get("verification_status") == "pending"
            and (hive_id is None or s.get("hive_id") == hive_id)
        ]
        items.sort(key=lambda x: str(x.get("captured_at", "")), reverse=True)
        return items[:limit]

    def record_node_health(
        self,
        *,
        device_id: str,
        hive_id: str,
        thermal_mode: str,
        propolis_flagged: bool,
        duty_cycle_min: Optional[int],
        timestamp_s: float,
        soc_temp_c: Optional[float] = None,
        battery_pct: Optional[float] = None,
    ) -> None:
        self._node_health_snapshots[device_id] = {
            "device_id": device_id,
            "hive_id": hive_id,
            "thermal_mode": thermal_mode,
            "soc_temp_c": soc_temp_c,
            "battery_pct": battery_pct,
            "propolis_occlusion_flagged": bool(propolis_flagged),
            "audio_duty_cycle_min": duty_cycle_min,
            "last_seen_epoch_s": timestamp_s,
        }

    def get_hardware_ops_status(self) -> Dict[str, Any]:
        return {
            "nodes": list(self._node_health_snapshots.values()),
            "ota": dict(self._ota_manifest_state),
        }

    def rollback_canary_ota(self, reason: str = "manual_operator_rollback") -> Dict[str, Any]:
        self._ota_manifest_state["canary_rollout_pct"] = 0
        self._ota_manifest_state["canary_status"] = f"rolled_back:{reason}"
        return dict(self._ota_manifest_state)

    @staticmethod
    def resolve_verification_fields(req: ActiveLearningVerifyRequest) -> Dict[str, Any]:
        sample_id = (req.sample_id or req.item_id or "").strip()
        hive_id = (req.hive_id or "unknown_hive").strip() or "unknown_hive"
        hive_type = (req.hive_type or "ktbh").strip().lower()
        lighting_bucket = (req.lighting_bucket or "shade").strip().lower()
        raw_label = (req.verified_label or "").strip().lower()
        if req.verdict is not None:
            verdict = req.verdict
        elif raw_label in ("confirmed", "false_alarm", "unsure"):
            verdict = raw_label
        elif req.is_true_positive is True:
            verdict = "confirmed"
        elif req.is_true_positive is False:
            verdict = "false_alarm"
        elif raw_label:
            verdict = "confirmed"
        else:
            verdict = "unsure"

        verified_label = raw_label or verdict
        is_true_positive = (
            req.is_true_positive
            if req.is_true_positive is not None
            else (verdict == "confirmed")
        )
        notes = req.notes if (req.notes not in (None, "")) else (req.farmer_notes or "")
        return {
            "sample_id": sample_id,
            "hive_id": hive_id,
            "hive_type": hive_type,
            "lighting_bucket": lighting_bucket,
            "verdict": verdict,
            "verified_label": verified_label,
            "is_true_positive": is_true_positive,
            "notes": notes,
        }

    def store_verification(
        self, req: ActiveLearningVerifyRequest
    ) -> Tuple[str, str, Optional[float], Optional[str]]:
        verification_id = f"ver-{uuid.uuid4().hex[:12]}"
        resolved = self.resolve_verification_fields(req)
        sample_id = resolved["sample_id"]
        hive_id = resolved["hive_id"]
        hive_type = resolved["hive_type"]
        lighting_bucket = resolved["lighting_bucket"]
        verdict = resolved["verdict"]
        stratum_key = f"{hive_type}:{lighting_bucket}"

        wash_pct: Optional[float] = None
        risk_band: Optional[str] = None
        if req.wash_mites_per_300_bees is not None:
            # COLOSS BEEBOOK / HBHC 300-bee alcohol/soap wash standardized thresholds
            wash_pct = round((req.wash_mites_per_300_bees / 300.0) * 100.0, 2)
        elif req.alcohol_wash_mites_per_100 is not None:
            wash_pct = round(float(req.alcohol_wash_mites_per_100), 2)

        if wash_pct is not None:
            if wash_pct < 2.0:
                risk_band = "acceptable"
            elif wash_pct <= 3.0:
                risk_band = "caution"
            else:
                risk_band = "treatment_urgent"

        dumped = req.model_dump(mode="json")
        record = {
            **dumped,
            "verification_id": verification_id,
            "sample_id": sample_id,
            "item_id": sample_id,
            "hive_id": hive_id,
            "hive_type": hive_type,
            "lighting_bucket": lighting_bucket,
            "verdict": verdict,
            "verified_label": resolved["verified_label"],
            "is_true_positive": resolved["is_true_positive"],
            "notes": resolved["notes"],
            "stratum_key": stratum_key,
            "coloss_wash_infestation_pct": wash_pct,
            "coloss_risk_band": risk_band,
        }
        self._verifications.append(record)
        if sample_id in self._pending_al_samples:
            self._pending_al_samples[sample_id]["verification_status"] = verdict
        return verification_id, stratum_key, wash_pct, risk_band

    def get_verification_record(self, verification_id: str) -> Optional[Dict[str, Any]]:
        for rec in reversed(self._verifications):
            if rec.get("verification_id") == verification_id:
                return dict(rec)
        return None

    # ------------------------------------------------------------------
    # Synchronized 4-Track Phenology Timeline Store & Downsampling
    # ------------------------------------------------------------------

    def record_timeline_point(
        self, hive_id: str, point: PhenologyDataPointSchema
    ) -> None:
        series = self._timeline_points.setdefault(hive_id, [])
        series.append(point)
        # Retain up to ~35 days of telemetry per hive in memory
        if len(series) > 6000:
            del series[: len(series) - 6000]

    @staticmethod
    def _avg_opt(vals: List[Optional[float]]) -> Optional[float]:
        present = [v for v in vals if v is not None]
        if not present:
            return None
        return round(sum(present) / len(present), 3)

    def get_analysis_timeline(
        self,
        hive_id: str,
        window: PhenologyWindowLiteral = "7d",
        now_ms: Optional[int] = None,
    ) -> Tuple[int, List[PhenologyDataPointSchema]]:
        window_cfg = {
            "24h": (24 * 3600 * 1000, 10),
            "7d": (7 * 24 * 3600 * 1000, 60),
            "30d": (30 * 24 * 3600 * 1000, 180),
        }
        span_ms, bucket_min = window_cfg[window]
        bucket_ms = bucket_min * 60 * 1000
        ref_now = now_ms if now_ms is not None else int(time.time() * 1000)
        cutoff = ref_now - span_ms

        raw = [
            pt
            for pt in self._timeline_points.get(hive_id, [])
            if pt.timestamp_ms >= cutoff
        ]
        if not raw:
            return bucket_min, []

        buckets: Dict[int, List[PhenologyDataPointSchema]] = {}
        for pt in raw:
            bkey = (pt.timestamp_ms // bucket_ms) * bucket_ms
            buckets.setdefault(bkey, []).append(pt)

        downsampled: List[PhenologyDataPointSchema] = []
        for bkey in sorted(buckets.keys()):
            grp = buckets[bkey]
            reasons = [p.audio_rejection_reason for p in grp if p.audio_rejection_reason]
            downsampled.append(
                PhenologyDataPointSchema(
                    timestampMs=bkey,
                    rawWeightKg=self._avg_opt([p.raw_weight_kg for p in grp]),
                    runningAvg25hKg=self._avg_opt([p.running_avg_25h_kg for p in grp]),
                    wcrawGPerDay=self._avg_opt([p.wcraw_g_per_day for p in grp]),
                    waAmplitudeKg=self._avg_opt([p.wa_amplitude_kg for p in grp]),
                    suddenExodusEvent=any(p.sudden_exodus_event for p in grp),
                    exodusDropKg=self._avg_opt([p.exodus_drop_kg for p in grp]),
                    broodTempC=self._avg_opt([p.brood_temp_c for p in grp]),
                    externalTempC=self._avg_opt([p.external_temp_c for p in grp]),
                    thermoregulationIndex=self._avg_opt(
                        [p.thermoregulation_index for p in grp]
                    ),
                    ferrariThermalDropEvent=any(
                        p.ferrari_thermal_drop_event for p in grp
                    ),
                    audioDriftZ=self._avg_opt([p.audio_drift_z for p in grp]),
                    aci=self._avg_opt([p.aci for p in grp]),
                    adi=self._avg_opt([p.adi for p in grp]),
                    audioRejected=any(p.audio_rejected for p in grp),
                    audioRejectionReason=reasons[-1] if reasons else None,
                    ferrariSwarm500HzEvent=any(
                        p.ferrari_swarm_500hz_event for p in grp
                    ),
                    michelsenPipingEvent=any(p.michelsen_piping_event for p in grp),
                    ileMitesPer100Bees=self._avg_opt(
                        [p.ile_mites_per_100_bees for p in grp]
                    ),
                    foragerFluxPerMin=self._avg_opt(
                        [p.forager_flux_per_min for p in grp]
                    ),
                    pollenReturnPct=self._avg_opt([p.pollen_return_pct for p in grp]),
                    broodSolidityPct=self._avg_opt([p.brood_solidity_pct for p in grp]),
                )
            )
        return bucket_min, downsampled

    # ------------------------------------------------------------------
    # Grounded Copilot + Automated Numerical Faithfulness Verification
    # ------------------------------------------------------------------

    @staticmethod
    def _extract_citations(
        snap: HiveFusionSnapshotSchema,
    ) -> Tuple[List[CopilotCitationSchema], List[float]]:
        citations: List[CopilotCitationSchema] = []
        allowed_numbers: List[float] = [
            round(snap.fused_probability * 100.0, 1),
            round(snap.fused_probability, 3),
            round(snap.disagreement_score, 3),
        ]
        # Allow hive identifier numerals (e.g., "Kibwezi East #42" -> 42)
        for token in re.findall(r"\d+(?:\.\d+)?", f"{snap.hive_name} {snap.hive_id}"):
            allowed_numbers.append(float(token))
        m = snap.metrics
        pairs = [
            ("WCRAW", m.wcraw_g_per_day, "{:.1f} g/day"),
            ("Negative WCRAW Days", m.negative_wcraw_days, "{} days"),
            ("Wa Amplitude", m.wa_amplitude_kg, "{:.3f} kg"),
            ("TI", m.thermoregulation_index, "{:.2f}"),
            ("Brood Temp", m.brood_temp_c, "{:.1f}°C"),
            ("Ferrari Temp Drop", m.ferrari_temp_drop_c, "{:.1f}°C"),
            ("Roaring Hours", m.roaring_hours, "{:.1f}h"),
            ("ILE", m.ile_mites_per_100_bees, "{:.1f}/100 bees"),
            ("Confirmed Bursts", m.confirmed_varroa_bursts, "{}/5"),
            ("Brood Solidity", m.brood_solidity_pct, "{:.1f}%"),
            ("Pollen Return Ratio", m.pollen_return_ratio, "{:.2f}"),
            ("Forager Flux Ratio", m.forager_flux_ratio, "{:.2f}"),
        ]
        for label, val, fmt in pairs:
            if val is not None:
                citations.append(CopilotCitationSchema(metric=label, value=fmt.format(val)))
                allowed_numbers.append(float(val))
                if label in ("Pollen Return Ratio", "Forager Flux Ratio"):
                    allowed_numbers.append(float(val) * 100.0)
        return citations, allowed_numbers

    @staticmethod
    def _verify_numerical_faithfulness(
        answer_text: str, allowed_numbers: List[float]
    ) -> bool:
        """
        Ensures every numerical telemetry claim in an LLM response matches
        either a grounded snapshot value or standard domain constants
        (e.g., 300-bee wash, 18.5% moisture, 24h/48h windows, 34-36C brood norm).
        """
        standard_constants = {
            0.0, 1.0, 2.0, 3.0, 5.0, 6.0, 14.0, 15.0, 18.5, 24.0, 25.0,
            30.0, 34.0, 35.0, 36.0, 37.5, 48.0, 60.0, 75.0, 100.0, 300.0,
            500.0, 600.0,
        }
        pool = allowed_numbers + list(standard_constants)
        found = re.findall(r"-?\d+(?:\.\d+)?", answer_text)
        for token in found:
            num = float(token)
            if not any(abs(num - ref) <= max(0.15, abs(ref) * 0.02) for ref in pool):
                return False
        return True

    @staticmethod
    def _deterministic_grounded_answer(
        req: CopilotAnalyzeRequest,
    ) -> str:
        s = req.grounded_snapshot
        m = s.metrics
        prob_pct = round(s.fused_probability * 100.0)
        mods = ", ".join(s.active_modalities) if s.active_modalities else "none"

        if req.locale == "sw":
            parts = [
                f"Mzinga {s.hive_name} ({s.hive_type.upper()}): Hali iliyothibitishwa ni '{s.status}' (uhakika {prob_pct}%, sensa: {mods})."
            ]
            if req.workflow == "ipm_playbook":
                parts.append(
                    f"Mwongozo wa IPM bila kemikali: {s.recommended_action} "
                    "Usifungue kisanduku cha mayai bila uthibitisho wa sensa nyingi ili kuepuka nyuki wa A. m. scutellata kuhama."
                )
            elif req.workflow == "root_cause_trend":
                parts.append(f"Hatua inayopendekezwa: {s.recommended_action}")
                if m.wcraw_g_per_day is not None:
                    parts.append(f"Mwenendo wa uzito (WCRAW) ni {m.wcraw_g_per_day:.1f} g/siku.")
                if m.thermoregulation_index is not None:
                    parts.append(f"Kiwango cha udhibiti wa joto la mayai (TI) ni {m.thermoregulation_index:.2f}.")
            else:
                parts.append(f"Muhtasari wa kipaumbele: {s.recommended_action}")
            return " ".join(parts)

        parts = [
            f"Hive {s.hive_name} ({s.hive_type.upper()}): Status is '{s.status}' (P_fused={prob_pct}%, active sensors: {mods})."
        ]
        if not s.corroborated:
            parts.append(
                "SMS remains suppressed because this is an uncorroborated single-sensor signal."
            )
        if req.workflow == "ipm_playbook":
            parts.append(
                f"Zero-chemical IPM playbook: {s.recommended_action} "
                "Check ant guards, shade, and entrance reducers before opening the brood box."
            )
        elif req.workflow == "root_cause_trend":
            parts.append(f"Corroborated assessment: {s.recommended_action}")
            if m.wcraw_g_per_day is not None:
                parts.append(f"Meikle 25h weight trend (WCRAW) is {m.wcraw_g_per_day:.1f} g/day.")
            if m.thermoregulation_index is not None:
                parts.append(f"ApiSense Thermoregulation Index (TI) is {m.thermoregulation_index:.2f}.")
            if m.ile_mites_per_100_bees is not None:
                parts.append(f"Visual entrance ILE is {m.ile_mites_per_100_bees:.1f} mites per 100 bees.")
        else:
            parts.append(f"Priority triage action: {s.recommended_action}")
        return " ".join(parts)

    def run_grounded_copilot(
        self, req: CopilotAnalyzeRequest
    ) -> CopilotAnalyzeResponse:
        citations, allowed_numbers = self._extract_citations(req.grounded_snapshot)
        answer: str
        faithfulness_ok = True

        if self.llm_generator is not None:
            system_prompt = (
                "You are CEBA, BeeYield's grounded apiculture analyst. "
                f"Respond strictly in {'Kiswahili' if req.locale == 'sw' else 'English'}. "
                "Use ONLY numbers present in the JSON snapshot. Never override alert "
                "severity or recommend requeening from a single comb photo."
            )
            user_prompt = (
                f"Workflow: {req.workflow}\nQuestion: {req.question}\n"
                f"Grounded Fusion JSON:\n{json.dumps(req.grounded_snapshot.model_dump(by_alias=True))}"
            )
            candidate = self.llm_generator(system_prompt, user_prompt)
            faithfulness_ok = self._verify_numerical_faithfulness(
                candidate, allowed_numbers
            )
            answer = (
                candidate
                if faithfulness_ok
                else self._deterministic_grounded_answer(req)
            )
        else:
            answer = self._deterministic_grounded_answer(req)

        combined = f"{req.question} {answer} {req.grounded_snapshot.status}".lower()
        needs_disclosure = bool(
            re.search(
                r"varroa|mite|dwv|afb|efb|brood|queenless|harvest|honey|moisture|kupe|asali",
                combined,
            )
        )

        return CopilotAnalyzeResponse(
            hive_id=req.hive_id,
            decision_id=req.decision_id,
            locale=req.locale,
            answer=answer,
            citations=citations,
            requires_clinical_disclosure=needs_disclosure,
            clinical_disclosure=(
                CLINICAL_DISCLOSURE_BY_LOCALE[req.locale] if needs_disclosure else None
            ),
            faithfulness_verified=faithfulness_ok,
            policy_override_blocked=True,
        )


# Process-wide singleton overridable via FastAPI Depends in tests & production
_default_service = BeeYieldAIService()


def get_beeyield_ai_service() -> BeeYieldAIService:
    return _default_service
