"""Two-Mode Optical Gate for FrameSense v2 (pure NumPy + Pillow, zero cv2/torch deps).

Enforces three deterministic optical quality tiers:
  - REJECTED: fails minimum usable resolution, sharpness, luma, or glare checks
  - STANDARD: passes all quality checks with 720 <= long_edge_px < 1600 (Mode A)
  - HD_DIAGNOSTIC: passes all quality checks with long_edge_px >= 1600 (Mode B)
"""

from __future__ import annotations

import io
from dataclasses import dataclass
from enum import Enum
from typing import Any, Dict, List, Tuple, Union

import numpy as np
from PIL import Image, ImageOps

MIN_USABLE_LONG_EDGE_PX: int = 720
HD_LONG_EDGE_PX: int = 1600
LAPLACIAN_NORM_LONG_EDGE_PX: int = 1280
MIN_SHARPNESS_LAPLACIAN: float = 55.0
MIN_MEAN_LUMA: float = 38.0
MAX_MEAN_LUMA: float = 232.0
BLOWN_PIXEL_THRESHOLD: int = 248
MAX_BLOWN_HIGHLIGHT_RATIO: float = 0.28

_MIN_VALID_DIMENSION_PX: int = 16

_COACHING_MESSAGES: Dict[str, Tuple[str, str]] = {
    "invalid_image": (
        "Image could not be decoded or is too small. Please capture and resend a clear photo of the comb.",
        "Picha haikuweza kusomwa au ni ndogo mno. Tafadhali piga picha nyingine iliyo wazi ya sega.",
    ),
    "low_resolution": (
        "Photo resolution is too low (<720 px). Send the full-size photo without heavy compression.",
        "Ubora wa picha ni mdogo sana (<720 px). Tuma picha halisi bila kuibana sana.",
    ),
    "blurry": (
        "Photo is blurry. Hold the camera steady 25-35 cm from the frame, tap to focus, and retake.",
        "Picha ina ukungu. Shika kamera kwa utulivu sm 25-35 kutoka kwenye fremu, gusa kulenga, kisha piga tena.",
    ),
    "underexposed": (
        "Photo is too dark. Move into open shade or brighter daylight and retake without flash glare.",
        "Picha ina giza sana. Hamia kwenye kivuli chenye mwanga wa mchana kisha piga tena.",
    ),
    "overexposed": (
        "Photo is overexposed. Angle the comb out of direct harsh sunlight and retake.",
        "Picha ina mwanga mkali kupita kiasi. Geuza fremu mbali na jua kali la moja kwa moja kisha piga tena.",
    ),
    "glare": (
        "Strong glare is washing out comb cells. Tilt the frame slightly out of direct sun and retake.",
        "Mwangaza mkali unaficha seli za sega. Inamisha fremu kidogo mbali na jua kisha piga tena.",
    ),
    "STANDARD": (
        "Standard resolution accepted (brood, honey, and bees). For varroa mites and eggs, send an HD photo (>=1600 px).",
        "Picha ya kawaida imekubaliwa (majira, asali na nyuki). Kwa utitiri wa varroa na mayai, tuma picha ya HD (>=1600 px).",
    ),
    "HD_DIAGNOSTIC": (
        "HD diagnostic quality confirmed. Full comb, bee census, and varroa/egg screening enabled.",
        "Ubora wa HD umethibitishwa. Uchambuzi kamili wa sega, nyuki, varroa na mayai umewashwa.",
    ),
}


class OpticalTier(str, Enum):
    """Deterministic optical quality tiers for FrameSense v2."""

    REJECTED = "REJECTED"
    STANDARD = "STANDARD"
    HD_DIAGNOSTIC = "HD_DIAGNOSTIC"


@dataclass(frozen=True)
class OpticalGateResult:
    """Immutable optical quality gate assessment for a single comb frame."""

    tier: OpticalTier
    passed: bool
    width: int
    height: int
    long_edge_px: int
    sharpness_laplacian: float
    mean_luma: float
    blown_highlight_ratio: float
    rejection_reasons: List[str]
    resolution_mode: str
    pipeline_mode: str
    coaching_en: str
    coaching_sw: str

    def to_dict(self) -> Dict[str, Any]:
        """Serialize the optical gate result to a JSON-compatible dictionary."""
        return {
            "tier": self.tier.value,
            "passed": self.passed,
            "width": self.width,
            "height": self.height,
            "long_edge_px": self.long_edge_px,
            "sharpness_laplacian": self.sharpness_laplacian,
            "mean_luma": self.mean_luma,
            "blown_highlight_ratio": self.blown_highlight_ratio,
            "rejection_reasons": list(self.rejection_reasons),
            "resolution_mode": self.resolution_mode,
            "pipeline_mode": self.pipeline_mode,
            "coaching_en": self.coaching_en,
            "coaching_sw": self.coaching_sw,
        }


def _invalid_image_result(width: int = 0, height: int = 0) -> OpticalGateResult:
    coaching_en, coaching_sw = _COACHING_MESSAGES["invalid_image"]
    return OpticalGateResult(
        tier=OpticalTier.REJECTED,
        passed=False,
        width=int(width),
        height=int(height),
        long_edge_px=max(int(width), int(height)),
        sharpness_laplacian=0.0,
        mean_luma=0.0,
        blown_highlight_ratio=0.0,
        rejection_reasons=["invalid_image"],
        resolution_mode="rejected",
        pipeline_mode="rejected",
        coaching_en=coaching_en,
        coaching_sw=coaching_sw,
    )


def _decode_to_rgb_array(
    image: Union[np.ndarray, Image.Image, bytes],
) -> Tuple[np.ndarray, Image.Image]:
    """Decode bytes, PIL Image, or ndarray into a fresh uint8 RGB array and PIL Image.

    Never mutates caller-supplied numpy arrays.
    """
    if isinstance(image, (bytes, bytearray, memoryview)):
        raw = bytes(image)
        if not raw:
            raise ValueError("Empty image bytes")
        with Image.open(io.BytesIO(raw)) as opened:
            pil_rgb = ImageOps.exif_transpose(opened).convert("RGB")
        rgb_uint8 = np.array(pil_rgb, dtype=np.uint8, copy=True)
        return rgb_uint8, pil_rgb

    if isinstance(image, Image.Image):
        pil_rgb = ImageOps.exif_transpose(image).convert("RGB")
        rgb_uint8 = np.array(pil_rgb, dtype=np.uint8, copy=True)
        return rgb_uint8, pil_rgb

    if isinstance(image, np.ndarray):
        if image.size == 0 or image.ndim not in (2, 3):
            raise ValueError("Unsupported ndarray shape")

        if image.ndim == 2:
            arr = np.repeat(image[:, :, np.newaxis], 3, axis=2)
        elif image.shape[2] == 1:
            arr = np.repeat(image, 3, axis=2)
        elif image.shape[2] in (3, 4):
            arr = image[:, :, :3]
        else:
            raise ValueError(f"Unsupported channel count: {image.shape[2]}")

        if np.issubdtype(arr.dtype, np.floating):
            if not np.all(np.isfinite(arr)):
                raise ValueError("Non-finite values in floating-point image")
            max_val = float(np.max(arr))
            min_val = float(np.min(arr))
            if max_val <= 1.0 and min_val >= 0.0:
                scaled = np.clip(arr.astype(np.float32) * 255.0, 0.0, 255.0)
            else:
                scaled = np.clip(arr.astype(np.float32), 0.0, 255.0)
            rgb_uint8 = np.rint(scaled).astype(np.uint8)
        elif arr.dtype == np.uint8:
            rgb_uint8 = np.array(arr, dtype=np.uint8, copy=True)
        elif np.issubdtype(arr.dtype, np.integer) or arr.dtype == np.bool_:
            rgb_uint8 = np.clip(arr, 0, 255).astype(np.uint8)
        else:
            raise ValueError(f"Unsupported ndarray dtype: {arr.dtype}")

        pil_rgb = Image.fromarray(rgb_uint8, mode="RGB")
        return rgb_uint8, pil_rgb

    raise TypeError(f"Unsupported image type: {type(image).__name__}")


def _rec601_luma(rgb: np.ndarray) -> np.ndarray:
    """Compute Rec.601 luma in float32 from an HxWx3 RGB array."""
    rgb_f = rgb.astype(np.float32, copy=False)
    return (
        0.299 * rgb_f[:, :, 0]
        + 0.587 * rgb_f[:, :, 1]
        + 0.114 * rgb_f[:, :, 2]
    ).astype(np.float32, copy=False)


def _compute_normalized_laplacian_sharpness(
    pil_rgb: Image.Image,
    rgb_uint8: np.ndarray,
    width: int,
    height: int,
) -> float:
    """Compute variance of the 4-neighbor Laplacian normalized to a 1280px long edge."""
    long_edge = max(width, height)
    if long_edge != LAPLACIAN_NORM_LONG_EDGE_PX:
        scale = LAPLACIAN_NORM_LONG_EDGE_PX / float(long_edge)
        new_w = max(1, int(round(width * scale)))
        new_h = max(1, int(round(height * scale)))
        resized_pil = pil_rgb.resize((new_w, new_h), Image.Resampling.BILINEAR)
        norm_rgb = np.asarray(resized_pil, dtype=np.uint8)
    else:
        norm_rgb = rgb_uint8

    gray = _rec601_luma(norm_rgb)
    if gray.shape[0] < 3 or gray.shape[1] < 3:
        return 0.0

    lap = (
        gray[0:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, 0:-2]
        + gray[1:-1, 2:]
        - 4.0 * gray[1:-1, 1:-1]
    )
    return float(np.var(lap, dtype=np.float64))


def evaluate_optical_gate(image: Union[np.ndarray, Image.Image, bytes]) -> OpticalGateResult:
    """Evaluate a comb frame against the FrameSense v2 two-mode optical quality gate."""
    try:
        rgb_uint8, pil_rgb = _decode_to_rgb_array(image)
    except (
        OSError,
        ValueError,
        SyntaxError,
        TypeError,
        EOFError,
        RuntimeError,
        Image.DecompressionBombError,
    ):
        return _invalid_image_result()

    height, width = int(rgb_uint8.shape[0]), int(rgb_uint8.shape[1])
    if min(width, height) < _MIN_VALID_DIMENSION_PX:
        return _invalid_image_result(width=width, height=height)

    long_edge_px = max(width, height)

    orig_luma = _rec601_luma(rgb_uint8)
    mean_luma = float(np.mean(orig_luma, dtype=np.float64))
    blown_highlight_ratio = float(
        np.mean(orig_luma >= BLOWN_PIXEL_THRESHOLD, dtype=np.float64)
    )
    sharpness_laplacian = _compute_normalized_laplacian_sharpness(
        pil_rgb=pil_rgb,
        rgb_uint8=rgb_uint8,
        width=width,
        height=height,
    )

    rejection_reasons: List[str] = []
    if long_edge_px < MIN_USABLE_LONG_EDGE_PX:
        rejection_reasons.append("low_resolution")
    if sharpness_laplacian < MIN_SHARPNESS_LAPLACIAN:
        rejection_reasons.append("blurry")
    if mean_luma < MIN_MEAN_LUMA:
        rejection_reasons.append("underexposed")
    if mean_luma > MAX_MEAN_LUMA:
        rejection_reasons.append("overexposed")
    if blown_highlight_ratio > MAX_BLOWN_HIGHLIGHT_RATIO:
        rejection_reasons.append("glare")

    if rejection_reasons:
        tier = OpticalTier.REJECTED
        passed = False
        resolution_mode = "rejected"
        pipeline_mode = "rejected"
        coaching_en, coaching_sw = _COACHING_MESSAGES[rejection_reasons[0]]
    elif long_edge_px >= HD_LONG_EDGE_PX:
        tier = OpticalTier.HD_DIAGNOSTIC
        passed = True
        resolution_mode = "hd"
        pipeline_mode = "mode_b"
        coaching_en, coaching_sw = _COACHING_MESSAGES[OpticalTier.HD_DIAGNOSTIC.value]
    else:
        tier = OpticalTier.STANDARD
        passed = True
        resolution_mode = "standard"
        pipeline_mode = "mode_a"
        coaching_en, coaching_sw = _COACHING_MESSAGES[OpticalTier.STANDARD.value]

    return OpticalGateResult(
        tier=tier,
        passed=passed,
        width=width,
        height=height,
        long_edge_px=long_edge_px,
        sharpness_laplacian=sharpness_laplacian,
        mean_luma=mean_luma,
        blown_highlight_ratio=blown_highlight_ratio,
        rejection_reasons=rejection_reasons,
        resolution_mode=resolution_mode,
        pipeline_mode=pipeline_mode,
        coaching_en=coaching_en,
        coaching_sw=coaching_sw,
    )
