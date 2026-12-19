"""
PRD-06: Scientific Validation, Calibration, Stress Suites & East African Active Learning (BV-VAL-AL-v3.0)
=========================================================================================================
Implements:
  1. Strict Leakage-Free Splitting (Apiary-Disjoint & Leave-One-Hive-Out CV) with
     zero overlap across train, validation, and Static INT8 calibration subsets.
  2. Post-Hoc Calibration & Proper Scoring Gate (10-bin ECE <= 0.04 AND strictly
     lower Brier score post-calibration).
  3. Audio Domain-Shift SNR Mixer (0, 3, 6, 10 dB wind / rain-on-mabati / cicada).
  4. Cross-Modal Disagreement Active Learning Queue (`uncertain_queue.jsonl`) with
     1-tap farmer verification (`Confirmed`, `False Alarm`, `Unsure`).
  5. Unified Production Release Gates across PRD-02, PRD-03, PRD-04, and PRD-06.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

from .constants import CLINICAL_GOVERNANCE_DISCLOSURE

try:
    from beesound.dataset_registry import (  # type: ignore
        TIER1_SINGLE_CLIP_LOHO_GATES,
        TIER2_LONGITUDINAL_MULTIMODAL_TARGETS,
    )
except ImportError:
    try:
        from ml.beesound_ai.beesound.dataset_registry import (  # type: ignore
            TIER1_SINGLE_CLIP_LOHO_GATES,
            TIER2_LONGITUDINAL_MULTIMODAL_TARGETS,
        )
    except ImportError:
        TIER1_SINGLE_CLIP_LOHO_GATES = {
            "min_bee_vad_pr_auc": 0.92,
            "min_bee_vad_roc_auc": 0.90,
            "max_noise_far": 0.03,
            "min_queenless_auroc": 0.78,
            "min_tooting_f1": 0.85,
            "min_quacking_f1": 0.60,
            "min_multiclass_loho_macro_f1": 0.72,
            "min_varroa_tier_c_roc_auc": 0.80,
            "min_pam_precision_1s": 0.90,
            "min_pam_recall_1s": 0.25,
            "max_ece_10bin": 0.04,
            "max_int8_macro_f1_drop": 0.01,
            "max_int8_ece_shift": 0.01,
            "max_edge_p95_latency_ms": 30.0,
        }
        TIER2_LONGITUDINAL_MULTIMODAL_TARGETS = {
            "min_bee_vad_pr_auc": 0.96,
            "max_noise_far": 0.02,
            "min_queenless_auroc": 0.88,
            "min_piping_overall_f1": 0.90,
            "min_multiclass_macro_f1": 0.85,
            "min_varroa_fused_roc_auc": 0.86,
            "min_pam_precision_1s": 0.95,
            "min_pam_recall_1s": 0.30,
            "max_ece_10bin": 0.03,
            "max_edge_p95_latency_ms": 20.0,
        }


# ---------------------------------------------------------------------------
# 1. Leakage-Free Apiary-Disjoint & LOHO Splitter
# ---------------------------------------------------------------------------

def build_leakage_free_splits(
    records: Sequence[Dict[str, Any]],
    group_key: str = "hive_id",
    n_splits: int = 5,
    calibration_groups: int = 1,
) -> List[Dict[str, Any]]:
    """
    Build strict group-disjoint (LOHO / Apiary-Disjoint) folds guaranteeing ZERO
    overlap of `group_key` across train, validation, and Static INT8 calibration subsets.
    """
    unique_groups = sorted({str(r[group_key]) for r in records if group_key in r})
    if len(unique_groups) < max(2, n_splits):
        raise ValueError(
            f"Need at least {max(2, n_splits)} distinct '{group_key}' groups for leakage-free CV; got {len(unique_groups)}."
        )

    folds: List[Dict[str, Any]] = []
    for fold_idx in range(n_splits):
        val_groups = {g for i, g in enumerate(unique_groups) if i % n_splits == fold_idx}
        remaining = [g for g in unique_groups if g not in val_groups]

        cal_count = min(max(0, calibration_groups), max(0, len(remaining) - 1))
        cal_groups = set(remaining[:cal_count])
        train_groups = set(remaining[cal_count:])

        # Hard leakage checks (enforced even under python -O)
        if not train_groups.isdisjoint(val_groups):
            raise ValueError("Data leakage: train/val group overlap!")
        if not train_groups.isdisjoint(cal_groups):
            raise ValueError("Data leakage: train/calibration group overlap!")
        if not val_groups.isdisjoint(cal_groups):
            raise ValueError("Data leakage: val/calibration group overlap!")

        train_idx = [i for i, r in enumerate(records) if str(r[group_key]) in train_groups]
        val_idx = [i for i, r in enumerate(records) if str(r[group_key]) in val_groups]
        cal_idx = [i for i, r in enumerate(records) if str(r[group_key]) in cal_groups]

        folds.append(
            {
                "fold": fold_idx,
                "train_indices": train_idx,
                "val_indices": val_idx,
                "calibration_indices": cal_idx,
                "train_groups": sorted(train_groups),
                "val_groups": sorted(val_groups),
                "calibration_groups": sorted(cal_groups),
            }
        )
    return folds


# ---------------------------------------------------------------------------
# 2. Post-Hoc Calibration & Proper Scoring Gate (10-Bin ECE + Brier Score)
# ---------------------------------------------------------------------------

def compute_ece_10bin(y_true_onehot: np.ndarray, probs: np.ndarray, n_bins: int = 10) -> float:
    """Compute 10-bin Expected Calibration Error (ECE) on multiclass or binary probabilities."""
    p = np.asarray(probs, dtype=np.float64)
    y = np.asarray(y_true_onehot, dtype=np.float64)
    if p.ndim == 2:
        confidences = np.max(p, axis=1)
        predictions = np.argmax(p, axis=1)
        labels = np.argmax(y, axis=1)
        accuracies = (predictions == labels).astype(np.float64)
    else:
        confidences = p
        accuracies = y

    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = max(len(confidences), 1)
    for lo, hi in zip(bin_edges[:-1], bin_edges[1:]):
        mask = (confidences > lo) & (confidences <= hi) if lo > 0 else (confidences >= lo) & (confidences <= hi)
        if np.any(mask):
            ece += (float(np.sum(mask)) / n) * abs(float(np.mean(accuracies[mask])) - float(np.mean(confidences[mask])))
    return round(float(ece), 5)


def compute_brier_score(y_true_onehot: np.ndarray, probs: np.ndarray) -> float:
    """Multiclass / multilabel Brier score (mean squared probability error)."""
    y = np.asarray(y_true_onehot, dtype=np.float64)
    p = np.asarray(probs, dtype=np.float64)
    return round(float(np.mean(np.sum((p - y) ** 2, axis=-1))), 6)


def verify_calibration_release_gate(
    y_true_onehot: np.ndarray,
    raw_probs: np.ndarray,
    calibrated_probs: np.ndarray,
    max_ece: float = 0.04,
) -> Dict[str, Any]:
    """
    PRD-06 Post-Hoc Calibration Release Gate:
    Enforces 10-bin ECE <= 0.04 AND strictly lower Brier score post-calibration.
    """
    raw_ece = compute_ece_10bin(y_true_onehot, raw_probs)
    cal_ece = compute_ece_10bin(y_true_onehot, calibrated_probs)
    raw_brier = compute_brier_score(y_true_onehot, raw_probs)
    cal_brier = compute_brier_score(y_true_onehot, calibrated_probs)
    brier_improved = cal_brier < raw_brier
    passed = bool(cal_ece <= max_ece and brier_improved)
    return {
        "passed": passed,
        "raw_ece_10bin": raw_ece,
        "calibrated_ece_10bin": cal_ece,
        "raw_brier": raw_brier,
        "calibrated_brier": cal_brier,
        "brier_strictly_improved": brier_improved,
    }


# ---------------------------------------------------------------------------
# 3. Synthetic Audio Domain-Shift SNR Stress Suite
# ---------------------------------------------------------------------------

def mix_audio_snr(
    clean_signal: np.ndarray,
    noise_signal: np.ndarray,
    snr_db: float,
) -> np.ndarray:
    """
    PRD-06 Audio Domain Shift: additively mix real East African wind,
    rain-on-mabati, or cicada noise into a bee signal at target SNR (0, 3, 6, 10 dB).
    """
    s = np.asarray(clean_signal, dtype=np.float64)
    n = np.asarray(noise_signal, dtype=np.float64)
    if len(n) < len(s):
        reps = int(np.ceil(len(s) / max(len(n), 1)))
        n = np.tile(n, reps)
    n = n[: len(s)]

    p_sig = float(np.mean(s * s))
    p_noise = float(np.mean(n * n))
    if p_sig <= 1e-12 or p_noise <= 1e-12:
        return s.astype(np.float32)

    target_noise_power = p_sig / (10.0 ** (snr_db / 10.0))
    scale = np.sqrt(target_noise_power / p_noise)
    mixed = s + scale * n
    peak = float(np.max(np.abs(mixed)))
    if peak > 1.0:
        mixed = mixed / peak
    return mixed.astype(np.float32)


# ---------------------------------------------------------------------------
# 4. Cross-Modal Disagreement Active Learning Queue (`uncertain_queue.jsonl`)
# ---------------------------------------------------------------------------

VALID_FARMER_VERIFICATIONS = {"Confirmed", "False Alarm", "Unsure"}
VERIFIED_TRAINING_STATUSES = frozenset({"farmer_verified", "corroborated_multimodal"})
UNTRUSTED_RAW_SOURCES = frozenset(
    {
        "raw_llm",
        "llm_unverified",
        "ceba_chat",
        "beevision",
        "framesense",
        "fusion_disagreement",
        "uncorroborated_single_sensor",
    }
)


class ActiveLearningQueue:
    """
    PRD-06 / PRD-08 Active Learning Loop:
    Queues samples in `uncertain_queue.jsonl` whenever calibrated probability is
    in [0.55, 0.85) OR modalities disagree, records 1-tap farmer verifications,
    and enforces PRD-08 Section 2 Rule 1 anti-hallucination export gating.
    """

    BORDERLINE_LOW = 0.55
    BORDERLINE_HIGH = 0.85

    def __init__(self, queue_path: Path):
        self.queue_path = Path(queue_path)

    @staticmethod
    def should_queue(calibrated_prob: float, modality_disagreement: bool = False) -> bool:
        try:
            prob = float(calibrated_prob)
        except (TypeError, ValueError):
            prob = float("nan")
        in_band = math.isfinite(prob) and (0.55 <= prob < 0.85)
        return bool(modality_disagreement or in_band)

    def enqueue(
        self,
        sample_id: str,
        hive_id: str,
        calibrated_prob: float,
        predicted_label: str,
        modality_disagreement: bool = False,
        metadata: Optional[Dict[str, Any]] = None,
        *,
        apiary_id: Optional[str] = None,
        source: str = "edge_pipeline",
        verification_status: str = "pending",
    ) -> Optional[Dict[str, Any]]:
        if not self.should_queue(calibrated_prob, modality_disagreement):
            return None

        # Deduplicate existing sample_id to keep queue idempotent
        for existing in self.list_items():
            if existing.get("sample_id") == sample_id:
                return existing

        # PRD-08 Anti-Hallucination Guard: unverified / raw LLM entries cannot self-promote
        norm_source = str(source or "edge_pipeline").strip().lower()
        norm_status = str(verification_status or "pending").strip().lower()
        if (
            norm_source in UNTRUSTED_RAW_SOURCES
            or norm_status != "corroborated_multimodal"
            or modality_disagreement
        ):
            effective_status = "pending"
        else:
            effective_status = "corroborated_multimodal"

        self.queue_path.parent.mkdir(parents=True, exist_ok=True)
        safe_prob = float(calibrated_prob) if math.isfinite(float(calibrated_prob)) else 0.5
        safe_prob = min(max(safe_prob, 0.0), 1.0)
        record = {
            "sample_id": sample_id,
            "hive_id": hive_id,
            "apiary_id": apiary_id,
            "source": norm_source,
            "verification_status": effective_status,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "calibrated_prob": round(safe_prob, 4),
            "predicted_label": predicted_label,
            "modality_disagreement": bool(modality_disagreement),
            "farmer_verification": None,
            "is_true_positive": None,
            "metadata": metadata or {},
            "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
        }
        with self.queue_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record) + "\n")
        return record

    def record_verification(
        self,
        sample_id: str,
        verification: str,
        verified_label: Optional[str] = None,
        *,
        verified_by: Optional[str] = None,
        alcohol_wash_mites_per_100: Optional[float] = None,
    ) -> bool:
        """Apply a 1-tap offline farmer verification (`Confirmed` / `False Alarm` / `Unsure`)."""
        if verification not in VALID_FARMER_VERIFICATIONS:
            raise ValueError(
                f"Invalid verification '{verification}'. Must be one of {sorted(VALID_FARMER_VERIFICATIONS)}"
            )
        if not self.queue_path.exists():
            return False

        updated = False
        rows: List[Dict[str, Any]] = []
        for line in self.queue_path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            item = json.loads(line)
            if item.get("sample_id") == sample_id:
                item["farmer_verification"] = verification
                item["verified_at"] = datetime.now(timezone.utc).isoformat()
                if verification in {"Confirmed", "False Alarm"}:
                    item["verification_status"] = "farmer_verified"
                    item["is_true_positive"] = verification == "Confirmed"
                else:
                    item["verification_status"] = "unsure"
                    item["is_true_positive"] = None
                if verified_by is not None:
                    item["verified_by"] = verified_by
                if verified_label is not None:
                    item["verified_label"] = verified_label
                if alcohol_wash_mites_per_100 is not None:
                    item["alcohol_wash_mites_per_100"] = round(float(alcohol_wash_mites_per_100), 3)
                updated = True
            rows.append(item)

        if updated:
            self.queue_path.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
        return updated

    @staticmethod
    def is_eligible_for_training(record: Dict[str, Any]) -> bool:
        """
        PRD-08 Section 2 Rule 1 (Anti-Hallucination Governance):
        Only records with `verification_status` in `{"farmer_verified", "corroborated_multimodal"}`
        are eligible for supervised fine-tuning or distillation. Explicitly rejects
        `pending`, `unsure`, `unverified`, or raw LLM/single-sensor entries.
        """
        status = str(record.get("verification_status", "")).strip().lower()
        if status not in VERIFIED_TRAINING_STATUSES:
            return False

        source = str(record.get("source", "")).strip().lower()
        if source in UNTRUSTED_RAW_SOURCES and status != "farmer_verified":
            return False

        if status == "corroborated_multimodal" and record.get("modality_disagreement") is True:
            return False

        farmer_ver = record.get("farmer_verification")
        if farmer_ver == "Unsure":
            return False
        if status == "farmer_verified" and farmer_ver not in {"Confirmed", "False Alarm"}:
            return False
        return True

    def export_verified_records(self, output_path: Optional[Path] = None) -> List[Dict[str, Any]]:
        """Exports strictly verified records eligible for PRD-08 training/distillation."""
        eligible = [item for item in self.list_items() if self.is_eligible_for_training(item)]
        if output_path is not None:
            out = Path(output_path)
            out.parent.mkdir(parents=True, exist_ok=True)
            content = "\n".join(json.dumps(r) for r in eligible) + ("\n" if eligible else "")
            out.write_text(content, encoding="utf-8")
        return eligible

    def list_items(self) -> List[Dict[str, Any]]:
        if not self.queue_path.exists():
            return []
        return [json.loads(line) for line in self.queue_path.read_text(encoding="utf-8").splitlines() if line.strip()]


# ---------------------------------------------------------------------------
# 5. Unified Production Release Gates (PRD-02 / PRD-03 / PRD-04 / PRD-06)
# ---------------------------------------------------------------------------

def evaluate_production_release_gates(
    metrics: Dict[str, float | bool | str],
    *,
    tier: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Evaluate all quantitative acceptance criteria across PRD-02, PRD-03, PRD-04,
    PRD-06, and CEBA v2 Two-Tier LOHO/LOAO gates (`dataset_registry.py`).
    Any omitted metric is skipped; all provided metrics must pass their release gate.
    """
    raw_tier = str(tier or metrics.get("evaluation_tier") or "tier2").strip().lower()
    is_tier1 = raw_tier in {"tier1", "tier_1", "single_clip", "single_clip_loho"}
    resolved_tier = "tier1_single_clip_loho" if is_tier1 else "tier2_longitudinal_multimodal"

    t1_f1 = float(TIER1_SINGLE_CLIP_LOHO_GATES["min_multiclass_loho_macro_f1"])  # 0.72
    t2_f1 = float(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_multiclass_macro_f1"])  # 0.85
    audio_f1_min = t1_f1 if is_tier1 else t2_f1
    audio_far_max_pct = (
        float(TIER1_SINGLE_CLIP_LOHO_GATES["max_noise_far"]) * 100.0
        if is_tier1
        else float(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["max_noise_far"]) * 100.0
    )

    checks = [
        ("varroa_bee_f1", lambda v: float(v) >= 0.90, ">= 0.90 (PRD-02)"),
        ("varroa_alert_precision", lambda v: float(v) >= 0.92, ">= 0.92 (PRD-02)"),
        ("brood_solidity_mae_pct", lambda v: float(v) <= 4.0, "<= 4.0% (PRD-02)"),
        ("pollinator_safety_recall", lambda v: float(v) >= 0.97, ">= 0.97 (PRD-02)"),
        ("int8_macro_f1_drop", lambda v: float(v) <= float(TIER1_SINGLE_CLIP_LOHO_GATES["max_int8_macro_f1_drop"]), "<= 0.010 (PRD-03 / Tier 1)"),
        ("int8_ece_shift", lambda v: float(v) <= 0.008, "<= 0.008 (PRD-03)"),
        ("pi4_p95_latency_ms", lambda v: float(v) <= 150.0, "<= 150 ms (PRD-03)"),
        ("daily_solar_draw_w", lambda v: float(v) <= 2.5, "<= 2.5 W (PRD-03)"),
        (
            "audio_loao_macro_f1",
            lambda v: float(v) >= audio_f1_min,
            f">= {audio_f1_min:.2f} ({'Tier 1 Single-Clip LOHO' if is_tier1 else 'Tier 2 Longitudinal LOHO/LOAO'})",
        ),
        ("tier1_single_clip_loho_macro_f1", lambda v: float(v) >= t1_f1, f">= {t1_f1:.2f} (Tier 1 Single-Clip LOHO)"),
        ("tier2_longitudinal_macro_f1", lambda v: float(v) >= t2_f1, f">= {t2_f1:.2f} (Tier 2 Longitudinal Multimodal)"),
        ("audio_noise_far_pct", lambda v: float(v) <= audio_far_max_pct, f"<= {audio_far_max_pct:.1f}% ({resolved_tier})"),
        ("audio_pi4_latency_ms", lambda v: float(v) <= 25.0, "<= 25 ms (PRD-04)"),
        ("tier1_bee_vad_pr_auc", lambda v: float(v) >= float(TIER1_SINGLE_CLIP_LOHO_GATES["min_bee_vad_pr_auc"]), ">= 0.92 (Tier 1)"),
        ("tier2_bee_vad_pr_auc", lambda v: float(v) >= float(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_bee_vad_pr_auc"]), ">= 0.96 (Tier 2)"),
        ("tier1_queenless_auroc", lambda v: float(v) >= float(TIER1_SINGLE_CLIP_LOHO_GATES["min_queenless_auroc"]), ">= 0.78 (Tier 1)"),
        ("tier2_queenless_auroc", lambda v: float(v) >= float(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_queenless_auroc"]), ">= 0.88 (Tier 2)"),
        ("tier1_tooting_f1", lambda v: float(v) >= float(TIER1_SINGLE_CLIP_LOHO_GATES["min_tooting_f1"]), ">= 0.85 (Tier 1)"),
        ("tier1_quacking_f1", lambda v: float(v) >= float(TIER1_SINGLE_CLIP_LOHO_GATES["min_quacking_f1"]), ">= 0.60 (Tier 1)"),
        ("tier2_piping_overall_f1", lambda v: float(v) >= float(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["min_piping_overall_f1"]), ">= 0.90 (Tier 2)"),
        ("ece_10bin", lambda v: float(v) <= float(TIER1_SINGLE_CLIP_LOHO_GATES["max_ece_10bin"]), "<= 0.04 (PRD-06)"),
        ("tier2_ece_10bin", lambda v: float(v) <= float(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS["max_ece_10bin"]), "<= 0.03 (Tier 2)"),
        ("brier_strictly_improved", lambda v: bool(v) is True, "True (PRD-06)"),
        ("field_false_alarms_per_hive_month", lambda v: float(v) < 0.5, "< 0.5 / hive / month (PRD-01/06)"),
        ("shadow_pilot_false_alarms_per_hive_month", lambda v: float(v) <= 0.25, "<= 0.25 / hive / month (CEBA v2)"),
        ("swarm_vs_absconding_cross_confusion_rate", lambda v: float(v) <= 0.10, "<= 0.10 (CEBA v2)"),
    ]

    results: Dict[str, Dict[str, Any]] = {}
    failed: List[str] = []
    for key, fn, spec in checks:
        if key not in metrics:
            continue
        val = metrics[key]
        ok = bool(fn(val))
        results[key] = {"value": val, "passed": ok, "target": spec}
        if not ok:
            failed.append(key)

    return {
        "release_approved": len(failed) == 0 and len(results) > 0,
        "evaluation_tier": resolved_tier,
        "failed_gates": failed,
        "checked_gates": results,
        "tier1_gates": dict(TIER1_SINGLE_CLIP_LOHO_GATES),
        "tier2_targets": dict(TIER2_LONGITUDINAL_MULTIMODAL_TARGETS),
        "clinical_governance_disclosure": CLINICAL_GOVERNANCE_DISCLOSURE,
    }
