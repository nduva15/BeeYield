"""
BeeVision v3.0 — Optical Quality, Local Contrast & Bee/Comb OOD Gate (PRD-01).

Implements:
1. Resolution-Normalized Tenengrad Sharpness:
   - Resizes short edge to 512 px before computing Sobel gradient energy inside
     the central 70% ROI so budget Android phones and Pi Camera Module 3 yield
     consistent pass/fail verdicts (Optimal >= 60, Fair 38-59, Rejected < 38).
2. Specular Nectar Glare & Deep Shadow Clipping Detector:
   - Tracks pixels saturated above 248 (wet-nectar glare) and crushed below 10
     (deep comb shadow) in Rec.601 luminance space.
3. Local Michelson Contrast & Partial-Shade Detector:
   - Evaluates robust Michelson contrast and luminance spread across 64x64 px
     tiles to catch harsh partial midday sunlight cutting across KTBH/Langstroth
     brood frames.
4. Lightweight Bee/Comb OOD Gate:
   - Supports an INT8 MobileNetV3-Small ONNX session (<= 8 ms on Pi 4 CPU)
     separating hive scenes (bee_entrance, brood_comb, honey_comb) from hard
     negatives (gloves, wood lids, soil, grass, sky), with a colorimetric +
     texture heuristic fallback when no ONNX model is mounted.
5. Exact Bilingual Farmer Coaching (English & Kiswahili) + frontend camelCase
   serializer aligned with `src/lib/beevision-offline-db.ts`.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
import math
from pathlib import Path
import time
from typing import Any, Callable, Dict, Optional, Tuple
import numpy as np

try:
    from PIL import Image, ImageOps
except ImportError:  # pragma: no cover
    Image = None  # type: ignore
    ImageOps = None  # type: ignore

try:
    import onnxruntime as ort
except ImportError:  # pragma: no cover
    ort = None  # type: ignore


EPSILON = 1e-6

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


# ---------------------------------------------------------------------------
# Enums, Config & Report Schema
# ---------------------------------------------------------------------------


class OpticalGateTier(str, Enum):
    OPTIMAL = "optimal"
    FAIR = "fair"
    REJECTED = "rejected"


class OpticalCauseCode(str, Enum):
    OK = "ok"
    BLUR = "blur"
    GLARE = "glare"
    LOW_LIGHT = "low_light"
    PARTIAL_SHADE = "partial_shade"
    OOD_NON_HIVE = "ood_non_hive"
    FAIR_ADVISORY = "fair_advisory"
    INVALID_FRAME = "invalid_frame"


COACHING_MESSAGES: Dict[OpticalCauseCode, Dict[str, str]] = {
    OpticalCauseCode.OK: {
        "en": (
            "Optimal focus and indirect lighting — ready for full SAHI Varroa, "
            "queen, and brood solidity analysis."
        ),
        "sw": (
            "Ukali wa picha na mwanga ni bora — tayari kwa uchambuzi kamili wa "
            "Varroa, malkia, na uthabiti wa sega."
        ),
    },
    OpticalCauseCode.FAIR_ADVISORY: {
        "en": (
            "Fair optical quality — advisory output enabled; automated alerts "
            "require multi-frame confirmation or Edge Sound corroboration."
        ),
        "sw": (
            "Ubora wa picha ni wa wastani — ushauri pekee utatolewa; tahadhari "
            "rasmi inahitaji uthibitisho wa picha zaidi au sauti ya Edge Sound."
        ),
    },
    OpticalCauseCode.BLUR: {
        "en": (
            "Image is blurry — hold camera steady at 15-25 cm perpendicular to "
            "the brood comb and tap to focus before shooting."
        ),
        "sw": (
            "Picha ina ukungu — shika simu imara umbali wa sm 15-25 sawa na sega "
            "kisha gusa skrini kulenga kabla ya kupiga."
        ),
    },
    OpticalCauseCode.GLARE: {
        "en": (
            "Too much glare on wet nectar — angle the frame 30 degrees away "
            "from direct noon sun and turn off flash."
        ),
        "sw": (
            "Mwanga mkali kwenye asali mbichi — geuza fremu nyuzi 30 mbali na "
            "jua la moja kwa moja na uzime tochi."
        ),
    },
    OpticalCauseCode.LOW_LIGHT: {
        "en": (
            "Frame is too dark in deep comb shadow — move into brighter indirect "
            "daylight without using harsh flash."
        ),
        "sw": (
            "Picha ina giza mno kwenye kivuli cha sega — sogeza fremu kwenye "
            "mwanga wa kawaida wa mchana bila kutumia tochi kali."
        ),
    },
    OpticalCauseCode.PARTIAL_SHADE: {
        "en": (
            "Harsh half-sun / half-shadow across the comb — shade the entire "
            "frame evenly with your body or hive lid and re-shoot."
        ),
        "sw": (
            "Mwanga na kivuli vikali vinagawanya sega — funika fremu yote kwa "
            "kivuli sawa kwa mwili wako au kifuniko cha mzinga kisha piga tena."
        ),
    },
    OpticalCauseCode.OOD_NON_HIVE: {
        "en": (
            "No hive entrance, bees, or brood comb detected — fill the frame "
            "with the comb or hive entrance at 15-25 cm."
        ),
        "sw": (
            "Hakuna nyuki, mlango wa mzinga, au sega lililoonekana — jaza picha "
            "na sega au mlango wa mzinga umbali wa sm 15-25."
        ),
    },
    OpticalCauseCode.INVALID_FRAME: {
        "en": "Camera frame could not be read — clean lens and capture again.",
        "sw": "Picha haikuweza kusomeka — safisha lenzi ya kamera kisha piga tena.",
    },
}


@dataclass(frozen=True)
class OpticalGateConfig:
    reference_short_edge: int = 512
    roi_margin_ratio: float = 0.15  # Central 70% ROI

    optimal_tenengrad_min: float = 60.0
    fair_tenengrad_min: float = 38.0

    glare_pixel_threshold: float = 248.0
    shadow_pixel_threshold: float = 10.0
    optimal_clipped_pct_max: float = 8.0
    fair_clipped_pct_max: float = 12.0
    glare_reject_pct: float = 8.5
    min_mean_luminance: float = 22.0

    michelson_tile_size: int = 64
    min_optimal_michelson: float = 0.24
    min_fair_michelson: float = 0.14
    harsh_partial_shade_spread: float = 0.56

    optimal_ood_min: float = 0.75
    fair_ood_min: float = 0.65
    ood_input_hw: Tuple[int, int] = (224, 224)
    hd_min_long_edge: int = 1600
    min_pass3_px_per_mm: float = 4.5
    min_egg_px_per_mm: float = 8.0
    egg_cone_max_edge_dist: float = 0.30


@dataclass(frozen=True)
class OpticalGateReport:
    tier: OpticalGateTier
    passed: bool
    alert_eligible: bool
    quality_score: float
    tenengrad_score: float
    glare_pct: float
    shadow_pct: float
    clipped_pct: float
    mean_luminance: float
    median_michelson_contrast: float
    partial_shade_spread: float
    harsh_partial_shade: bool
    ood_bee_comb_prob: float
    ood_source: str
    cause_code: OpticalCauseCode
    coaching_en: str
    coaching_sw: str
    latency_ms: float
    resolution_mode: str = "hd"
    degraded_resolution: bool = False
    varroa_egg_confidence: str = "normal"
    resolution_advisory: Optional[str] = None
    pipeline_mode: str = "mode_b"
    target_status: Dict[str, str] = field(default_factory=dict)
    px_per_mm: Optional[float] = None
    egg_cone_eligible: bool = False

    def to_frontend_dict(self) -> Dict[str, Any]:
        """Serializes directly into `OpticalGateReport` in beevision-offline-db.ts."""
        return {
            "tier": self.tier.value,
            "alertEligible": self.alert_eligible,
            "qualityScore": round(self.quality_score, 3),
            "tenengradScore": round(self.tenengrad_score, 2),
            "glarePct": round(self.glare_pct, 2),
            "shadowPct": round(self.shadow_pct, 2),
            "clippedPct": round(self.clipped_pct, 2),
            "meanLuminance": round(self.mean_luminance, 2),
            "medianMichelsonContrast": round(self.median_michelson_contrast, 3),
            "partialShadeSpread": round(self.partial_shade_spread, 3),
            "harshPartialShade": self.harsh_partial_shade,
            "oodBeeCombProb": round(self.ood_bee_comb_prob, 4),
            "oodSource": self.ood_source,
            "latencyMs": round(self.latency_ms, 2),
            "causeCode": self.cause_code.value,
            "coaching": {
                "en": self.coaching_en,
                "sw": self.coaching_sw,
            },
            "resolution_mode": self.resolution_mode,
            "degraded_resolution": self.degraded_resolution,
            "varroa_egg_confidence": self.varroa_egg_confidence,
            "resolution_advisory": self.resolution_advisory,
            "pipeline_mode": self.pipeline_mode,
            "target_status": dict(self.target_status),
            "px_per_mm": round(self.px_per_mm, 2) if self.px_per_mm is not None else None,
            "egg_cone_eligible": self.egg_cone_eligible,
        }


OodGateFn = Callable[[np.ndarray], float]


# ---------------------------------------------------------------------------
# 1. Pure-NumPy Image Normalization, Tenengrad & Local Michelson Contrast
# ---------------------------------------------------------------------------


def _ensure_rgb_uint8(frame: np.ndarray) -> Optional[np.ndarray]:
    arr = np.asarray(frame)
    if arr.size == 0:
        return None
    if arr.ndim == 2:
        arr = np.repeat(arr[:, :, None], 3, axis=2)
    elif arr.ndim == 3 and arr.shape[2] == 4:
        arr = arr[:, :, :3]
    elif arr.ndim != 3 or arr.shape[2] != 3:
        return None

    if arr.shape[0] < 16 or arr.shape[1] < 16:
        return None

    if np.issubdtype(arr.dtype, np.floating):
        if float(np.nanmax(arr)) <= 1.0:
            arr = arr * 255.0
        arr = np.clip(np.nan_to_num(arr, nan=0.0), 0.0, 255.0).astype(np.uint8)
    else:
        arr = np.clip(arr, 0, 255).astype(np.uint8)
    return arr


def _resize_bilinear_rgb(img: np.ndarray, target_h: int, target_w: int) -> np.ndarray:
    """Pure-NumPy bilinear resize for HxWx3 uint8 RGB frames."""
    src_h, src_w = img.shape[:2]
    if src_h == target_h and src_w == target_w:
        return img

    y_coords = np.linspace(0.0, src_h - 1, target_h, dtype=np.float32)
    x_coords = np.linspace(0.0, src_w - 1, target_w, dtype=np.float32)

    y0 = np.floor(y_coords).astype(np.int32)
    x0 = np.floor(x_coords).astype(np.int32)
    y1 = np.minimum(y0 + 1, src_h - 1)
    x1 = np.minimum(x0 + 1, src_w - 1)

    wy = (y_coords - y0)[:, None, None]
    wx = (x_coords - x0)[None, :, None]

    tl = img[y0[:, None], x0[None, :]].astype(np.float32)
    tr = img[y0[:, None], x1[None, :]].astype(np.float32)
    bl = img[y1[:, None], x0[None, :]].astype(np.float32)
    br = img[y1[:, None], x1[None, :]].astype(np.float32)

    top = tl * (1.0 - wx) + tr * wx
    bot = bl * (1.0 - wx) + br * wx
    out = top * (1.0 - wy) + bot * wy
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def normalize_short_edge(img_rgb: np.ndarray, short_edge: int = 512) -> np.ndarray:
    """Resizes frame preserving aspect ratio so min(H, W) == short_edge."""
    h, w = img_rgb.shape[:2]
    cur_short = min(h, w)
    if cur_short == short_edge:
        return img_rgb
    scale = short_edge / float(max(cur_short, 1))
    new_h = max(64, int(round(h * scale)))
    new_w = max(64, int(round(w * scale)))
    return _resize_bilinear_rgb(img_rgb, new_h, new_w)


def compute_normalized_tenengrad(
    gray: np.ndarray, roi_margin_ratio: float = 0.15
) -> float:
    """
    Computes Tenengrad Sobel gradient energy inside the central 70% ROI,
    scaled identically to `PhotoTriageView.tsx` (Optimal >= 60, Fair 38-59).
    """
    h, w = gray.shape
    y1 = max(1, int(math.floor(h * roi_margin_ratio)))
    y2 = min(h - 1, int(math.ceil(h * (1.0 - roi_margin_ratio))))
    x1 = max(1, int(math.floor(w * roi_margin_ratio)))
    x2 = min(w - 1, int(math.ceil(w * (1.0 - roi_margin_ratio))))
    if y2 <= y1 or x2 <= x1:
        return 0.0

    sub = gray[y1 - 1 : y2 + 1, x1 - 1 : x2 + 1].astype(np.float32)
    gx = (
        -sub[:-2, :-2]
        + sub[:-2, 2:]
        - 2.0 * sub[1:-1, :-2]
        + 2.0 * sub[1:-1, 2:]
        - sub[2:, :-2]
        + sub[2:, 2:]
    )
    gy = (
        -sub[:-2, :-2]
        - 2.0 * sub[:-2, 1:-1]
        - sub[:-2, 2:]
        + sub[2:, :-2]
        + 2.0 * sub[2:, 1:-1]
        + sub[2:, 2:]
    )
    mean_energy = float(np.mean(gx * gx + gy * gy))
    return float(math.sqrt(max(mean_energy, 0.0)) * 0.72)


def compute_local_michelson_metrics(
    gray: np.ndarray, tile_size: int = 64
) -> Tuple[float, float]:
    """
    Computes local Michelson contrast across non-overlapping 64x64 px tiles
    and measures partial-shade luminance spread (p90 - p10 tile brightness).
    """
    h, w = gray.shape
    rows = h // tile_size
    cols = w // tile_size
    if rows == 0 or cols == 0:
        hi = float(np.percentile(gray, 95))
        lo = float(np.percentile(gray, 5))
        return float((hi - lo) / (hi + lo + EPSILON)), 0.0

    cropped = gray[: rows * tile_size, : cols * tile_size].astype(np.float32)
    tiles = cropped.reshape(rows, tile_size, cols, tile_size).transpose(0, 2, 1, 3)
    flat_tiles = tiles.reshape(rows * cols, tile_size * tile_size)

    p95 = np.percentile(flat_tiles, 95, axis=1)
    p05 = np.percentile(flat_tiles, 5, axis=1)
    michelson = (p95 - p05) / (p95 + p05 + EPSILON)
    median_contrast = float(np.median(michelson))

    tile_means_norm = np.mean(flat_tiles, axis=1) / 255.0
    shade_spread = float(
        np.percentile(tile_means_norm, 90) - np.percentile(tile_means_norm, 10)
    )
    return median_contrast, shade_spread


# ---------------------------------------------------------------------------
# 2. Bee/Comb OOD Gate (ONNX MobileNetV3-Small + Heuristic Fallback)
# ---------------------------------------------------------------------------


def _sigmoid(x: float) -> float:
    x_clip = min(max(x, -40.0), 40.0)
    return 1.0 / (1.0 + math.exp(-x_clip))


def _softmax(vec: np.ndarray) -> np.ndarray:
    shifted = vec - float(np.max(vec))
    exps = np.exp(np.clip(shifted, -40.0, 0.0))
    return exps / (float(np.sum(exps)) + EPSILON)


def build_ood_onnx_session(model_path: str, intra_op_threads: int = 2) -> Any:
    """Loads INT8 MobileNetV3-Small OOD gate preferring XNNPACK on Pi 4/5."""
    if ort is None:
        raise RuntimeError("`onnxruntime` is required to mount the OOD ONNX gate.")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = intra_op_threads
    opts.inter_op_num_threads = 1
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    avail = set(ort.get_available_providers())
    providers = (
        ["XNNPACKExecutionProvider", "CPUExecutionProvider"]
        if "XNNPACKExecutionProvider" in avail
        else ["CPUExecutionProvider"]
    )
    return ort.InferenceSession(model_path, sess_options=opts, providers=providers)


def wrap_onnx_ood_gate(
    session: Any,
    input_hw: Tuple[int, int] = (224, 224),
    temperature_scale: float = 1.0,
) -> OodGateFn:
    """Wraps a MobileNetV3-Small ONNX OOD classifier into an OodGateFn."""
    input_name = session.get_inputs()[0].name
    temp = max(float(temperature_scale), 0.05)

    def _infer(rgb_512: np.ndarray) -> float:
        resized = _resize_bilinear_rgb(rgb_512, input_hw[0], input_hw[1])
        chw = (resized.astype(np.float32) / 255.0).transpose(2, 0, 1)
        tensor = ((chw - IMAGENET_MEAN) / IMAGENET_STD)[None, ...]
        raw = np.asarray(
            session.run(None, {input_name: np.ascontiguousarray(tensor)})[0],
            dtype=np.float64,
        ).reshape(-1)
        if raw.size == 0:
            return 0.0
        if raw.size == 1:
            return _sigmoid(float(raw[0]) / temp)
        probs = _softmax(raw / temp)
        if raw.size == 2:
            return float(probs[1])
        return float(1.0 - probs[0])

    return _infer


def heuristic_bee_comb_ood_prob(
    rgb_512: np.ndarray,
    gray_512: np.ndarray,
    median_michelson: float,
) -> float:
    """
    Zero-model fallback OOD gate used when ONNX weights are not mounted.
    """
    r = rgb_512[:, :, 0].astype(np.float32)
    g = rgb_512[:, :, 1].astype(np.float32)
    b = rgb_512[:, :, 2].astype(np.float32)

    warm_wax_or_bee = (
        (r >= g * 0.95)
        & (g >= b * 0.92)
        & (r > b + 8.0)
        & (gray_512 > 22.0)
        & (gray_512 < 238.0)
    )
    green_foliage = (g > r * 1.12) & (g > b * 1.12)
    blue_sky = (b > r * 1.18) & (b > g * 1.05)

    warm_frac = float(np.mean(warm_wax_or_bee))
    foliage_or_sky_frac = float(np.mean(green_foliage | blue_sky))
    texture_bonus = float(np.clip((median_michelson - 0.10) * 0.55, 0.0, 0.22))

    raw_score = 0.35 + 0.72 * warm_frac + texture_bonus - 0.65 * foliage_or_sky_frac
    return float(np.clip(raw_score, 0.05, 0.96))


# ---------------------------------------------------------------------------
# 3. Main OpticalQualityGate Engine (PRD-01)
# ---------------------------------------------------------------------------


class OpticalQualityGate:
    """
    Mandatory pre-inference optical & OOD gate for BeeVision v3.0.
    Blocks blurry, glare-blown, dark, partial-shade, or non-hive frames
    before disease/Varroa models execute.
    """

    def __init__(
        self,
        cfg: Optional[OpticalGateConfig] = None,
        ood_onnx_session: Optional[Any] = None,
        ood_temperature_scale: float = 1.0,
        custom_ood_fn: Optional[OodGateFn] = None,
    ) -> None:
        self.cfg = cfg or OpticalGateConfig()
        if custom_ood_fn is not None:
            self._ood_fn: Optional[OodGateFn] = custom_ood_fn
            self._ood_source = "custom_callable"
        elif ood_onnx_session is not None:
            self._ood_fn = wrap_onnx_ood_gate(
                ood_onnx_session,
                input_hw=self.cfg.ood_input_hw,
                temperature_scale=ood_temperature_scale,
            )
            self._ood_source = "onnx_mobilenetv3"
        else:
            self._ood_fn = None
            self._ood_source = "heuristic_fallback"

    @staticmethod
    def _build_report(
        tier: OpticalGateTier,
        cause: OpticalCauseCode,
        quality_score: float,
        tenengrad: float,
        glare_pct: float,
        shadow_pct: float,
        clipped_pct: float,
        mean_lum: float,
        michelson: float,
        shade_spread: float,
        harsh_shade: bool,
        ood_prob: float,
        ood_source: str,
        latency_ms: float,
        resolution_mode: str = "hd",
        degraded_resolution: bool = False,
        varroa_egg_confidence: str = "normal",
        resolution_advisory: Optional[str] = None,
        pipeline_mode: str = "mode_b",
        target_status: Optional[Dict[str, str]] = None,
        px_per_mm: Optional[float] = None,
        egg_cone_eligible: bool = False,
    ) -> OpticalGateReport:
        coaching = COACHING_MESSAGES[cause]
        return OpticalGateReport(
            tier=tier,
            passed=(tier != OpticalGateTier.REJECTED),
            alert_eligible=(tier == OpticalGateTier.OPTIMAL),
            quality_score=float(np.clip(quality_score, 0.0, 1.0)),
            tenengrad_score=tenengrad,
            glare_pct=glare_pct,
            shadow_pct=shadow_pct,
            clipped_pct=clipped_pct,
            mean_luminance=mean_lum,
            median_michelson_contrast=michelson,
            partial_shade_spread=shade_spread,
            harsh_partial_shade=harsh_shade,
            ood_bee_comb_prob=ood_prob,
            ood_source=ood_source,
            cause_code=cause,
            coaching_en=coaching["en"],
            coaching_sw=coaching["sw"],
            latency_ms=latency_ms,
            resolution_mode=resolution_mode,
            degraded_resolution=degraded_resolution,
            varroa_egg_confidence=varroa_egg_confidence,
            resolution_advisory=resolution_advisory,
            pipeline_mode=pipeline_mode,
            target_status=dict(target_status) if target_status is not None else {},
            px_per_mm=px_per_mm,
            egg_cone_eligible=egg_cone_eligible,
        )

    def _compute_continuous_quality(
        self,
        tenengrad: float,
        clipped_pct: float,
        michelson: float,
        shade_spread: float,
        ood_prob: float,
        tier: OpticalGateTier,
    ) -> float:
        sharp_s = float(np.clip((tenengrad - 25.0) / 55.0, 0.0, 1.0))
        clip_s = float(np.clip(1.0 - clipped_pct / 16.0, 0.0, 1.0))
        contrast_s = float(np.clip((michelson - 0.08) / 0.35, 0.0, 1.0))
        shade_s = float(np.clip(1.0 - max(0.0, shade_spread - 0.25) / 0.50, 0.0, 1.0))
        ood_s = float(np.clip((ood_prob - 0.45) / 0.50, 0.0, 1.0))

        raw = (
            0.32 * sharp_s
            + 0.22 * clip_s
            + 0.14 * contrast_s
            + 0.10 * shade_s
            + 0.22 * ood_s
        )
        if tier == OpticalGateTier.REJECTED:
            return min(raw, 0.30)
        if tier == OpticalGateTier.FAIR:
            return float(np.clip(raw, 0.45, 0.72))
        return float(np.clip(raw, 0.75, 1.0))

    def evaluate(
        self,
        frame_rgb: np.ndarray,
        px_per_mm: Optional[float] = None,
        max_edge_dist: Optional[float] = None,
        force_mode: Optional[str] = None,
    ) -> OpticalGateReport:
        """Evaluates an in-memory RGB image array against PRD-01 & spatial scale gates."""
        t0 = time.perf_counter()
        valid_px_mm: Optional[float] = None
        if px_per_mm is not None and not isinstance(px_per_mm, bool):
            try:
                f_px = float(px_per_mm)
                if math.isfinite(f_px) and f_px > 0.0:
                    valid_px_mm = f_px
            except (TypeError, ValueError):
                valid_px_mm = None

        rgb = _ensure_rgb_uint8(frame_rgb)
        if rgb is None:
            return self._build_report(
                tier=OpticalGateTier.REJECTED,
                cause=OpticalCauseCode.INVALID_FRAME,
                quality_score=0.0,
                tenengrad=0.0,
                glare_pct=0.0,
                shadow_pct=0.0,
                clipped_pct=0.0,
                mean_lum=0.0,
                michelson=0.0,
                shade_spread=0.0,
                harsh_shade=False,
                ood_prob=0.0,
                ood_source=self._ood_source,
                latency_ms=(time.perf_counter() - t0) * 1000.0,
                px_per_mm=valid_px_mm,
                egg_cone_eligible=False,
            )

        orig_h, orig_w = rgb.shape[:2]
        long_edge = max(orig_w, orig_h)
        egg_cone_eligible = False
        forced = force_mode.strip().lower() if isinstance(force_mode, str) else None

        if long_edge < self.cfg.hd_min_long_edge or forced == "mode_a":
            resolution_mode = "standard"
            degraded_resolution = True
            varroa_egg_confidence = "low"
            pipeline_mode = "mode_a"
            target_status: Dict[str, str] = {
                "varroa_mite": "INSUFFICIENT_RESOLUTION",
                "eggs": "INSUFFICIENT_RESOLUTION",
                "abnormal_larva": "INSUFFICIENT_RESOLUTION",
            }
            resolution_advisory: Optional[str] = (
                "Standard-resolution photo detected (<1,600 px long edge). "
                "Cell composition and adult bee counts are available, but send "
                "as an HD close-up (~30 cm / 15-25 cm) for reliable Varroa mite or egg checks."
            )
        else:
            resolution_mode = "hd"
            pipeline_mode = "mode_b"
            if valid_px_mm is not None and valid_px_mm < self.cfg.min_pass3_px_per_mm:
                degraded_resolution = True
                varroa_egg_confidence = "low"
                target_status = {
                    "varroa_mite": "INSUFFICIENT_RESOLUTION",
                    "eggs": "INSUFFICIENT_RESOLUTION",
                    "abnormal_larva": "INSUFFICIENT_RESOLUTION",
                }
                resolution_advisory = (
                    f"Spatial resolution {valid_px_mm:.1f} px/mm is below the 4.5 px/mm "
                    "Pass 3 threshold — re-shoot closer at 15-25 cm (~30 cm macro) "
                    "for reliable Varroa mite, lesion, and egg detection. / "
                    "Piga picha karibu zaidi (sm 15-25) kwa ukaguzi wa kupe wa Varroa na mayai."
                )
            elif valid_px_mm is not None and valid_px_mm < self.cfg.min_egg_px_per_mm:
                degraded_resolution = False
                varroa_egg_confidence = "normal"
                target_status = {
                    "varroa_mite": "evaluated",
                    "eggs": "INSUFFICIENT_RESOLUTION",
                    "abnormal_larva": "evaluated",
                }
                resolution_advisory = (
                    f"Spatial scale {valid_px_mm:.1f} px/mm supports Varroa and brood lesions, "
                    "but egg checks require >= 8.0 px/mm (15-25 cm macro close-up)."
                )
            elif valid_px_mm is not None:
                cone_ok = (
                    True
                    if max_edge_dist is None
                    else (float(max_edge_dist) <= self.cfg.egg_cone_max_edge_dist)
                )
                egg_cone_eligible = bool(cone_ok)
                degraded_resolution = False
                varroa_egg_confidence = "normal"
                target_status = {
                    "varroa_mite": "evaluated",
                    "eggs": "evaluated" if cone_ok else "INSUFFICIENT_RESOLUTION",
                    "abnormal_larva": "evaluated",
                }
                resolution_advisory = (
                    None
                    if cone_ok
                    else "Uncapped cells outside central 60% parallax cone (radius > 0.30). Center cells at 15-25 cm for egg checks."
                )
            else:
                degraded_resolution = False
                varroa_egg_confidence = "normal"
                target_status = {
                    "varroa_mite": "evaluated",
                    "eggs": "INSUFFICIENT_RESOLUTION",
                    "abnormal_larva": "evaluated",
                }
                resolution_advisory = None

        rgb_512 = normalize_short_edge(rgb, short_edge=self.cfg.reference_short_edge)
        gray = (
            0.299 * rgb_512[:, :, 0].astype(np.float32)
            + 0.587 * rgb_512[:, :, 1].astype(np.float32)
            + 0.114 * rgb_512[:, :, 2].astype(np.float32)
        )

        tenengrad = compute_normalized_tenengrad(gray, self.cfg.roi_margin_ratio)

        glare_pct = float(np.mean(gray > self.cfg.glare_pixel_threshold) * 100.0)
        shadow_pct = float(np.mean(gray < self.cfg.shadow_pixel_threshold) * 100.0)
        clipped_pct = glare_pct + shadow_pct
        mean_lum = float(np.mean(gray))

        michelson, shade_spread = compute_local_michelson_metrics(
            gray, tile_size=self.cfg.michelson_tile_size
        )
        harsh_shade = shade_spread >= self.cfg.harsh_partial_shade_spread

        if self._ood_fn is not None:
            ood_prob = float(np.clip(self._ood_fn(rgb_512), 0.0, 1.0))
        else:
            ood_prob = heuristic_bee_comb_ood_prob(rgb_512, gray, michelson)

        if ood_prob < self.cfg.fair_ood_min:
            tier, cause = OpticalGateTier.REJECTED, OpticalCauseCode.OOD_NON_HIVE
        elif glare_pct > self.cfg.glare_reject_pct or (
            clipped_pct > self.cfg.fair_clipped_pct_max and glare_pct >= shadow_pct
        ):
            tier, cause = OpticalGateTier.REJECTED, OpticalCauseCode.GLARE
        elif shadow_pct > self.cfg.fair_clipped_pct_max or mean_lum < self.cfg.min_mean_luminance:
            tier, cause = OpticalGateTier.REJECTED, OpticalCauseCode.LOW_LIGHT
        elif tenengrad < self.cfg.fair_tenengrad_min:
            tier, cause = OpticalGateTier.REJECTED, OpticalCauseCode.BLUR
        elif harsh_shade and clipped_pct > self.cfg.optimal_clipped_pct_max:
            tier, cause = OpticalGateTier.REJECTED, OpticalCauseCode.PARTIAL_SHADE
        elif (
            tenengrad >= self.cfg.optimal_tenengrad_min
            and clipped_pct <= self.cfg.optimal_clipped_pct_max
            and ood_prob >= self.cfg.optimal_ood_min
            and michelson >= self.cfg.min_optimal_michelson
            and not harsh_shade
        ):
            tier, cause = OpticalGateTier.OPTIMAL, OpticalCauseCode.OK
        else:
            tier = OpticalGateTier.FAIR
            cause = (
                OpticalCauseCode.PARTIAL_SHADE
                if harsh_shade
                else OpticalCauseCode.FAIR_ADVISORY
            )

        quality_score = self._compute_continuous_quality(
            tenengrad=tenengrad,
            clipped_pct=clipped_pct,
            michelson=michelson,
            shade_spread=shade_spread,
            ood_prob=ood_prob,
            tier=tier,
        )
        latency_ms = (time.perf_counter() - t0) * 1000.0

        return self._build_report(
            tier=tier,
            cause=cause,
            quality_score=quality_score,
            tenengrad=tenengrad,
            glare_pct=glare_pct,
            shadow_pct=shadow_pct,
            clipped_pct=clipped_pct,
            mean_lum=mean_lum,
            michelson=michelson,
            shade_spread=shade_spread,
            harsh_shade=harsh_shade,
            ood_prob=ood_prob,
            ood_source=self._ood_source,
            latency_ms=latency_ms,
            resolution_mode=resolution_mode,
            degraded_resolution=degraded_resolution,
            varroa_egg_confidence=varroa_egg_confidence,
            resolution_advisory=resolution_advisory,
            pipeline_mode=pipeline_mode,
            target_status=target_status,
            px_per_mm=valid_px_mm,
            egg_cone_eligible=egg_cone_eligible,
        )

    def evaluate_file(self, image_path: str | Path) -> OpticalGateReport:
        """Loads an image from disk and runs the PRD-01 Optical Gate."""
        if Image is None:
            raise RuntimeError("Pillow is required to read images from disk.")
        with Image.open(image_path) as img:
            normalized = ImageOps.exif_transpose(img) if ImageOps is not None else img
            rgb = np.asarray(normalized.convert("RGB"), dtype=np.uint8)
        return self.evaluate(rgb)


@dataclass(frozen=True)
class LegacyOpticalGateResult:
    tier: str
    allow_automated_alert: bool
    tenengrad_score: float
    glare_pct: float
    shadow_pct: float
    partial_shade_detected: bool
    capture_channel: str
    shutter_us: Optional[int]
    guidance_en: str
    report: OpticalGateReport


def evaluate_optical_gate(
    image: Any,
    config: Optional[OpticalGateConfig] = None,
    *,
    ood_bee_comb_score: Optional[float] = None,
    capture_channel: str = "rgb",
    shutter_us: Optional[int] = None,
    px_per_mm: Optional[float] = None,
    max_edge_dist: Optional[float] = None,
) -> LegacyOpticalGateResult:
    """Backward-compatible functional entry point wrapping OpticalQualityGate."""
    if Image is not None and isinstance(image, Image.Image):
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
    else:
        rgb = np.asarray(image, dtype=np.uint8)
    custom_ood = (lambda _img: float(ood_bee_comb_score)) if ood_bee_comb_score is not None else None
    rep = OpticalQualityGate(cfg=config, custom_ood_fn=custom_ood).evaluate(
        rgb,
        px_per_mm=px_per_mm,
        max_edge_dist=max_edge_dist,
    )
    tier_map = {
        OpticalGateTier.OPTIMAL: "Optimal",
        OpticalGateTier.FAIR: "Fair",
        OpticalGateTier.REJECTED: "Rejected",
    }
    tier_title = tier_map.get(rep.tier, str(rep.tier.value).title())
    return LegacyOpticalGateResult(
        tier=tier_title,
        allow_automated_alert=rep.alert_eligible,
        tenengrad_score=rep.tenengrad_score,
        glare_pct=rep.glare_pct,
        shadow_pct=rep.shadow_pct,
        partial_shade_detected=rep.harsh_partial_shade,
        capture_channel=capture_channel,
        shutter_us=shutter_us,
        guidance_en=rep.coaching_en,
        report=rep,
    )


# ---------------------------------------------------------------------------
# Self-Test Verification (Run: python -m ml.beehealth_ai.beehealth.optical_gate)
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    gate = OpticalQualityGate()

    yy, xx = np.mgrid[0:600, 0:800]
    cell_pattern = ((np.sin(xx * 0.45) * np.sin(yy * 0.45)) > 0).astype(np.float32)
    comb = np.zeros((600, 800, 3), dtype=np.uint8)
    comb[:, :, 0] = (120 + 75 * cell_pattern).astype(np.uint8)
    comb[:, :, 1] = (88 + 55 * cell_pattern).astype(np.uint8)
    comb[:, :, 2] = (32 + 20 * cell_pattern).astype(np.uint8)
    r_opt = gate.evaluate(comb)

    blur_comb = np.zeros((600, 800, 3), dtype=np.uint8)
    smooth = (np.sin(xx * 0.015) * 0.5 + 0.5).astype(np.float32)
    blur_comb[:, :, 0] = (135 + 30 * smooth).astype(np.uint8)
    blur_comb[:, :, 1] = (95 + 20 * smooth).astype(np.uint8)
    blur_comb[:, :, 2] = (40 + 10 * smooth).astype(np.uint8)
    r_blur = gate.evaluate(blur_comb)

    glare_comb = comb.copy()
    glare_comb[150:420, 200:550, :] = 255
    r_glare = gate.evaluate(glare_comb)

    grass = np.zeros((600, 800, 3), dtype=np.uint8)
    grass[:, :, 0] = (45 + 25 * cell_pattern).astype(np.uint8)
    grass[:, :, 1] = (130 + 60 * cell_pattern).astype(np.uint8)
    grass[:, :, 2] = (40 + 20 * cell_pattern).astype(np.uint8)
    r_ood = gate.evaluate(grass)

    half_shade = comb.copy()
    half_shade[:, :400, :] = (half_shade[:, :400, :] * 0.18).astype(np.uint8)
    half_shade[:, 400:, :] = np.clip(half_shade[:, 400:, :] * 1.45, 0, 255).astype(np.uint8)
    r_shade = gate.evaluate(half_shade)

    for label, res in (
        ("Optimal Comb ", r_opt),
        ("Blurry Comb  ", r_blur),
        ("Nectar Glare ", r_glare),
        ("OOD Grass    ", r_ood),
        ("Partial Shade", r_shade),
    ):
        print(
            f"[{label}] tier={res.tier.value:8s} cause={res.cause_code.value:13s} "
            f"tenengrad={res.tenengrad_score:5.1f} clip={res.clipped_pct:4.1f}% "
            f"mich={res.median_michelson_contrast:.2f} spread={res.partial_shade_spread:.2f} "
            f"ood={res.ood_bee_comb_prob:.2f} q={res.quality_score:.2f} ({res.latency_ms:.1f} ms)"
        )
