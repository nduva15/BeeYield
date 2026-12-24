"""
Inbound RabbitMQ Worker (`ceba.events` -> `whatsapp.inbound.*`)
===============================================================
Consumes canonical `InboundWhatsAppEvent` payloads from RabbitMQ (`ceba.events`,
`whatsapp.inbound.#`) and supports two compatible entrypoints:

  1. `process_event(event, *, now_utc=None)` (full v27.0 multimodal pipeline):
     - Strict multi-tenant identity resolution from `wa_id` via `wa_farmer_sessions`
       (never trusts `event["farmer_id"]` or `event["user_id"]`).
     - Two-step SSRF-guarded media download (`WhatsAppClient.download_media`).
     - Decompression-bomb-safe Pillow RGB decode with EXIF orientation fix.
     - Optical quality & resolution gating (`OpticalQualityGate`: `mode_a` vs `mode_b`).
     - FrameSense comb analysis -> 3-layer annotated JPEG overlay (`<= 1280px`, `<= 5 MB`).
     - Overlay upload & delivery (`upload_media` + `send_image`) with honest dry-run mode
       when WhatsApp credentials are unset.
     - Localized EN/SW interactive summary buttons (`1..3` buttons, titles `<= 20` chars).
     - `FrameSenseSnapshot` projection -> `DualTrackFusionEngine.evaluate(...)` ->
       optional `ProactiveWorker.process_fusion_event(...)`.
     - Routing for `text`, `audio` (incl. `voice`), `interactive`, and `button` messages.

  2. `handle_event(routing_key, payload)` (Track 2 direct image-overlay entrypoint):
     - Downloads inbound image media (unless `image_bytes` is already attached).
     - Runs optical gate, analyzer, 3-layer renderer, caption builder, upload + send_image,
       and falls back cleanly to `send_text` on render or upload failure.

Design invariants:
- `aio_pika` is imported lazily only when connecting to a live broker.
- `PIL` and `numpy` are imported lazily inside image handling paths.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import inspect
import io
import json
import logging
import math
import os
import re
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from app.core.config import settings
from app.fusion.multimodal_fusion import (
    DualTrackFusionEngine,
    ForageSeason,
    FrameSenseSnapshot,
    normalize_queen_cell_type,
)
from app.repositories.whatsapp_v27_repository import (
    WhatsAppV27Repository,
    normalize_wa_id,
)
from app.multimodal.framesense_client import FrameSenseClient, FrameSenseV2Result
from app.services.proactive_worker import parse_shadow_verdict_token
from app.services.whatsapp_client import (
    MAX_IMAGE_CAPTION_CHARS,
    MAX_IMAGE_UPLOAD_BYTES,
    WHATSAPP_OVERLAY_TARGET_BYTES,
    WhatsAppClient,
    clamp_whatsapp_jpeg,
)

logger = logging.getLogger("beeyield.inbound_worker")

DEFAULT_EXCHANGE_NAME = "ceba.events"
DEFAULT_EXCHANGE_TYPE = "topic"
DEFAULT_QUEUE_NAME = "ceba.whatsapp.inbound"
DEFAULT_BINDING_KEY = "whatsapp.inbound.*"

DEFAULT_MAX_IMAGE_BYTES = 12 * 1024 * 1024
DEFAULT_MAX_IMAGE_PIXELS = 40_000_000
DEFAULT_MAX_OVERLAY_DIM = 1280
MAX_BUTTON_TITLE_CHARS = 20
_IMAGE_DOCUMENT_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff")

_HIVE_ID_VALUE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$")
_HIVE_ID_TEXT_RE = re.compile(
    r"\b([A-Z]{2,8}-H\d{1,4}|HIVE[-_\s]?\d{1,4}|H-\d{1,4})\b",
    re.IGNORECASE,
)
_FOOD_STORE_KEYS = ("capped_honey", "nectar", "bee_bread_pollen")
_IGNORED_PEST_LABELS = frozenset({"", "none", "unknown", "ok", "healthy"})


def _import_aio_pika() -> Any:
    import aio_pika  # type: ignore[import-not-found]

    return aio_pika


def _ensure_utc(dt: Optional[datetime] = None) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _extract_lang(payload: Dict[str, Any]) -> str:
    raw = (
        payload.get("lang")
        or payload.get("language")
        or payload.get("language_code")
        or "en"
    )
    code = str(raw).strip().lower()
    if code.startswith("sw"):
        return "sw"
    return "en"


def _extract_field(obj: Any, *names: str, default: Any = None) -> Any:
    if obj is None:
        return default
    if isinstance(obj, dict):
        for name in names:
            if name in obj and obj[name] is not None:
                return obj[name]
        return default
    for name in names:
        val = getattr(obj, name, None)
        if val is not None:
            return val
    return default


def _to_finite_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _to_nonneg_int(value: Any, default: int = 0) -> int:
    num = _to_finite_float(value)
    if num is None or num < 0:
        return default
    return int(round(num))


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _extract_issues(payload: Dict[str, Any], result: Any) -> List[Dict[str, Any]]:
    raw_issues = payload.get("issues")
    if raw_issues is None:
        raw_issues = _extract_field(result, "issues", default=())
    if not raw_issues:
        return []
    out: List[Dict[str, Any]] = []
    for item in raw_issues:
        if isinstance(item, dict):
            out.append(item)
    return out


def _normalize_pest_flag(issue: Any) -> Optional[str]:
    if isinstance(issue, str):
        raw = issue
    else:
        raw = _extract_field(issue, "label", "category", "type", "kind", "name", default="")
    cleaned = re.sub(r"\s+", "_", str(raw or "").strip().lower()).strip("_")
    if cleaned in _IGNORED_PEST_LABELS:
        return None
    return cleaned


def _unpack_analyzer_output(
    raw_output: Any,
) -> Tuple[Any, List[Dict[str, Any]], Optional[Any]]:
    if isinstance(raw_output, tuple):
        if len(raw_output) >= 3:
            fs_res, issues, mask = raw_output[0], raw_output[1], raw_output[2]
            return fs_res, list(issues or ()), mask
        if len(raw_output) == 2:
            fs_res, issues = raw_output[0], raw_output[1]
            return fs_res, list(issues or ()), None
        if len(raw_output) == 1:
            return raw_output[0], [], None
        return None, [], None
    if isinstance(raw_output, dict) and "result" in raw_output:
        return (
            raw_output.get("result"),
            list(raw_output.get("issues") or ()),
            raw_output.get("occluded_mask"),
        )
    return raw_output, [], None


def _default_optical_gate_evaluate(rgb: Any) -> Any:
    try:
        from ml.beehealth_ai.beehealth.optical_gate import OpticalQualityGate

        return OpticalQualityGate().evaluate(rgb)
    except ImportError:
        from app.vision.optical_gate import evaluate_optical_gate

        res = evaluate_optical_gate(rgb)
        degraded = res.resolution_mode != "hd"
        return {
            "tier": res.tier.value,
            "passed": res.passed,
            "resolution_mode": res.resolution_mode,
            "pipeline_mode": res.pipeline_mode,
            "degraded_resolution": degraded,
            "varroa_egg_confidence": "low" if degraded else "normal",
            "coaching_en": res.coaching_en,
            "coaching_sw": res.coaching_sw,
            "rejection_reasons": list(res.rejection_reasons),
        }


def _default_analyze_frame_sense(rgb: Any) -> Any:
    try:
        from ml.beehealth_ai.beehealth.framesense import BeeCensusBox, analyze_frame_sense
    except ImportError:
        from app.vision.inference_engine import FrameSenseEngine

        inf_res = FrameSenseEngine().run_sync(rgb)
        payload = inf_res.overlay_payload
        diag = inf_res.diagnostics if isinstance(inf_res.diagnostics, dict) else {}
        adult_bees = diag.get("adult_bees") if isinstance(diag.get("adult_bees"), dict) else {}
        cell_counts = diag.get("cell_counts") if isinstance(diag.get("cell_counts"), dict) else {}
        swarm = diag.get("swarm_visual_signals") if isinstance(diag.get("swarm_visual_signals"), dict) else {}
        summary = {
            "comb_found": bool(cell_counts) or len(payload.cells) > 0,
            "readable_pct": payload.readable_pct,
            "resolution_mode": payload.resolution_mode,
            "total_cells_detected": len(payload.cells),
            "total_bees": int(adult_bees.get("count", len(payload.bees))),
            "bee_coverage_pct": adult_bees.get("bee_coverage_pct"),
            "brood_solidity_pct": diag.get("brood_solidity_pct"),
            "reserves_area_pct": diag.get("food_stores_pct"),
            "queen_cell_count": int(swarm.get("capped_queen_cell_count", 0)),
            "queen_cup_count": int(swarm.get("queen_cup_count", 0)),
            "cells": payload.cells,
            "bee_boxes": payload.bees,
            "queen_cells": [i for i in payload.issues if "queen" in str(getattr(i, "label", "")).lower()],
        }
        return summary, list(payload.issues), inf_res.occluded_mask

    bee_boxes = None
    try:
        from ml.beehealth_ai.beehealth.bee_counter import count_bees_in_frame

        bee_res = count_bees_in_frame(rgb)
        candidates = getattr(bee_res, "candidates", None) or ()
        if candidates:
            bee_boxes = [
                BeeCensusBox(
                    x1_norm=float(c.x1_norm),
                    y1_norm=float(c.y1_norm),
                    x2_norm=float(c.x2_norm),
                    y2_norm=float(c.y2_norm),
                    caste=str(getattr(c, "caste", "worker") or "worker"),
                    confidence=float(getattr(c, "confidence", 0.5)),
                )
                for c in candidates
            ]
    except Exception as exc:
        logger.debug("bee_counter unavailable or skipped in _default_analyze_frame_sense: %s", type(exc).__name__)

    return analyze_frame_sense(rgb, bee_boxes=bee_boxes)


def _default_render_overlay(
    rgb: Any,
    result: Any,
    *,
    issues: Sequence[Dict[str, Any]] = (),
    occluded_mask: Optional[Any] = None,
    max_dim: int = DEFAULT_MAX_OVERLAY_DIM,
    quality: int = 82,
    max_bytes: int = WHATSAPP_OVERLAY_TARGET_BYTES,
    channel: Optional[str] = "whatsapp",
    pipeline_mode: Optional[str] = None,
) -> bytes:
    try:
        from ml.beehealth_ai.beehealth.framesense_render import render_framesense_overlay

        return render_framesense_overlay(
            rgb,
            result,
            issues=issues,
            occluded_mask=occluded_mask,
            max_dim=max_dim,
            quality=quality,
            max_bytes=max_bytes,
            channel=channel,
            pipeline_mode=pipeline_mode,
        )
    except ImportError:
        from app.vision.overlay_renderer import render_framesense_overlay as pillow_render

        return pillow_render(
            rgb,
            result,
            issues=issues,
            occluded_mask=occluded_mask,
            channel=channel,
            max_dim=max_dim,
            quality=quality,
            max_bytes=max_bytes,
            pipeline_mode=pipeline_mode,
        )


def build_framesense_snapshot(
    fs_result: Any,
    *,
    inspected_at_utc: datetime,
    pipeline_mode: str = "mode_b",
    issues: Sequence[Any] = (),
    varroa_per_100_bees: Optional[float] = None,
) -> FrameSenseSnapshot:
    """
    Convert a `FrameSenseResult` (or compatible dict) into a canonical
    `FrameSenseSnapshot` for `DualTrackFusionEngine`.

    Low-resolution `mode_a` photos map to `capture_mode="STANDARD"` and force
    `varroa_per_100_bees=None` so degraded images cannot trigger Varroa alerts.
    """
    capture_mode = (
        "HD_DIAGNOSTIC"
        if str(pipeline_mode or "").strip().lower() == "mode_b"
        else "STANDARD"
    )

    bee_boxes = list(_extract_field(fs_result, "bee_boxes", default=()) or ())
    total_bees_raw = _extract_field(fs_result, "total_bees")
    adult_bee_count = _to_nonneg_int(total_bees_raw, default=0)
    if adult_bee_count == 0 and bee_boxes:
        adult_bee_count = len(bee_boxes)

    bee_coverage_pct = _to_finite_float(_extract_field(fs_result, "bee_coverage_pct"))
    crowding_index = _to_finite_float(_extract_field(fs_result, "crowding_index"))

    area_pcts_raw = _extract_field(fs_result, "area_percentages", default=None)
    area_pcts: Dict[str, Any] = area_pcts_raw if isinstance(area_pcts_raw, dict) else {}

    drone_raw = area_pcts.get("drone_brood")
    if drone_raw is None:
        drone_raw = _extract_field(fs_result, "drone_brood_pct")
    drone_brood_val = _to_finite_float(drone_raw)
    drone_brood_pct = _clamp(drone_brood_val, 0.0, 100.0) if drone_brood_val is not None else 0.0

    food_stores_pct: Optional[float] = None
    if area_pcts:
        food_vals = [_to_finite_float(area_pcts.get(k)) for k in _FOOD_STORE_KEYS]
        present_food = [v for v in food_vals if v is not None]
        if present_food:
            food_stores_pct = round(_clamp(sum(present_food), 0.0, 100.0), 2)
    if food_stores_pct is None:
        reserves_val = _to_finite_float(_extract_field(fs_result, "reserves_area_pct"))
        if reserves_val is not None:
            food_stores_pct = round(_clamp(reserves_val, 0.0, 100.0), 2)

    solidity_val = _to_finite_float(_extract_field(fs_result, "brood_solidity_pct"))
    brood_pattern_score: Optional[float] = None
    if solidity_val is not None:
        brood_pattern_score = round(_clamp(solidity_val / 100.0, 0.0, 1.0), 4)

    queen_cells = list(_extract_field(fs_result, "queen_cells", default=()) or ())
    queen_cup_raw = _extract_field(fs_result, "queen_cup_count")
    queen_cups = _to_nonneg_int(queen_cup_raw, default=0)
    if queen_cups == 0 and queen_cells:
        queen_cups = sum(
            1
            for q in queen_cells
            if str(_extract_field(q, "kind", "type", "label", default="")).strip().lower() == "queen_cup"
        )

    queen_cell_raw = _extract_field(fs_result, "queen_cell_count")
    capped_queen_cells = _to_nonneg_int(queen_cell_raw, default=0)
    if capped_queen_cells == 0 and queen_cells:
        capped_queen_cells = sum(
            1
            for q in queen_cells
            if str(_extract_field(q, "kind", "type", "label", default="")).strip().lower()
            in ("queen_cell", "capped_queen_cell")
        )

    raw_q_cell_type = _extract_field(fs_result, "queen_cell_type", default=None)
    if raw_q_cell_type is None and queen_cells:
        for q in queen_cells:
            cand_type = _extract_field(q, "queen_cell_type", "location", default=None)
            if cand_type is not None:
                raw_q_cell_type = cand_type
                break
    queen_cell_type = normalize_queen_cell_type(
        str(raw_q_cell_type) if raw_q_cell_type is not None else None
    )

    raw_varroa = varroa_per_100_bees
    if raw_varroa is None:
        raw_varroa = _extract_field(fs_result, "varroa_per_100_bees")
    eff_varroa: Optional[float] = None
    if capture_mode == "HD_DIAGNOSTIC":
        v_num = _to_finite_float(raw_varroa)
        if v_num is not None and v_num >= 0.0:
            eff_varroa = round(v_num, 3)

    pest_set = {
        flag
        for item in (issues or ())
        if (flag := _normalize_pest_flag(item)) is not None
        and (capture_mode == "HD_DIAGNOSTIC" or "varroa" not in flag)
    }

    return FrameSenseSnapshot(
        inspected_at_utc=_ensure_utc(inspected_at_utc),
        capture_mode=capture_mode,
        adult_bee_count=adult_bee_count,
        bee_coverage_pct=bee_coverage_pct,
        crowding_index=crowding_index,
        drone_brood_pct=drone_brood_pct,
        food_stores_pct=food_stores_pct,
        brood_pattern_score=brood_pattern_score,
        queen_cups=queen_cups,
        capped_queen_cells=capped_queen_cells,
        queen_cell_type=queen_cell_type,
        varroa_per_100_bees=eff_varroa,
        pest_flags=sorted(pest_set),
    )


def _clean_hive_id(raw: Any) -> Optional[str]:
    if not isinstance(raw, str):
        return None
    candidate = raw.strip()
    if not candidate:
        return None
    if _HIVE_ID_VALUE_RE.fullmatch(candidate):
        return candidate
    return None


def _extract_hive_id(
    event: Dict[str, Any],
    session: Dict[str, Any],
    caption: Optional[str] = None,
) -> Optional[str]:
    """
    Resolve `hive_id` from explicit event metadata, `event["hive_id"]`,
    `session["session_state"]["active_hive_id"]`, or bounded regex in caption/text.
    """
    metadata = event.get("metadata") if isinstance(event.get("metadata"), dict) else {}
    for candidate in (metadata.get("hive_id"), event.get("hive_id")):
        cleaned = _clean_hive_id(candidate)
        if cleaned is not None:
            return cleaned

    session_state = session.get("session_state") if isinstance(session.get("session_state"), dict) else {}
    state_hive = _clean_hive_id(session_state.get("active_hive_id"))
    if state_hive is not None:
        return state_hive

    for text_src in (caption, event.get("text")):
        if not isinstance(text_src, str) or not text_src.strip():
            continue
        match = _HIVE_ID_TEXT_RE.search(text_src)
        if match:
            normalized = re.sub(r"[\s_]+", "-", match.group(1).strip().upper())
            cleaned = _clean_hive_id(normalized)
            if cleaned is not None:
                return cleaned

    return None


def _decode_image_rgb(raw_bytes: bytes, max_pixels: int = DEFAULT_MAX_IMAGE_PIXELS) -> Any:
    """
    Decode raw image bytes to an `(H, W, 3)` uint8 RGB numpy array with
    pre-decode pixel-count decompression bomb protection and EXIF orientation fix.
    """
    import numpy as np
    from PIL import Image, ImageOps, UnidentifiedImageError

    if not isinstance(raw_bytes, (bytes, bytearray)) or not raw_bytes:
        raise ValueError("Image payload is empty")
    if max_pixels <= 0:
        raise ValueError("max_pixels must be positive")

    try:
        with Image.open(io.BytesIO(bytes(raw_bytes))) as img:
            width, height = img.size
            if width <= 0 or height <= 0:
                raise ValueError(f"Invalid image dimensions: {width}x{height}")
            if (width * height) > max_pixels:
                raise ValueError(
                    f"Image pixel count ({width * height}) exceeds safety limit ({max_pixels})"
                )
            transposed = ImageOps.exif_transpose(img)
            rgb_img = transposed.convert("RGB")
            return np.asarray(rgb_img, dtype=np.uint8).copy()
    except Image.DecompressionBombError as exc:
        raise ValueError("Image exceeds decompression bomb pixel limit") from exc
    except UnidentifiedImageError as exc:
        raise ValueError("Uploaded media is not a valid image") from exc


def _resolve_season(event: Dict[str, Any]) -> ForageSeason:
    metadata = event.get("metadata") if isinstance(event.get("metadata"), dict) else {}
    raw_season = metadata.get("season")
    if isinstance(raw_season, ForageSeason):
        return raw_season
    if isinstance(raw_season, str):
        key = raw_season.strip().upper()
        try:
            return ForageSeason(key)
        except ValueError:
            pass
    return ForageSeason.TRANSITION


def _build_overlay_caption(
    *,
    lang: str,
    hive_id: Optional[str],
    fs_result: Any,
    issues: Sequence[Any],
    degraded_resolution: bool,
) -> str:
    cells_list = list(_extract_field(fs_result, "cells", default=()) or ())
    bees_list = list(_extract_field(fs_result, "bee_boxes", default=()) or ())
    q_cells = _to_nonneg_int(_extract_field(fs_result, "queen_cell_count"), default=0)
    q_cups = _to_nonneg_int(_extract_field(fs_result, "queen_cup_count"), default=0)
    cell_count = _to_nonneg_int(_extract_field(fs_result, "total_cells_detected"), default=len(cells_list))
    bee_count = _to_nonneg_int(_extract_field(fs_result, "total_bees"), default=len(bees_list))
    brood_pct = _to_finite_float(_extract_field(fs_result, "brood_area_pct"))
    reserves_pct = _to_finite_float(_extract_field(fs_result, "reserves_area_pct"))
    issue_count = len(issues or ())

    hive_label = hive_id or ("Mzinga" if lang == "sw" else "Comb")
    brood_str = f"{brood_pct:.0f}%" if brood_pct is not None else "n/a"
    res_str = f"{reserves_pct:.0f}%" if reserves_pct is not None else "n/a"

    if lang == "sw":
        parts = [
            f"FrameSense ({hive_label}): Seli {cell_count:,} | Nyuki {bee_count:,}",
            f"Watoto {brood_str} | Akiba {res_str} | Malkia {q_cells}/{q_cups} | Tatizo {issue_count}",
        ]
        if degraded_resolution:
            parts.append("Picha ya kiwango cha chini (Mode A) — tuma picha kama Document/HD kwa ukaguzi wa Varroa.")
    else:
        parts = [
            f"FrameSense ({hive_label}): Cells {cell_count:,} | Bees {bee_count:,}",
            f"Brood {brood_str} | Stores {res_str} | Queen {q_cells}/{q_cups} | Issues {issue_count}",
        ]
        if degraded_resolution:
            parts.append("Standard res (Mode A) — send photo as Document/HD for Varroa & egg checks.")

    return " | ".join(parts)[:MAX_IMAGE_CAPTION_CHARS]


def _build_summary_buttons(lang: str, *, mode_a: bool) -> Tuple[str, List[Dict[str, str]]]:
    if lang == "sw":
        if mode_a:
            body = (
                "Uchambuzi wa FrameSense (Mode A) umekamilika. "
                "Kwa ukaguzi wa Varroa na mayai, tuma picha ya HD kama Document."
            )
            buttons = [
                {"id": "FS_HD_GUIDE", "title": "Tuma Picha HD"[:MAX_BUTTON_TITLE_CHARS]},
                {"id": "FS_LOG_INSPECTION", "title": "Rekodi Ukaguzi"[:MAX_BUTTON_TITLE_CHARS]},
                {"id": "FS_ASK_CEBA", "title": "Uliza CEBA AI"[:MAX_BUTTON_TITLE_CHARS]},
            ]
        else:
            body = (
                "Uchambuzi wa FrameSense HD (Mode B) umekamilika. "
                "Chagua hatua inayofuata hapa chini."
            )
            buttons = [
                {"id": "FS_LOG_INSPECTION", "title": "Rekodi Ukaguzi"[:MAX_BUTTON_TITLE_CHARS]},
                {"id": "FS_ASK_CEBA", "title": "Uliza CEBA AI"[:MAX_BUTTON_TITLE_CHARS]},
                {"id": "FS_NEW_PHOTO", "title": "Tuma Nyingine"[:MAX_BUTTON_TITLE_CHARS]},
            ]
        return body, buttons

    if mode_a:
        body = (
            "FrameSense Standard (Mode A) analysis complete. "
            "For Varroa and egg checks, resend the frame photo as an HD Document."
        )
        buttons = [
            {"id": "FS_HD_GUIDE", "title": "How to Send HD"[:MAX_BUTTON_TITLE_CHARS]},
            {"id": "FS_LOG_INSPECTION", "title": "Log Inspection"[:MAX_BUTTON_TITLE_CHARS]},
            {"id": "FS_ASK_CEBA", "title": "Ask CEBA AI"[:MAX_BUTTON_TITLE_CHARS]},
        ]
    else:
        body = (
            "FrameSense HD (Mode B) analysis complete. "
            "Choose your next step below."
        )
        buttons = [
            {"id": "FS_LOG_INSPECTION", "title": "Log Inspection"[:MAX_BUTTON_TITLE_CHARS]},
            {"id": "FS_ASK_CEBA", "title": "Ask CEBA AI"[:MAX_BUTTON_TITLE_CHARS]},
            {"id": "FS_NEW_PHOTO", "title": "Send Another"[:MAX_BUTTON_TITLE_CHARS]},
        ]
    return body, buttons


def _build_framesense_caption(
    result: Any,
    *,
    issues_count: int,
    lang: str,
    degraded_resolution: bool,
    resolution_advisory: Optional[str] = None,
) -> str:
    cells = _to_nonneg_int(_extract_field(result, "total_cells_detected"), default=0)
    bees = _to_nonneg_int(_extract_field(result, "total_bees"), default=0)
    queen_cells = _to_nonneg_int(_extract_field(result, "queen_cell_count"), default=0)
    safe_issues_count = _to_nonneg_int(issues_count, default=0)
    total_issues = max(0, safe_issues_count + queen_cells)

    if lang == "sw":
        base = (
            f"FrameSense: Seli {cells:,} | Nyuki {bees:,} | "
            f"Changamoto {total_issues}."
        )
        brood_pct = _to_finite_float(_extract_field(result, "brood_area_pct", default=None))
        if brood_pct is not None:
            base = f"{base} Kizazi {brood_pct:.0f}%."
        if degraded_resolution:
            advisory = (
                " Picha ni ya ubora wa kawaida (<1,600 px). "
                "Tuma picha ya HD ya karibu (~30 cm) kwa ukaguzi wa Varroa au mayai."
            )
            base = f"{base}{advisory}"
    else:
        base = (
            f"FrameSense: {cells:,} cells | {bees:,} bees | "
            f"{total_issues} issues."
        )
        brood_pct = _to_finite_float(_extract_field(result, "brood_area_pct", default=None))
        if brood_pct is not None:
            base = f"{base} Brood {brood_pct:.0f}%."
        if degraded_resolution:
            advisory = (
                resolution_advisory
                or "Standard-resolution photo (<1,600 px long edge). "
                "Send an HD close-up (~30 cm) for reliable Varroa mite or egg checks."
            )
            base = f"{base} {advisory}"

    return base.strip()[:MAX_IMAGE_CAPTION_CHARS]


def _build_text_fallback(
    result: Any,
    *,
    issues_count: int,
    lang: str,
    degraded_resolution: bool,
    resolution_advisory: Optional[str] = None,
    reason: str = "overlay_unavailable",
) -> str:
    summary = _build_framesense_caption(
        result,
        issues_count=issues_count,
        lang=lang,
        degraded_resolution=degraded_resolution,
        resolution_advisory=resolution_advisory,
    )
    if lang == "sw":
        note = " (Picha ya alama haikuweza kupakiwa; huu ni muhtasari wa maandishi.)"
    else:
        note = (
            f" (Annotated overlay unavailable: {reason}; sending text summary.)"
        )
    return f"{summary}{note}".strip()[:MAX_IMAGE_CAPTION_CHARS]


async def _maybe_await(value: Any) -> Any:
    if inspect.isawaitable(value):
        return await value
    return value


def _is_optical_rejected(report: Any) -> bool:
    if report is None:
        return False
    tier_raw = _extract_field(report, "tier", default=None)
    if tier_raw is not None:
        tier_val = getattr(tier_raw, "value", tier_raw)
        if str(tier_val).strip().lower() == "rejected":
            return True
    passed_val = _extract_field(report, "passed", "gate_passed", default=None)
    return passed_val is False


def _build_optical_rejection_coaching(report: Any, lang: str) -> str:
    coaching_obj = _extract_field(report, "coaching", default=None)
    msg: Optional[str] = None
    if isinstance(coaching_obj, dict):
        msg = coaching_obj.get(lang) or coaching_obj.get("en")
    if not msg:
        msg = _extract_field(
            report,
            "coaching_sw" if lang == "sw" else "coaching_en",
            default=None,
        )
    if not msg:
        msg = _extract_field(report, "advisory", "coaching_en", default=None)

    if not msg:
        if lang == "sw":
            msg = (
                "Picha haikukidhi ubora wa FrameSense (ukungu, mwanga mkali, au ukubwa mdogo). "
                "Tafadhali piga picha mpya iliyo wazi sm 20-35 kutoka kwenye sega."
            )
        else:
            msg = (
                "Photo did not pass FrameSense quality checks (blur, glare, or low resolution). "
                "Please retake a clear photo 20-35 cm from the comb."
            )

    msg_str = str(msg).strip()
    if "document" not in msg_str.lower():
        tip = (
            " Kidokezo: Tuma picha halisi kupitia Ambatanisha -> Document -> Gallery."
            if lang == "sw"
            else " Tip: Send full-resolution photos via Attach -> Document -> Gallery."
        )
        msg_str = f"{msg_str}{tip}"
    return msg_str[:MAX_IMAGE_CAPTION_CHARS]


async def _invoke_render_fn(
    render_fn: Callable[..., bytes],
    rgb: Any,
    fs_result: Any,
    *,
    issues: Sequence[Any],
    occluded_mask: Optional[Any],
    max_dim: int,
    quality: int,
    max_bytes: int,
    channel: Optional[str],
    pipeline_mode: Optional[str],
) -> bytes:
    candidate_kwargs: Dict[str, Any] = {
        "issues": issues,
        "occluded_mask": occluded_mask,
        "max_dim": max_dim,
        "quality": quality,
        "max_bytes": max_bytes,
        "channel": channel,
        "pipeline_mode": pipeline_mode,
    }
    try:
        sig = inspect.signature(render_fn)
        accepts_varkw = any(
            p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
        )
        if accepts_varkw:
            call_kwargs = candidate_kwargs
        else:
            call_kwargs = {
                k: v for k, v in candidate_kwargs.items() if k in sig.parameters
            }
    except (TypeError, ValueError):
        call_kwargs = {
            "issues": issues,
            "max_dim": max_dim,
            "pipeline_mode": pipeline_mode,
        }
    return await _maybe_await(render_fn(rgb, fs_result, **call_kwargs))


def _framesense_client_result_to_payload(fs_v2: FrameSenseV2Result) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    diag = fs_v2.diagnostics if isinstance(fs_v2.diagnostics, dict) else {}
    raw = fs_v2.raw if isinstance(fs_v2.raw, dict) else {}

    bee_boxes = list(fs_v2.bees or [])
    bee_count = fs_v2.bee_count
    if bee_count is None:
        adult_bees = diag.get("adult_bees") if isinstance(diag.get("adult_bees"), dict) else {}
        if isinstance(adult_bees.get("count"), (int, float)):
            bee_count = int(adult_bees["count"])
        elif isinstance(raw.get("beeCount"), dict) and isinstance(raw["beeCount"].get("totalVisibleBees"), (int, float)):
            bee_count = int(raw["beeCount"]["totalVisibleBees"])
        else:
            bee_count = len(bee_boxes)

    cell_counts = diag.get("cell_counts") if isinstance(diag.get("cell_counts"), dict) else (raw.get("pass1CellCensus") if isinstance(raw.get("pass1CellCensus"), dict) else {})
    total_cells = sum(int(v) for v in cell_counts.values() if isinstance(v, (int, float))) if cell_counts else len(fs_v2.cells)

    swarm = diag.get("swarm_visual_signals") if isinstance(diag.get("swarm_visual_signals"), dict) else {}
    queen_analysis = raw.get("queenAnalysis") if isinstance(raw.get("queenAnalysis"), dict) else {}
    queen_cell_count = int(swarm.get("capped_queen_cell_count", queen_analysis.get("queenCellCount", 0)) or 0)
    queen_cup_count = int(swarm.get("queen_cup_count", queen_analysis.get("queenCupCount", 0)) or 0)

    brood_report = raw.get("broodReport") if isinstance(raw.get("broodReport"), dict) else {}
    brood_solidity = diag.get("brood_solidity_pct", brood_report.get("broodSolidityPct"))
    reserves_pct = diag.get("food_stores_pct")
    adult_bees = diag.get("adult_bees") if isinstance(diag.get("adult_bees"), dict) else {}
    bee_cov = adult_bees.get("bee_coverage_pct")
    if bee_cov is None and isinstance(raw.get("beeCount"), dict):
        bee_cov = raw["beeCount"].get("combCoveragePct")

    fs_dict: Dict[str, Any] = {
        "total_cells_detected": total_cells,
        "total_bees": int(bee_count),
        "bee_boxes": bee_boxes,
        "cells": list(fs_v2.cells or []),
        "queen_cell_count": queen_cell_count,
        "queen_cup_count": queen_cup_count,
        "queen_cells": [i for i in (fs_v2.issues or []) if "queen" in str(i.get("label") or i.get("className") or "").lower()],
        "brood_solidity_pct": brood_solidity,
        "reserves_area_pct": reserves_pct,
        "bee_coverage_pct": bee_cov,
        "drone_brood_pct": swarm.get("drone_brood_pct", raw.get("droneBroodPct")),
        "readable_pct": fs_v2.readable_pct,
        "resolution_mode": fs_v2.resolution_mode,
        "issues": list(fs_v2.issues or []),
    }
    issues = [dict(i) for i in (fs_v2.issues or []) if isinstance(i, dict)]
    return fs_dict, issues


class InboundWorker:
    """Async RabbitMQ consumer for `whatsapp.inbound.*` events on `ceba.events`."""

    EXCHANGE_NAME = DEFAULT_EXCHANGE_NAME
    EXCHANGE_TYPE = DEFAULT_EXCHANGE_TYPE
    QUEUE_NAME = DEFAULT_QUEUE_NAME
    BINDING_KEY = DEFAULT_BINDING_KEY

    def __init__(
        self,
        *,
        repo: Optional[Any] = None,
        client: Optional[Any] = None,
        fusion_engine: Optional[Any] = None,
        proactive_worker: Optional[Any] = None,
        rabbitmq_url: Optional[str] = None,
        exchange_name: str = DEFAULT_EXCHANGE_NAME,
        queue_name: str = DEFAULT_QUEUE_NAME,
        binding_key: str = DEFAULT_BINDING_KEY,
        optical_gate: Optional[Any] = None,
        analyzer: Optional[Callable[[Any], Any]] = None,
        comb_analyzer: Optional[Callable[[Any], Any]] = None,
        renderer: Optional[Callable[..., bytes]] = None,
        overlay_renderer: Optional[Callable[..., bytes]] = None,
        framesense_client: Optional[Any] = None,
        text_handler: Optional[Callable[[Dict[str, Any], Dict[str, Any]], Any]] = None,
        audio_handler: Optional[Callable[[Dict[str, Any], Dict[str, Any]], Any]] = None,
        interactive_handler: Optional[Callable[[Dict[str, Any], Dict[str, Any]], Any]] = None,
        document_handler: Optional[Callable[[Dict[str, Any], Dict[str, Any]], Any]] = None,
        agent_orchestrator: Optional[Any] = None,
        ops_bot: Optional[Any] = None,
        max_overlay_dim: Optional[int] = None,
        send_unverified_prompt: bool = False,
    ) -> None:
        self.repo: Any = repo if repo is not None else WhatsAppV27Repository()
        self.client: Any = client if client is not None else WhatsAppClient()
        self.fusion_engine: Any = (
            fusion_engine
            if fusion_engine is not None
            else DualTrackFusionEngine()
        )
        self.proactive_worker = proactive_worker

        env_url = settings.RABBITMQ_URL or os.getenv("RABBITMQ_URL")
        self.rabbitmq_url: Optional[str] = (
            rabbitmq_url if rabbitmq_url is not None else env_url
        )
        self.exchange_name = exchange_name
        self.queue_name = queue_name
        self.binding_key = binding_key

        self.optical_gate = optical_gate
        self._optical_gate = optical_gate
        effective_analyzer = comb_analyzer if comb_analyzer is not None else analyzer
        self.comb_analyzer = effective_analyzer
        self._analyzer = effective_analyzer
        effective_renderer = overlay_renderer if overlay_renderer is not None else renderer
        self.overlay_renderer = effective_renderer
        self._renderer = effective_renderer
        self.framesense_client = framesense_client

        self.text_handler = text_handler
        self.audio_handler = audio_handler
        self.interactive_handler = interactive_handler
        self.document_handler = document_handler
        self.agent_orchestrator = agent_orchestrator
        self.ops_bot = ops_bot
        self.max_overlay_dim: Optional[int] = max_overlay_dim
        self.send_unverified_prompt = bool(send_unverified_prompt)

        self._connection: Any = None
        self._channel: Any = None
        self._queue: Any = None
        self._running = False

    def _get_framesense_client(self) -> Optional[Any]:
        if self.framesense_client is not None:
            return self.framesense_client
        if os.getenv("FRAMESENSE_SERVICE_URL", "").strip():
            return FrameSenseClient()
        return None

    async def _evaluate_optical_gate(self, rgb: Any) -> Any:
        gate = self._optical_gate
        if gate is None:
            return await _maybe_await(_default_optical_gate_evaluate(rgb))
        if hasattr(gate, "evaluate") and callable(gate.evaluate):
            return await _maybe_await(gate.evaluate(rgb))
        return await _maybe_await(gate(rgb))

    async def _update_wamid_status(
        self,
        wamid: Optional[str],
        status: str,
        *,
        now_utc: Optional[datetime] = None,
    ) -> None:
        if not wamid or not hasattr(self.repo, "update_wamid_status"):
            return
        try:
            await _maybe_await(
                self.repo.update_wamid_status(wamid, status, now_utc=_ensure_utc(now_utc))
            )
        except Exception as exc:
            logger.warning(
                "Failed updating wamid=%s status=%s: %s",
                wamid,
                status,
                type(exc).__name__,
            )

    async def _send_retry_text(self, wa_id: str, lang: str, reason: str) -> None:
        messages = {
            "missing_media_id": {
                "en": "We could not find your photo attachment. Please resend the brood frame photo.",
                "sw": "Hatukuweza kupata picha yako. Tafadhali tuma tena picha ya fremu ya sega.",
            },
            "download_failed": {
                "en": "We could not download your photo right now. Please resend it in a moment.",
                "sw": "Hatukuweza kupakua picha yako sasa hivi. Tafadhali itume tena baada ya muda mfupi.",
            },
            "invalid_image": {
                "en": "That image could not be opened. Please resend a clear JPEG or PNG photo of the comb.",
                "sw": "Picha hiyo haikuweza kufunguka. Tafadhali tuma tena picha safi ya JPEG au PNG ya sega.",
            },
        }
        body = messages.get(reason, messages["download_failed"])[lang]
        try:
            await self.client.send_text(to_wa_id=wa_id, body=body)
        except Exception as exc:
            logger.warning("Failed sending retry text to wa_id=%s: %s", wa_id, type(exc).__name__)

    # ------------------------------------------------------------------
    # Entrypoint 1: Full v27.0 Canonical Event Pipeline (`process_event`)
    # ------------------------------------------------------------------

    @staticmethod
    def _is_image_document_event(payload: Dict[str, Any]) -> bool:
        media = payload.get("media") if isinstance(payload.get("media"), dict) else {}
        mime = str(media.get("mime_type") or payload.get("mime_type") or "").strip().lower()
        filename = str(media.get("filename") or payload.get("filename") or "").strip().lower()
        if mime.startswith("image/"):
            return True
        if filename.endswith(_IMAGE_DOCUMENT_EXTENSIONS):
            return True
        if not mime or mime == "application/octet-stream":
            return True
        return False

    @staticmethod
    def _extract_shadow_action_token(event: Dict[str, Any]) -> Optional[str]:
        candidates: List[Any] = []
        interactive = event.get("interactive")
        if isinstance(interactive, dict):
            candidates.append(interactive.get("id"))
        button = event.get("button")
        if isinstance(button, dict):
            candidates.append(button.get("payload"))
        candidates.append(event.get("text"))
        for cand in candidates:
            if isinstance(cand, str) and parse_shadow_verdict_token(cand) is not None:
                return cand.strip()
        return None

    def _resolve_overlay_max_dim(self, *, default: int) -> int:
        if self.max_overlay_dim is not None and self.max_overlay_dim > 0:
            return int(self.max_overlay_dim)
        env_dim = os.getenv("FRAMESENSE_OVERLAY_MAX_DIM", "").strip()
        if env_dim.isdigit() and int(env_dim) >= 256:
            return int(env_dim)
        return default

    @staticmethod
    def _extract_button_token(event: Dict[str, Any]) -> Optional[str]:
        interactive = event.get("interactive")
        if isinstance(interactive, dict) and interactive.get("id"):
            return str(interactive["id"]).strip()
        button = event.get("button")
        if isinstance(button, dict) and button.get("payload"):
            return str(button["payload"]).strip()
        return None

    async def _try_fast_path_button(
        self,
        *,
        event: Dict[str, Any],
        session: Dict[str, Any],
        wa_id: str,
        lang: str,
        now: datetime,
    ) -> Optional[Dict[str, Any]]:
        """Fast-path WhatsApp APPROVE:/CANCEL: button taps directly into CebaAgentOrchestrator."""
        if self.agent_orchestrator is None:
            return None
        token = self._extract_button_token(event)
        if not token or ":" not in token:
            return None
        parts = token.split(":", 1)
        action = parts[0].strip().upper()
        approval_id = parts[1].strip()
        if action not in ("APPROVE", "CANCEL") or not approval_id:
            return None

        farmer_ctx = dict(session)
        farmer_ctx.setdefault("wa_id", wa_id)
        farmer_ctx.setdefault("preferred_lang", lang)

        reply = await self.agent_orchestrator.resolve_approval_button(
            farmer_ctx, action, approval_id, now_utc=now
        )
        if getattr(reply, "suggested_buttons", None):
            wa_buttons = [
                {"id": str(btn_id), "title": str(btn_title)[:MAX_BUTTON_TITLE_CHARS]}
                for btn_id, btn_title in reply.suggested_buttons[:3]
            ]
            await self.client.send_interactive_buttons(
                to_wa_id=wa_id,
                body_text=reply.text,
                buttons=wa_buttons,
            )
        else:
            await self.client.send_text(to_wa_id=wa_id, body=reply.text)

        return {
            "action": action,
            "approval_id": approval_id,
            "reply_text": reply.text,
            "buttons": list(getattr(reply, "suggested_buttons", ()) or ()),
        }

    async def process_event(
        self,
        event: Dict[str, Any],
        *,
        now_utc: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Process a single canonical `InboundWhatsAppEvent` dict safely."""
        if not isinstance(event, dict):
            return {"status": "invalid_event", "error": "Event must be a dict"}

        now = _ensure_utc(now_utc)
        wamid = str(event.get("wamid") or "").strip() or None
        wa_id = normalize_wa_id(str(event.get("wa_id") or ""))
        raw_type = str(event.get("message_type") or "").strip().lower()
        msg_type = "audio" if raw_type == "voice" else raw_type

        # Officer shadow-mode verdict callbacks (`SHADOW_APPROVE:<id>` / `SHADOW_FALSE_POS:<id>`)
        # are fail-closed verified against `extension_officer_assignments`.
        shadow_token = self._extract_shadow_action_token(event)
        if shadow_token is not None and self.proactive_worker is not None and hasattr(
            self.proactive_worker, "handle_officer_shadow_verdict"
        ):
            verdict_result = await self.proactive_worker.handle_officer_shadow_verdict(
                sender_wa_id=wa_id,
                action_token=shadow_token,
                now_utc=now,
            )
            await self._update_wamid_status(wamid, "processed", now_utc=now)
            return {
                "status": "shadow_verdict_processed",
                "message_type": msg_type,
                "wamid": wamid,
                "wa_id": wa_id,
                "verdict_result": verdict_result,
            }

        # Allowlisted BeeYield Field Officer WhatsApp Coordinator commands & buttons
        # (`OPS_CLAIM:...`, `OPS QUEUE`, `OPS ASK`, `OPS DONE`, `OPS FAIL`).
        if self.ops_bot is not None and wa_id and hasattr(self.ops_bot, "try_handle_officer_event"):
            ops_result = await self.ops_bot.try_handle_officer_event(
                sender_wa_id=wa_id, event=event
            )
            if ops_result is not None:
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "ops_command_processed",
                    "message_type": msg_type,
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "ops_result": ops_result,
                }

        # MULTI-TENANT SECURITY: ALWAYS resolve verified identity strictly from `wa_id`.
        # Never read or trust `event["farmer_id"]` or `event["user_id"]`.
        session = await self.repo.get_session_by_wa_id(wa_id) if wa_id else None
        if not isinstance(session, dict) or session.get("verified") is not True or not session.get("farmer_id"):
            if self.send_unverified_prompt and wa_id:
                try:
                    await self.client.send_text(
                        to_wa_id=wa_id,
                        body=(
                            "Please link and verify your WhatsApp number in the BeeYield app "
                            "before submitting hive photos or commands."
                        ),
                    )
                except Exception as exc:
                    logger.warning(
                        "Failed sending unverified prompt to wa_id=%s: %s",
                        wa_id,
                        type(exc).__name__,
                    )
            await self._update_wamid_status(wamid, "processed", now_utc=now)
            return {
                "status": "unverified_sender",
                "wamid": wamid,
                "wa_id": wa_id,
            }

        farmer_id = str(session["farmer_id"])
        lang = "sw" if str(session.get("preferred_language") or "en").strip().lower() == "sw" else "en"

        if msg_type == "image" or (
            msg_type == "document" and self._is_image_document_event(event)
        ):
            return await self._process_image_event(
                event=event,
                session=session,
                wamid=wamid,
                wa_id=wa_id,
                farmer_id=farmer_id,
                lang=lang,
                now=now,
            )

        if msg_type in ("interactive", "button"):
            fast_path_result = await self._try_fast_path_button(
                event=event,
                session=session,
                wa_id=wa_id,
                lang=lang,
                now=now,
            )
            if fast_path_result is not None:
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "approval_resolved",
                    "message_type": msg_type,
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "approval_result": fast_path_result,
                }

        # Route verified farmer replies (`TASK_REPLY:...` buttons or plain text to active
        # mid-task questions in `ceba_active_workforce_questions`) straight to the coordinator.
        if (
            self.ops_bot is not None
            and msg_type in ("text", "interactive", "button")
            and hasattr(self.ops_bot, "try_handle_farmer_reply")
        ):
            farmer_reply_res = await self.ops_bot.try_handle_farmer_reply(
                farmer_id=farmer_id,
                farmer_wa_id=wa_id,
                lang=lang,
                event=event,
            )
            if farmer_reply_res is not None:
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "workforce_farmer_reply_routed",
                    "message_type": msg_type,
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "reply_result": farmer_reply_res,
                }

        if msg_type in ("text", "audio", "interactive", "button", "document"):
            handler_map = {
                "text": self.text_handler,
                "audio": self.audio_handler,
                "interactive": self.interactive_handler,
                "button": self.interactive_handler,
                "document": self.document_handler,
            }
            handler = handler_map[msg_type]
            handler_result: Any = None
            if handler is not None:
                handler_result = await _maybe_await(handler(event, session))
            await self._update_wamid_status(wamid, "processed", now_utc=now)
            return {
                "status": "processed",
                "message_type": msg_type,
                "wamid": wamid,
                "wa_id": wa_id,
                "farmer_id": farmer_id,
                "handler_result": handler_result,
            }

        await self._update_wamid_status(wamid, "failed", now_utc=now)
        return {
            "status": "unsupported_message_type",
            "message_type": msg_type,
            "wamid": wamid,
            "wa_id": wa_id,
            "farmer_id": farmer_id,
        }

    async def _process_image_event(
        self,
        *,
        event: Dict[str, Any],
        session: Dict[str, Any],
        wamid: Optional[str],
        wa_id: str,
        farmer_id: str,
        lang: str,
        now: datetime,
    ) -> Dict[str, Any]:
        media = event.get("media") if isinstance(event.get("media"), dict) else {}
        media_id = str(media.get("media_id") or "").strip()
        if not media_id:
            await self._send_retry_text(wa_id, lang, "missing_media_id")
            await self._update_wamid_status(wamid, "failed", now_utc=now)
            return {
                "status": "missing_media_id",
                "wamid": wamid,
                "wa_id": wa_id,
                "farmer_id": farmer_id,
            }

        raw_bytes, _mime_type, err = await self.client.download_media(
            media_id,
            max_bytes=DEFAULT_MAX_IMAGE_BYTES,
        )
        if err or not raw_bytes:
            await self._send_retry_text(wa_id, lang, "download_failed")
            await self._update_wamid_status(wamid, "failed", now_utc=now)
            return {
                "status": "media_download_failed",
                "error": err or "empty_media",
                "wamid": wamid,
                "wa_id": wa_id,
                "farmer_id": farmer_id,
            }

        try:
            rgb = _decode_image_rgb(raw_bytes)
        except Exception as exc:
            await self._send_retry_text(wa_id, lang, "invalid_image")
            await self._update_wamid_status(wamid, "failed", now_utc=now)
            return {
                "status": "invalid_image",
                "error": str(exc),
                "wamid": wamid,
                "wa_id": wa_id,
                "farmer_id": farmer_id,
            }

        # Optical quality & resolution mode gate (fail-closed to mode_a when unknown)
        raw_caption_text = media.get("caption") if media.get("caption") is not None else event.get("text")
        hive_id = _extract_hive_id(
            event,
            session,
            raw_caption_text if isinstance(raw_caption_text, str) else None,
        )

        fs_client = self._get_framesense_client() if self._analyzer is None else None
        fs_v2_result: Optional[FrameSenseV2Result] = None
        raw_analysis: Any = None
        occluded_mask: Optional[Any] = None

        if self._optical_gate is not None:
            optical_report = await self._evaluate_optical_gate(rgb)
            if _is_optical_rejected(optical_report):
                coaching_msg = _build_optical_rejection_coaching(optical_report, lang)
                try:
                    await self.client.send_text(to_wa_id=wa_id, body=coaching_msg)
                except Exception as send_exc:
                    logger.warning("Failed sending optical rejection coaching to %s: %s", wa_id, type(send_exc).__name__)
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "optical_rejected",
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "hive_id": hive_id,
                    "bee_count": 0,
                    "cells_count": 0,
                    "issues_count": 0,
                    "overlay_sent": False,
                    "coaching": coaching_msg,
                    "rejection_reasons": list(_extract_field(optical_report, "rejection_reasons", default=()) or ()),
                }
        else:
            optical_report = None

        if fs_client is not None:
            try:
                fs_v2_result = await fs_client.analyze_comb_photo(
                    raw_bytes,
                    hive_id=hive_id,
                    language=lang,
                    channel="whatsapp",
                    include_overlay=True,
                    endpoint="/v1/analyze/comb",
                )
            except Exception as exc:
                logger.warning("FrameSenseClient analyze_comb_photo failed for %s: %s", wa_id, type(exc).__name__)
                fallback_msg = (
                    "Uchambuzi wa picha umeshindwa kwa sasa. Tafadhali jaribu tena baadaye."
                    if lang == "sw"
                    else "Frame analysis failed right now. Please try again in a moment."
                )
                try:
                    await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
                except Exception as send_exc:
                    logger.warning("Failed sending analysis fallback text to %s: %s", wa_id, type(send_exc).__name__)
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "fallback_text",
                    "reason": "analysis_failed",
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "hive_id": hive_id,
                    "overlay_sent": False,
                    "overlay_error": str(exc),
                }

            if _is_optical_rejected(fs_v2_result):
                coaching_msg = _build_optical_rejection_coaching(fs_v2_result, lang)
                try:
                    await self.client.send_text(to_wa_id=wa_id, body=coaching_msg)
                except Exception as send_exc:
                    logger.warning("Failed sending optical rejection coaching to %s: %s", wa_id, type(send_exc).__name__)
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "optical_rejected",
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "hive_id": hive_id,
                    "bee_count": 0,
                    "cells_count": 0,
                    "issues_count": 0,
                    "overlay_sent": False,
                    "coaching": coaching_msg,
                    "rejection_reasons": list(fs_v2_result.rejection_reasons or ()),
                }

            if optical_report is None:
                optical_report = fs_v2_result
            fs_result, issues = _framesense_client_result_to_payload(fs_v2_result)
        else:
            if optical_report is None:
                optical_report = await self._evaluate_optical_gate(rgb)
                if _is_optical_rejected(optical_report):
                    coaching_msg = _build_optical_rejection_coaching(optical_report, lang)
                    try:
                        await self.client.send_text(to_wa_id=wa_id, body=coaching_msg)
                    except Exception as send_exc:
                        logger.warning("Failed sending optical rejection coaching to %s: %s", wa_id, type(send_exc).__name__)
                    await self._update_wamid_status(wamid, "processed", now_utc=now)
                    return {
                        "status": "optical_rejected",
                        "wamid": wamid,
                        "wa_id": wa_id,
                        "farmer_id": farmer_id,
                        "hive_id": hive_id,
                        "bee_count": 0,
                        "cells_count": 0,
                        "issues_count": 0,
                        "overlay_sent": False,
                        "coaching": coaching_msg,
                        "rejection_reasons": list(_extract_field(optical_report, "rejection_reasons", default=()) or ()),
                    }
            analyze_fn = self._analyzer or _default_analyze_frame_sense
            raw_analysis = await _maybe_await(analyze_fn(rgb))
            fs_result, issues, occluded_mask = _unpack_analyzer_output(raw_analysis)

        raw_degraded = _extract_field(optical_report, "degraded_resolution", default=None)
        raw_mode = _extract_field(optical_report, "pipeline_mode", default=None)
        mode_clean = str(raw_mode).strip().lower() if raw_mode is not None else ""
        res_mode_raw = str(_extract_field(optical_report, "resolution_mode", default="") or "").strip().lower()
        if mode_clean == "mode_b" and (raw_degraded is False or (raw_degraded is None and res_mode_raw == "hd")):
            pipeline_mode = "mode_b"
            degraded_resolution = False
        else:
            pipeline_mode = "mode_a"
            degraded_resolution = True
        resolution_mode = str(
            _extract_field(
                optical_report,
                "resolution_mode",
                default=("standard" if degraded_resolution else "hd"),
            )
        )

        caption = _build_overlay_caption(
            lang=lang,
            hive_id=hive_id,
            fs_result=fs_result,
            issues=issues,
            degraded_resolution=degraded_resolution,
        )

        # Render or fetch 3-layer composite overlay JPEG (<= 400 KB target, <= 5 MB hard cap)
        render_fn = self._renderer or _default_render_overlay
        try:
            if self._renderer is None and fs_v2_result is not None:
                if fs_v2_result.overlay_bytes:
                    overlay_bytes = fs_v2_result.overlay_bytes
                elif fs_v2_result.overlay_endpoint:
                    overlay_bytes = await fs_client.fetch_overlay_jpeg(fs_v2_result.overlay_endpoint)
                else:
                    overlay_bytes = await _invoke_render_fn(
                        render_fn,
                        rgb,
                        fs_result,
                        issues=issues,
                        occluded_mask=occluded_mask,
                        max_dim=self._resolve_overlay_max_dim(default=DEFAULT_MAX_OVERLAY_DIM),
                        quality=82,
                        max_bytes=WHATSAPP_OVERLAY_TARGET_BYTES,
                        channel="whatsapp",
                        pipeline_mode=pipeline_mode,
                    )
            else:
                overlay_bytes = await _invoke_render_fn(
                    render_fn,
                    rgb,
                    fs_result,
                    issues=issues,
                    occluded_mask=occluded_mask,
                    max_dim=self._resolve_overlay_max_dim(default=DEFAULT_MAX_OVERLAY_DIM),
                    quality=82,
                    max_bytes=WHATSAPP_OVERLAY_TARGET_BYTES,
                    channel="whatsapp",
                    pipeline_mode=pipeline_mode,
                )
            if not isinstance(overlay_bytes, (bytes, bytearray)) or not overlay_bytes:
                raise RuntimeError("Renderer returned empty bytes")
            overlay_bytes = clamp_whatsapp_jpeg(
                bytes(overlay_bytes),
                max_bytes=WHATSAPP_OVERLAY_TARGET_BYTES,
                hard_max_bytes=MAX_IMAGE_UPLOAD_BYTES,
            )
        except Exception as exc:
            logger.warning("Overlay render failed for %s: %s", wa_id, type(exc).__name__)
            fallback_body = _build_text_fallback(
                fs_result,
                issues_count=len(issues),
                lang=lang,
                degraded_resolution=degraded_resolution,
                reason="render_failed",
            )
            try:
                await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
            except Exception as send_exc:
                logger.warning("Failed sending render fallback text to %s: %s", wa_id, type(send_exc).__name__)
            await self._update_wamid_status(wamid, "processed", now_utc=now)
            return {
                "status": "fallback_text",
                "reason": "render_failed",
                "wamid": wamid,
                "wa_id": wa_id,
                "farmer_id": farmer_id,
                "hive_id": hive_id,
                "pipeline_mode": pipeline_mode,
                "resolution_mode": resolution_mode,
                "degraded_resolution": degraded_resolution,
                "caption": caption,
                "overlay_sent": False,
                "overlay_error": str(exc),
            }

        # Upload & send overlay image (or honest dry-run when credentials unset / dry_run=True)
        overlay_media_id: Optional[str] = None
        overlay_sent = False
        overlay_error: Optional[str] = None
        client_is_live = (
            not bool(getattr(self.client, "dry_run", False))
            and bool(getattr(self.client, "access_token", None))
            and bool(getattr(self.client, "phone_number_id", None))
        )
        if client_is_live:
            filename = f"framesense_{hive_id or 'comb'}.jpg"
            try:
                overlay_media_id = await self.client.upload_media(
                    overlay_bytes,
                    mime_type="image/jpeg",
                    filename=filename,
                )
                if not overlay_media_id:
                    raise RuntimeError("upload_media returned empty media_id")
                overlay_send_result = await self.client.send_image(
                    to_wa_id=wa_id,
                    media_id=overlay_media_id,
                    caption=caption,
                )
            except Exception as exc:
                logger.warning("Overlay upload/send failed for %s: %s", wa_id, type(exc).__name__)
                fallback_body = _build_text_fallback(
                    fs_result,
                    issues_count=len(issues),
                    lang=lang,
                    degraded_resolution=degraded_resolution,
                    reason="upload_failed",
                )
                try:
                    await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
                except Exception as send_exc:
                    logger.warning("Failed sending upload fallback text to %s: %s", wa_id, type(send_exc).__name__)
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "fallback_text",
                    "reason": "upload_failed",
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "hive_id": hive_id,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "degraded_resolution": degraded_resolution,
                    "caption": caption,
                    "overlay_sent": False,
                    "overlay_error": str(exc),
                }

            if isinstance(overlay_send_result, dict) and overlay_send_result.get("ok") is False:
                err_msg = str(overlay_send_result.get("error") or "send_image_failed")
                logger.warning("Overlay send_image returned ok=False for %s: %s", wa_id, err_msg)
                fallback_body = _build_text_fallback(
                    fs_result,
                    issues_count=len(issues),
                    lang=lang,
                    degraded_resolution=degraded_resolution,
                    reason="send_failed",
                )
                try:
                    await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
                except Exception as send_exc:
                    logger.warning("Failed sending send_failed fallback text to %s: %s", wa_id, type(send_exc).__name__)
                await self._update_wamid_status(wamid, "processed", now_utc=now)
                return {
                    "status": "fallback_text",
                    "reason": "send_failed",
                    "wamid": wamid,
                    "wa_id": wa_id,
                    "farmer_id": farmer_id,
                    "hive_id": hive_id,
                    "pipeline_mode": pipeline_mode,
                    "resolution_mode": resolution_mode,
                    "degraded_resolution": degraded_resolution,
                    "caption": caption,
                    "overlay_media_id": overlay_media_id,
                    "overlay_send_result": overlay_send_result,
                    "overlay_sent": False,
                    "overlay_error": err_msg,
                }
            overlay_sent = True
        else:
            overlay_send_result = {
                "ok": True,
                "sent": False,
                "dry_run": True,
                "byte_length": len(overlay_bytes),
                "caption": caption,
            }

        # Localized interactive summary buttons (1..3 buttons, titles <= 20 chars)
        summary_body, summary_buttons = _build_summary_buttons(
            lang,
            mode_a=(pipeline_mode == "mode_a"),
        )
        summary_send_result = await self.client.send_interactive_buttons(
            to_wa_id=wa_id,
            body_text=summary_body,
            buttons=summary_buttons,
        )

        # Build FrameSenseSnapshot for multimodal fusion
        explicit_varroa: Optional[float] = None
        if isinstance(raw_analysis, dict) and raw_analysis.get("varroa_per_100_bees") is not None:
            explicit_varroa = _to_finite_float(raw_analysis.get("varroa_per_100_bees"))

        snapshot = build_framesense_snapshot(
            fs_result,
            inspected_at_utc=now,
            pipeline_mode=pipeline_mode,
            issues=issues,
            varroa_per_100_bees=explicit_varroa,
        )

        fusion_event_obj: Any = None
        fusion_event_dict: Optional[Dict[str, Any]] = None
        proactive_result: Optional[Dict[str, Any]] = None

        if hive_id and self.fusion_engine is not None:
            season = _resolve_season(event)
            fusion_event_obj = self.fusion_engine.evaluate(
                farmer_id=farmer_id,
                hive_id=hive_id,
                season=season,
                framesense=snapshot,
                now_utc=now,
            )
            if hasattr(fusion_event_obj, "to_contract_dict"):
                fusion_event_dict = fusion_event_obj.to_contract_dict()
            elif isinstance(fusion_event_obj, dict):
                fusion_event_dict = dict(fusion_event_obj)

            if self.proactive_worker is not None:
                proactive_result = await self.proactive_worker.process_fusion_event(
                    fusion_event_obj,
                    wa_id=wa_id,
                    farmer_id=farmer_id,
                    preferred_language=lang,
                    now_utc=now,
                )

        await self._update_wamid_status(wamid, "processed", now_utc=now)
        return {
            "status": "processed",
            "wamid": wamid,
            "wa_id": wa_id,
            "farmer_id": farmer_id,
            "hive_id": hive_id,
            "pipeline_mode": pipeline_mode,
            "resolution_mode": resolution_mode,
            "degraded_resolution": degraded_resolution,
            "overlay_bytes_len": len(overlay_bytes),
            "overlay_media_id": overlay_media_id,
            "overlay_send_result": overlay_send_result,
            "overlay_sent": overlay_sent,
            "overlay_error": overlay_error,
            "bee_count": snapshot.adult_bee_count,
            "summary_send_result": summary_send_result,
            "framesense_snapshot": snapshot,
            "fusion_event": fusion_event_dict,
            "proactive_result": proactive_result,
        }

    # ------------------------------------------------------------------
    # Entrypoint 2: Track 2 Direct Event Handler (`handle_event`)
    # ------------------------------------------------------------------

    async def _fetch_image_bytes(
        self, payload: Dict[str, Any]
    ) -> Tuple[Optional[bytes], Optional[str]]:
        raw_bytes = payload.get("image_bytes")
        if isinstance(raw_bytes, (bytes, bytearray)) and len(raw_bytes) > 0:
            if len(raw_bytes) > DEFAULT_MAX_IMAGE_BYTES:
                return None, "image_too_large"
            return bytes(raw_bytes), None

        media = payload.get("media") if isinstance(payload.get("media"), dict) else {}
        media_id = str(payload.get("media_id") or media.get("media_id") or "").strip()
        if not media_id:
            return None, "missing_media_id"

        dl_res = await self.client.download_media(
            media_id,
            max_bytes=DEFAULT_MAX_IMAGE_BYTES,
        )
        if isinstance(dl_res, tuple):
            media_bytes = dl_res[0] if len(dl_res) >= 1 else None
            dl_err = dl_res[2] if len(dl_res) >= 3 else None
            if not media_bytes:
                return None, str(dl_err or "download_failed")
            if len(media_bytes) > DEFAULT_MAX_IMAGE_BYTES:
                return None, "image_too_large"
            return bytes(media_bytes), None
        if isinstance(dl_res, (bytes, bytearray)) and len(dl_res) > 0:
            if len(dl_res) > DEFAULT_MAX_IMAGE_BYTES:
                return None, "image_too_large"
            return bytes(dl_res), None
        return None, "download_failed"

    @staticmethod
    def _decode_rgb(image_bytes: bytes) -> Any:
        return _decode_image_rgb(image_bytes)

    async def _handle_image_event(
        self, routing_key: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        raw_wa_id = str(payload.get("wa_id") or payload.get("from") or "").strip()
        lang = _extract_lang(payload)
        if not raw_wa_id:
            return {"status": "ignored_missing_wa_id", "routing_key": routing_key}
        try:
            wa_id = normalize_wa_id(raw_wa_id)
        except ValueError:
            return {"status": "ignored_missing_wa_id", "routing_key": routing_key}

        # MULTI-TENANT SECURITY: Verify sender session strictly from `wa_id`
        session: Optional[Dict[str, Any]] = None
        if self.repo is not None and hasattr(self.repo, "get_session_by_wa_id"):
            session = await self.repo.get_session_by_wa_id(wa_id)
            if not isinstance(session, dict) or session.get("verified") is not True or not session.get("farmer_id"):
                return {
                    "status": "unverified_sender",
                    "wa_id": wa_id,
                    "routing_key": routing_key,
                }

        image_bytes, dl_err = await self._fetch_image_bytes(payload)
        if not image_bytes:
            if dl_err == "image_too_large":
                return {
                    "status": "fallback_text",
                    "reason": "image_too_large",
                    "wa_id": wa_id,
                    "routing_key": routing_key,
                }
            fallback_msg = (
                "Hatukuweza kupakua picha yako. Tafadhali itume tena."
                if lang == "sw"
                else "We could not download your photo. Please send it again."
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
            return {
                "status": "fallback_text",
                "reason": dl_err or "download_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
            }

        try:
            rgb = self._decode_rgb(image_bytes)
        except Exception as exc:
            logger.warning("Failed to decode inbound image for %s: %s", wa_id, exc)
            fallback_msg = (
                "Picha haikuweza kusomeka. Tafadhali tuma picha ya JPEG au PNG iliyo wazi."
                if lang == "sw"
                else "Could not read your image. Please send a clear JPEG or PNG photo."
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
            return {
                "status": "fallback_text",
                "reason": "decode_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
            }

        fs_client = self._get_framesense_client() if self._analyzer is None else None
        fs_v2_result: Optional[FrameSenseV2Result] = None
        occluded_mask: Optional[Any] = None
        gate_report: Any = None
        hive_id = _extract_hive_id(payload, session or {}, payload.get("caption"))

        if self._optical_gate is not None:
            gate_report = await self._evaluate_optical_gate(rgb)
            if _is_optical_rejected(gate_report):
                coaching_msg = _build_optical_rejection_coaching(gate_report, lang)
                await self.client.send_text(to_wa_id=wa_id, body=coaching_msg)
                return {
                    "status": "optical_rejected",
                    "wa_id": wa_id,
                    "routing_key": routing_key,
                    "bee_count": 0,
                    "cells_count": 0,
                    "issues_count": 0,
                    "overlay_sent": False,
                    "coaching": coaching_msg,
                    "rejection_reasons": list(_extract_field(gate_report, "rejection_reasons", default=()) or ()),
                }

        if fs_client is not None:
            try:
                fs_v2_result = await fs_client.analyze_comb_photo(
                    image_bytes,
                    hive_id=hive_id,
                    language=lang,
                    channel="whatsapp",
                    include_overlay=True,
                    endpoint="/v1/analyze/comb",
                )
            except Exception as exc:
                logger.warning("FrameSenseClient analyze_comb_photo failed for %s: %s", wa_id, exc)
                fallback_msg = (
                    "Uchambuzi wa picha umeshindwa kwa sasa. Tafadhali jaribu tena baadaye."
                    if lang == "sw"
                    else "Frame analysis failed right now. Please try again in a moment."
                )
                await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
                return {
                    "status": "fallback_text",
                    "reason": "analysis_failed",
                    "wa_id": wa_id,
                    "routing_key": routing_key,
                    "overlay_sent": False,
                    "overlay_error": str(exc),
                }
            if _is_optical_rejected(fs_v2_result):
                coaching_msg = _build_optical_rejection_coaching(fs_v2_result, lang)
                await self.client.send_text(to_wa_id=wa_id, body=coaching_msg)
                return {
                    "status": "optical_rejected",
                    "wa_id": wa_id,
                    "routing_key": routing_key,
                    "bee_count": 0,
                    "cells_count": 0,
                    "issues_count": 0,
                    "overlay_sent": False,
                    "coaching": coaching_msg,
                    "rejection_reasons": list(fs_v2_result.rejection_reasons or ()),
                }
            if gate_report is None:
                gate_report = fs_v2_result
            analysis_result, unpacked_issues = _framesense_client_result_to_payload(fs_v2_result)
        else:
            if gate_report is None:
                gate_report = await self._evaluate_optical_gate(rgb)
                if _is_optical_rejected(gate_report):
                    coaching_msg = _build_optical_rejection_coaching(gate_report, lang)
                    await self.client.send_text(to_wa_id=wa_id, body=coaching_msg)
                    return {
                        "status": "optical_rejected",
                        "wa_id": wa_id,
                        "routing_key": routing_key,
                        "bee_count": 0,
                        "cells_count": 0,
                        "issues_count": 0,
                        "overlay_sent": False,
                        "coaching": coaching_msg,
                        "rejection_reasons": list(_extract_field(gate_report, "rejection_reasons", default=()) or ()),
                    }
            analyze_fn = self._analyzer or _default_analyze_frame_sense
            try:
                raw_analysis = await _maybe_await(analyze_fn(rgb))
            except Exception as exc:
                logger.warning("FrameSense analyzer failed for %s: %s", wa_id, exc)
                fallback_msg = (
                    "Uchambuzi wa picha umeshindwa kwa sasa. Tafadhali jaribu tena baadaye."
                    if lang == "sw"
                    else "Frame analysis failed right now. Please try again in a moment."
                )
                await self.client.send_text(to_wa_id=wa_id, body=fallback_msg)
                return {
                    "status": "fallback_text",
                    "reason": "analysis_failed",
                    "wa_id": wa_id,
                    "routing_key": routing_key,
                }
            analysis_result, unpacked_issues, occluded_mask = _unpack_analyzer_output(raw_analysis)

        raw_degraded = _extract_field(gate_report, "degraded_resolution", default=None)
        raw_mode = _extract_field(gate_report, "pipeline_mode", default=None)
        mode_clean = str(raw_mode).strip().lower() if raw_mode is not None else ""
        res_mode_raw = str(_extract_field(gate_report, "resolution_mode", default="") or "").strip().lower()
        if mode_clean == "mode_b" and (raw_degraded is False or (raw_degraded is None and res_mode_raw == "hd")):
            pipeline_mode = "mode_b"
            degraded_resolution = False
        else:
            pipeline_mode = "mode_a"
            degraded_resolution = True
        resolution_mode = str(
            _extract_field(
                gate_report,
                "resolution_mode",
                default=("standard" if degraded_resolution else "hd"),
            )
        )
        varroa_egg_confidence = str(
            _extract_field(
                gate_report,
                "varroa_egg_confidence",
                default=("low" if degraded_resolution else "normal"),
            )
        )
        resolution_advisory = _extract_field(
            gate_report, "resolution_advisory", default=None
        )

        extracted_issues = _extract_issues(payload, analysis_result)
        issues = list(unpacked_issues) if unpacked_issues else extracted_issues
        if unpacked_issues and isinstance(payload.get("issues"), list):
            seen = {json.dumps(i, sort_keys=True, default=str) for i in issues}
            for extra in extracted_issues:
                key = json.dumps(extra, sort_keys=True, default=str)
                if key not in seen:
                    issues.append(extra)
                    seen.add(key)

        caption = _build_framesense_caption(
            analysis_result,
            issues_count=len(issues),
            lang=lang,
            degraded_resolution=degraded_resolution,
            resolution_advisory=resolution_advisory,
        )

        render_fn = self._renderer or _default_render_overlay
        try:
            if self._renderer is None and fs_v2_result is not None:
                if fs_v2_result.overlay_bytes:
                    overlay_bytes = fs_v2_result.overlay_bytes
                elif fs_v2_result.overlay_endpoint:
                    overlay_bytes = await fs_client.fetch_overlay_jpeg(fs_v2_result.overlay_endpoint)
                else:
                    overlay_bytes = await _invoke_render_fn(
                        render_fn,
                        rgb,
                        analysis_result,
                        issues=issues,
                        occluded_mask=occluded_mask,
                        max_dim=self._resolve_overlay_max_dim(default=DEFAULT_MAX_OVERLAY_DIM),
                        quality=82,
                        max_bytes=WHATSAPP_OVERLAY_TARGET_BYTES,
                        channel="whatsapp",
                        pipeline_mode=pipeline_mode,
                    )
            else:
                overlay_bytes = await _invoke_render_fn(
                    render_fn,
                    rgb,
                    analysis_result,
                    issues=issues,
                    occluded_mask=occluded_mask,
                    max_dim=self._resolve_overlay_max_dim(default=DEFAULT_MAX_OVERLAY_DIM),
                    quality=82,
                    max_bytes=WHATSAPP_OVERLAY_TARGET_BYTES,
                    channel="whatsapp",
                    pipeline_mode=pipeline_mode,
                )
            if not isinstance(overlay_bytes, (bytes, bytearray)) or not overlay_bytes:
                raise RuntimeError("Renderer returned empty bytes")
            overlay_bytes = clamp_whatsapp_jpeg(
                bytes(overlay_bytes),
                max_bytes=WHATSAPP_OVERLAY_TARGET_BYTES,
                hard_max_bytes=MAX_IMAGE_UPLOAD_BYTES,
            )
        except Exception as exc:
            logger.warning("Overlay render failed for %s: %s", wa_id, exc)
            fallback_body = _build_text_fallback(
                analysis_result,
                issues_count=len(issues),
                lang=lang,
                degraded_resolution=degraded_resolution,
                resolution_advisory=resolution_advisory,
                reason="render_failed",
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
            return {
                "status": "fallback_text",
                "reason": "render_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
                "resolution_mode": resolution_mode,
                "degraded_resolution": degraded_resolution,
                "varroa_egg_confidence": varroa_egg_confidence,
                "caption": caption,
                "overlay_sent": False,
                "overlay_error": str(exc),
            }

        try:
            uploaded_media_id = await self.client.upload_media(
                overlay_bytes, mime_type="image/jpeg"
            )
            if not uploaded_media_id:
                raise RuntimeError("upload_media returned empty media_id")
            send_res = await self.client.send_image(
                to_wa_id=wa_id,
                media_id=uploaded_media_id,
                caption=caption,
            )
        except Exception as exc:
            logger.warning("Overlay upload/send failed for %s: %s", wa_id, exc)
            fallback_body = _build_text_fallback(
                analysis_result,
                issues_count=len(issues),
                lang=lang,
                degraded_resolution=degraded_resolution,
                resolution_advisory=resolution_advisory,
                reason="upload_failed",
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
            return {
                "status": "fallback_text",
                "reason": "upload_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
                "resolution_mode": resolution_mode,
                "degraded_resolution": degraded_resolution,
                "varroa_egg_confidence": varroa_egg_confidence,
                "caption": caption,
                "overlay_sent": False,
                "overlay_error": str(exc),
            }

        if isinstance(send_res, dict) and send_res.get("ok") is False:
            err_msg = str(send_res.get("error") or "send_image_failed")
            logger.warning("Overlay send_image returned ok=False for %s: %s", wa_id, err_msg)
            fallback_body = _build_text_fallback(
                analysis_result,
                issues_count=len(issues),
                lang=lang,
                degraded_resolution=degraded_resolution,
                resolution_advisory=resolution_advisory,
                reason="send_failed",
            )
            await self.client.send_text(to_wa_id=wa_id, body=fallback_body)
            return {
                "status": "fallback_text",
                "reason": "send_failed",
                "wa_id": wa_id,
                "routing_key": routing_key,
                "media_id": uploaded_media_id,
                "resolution_mode": resolution_mode,
                "degraded_resolution": degraded_resolution,
                "varroa_egg_confidence": varroa_egg_confidence,
                "caption": caption,
                "send_result": send_res,
                "overlay_sent": False,
                "overlay_error": err_msg,
            }

        return {
            "status": "sent_image",
            "wa_id": wa_id,
            "routing_key": routing_key,
            "media_id": uploaded_media_id,
            "resolution_mode": resolution_mode,
            "degraded_resolution": degraded_resolution,
            "varroa_egg_confidence": varroa_egg_confidence,
            "resolution_advisory": resolution_advisory,
            "caption": caption,
            "send_result": send_res,
            "overlay_sent": not bool(isinstance(send_res, dict) and send_res.get("dry_run")),
            "overlay_error": None,
            "bee_count": _to_nonneg_int(_extract_field(analysis_result, "total_bees"), default=0),
        }

    async def handle_event(
        self, routing_key: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Dispatch a single inbound RabbitMQ event by routing key."""
        key = str(routing_key or "").strip().lower()
        body = payload or {}
        if key == "whatsapp.inbound.image":
            return await self._handle_image_event(key, body)
        if key == "whatsapp.inbound.document":
            if body.get("image_bytes") or self._is_image_document_event(body):
                return await self._handle_image_event(key, body)
            return {"status": "ignored_unsupported", "routing_key": routing_key}
        return {"status": "ignored_unsupported", "routing_key": routing_key}

    # ------------------------------------------------------------------
    # RabbitMQ Consumer Lifecycle
    # ------------------------------------------------------------------

    async def _on_message(self, message: Any) -> None:
        async with message.process(requeue=False):
            routing_key = str(getattr(message, "routing_key", "") or "")
            try:
                body = json.loads(message.body.decode("utf-8"))
                if not isinstance(body, dict):
                    logger.warning(
                        "Ignoring non-dict payload for routing_key=%s", routing_key
                    )
                    return
                if "message_type" in body or "wamid" in body:
                    await self.process_event(body)
                else:
                    await self.handle_event(routing_key, body)
            except Exception as exc:
                logger.exception(
                    "Unhandled error processing inbound event %s: %s",
                    routing_key,
                    exc,
                )

    async def start(self) -> None:
        """Connect to RabbitMQ and consume `whatsapp.inbound.*` from `ceba.events`."""
        if not self.rabbitmq_url:
            raise RuntimeError(
                "RABBITMQ_URL is required to start InboundWorker consumer"
            )
        aio_pika = _import_aio_pika()
        self._connection = await aio_pika.connect_robust(self.rabbitmq_url)
        self._channel = await self._connection.channel()
        await self._channel.set_qos(prefetch_count=4)
        exchange = await self._channel.declare_exchange(
            self.exchange_name,
            type=aio_pika.ExchangeType.TOPIC,
            durable=True,
        )
        self._queue = await self._channel.declare_queue(
            self.queue_name, durable=True
        )
        await self._queue.bind(exchange, routing_key=self.binding_key)
        self._running = True
        await self._queue.consume(self._on_message)
        logger.info(
            "InboundWorker listening on exchange=%s queue=%s binding=%s",
            self.exchange_name,
            self.queue_name,
            self.binding_key,
        )

    async def start_consuming(
        self,
        rabbitmq_url: str,
        *,
        exchange_name: str = DEFAULT_EXCHANGE_NAME,
        queue_name: str = DEFAULT_QUEUE_NAME,
        routing_keys: Tuple[str, ...] = ("whatsapp.inbound.#",),
    ) -> None:
        """
        Consume canonical inbound WhatsApp events from RabbitMQ using lazy
        `aio_pika` import, routing each message through `process_event`.
        """
        aio_pika = _import_aio_pika()

        connection = await aio_pika.connect_robust(rabbitmq_url)
        async with connection:
            channel = await connection.channel()
            exchange = await channel.declare_exchange(
                exchange_name,
                type=aio_pika.ExchangeType.TOPIC,
                durable=True,
            )
            queue = await channel.declare_queue(queue_name, durable=True)
            for key in routing_keys:
                await queue.bind(exchange, routing_key=key)

            async with queue.iterator() as queue_iter:
                async for message in queue_iter:
                    try:
                        payload = json.loads(message.body.decode("utf-8"))
                    except (UnicodeDecodeError, ValueError):
                        logger.warning("Dropping malformed JSON inbound event")
                        await message.nack(requeue=False)
                        continue
                    if not isinstance(payload, dict):
                        logger.warning("Dropping non-object inbound event payload")
                        await message.nack(requeue=False)
                        continue
                    try:
                        await self.process_event(payload)
                        await message.ack()
                    except Exception as exc:
                        logger.exception(
                            "Unhandled error processing inbound event: %s",
                            type(exc).__name__,
                        )
                        await message.nack(requeue=False)

    async def run_forever(self) -> None:
        await self.start()
        try:
            while self._running:
                await asyncio.sleep(1.0)
        finally:
            await self.close()

    async def close(self) -> None:
        self._running = False
        if self._channel is not None and hasattr(self._channel, "close"):
            try:
                res = self._channel.close()
                if inspect.isawaitable(res):
                    await res
            except Exception:
                pass
            self._channel = None
        if self._connection is not None and hasattr(self._connection, "close"):
            try:
                res = self._connection.close()
                if inspect.isawaitable(res):
                    await res
            except Exception:
                pass
            self._connection = None


__all__ = [
    "InboundWorker",
    "_decode_image_rgb",
    "_extract_hive_id",
    "build_framesense_snapshot",
]
