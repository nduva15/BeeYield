"""
PRD-01: BeeVision Optical Quality, OOD & Multi-Spectral Capture Pipeline (BV-OPT-v3.0)
======================================================================================
Implements:
  1. Short-edge 512 px normalization + Central-70% ROI Tenengrad gradient energy.
  2. Specular glare (>248) & deep-shadow (<10) pixel clipping percentages.
  3. Local 64x64 tile Michelson contrast & harsh partial-shade detection.
  4. Multi-spectral capture channel metadata (RGB white, 780-850nm NIR, 525nm green;
     Bjerge et al., 2019) + shutter-speed check (<= 1/1000 s recommended for entrance bursts).
  5. Bee/Comb OOD Gate hook (accepts external MobileNetV3-Small INT8 probability or
     computes a fast chromatic/texture OOD fallback prior) + bilingual EN/SW coaching.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional

import numpy as np
from PIL import Image

CaptureChannel = Literal["rgb_white", "nir_780_850nm", "green_525nm"]


@dataclass
class OpticalGateResult:
    tier: str  # "Optimal" | "Fair" | "Rejected"
    tenengrad_score: float  # 0..100 (central 70% ROI at 512px short edge)
    glare_pct: float  # % pixels > 248
    shadow_pct: float  # % pixels < 10
    clipped_pct: float  # glare_pct + shadow_pct
    mean_luminance: float  # 0..100
    tile_michelson_contrast: float  # 0..1 mean local 64x64 tile Michelson contrast
    partial_shade_detected: bool
    ood_score: float  # 0..1 Bee/Comb probability
    capture_channel: CaptureChannel
    allow_automated_alert: bool
    guidance_en: str
    guidance_sw: str


def _compute_tile_michelson_and_shade(gray: np.ndarray, tile_px: int = 64) -> tuple[float, bool]:
    """Computes mean local 64x64 tile Michelson contrast and detects harsh partial shade."""
    h, w = gray.shape
    contrasts = []
    tile_means = []
    for y in range(0, h - tile_px + 1, tile_px):
        for x in range(0, w - tile_px + 1, tile_px):
            tile = gray[y : y + tile_px, x : x + tile_px]
            t_max = float(np.max(tile))
            t_min = float(np.min(tile))
            contrasts.append((t_max - t_min) / max(t_max + t_min, 1e-6))
            tile_means.append(float(np.mean(tile)))
    if not contrasts:
        return 0.5, False
    mean_michelson = float(np.mean(contrasts))
    # Harsh partial shade: >115 luminance jump between sunlit & shaded 64x64 tiles on same frame
    lum_spread = float(np.percentile(tile_means, 90) - np.percentile(tile_means, 10)) if len(tile_means) >= 4 else 0.0
    partial_shade = lum_spread >= 115.0
    return round(mean_michelson, 4), partial_shade


def _estimate_fallback_ood_score(arr_rgb: np.ndarray, tenengrad_score: float) -> float:
    """
    Fast chromatic/texture Bee-or-Comb OOD fallback when an external MobileNetV3-Small
    INT8 OOD model is not attached. Rejects uniform sky (blue-dominant), grass (green-dominant),
    or blank flat surfaces.
    """
    r = arr_rgb[:, :, 0]
    g = arr_rgb[:, :, 1]
    b = arr_rgb[:, :, 2]
    blue_dom = float(np.mean((b > r + 25.0) & (b > g + 15.0)))
    green_dom = float(np.mean((g > r + 22.0) & (g > b + 22.0)))
    if blue_dom > 0.45 or green_dom > 0.50:
        return 0.25
    if tenengrad_score < 12.0:
        return 0.40
    return 0.85


def evaluate_optical_gate(
    image: Image.Image,
    normalize_short_edge: int = 512,
    ood_bee_comb_score: Optional[float] = None,
    capture_channel: CaptureChannel = "rgb_white",
    shutter_us: Optional[int] = None,
) -> OpticalGateResult:
    """Evaluates PRD-01 (BV-OPT-v3.0) Optical Quality, Glare/Shade, Multi-Spectral & OOD Gate."""
    rgb = image.convert("RGB")
    w, h = rgb.size
    short = min(w, h)
    if short > 0 and short != normalize_short_edge:
        scale = normalize_short_edge / float(short)
        rgb = rgb.resize(
            (max(8, int(round(w * scale))), max(8, int(round(h * scale)))),
            Image.Resampling.BILINEAR,
        )

    arr = np.asarray(rgb, dtype=np.float32)
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Glare (>248) and deep shadow (<10) clipping percentages
    total_px = float(gray.size) or 1.0
    glare_pct = float(np.sum(gray > 248.0) / total_px) * 100.0
    shadow_pct = float(np.sum(gray < 10.0) / total_px) * 100.0
    clipped_pct = glare_pct + shadow_pct
    mean_lum = float(np.mean(gray) / 255.0) * 100.0

    # Central 70% ROI Tenengrad gradient energy (15% border margin cropped on each side)
    gh, gw = gray.shape
    y0, y1 = int(gh * 0.15), max(int(gh * 0.85), int(gh * 0.15) + 4)
    x0, x1 = int(gw * 0.15), max(int(gw * 0.85), int(gw * 0.15) + 4)
    roi = gray[y0:y1, x0:x1]

    gx = (
        -roi[:-2, :-2] + roi[:-2, 2:]
        - 2.0 * roi[1:-1, :-2] + 2.0 * roi[1:-1, 2:]
        - roi[2:, :-2] + roi[2:, 2:]
    ) / 8.0
    gy = (
        -roi[:-2, :-2] - 2.0 * roi[:-2, 1:-1] - roi[:-2, 2:]
        + roi[2:, :-2] + 2.0 * roi[2:, 1:-1] + roi[2:, 2:]
    ) / 8.0
    tenengrad_energy = float(np.mean(gx * gx + gy * gy))
    tenengrad_score = min(100.0, round(float(np.log1p(tenengrad_energy) * 18.0), 1))

    tile_michelson, partial_shade = _compute_tile_michelson_and_shade(gray, tile_px=64)
    ood_prob = (
        float(ood_bee_comb_score)
        if ood_bee_comb_score is not None
        else _estimate_fallback_ood_score(arr, tenengrad_score)
    )

    shutter_warning_en = (
        " Slow shutter detected (>1/1000s) — motion blur risk on flying bees."
        if shutter_us is not None and shutter_us > 1000
        else ""
    )

    # PRD-01 Section 3 Decision Matrix
    if tenengrad_score < 38.0 or clipped_pct > 12.0 or ood_prob < 0.65:
        tier = "Rejected"
        allow_alert = False
        if ood_prob < 0.65:
            guidance_en = "No hive entrance, bees, or comb detected (OOD) — frame the brood comb or entrance closely."
            guidance_sw = "Hakuna nyuki au sega lililoonekana (OOD) — piga picha ya sega au mlango wa mzinga kwa karibu."
        elif glare_pct > 8.0:
            guidance_en = "Too much glare on wet nectar — angle frame 30° away from sun."
            guidance_sw = "Mwanga mkali kwenye asali — geuza fremu kidogo mbali na jua."
        elif shadow_pct > 8.0:
            guidance_en = "Deep comb shadow detected — step into indirect daylight so brood cells are visible."
            guidance_sw = "Kivuli kizito kimeziba seli — tumia mwanga wa kawaida wa mchana."
        else:
            guidance_en = f"Low central-ROI Tenengrad sharpness (blur) — hold steady 15–20 cm and tap to focus.{shutter_warning_en}"
            guidance_sw = "Picha ina ukungu — shikilia simu kwa utulivu sm 15–20 kutoka sega kisha gusa kulenga."
    elif tenengrad_score < 60.0 or clipped_pct > 8.0 or ood_prob < 0.75 or partial_shade:
        tier = "Fair"
        allow_alert = False
        if partial_shade:
            guidance_en = "Harsh partial shade across comb — move frame fully into indirect shade for Tier-1 alerting."
            guidance_sw = "Kivuli nusu kwenye sega — hamisha fremu yote kwenye kivuli cha kawaida."
        else:
            guidance_en = f"Tier 2 (Fair) — advisory only; automated alerts require >=3 frames or Edge Sound corroboration.{shutter_warning_en}"
            guidance_sw = "Daraja la 2 (Wastani) — ushauri pekee; arifa zinahitaji picha >=3 au uthibitisho wa sauti."
    else:
        tier = "Optimal"
        allow_alert = True
        ch_note = f" [{capture_channel}]" if capture_channel != "rgb_white" else ""
        guidance_en = f"Tier 1 (Optimal){ch_note} — sharp central-70% ROI & balanced exposure; cleared for Varroa & disease alerting."
        guidance_sw = "Daraja la 1 (Bora Kabisa) — picha iko wazi na mwanga mzuri; tayari kwa uchunguzi wa Varroa na magonjwa."

    return OpticalGateResult(
        tier=tier,
        tenengrad_score=tenengrad_score,
        glare_pct=round(glare_pct, 2),
        shadow_pct=round(shadow_pct, 2),
        clipped_pct=round(clipped_pct, 2),
        mean_luminance=round(mean_lum, 1),
        tile_michelson_contrast=tile_michelson,
        partial_shade_detected=partial_shade,
        ood_score=round(ood_prob, 4),
        capture_channel=capture_channel,
        allow_automated_alert=allow_alert,
        guidance_en=guidance_en,
        guidance_sw=guidance_sw,
    )
