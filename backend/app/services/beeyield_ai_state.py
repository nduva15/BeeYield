"""
PRD-07 Stateful Orchestration Service:
- Per-hive persistence for HivePersistenceState, CircadianAcousticBaseline,
  and PropolisHealthMonitor (drop-in interface for PostgreSQL / Redis).
- Idempotent telemetry bundle replay cache.
- 6-hour SMS cooldown governance (zero SMS for watch_list / active_learning;
  bypass cooldown only on swarm_urgent -> swarm_departed escalation).
- Grounded bilingual (EN/SW) copilot responder with automated numerical
  faithfulness verification against the FusionDecision JSON.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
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
    )
except ImportError:  # pragma: no cover
    from backend.app.schemas.beeyield_ai import (
        ActiveLearningVerifyRequest,
        CopilotAnalyzeRequest,
        CopilotAnalyzeResponse,
        CopilotCitationSchema,
        FusionDecisionResultSchema,
        HiveFusionSnapshotSchema,
    )

from ml.beehealth_ai.beehealth.iot_edge_runner import (  # noqa: E402
    EdgeRunnerConfig,
    IoTEdgeRunner,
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
    ) -> None:
        self.edge_runner = edge_runner or IoTEdgeRunner(
            cfg=EdgeRunnerConfig(active_learning_log_path=None)
        )
        self.sound_pipeline = sound_pipeline or EdgeSoundPipelineV5(AcousticConfig())
        self.fusion_engine = fusion_engine or MultimodalFusionEngine()
        self.llm_generator = llm_generator

        # Replace with SQLAlchemy / CloudNativePG repositories in production
        self._fusion_states: Dict[str, HivePersistenceState] = {}
        self._sound_baselines: Dict[str, CircadianAcousticBaseline] = {}
        self._propolis_monitors: Dict[str, PropolisHealthMonitor] = {}
        self._idempotency_cache: Dict[str, FusionDecisionResultSchema] = {}
        self._sms_history: Dict[Tuple[str, str], _LastSmsRecord] = {}
        self._last_swarm_sms_time: Dict[str, float] = {}
        self._verifications: List[Dict[str, Any]] = []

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
        return True, None

    def store_verification(
        self, req: ActiveLearningVerifyRequest
    ) -> Tuple[str, str, Optional[float], Optional[str]]:
        verification_id = f"ver-{uuid.uuid4().hex[:12]}"
        stratum_key = f"{req.hive_type}:{req.lighting_bucket}"

        wash_pct: Optional[float] = None
        risk_band: Optional[str] = None
        if req.wash_mites_per_300_bees is not None:
            # COLOSS BEEBOOK / HBHC 300-bee alcohol/soap wash standardized thresholds
            wash_pct = round((req.wash_mites_per_300_bees / 300.0) * 100.0, 2)
            if wash_pct < 2.0:
                risk_band = "acceptable"
            elif wash_pct <= 3.0:
                risk_band = "caution"
            else:
                risk_band = "treatment_urgent"

        self._verifications.append(
            {
                "verification_id": verification_id,
                "stratum_key": stratum_key,
                "coloss_wash_infestation_pct": wash_pct,
                "coloss_risk_band": risk_band,
                **req.model_dump(mode="json"),
            }
        )
        return verification_id, stratum_key, wash_pct, risk_band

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
