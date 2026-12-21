"""Gate 2 Challenger regression tests for reproducible bee_counter failure modes.

Each test targets a concrete, reproducible bug discovered during empirical Gate 2
challenging against ORIGINAL_REQUEST.md and SPEC.md:
1. Dark-wax overlapping-bee zero-recall collapse (`fg_frac` dark-over-bright gate).
2. 2x split overcounting on larger scaled isolated bees (`large_diag`).
3. False periodic-lattice rejection on dense regularly-spaced bees (`dense_1400_grid`).
4. Non-bee false positives & missed clusters on workspace colony photos / UI screenshots.
"""

from __future__ import annotations

from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.beehealth_ai.beehealth.bee_counter import count_bees_in_frame  # noqa: E402


def _make_wax_bg(w: int, h: int, r0: int, g0: int, b0: int) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    wax_pat = (
        np.sin(2.0 * np.pi * xx / 12.0) * np.cos(2.0 * np.pi * yy / 12.0)
        + 0.35 * np.sin(2.0 * np.pi * (xx + yy) / 8.0)
    )
    rgb = np.zeros((h, w, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(r0 + 28 * wax_pat, 15, 240).astype(np.uint8)
    rgb[:, :, 1] = np.clip(g0 + 22 * wax_pat, 10, 210).astype(np.uint8)
    rgb[:, :, 2] = np.clip(b0 + 10 * wax_pat, 5, 140).astype(np.uint8)
    return rgb


def _draw_rotated_bee(img: Image.Image, cx: int, cy: int, bw: int, bh: int, angle_deg: float = 0.0) -> None:
    pad = int(max(bw, bh) * 2.2) + 4
    patch = Image.new("RGBA", (pad * 2, pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(patch)
    d.ellipse([pad - bw, pad - bh, pad + bw, pad + bh], fill=(24, 18, 12, 255), outline=(8, 6, 4, 255))
    d.ellipse([pad - int(bw * 0.65), pad - int(bh * 0.35), pad + int(bw * 0.65), pad + int(bh * 0.2)], fill=(202, 136, 34, 255))
    d.ellipse([pad - int(bw * 0.55), pad + int(bh * 0.25), pad + int(bw * 0.55), pad + int(bh * 0.65)], fill=(174, 112, 26, 255))
    d.ellipse([pad - int(bw * 0.26), pad - int(bh * 0.78), pad + int(bw * 0.26), pad - int(bh * 0.42)], fill=(192, 182, 166, 255))
    if angle_deg != 0.0:
        patch = patch.rotate(angle_deg, resample=Image.Resampling.BILINEAR)
    img.paste(patch, (cx - pad, cy - pad), patch)


@pytest.mark.parametrize(("r0", "g0", "b0"), [(82, 54, 22), (105, 72, 28)])
def test_dark_wax_overlapping_bees_not_wiped_to_zero(r0: int, g0: int, b0: int) -> None:
    """Dark brood wax must not collapse bee_count to 0 or lose >35% of overlapping bees."""
    w, h = 1000, 750
    img = Image.fromarray(_make_wax_bg(w, h, r0, g0, b0), mode="RGB")
    for r in range(3):
        for c in range(4):
            cx = int((c + 0.5) * w / 4)
            cy = int((r + 0.5) * h / 3)
            _draw_rotated_bee(img, cx, cy, 16, 28, angle_deg=15.0)
            _draw_rotated_bee(img, cx + 22, cy + 16, 16, 28, angle_deg=-20.0)
    res = count_bees_in_frame(np.asarray(img, dtype=np.uint8))
    assert res.bee_count == len(res.candidates)
    assert res.bee_count >= 16, f"Expected >=16/24 bees on dark wax ({r0},{g0},{b0}), got {res.bee_count}"


def test_large_isolated_bees_no_2x_split_overcount() -> None:
    """12 well-separated large bees should not be split 2x into 24 detections."""
    w, h = 1000, 750
    img = Image.fromarray(_make_wax_bg(w, h, 184, 132, 46), mode="RGB")
    for r in range(3):
        for c in range(4):
            cx = int((c + 0.5) * w / 4)
            cy = int((r + 0.5) * h / 3)
            _draw_rotated_bee(img, cx, cy, 28, 48, angle_deg=45.0)
    res = count_bees_in_frame(np.asarray(img, dtype=np.uint8))
    assert res.bee_count == len(res.candidates)
    assert 9 <= res.bee_count <= 15, f"Expected ~12 large bees, got {res.bee_count}"


def test_dense_organized_bees_not_rejected_as_empty_lattice() -> None:
    """1400 regularly arranged bees on comb must not trigger empty-grid lattice rejection."""
    w, h = 2400, 1800
    img = Image.fromarray(_make_wax_bg(w, h, 184, 132, 46), mode="RGB")
    for r in range(35):
        for c in range(40):
            cx = int((c + 0.5) * w / 40)
            cy = int((r + 0.5) * h / 35)
            _draw_rotated_bee(img, cx, cy, 18, 28)
    res = count_bees_in_frame(np.asarray(img, dtype=np.uint8))
    assert res.bee_count == len(res.candidates)
    assert res.bee_count >= 500, f"Expected >=500 bees on 1400-bee frame, got {res.bee_count}"


def test_workspace_photos_suppress_non_bee_clutter_and_ui_text() -> None:
    """Verify real hive photos focus detections on bee clusters rather than wooden walls/plastic/UI text."""
    # 1. Apisense plastic bar on left (cx < 0.38 has 0 bees; currently 13 false positives)
    p_cluster = REPO_ROOT / "public/images/story/apisense-bees-cluster-1.png"
    res_c = count_bees_in_frame(np.asarray(Image.open(p_cluster).convert("RGB"), dtype=np.uint8))
    left_fp = sum(1 for c in res_c.candidates if c.cx_norm < 0.38)
    assert left_fp <= 3, f"Expected <=3 detections on left plastic stick (cx<0.38), got {left_fp}/{res_c.bee_count}"

    # 2. Central hive cluster in hive-inspection-1.png (currently only ~2 detections inside 0.05..0.55, 0.30..0.75)
    p_insp1 = REPO_ROOT / "public/images/diseases/hive-inspection-1.png"
    res_i1 = count_bees_in_frame(np.asarray(Image.open(p_insp1).convert("RGB"), dtype=np.uint8))
    cluster_hits = sum(
        1 for c in res_i1.candidates if 0.05 <= c.cx_norm <= 0.55 and 0.30 <= c.cy_norm <= 0.75
    )
    assert cluster_hits >= 15, (
        f"Expected >=15 detections in the main overlapping bee cluster of hive-inspection-1.png, "
        f"got {cluster_hits}/{res_i1.bee_count}"
    )

    # 3. UI dashboard screenshot with 0 bees should not emit >=5 bee detections on text
    p_ui = REPO_ROOT / "public/images/app-screenshots/hive-health-colony-monitoring.png"
    res_ui = count_bees_in_frame(np.asarray(Image.open(p_ui).convert("RGB"), dtype=np.uint8))
    assert res_ui.bee_count <= 2, f"Expected <=2 false positives on zero-bee UI screenshot, got {res_ui.bee_count}"
