"""
PRD-09 Section 7 Scientific Field Validation & MOT / Bland-Altman Benchmark
===========================================================================
Evaluates BeeTrack v2.0 predictions against double-annotated human ground truth
on hive-disjoint Kenyan field clips:
  - Multi-Object Tracking: MOTA, IDF1, IDSW, DetA, AssA, HOTA (IoU@0.50)
  - Directional Flux Accuracy: IN/OUT MAE, MAPE, Bland-Altman Bias & 95% LoA
  - Pollen Foraging Ratio (PFR): MAE
  - PRD-09 Release Promotion Gate Verdict
"""
from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from scipy.optimize import linear_sum_assignment


def _iou(a: Dict[str, float], b: Dict[str, float]) -> float:
    ax1, ay1 = float(a["x"]), float(a["y"])
    ax2, ay2 = ax1 + float(a["width"]), ay1 + float(a["height"])
    bx1, by1 = float(b["x"]), float(b["y"])
    bx2, by2 = bx1 + float(b["width"]), by1 + float(b["height"])
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0.0:
        return 0.0
    union = max(1.0, float(a["width"]) * float(a["height"]) + float(b["width"]) * float(b["height"]) - inter)
    return inter / union


@dataclass(frozen=True)
class MOTMetrics:
    mota: float
    idf1: float
    hota: float
    det_a: float
    ass_a: float
    id_switches: int
    fp: int
    fn: int
    tp: int


@dataclass(frozen=True)
class FluxBlandAltmanReport:
    n_clips: int
    mae: float
    mape: float
    mean_bias: float
    sd_diff: float
    loa_lower: float
    loa_upper: float
    pfr_mae: float | None
    mean_gt_count: float | None = None
    relative_bias_pct: float | None = None


def compute_mot_metrics(
    gt_frames: Sequence[Sequence[Dict[str, Any]]],
    pred_frames: Sequence[Sequence[Dict[str, Any]]],
    iou_thresh: float = 0.50,
) -> MOTMetrics:
    """
    Computes exact MOTA, IDSW, IDF1, DetA, AssA, and HOTA at `iou_thresh`.
    Each item in `gt_frames[t]` / `pred_frames[t]` must have `id` and `bbox`.
    """
    n_frames = max(len(gt_frames), len(pred_frames))
    tp = fp = fn = idsw = 0
    last_match_for_gt: Dict[int, int] = {}
    pair_counts: Dict[Tuple[int, int], int] = {}
    gt_counts: Dict[int, int] = {}
    pred_counts: Dict[int, int] = {}

    for t in range(n_frames):
        gts = list(gt_frames[t]) if t < len(gt_frames) else []
        preds = list(pred_frames[t]) if t < len(pred_frames) else []
        for g in gts:
            gid = int(g["id"])
            gt_counts[gid] = gt_counts.get(gid, 0) + 1
        for p in preds:
            pid = int(p["id"])
            pred_counts[pid] = pred_counts.get(pid, 0) + 1

        matched_g: set[int] = set()
        matched_p: set[int] = set()
        if gts and preds:
            iou_mat = np.zeros((len(gts), len(preds)), dtype=np.float64)
            for gi, g in enumerate(gts):
                for pi, p in enumerate(preds):
                    iou_mat[gi, pi] = _iou(g["bbox"], p["bbox"])
            # Exact CLEAR-MOT bipartite Hungarian assignment maximizing IoU
            cost_mat = np.where(iou_mat >= iou_thresh, 1.0 - iou_mat, 1e6)
            row_ind, col_ind = linear_sum_assignment(cost_mat)
            for gi, pi in zip(row_ind.tolist(), col_ind.tolist()):
                if iou_mat[gi, pi] < iou_thresh:
                    continue
                matched_g.add(gi)
                matched_p.add(pi)
                tp += 1
                gid = int(gts[gi]["id"])
                pid = int(preds[pi]["id"])
                if gid in last_match_for_gt and last_match_for_gt[gid] != pid:
                    idsw += 1
                last_match_for_gt[gid] = pid
                pair_counts[(gid, pid)] = pair_counts.get((gid, pid), 0) + 1

        fn += len(gts) - len(matched_g)
        fp += len(preds) - len(matched_p)

    total_gt = tp + fn
    mota = 1.0 - (fn + fp + idsw) / max(total_gt, 1)
    det_a = tp / max(tp + fp + fn, 1)

    # Exact optimal 1-to-1 global ID matching via Hungarian algorithm (Ristani et al. 2016)
    idtp = 0
    if pair_counts:
        unique_gids = sorted({gid for gid, _ in pair_counts})
        unique_pids = sorted({pid for _, pid in pair_counts})
        g_idx = {gid: i for i, gid in enumerate(unique_gids)}
        p_idx = {pid: j for j, pid in enumerate(unique_pids)}
        weight_mat = np.zeros((len(unique_gids), len(unique_pids)), dtype=np.float64)
        for (gid, pid), cnt in pair_counts.items():
            weight_mat[g_idx[gid], p_idx[pid]] = float(cnt)
        row_ind, col_ind = linear_sum_assignment(-weight_mat)
        idtp = int(sum(weight_mat[r, c] for r, c in zip(row_ind.tolist(), col_ind.tolist())))

    total_pred = tp + fp
    idf1 = (2.0 * idtp) / max(total_gt + total_pred, 1)

    # Association accuracy (AssA): average Jaccard association over matched TPs
    ass_sum = 0.0
    for (gid, pid), tpa in pair_counts.items():
        fna = gt_counts.get(gid, tpa) - tpa
        fpa = pred_counts.get(pid, tpa) - tpa
        ass_sum += tpa * (tpa / max(tpa + fna + fpa, 1))
    ass_a = ass_sum / max(tp, 1)
    hota = math.sqrt(max(0.0, det_a * ass_a))

    return MOTMetrics(
        mota=round(mota, 4),
        idf1=round(idf1, 4),
        hota=round(hota, 4),
        det_a=round(det_a, 4),
        ass_a=round(ass_a, 4),
        id_switches=idsw,
        fp=fp,
        fn=fn,
        tp=tp,
    )


def compute_flux_bland_altman(
    gt_counts: Sequence[float],
    pred_counts: Sequence[float],
    gt_pfr: Sequence[float] | None = None,
    pred_pfr: Sequence[float] | None = None,
) -> FluxBlandAltmanReport:
    gt = np.asarray(gt_counts, dtype=np.float64)
    pr = np.asarray(pred_counts, dtype=np.float64)
    if gt.size == 0 or gt.size != pr.size:
        raise ValueError("gt_counts and pred_counts must be non-empty and equal length.")

    diffs = pr - gt
    mae = float(np.mean(np.abs(diffs)))
    nonzero = np.maximum(np.abs(gt), 1.0)
    mape = float(np.mean(np.abs(diffs) / nonzero))
    mean_bias = float(np.mean(diffs))
    sd_diff = float(np.std(diffs, ddof=1)) if gt.size > 1 else 0.0
    loa_lower = mean_bias - 1.96 * sd_diff
    loa_upper = mean_bias + 1.96 * sd_diff

    pfr_mae: float | None = None
    if gt_pfr is not None and pred_pfr is not None and len(gt_pfr) == len(pred_pfr) and len(gt_pfr) > 0:
        pfr_mae = round(float(np.mean(np.abs(np.asarray(pred_pfr) - np.asarray(gt_pfr)))), 4)

    mean_gt = float(np.mean(gt))
    if abs(mean_gt) > 1e-12:
        rel_bias_pct: float | None = round((mean_bias / abs(mean_gt)) * 100.0, 2)
    elif abs(mean_bias) < 1e-12:
        rel_bias_pct = 0.0
    else:
        rel_bias_pct = None

    return FluxBlandAltmanReport(
        n_clips=int(gt.size),
        mae=round(mae, 3),
        mape=round(mape, 4),
        mean_bias=round(mean_bias, 3),
        sd_diff=round(sd_diff, 3),
        loa_lower=round(loa_lower, 3),
        loa_upper=round(loa_upper, 3),
        pfr_mae=pfr_mae,
        mean_gt_count=round(mean_gt, 3),
        relative_bias_pct=rel_bias_pct,
    )


def check_prd09_field_promotion(
    mot: MOTMetrics,
    flux: FluxBlandAltmanReport,
    *,
    alert_precision: Optional[float] = None,
    ece: Optional[float] = None,
    domain_shift_delta_hota: Optional[float] = None,
) -> Tuple[bool, List[str]]:
    failures: List[str] = []
    if mot.hota < 0.68:
        failures.append(f"HOTA {mot.hota:.3f} < 0.68")
    if mot.mota < 0.72:
        failures.append(f"MOTA {mot.mota:.3f} < 0.72")
    if mot.idf1 < 0.75:
        failures.append(f"IDF1 {mot.idf1:.3f} < 0.75")
    if flux.mape > 0.15:
        failures.append(f"Flux MAPE {flux.mape:.3f} > 0.15")
    if flux.relative_bias_pct is not None:
        if not math.isfinite(flux.relative_bias_pct) or abs(flux.relative_bias_pct) > 5.0:
            failures.append(f"Bland-Altman relative bias {flux.relative_bias_pct:+.2f}% exceeds ±5.0%")
    elif abs(flux.mean_bias) > 0.0:
        failures.append(f"Bland-Altman non-zero bias ({flux.mean_bias:+.3f}) on zero ground-truth flux")
    if flux.pfr_mae is not None and flux.pfr_mae > 0.04:
        failures.append(f"PFR MAE {flux.pfr_mae:.3f} > 0.04")
    if alert_precision is not None and alert_precision < 0.92:
        failures.append(f"Alert Precision {alert_precision:.3f} < 0.92")
    if ece is not None and ece >= 0.05:
        failures.append(f"Calibration ECE {ece:.4f} >= 0.05")
    if domain_shift_delta_hota is not None and domain_shift_delta_hota > 0.06:
        failures.append(f"Domain-shift ΔHOTA {domain_shift_delta_hota:.3f} > 0.06")
    return (len(failures) == 0), failures


def main() -> int:
    parser = argparse.ArgumentParser(description="PRD-09 MOT & Bland-Altman Field Benchmark")
    parser.add_argument("--gt-json", type=Path, required=True)
    parser.add_argument("--pred-json", type=Path, required=True)
    args = parser.parse_args()

    gt_data = json.loads(args.gt_json.read_text(encoding="utf-8"))
    pred_data = json.loads(args.pred_json.read_text(encoding="utf-8"))
    mot = compute_mot_metrics(gt_data["frames"], pred_data["frames"])
    flux = compute_flux_bland_altman(
        gt_data["flux_counts"],
        pred_data["flux_counts"],
        gt_data.get("pfr"),
        pred_data.get("pfr"),
    )
    promoted, failures = check_prd09_field_promotion(
        mot,
        flux,
        alert_precision=pred_data.get("alert_precision"),
        ece=pred_data.get("ece"),
        domain_shift_delta_hota=pred_data.get("domain_shift_delta_hota"),
    )
    print(
        json.dumps(
            {
                "prd": "PRD-09",
                "mot": asdict(mot),
                "flux_bland_altman": asdict(flux),
                "promotion_passed": promoted,
                "failures": failures,
            },
            indent=2,
        )
    )
    return 0 if promoted else 1


if __name__ == "__main__":
    raise SystemExit(main())
