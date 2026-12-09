"""
BeeVision v3.0 — Resolution-Normalized Tenengrad Optical Quality & OOD Gate
============================================================================
Replaces fixed raw Laplacian thresholds (which shift with camera resolution and
comb density) with:
  1. Short-edge normalization to 512 px.
  2. Tenengrad gradient energy (Sobel gx^2 + gy^2) normalized to 0..100.
  3. Specular glare (>248) and deep-shadow (<10) pixel clipping percentage.
  4. Optional OOD Bee/Comb presence score check.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import numpy as np
from PIL import Image


@dataclass
class OpticalGateResult:
    tier: str  # "Optimal" | "Fair" | "Rejected"
    tenengrad_score: float  # 0..100
    glare_pct: float  # 0..100
    shadow_pct: float  # 0..100
    clipped_pct: float  # glare_pct + shadow_pct
    mean_luminance: float  # 0..100
    ood_score: Optional[float]
    allow_automated_alert: bool
    guidance_en: str
    guidance_sw: str


def evaluate_optical_gate(
    image: Image.Image,
    normalize_short_edge: int = 512,
    ood_bee_comb_score: Optional[float] = None,
) -> OpticalGateResult:
    """Evaluates resolution-normalized Tenengrad sharpness, glare/shadow clipping, and OOD gate."""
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

    # Sobel Tenengrad gradient energy on interior pixels
    gx = (
        -gray[:-2, :-2] + gray[:-2, 2:]
        - 2.0 * gray[1:-1, :-2] + 2.0 * gray[1:-1, 2:]
        - gray[2:, :-2] + gray[2:, 2:]
    ) / 8.0
    gy = (
        -gray[:-2, :-2] - 2.0 * gray[:-2, 1:-1] - gray[:-2, 2:]
        + gray[2:, :-2] + 2.0 * gray[2:, 1:-1] + gray[2:, 2:]
    ) / 8.0
    tenengrad_energy = float(np.mean(gx * gx + gy * gy))
    tenengrad_score = min(100.0, round(float(np.log1p(tenengrad_energy) * 18.0), 1))

    # Tier classification per PRD v3.0 Section 3.3
    ood_rejected = ood_bee_comb_score is not None and ood_bee_comb_score < 0.65
    ood_fair_only = ood_bee_comb_score is not None and ood_bee_comb_score < 0.75

    if tenengrad_score < 38.0 or clipped_pct > 12.0 or ood_rejected:
        tier = "Rejected"
        allow_alert = False
        if ood_rejected:
            guidance_en = "No bees, hive entrance, or comb detected — frame the comb or entrance closely."
            guidance_sw = "Hakuna nyuki au sega lililoonekana — piga picha ya sega au mlango wa mzinga kwa karibu."
        elif glare_pct > 8.0:
            guidance_en = "Too much glare on wet comb — angle 30° off direct sun and re-shoot."
            guidance_sw = "Mwanga mkali umezidi kwenye sega — geuza pembe ya digrii 30 mbali na jua kali."
        elif shadow_pct > 8.0:
            guidance_en = "Deep comb shadow detected — step into indirect daylight so cells are visible."
            guidance_sw = "Kivuli kizito kimeziba seli — tumia mwanga wa kawaida wa mchana bila giza."
        else:
            guidance_en = "Low Tenengrad sharpness (motion blur) — hold steady 15–25 cm from comb and tap to focus."
            guidance_sw = "Picha ina ukungu — shikilia simu kwa utulivu sm 15–25 kutoka sega kisha gusa kulenga."
    elif tenengrad_score < 60.0 or clipped_pct > 8.0 or ood_fair_only:
        tier = "Fair"
        allow_alert = False
        guidance_en = "Fair optical quality — advisory only; automated alerts require >=3 frame consensus or audio corroboration."
        guidance_sw = "Ubora wa wastani — inafaa kwa ushauri; arifa za moja kwa moja zinahitaji uthibitisho wa picha >=3 au sauti."
    else:
        tier = "Optimal"
        allow_alert = True
        guidance_en = "Optimal Tenengrad macro sharpness & exposure — cleared for mite counting and automated alerting."
        guidance_sw = "Picha iko wazi kabisa na mwanga bora — tayari kwa uchunguzi wa Varroa na arifa sahihi."

    return OpticalGateResult(
        tier=tier,
        tenengrad_score=tenengrad_score,
        glare_pct=round(glare_pct, 2),
        shadow_pct=round(shadow_pct, 2),
        clipped_pct=round(clipped_pct, 2),
        mean_luminance=round(mean_lum, 1),
        ood_score=round(float(ood_bee_comb_score), 4) if ood_bee_comb_score is not None else None,
        allow_automated_alert=allow_alert,
        guidance_en=guidance_en,
        guidance_sw=guidance_sw,
    )
