"""
Gate 2 Adversarial & Boundary Regression Probes (Shard 2: R3, R4, R5).

Includes regression tests for reproducible bugs uncovered during Gate 2 probing:
  1. R3 concurrency race in `api/_ceba_training_pipeline.py` (`RuntimeError` on
     unsynchronized `_HOURLY_RUNS` / `_CEBA_TRAINING_INDEX` iteration & mutation).
  2. R5 non-atomic `fire` in `api/_swarm_governance.py` (`unit.specialists.pop(idx)`
     before replacement `level` validation leaves swarm with 0 active specialists).
  3. Boundary probes: >168 ring buffer, duplicate runs/records, NaN/Infinity,
     untrusted sources vs `farmer_verified`, empty dataset fallback, cold-start
     Supabase errors, `daily-sync` `AssertionError` resilience, PII-free updates
     & manifests, R5 hire/fire/CORS/404 auth, Vercel cold-import isolation, and
     R4 `index.html` JSON-LD consistency.
"""

from __future__ import annotations

import ast
import concurrent.futures
import json
from pathlib import Path
import re
import subprocess
import sys
from typing import Any, Dict, List
import urllib.request

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import httpx
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._ceba_training_pipeline as pipeline_mod  # noqa: E402
import api._satellite_hourly as sat_mod  # noqa: E402
import api._swarm_governance as gov_mod  # noqa: E402


class _MockHTTPResp:
    def __init__(self, payload: Any, status: int = 200) -> None:
        self._raw = json.dumps(payload).encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "_MockHTTPResp":
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> bool:
        return False


@pytest.fixture(autouse=True)
def _isolate_state(monkeypatch: pytest.MonkeyPatch):
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    sat_mod._CEBA_TRAINING_INDEX.clear()
    sat_mod._CEBA_TRAINED_MODELS.clear()
    sat_mod._USER_SUMMARY_INDEX.clear()
    gov_mod.reset_swarm_governance_state()
    for env_key in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "VITE_SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "CRON_SECRET",
    ):
        monkeypatch.delenv(env_key, raising=False)
    yield
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()
    sat_mod._CEBA_TRAINING_INDEX.clear()
    sat_mod._CEBA_TRAINED_MODELS.clear()
    sat_mod._USER_SUMMARY_INDEX.clear()
    gov_mod.reset_swarm_governance_state()


def _make_r3_client() -> TestClient:
    app = FastAPI()
    sat_mod.register_satellite_hourly_routes(app)
    pipeline_mod.register_ceba_training_pipeline_routes(app)
    return TestClient(app)


def test_r3_ring_buffer_168_bound_and_dedup(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pipeline_mod, "_scan_local_repo_datasets", lambda: ([], 0, 0))
    for i in range(180):
        day = 1 + (i // 24)
        hr = i % 24
        res = pipeline_mod.run_hourly_ceba_training(run_hour=f"2026-12-{day:02d}T{hr:02d}:00:00Z")
        assert res["run_id"] == f"ceba-hourly-202612{day:02d}{hr:02d}"
    assert len(pipeline_mod._HOURLY_RUNS) == 168
    assert next(iter(pipeline_mod._HOURLY_RUNS.keys())) == "ceba-hourly-2026120112"

    # Re-running an existing run_hour overwrites in place without exceeding 168
    pipeline_mod.run_hourly_ceba_training(run_hour="2026-12-01T12:00:00Z")
    assert len(pipeline_mod._HOURLY_RUNS) == 168


def test_r3_concurrent_hourly_runs_and_manifest_thread_safety(monkeypatch: pytest.MonkeyPatch) -> None:
    """
    Regression probe: concurrent calls to `run_hourly_ceba_training` and
    `generate_daily_training_manifest` must not raise `RuntimeError` from
    unsynchronized `_HOURLY_RUNS` / `_CEBA_TRAINING_INDEX` mutation during iteration.
    """
    monkeypatch.setattr(pipeline_mod, "_scan_local_repo_datasets", lambda: ([], 0, 0))
    errors: List[str] = []

    def _worker(idx: int) -> None:
        try:
            day = 1 + (idx // 24)
            hr = idx % 24
            pipeline_mod.run_hourly_ceba_training(
                run_hour=f"2026-12-{day:02d}T{hr:02d}:00:00Z",
                caller_datapoints=[
                    {
                        "user_id": f"u-{idx % 4}",
                        "hive_id": f"H-{idx}",
                        "observed_hour": f"2026-12-{day:02d}T{hr:02d}:00:00Z",
                        "weather": {"temp_c": 25.0},
                        "flight_verdict": "optimal",
                    }
                ],
            )
            if idx % 5 == 0:
                pipeline_mod.generate_daily_training_manifest(f"2026-12-{day:02d}")
        except Exception as exc:
            errors.append(f"{idx}:{type(exc).__name__}:{exc}")

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(_worker, i) for i in range(180)]
        for fut in futs:
            fut.result()

    assert errors == [], f"Concurrency errors in R3 pipeline: {errors[:5]}"


def test_r3_nan_inf_untrusted_empty_fallback_and_pii_isolation(monkeypatch: pytest.MonkeyPatch) -> None:
    client = _make_r3_client()
    monkeypatch.setenv("CRON_SECRET", "probe-cron-secret")

    # HTTP raw JSON with literal NaN must be rejected safely (not 500)
    r_nan = client.post(
        "/api/v1/ceba/training/hourly-run",
        content=(
            '{"run_hour": "2026-12-20T11:00:00Z", "datapoints": '
            '[{"user_id": "u-nan", "hive_id": "H-NAN", "observed_hour": "2026-12-20T11:00:00Z", '
            '"weather": {"temp_c": NaN}}]}'
        ),
        headers={"Authorization": "Bearer probe-cron-secret", "Content-Type": "application/json"},
    )
    assert r_nan.status_code == 200
    assert r_nan.json()["quality_gates"]["non_finite_rejected_count"] >= 1
    assert "u-nan:H-NAN:2026-12-20T11:00:00Z" not in sat_mod._CEBA_TRAINING_INDEX

    # Empty dataset fallback
    monkeypatch.setattr(pipeline_mod, "_scan_local_repo_datasets", lambda: ([], 0, 0))
    pipeline_mod._HOURLY_RUNS.clear()
    empty_run = pipeline_mod.run_hourly_ceba_training(
        run_hour="2026-12-20T10:00:00Z",
        caller_datasets=[],
        caller_datapoints=[],
    )
    assert empty_run["records_trained"] == 0
    assert empty_run["status"] == "completed_local_fallback"

    # PII isolation across /updates and Supabase manifest upsert payloads
    captured_upserts: List[Any] = []
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "sb-service-key")

    def _capture_urlopen(req: urllib.request.Request, timeout: float = 5.0) -> _MockHTTPResp:
        if req.get_method() == "POST" and req.data:
            captured_upserts.append((req.full_url, json.loads(req.data.decode("utf-8"))))
            return _MockHTTPResp({}, status=201)
        return _MockHTTPResp([])

    async def _fake_user(_request: Request):
        return {"id": "caller-1", "email": "caller1@beeyield.com"}, None

    monkeypatch.setattr(urllib.request, "urlopen", _capture_urlopen)
    monkeypatch.setattr(pipeline_mod, "_require_beeyield_user_proxy", _fake_user)

    pipeline_mod.run_hourly_ceba_training(
        run_hour="2026-12-20T12:00:00Z",
        caller_datapoints=[
            {
                "user_id": "pii-user-123",
                "email": "leak@example.com",
                "phone": "+254712345678",
                "gps": {"lat": -2.4167, "lon": 37.9667},
                "latitude": -2.4167,
                "longitude": 37.9667,
                "hive_id": "H-PII",
                "observed_hour": "2026-12-20T12:00:00Z",
                "flight_verdict": "optimal",
            }
        ],
        caller_datasets=[
            {
                "dataset_id": "pii_ds",
                "name": "PII Filter Test",
                "records": [
                    {
                        "id": "r1",
                        "email": "rec-leak@example.com",
                        "user_id": "rec-uid-999",
                        "phone": "+254799999999",
                        "gps": "-2.4167, 37.9667",
                        "verification_status": "farmer_verified",
                        "label": "healthy",
                    },
                    {
                        "id": "r2",
                        "source": "ceba_chat",
                        "verification_status": "pending",
                        "label": "healthy",
                    },
                    {
                        "id": "r3",
                        "source": "llm_auto",
                        "verification_status": "unsure",
                        "label": "unsure",
                    },
                ],
            }
        ],
    )
    pipeline_mod.generate_daily_training_manifest("2026-12-20")
    r_upd = client.get("/api/v1/ceba/training/updates?date=2026-12-20")
    assert r_upd.status_code == 200
    upd_txt = r_upd.text
    upsert_txt = json.dumps(captured_upserts)
    for token in (
        "pii-user-123",
        "leak@example.com",
        "+254712345678",
        "-2.4167",
        "37.9667",
        "rec-leak@example.com",
        "rec-uid-999",
        "+254799999999",
        "caller1@beeyield.com",
    ):
        assert token not in upd_txt
        assert token not in upsert_txt


def test_r3_cold_start_network_error_and_daily_sync_assertion_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = _make_r3_client()
    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "sb-key")
    monkeypatch.setenv("CRON_SECRET", "cron-probe")

    async def _fake_user(_request: Request):
        return {"id": "caller-1", "email": "caller1@beeyield.com"}, None

    monkeypatch.setattr(pipeline_mod, "_require_beeyield_user_proxy", _fake_user)

    def _net_err(_req: urllib.request.Request, timeout: float = 5.0):
        raise OSError("Simulated network outage")

    monkeypatch.setattr(urllib.request, "urlopen", _net_err)
    assert pipeline_mod._fetch_persisted_hourly_runs("2026-12-20") == []
    r_upd = client.get("/api/v1/ceba/training/updates?date=2026-12-20")
    assert r_upd.status_code == 200
    assert r_upd.json()["status"] == "ok"

    # daily-sync when urllib.request.urlopen raises AssertionError on unexpected URLs
    pipeline_mod._HOURLY_RUNS.clear()
    pipeline_mod._DAILY_MANIFESTS.clear()

    def _strict_urlopen(req: urllib.request.Request, timeout: float = 10.0) -> _MockHTTPResp:
        url = req.full_url
        if "rest/v1/apiaries" in url:
            return _MockHTTPResp([{"id": "ap-1", "user_id": "u-1", "name": "Test Apiary", "latitude": -2.4, "longitude": 37.9}])
        if "rest/v1/hives" in url:
            return _MockHTTPResp([{"id": "h-1", "apiary_id": "ap-1", "user_id": "u-1", "name": "H1"}])
        if "rest/v1/profiles" in url:
            return _MockHTTPResp([{"id": "u-1", "email": "u1@example.com"}])
        if "api.open-meteo.com" in url:
            return _MockHTTPResp(
                {
                    "hourly": {
                        "time": ["2026-12-20T08:00"],
                        "temperature_2m": [25.0],
                        "wind_speed_10m": [5.0],
                        "precipitation": [0.0],
                        "et0_fao_evapotranspiration": [1.0],
                        "soil_moisture_3_to_9cm": [0.2],
                        "is_day": [1],
                    }
                }
            )
        if "rest/v1/user_hourly_hive_datapoints" in url and req.get_method() == "POST":
            return _MockHTTPResp({}, status=201)
        if "rest/v1/user_daily_reports" in url and req.get_method() == "POST":
            return _MockHTTPResp({}, status=201)
        raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(urllib.request, "urlopen", _strict_urlopen)
    monkeypatch.setattr(
        sat_mod,
        "_fetch_cdse_sentinel2_stats",
        lambda _lat, _lon: {"satellite_status": "awaiting_cdse_credentials"},
    )
    r_sync = client.post("/api/v1/ceba/training/daily-sync", headers={"Authorization": "Bearer cron-probe"})
    assert r_sync.status_code == 200
    assert r_sync.json()["daily_manifest_id"] is not None


def test_r5_fire_last_specialist_with_invalid_replacement_level_must_be_atomic() -> None:
    """
    Regression probe: firing the last active specialist with `replacement_title`
    and an invalid replacement `level` (e.g. 'intern') must fail cleanly with
    `ValueError` WITHOUT popping the specialist and leaving 0 active specialists.
    """
    gov_mod.execute_supervisor_action(
        "fire",
        target_swarm_id="swarm-r5-governance",
        role_id="r5-gov-test-mid",
    )
    assert gov_mod.validate_swarm_invariants()["valid"] is True

    with pytest.raises(ValueError, match="'mid' or 'senior'"):
        gov_mod.execute_supervisor_action(
            "fire",
            target_swarm_id="swarm-r5-governance",
            role_id="r5-dist-sys-sr",
            replacement_title="Invalid Replacement",
            level="intern",
        )

    inv_after = gov_mod.validate_swarm_invariants()
    assert inv_after["valid"] is True, f"Failed fire corrupted swarm invariants: {inv_after['violations']}"


def test_r5_governance_boundary_probes_cors_and_non_admin_404(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Duplicate specialist ID & unknown swarm ID
    with pytest.raises(ValueError, match="already exists"):
        gov_mod.execute_supervisor_action(
            "hire",
            target_swarm_id="swarm-r1-models",
            role_id="r1-bioacoustics-sr",
            role_title="Duplicate",
            level="senior",
        )
    with pytest.raises(ValueError, match="Unknown or missing target_swarm_id"):
        gov_mod.execute_supervisor_action(
            "hire",
            target_swarm_id="swarm-does-not-exist",
            role_id="x-1",
            role_title="Unknown",
            level="mid",
        )

    # Fire then re-hire same specialist role_id
    f_res = gov_mod.execute_supervisor_action(
        "fire",
        target_swarm_id="swarm-r5-governance",
        role_id="r5-gov-test-mid",
    )
    assert f_res["ok"] is True
    h_res = gov_mod.execute_supervisor_action(
        "hire",
        target_swarm_id="swarm-r5-governance",
        role_id="r5-gov-test-mid",
        role_title="Mid-Level Governance & API Test Engineer",
        level="mid",
    )
    assert h_res["ok"] is True
    assert h_res["invariants"]["valid"] is True

    # Non-admin JWT on POST /api/v1/swarms/governance/action returns 404
    app = FastAPI()
    gov_mod.register_swarm_governance_routes(app)
    client = TestClient(app)

    opt_ok = client.options("/api/v1/swarms/governance/action", headers={"Origin": "https://www.beeyield.com"})
    assert opt_ok.status_code == 200
    assert opt_ok.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    opt_bad = client.options("/api/v1/swarms/governance/action", headers={"Origin": "https://evil.example"})
    assert opt_bad.status_code == 200
    assert opt_bad.headers.get("access-control-allow-origin") == "https://www.beeyield.com"

    assert client.post("/api/v1/swarms/governance/action", json={"action": "report"}).status_code == 404

    monkeypatch.setenv("SUPABASE_URL_BEEYIELD", "https://beeyield.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD", "sb-service-key")

    class _NonAdminAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "_NonAdminAsyncClient":
            return self

        async def __aexit__(self, *_args: Any) -> bool:
            return False

        async def get(self, url: str, **_kwargs: Any) -> httpx.Response:
            if "/auth/v1/user" in url:
                return httpx.Response(
                    200,
                    json={
                        "id": "user-nonadmin",
                        "email": "farmer@beeyield.com",
                        "email_confirmed_at": "2026-12-20T00:00:00Z",
                    },
                )
            if "/rest/v1/profiles" in url:
                return httpx.Response(200, json=[{"role": "farmer"}])
            return httpx.Response(404, json={})

    monkeypatch.setattr(httpx, "AsyncClient", _NonAdminAsyncClient)
    r_non_admin = client.post(
        "/api/v1/swarms/governance/action",
        json={"action": "report"},
        headers={"Authorization": "Bearer non-admin-jwt", "Origin": "https://www.beeyield.com"},
    )
    assert r_non_admin.status_code == 404


def test_vercel_cold_import_isolation_and_r4_index_json_ld() -> None:
    # AST check on index.py and R3/R5 modules
    for rel in ("api/_ceba_training_pipeline.py", "api/_swarm_governance.py", "api/index.py"):
        tree = ast.parse((REPO_ROOT / rel).read_text(encoding="utf-8"))
        top = set()
        for node in tree.body:
            if isinstance(node, ast.Import):
                for alias in node.names:
                    top.add(alias.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom) and node.module:
                top.add(node.module.split(".")[0])
        assert not (top & {"backend", "torch", "cv2", "scipy", "librosa"})

    # Simulate Vercel `.vercelignore` excluding `/backend` in a fresh subprocess
    # so prior multi-file pytest imports in sys.modules cannot taint the check.
    probe_code = (
        "import importlib.abc, json, sys\n"
        f"sys.path.insert(0, {str(REPO_ROOT)!r})\n"
        "class _Blocker(importlib.abc.MetaPathFinder):\n"
        "    def find_spec(self, fullname, path, target=None):\n"
        "        if fullname == 'app' or fullname.startswith('app.') or fullname == 'backend' or fullname.startswith('backend.'):\n"
        "            raise ImportError(f'Excluded by .vercelignore: {fullname}')\n"
        "        return None\n"
        "sys.meta_path.insert(0, _Blocker())\n"
        "import api.index\n"
        "bad = [m for m in ('torch', 'cv2', 'scipy', 'librosa', 'backend', 'app') if any(k == m or k.startswith(m + '.') for k in sys.modules)]\n"
        "print(json.dumps({'bad': bad, 'has_app': hasattr(api.index, 'app')}))\n"
    )
    proc = subprocess.run(
        [sys.executable, "-B", "-c", probe_code],
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    last_line = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()][-1]
    result = json.loads(last_line)
    assert result["has_app"] is True
    assert result["bad"] == [], f"Vercel cold import pulled forbidden modules: {result['bad']}"

    # R4 index.html JSON-LD consistency
    html = (REPO_ROOT / "index.html").read_text(encoding="utf-8")
    blocks = re.findall(
        r'<script\s+type="application/ld\+json"[^>]*>(.*?)</script>',
        html,
        flags=re.DOTALL | re.IGNORECASE,
    )
    assert len(blocks) >= 1
    parsed = [json.loads(b) for b in blocks]
    org = next(b for b in parsed if b.get("@type") == "Organization")
    timothy = next(f for f in org["founders"] if f.get("name") == "Timothy Nduva")
    assert "Chief AI Officer" in timothy["jobTitle"] and "CEO" in timothy["jobTitle"]
    expected_mandate = (
        "lead the company's AI work, building Biological Intelligence: models that turn "
        "sensor, acoustic and satellite data into actionable insights for beekeepers, "
        "growers, and researchers worldwide."
    )
    assert expected_mandate in timothy["description"]
