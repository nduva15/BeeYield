"""
Comprehensive Tests for Vercel Edge Acoustic API (`api/_acoustic_edge.py`) and
Deployed BeeSound Ensemble Artifact Schema & Parity
(`public/models/beesound_v3_ensemble.json` vs `backend/brain/beesound_v3_ensemble.json`).
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Tuple

from fastapi import FastAPI
from fastapi.testclient import TestClient
import numpy as np
import pytest

import api._acoustic_edge as acoustic_edge
from api._security_guards import _RATE_LIMIT_BUCKETS

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_ENSEMBLE_PATH = REPO_ROOT / "public" / "models" / "beesound_v3_ensemble.json"
BACKEND_ENSEMBLE_PATH = REPO_ROOT / "backend" / "brain" / "beesound_v3_ensemble.json"


def _build_acoustic_client() -> TestClient:
    app = FastAPI()
    acoustic_edge.register_acoustic_edge_routes(app)
    return TestClient(app)


def _all_finite(values: Any) -> bool:
    if isinstance(values, (int, float)):
        return math.isfinite(float(values))
    if isinstance(values, list):
        return all(_all_finite(v) for v in values)
    return False


# ---------------------------------------------------------------------------
# 1. Model Status & Promotion-Gate Quarantine (`api/_acoustic_edge.py`)
# ---------------------------------------------------------------------------


class TestAcousticModelStatusAndQuarantine:
    def test_deployed_model_status_enforces_quarantine_and_strict_cors(self) -> None:
        client = _build_acoustic_client()
        resp = client.get(
            "/api/v1/acoustic/model-status",
            headers={"Origin": "https://www.beeyield.com"},
        )
        assert resp.status_code == 200
        assert resp.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

        # Untrusted origin must never be reflected in ACAO
        evil_resp = client.get(
            "/api/v1/acoustic/model-status",
            headers={"Origin": "https://evil-attacker.example"},
        )
        assert evil_resp.status_code == 200
        assert evil_resp.headers.get("access-control-allow-origin") != "https://evil-attacker.example"

        meta = resp.json()
        # Deployed v4.1.0-beehive-sounds-cnn2d has LOHO Macro-F1 = 0.3798 < 0.65 floor
        assert meta["checkpoint_loaded"] is False
        assert meta["checkpoint_quarantined"] is True
        assert meta["engine"] == "conditioned-dsp-gaussian-v3"
        assert meta["version"] == "3.0.0-dsp"
        assert meta["quarantined_version"] == "4.1.0-beehive-sounds-cnn2d"
        assert meta["quarantine_reason"] is not None
        assert "0.65" in meta["quarantine_reason"]
        assert meta["bee_gate_quarantined"] is True
        assert isinstance(meta["loho_benchmark"], dict)
        assert meta["loho_benchmark"]["macroF1"] < acoustic_edge.MIN_PROMOTION_LOHO_MACRO_F1
        assert meta["pollination_pam"] == {
            "available": True,
            "pam_weights_loaded": False,
            "evidence_tier": "pollination-telemetry",
            "domain_validation_status": "dsp-screening-no-pam-weights",
            "window_sec": 1.0,
            "target_precision": 0.90,
        }

    def test_load_deployed_ensemble_meta_promotion_boundaries(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        fake_root = tmp_path / "repo"
        public_model = fake_root / "public" / "models" / "beesound_v3_ensemble.json"
        public_model.parent.mkdir(parents=True, exist_ok=True)
        fake_api_file = fake_root / "api" / "_acoustic_edge.py"
        fake_api_file.parent.mkdir(parents=True, exist_ok=True)
        fake_api_file.write_text("# stub\n", encoding="utf-8")

        monkeypatch.setattr(acoustic_edge, "__file__", str(fake_api_file))

        # 1. Missing artifact -> clean DSP fallback + uniform schema + Track B PAM status
        missing_meta = acoustic_edge._load_deployed_ensemble_meta()
        assert missing_meta["checkpoint_loaded"] is False
        assert missing_meta["checkpoint_quarantined"] is False
        assert missing_meta["quarantine_reason"] is None
        assert missing_meta["quarantined_version"] is None
        assert missing_meta["bee_gate_benchmark"] is None
        assert missing_meta["bee_gate_quarantined"] is False
        assert missing_meta["engine"] == "conditioned-dsp-gaussian-v3"
        assert missing_meta["loho_benchmark"] is None
        assert missing_meta["pollination_pam"]["pam_weights_loaded"] is False
        assert missing_meta["pollination_pam"]["evidence_tier"] == "pollination-telemetry"
        assert missing_meta["pollination_pam"]["domain_validation_status"] == "dsp-screening-no-pam-weights"

        # 2. Passing CNN2D artifact + trusted beeGate -> active cnn2d-edge
        passing_cnn = {
            "version": "5.0.0-verified",
            "cnn2d": {"inputShape": [1, 32, 32]},
            "lohoBenchmark": {"macroF1": 0.74},
            "beeGate": {
                "lohoRocAuc": 0.91,
                "scalerMean": [0.3, 0.05, 0.5, 0.12, 0.5, 0.2, 0.1, 0.03, 0.4, 0.0, 0.1, 0.1, 0.4],
            },
            "onnxModelUrl": "/models/bc_resnet2_int8.onnx",
        }
        public_model.write_text(json.dumps(passing_cnn), encoding="utf-8")
        meta_cnn = acoustic_edge._load_deployed_ensemble_meta()
        assert meta_cnn["checkpoint_loaded"] is True
        assert meta_cnn["checkpoint_quarantined"] is False
        assert meta_cnn["quarantine_reason"] is None
        assert meta_cnn["bee_gate_quarantined"] is False
        assert meta_cnn["engine"] == "cnn2d-edge"
        assert meta_cnn["version"] == "5.0.0-verified"
        assert meta_cnn["onnx_model_url"] == "/models/bc_resnet2_int8.onnx"

        # 3. Passing tabular ensemble (no cnn2d) + flatness-mismatched beeGate -> beeGate quarantined
        passing_tab = {
            "version": "5.0.1-tabular",
            "lohoBenchmark": {"macroF1": 0.68},
            "beeGate": {
                "lohoRocAuc": 0.88,
                "scalerMean": [0.3, 0.05, 0.5, 0.0002, 0.5, 0.2, 0.1, 0.03, 0.4, 0.0, 0.1, 0.1, 0.4],
            },
        }
        public_model.write_text(json.dumps(passing_tab), encoding="utf-8")
        meta_tab = acoustic_edge._load_deployed_ensemble_meta()
        assert meta_tab["checkpoint_loaded"] is True
        assert meta_tab["engine"] == "trained-ensemble-json"
        assert meta_tab["bee_gate_quarantined"] is True


# ---------------------------------------------------------------------------
# 2. Ground-Truth Label Persistence & Validation (`POST /api/v1/acoustic/ground-truth`)
# ---------------------------------------------------------------------------


class TestAcousticGroundTruthEndpoint:
    def test_ground_truth_requires_jwt_and_validates_payload(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _build_acoustic_client()

        # No auth header -> 401
        r_unauth = client.post(
            "/api/v1/acoustic/ground-truth",
            json={"verified_label": "Healthy", "feature_vector": [0.0] * 13},
        )
        assert r_unauth.status_code == 401

        async def _fake_verify(_request: Any) -> Tuple[Dict[str, Any], None]:
            return {"id": "user-uuid-123"}, None

        monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)

        # Invalid verified_label -> 400
        r_bad_label = client.post(
            "/api/v1/acoustic/ground-truth",
            json={"verified_label": "FabricatedState", "feature_vector": [0.0] * 13},
        )
        assert r_bad_label.status_code == 400
        assert "verified_label" in r_bad_label.json()["detail"]

        # Wrong feature_vector length -> 400
        r_bad_vec = client.post(
            "/api/v1/acoustic/ground-truth",
            json={"verified_label": "Healthy", "feature_vector": [0.1, 0.2, 0.3]},
        )
        assert r_bad_vec.status_code == 400
        assert "13-element" in r_bad_vec.json()["detail"]

        # Missing Supabase service key -> 503
        monkeypatch.setattr(acoustic_edge, "_beeyield_supabase_creds", lambda: ("https://sb.local", "anon", ""))
        r_no_svc = client.post(
            "/api/v1/acoustic/ground-truth",
            json={"verified_label": "Queenless", "feature_vector": [0.1] * 13},
        )
        assert r_no_svc.status_code == 503

    def test_ground_truth_persists_with_jwt_bound_user_id_and_patches_analysis(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _build_acoustic_client()

        async def _fake_verify(_request: Any) -> Tuple[Dict[str, Any], None]:
            return {"id": "jwt-owner-42"}, None

        monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)
        monkeypatch.setattr(
            acoustic_edge,
            "_beeyield_supabase_creds",
            lambda: ("https://sb.local", "anon-key", "service-secret"),
        )

        calls: List[Dict[str, Any]] = []

        class _FakeResp:
            def __init__(self, status_code: int, payload: Any) -> None:
                self.status_code = status_code
                self._payload = payload
                self.text = json.dumps(payload)

            def json(self) -> Any:
                return self._payload

        class _FakeAsyncClient:
            def __init__(self, *args: Any, **kwargs: Any) -> None:
                pass

            async def __aenter__(self) -> "_FakeAsyncClient":
                return self

            async def __aexit__(self, *args: Any) -> None:
                return None

            async def post(self, url: str, headers: Dict[str, str], json: Dict[str, Any]) -> _FakeResp:
                calls.append({"method": "POST", "url": url, "json": json})
                return _FakeResp(201, [{"id": "gt-row-1", **json}])

            async def patch(self, url: str, headers: Dict[str, str], json: Dict[str, Any]) -> _FakeResp:
                calls.append({"method": "PATCH", "url": url, "json": json})
                return _FakeResp(200, [])

        monkeypatch.setattr(acoustic_edge.httpx, "AsyncClient", _FakeAsyncClient)

        valid_sa_uuid = "550e8400-e29b-41d4-a716-446655440000"
        valid_hive_uuid = "660e8400-e29b-41d4-a716-446655440001"
        resp = client.post(
            "/api/v1/acoustic/ground-truth",
            json={
                "user_id": "spoofed-attacker-id",
                "hive_code": "KBZ-04",
                "hive_id": valid_hive_uuid,
                "sound_analysis_id": valid_sa_uuid,
                "verified_label": "Swarming",
                "feature_vector": [float(i) * 0.1 for i in range(13)],
                "queen_seen": False,
                "swarm_cells_seen": True,
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["ok"] is True
        assert body["record"]["user_id"] == "jwt-owner-42"
        assert body["record"]["verified_label"] == "Swarming"
        assert body["record"]["sound_analysis_id"] == valid_sa_uuid
        assert body["record"]["hive_id"] == valid_hive_uuid
        assert len(calls) == 2
        assert calls[0]["method"] == "POST"
        assert calls[0]["url"].endswith("/rest/v1/acoustic_ground_truth_labels")
        assert calls[0]["json"]["user_id"] == "jwt-owner-42"
        assert calls[1]["method"] == "PATCH"
        assert f"id=eq.{valid_sa_uuid}" in calls[1]["url"]
        assert "user_id=eq.jwt-owner-42" in calls[1]["url"]
        assert calls[1]["json"]["verified_by_inspection"] is True

    def test_ground_truth_rejects_malformed_and_local_non_uuid_fk_fields(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _build_acoustic_client()

        async def _fake_verify(_request: Any) -> Tuple[Dict[str, Any], None]:
            return {"id": "jwt-owner-42"}, None

        monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)
        monkeypatch.setattr(
            acoustic_edge,
            "_beeyield_supabase_creds",
            lambda: ("https://sb.local", "anon-key", "service-secret"),
        )

        called = False

        class _ExplodingClient:
            def __init__(self, *args: Any, **kwargs: Any) -> None:
                nonlocal called
                called = True
                raise AssertionError("PostgREST must not be called for invalid UUID FKs")

        monkeypatch.setattr(acoustic_edge.httpx, "AsyncClient", _ExplodingClient)

        for fk_field, bad_val in (
            ("sound_analysis_id", "local_1734500000_ab12c"),
            ("sound_analysis_id", "sa-99/special"),
            ("hive_id", "not-a-uuid"),
            ("apiary_id", "12345"),
        ):
            r = client.post(
                "/api/v1/acoustic/ground-truth",
                json={
                    "verified_label": "Healthy",
                    "feature_vector": [0.1] * 13,
                    fk_field: bad_val,
                },
            )
            assert r.status_code == 400
            assert fk_field in r.json()["detail"]
            assert "UUID" in r.json()["detail"]
        assert called is False

    def test_ground_truth_rejects_non_numeric_bool_and_non_finite_feature_vectors(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _build_acoustic_client()

        async def _fake_verify(_request: Any) -> Tuple[Dict[str, Any], None]:
            return {"id": "jwt-owner-42"}, None

        monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)
        monkeypatch.setattr(
            acoustic_edge,
            "_beeyield_supabase_creds",
            lambda: ("https://sb.local", "anon-key", "service-secret"),
        )

        class _ExplodingClient:
            def __init__(self, *args: Any, **kwargs: Any) -> None:
                raise AssertionError("PostgREST must not be called for invalid feature_vector")

        monkeypatch.setattr(acoustic_edge.httpx, "AsyncClient", _ExplodingClient)

        for bad_vec in (
            ["not-a-number"] * 13,
            [True] + [0.1] * 12,
            [None] + [0.1] * 12,
        ):
            r = client.post(
                "/api/v1/acoustic/ground-truth",
                json={"verified_label": "Healthy", "feature_vector": bad_vec},
            )
            assert r.status_code == 400
            assert "finite" in r.json()["detail"]

        # Raw JSON containing NaN/Infinity tokens (accepted by Python json.loads) must also return 400
        r_nan = client.post(
            "/api/v1/acoustic/ground-truth",
            content='{"verified_label": "Healthy", "feature_vector": [NaN, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]}',
            headers={"Content-Type": "application/json"},
        )
        assert r_nan.status_code == 400
        assert "finite" in r_nan.json()["detail"]


# ---------------------------------------------------------------------------
# 3. Ceba AI Acoustic Triage (`POST /api/v1/acoustic/ceba-triage`)
# ---------------------------------------------------------------------------


class TestAcousticCebaTriageEndpoint:
    def test_ceba_triage_auth_prompt_limits_rate_limit_and_fallback(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _RATE_LIMIT_BUCKETS.clear()
        client = _build_acoustic_client()

        # Unauthenticated -> 401
        assert client.post("/api/v1/acoustic/ceba-triage", json={"prompt": "Inspect hive"}).status_code == 401

        async def _fake_verify(_request: Any) -> Tuple[Dict[str, Any], None]:
            return {"id": "triage-user-1"}, None

        monkeypatch.setattr(acoustic_edge, "_verify_user_jwt", _fake_verify)

        async def _fake_gemini_none(_prompt: str) -> None:
            return None

        monkeypatch.setattr(acoustic_edge, "_call_gemini_acoustic_triage", _fake_gemini_none)

        # Empty prompt -> 400
        assert client.post("/api/v1/acoustic/ceba-triage", json={"prompt": "   "}).status_code == 400

        # Oversized prompt (> 12000 chars) -> 413
        oversized = "A" * (acoustic_edge.MAX_TRIAGE_PROMPT_CHARS + 1)
        assert client.post("/api/v1/acoustic/ceba-triage", json={"prompt": oversized}).status_code == 413

        # Fallback response when Gemini is not configured
        r_fb = client.post("/api/v1/acoustic/ceba-triage", json={"prompt": "210 Hz brood hum, SNR 18 dB"})
        assert r_fb.status_code == 200
        assert r_fb.json() == {"ok": False, "provider": "fallback_required", "analysis": None}

        # Gemini active response
        async def _fake_gemini_ok(prompt: str) -> str:
            return f"Scientific triage for: {prompt[:20]}"

        monkeypatch.setattr(acoustic_edge, "_call_gemini_acoustic_triage", _fake_gemini_ok)
        r_ok = client.post("/api/v1/acoustic/ceba-triage", json={"prompt": "550 Hz surge detected"})
        assert r_ok.status_code == 200
        assert r_ok.json()["ok"] is True
        assert r_ok.json()["provider"] == "gemini"
        assert "Scientific triage" in r_ok.json()["analysis"]

        # Exhaust remaining requests in the 15/min window (4 already used above -> 11 more succeed, 16th -> 429)
        for _ in range(11):
            r = client.post("/api/v1/acoustic/ceba-triage", json={"prompt": "status check"})
            assert r.status_code == 200
        r_limited = client.post("/api/v1/acoustic/ceba-triage", json={"prompt": "over limit"})
        assert r_limited.status_code == 429

    def test_call_gemini_respects_model_env_and_handles_http_errors(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        import asyncio

        requested_urls: List[str] = []

        class _FakeResp:
            def __init__(self, status_code: int, payload: Dict[str, Any]) -> None:
                self.status_code = status_code
                self._payload = payload
                self.text = json.dumps(payload)

            def json(self) -> Dict[str, Any]:
                return self._payload

        class _FakeClient:
            def __init__(self, status_code: int, payload: Dict[str, Any]) -> None:
                self._status = status_code
                self._payload = payload

            async def __aenter__(self) -> "_FakeClient":
                return self

            async def __aexit__(self, *args: Any) -> None:
                return None

            async def post(self, url: str, json: Dict[str, Any]) -> _FakeResp:
                requested_urls.append(url)
                return _FakeResp(self._status, self._payload)

        monkeypatch.setenv("GEMINI_API_KEY", "test-key-123")
        monkeypatch.delenv("GEMINI_MODEL", raising=False)
        monkeypatch.setattr(
            acoustic_edge.httpx,
            "AsyncClient",
            lambda *a, **kw: _FakeClient(
                200, {"candidates": [{"content": {"parts": [{"text": "Triage OK"}]}}]}
            ),
        )
        out_default = asyncio.run(acoustic_edge._call_gemini_acoustic_triage("Check hive"))
        assert out_default == "Triage OK"
        assert "/models/gemini-2.5-flash:generateContent" in requested_urls[-1]

        # Custom GEMINI_MODEL must NOT be overwritten to nonexistent gemini-3.5-flash
        monkeypatch.setenv("GEMINI_MODEL", "gemini-2.0-flash")
        out_custom = asyncio.run(acoustic_edge._call_gemini_acoustic_triage("Check hive"))
        assert out_custom == "Triage OK"
        assert "/models/gemini-2.0-flash:generateContent" in requested_urls[-1]
        assert "gemini-3.5-flash" not in requested_urls[-1]

        # HTTP 404/500 returns None gracefully so endpoint signals fallback_required
        monkeypatch.setattr(
            acoustic_edge.httpx,
            "AsyncClient",
            lambda *a, **kw: _FakeClient(404, {"error": "not found"}),
        )
        assert asyncio.run(acoustic_edge._call_gemini_acoustic_triage("Check hive")) is None


# ---------------------------------------------------------------------------
# 4. Deployed Ensemble JSON Schema & Byte-for-Byte Parity
# ---------------------------------------------------------------------------


class TestEnsembleSchemaAndParity:
    def test_public_and_backend_ensemble_artifacts_are_byte_identical(self) -> None:
        assert PUBLIC_ENSEMBLE_PATH.exists(), f"Missing {PUBLIC_ENSEMBLE_PATH}"
        assert BACKEND_ENSEMBLE_PATH.exists(), f"Missing {BACKEND_ENSEMBLE_PATH}"

        pub_bytes = PUBLIC_ENSEMBLE_PATH.read_bytes()
        bak_bytes = BACKEND_ENSEMBLE_PATH.read_bytes()
        assert hashlib.sha256(pub_bytes).hexdigest() == hashlib.sha256(bak_bytes).hexdigest()
        assert pub_bytes == bak_bytes

    def test_ensemble_artifact_schema_shapes_and_finiteness(self) -> None:
        data = json.loads(PUBLIC_ENSEMBLE_PATH.read_text(encoding="utf-8"))

        required_keys = {
            "version",
            "format",
            "featureDim",
            "classes",
            "scaler",
            "mlp",
            "linear",
            "cnn2d",
            "beeGate",
            "ensembleWeights",
            "temperature",
            "lohoBenchmark",
        }
        assert required_keys.issubset(data.keys())
        assert data["format"] == "beeyield-ensemble-v3"
        assert data["featureDim"] == 13
        assert data["classes"] == ["Healthy", "Queenless", "Swarming", "Stressed"]
        assert float(data["temperature"]) > 0.0

        # Scaler
        assert len(data["scaler"]["mean"]) == 13
        assert len(data["scaler"]["std"]) == 13
        assert _all_finite(data["scaler"]["mean"])
        assert _all_finite(data["scaler"]["std"])
        assert all(float(s) > 0.0 for s in data["scaler"]["std"])

        # MLP (13 -> 32 -> 16 -> 4)
        mlp = data["mlp"]
        assert len(mlp["w1"]) == 32 and all(len(r) == 13 for r in mlp["w1"])
        assert len(mlp["b1"]) == 32
        assert len(mlp["w2"]) == 16 and all(len(r) == 32 for r in mlp["w2"])
        assert len(mlp["b2"]) == 16
        assert len(mlp["w3"]) == 4 and all(len(r) == 16 for r in mlp["w3"])
        assert len(mlp["b3"]) == 4
        assert all(_all_finite(mlp[k]) for k in ("w1", "b1", "w2", "b2", "w3", "b3"))

        # Linear (4 x 13 + 4)
        lin = data["linear"]
        assert len(lin["weights"]) == 4 and all(len(r) == 13 for r in lin["weights"])
        assert len(lin["bias"]) == 4
        assert _all_finite(lin["weights"]) and _all_finite(lin["bias"])

        # 2D CNN schema & tensor parameter counts
        cnn = data["cnn2d"]
        assert cnn["inputShape"] == [1, 32, 32]
        prev_ch = cnn["inputShape"][0]
        for blk in cnn["convBlocks"]:
            assert blk["inChannels"] == prev_ch
            k = int(blk["kernelSize"])
            expected_w = int(blk["outChannels"]) * int(blk["inChannels"]) * k * k
            assert len(blk["weight"]) == expected_w
            assert len(blk["bias"]) == int(blk["outChannels"])
            assert _all_finite(blk["weight"]) and _all_finite(blk["bias"])
            prev_ch = int(blk["outChannels"])
        fc = cnn["fc"]
        assert len(fc["weights"]) == 4 and all(len(r) == prev_ch for r in fc["weights"])
        assert len(fc["bias"]) == 4
        assert _all_finite(fc["weights"]) and _all_finite(fc["bias"])

        # BeeGate schema
        gate = data["beeGate"]
        assert len(gate["scalerMean"]) == 13 and len(gate["scalerStd"]) == 13 and len(gate["weights"]) == 13
        assert _all_finite(gate["scalerMean"]) and _all_finite(gate["scalerStd"]) and _all_finite(gate["weights"])
        assert math.isfinite(float(gate["bias"]))
        assert 0.0 <= float(gate["lohoRocAuc"]) <= 1.0

        # Ensemble weights sum to 1.0
        ew = data["ensembleWeights"]
        assert abs(sum(float(v) for v in ew.values()) - 1.0) < 1e-4

        # LOHO benchmark schema & confusion matrix consistency
        loho = data["lohoBenchmark"]
        cm = loho["confusionMatrix"]
        assert len(cm) == 4 and all(len(row) == 4 for row in cm)
        assert sum(sum(int(c) for c in row) for row in cm) == int(loho["windowCount"])
        assert set(loho["perClassF1"].keys()) == set(data["classes"])

    def test_backend_acoustic_analyzer_quarantine_and_cnn_parity(self) -> None:
        mod_path = REPO_ROOT / "backend" / "app" / "services" / "acoustic_analyzer.py"
        spec = importlib.util.spec_from_file_location("beeyield_acoustic_analyzer_test", mod_path)
        assert spec is not None and spec.loader is not None
        analyzer_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(analyzer_mod)

        _get_checkpoint_quarantine_reason = analyzer_mod._get_checkpoint_quarantine_reason
        _is_bee_gate_trusted = analyzer_mod._is_bee_gate_trusted
        _run_cnn2d_logits = analyzer_mod._run_cnn2d_logits

        data = json.loads(BACKEND_ENSEMBLE_PATH.read_text(encoding="utf-8"))
        edge_meta = acoustic_edge._load_deployed_ensemble_meta()

        # Backend and Vercel edge must agree on quarantine status
        backend_reason = _get_checkpoint_quarantine_reason(data)
        assert (backend_reason is not None) == bool(edge_meta["checkpoint_quarantined"])
        assert (not _is_bee_gate_trusted(data.get("beeGate"))) == bool(edge_meta["bee_gate_quarantined"])

        # Pure-NumPy CNN2D forward pass on valid 32x32 input returns 4 finite logits
        rng = np.random.default_rng(0)
        mel_patch = rng.normal(0.0, 1.0, size=(1, 32, 32)).astype(np.float64)
        logits = _run_cnn2d_logits(data["cnn2d"], mel_patch)
        assert logits.shape == (4,)
        assert np.all(np.isfinite(logits))


class TestHotfixSquadAEdgeAudioGuards:
    def test_gemini_audio_models_use_valid_model_ids(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.delenv("GEMINI_AUDIO_MODEL", raising=False)
        models = acoustic_edge._get_gemini_audio_models()
        assert "gemini-2.5-flash" in models
        assert "gemini-2.5-flash-lite" in models
        assert "gemini-flash-lite-latest" in models
        for model_id in models:
            assert "gemini-3.5" not in model_id
            assert "gemini-3.1" not in model_id

    def test_compute_wav_dsp_metrics_flags_white_noise_and_silence(self) -> None:
        import io
        import wave

        sr = 8000
        dur_s = 2.0
        n = int(sr * dur_s)

        def _encode_wav(samples: np.ndarray) -> bytes:
            pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2")
            buf = io.BytesIO()
            with wave.open(buf, "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm.tobytes())
            return buf.getvalue()

        # Broadband white noise -> high Wiener flatness >= 0.45 and wind_or_noise_suspect=True
        noise = np.random.default_rng(7).normal(0.0, 0.25, size=n)
        dsp_noise = acoustic_edge._compute_wav_dsp_metrics(_encode_wav(noise))
        assert dsp_noise is not None
        assert "spectral_flatness" in dsp_noise
        assert dsp_noise["spectral_flatness"] >= 0.45
        assert dsp_noise["wind_or_noise_suspect"] is True
        # Existing keys preserved
        assert {
            "sample_rate_hz",
            "channels",
            "duration_s",
            "rms_dbfs",
            "dominant_freq_hz",
            "queenless_150_280hz_ratio",
            "piping_300_550hz_ratio",
            "swarm_500_600hz_ratio",
            "agitation_600_2000hz_ratio",
            "dsp_backend",
        }.issubset(dsp_noise.keys())

        # Clean tonal bee buzz -> low flatness and wind_or_noise_suspect=False
        t = np.arange(n, dtype=np.float64) / float(sr)
        buzz = 0.25 * np.sin(2.0 * math.pi * 210.0 * t) + 0.10 * np.sin(2.0 * math.pi * 420.0 * t)
        dsp_buzz = acoustic_edge._compute_wav_dsp_metrics(_encode_wav(buzz))
        assert dsp_buzz is not None
        assert dsp_buzz["spectral_flatness"] < 0.45
        assert dsp_buzz["wind_or_noise_suspect"] is False

        # Silence -> wind_or_noise_suspect=True
        dsp_silent = acoustic_edge._compute_wav_dsp_metrics(_encode_wav(np.zeros(n, dtype=np.float64)))
        assert dsp_silent is not None
        assert dsp_silent["wind_or_noise_suspect"] is True


class TestSquad4V2SwahiliSwarmingLabels:
    def test_swahili_swarming_labels_use_kugawanyika_not_kuhama(self) -> None:
        _en_label, sw_label = acoustic_edge._ACOUSTIC_STATE_LABELS["swarming"]
        assert "Kugawanyika" in sw_label
        assert "kuhama" not in sw_label.lower()

        sw_actions = acoustic_edge._ACOUSTIC_DEFAULT_ACTIONS_SW["swarming"]
        assert len(sw_actions) >= 2
        assert "kugawanyika" in sw_actions[0].lower()
        for line in sw_actions:
            assert "kuhama" not in line.lower()
