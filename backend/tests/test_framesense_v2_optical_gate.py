"""Unit tests for FrameSense v2 Two-Mode Optical Gate (`app.vision.optical_gate`)."""

from __future__ import annotations

import builtins
import io
import sys
from dataclasses import FrozenInstanceError
from typing import Any

import numpy as np
import pytest
from PIL import Image, ImageFilter

from app.vision.optical_gate import (
    BLOWN_PIXEL_THRESHOLD,
    HD_LONG_EDGE_PX,
    LAPLACIAN_NORM_LONG_EDGE_PX,
    MAX_BLOWN_HIGHLIGHT_RATIO,
    MAX_MEAN_LUMA,
    MIN_MEAN_LUMA,
    MIN_SHARPNESS_LAPLACIAN,
    MIN_USABLE_LONG_EDGE_PX,
    OpticalGateResult,
    OpticalTier,
    evaluate_optical_gate,
)


def _make_sharp_comb(width: int, height: int, *, low: int = 85, high: int = 185, block: int = 6) -> np.ndarray:
    """Create a synthetic high-contrast checkerboard comb pattern with midtone luma."""
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((xx // block + yy // block) % 2).astype(np.uint8)
    luma_vals = np.where(pattern == 1, high, low).astype(np.uint8)
    rgb = np.empty((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(luma_vals.astype(np.int16) + 12, 0, 255).astype(np.uint8)
    rgb[:, :, 1] = luma_vals
    rgb[:, :, 2] = np.clip(luma_vals.astype(np.int16) - 24, 0, 255).astype(np.uint8)
    return rgb


def _encode_jpeg(rgb: np.ndarray, *, quality: int = 92) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


class TestConstantsAndModels:
    def test_exact_spec_constants_and_enums(self) -> None:
        assert MIN_USABLE_LONG_EDGE_PX == 720
        assert HD_LONG_EDGE_PX == 1600
        assert LAPLACIAN_NORM_LONG_EDGE_PX == 1280
        assert MIN_SHARPNESS_LAPLACIAN == 55.0
        assert MIN_MEAN_LUMA == 38.0
        assert MAX_MEAN_LUMA == 232.0
        assert BLOWN_PIXEL_THRESHOLD == 248
        assert MAX_BLOWN_HIGHLIGHT_RATIO == 0.28

        assert OpticalTier.REJECTED.value == "REJECTED"
        assert OpticalTier.STANDARD.value == "STANDARD"
        assert OpticalTier.HD_DIAGNOSTIC.value == "HD_DIAGNOSTIC"

    def test_result_is_frozen_and_serializable(self) -> None:
        frame = _make_sharp_comb(1280, 960)
        result = evaluate_optical_gate(frame)
        assert isinstance(result, OpticalGateResult)
        with pytest.raises(FrozenInstanceError):
            result.passed = False  # type: ignore[misc]

        payload = result.to_dict()
        assert payload["tier"] == "STANDARD"
        assert payload["passed"] is True
        assert payload["width"] == 1280
        assert payload["height"] == 960
        assert payload["long_edge_px"] == 1280
        assert payload["resolution_mode"] == "standard"
        assert payload["pipeline_mode"] == "mode_a"
        assert payload["rejection_reasons"] == []
        assert isinstance(payload["coaching_en"], str) and payload["coaching_en"]
        assert isinstance(payload["coaching_sw"], str) and payload["coaching_sw"]

    def test_imports_cleanly_without_cv2_torch_ultralytics_or_boto3(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        blocked = {"cv2", "torch", "ultralytics", "boto3"}
        real_import = builtins.__import__

        def guarded_import(name: str, *args: Any, **kwargs: Any) -> Any:
            if name.split(".")[0] in blocked:
                raise ImportError(f"Blocked optional dependency: {name}")
            return real_import(name, *args, **kwargs)

        for mod in list(sys.modules):
            if mod.split(".")[0] in blocked:
                monkeypatch.delitem(sys.modules, mod, raising=False)
        monkeypatch.setattr(builtins, "__import__", guarded_import)
        monkeypatch.delitem(sys.modules, "app.vision.optical_gate", raising=False)

        import app.vision.optical_gate as og

        res = og.evaluate_optical_gate(_make_sharp_comb(1280, 960))
        assert res.tier == og.OpticalTier.STANDARD
        assert res.passed is True


class TestAcceptedTiers:
    @pytest.mark.parametrize("w,h", [(720, 540), (1280, 960), (960, 1280), (1599, 1200)])
    def test_standard_tier_boundaries_and_portrait(self, w: int, h: int) -> None:
        frame = _make_sharp_comb(w, h)
        result = evaluate_optical_gate(frame)

        assert result.tier == OpticalTier.STANDARD
        assert result.passed is True
        assert result.width == w
        assert result.height == h
        assert result.long_edge_px == max(w, h)
        assert result.sharpness_laplacian >= MIN_SHARPNESS_LAPLACIAN
        assert MIN_MEAN_LUMA <= result.mean_luma <= MAX_MEAN_LUMA
        assert result.blown_highlight_ratio <= MAX_BLOWN_HIGHLIGHT_RATIO
        assert result.rejection_reasons == []
        assert result.resolution_mode == "standard"
        assert result.pipeline_mode == "mode_a"
        assert result.coaching_en
        assert result.coaching_sw

    @pytest.mark.parametrize("w,h", [(1600, 1200), (1920, 1440), (1440, 1920)])
    def test_hd_diagnostic_tier_boundaries(self, w: int, h: int) -> None:
        frame = _make_sharp_comb(w, h)
        result = evaluate_optical_gate(frame)

        assert result.tier == OpticalTier.HD_DIAGNOSTIC
        assert result.passed is True
        assert result.width == w
        assert result.height == h
        assert result.long_edge_px == max(w, h)
        assert result.sharpness_laplacian >= MIN_SHARPNESS_LAPLACIAN
        assert result.rejection_reasons == []
        assert result.resolution_mode == "hd"
        assert result.pipeline_mode == "mode_b"
        assert result.coaching_en
        assert result.coaching_sw


class TestRejectionModes:
    @pytest.mark.parametrize("w,h", [(719, 540), (640, 480), (320, 240)])
    def test_low_resolution_rejected(self, w: int, h: int) -> None:
        frame = _make_sharp_comb(w, h)
        result = evaluate_optical_gate(frame)

        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert "low_resolution" in result.rejection_reasons
        assert result.resolution_mode == "rejected"
        assert result.pipeline_mode == "rejected"
        assert result.coaching_en and result.coaching_sw

    def test_blurry_image_rejected(self) -> None:
        sharp = _make_sharp_comb(1280, 960, block=4)
        blurred_pil = Image.fromarray(sharp, mode="RGB").filter(ImageFilter.GaussianBlur(radius=12.0))
        result = evaluate_optical_gate(blurred_pil)

        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert result.sharpness_laplacian < MIN_SHARPNESS_LAPLACIAN
        assert result.rejection_reasons == ["blurry"]
        assert result.resolution_mode == "rejected"
        assert result.pipeline_mode == "rejected"

    def test_uniform_flat_image_rejected_as_blurry(self) -> None:
        flat = np.full((960, 1280, 3), 120, dtype=np.uint8)
        result = evaluate_optical_gate(flat)

        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert result.sharpness_laplacian == 0.0
        assert "blurry" in result.rejection_reasons

    def test_underexposed_image_rejected(self) -> None:
        # Sharp high-frequency texture kept dark enough that mean_luma < 38.0
        dark = _make_sharp_comb(1280, 960, low=0, high=42, block=4)
        dark[:, :, 2] = 0
        result = evaluate_optical_gate(dark)

        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert result.mean_luma < MIN_MEAN_LUMA
        assert "underexposed" in result.rejection_reasons
        assert result.coaching_en and result.coaching_sw

    def test_overexposed_image_rejected(self) -> None:
        bright = _make_sharp_comb(1280, 960, low=228, high=255, block=4)
        result = evaluate_optical_gate(bright)

        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert result.mean_luma > MAX_MEAN_LUMA
        assert "overexposed" in result.rejection_reasons
        assert result.coaching_en and result.coaching_sw

    def test_glare_image_rejected_even_when_mean_luma_within_bounds(self) -> None:
        frame = _make_sharp_comb(1280, 960, low=70, high=140, block=4)
        # 35% of image saturated at 255 -> blown_ratio = 0.35 > 0.28, mean_luma ~ 157 <= 232
        glare_cols = int(1280 * 0.35)
        frame[:, :glare_cols, :] = 255

        result = evaluate_optical_gate(frame)

        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert MIN_MEAN_LUMA <= result.mean_luma <= MAX_MEAN_LUMA
        assert result.blown_highlight_ratio > MAX_BLOWN_HIGHLIGHT_RATIO
        assert result.sharpness_laplacian >= MIN_SHARPNESS_LAPLACIAN
        assert result.rejection_reasons == ["glare"]

    def test_glare_below_threshold_passes(self) -> None:
        frame = _make_sharp_comb(1280, 960, low=70, high=140, block=4)
        # 25% saturated at 250 -> blown_ratio = 0.25 <= 0.28 -> passes as STANDARD
        glare_cols = int(1280 * 0.25)
        frame[:, :glare_cols, :] = 250

        result = evaluate_optical_gate(frame)

        assert result.tier == OpticalTier.STANDARD
        assert result.passed is True
        assert result.blown_highlight_ratio <= MAX_BLOWN_HIGHLIGHT_RATIO

    @pytest.mark.parametrize(
        "bad_input",
        [
            b"",
            b"not-a-valid-image-payload",
            b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01",  # truncated JPEG header
            np.zeros((10, 10, 3), dtype=np.uint8),
            np.zeros((0, 0, 3), dtype=np.uint8),
            np.zeros((960, 1280, 2), dtype=np.uint8),
            np.full((960, 1280, 3), np.nan, dtype=np.float32),
            Image.new("RGB", (8, 8), color=(128, 128, 128)),
        ],
    )
    def test_invalid_or_corrupt_images_rejected_gracefully(self, bad_input: Any) -> None:
        result = evaluate_optical_gate(bad_input)
        assert result.tier == OpticalTier.REJECTED
        assert result.passed is False
        assert result.rejection_reasons == ["invalid_image"]
        assert result.resolution_mode == "rejected"
        assert result.pipeline_mode == "rejected"
        assert result.coaching_en and result.coaching_sw


class TestInputFormatsAndImmutability:
    def test_accepts_bytes_pil_grayscale_and_float_arrays(self) -> None:
        rgb = _make_sharp_comb(1600, 1200)

        # JPEG bytes
        res_bytes = evaluate_optical_gate(_encode_jpeg(rgb))
        assert res_bytes.tier == OpticalTier.HD_DIAGNOSTIC

        # PIL Image
        res_pil = evaluate_optical_gate(Image.fromarray(rgb, mode="RGB"))
        assert res_pil.tier == OpticalTier.HD_DIAGNOSTIC

        # 2D Grayscale ndarray
        gray = np.round(0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]).astype(np.uint8)
        res_gray = evaluate_optical_gate(gray)
        assert res_gray.tier == OpticalTier.HD_DIAGNOSTIC

        # Float [0, 1] ndarray
        float01 = rgb.astype(np.float32) / 255.0
        res_f01 = evaluate_optical_gate(float01)
        assert res_f01.tier == OpticalTier.HD_DIAGNOSTIC

        # Float [0, 255] ndarray
        float255 = rgb.astype(np.float32)
        res_f255 = evaluate_optical_gate(float255)
        assert res_f255.tier == OpticalTier.HD_DIAGNOSTIC

    def test_exif_transposed_jpeg_dimensions_and_tier(self) -> None:
        rgb = _make_sharp_comb(1200, 1600)
        pil_img = Image.fromarray(rgb, mode="RGB")
        exif = pil_img.getexif()
        exif[274] = 6  # Orientation: Rotate 90 CW
        buf = io.BytesIO()
        pil_img.save(buf, format="JPEG", quality=92, exif=exif.tobytes())

        result = evaluate_optical_gate(buf.getvalue())
        assert result.tier == OpticalTier.HD_DIAGNOSTIC
        assert result.width == 1600
        assert result.height == 1200

    def test_caller_numpy_arrays_are_never_mutated(self) -> None:
        mutable_uint8 = _make_sharp_comb(1280, 960)
        snapshot_uint8 = mutable_uint8.copy()
        evaluate_optical_gate(mutable_uint8)
        np.testing.assert_array_equal(mutable_uint8, snapshot_uint8)

        readonly_uint8 = _make_sharp_comb(1600, 1200)
        readonly_uint8.setflags(write=False)
        res_ro = evaluate_optical_gate(readonly_uint8)
        assert res_ro.tier == OpticalTier.HD_DIAGNOSTIC

        mutable_float = (_make_sharp_comb(1280, 960).astype(np.float32)) / 255.0
        snapshot_float = mutable_float.copy()
        evaluate_optical_gate(mutable_float)
        np.testing.assert_array_equal(mutable_float, snapshot_float)
