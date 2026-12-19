"""
Black-box acceptance & integration tests for the JsonLogic CEBA Recipes Engine,
CloudNativePG DDL/ORM, CebaRecipesRepository, and ProactiveWorker wiring (R2).

Runs completely offline using in-memory repositories and test doubles.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from typing import Any, Dict, List
import uuid

import pytest

from app.db.models.ceba_recipes import CebaRecipe, CebaRecipeTrigger
from app.fusion.multimodal_fusion import (
    ForageSeason,
    FrameSenseSnapshot,
    PlipTelemetryWindow,
)
from app.repositories.ceba_recipes_repository import CebaRecipesRepository
from app.repositories.whatsapp_v27_repository import WhatsAppV27Repository
from app.services.ceba_recipes_engine import (
    ALLOWED_OPS,
    ALLOWED_VARIABLES,
    COOP_RECIPE_PACKS,
    MAX_AST_DEPTH,
    RecipeAlert,
    assert_valid_recipe_ast,
    build_telemetry_context_from_fusion,
    compile_simple_recipe,
    evaluate_farmer_recipes,
    evaluate_recipe_ast,
    validate_recipe_ast,
)
from app.services.proactive_worker import ProactiveWorker

REPO_ROOT = Path(__file__).resolve().parents[2]
SQL_MIGRATION_PATH = REPO_ROOT / "backend" / "migrations" / "007_ceba_recipes_cnpg.sql"


class StubWhatsAppClient:
    """Offline test double for WhatsAppClient with configurable failure mode."""

    def __init__(self, *, fail_next: bool = False) -> None:
        self.fail_next = fail_next
        self.sent: List[Dict[str, Any]] = []

    async def send_text(self, to_wa_id: str, body: str, **kwargs: Any) -> Dict[str, Any]:
        if self.fail_next:
            self.fail_next = False
            return {"ok": False, "error": "simulated_send_failure"}
        self.sent.append({"kind": "text", "to": to_wa_id, "body": body, **kwargs})
        return {"ok": True, "sent": True, "message_id": f"wamid.{len(self.sent)}"}

    async def send_interactive_buttons(
        self, to_wa_id: str, body_text: str, buttons: Any, **kwargs: Any
    ) -> Dict[str, Any]:
        if self.fail_next:
            self.fail_next = False
            return {"ok": False, "error": "simulated_send_failure"}
        self.sent.append(
            {
                "kind": "interactive_buttons",
                "to": to_wa_id,
                "body": body_text,
                "buttons": list(buttons),
                **kwargs,
            }
        )
        return {"ok": True, "sent": True, "message_id": f"wamid.{len(self.sent)}"}

    async def send_utility_template(
        self,
        to_wa_id: str,
        template_name: str,
        language_code: str = "en",
        body_params: Any = (),
        quick_reply_payloads: Any = None,
    ) -> Dict[str, Any]:
        if self.fail_next:
            self.fail_next = False
            return {"ok": False, "error": "simulated_send_failure"}
        self.sent.append(
            {
                "kind": "utility_template",
                "to": to_wa_id,
                "template_name": template_name,
                "language_code": language_code,
                "body_params": list(body_params),
                "quick_reply_payloads": quick_reply_payloads,
            }
        )
        return {"ok": True, "sent": True, "message_id": f"wamid.{len(self.sent)}"}


async def _async_val(val: Any) -> Any:
    return val


# ------------------------------------------------------------------------------
# 1. SQL DDL Static Contract & ORM Alignment
# ------------------------------------------------------------------------------


def test_cnpg_recipes_sql_ddl_and_orm_contract() -> None:
    assert SQL_MIGRATION_PATH.exists(), f"Missing SQL migration: {SQL_MIGRATION_PATH}"
    sql = SQL_MIGRATION_PATH.read_text(encoding="utf-8")
    # Strip SQL comments before checking DDL statements
    sql_no_comments = re.sub(r"/\*.*?\*/", "", sql, flags=re.DOTALL)
    sql_no_comments = re.sub(r"--[^\r\n]*", "", sql_no_comments)
    low = sql_no_comments.lower()

    # Pure CNPG Postgres 16.4: no Supabase-only schemas/tables
    assert "auth.users" not in low
    assert "private." not in low

    # Parentheses balanced across DDL
    assert sql_no_comments.count("(") == sql_no_comments.count(")")

    # Tables & PK/FK
    assert re.search(r"create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?ceba_recipes\b", low)
    assert re.search(r"create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?ceba_recipe_triggers\b", low)
    assert re.search(r"references\s+(?:public\.)?ceba_recipes\s*\(\s*id\s*\)\s+on\s+delete\s+cascade", low)

    # Updated-at trigger function & trigger
    assert "ceba_recipes_set_updated_at" in low
    assert "trg_ceba_recipes_updated_at" in low
    assert re.search(r"before\s+update\s+on\s+(?:public\.)?ceba_recipes", low)

    # Required check constraints
    for token in (
        "fusion_telemetry",
        "webhook_event",
        "weather_threshold",
        "forage_dearth",
        "spray_schedule",
        "iot_telemetry",
        "cooldown_minutes >= 0",
        "suppressed_cooldown",
        "deferred_quiet_hours",
        "routed_shadow_mode",
        "no_verified_session",
        "tenant_mismatch",
        "send_failed",
    ):
        assert token in low, f"Expected DDL token {token!r} missing"

    for sev in ("'critical'", "'high'", "'advisory'", "'medium'", "'low'"):
        assert sev in low

    # Required indexes
    for idx_name in (
        "idx_ceba_recipes_farmer_enabled",
        "idx_ceba_recipes_pack_code",
        "idx_ceba_recipes_hive_id",
        "idx_ceba_recipe_triggers_recipe_hive_time",
        "idx_ceba_recipe_triggers_farmer_hive_time",
    ):
        assert idx_name in low, f"Missing index {idx_name}"

    # SQLAlchemy ORM alignment
    assert CebaRecipe.__tablename__ == "ceba_recipes"
    assert CebaRecipeTrigger.__tablename__ == "ceba_recipe_triggers"
    recipe_cols = set(CebaRecipe.__table__.columns.keys())
    trigger_cols = set(CebaRecipeTrigger.__table__.columns.keys())
    assert {
        "id",
        "farmer_id",
        "user_id",
        "hive_id",
        "slug",
        "name",
        "pack_code",
        "trigger_type",
        "rule_ast",
        "natural_language_rule",
        "severity",
        "action_type",
        "action_template_en",
        "action_template_sw",
        "cooldown_minutes",
        "enabled",
        "created_at",
        "updated_at",
    } <= recipe_cols
    assert {
        "id",
        "recipe_id",
        "farmer_id",
        "hive_id",
        "severity",
        "telemetry_snapshot",
        "alert_payload",
        "dispatched",
        "dispatch_status",
        "triggered_at",
        "cooldown_until",
    } <= trigger_cols


# ------------------------------------------------------------------------------
# 2. Safe JsonLogic AST Validation & Null-Safe Evaluation
# ------------------------------------------------------------------------------


def test_ast_validation_whitelist_and_depth_bounds() -> None:
    assert MAX_AST_DEPTH == 6
    assert {"var", "and", "or", "!", "!!", "==", "!=", ">", ">=", "<", "<=", "in", "missing", "if"} <= ALLOWED_OPS
    assert {"brood_temp_c", "soil_moisture_pct", "spray_window_active", "p_swarm_reproductive"} <= ALLOWED_VARIABLES

    # Exact operator nesting depth == 6 passes:
    # 1:and -> 2:or -> 3:! -> 4:and -> 5:>= -> 6:var
    depth_6_ast = {
        "and": [
            {
                "or": [
                    {
                        "!": [
                            {
                                "and": [
                                    {">=": [{"var": "brood_temp_c"}, 30.0]},
                                    True,
                                ]
                            }
                        ]
                    }
                ]
            }
        ]
    }
    ok, err = validate_recipe_ast(depth_6_ast)
    assert ok is True and err is None

    # Operator depth == 7 fails
    depth_7_ast = {"!!": [depth_6_ast]}
    ok7, err7 = validate_recipe_ast(depth_7_ast)
    assert ok7 is False and err7 is not None
    with pytest.raises(ValueError):
        assert_valid_recipe_ast(depth_7_ast)

    # Unknown operator rejected
    ok_bad_op, _ = validate_recipe_ast({"__import__": ["os"]})
    assert ok_bad_op is False

    # Unknown variable rejected in var & missing
    ok_bad_var, _ = validate_recipe_ast({">": [{"var": "password_hash"}, 1]})
    assert ok_bad_var is False
    ok_bad_missing, _ = validate_recipe_ast({"missing": ["secret_token"]})
    assert ok_bad_missing is False

    # Non-finite numbers rejected
    for bad_num in (float("nan"), float("inf"), float("-inf")):
        ok_nan, _ = validate_recipe_ast({">": [{"var": "brood_temp_c"}, bad_num]})
        assert ok_nan is False

    # Multi-key dict & empty dict rejected
    assert validate_recipe_ast({})[0] is False
    assert validate_recipe_ast({"==": [1, 1], "and": [True]})[0] is False

    # Valid "var" [path, default], "missing", "if", and chained comparison
    complex_valid = {
        "if": [
            {"missing": "soil_moisture_pct"},
            False,
            {
                "and": [
                    {"<": [10.0, {"var": ["soil_moisture_pct", 25.0]}, 50.0]},
                    {"==": [{"var": ["spray_window_active", False]}, False]},
                ]
            },
        ]
    }
    assert validate_recipe_ast(complex_valid) == (True, None)


def test_null_safe_comparisons_and_arithmetic() -> None:
    # Missing / None operands in <, <=, >, >= return False without TypeError
    for op in ("<", "<=", ">", ">="):
        assert evaluate_recipe_ast({op: [{"var": "brood_temp_c"}, 35.0]}, {}) is False
        assert evaluate_recipe_ast({op: [35.0, {"var": "brood_temp_c"}]}, {"brood_temp_c": None}) is False
        assert evaluate_recipe_ast({op: [{"var": "brood_temp_c"}, {"var": "ambient_temp_c"}]}, {}) is False
        assert evaluate_recipe_ast({op: [{"var": "spray_window_active"}, 1]}, {"spray_window_active": True}) is False

    # Equality / inequality with None
    assert evaluate_recipe_ast({"==": [{"var": "brood_temp_c"}, None]}, {}) is True
    assert evaluate_recipe_ast({"==": [{"var": "brood_temp_c"}, 34.0]}, {}) is False
    assert evaluate_recipe_ast({"!=": [{"var": "brood_temp_c"}, 34.0]}, {}) is True

    # `in` with None returns False
    assert evaluate_recipe_ast({"in": [{"var": "crop"}, ["avocado", "macadamia"]]}, {}) is False
    assert evaluate_recipe_ast({"in": ["avocado", {"var": "crop"}]}, {}) is False

    # Arithmetic with None or division by zero returns None cleanly
    assert evaluate_recipe_ast({"+": [{"var": "weight_kg"}, 2.0]}, {}) is None
    assert evaluate_recipe_ast({"/": [{"var": "weight_kg"}, 0]}, {"weight_kg": 18.0}) is None
    assert evaluate_recipe_ast({"/": [{"var": "weight_kg"}, 2.0]}, {"weight_kg": 18.0}) == 9.0

    # Chained comparison & "var" default
    assert evaluate_recipe_ast({"<": [32.0, {"var": ["brood_temp_c", 34.5]}, 36.5]}, {}) is True
    assert evaluate_recipe_ast({"if": [{"missing": "soil_moisture_pct"}, "missing", "present"]}, {}) == "missing"

    # Evaluator rejects invalid AST before running
    with pytest.raises(ValueError):
        evaluate_recipe_ast({">": [{"var": "forbidden_var"}, 0]}, {"forbidden_var": 10})


# ------------------------------------------------------------------------------
# 3. Compiler & Cooperative Recipe Packs
# ------------------------------------------------------------------------------


def test_compile_simple_recipe_string_and_structured_dict() -> None:
    farmer_id = str(uuid.uuid4())

    r1 = compile_simple_recipe(
        "brood_temp_c < 32.0",
        farmer_id=farmer_id,
        name="Cold Brood Alert",
        severity="HIGH",
        cooldown_minutes=120,
    )
    assert r1["farmer_id"] == farmer_id
    assert r1["name"] == "Cold Brood Alert"
    assert r1["natural_language_rule"] == "brood_temp_c < 32.0"
    assert r1["severity"] == "HIGH"
    assert r1["cooldown_minutes"] == 120
    assert r1["enabled"] is True
    assert validate_recipe_ast(r1["rule_ast"]) == (True, None)
    assert evaluate_recipe_ast(r1["rule_ast"], {"brood_temp_c": 30.5}) is True
    assert evaluate_recipe_ast(r1["rule_ast"], {"brood_temp_c": 34.5}) is False

    r2 = compile_simple_recipe(
        "Alert when soil_moisture_pct < 20 and wind_kph >= 25",
        severity="CRITICAL",
    )
    assert validate_recipe_ast(r2["rule_ast"]) == (True, None)
    assert evaluate_recipe_ast(r2["rule_ast"], {"soil_moisture_pct": 15.0, "wind_kph": 28.0}) is True
    assert evaluate_recipe_ast(r2["rule_ast"], {"soil_moisture_pct": 30.0, "wind_kph": 28.0}) is False

    r3 = compile_simple_recipe("spray_window_active == true")
    assert validate_recipe_ast(r3["rule_ast"]) == (True, None)
    assert evaluate_recipe_ast(r3["rule_ast"], {"spray_window_active": True}) is True
    assert evaluate_recipe_ast(r3["rule_ast"], {"spray_window_active": False}) is False

    r_struct = compile_simple_recipe(
        {
            "logic": "and",
            "conditions": [
                {"field": "soil_moisture_pct", "op": "<", "value": 20.0},
                {"field": "ndvi", "op": "<", "value": 0.3},
            ],
        },
        name="Dryland Compound",
        hive_id="hive-dry-1",
    )
    assert r_struct["hive_id"] == "hive-dry-1"
    assert "natural_language_rule" not in r_struct or r_struct["natural_language_rule"] is None
    assert validate_recipe_ast(r_struct["rule_ast"]) == (True, None)
    assert evaluate_recipe_ast(r_struct["rule_ast"], {"soil_moisture_pct": 14.0, "ndvi": 0.22}) is True
    assert evaluate_recipe_ast(r_struct["rule_ast"], {"soil_moisture_pct": 14.0, "ndvi": 0.65}) is False


def test_compile_simple_recipe_rejects_non_finite_and_handles_quoted_logical_words() -> None:
    for bad_rule in (
        "brood_temp_c < NaN",
        "brood_temp_c < Inf",
        "brood_temp_c < -Inf",
        "brood_temp_c < 1e999",
        "brood_temp_c < -1e999",
    ):
        with pytest.raises(ValueError):
            compile_simple_recipe(bad_rule)

    quoted_single = compile_simple_recipe('spray_chemical == "Copper and Lime"')
    assert validate_recipe_ast(quoted_single["rule_ast"]) == (True, None)
    assert evaluate_recipe_ast(quoted_single["rule_ast"], {"spray_chemical": "Copper and Lime"}) is True
    assert evaluate_recipe_ast(quoted_single["rule_ast"], {"spray_chemical": "Copper"}) is False

    quoted_compound = compile_simple_recipe(
        'spray_chemical == "Copper and Lime" and spray_window_active == true'
    )
    assert validate_recipe_ast(quoted_compound["rule_ast"]) == (True, None)
    assert (
        evaluate_recipe_ast(
            quoted_compound["rule_ast"],
            {"spray_chemical": "Copper and Lime", "spray_window_active": True},
        )
        is True
    )
    assert (
        evaluate_recipe_ast(
            quoted_compound["rule_ast"],
            {"spray_chemical": "Copper and Lime", "spray_window_active": False},
        )
        is False
    )

    quoted_or = compile_simple_recipe('crop == "tea or coffee" or soil_moisture_pct < 20')
    assert validate_recipe_ast(quoted_or["rule_ast"]) == (True, None)
    assert evaluate_recipe_ast(quoted_or["rule_ast"], {"crop": "tea or coffee", "soil_moisture_pct": 40}) is True
    assert evaluate_recipe_ast(quoted_or["rule_ast"], {"crop": "avocado", "soil_moisture_pct": 15}) is True
    assert evaluate_recipe_ast(quoted_or["rule_ast"], {"crop": "avocado", "soil_moisture_pct": 40}) is False


def test_coop_recipe_packs_valid_and_fire_on_expected_telemetry() -> None:
    expected_codes = {"PACK-SWARM-SPLIT", "PACK-AVOCADO-BLOOM", "PACK-DRYLAND-GUARD"}
    assert expected_codes <= set(COOP_RECIPE_PACKS.keys())

    for pack_code, pack in COOP_RECIPE_PACKS.items():
        expected_uuid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"ceba:{pack_code}"))
        assert pack["id"] == expected_uuid
        assert pack["pack_code"] == pack_code
        assert validate_recipe_ast(pack["rule_ast"]) == (True, None)
        assert pack.get("action_template_en")
        assert pack.get("action_template_sw")

    # PACK-SWARM-SPLIT
    swarm_pack = COOP_RECIPE_PACKS["PACK-SWARM-SPLIT"]
    assert bool(evaluate_recipe_ast(swarm_pack["rule_ast"], {"p_swarm_reproductive": 0.72})) is True
    assert bool(evaluate_recipe_ast(swarm_pack["rule_ast"], {"capped_queen_cells": 2})) is True
    assert bool(evaluate_recipe_ast(swarm_pack["rule_ast"], {"piping_detected": True})) is True
    assert bool(
        evaluate_recipe_ast(
            swarm_pack["rule_ast"],
            {"p_swarm_reproductive": 0.1, "capped_queen_cells": 0, "piping_detected": False, "acute_brood_spike_c": 0.2},
        )
    ) is False

    # PACK-AVOCADO-BLOOM
    avo_pack = COOP_RECIPE_PACKS["PACK-AVOCADO-BLOOM"]
    assert bool(
        evaluate_recipe_ast(
            avo_pack["rule_ast"],
            {"crop": "avocado", "bloom_stage": "peak", "spray_window_active": True},
        )
    ) is True
    assert bool(
        evaluate_recipe_ast(
            avo_pack["rule_ast"],
            {"crop": "avocado", "bloom_stage": "peak", "foraging_activity_index": 0.30},
        )
    ) is True
    assert bool(
        evaluate_recipe_ast(
            avo_pack["rule_ast"],
            {"crop": "avocado", "bloom_stage": "dormant", "foraging_activity_index": 0.85, "spray_window_active": False, "wind_kph": 5.0, "ambient_temp_c": 24.0},
        )
    ) is False

    # PACK-DRYLAND-GUARD
    dry_pack = COOP_RECIPE_PACKS["PACK-DRYLAND-GUARD"]
    assert bool(evaluate_recipe_ast(dry_pack["rule_ast"], {"soil_moisture_pct": 14.0})) is True
    assert bool(evaluate_recipe_ast(dry_pack["rule_ast"], {"ndvi": 0.21})) is True
    assert bool(evaluate_recipe_ast(dry_pack["rule_ast"], {"p_abscond_stress": 0.65})) is True
    assert bool(
        evaluate_recipe_ast(
            dry_pack["rule_ast"],
            {"p_abscond_stress": 0.1, "wcraw_delta_7d_kg": 0.4, "soil_moisture_pct": 42.0, "ndvi": 0.55, "brood_amplitude_ta_c": 0.8},
        )
    ) is False


# ------------------------------------------------------------------------------
# 4. Repository, Per-Hive Cooldowns, Concurrency & ProactiveWorker Integration
# ------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_repository_and_per_hive_cooldown_isolation() -> None:
    recipe_repo = CebaRecipesRepository(in_memory=True)
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)

    compiled = compile_simple_recipe(
        "soil_moisture_pct < 20.0",
        farmer_id=farmer_id,
        name="Low Soil Moisture",
        severity="HIGH",
        cooldown_minutes=180,
    )
    created = await recipe_repo.create_recipe(compiled)
    recipe_id = str(created["id"])

    # Global recipe applies to both hives
    enabled_a = await recipe_repo.list_enabled_recipes(farmer_id, hive_id="hive-A")
    assert len(enabled_a) == 1 and enabled_a[0]["id"] == recipe_id

    # Hive-specific recipe only returned for hive-B
    specific_b = await recipe_repo.create_recipe(
        compile_simple_recipe(
            "brood_temp_c < 32.0",
            farmer_id=farmer_id,
            name="Hive B Cold Brood",
            hive_id="hive-B",
        )
    )
    assert len(await recipe_repo.list_enabled_recipes(farmer_id, hive_id="hive-A")) == 1
    assert {r["id"] for r in await recipe_repo.list_enabled_recipes(farmer_id, hive_id="hive-B")} == {
        recipe_id,
        str(specific_b["id"]),
    }

    # Evaluate on hive-A -> fires and arms cooldown for (recipe_id, hive-A) ONLY
    alerts_a1 = await evaluate_farmer_recipes(
        farmer_id=farmer_id,
        hive_id="hive-A",
        telemetry_context={"soil_moisture_pct": 12.0},
        repo=recipe_repo,
        now_utc=now,
    )
    assert len(alerts_a1) == 1
    assert isinstance(alerts_a1[0], RecipeAlert)
    assert alerts_a1[0].hive_id == "hive-A"

    # Re-evaluate hive-A 30 min later -> suppressed by per-hive cooldown
    alerts_a2 = await evaluate_farmer_recipes(
        farmer_id=farmer_id,
        hive_id="hive-A",
        telemetry_context={"soil_moisture_pct": 12.0},
        repo=recipe_repo,
        now_utc=now + timedelta(minutes=30),
    )
    assert alerts_a2 == []

    # Hive-B is NOT blocked by hive-A's cooldown
    alerts_b1 = await evaluate_farmer_recipes(
        farmer_id=farmer_id,
        hive_id="hive-B",
        telemetry_context={"soil_moisture_pct": 12.0},
        repo=recipe_repo,
        now_utc=now + timedelta(minutes=30),
    )
    assert len(alerts_b1) == 1
    assert alerts_b1[0].hive_id == "hive-B"

    # After 180 minutes, hive-A fires again
    alerts_a3 = await evaluate_farmer_recipes(
        farmer_id=farmer_id,
        hive_id="hive-A",
        telemetry_context={"soil_moisture_pct": 12.0},
        repo=recipe_repo,
        now_utc=now + timedelta(minutes=181),
    )
    assert len(alerts_a3) == 1


@pytest.mark.asyncio
async def test_concurrent_evaluate_farmer_recipes_prevents_cooldown_toctou_race() -> None:
    recipes_table: List[Dict[str, Any]] = []
    triggers_table: List[Dict[str, Any]] = []

    class _FakeMappings:
        def __init__(self, rows: List[Dict[str, Any]]) -> None:
            self._rows = rows

        def all(self) -> List[Dict[str, Any]]:
            return list(self._rows)

        def one(self) -> Dict[str, Any]:
            return dict(self._rows[0])

    class _FakeResult:
        def __init__(
            self,
            rows: List[Dict[str, Any]],
            scalar_tuples: List[tuple[Any, ...]] | None = None,
        ) -> None:
            self._rows = rows
            self._scalar_tuples = scalar_tuples or []

        def mappings(self) -> _FakeMappings:
            return _FakeMappings(self._rows)

        def first(self) -> Any:
            if self._scalar_tuples:
                return self._scalar_tuples[0]
            return self._rows[0] if self._rows else None

    class _FakeBegin:
        async def __aenter__(self) -> None:
            return None

        async def __aexit__(self, *_args: Any) -> None:
            return None

    class _SlowFakeAsyncSession:
        async def __aenter__(self) -> "_SlowFakeAsyncSession":
            return self

        async def __aexit__(self, *_args: Any) -> None:
            return None

        def begin(self) -> _FakeBegin:
            return _FakeBegin()

        async def execute(self, stmt: Any, params: Dict[str, Any] | None = None) -> _FakeResult:
            await asyncio.sleep(0.01)
            sql_text = str(stmt).strip()
            low_sql = sql_text.lower()
            p = dict(params or {})

            if low_sql.startswith("insert into ceba_recipes"):
                row = {
                    "id": p["id"],
                    "farmer_id": p["farmer_id"],
                    "user_id": p.get("user_id"),
                    "hive_id": p.get("hive_id"),
                    "slug": p.get("slug"),
                    "name": p["name"],
                    "description": p.get("description"),
                    "pack_code": p.get("pack_code"),
                    "trigger_type": p["trigger_type"],
                    "rule_ast": p["rule_ast"],
                    "natural_language_rule": p.get("natural_language_rule"),
                    "severity": p["severity"],
                    "action_type": p["action_type"],
                    "action_template_en": p["action_template_en"],
                    "action_template_sw": p.get("action_template_sw"),
                    "cooldown_minutes": p["cooldown_minutes"],
                    "enabled": p["enabled"],
                    "created_at": p["now_utc"],
                    "updated_at": p["now_utc"],
                }
                recipes_table.append(row)
                return _FakeResult([row])

            if "from ceba_recipes" in low_sql and low_sql.startswith("select 1"):
                rid = str(p["recipe_id"])
                found = any(str(r["id"]) == rid for r in recipes_table)
                return _FakeResult([], [(1,)] if found else [])

            if "from ceba_recipes" in low_sql:
                fid = str(p["farmer_id"])
                hid = p.get("hive_id")
                matched = [
                    r
                    for r in recipes_table
                    if str(r["farmer_id"]) == fid
                    and r["enabled"] is True
                    and (hid is None or r["hive_id"] is None or str(r["hive_id"]) == str(hid))
                ]
                return _FakeResult(matched)

            if "select cooldown_until" in low_sql and "from ceba_recipe_triggers" in low_sql:
                rid = str(p["recipe_id"])
                hid = str(p["hive_id"])
                matched = [
                    t
                    for t in triggers_table
                    if str(t["recipe_id"]) == rid and str(t["hive_id"]) == hid
                ]
                matched.sort(key=lambda t: t["triggered_at"], reverse=True)
                if not matched:
                    return _FakeResult([], [])
                return _FakeResult([], [(matched[0]["cooldown_until"],)])

            if low_sql.startswith("insert into ceba_recipe_triggers"):
                row = {
                    "id": p["id"],
                    "recipe_id": p["recipe_id"],
                    "farmer_id": p["farmer_id"],
                    "hive_id": p["hive_id"],
                    "severity": p["severity"],
                    "telemetry_snapshot": p["telemetry_snapshot"],
                    "alert_payload": p["alert_payload"],
                    "dispatched": p["dispatched"],
                    "dispatch_status": p["dispatch_status"],
                    "triggered_at": p["triggered_at"],
                    "cooldown_until": p["cooldown_until"],
                }
                triggers_table.append(row)
                return _FakeResult([row])

            raise AssertionError(f"Unexpected SQL in test fake: {sql_text}")

    repo = CebaRecipesRepository(session_factory=lambda: _SlowFakeAsyncSession())
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)

    await repo.create_recipe(
        compile_simple_recipe(
            "soil_moisture_pct < 20.0",
            farmer_id=farmer_id,
            name="TOCTOU Guard",
            severity="HIGH",
            cooldown_minutes=120,
        )
    )

    results = await asyncio.gather(
        *(
            evaluate_farmer_recipes(
                farmer_id=farmer_id,
                hive_id="hive-race-1",
                telemetry_context={"soil_moisture_pct": 10.0},
                repo=repo,
                now_utc=now,
            )
            for _ in range(5)
        )
    )
    total_alerts = [alert for batch in results for alert in batch]
    assert len(total_alerts) == 1
    assert len(triggers_table) == 1


@pytest.mark.asyncio
async def test_failed_dispatch_clears_cooldown_and_distinct_recipes_do_not_collide() -> None:
    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    client = StubWhatsAppClient(fail_next=True)
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)  # 13:00 EAT

    await wa_repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )

    r1 = await recipe_repo.create_recipe(
        compile_simple_recipe(
            "soil_moisture_pct < 20.0",
            farmer_id=farmer_id,
            name="Rule One",
            severity="HIGH",
            cooldown_minutes=60,
        )
    )
    r2 = await recipe_repo.create_recipe(
        compile_simple_recipe(
            "wind_kph >= 25.0",
            farmer_id=farmer_id,
            name="Rule Two",
            severity="HIGH",
            cooldown_minutes=60,
        )
    )

    worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )

    # First evaluation: r1 fails to send -> cooldown must be cleared so retry works
    alerts1 = await evaluate_farmer_recipes(
        farmer_id=farmer_id,
        hive_id="hive-1",
        telemetry_context={"soil_moisture_pct": 10.0},
        repo=recipe_repo,
        now_utc=now,
    )
    assert len(alerts1) == 1
    assert alerts1[0].alert_type == f"recipe:{str(r1['id']).lower()}"

    dispatch_fail = await worker.dispatch_hive_alert(alerts1[0], now_utc=now)
    assert dispatch_fail["status"] == "send_failed"
    assert await recipe_repo.is_recipe_in_cooldown(recipe_id=str(r1["id"]), hive_id="hive-1", now_utc=now) is False

    # Retry 1 min later succeeds AND r2 also fires on same hive without colliding
    alerts2 = await evaluate_farmer_recipes(
        farmer_id=farmer_id,
        hive_id="hive-1",
        telemetry_context={"soil_moisture_pct": 10.0, "wind_kph": 30.0},
        repo=recipe_repo,
        now_utc=now + timedelta(minutes=1),
    )
    assert {a.recipe_id for a in alerts2} == {str(r1["id"]), str(r2["id"])}
    for alert in alerts2:
        res = await worker.dispatch_hive_alert(alert, now_utc=now + timedelta(minutes=1))
        assert res["status"] == "dispatched"
    assert len(client.sent) == 2


@pytest.mark.asyncio
async def test_proactive_worker_fusion_recipe_wiring_and_backward_compatibility() -> None:
    wa_repo = WhatsAppV27Repository(in_memory=True)
    recipe_repo = CebaRecipesRepository(in_memory=True)
    client = StubWhatsAppClient()
    farmer_id = str(uuid.uuid4())
    now = datetime(2026, 12, 19, 10, 0, tzinfo=timezone.utc)  # 13:00 EAT

    await wa_repo.upsert_session(
        wa_id="254712345678",
        farmer_id=farmer_id,
        preferred_language="en",
        verified=True,
        last_inbound_at=now - timedelta(hours=1),
    )

    # Seed PACK-DRYLAND-GUARD in repo for farmer
    await recipe_repo.create_recipe({**COOP_RECIPE_PACKS["PACK-DRYLAND-GUARD"], "farmer_id": farmer_id})

    # Stressed PLIP window: 168h declining weight + wide thermal swing
    weights = [22.0 - (0.015 * i) for i in range(168)]
    brood_temps = [30.5 + (3.2 if i % 2 == 0 else 0.0) for i in range(24)]
    plip = PlipTelemetryWindow(
        timestamp_utc=now,
        hourly_weights_kg=weights,
        hourly_brood_temps_c=brood_temps,
        hourly_ambient_temps_c=[36.0] * 24,
    )
    framesense = FrameSenseSnapshot(
        inspected_at_utc=now - timedelta(hours=2),
        bee_coverage_pct=20.0,
        food_stores_pct=10.0,
    )

    worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    res = await worker.evaluate_hive_with_recipes(
        farmer_id=farmer_id,
        hive_id="hive-dry-01",
        season=ForageSeason.DRYLAND_DEARTH,
        plip=plip,
        framesense=framesense,
        extra_telemetry_context={"soil_moisture_pct": 14.0, "ndvi": 0.22},
        now_utc=now,
    )
    assert "fusion_result" in res
    assert len(res.get("recipe_alerts", [])) == 1
    assert any("recipe:pack-dryland-guard" in str(msg.get("body", "")).lower() for msg in client.sent)
    dry_triggers = await recipe_repo.list_triggers(farmer_id=farmer_id, hive_id="hive-dry-01")
    assert len(dry_triggers) == 1
    assert dry_triggers[0]["dispatched"] is True
    assert dry_triggers[0]["dispatch_status"] == "dispatched"

    # Also verify process_fusion_event triggers recipe evaluation when recipe_repo is wired
    client.sent.clear()
    await recipe_repo.create_recipe(
        compile_simple_recipe(
            "p_swarm_reproductive >= 0.65",
            farmer_id=farmer_id,
            name="Swarm Check",
            severity="HIGH",
            cooldown_minutes=60,
        )
    )
    worker_for_proc = ProactiveWorker(
        repo=wa_repo,
        client=client,
        recipe_repo=recipe_repo,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    swarm_event = {
        "event_id": "fus_PROC_REC_1",
        "farmer_id": farmer_id,
        "hive_id": "hive-swarm-01",
        "track": "SWARM_REPRODUCTIVE",
        "tier": "PREPARE",
        "shadow_mode": False,
        "posteriors": {"p_swarm_reproductive": 0.81, "p_abscond_stress": 0.05},
        "evidence": {"piping_detected": True},
        "recommended_action_en": "Prepare bait hive.",
        "recommended_action_sw": "Andaa mzinga wa chambo.",
    }
    ctx = build_telemetry_context_from_fusion(swarm_event)
    assert ctx["p_swarm_reproductive"] == pytest.approx(0.81)
    proc_res = await worker_for_proc.process_fusion_event(swarm_event, now_utc=now)
    assert proc_res["status"] == "dispatched"
    assert len(proc_res["recipe_alerts"]) == 1

    # Backward compatibility when recipe_repo=None: exact legacy return shape
    legacy_worker = ProactiveWorker(
        repo=wa_repo,
        client=client,
        hive_farmer_resolver=lambda _h: _async_val(farmer_id),
    )
    legacy_res = await legacy_worker.process_fusion_event(
        {**swarm_event, "event_id": "fus_LEG_1", "hive_id": "hive-legacy-02"},
        now_utc=now,
    )
    assert legacy_res["status"] == "dispatched"
    assert "recipe_alerts" not in legacy_res
