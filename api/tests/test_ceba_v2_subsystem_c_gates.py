"""
CEBA AI v2 Subsystem C Black-Box Acceptance Tests (Vercel / API Bundle):
  - `api/requirements.txt` strict pure-stdlib/lightweight dependency cap
  - `vercel.json` `/whatsapp/webhook` rewrites placed before SPA catch-all
  - Meta Graph API `v27.0` unification across `api/_whatsapp_ceba.py` & `backend/`
  - SSRF host allowlist & `follow_redirects=False` on `_fetch_meta_media_base64`
  - `api/_ceba_jsonlogic.py` `max_eval_steps=512` & `max_array_len=100` DoS guards
  - `api/_ceba_recipes.py`: `validate_jsonlogic()` on create/update,
    `'sent_via_template'` in daily-cap/dedup, JsonLogic across all 9 triggers,
    and canonical 6-template utility registry alignment
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any, Dict, List

import httpx
import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import api._ceba_jsonlogic as jl_mod  # noqa: E402
import api._ceba_recipes as rec_mod  # noqa: E402
import api._ceba_watchdog as wd_mod  # noqa: E402
import api._whatsapp_ceba as wa_ceba_mod  # noqa: E402


@pytest.fixture(autouse=True)
def _clean_mem(monkeypatch: pytest.MonkeyPatch):
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    wd_mod._MEM_EXTENSION_OFFICERS.clear()
    wd_mod._MEM_SWARM_GROUND_TRUTH_EVENTS.clear()
    for var in (
        "SUPABASE_URL",
        "SUPABASE_URL_BEEYIELD",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_ROLE_KEY_BEEYIELD",
        "WHATSAPP_API_VERSION",
    ):
        monkeypatch.delenv(var, raising=False)
    yield
    rec_mod._MEM_AUTOMATIONS_BY_USER.clear()
    rec_mod._MEM_PROACTIVE_RUNS.clear()
    wd_mod._MEM_EXTENSION_OFFICERS.clear()
    wd_mod._MEM_SWARM_GROUND_TRUTH_EVENTS.clear()


def test_api_requirements_strict_bundle_cap() -> None:
    req_lines = [
        ln.strip().lower()
        for ln in (REPO_ROOT / "api" / "requirements.txt").read_text(encoding="utf-8").splitlines()
        if ln.strip() and not ln.strip().startswith("#")
    ]
    pkg_names = {
        ln.split(">=")[0].split("==")[0].split("<")[0].split("[")[0].strip()
        for ln in req_lines
    }
    assert pkg_names == {"fastapi", "httpx", "pydantic", "python-dotenv"}


def test_vercel_json_rewrites_whatsapp_webhook_before_spa_catchall() -> None:
    cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    rewrites: List[Dict[str, Any]] = cfg.get("rewrites") or []
    sources = [r.get("source") for r in rewrites]
    assert "/whatsapp/webhook" in sources
    assert "/whatsapp/webhook/:path*" in sources

    idx_exact = sources.index("/whatsapp/webhook")
    idx_sub = sources.index("/whatsapp/webhook/:path*")
    assert rewrites[idx_exact]["destination"] == "/api/index.py"
    assert rewrites[idx_sub]["destination"] == "/api/index.py"

    catch_all_idx = next(
        i for i, r in enumerate(rewrites) if r.get("destination") == "/app.html" and "((?!" in str(r.get("source"))
    )
    assert idx_exact < catch_all_idx
    assert idx_sub < catch_all_idx


@pytest.mark.asyncio
async def test_meta_v27_default_and_ssrf_guard_in_whatsapp_ceba(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "test_meta_tok")
    captured_urls: List[str] = []
    follow_redirects_flags: List[bool] = []

    class _MockAsyncClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            if "follow_redirects" in kwargs:
                follow_redirects_flags.append(bool(kwargs["follow_redirects"]))

        async def __aenter__(self) -> "_MockAsyncClient":
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        async def get(self, url: str, **kwargs: Any) -> httpx.Response:
            captured_urls.append(url)
            follow_redirects_flags.append(bool(kwargs.get("follow_redirects", True)))
            if "graph.facebook.com" in url:
                return httpx.Response(
                    200,
                    json={"url": "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1"},
                )
            return httpx.Response(200, content=b"FAKEJPEG", headers={"content-type": "image/jpeg"})

    monkeypatch.setattr(httpx, "AsyncClient", _MockAsyncClient)
    b64_data, mime = await wa_ceba_mod._fetch_meta_media_base64("media_123")
    assert b64_data is not None
    assert mime == "image/jpeg"
    assert any("https://graph.facebook.com/v27.0/media_123" in u for u in captured_urls)
    assert len(follow_redirects_flags) >= 2
    assert all(flag is False for flag in follow_redirects_flags)

    # SSRF: Evil / metadata redirect target MUST be rejected
    class _SsrfAsyncClient(_MockAsyncClient):
        async def get(self, url: str, **_kwargs: Any) -> httpx.Response:
            if "graph.facebook.com" in url:
                return httpx.Response(200, json={"url": "http://169.254.169.254/latest/meta-data"})
            raise AssertionError("SSRF URL should never be fetched")

    monkeypatch.setattr(httpx, "AsyncClient", _SsrfAsyncClient)
    b64_bad, _ = await wa_ceba_mod._fetch_meta_media_base64("media_ssrf")
    assert b64_bad is None


def test_jsonlogic_dos_guards_max_eval_steps_512_and_max_array_len_100() -> None:
    # 1. Array length > 100 rejected by validate_jsonlogic and evaluate_jsonlogic
    oversized_in = {"in": [{"var": "pathology"}, [f"cls_{i}" for i in range(101)]]}
    ok_arr, err_arr = jl_mod.validate_jsonlogic(oversized_in)
    assert ok_arr is False
    assert err_arr is not None and "100" in err_arr

    with pytest.raises(ValueError, match="max_array_len"):
        jl_mod.evaluate_jsonlogic(
            {"in": [{"var": "pathology"}, {"var": "big_list"}]},
            {"pathology": "x", "big_list": list(range(101))},
            max_array_len=100,
        )

    # 2. Eval steps > 512 fails closed in evaluate_jsonlogic (small static AST, large runtime loop)
    expr: Dict[str, Any] = {
        "some": [
            {"var": "items"},
            {
                "and": [
                    {">": [{"var": ""}, -1]},
                    {"<": [{"var": ""}, 0]},
                    {"==": [{"var": ""}, 999]},
                ]
            },
        ]
    }
    with pytest.raises(ValueError, match="max_eval_steps"):
        jl_mod.evaluate_jsonlogic(expr, {"items": list(range(100))}, max_eval_steps=512)


@pytest.mark.asyncio
async def test_recipes_validate_jsonlogic_on_create_update_and_sent_via_template_cap() -> None:
    uid = "00000000-0000-4000-8000-00000000aa01"

    # 1. Invalid JsonLogic rejected on create_recipe and update_recipe
    with pytest.raises(ValueError):
        await rec_mod.create_recipe(
            uid,
            {
                "name": "Unsafe Rule",
                "trigger_type": "webhook_event",
                "condition_json": {"jsonlogic": {"eval": ["1+1"]}},
            },
        )

    created = await rec_mod.create_recipe(
        uid,
        {
            "name": "Safe Rule",
            "trigger_type": "webhook_event",
            "condition_json": {"jsonlogic": {">": [{"var": "varroa_mites_per_100"}, 3]}},
        },
    )
    with pytest.raises(ValueError):
        await rec_mod.update_recipe(
            uid,
            created["id"],
            {"condition_json": {"jsonlogic": {"and": [True] * 101}}},
        )

    # 2. Daily-cap & dedup include 'sent_via_template'
    now = datetime(2026, 12, 19, 10, 0, 0, tzinfo=timezone.utc)
    day_start = datetime(2026, 12, 19, 0, 0, 0, tzinfo=timezone.utc)
    day_end = datetime(2026, 12, 20, 0, 0, 0, tzinfo=timezone.utc)

    await rec_mod._record_proactive_run(
        user_id=uid,
        automation_id=created["id"],
        run_kind="media_diagnostic",
        dedupe_key="tpl-dedupe-1",
        channel="whatsapp",
        status="sent_via_template",
        summary="Template sent",
        created_at_iso=now.isoformat(),
    )
    assert await rec_mod._has_proactive_dedupe(uid, "tpl-dedupe-1") is True
    assert await rec_mod._count_daily_proactive_dispatches(uid, day_start, day_end) == 1


@pytest.mark.parametrize(
    ("trigger_type", "ctx", "rule"),
    [
        ("schedule", {"apiaries": [{"name": "Kibwezi"}], "hives": [{"id": "h1"}], "eventPayload": {"ready": True}}, {"==": [{"var": "ready"}, True]}),
        ("weather_threshold", {"weatherByApiary": {"a1": {"outsideTemp": 39.0, "apiaryName": "Kibwezi"}}}, {">=": [{"var": "temp_c"}, 38.0]}),
        ("hourly_datapoint", {"hourlySummary": {"hourlyPointsCount": 3, "latestNdviForage1500m": 0.25}}, {"<": [{"var": "ndvi"}, 0.3]}),
        ("forage_dearth", {"hourlySummary": {"latestNdviForage1500m": 0.22, "forageDearthRisk": "high"}}, {"<": [{"var": "ndvi"}, 0.3]}),
        ("task_due", {"tasks": [{"title": "Check brood", "due_date": "2026-12-19"}]}, {">=": [{"var": "due_tasks_count"}, 1]}),
        ("webhook_event", {"eventPayload": {"event_type": "swarm", "p_swarm": 0.9}}, {">=": [{"var": "p_swarm"}, 0.85]}),
        ("media_diagnostic", {"eventPayload": {"modality": "multimodal", "pathology": "varroa_mite", "varroa_mites_per_100": 4.0}}, {">=": [{"var": "varroa_mites_per_100"}, 3.0]}),
        ("vision_pathology", {"eventPayload": {"modality": "framesense_vision", "pathology": "chalkbrood_mummy", "confidence": 0.9}}, {"==": [{"var": "pathology"}, "chalkbrood_mummy"]}),
        ("acoustic_anomaly", {"eventPayload": {"modality": "edgesound_audio", "anomaly": "queen_tooting", "confidence": 0.88}}, {"==": [{"var": "anomaly"}, "queen_tooting"]}),
    ],
)
def test_jsonlogic_evaluated_across_all_9_trigger_types(
    trigger_type: str,
    ctx: Dict[str, Any],
    rule: Dict[str, Any],
) -> None:
    recipe = {
        "name": f"Test {trigger_type}",
        "trigger_type": trigger_type,
        "schedule_hour": 6,
        "condition_json": {"jsonlogic": rule},
        "action_payload": {"language": "en"},
    }
    now = datetime(2026, 12, 19, 10, 0, 0, tzinfo=timezone.utc)
    matched, reason, _msg = rec_mod.evaluate_recipe_against_context(recipe, ctx, now_utc=now, force_schedule=True)
    assert matched is True, f"Expected trigger_type={trigger_type} to evaluate JsonLogic, got {reason}"


def test_canonical_6_utility_templates_unified_across_api_and_backend() -> None:
    canonical_6 = {
        "ceba_hive_critical_alert",
        "ceba_daily_apiary_brief",
        "ceba_inspection_reminder",
        "ceba_harvest_ready",
        "ceba_sensor_offline_warning",
        "ceba_media_diagnostic_alert",
    }
    assert canonical_6 <= set(rec_mod.WHATSAPP_UTILITY_TEMPLATES.keys())
    assert rec_mod.resolve_utility_template_name("harvest_readiness") == "ceba_harvest_ready"
    assert rec_mod.resolve_utility_template_name("sensor_offline_warning") == "ceba_sensor_offline_warning"

    from backend.app.services.whatsapp_templates import CEBA_UTILITY_TEMPLATES

    assert canonical_6 <= set(CEBA_UTILITY_TEMPLATES.keys())
    for name in canonical_6:
        lang_map = CEBA_UTILITY_TEMPLATES[name]
        assert "en" in lang_map and "sw" in lang_map
        for lang in ("en", "sw"):
            tpl = lang_map[lang]
            assert tpl.category == "UTILITY"
            assert "!" not in tpl.body
            assert len(tpl.buttons) == 3


@pytest.mark.asyncio
async def test_update_recipe_jsonlogic_json_overrides_stale_condition_rule() -> None:
    uid = "00000000-0000-4000-8000-00000000bb01"
    created = await rec_mod.create_recipe(
        uid,
        {
            "name": "Override Test",
            "trigger_type": "webhook_event",
            "condition_json": {"jsonlogic": {">=": [{"var": "varroa_mites_per_100"}, 10]}},
        },
    )
    new_rule = {"<": [{"var": "varroa_mites_per_100"}, 5]}
    updated = await rec_mod.update_recipe(uid, created["id"], {"jsonlogic_json": new_rule})
    assert updated["jsonlogic_json"] == new_rule
    assert updated["condition_json"]["jsonlogic"] == new_rule

    now = datetime(2026, 12, 19, 10, 0, 0, tzinfo=timezone.utc)
    ctx = {"eventPayload": {"varroa_mites_per_100": 2.0}}
    matched, reason, _msg = rec_mod.evaluate_recipe_against_context(
        updated, ctx, now_utc=now, force_schedule=True
    )
    assert matched is True, f"Expected overridden jsonlogic_json rule to match, got {reason}"


@pytest.mark.asyncio
async def test_shadow_mode_unassigned_no_county_event_fails_closed_in_watchdog() -> None:
    await wd_mod.register_extension_officer_assignment(
        full_name="Grace Mwangi",
        county="Makueni",
        whatsapp_e164="+254722222222",
        active=True,
    )
    eid = "00000000-0000-4000-8000-00000000ee01"
    wd_mod._MEM_SWARM_GROUND_TRUTH_EVENTS[eid] = {
        "id": eid,
        "farmer_id": "00000000-0000-4000-8000-00000000ff01",
        "hive_id": "KBZ-NOCOUNTY",
        "event_type": "SWARM_REPRODUCTIVE",
        "officer_assignment_id": None,
        "evidence_json": {},
        "status": "pending_officer_review",
    }
    res = await wd_mod.handle_shadow_mode_officer_callback("+254722222222", f"SHADOW_APPROVE:{eid}")
    assert res["ok"] is False
    assert res["authorized"] is False
