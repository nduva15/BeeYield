"""Computer-vision optical gate, inference engine, overlay renderer, and FastAPI service."""

from app.vision.inference_engine import (
    FrameSenseEngine,
    FrameSenseInferenceResult,
    apply_clahe_rgb,
)
from app.vision.optical_gate import (
    OpticalGateResult,
    OpticalTier,
    evaluate_optical_gate,
)
from app.vision.overlay_renderer import (
    BEE_CORE_COLOR,
    BEE_RING_COLOR,
    CELL_LABELS,
    CELL_PALETTE,
    ISSUE_SHORT_LABELS,
    MAX_WHATSAPP_BYTES,
    MAX_WHATSAPP_EDGE,
    SEVERITY_COLORS,
    BoxDetection,
    OverlayPayload,
    PointDetection,
    render_framesense_overlay,
)

try:
    from app.vision.service import app, get_engine, router, set_engine
except (ImportError, RuntimeError):  # pragma: no cover - optional python-multipart in minimal envs
    app = None  # type: ignore[assignment]
    router = None  # type: ignore[assignment]
    get_engine = None  # type: ignore[assignment]
    set_engine = None  # type: ignore[assignment]

__all__ = [
    "BEE_CORE_COLOR",
    "BEE_RING_COLOR",
    "CELL_LABELS",
    "CELL_PALETTE",
    "ISSUE_SHORT_LABELS",
    "MAX_WHATSAPP_BYTES",
    "MAX_WHATSAPP_EDGE",
    "SEVERITY_COLORS",
    "BoxDetection",
    "FrameSenseEngine",
    "FrameSenseInferenceResult",
    "OpticalGateResult",
    "OpticalTier",
    "OverlayPayload",
    "PointDetection",
    "app",
    "apply_clahe_rgb",
    "evaluate_optical_gate",
    "get_engine",
    "render_framesense_overlay",
    "router",
    "set_engine",
]
