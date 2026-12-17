"""Transfer-learning model builder (timm) and Grad-CAM explainability utilities."""

from __future__ import annotations

from typing import Optional, Tuple

import numpy as np
from PIL import Image

from .constants import BEEIMAGE_CLASSES

SUPPORTED_BACKBONES = {
    "tf_efficientnetv2_s.in21k_ft_in1k",
    "efficientnetv2_rw_s",
    "mobilenetv3_small_100",
    "mobilenetv3_large_100",
    "swin_small_patch4_window7_224",
    "vgg19_bn",
    "resnet50",
    "convnext_small.fb_in22k_ft_in1k",
    # PRD v3.0 Gap #4 / P1-6 Foundation-model backbones (Stevens et al., 2024; Oquab et al., 2023)
    "vit_small_patch14_dinov2.lvd142m",
    "vit_base_patch14_dinov2.lvd142m",
    "hf-hub:imageomics/bioclip",
}


def build_foundation_linear_probe(
    backbone: str = "vit_small_patch14_dinov2.lvd142m",
    num_classes: int = len(BEEIMAGE_CLASSES),
    pretrained: bool = True,
    freeze_backbone: bool = True,
    drop_rate: float = 0.20,
):
    """
    Build a frozen-backbone (or fine-tunable) linear probe over DINOv2 / BioCLIP
    for fine-grained long-tailed East African pest & pathology benchmarking (PRD v3.0 P1-6).
    """
    import torch.nn as nn

    try:
        import timm
    except ImportError as exc:
        raise RuntimeError(
            "PyTorch + timm are required for foundation-model probing. "
            "Install dependencies via: pip install -r ml/beehealth_ai/requirements.txt"
        ) from exc

    if backbone.startswith("hf-hub:imageomics/bioclip"):
        try:
            import open_clip
        except ImportError as exc:
            raise RuntimeError(
                "open_clip_torch is required for BioCLIP (`pip install open_clip_torch`)."
            ) from exc

        clip_model, _, _ = open_clip.create_model_and_transforms(backbone)
        visual = clip_model.visual
        if freeze_backbone:
            for p in visual.parameters():
                p.requires_grad = False
        embed_dim = int(getattr(visual, "output_dim", 512))

        class _BioClipProbe(nn.Module):
            def __init__(self) -> None:
                super().__init__()
                self.visual = visual
                self.dropout = nn.Dropout(p=drop_rate)
                self.head = nn.Linear(embed_dim, num_classes)

            def forward(self, x):
                feats = self.visual(x)
                return self.head(self.dropout(feats))

        return _BioClipProbe()

    model = timm.create_model(
        backbone,
        pretrained=pretrained,
        num_classes=num_classes,
        drop_rate=drop_rate,
    )
    if freeze_backbone:
        for p in model.parameters():
            p.requires_grad = False
        head = model.get_classifier() if hasattr(model, "get_classifier") else None
        if head is not None and hasattr(head, "parameters"):
            for p in head.parameters():
                p.requires_grad = True
        else:
            for name, p in model.named_parameters():
                if any(tok in name for tok in ("head", "fc", "classifier")):
                    p.requires_grad = True
    return model


def build_classifier(
    backbone: str = "tf_efficientnetv2_s.in21k_ft_in1k",
    num_classes: int = len(BEEIMAGE_CLASSES),
    pretrained: bool = True,
    drop_rate: float = 0.25,
):
    """Instantiate a transfer-learning classifier via `timm`."""
    try:
        import timm
    except ImportError as exc:
        raise RuntimeError(
            "PyTorch + timm are required for model training/PyTorch inference. "
            "Install dependencies via: pip install -r ml/beehealth_ai/requirements.txt"
        ) from exc

    return timm.create_model(
        backbone,
        pretrained=pretrained,
        num_classes=num_classes,
        drop_rate=drop_rate,
    )


def _find_last_conv_layer(model):
    import torch.nn as nn

    last_conv = None
    for module in model.modules():
        if isinstance(module, nn.Conv2d):
            last_conv = module
    return last_conv


def generate_gradcam_overlay(
    model,
    input_tensor,
    original_image: Image.Image,
    target_class: Optional[int] = None,
    alpha: float = 0.45,
) -> Tuple[Image.Image, int]:
    """Compute a Grad-CAM heatmap overlay over the original RGB image for explainability."""
    import torch

    target_layer = _find_last_conv_layer(model)
    if target_layer is None:
        return original_image.convert("RGB"), int(target_class or 0)

    activations = []
    gradients = []

    def fwd_hook(_module, _inp, out):
        activations.append(out.detach())

    def bwd_hook(_module, _grad_in, grad_out):
        gradients.append(grad_out[0].detach())

    h1 = target_layer.register_forward_hook(fwd_hook)
    h2 = target_layer.register_full_backward_hook(bwd_hook)
    try:
        model.zero_grad(set_to_none=True)
        logits = model(input_tensor)
        pred_cls = int(torch.argmax(logits, dim=1).item()) if target_class is None else int(target_class)
        score = logits[0, pred_cls]
        score.backward()

        act = activations[0][0]  # [C, H, W]
        grad = gradients[0][0]  # [C, H, W]
        weights = grad.mean(dim=(1, 2), keepdim=True)
        cam = torch.relu((weights * act).sum(dim=0)).cpu().numpy()
        cam = cam - cam.min()
        if cam.max() > 1e-8:
            cam = cam / cam.max()

        orig_rgb = original_image.convert("RGB")
        cam_u8 = np.uint8(cam * 255)
        cam_resized = np.asarray(
            Image.fromarray(cam_u8).resize(orig_rgb.size, Image.Resampling.BILINEAR),
            dtype=np.float32,
        ) / 255.0

        # Simple perceptually clear warm heatmap (blue -> green -> yellow -> red) without cv2 requirement
        heat = np.zeros((cam_resized.shape[0], cam_resized.shape[1], 3), dtype=np.float32)
        heat[..., 0] = np.clip(cam_resized * 1.6, 0.0, 1.0)
        heat[..., 1] = np.clip(1.0 - np.abs(cam_resized - 0.5) * 2.0, 0.0, 1.0)
        heat[..., 2] = np.clip((1.0 - cam_resized) * 1.2, 0.0, 1.0)

        base_arr = np.asarray(orig_rgb, dtype=np.float32) / 255.0
        blended = np.clip((1.0 - alpha) * base_arr + alpha * heat, 0.0, 1.0)
        return Image.fromarray(np.uint8(blended * 255)), pred_cls
    finally:
        h1.remove()
        h2.remove()
