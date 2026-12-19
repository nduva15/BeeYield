"""Black-box end-to-end acceptance tests for FrameSense v2 (R1-R5)."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Dict, List

import httpx
import numpy as np
import pytest
from PIL import Image
import yaml

import api._ceba_jsonlogic as jl_mod
import api._ceba_recipes as rec_mod
import api._messaging_channels as mc_mod
import api._whatsapp_ceba as wa_mod
from app.vision import MAX_WHATSAPP_BYTES, FrameSenseEngine
from app.vision.service import app as framesense_app, set_engine
from ml.split_and_augment import export_pass3_hybrid_tiles, hive_grouped_stratified_split
from ml.train_dual_pass import load_training_config, train_pass1_cells, train_pass3_issues

REPO_ROOT = Path(__file__).resolve().parents[2]
K8S_DIR = REPO_ROOT / "k8s"
ML_CFG_DIR = REPO_ROOT / "ml" / "configs"


def _make_sharp_comb_jpeg(width: int, height: int, *, block: int = 6) -> bytes:
    yy, xx = np.mgrid[0:height, 0:width]
    pattern = ((xx // block + yy // block) % 2).astype(np.uint8)
    luma = np.where(pattern == 1, 185, 85).astype(np.uint8)
    rgb = np.empty((height, width, 3), dtype=np.uint8)
    rgb[:, :, 0] = np.clip(luma.astype(np.int16) + 12, 0, 255).astype(np.uint8)
    rgb[:, :, 1] = luma
    rgb[:, :, 2] = np.clip(luma.astype(np.int16) - 24, 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(rgb, mode="RGB").save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _make_acceptance_engine() -> FrameSenseEngine:
    """Stub 3-pass predictors simulating low food stores (<15%), Varroa >=3/100 bees, and swarm cells."""

    def _p1(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
        # 10 visible cells: 1 capped_honey (10% food stores), 8 capped_worker_brood, 1 empty_cell
        # plus 1 capped_honey occluded by the bee box at [0.70, 0.70, 0.85, 0.85].
        cells = [
            {"label": "capped_honey", "cx": 0.10, "cy": 0.20, "conf": 0.91},
            {"label": "capped_honey", "cx": 0.77, "cy": 0.77, "conf": 0.94},  # occluded
            {"label": "empty_cell", "cx": 0.20, "cy": 0.20, "conf": 0.83},
        ]
        for idx in range(8):
            cells.append(
                {
                    "label": "capped_worker_brood",
                    "cx": 0.10 + 0.07 * idx,
                    "cy": 0.40,
                    "conf": 0.89,
                }
            )
        return cells

    def _p2(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
        return [
            {"label": "adult_bee", "x1": 0.70, "y1": 0.70, "x2": 0.85, "y2": 0.85, "conf": 0.92},
            {"label": "adult_bee", "x1": 0.86, "y1": 0.70, "x2": 0.94, "y2": 0.85, "conf": 0.88},
        ]

    def _p3(img: np.ndarray, **kw: Any) -> List[Dict[str, Any]]:
        # Emit detections only once on the top-left tile (detected via pixel contrast signature)
        # or emit identical pixel coordinates inside tile; class_aware_nms deduplicates overlaps.
        return [
            {"label": "varroa_mite", "x1": 40, "y1": 40, "x2": 80, "y2": 80, "conf": 0.86},
            {"label": "capped_queen_cell", "x1": 120, "y1": 40, "x2": 200, "y2": 140, "conf": 0.58},
        ]

    return FrameSenseEngine(pass1_model=_p1, pass2_model=_p2, pass3_model=_p3)


@pytest.fixture(autouse=True)
def _clean_env_and_state(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Any:
    monkeypatch.setenv("FRAMESENSE_CACHE_DIR", str(tmp_path / "vision_cache"))
    monkeypatch.setenv("FRAMESENSE_INTERNAL_TOKEN", "e2e-internal-token")
    for key in (
        "FRAMESENSE_S3_BUCKET",
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
        "FRAMESENSE_S3_FORCE_LOCAL",
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "WHATSAPP_ACCESS_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "TWILIO_AUTH_TOKEN",
    ):
        monkeypatch.delenv(key, raising=False)

    set_engine(None)
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    wa_mod._MEM_SETTINGS_BY_USER.clear()
    yield
    set_engine(None)
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    mc_mod._MEM_CHANNEL_BINDINGS.clear()
    mc_mod._MEM_CHANNEL_MESSAGES.clear()
    wa_mod._MEM_SETTINGS_BY_USER.clear()


class TestEndToEndVisionToCebaRecipes:
    @pytest.mark.asyncio
    async def test_standard_mode_e2e_overlay_and_insufficient_resolution_abstention(self) -> None:
        set_engine(_make_acceptance_engine())
        std_jpeg = _make_sharp_comb_jpeg(1280, 960)

        uid = "farmer-e2e-std"
        r_varroa = await rec_mod.create_recipe(
            uid,
            {"natural_language_rule": "Alert on WhatsApp when varroa >= 3 per 100 bees"},
        )
        r_stores = await rec_mod.create_recipe(
            uid,
            {"natural_language_rule": "Alert on WhatsApp when food stores < 15%"},
        )

        transport = httpx.ASGITransport(app=framesense_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            post_resp = await client.post(
                "/v1/analyze/comb",
                headers={"X-Internal-Token": "e2e-internal-token"},
                data={"hive_id": "H-STD-01", "inspection_id": "e2e_std_01"},
                files={"image": ("comb_std.jpg", std_jpeg, "image/jpeg")},
            )
            assert post_resp.status_code == 200
            body = post_resp.json()
            assert body["tier"] == "STANDARD"
            assert body["resolution_mode"] == "standard"
            assert body["pest_screening_status"] == "INSUFFICIENT_RESOLUTION"
            assert body["storage_backend"] == "local_file"
            assert body["overlay_uri"].startswith("file://")

            ov_resp = await client.get(
                body["overlay_url"],
                headers={"X-Internal-Token": "e2e-internal-token"},
            )
            assert ov_resp.status_code == 200
            assert ov_resp.headers["content-type"].startswith("image/jpeg")
            assert 0 < len(ov_resp.content) <= MAX_WHATSAPP_BYTES
            with Image.open(io.BytesIO(ov_resp.content)) as im:
                assert im.format == "JPEG"
                assert im.mode == "RGB"

        diagnostics = body["diagnostics"]
        assert diagnostics["food_stores_pct"] == pytest.approx(10.0)
        assert diagnostics["issues"]["varroa_mite"]["per_100_bees"] is None

        # Cross-module evaluation via api/_ceba_jsonlogic.py
        evals = jl_mod.evaluate_framesense_recipes(
            [r_varroa, r_stores],
            diagnostics,
            hive_id="H-STD-01",
            hive_name="Hive Standard 01",
        )
        by_id = {ev["recipe_id"]: ev for ev in evals}
        assert by_id[r_varroa["id"]]["matched"] is False
        assert by_id[r_varroa["id"]]["reason"] == "insufficient_resolution"
        assert by_id[r_stores["id"]]["matched"] is True
        assert "Food Stores=10.0%" in by_id[r_stores["id"]]["whatsapp_message"]

        # Cross-module evaluation via api/_ceba_recipes.py
        ctx = {"mediaDiagnostic": diagnostics}
        m_varroa, reason_varroa, _ = rec_mod.evaluate_recipe_against_context(r_varroa, ctx)
        assert m_varroa is False
        assert reason_varroa == "insufficient_resolution"

        m_stores, reason_stores, msg_stores = rec_mod.evaluate_recipe_against_context(r_stores, ctx)
        assert m_stores is True
        assert reason_stores == "jsonlogic_matched"
        assert msg_stores

    @pytest.mark.asyncio
    async def test_hd_diagnostic_e2e_overlay_varroa_and_swarm_alerts(self) -> None:
        set_engine(_make_acceptance_engine())
        hd_jpeg = _make_sharp_comb_jpeg(1920, 1440)

        uid = "farmer-e2e-hd"
        r_varroa = await rec_mod.create_recipe(
            uid,
            {"natural_language_rule": "Alert on WhatsApp when varroa >= 3 per 100 bees"},
        )
        r_swarm = await rec_mod.create_recipe(
            uid,
            {
                "name": "Swarm Visual Signal Watch",
                "trigger_type": "vision_pathology",
                "condition_json": {
                    "jsonlogic": {
                        "or": [
                            {"==": [{"var": "swarm_signal_active"}, True]},
                            {">=": [{"var": "capped_queen_cell_count"}, 1]},
                        ]
                    }
                },
                "action_payload": {"language": "en"},
            },
        )
        r_stores = await rec_mod.create_recipe(
            uid,
            {"natural_language_rule": "Alert on WhatsApp when food stores < 15%"},
        )

        transport = httpx.ASGITransport(app=framesense_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            post_resp = await client.post(
                "/v1/analyze/comb",
                headers={"X-Internal-Token": "e2e-internal-token"},
                data={"hive_id": "H-HD-09", "inspection_id": "e2e_hd_09"},
                files={"image": ("comb_hd.jpg", hd_jpeg, "image/jpeg")},
            )
            assert post_resp.status_code == 200
            body = post_resp.json()
            assert body["tier"] == "HD_DIAGNOSTIC"
            assert body["resolution_mode"] == "hd"
            assert body["pest_screening_status"] == "COMPLETED"

            ov_resp = await client.get(
                body["overlay_url"],
                headers={"X-Internal-Token": "e2e-internal-token"},
            )
            assert ov_resp.status_code == 200
            assert 0 < len(ov_resp.content) <= MAX_WHATSAPP_BYTES
            with Image.open(io.BytesIO(ov_resp.content)) as im:
                assert im.format == "JPEG"

        diagnostics = body["diagnostics"]
        assert diagnostics["issues"]["varroa_mite"]["count"] >= 1
        assert diagnostics["issues"]["varroa_mite"]["per_100_bees"] >= 50.0
        assert diagnostics["swarm_visual_signals"]["capped_queen_cell_count"] >= 1
        assert diagnostics["swarm_visual_signals"]["swarm_signal_active"] is True
        assert diagnostics["triage_required"] is True

        # Cross-module evaluation via api/_ceba_jsonlogic.py + dry_run alert dispatch
        dispatch_res = await jl_mod.dispatch_framesense_recipe_alerts(
            uid,
            diagnostics,
            recipes=[r_varroa, r_swarm, r_stores],
            hive_id="H-HD-09",
            hive_name="Hive HD 09",
            dry_run=True,
            phone_e164="+254712000111",
        )
        assert dispatch_res["matched_count"] == 3
        assert dispatch_res["dispatched"] == 3

        # Cross-module evaluation via api/_ceba_recipes.py
        ctx = {"mediaDiagnostic": diagnostics}
        for rec in (r_varroa, r_swarm, r_stores):
            matched, reason, msg = rec_mod.evaluate_recipe_against_context(rec, ctx)
            assert matched is True, f"Expected recipe {rec['name']} to match, got {reason}"
            assert msg

    @pytest.mark.asyncio
    async def test_rejected_frame_blocks_downstream_alerts(self) -> None:
        set_engine(_make_acceptance_engine())
        low_res_jpeg = _make_sharp_comb_jpeg(640, 480)

        transport = httpx.ASGITransport(app=framesense_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            resp = await client.post(
                "/v1/analyze/comb",
                headers={"X-Internal-Token": "e2e-internal-token"},
                files={"image": ("lowres.jpg", low_res_jpeg, "image/jpeg")},
            )
            assert resp.status_code == 422
            body = resp.json()
            assert body["tier"] == "REJECTED"

        evals = jl_mod.evaluate_framesense_recipes(
            [{"id": "r-any", "name": "Any Stores", "jsonlogic_json": {"<": [{"var": "food_stores_pct"}, 99]}}],
            body["diagnostics"],
        )
        assert evals[0]["matched"] is False
        assert evals[0]["reason"] == "optical_gate_rejected"


class TestEndToEndMlSplitTileAndTrain:
    def test_split_and_augment_into_dual_pass_training(self, tmp_path: Path) -> None:
        rng = np.random.default_rng(19)
        base_img = rng.integers(35, 190, size=(1280, 1280, 3), dtype=np.uint8)

        records: List[Dict[str, Any]] = []
        for g_idx in range(10):
            hive_id = f"HIVE-{g_idx:02d}"
            date = f"2026-11-{(g_idx % 5) + 1:02d}"
            for f_idx in range(2):
                labels: List[str] = ["capped_worker_brood"]
                boxes: List[tuple[int, float, float, float, float]] = [
                    (0, 0.25, 0.25, 0.05, 0.05),
                ]
                if g_idx in (0, 4, 8):
                    labels.append("varroa_mite")
                if g_idx in (1, 5, 9):
                    labels.append("deformed_wing_bee")
                    boxes.append((1, 0.60, 0.60, 0.06, 0.06))
                if g_idx in (2, 6, 7):
                    labels.append("capped_queen_cell")
                    boxes.append((4, 0.40, 0.70, 0.06, 0.08))
                records.append(
                    {
                        "image_id": f"rec_{g_idx:02d}_{f_idx}",
                        "hive_id": hive_id,
                        "inspection_date": date,
                        "labels": labels,
                        "image": base_img,
                        "boxes": boxes,
                    }
                )

        splits = hive_grouped_stratified_split(records, ratios=(0.7, 0.2, 0.1), seed=42)
        group_sets = {
            split_name: {(r["hive_id"], r["inspection_date"]) for r in recs}
            for split_name, recs in splits.items()
        }
        assert group_sets["train"].isdisjoint(group_sets["val"])
        assert group_sets["train"].isdisjoint(group_sets["test"])
        assert group_sets["val"].isdisjoint(group_sets["test"])

        tiles_dir = tmp_path / "exported_pass3"
        tile_summary = export_pass3_hybrid_tiles(
            splits,
            tiles_dir,
            tile_size=640,
            overlap_ratio=0.20,
            empty_tile_keep_prob=0.15,
            min_box_overlap_ratio=0.40,
            seed=42,
        )
        assert tile_summary["train_tiles"] > 0
        assert tile_summary["val_tiles"] > 0
        assert tile_summary["test_tiles"] > 0
        assert list((tiles_dir / "images" / "train").glob("*_raw.jpg"))
        assert list((tiles_dir / "images" / "train").glob("*_clahe.jpg"))
        assert not list((tiles_dir / "images" / "val").glob("*_raw.jpg"))
        assert not list((tiles_dir / "images" / "test").glob("*_raw.jpg"))

        # Validate configs and execute dual-pass trainer with stubbed YOLO factory
        cells_cfg = load_training_config(ML_CFG_DIR / "framesense_cells.yaml")
        issues_cfg = load_training_config(ML_CFG_DIR / "framesense_issues.yaml")

        # Create a temp issues YAML pointing directly at the exported tiles directory
        temp_issues_yaml = tmp_path / "framesense_issues_e2e.yaml"
        issues_cfg["path"] = str(tiles_dir)
        temp_issues_yaml.write_text(yaml.safe_dump(issues_cfg), encoding="utf-8")

        calls: List[Dict[str, Any]] = []

        class _StubYolo:
            def __init__(self, cfg_path: str) -> None:
                calls.append({"action": "init", "cfg_path": cfg_path})

            def train(self, **kwargs: Any) -> Dict[str, Any]:
                calls.append({"action": "train", **kwargs})
                return {"metrics/mAP50(B)": 0.90}

            def export(self, **kwargs: Any) -> Path:
                calls.append({"action": "export", **kwargs})
                return tmp_path / f"model_{kwargs['imgsz']}.onnx"

        res_p1 = train_pass1_cells(
            data_yaml=ML_CFG_DIR / "framesense_cells.yaml",
            model_cfg=ML_CFG_DIR / "yolo11n-p2.yaml",
            project=tmp_path / "runs",
            epochs=2,
            imgsz=cells_cfg["imgsz"],
            export_onnx=True,
            yolo_factory=_StubYolo,
        )
        res_p3 = train_pass3_issues(
            data_yaml=temp_issues_yaml,
            model_cfg=ML_CFG_DIR / "yolo11n-p2.yaml",
            project=tmp_path / "runs",
            epochs=2,
            imgsz=issues_cfg["imgsz"],
            export_onnx=True,
            yolo_factory=_StubYolo,
        )

        assert res_p1["nc"] == 8 and res_p1["imgsz"] == 1280 and res_p1["onnx_path"].endswith("1280.onnx")
        assert res_p3["nc"] == 6 and res_p3["imgsz"] == 640 and res_p3["onnx_path"].endswith("640.onnx")
        assert len([c for c in calls if c["action"] == "train"]) == 2
        assert len([c for c in calls if c["action"] == "export"]) == 2


class TestK8sAndServiceManifestConsistency:
    def test_deployment_apisix_and_fastapi_service_contracts_match(self) -> None:
        dep_docs = list(yaml.safe_load_all((K8S_DIR / "framesense-deployment.yaml").read_text(encoding="utf-8")))
        apisix_docs = list(yaml.safe_load_all((K8S_DIR / "framesense-apisix-route.yaml").read_text(encoding="utf-8")))
        kustomization = yaml.safe_load((K8S_DIR / "kustomization.yaml").read_text(encoding="utf-8"))

        dep = next(d for d in dep_docs if d["kind"] == "Deployment")
        svc = next(d for d in dep_docs if d["kind"] == "Service")
        route = next(d for d in apisix_docs if d["kind"] == "ApisixRoute")
        tls = next(d for d in apisix_docs if d["kind"] == "ApisixTls")

        container = dep["spec"]["template"]["spec"]["containers"][0]
        cmd_tokens = list(container.get("command", [])) + list(container.get("args", []))
        assert "app.vision.service:app" in cmd_tokens
        port_idx = cmd_tokens.index("--port")
        cmd_port = int(cmd_tokens[port_idx + 1])

        container_port = int(container["ports"][0]["containerPort"])
        svc_port = int(svc["spec"]["ports"][0]["port"])
        svc_target_port = int(svc["spec"]["ports"][0]["targetPort"])
        assert cmd_port == container_port == svc_target_port == 8000

        # Env vars expected by service.py are wired in Deployment
        env_names = {entry["name"] for entry in container["env"]}
        service_src = (REPO_ROOT / "backend" / "app" / "vision" / "service.py").read_text(encoding="utf-8")
        for required_env in ("FRAMESENSE_CACHE_DIR", "FRAMESENSE_INTERNAL_TOKEN", "FRAMESENSE_S3_BUCKET"):
            assert required_env in env_names
            assert required_env in service_src

        # Collect actual FastAPI routes from service.app (including FastAPI >= 0.168 _IncludedRouter wrappers)
        route_methods_by_path = self._collect_route_methods(framesense_app.routes)

        live_probe_path = container["livenessProbe"]["httpGet"]["path"]
        ready_probe_path = container["readinessProbe"]["httpGet"]["path"]
        assert live_probe_path == ready_probe_path == "/health"
        assert "GET" in route_methods_by_path["/health"]
        assert container["livenessProbe"]["httpGet"]["port"] == container_port
        assert container["readinessProbe"]["httpGet"]["port"] == container_port

        # APISIX route targets the exact Service name/port and FastAPI routes
        http_rule = route["spec"]["http"][0]
        assert http_rule["backends"][0]["serviceName"] == svc["metadata"]["name"]
        assert int(http_rule["backends"][0]["servicePort"]) == svc_port
        assert set(http_rule["match"]["hosts"]) == set(tls["spec"]["hosts"])

        apisix_paths = set(http_rule["match"]["paths"])
        apisix_methods = set(http_rule["match"]["methods"])
        assert "/v1/analyze/comb" in apisix_paths
        assert "POST" in apisix_methods and "POST" in route_methods_by_path["/v1/analyze/comb"]
        assert "/v1/inspections/*" in apisix_paths
        assert "GET" in apisix_methods and "GET" in route_methods_by_path["/v1/inspections/{inspection_id}/overlay.jpg"]

        # Kustomization wires both new manifests
        assert "framesense-deployment.yaml" in kustomization["resources"]
        assert "framesense-apisix-route.yaml" in kustomization["resources"]

    @staticmethod
    def _collect_route_methods(routes: Any, prefix: str = "") -> Dict[str, set[str]]:
        collected: Dict[str, set[str]] = {}
        for route in routes:
            path = getattr(route, "path", None)
            methods = getattr(route, "methods", None)
            if isinstance(path, str) and path and methods:
                collected.setdefault(f"{prefix}{path}", set()).update(
                    str(m).upper() for m in methods
                )

            # FastAPI >= 0.168 keeps included routers as `_IncludedRouter` wrappers
            # instead of flattening their routes directly into `app.routes`.
            found_in_contexts = False
            if hasattr(route, "effective_route_contexts"):
                for ctx in route.effective_route_contexts():
                    ctx_path = getattr(ctx, "path", None)
                    ctx_methods = getattr(ctx, "methods", None) or getattr(
                        getattr(ctx, "route", None), "methods", None
                    )
                    if isinstance(ctx_path, str) and ctx_path and ctx_methods:
                        collected.setdefault(f"{prefix}{ctx_path}", set()).update(
                            str(m).upper() for m in ctx_methods
                        )
                        found_in_contexts = True

            if not found_in_contexts and hasattr(route, "original_router"):
                include_ctx = getattr(route, "include_context", None)
                sub_prefix = f"{prefix}{getattr(include_ctx, 'prefix', '') or ''}"
                for sub_path, sub_methods in TestK8sAndServiceManifestConsistency._collect_route_methods(
                    route.original_router.routes, sub_prefix
                ).items():
                    collected.setdefault(sub_path, set()).update(sub_methods)
            elif not found_in_contexts and hasattr(route, "routes"):
                mount_prefix = f"{prefix}{path}" if isinstance(path, str) and path else prefix
                for sub_path, sub_methods in TestK8sAndServiceManifestConsistency._collect_route_methods(
                    route.routes, mount_prefix
                ).items():
                    collected.setdefault(sub_path, set()).update(sub_methods)

        return collected

    def test_collect_route_methods_handles_included_router_wrappers(self) -> None:
        from types import SimpleNamespace

        # 1. Mock FastAPI >= 0.168 wrapper whose effective_route_contexts() exposes .methods
        ctx_with_methods = SimpleNamespace(
            effective_route_contexts=lambda: [
                SimpleNamespace(path="/health", methods={"get"}),
                SimpleNamespace(path="/v1/analyze/comb", methods=None, route=SimpleNamespace(methods={"post"})),
            ]
        )
        collected_ctx = self._collect_route_methods([ctx_with_methods])
        assert collected_ctx == {
            "/health": {"GET"},
            "/v1/analyze/comb": {"POST"},
        }

        # 2. Mock wrapper whose effective_route_contexts() lacks .methods and falls through to original_router
        ctx_without_methods = SimpleNamespace(
            effective_route_contexts=lambda: [SimpleNamespace(path="/health")],
            include_context=SimpleNamespace(prefix="/v1"),
            original_router=SimpleNamespace(
                routes=[
                    SimpleNamespace(path="/inspections/{inspection_id}/overlay.jpg", methods={"get"}),
                ]
            ),
        )
        collected_fallback = self._collect_route_methods([ctx_without_methods])
        assert collected_fallback == {
            "/v1/inspections/{inspection_id}/overlay.jpg": {"GET"},
        }
