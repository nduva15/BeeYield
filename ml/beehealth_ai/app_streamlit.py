"""BeeHealthAI v2.0 — Interactive Streamlit Web Demo (FR5).

Supports:
  - ONNX (.onnx) and PyTorch (.pt) 6-class BeeImage health classifiers
  - 4-view Test-Time Augmentation (TTA) toggle
  - Optional Grad-CAM visual explainability (when using a PyTorch .pt checkpoint)
  - Optional Ultralytics YOLO Varroa / deformed-wing detector branch
  - Transparent model provenance, verified CV metrics (read only from real artifacts),
    and mandatory Scientific Limitations Disclosure (lab vs. field gap).

Launch:
  streamlit run ml/beehealth_ai/app_streamlit.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

from PIL import Image

# Allow launching from either repo root or ml/beehealth_ai/
_PACKAGE_ROOT = Path(__file__).resolve().parent
if str(_PACKAGE_ROOT) not in sys.path:
    sys.path.insert(0, str(_PACKAGE_ROOT))

from beehealth.constants import (  # noqa: E402
    BEEIMAGE_CLASSES,
    CLASS_DISPLAY_NAMES,
    CLASS_FIELD_ACTIONS,
    LIMITATIONS_DISCLOSURE,
    MODEL_PACKAGE_VERSION,
)
from beehealth.infer import BeeHealthPredictor  # noqa: E402


def _discover_model_candidates() -> List[str]:
    """Locate any real exported .onnx or .pt checkpoints in standard BeeHealthAI paths."""
    repo_root = _PACKAGE_ROOT.parent.parent
    search_dirs = [
        repo_root / "backend" / "brain",
        _PACKAGE_ROOT / "artifacts",
        _PACKAGE_ROOT / "models",
    ]
    found: List[str] = []
    for directory in search_dirs:
        if not directory.exists():
            continue
        for ext in ("*.onnx", "*.pt"):
            for path in sorted(directory.rglob(ext)):
                if path.is_file():
                    found.append(str(path))
    return found


def _load_verified_cv_summary(model_path: Path) -> Optional[Dict[str, Any]]:
    """Load verified CV metrics strictly from sibling .meta.json or cv_summary.json if present."""
    meta_path = model_path.with_suffix(".meta.json")
    if meta_path.exists():
        try:
            data = json.loads(meta_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass

    for candidate in (model_path.parent / "cv_summary.json", model_path.parent.parent / "cv_summary.json"):
        if candidate.exists():
            try:
                data = json.loads(candidate.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
            except Exception:
                pass
    return None


def main() -> None:
    import streamlit as st

    st.set_page_config(
        page_title="BeeHealthAI v2.0 — Bee Health & Disease Classification",
        page_icon="🐝",
        layout="wide",
    )

    st.title("BeeHealthAI v2.0 — Scientific Bee Health & Disease Screening")
    st.caption(
        f"Package v{MODEL_PACKAGE_VERSION} | Locked 6-class BeeImage Taxonomy | "
        "Reproducible EfficientNetV2 / Swin + Optional YOLO Varroa Detection"
    )

    # Mandatory Scientific Limitations Disclosure (PRD v2.0 Section 7 & FR5)
    st.warning(LIMITATIONS_DISCLOSURE)

    with st.sidebar:
        st.header("Model & Inference Controls")
        discovered = _discover_model_candidates()
        default_model = discovered[0] if discovered else str(_PACKAGE_ROOT / "artifacts" / "beehealth_v2.onnx")

        if discovered:
            selected_preset = st.selectbox(
                "Discovered checkpoints",
                options=["Custom path..."] + discovered,
                index=1,
            )
            model_path_str = (
                st.text_input("Model path (.onnx or .pt)", value=default_model)
                if selected_preset == "Custom path..."
                else selected_preset
            )
        else:
            st.info(
                "No trained checkpoint found in `backend/brain/` or `ml/beehealth_ai/artifacts/` yet. "
                "Train with `python -m beehealth.train` and export with `python -m beehealth.export_onnx`."
            )
            model_path_str = st.text_input("Model path (.onnx or .pt)", value=default_model)

        use_tta = st.checkbox("Enable 4-view Test-Time Augmentation (TTA)", value=True)
        enable_gradcam = st.checkbox(
            "Generate Grad-CAM heatmap (.pt checkpoints only)",
            value=False,
            help="Grad-CAM requires a PyTorch (.pt) checkpoint with gradient hooks.",
        )

        st.divider()
        st.subheader("Optional YOLO Varroa Detection Branch")
        yolo_weights_str = st.text_input(
            "YOLO weights path (optional, e.g. best.pt)",
            value="",
            placeholder="Leave blank to skip object detection",
        )
        yolo_conf = st.slider("YOLO confidence threshold", min_value=0.10, max_value=0.90, value=0.25, step=0.05)

        st.divider()
        st.subheader("Locked 6-Class Taxonomy")
        for cls_key in BEEIMAGE_CLASSES:
            st.markdown(f"- `{cls_key}` — **{CLASS_DISPLAY_NAMES[cls_key]}**")

    model_path = Path(model_path_str.strip()) if model_path_str.strip() else None

    @st.cache_resource(show_spinner="Loading BeeHealthAI classifier...")
    def _load_predictor(path_str: str) -> BeeHealthPredictor:
        return BeeHealthPredictor(Path(path_str))

    # Show verified provenance if a real model artifact + metadata exists
    if model_path and model_path.exists():
        meta = _load_verified_cv_summary(model_path)
        if meta:
            with st.expander("Verified Model Provenance & Cross-Validation Metadata", expanded=False):
                st.json(meta)
        else:
            st.caption(
                f"Checkpoint found at `{model_path.name}` (no sibling `.meta.json` / `cv_summary.json` found)."
            )

    uploaded = st.file_uploader(
        "Upload a honey bee / hive frame image (JPG, PNG, WEBP)",
        type=["jpg", "jpeg", "png", "webp"],
    )

    if uploaded is None:
        st.info("Upload an image above to run BeeHealthAI v2.0 6-class screening.")
        return

    image = Image.open(uploaded).convert("RGB")
    col_img, col_res = st.columns([1, 1.2], gap="large")

    with col_img:
        st.subheader("Input Image")
        st.image(image, use_container_width=True)
        st.caption(f"Dimensions: {image.width} × {image.height} px")

    with col_res:
        st.subheader("Classification Results")
        if not model_path or not model_path.exists():
            st.error(
                f"Model file not found at `{model_path_str}`. "
                "Please train a model using `python -m beehealth.train --config configs/default.yaml` "
                "or point the sidebar to an existing `.onnx` / `.pt` checkpoint."
            )
            return

        try:
            predictor = _load_predictor(str(model_path))
            want_gradcam = enable_gradcam and predictor.backend == "pytorch"
            result = predictor.predict_pil(image, use_tta=use_tta, tta_views=4, return_gradcam=want_gradcam)
        except Exception as exc:
            st.error(f"Inference error: {exc}")
            return

        pred_cls = result["predicted_class"]
        display_name = result["display_name"]
        confidence = float(result["confidence"])

        m1, m2, m3 = st.columns(3)
        m1.metric("Predicted Class", display_name)
        m2.metric("Confidence", f"{confidence * 100:.1f}%")
        m3.metric("Latency", f"{result['latency_ms']:.1f} ms")

        if pred_cls == "healthy":
            st.success(f"**Recommended Action:** {result['recommended_action']}")
        else:
            st.error(f"**Recommended Action:** {result['recommended_action']}")

        st.markdown("#### 6-Class Probability Distribution")
        probs: Dict[str, float] = result.get("probabilities", {})
        sorted_probs = sorted(probs.items(), key=lambda kv: kv[1], reverse=True)
        for cls_key, prob in sorted_probs:
            label = CLASS_DISPLAY_NAMES.get(cls_key, cls_key)
            st.write(f"**{label}** (`{cls_key}`): `{prob * 100:.2f}%`")
            st.progress(min(max(float(prob), 0.0), 1.0))

        st.caption(
            f"Backend: `{result['backend']}` | Backbone: `{result['backbone']}` | "
            f"TTA views: `{result['tta_views']}` | Version: `{result['model_version']}`"
        )

        if "gradcam_image" in result:
            st.markdown("#### Grad-CAM Visual Explanation")
            st.image(result["gradcam_image"], caption="Grad-CAM activation overlay", use_container_width=True)
        elif enable_gradcam and predictor.backend == "onnx":
            st.info("Grad-CAM requires a PyTorch `.pt` checkpoint; skipped for ONNX Runtime inference.")

    # Optional YOLO Varroa / Deformed-Wing Detection Branch
    if yolo_weights_str.strip():
        yolo_path = Path(yolo_weights_str.strip())
        st.divider()
        st.subheader("YOLO Varroa / Deformed-Wing Detection Branch")
        if not yolo_path.exists():
            st.warning(f"YOLO weights file not found: `{yolo_path}`")
        else:
            try:
                from ultralytics import YOLO

                detector = YOLO(str(yolo_path))
                preds = detector.predict(source=image, conf=yolo_conf, verbose=False)
                if preds:
                    plotted = preds[0].plot()  # BGR numpy array
                    annotated_pil = Image.fromarray(plotted[:, :, ::-1])
                    dcol1, dcol2 = st.columns([1, 1])
                    with dcol1:
                        st.image(annotated_pil, caption="YOLO detections", use_container_width=True)
                    with dcol2:
                        boxes = preds[0].boxes
                        count = len(boxes) if boxes is not None else 0
                        st.metric("Detections Found", count)
                        if boxes is not None and count > 0:
                            names = preds[0].names
                            rows = []
                            for box in boxes:
                                cls_i = int(box.cls[0])
                                rows.append({
                                    "class": names.get(cls_i, str(cls_i)),
                                    "confidence": round(float(box.conf[0]), 4),
                                    "bbox_xyxy": [round(float(v), 1) for v in box.xyxy[0].tolist()],
                                })
                            st.json(rows)
            except Exception as exc:
                st.error(f"YOLO detection failed: {exc}")

    with st.expander("Field Action Reference (All 6 BeeImage Classes)", expanded=False):
        for cls_key in BEEIMAGE_CLASSES:
            st.markdown(f"- **{CLASS_DISPLAY_NAMES[cls_key]}** (`{cls_key}`): {CLASS_FIELD_ACTIONS[cls_key]}")


if __name__ == "__main__":
    main()
