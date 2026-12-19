"""
CEBA AI Safe JsonLogic Evaluator, Natural-Language Compiler & Cooperative Recipe Sharing.

Vercel-native pure Python module (stdlib + fastapi + httpx only).
Implements:
  1. `validate_jsonlogic` and `evaluate_jsonlogic` (safe, depth/node-bounded, None-safe)
  2. `compile_nl_to_jsonlogic` (EN + Kiswahili farm/apiary/pollination rules -> JsonLogic AST)
  3. Cooperative Recipe Sharing (`COOP_STARTER_PACKS`, `publish_shared_recipe_pack`,
     `list_shared_recipe_packs`, `clone_shared_recipe_pack`) with Supabase PostgREST +
     bounded `_MEM_SHARED_PACKS` fallback
  4. FastAPI route registration (`register_jsonlogic_recipe_routes`)
"""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import math
import re
import secrets
from typing import Any, Collection, Dict, List, Mapping, Optional, Sequence, Tuple
from urllib.parse import quote
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
import httpx

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url
    from api._ceba_recipes import (
        _MEM_AUTOMATIONS_BY_USER,
        VALID_CHANNEL_PREFS,
        create_recipe,
        list_recipes,
    )
    from api._security_guards import check_rate_limit, strict_cors_headers
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore
    from _ceba_recipes import (  # type: ignore
        _MEM_AUTOMATIONS_BY_USER,
        VALID_CHANNEL_PREFS,
        create_recipe,
        list_recipes,
    )
    from _security_guards import check_rate_limit, strict_cors_headers  # type: ignore

logger = logging.getLogger("beeyield.ceba_jsonlogic")

ALLOWED_JSONLOGIC_OPS = frozenset(
    {
        "var",
        "and",
        "or",
        "!",
        "!!",
        "==",
        "!=",
        "===",
        "!==",
        ">",
        ">=",
        "<",
        "<=",
        "in",
        "+",
        "-",
        "*",
        "/",
        "min",
        "max",
        "missing",
        "some",
        "all",
        "if",
    }
)

SWARMING_ACOUSTIC_EVENTS: List[str] = [
    "swarming",
    "swarm_prep",
    "prime_swarm_excitation",
]

FRAMESENSE_PEST_SCREENING_VARS = frozenset(
    {
        "varroa_per_100_bees",
        "varroa_mites_per_100",
        "varroa_mite_count",
        "deformed_wing_bee_count",
        "abnormal_larva_count",
        "pathology",
        "eggs",
    }
)

_FRAMESENSE_DOTTED_PEST_SUFFIXES: Tuple[Tuple[str, str], ...] = (
    ("issues.varroa_mite.per_100_bees", "varroa_per_100_bees"),
    ("issues.varroa_mite.count", "varroa_mite_count"),
    ("issues.varroa_mite", "varroa_mite_count"),
    ("issues.counts.varroa_mite", "varroa_mite_count"),
    ("issues.counts.deformed_wing_bee", "deformed_wing_bee_count"),
    ("issues.counts.abnormal_larva", "abnormal_larva_count"),
    ("cell_counts.eggs", "eggs"),
)

_MEM_SHARED_PACKS: Dict[str, Dict[str, Any]] = {}
_MEM_STARTER_CLONE_COUNTS: Dict[str, int] = {}
_MEM_MAX_SHARED_PACKS = 500

COOP_STARTER_PACKS: List[Dict[str, Any]] = [
    {
        "id": "00000000-0000-4000-8000-00000000c001",
        "share_code": "CEBA-COOP-FEED",
        "title": "Dry-Season Feeding Standard",
        "description": (
            "Cooperative standard for dry-season colony nutrition: alerts when 24h hive weight "
            "drops > 0.6 kg or satellite NDVI signals forage dearth (< 0.30)."
        ),
        "crop_type": "general",
        "season_tag": "dry_season",
        "version": "1.0.0",
        "is_public": True,
        "is_starter": True,
        "clone_count": 0,
        "jsonlogic_json": {
            "or": [
                {"<=": [{"var": "weight_delta_24h_kg"}, -0.6]},
                {">": [{"var": "weight_drop_24h_kg"}, 0.6]},
                {"<": [{"var": "ndvi"}, 0.30]},
                {"==": [{"var": "forage_dearth_risk"}, "high"]},
            ]
        },
        "rules_json": [
            {
                "slug": "coop_dry_season_feeding_weight_ndvi",
                "name": "Dry-Season Feeding & Dearth Watch",
                "description": "Triggers supplemental sugar-syrup feeding alert on weight drop or low NDVI.",
                "trigger_type": "forage_dearth",
                "condition_json": {"ndvi_lt": 0.30, "dearth_risk": "high"},
                "jsonlogic_json": {
                    "or": [
                        {"<=": [{"var": "weight_delta_24h_kg"}, -0.6]},
                        {">": [{"var": "weight_drop_24h_kg"}, 0.6]},
                        {"<": [{"var": "ndvi"}, 0.30]},
                        {"==": [{"var": "forage_dearth_risk"}, "high"]},
                    ]
                },
                "natural_language_rule": (
                    "Alert when hive weight drops more than 0.6 kg in 24 hours or NDVI drops below 0.30"
                ),
                "action_type": "send_alert",
                "action_payload": {
                    "category": "proactive_recipe",
                    "protocol": "Dry-Season Feeding Standard",
                },
                "cooldown_minutes": 720,
            }
        ],
    },
    {
        "id": "00000000-0000-4000-8000-00000000c002",
        "share_code": "CEBA-COOP-VARROA",
        "title": "Varroa Monitoring Protocol",
        "description": (
            "Cooperative IPM Varroa mite threshold protocol: triggers urgent treatment and 7-day "
            "recheck reminders when Varroa load reaches >= 3 mites per 100 bees."
        ),
        "crop_type": "general",
        "season_tag": "all_seasons",
        "version": "1.0.0",
        "is_public": True,
        "is_starter": True,
        "clone_count": 0,
        "jsonlogic_json": {
            "or": [
                {">=": [{"var": "varroa_mites_per_100"}, 3]},
                {"in": [{"var": "pathology"}, ["varroa", "varroa_mite"]]},
            ]
        },
        "rules_json": [
            {
                "slug": "coop_varroa_threshold_protocol",
                "name": "Varroa Threshold & Recheck Alert",
                "description": "Alerts when Varroa count >= 3 per 100 bees or FrameSense flags Varroa.",
                "trigger_type": "webhook_event",
                "condition_json": {"varroa_mites_per_100_gte": 3},
                "jsonlogic_json": {
                    "or": [
                        {">=": [{"var": "varroa_mites_per_100"}, 3]},
                        {"in": [{"var": "pathology"}, ["varroa", "varroa_mite"]]},
                    ]
                },
                "natural_language_rule": (
                    "Alert whenever Varroa mites per 100 bees reaches 3 or more"
                ),
                "action_type": "send_alert",
                "action_payload": {
                    "category": "hive_alert",
                    "protocol": "Varroa Monitoring Protocol",
                },
                "cooldown_minutes": 360,
            }
        ],
    },
    {
        "id": "00000000-0000-4000-8000-00000000c003",
        "share_code": "CEBA-COOP-HARVEST",
        "title": "Harvest Readiness Standard",
        "description": (
            "Cooperative honey harvest standard: notifies when peak floral bloom (NDVI >= 0.55) "
            "aligns with strong super weight gain and stable brood temperatures."
        ),
        "crop_type": "avocado",
        "season_tag": "peak_bloom",
        "version": "1.0.0",
        "is_public": True,
        "is_starter": True,
        "clone_count": 0,
        "jsonlogic_json": {
            "and": [
                {">=": [{"var": "ndvi"}, 0.55]},
                {"==": [{"var": "bloom_stage"}, "peak"]},
                {">=": [{"var": "weight_kg"}, 28]},
            ]
        },
        "rules_json": [
            {
                "slug": "coop_harvest_readiness_standard",
                "name": "Harvest Readiness Standard",
                "description": "Notifies when NDVI >= 0.55, bloom is peak, and hive weight >= 28 kg.",
                "trigger_type": "forage_dearth",
                "condition_json": {"ndvi_gte": 0.55, "bloom_stage": "peak"},
                "jsonlogic_json": {
                    "and": [
                        {">=": [{"var": "ndvi"}, 0.55]},
                        {"==": [{"var": "bloom_stage"}, "peak"]},
                        {">=": [{"var": "weight_kg"}, 28]},
                    ]
                },
                "natural_language_rule": (
                    "Notify when peak bloom NDVI exceeds 0.55 and hive weight reaches 28 kg"
                ),
                "action_type": "send_alert",
                "action_payload": {
                    "category": "proactive_recipe",
                    "protocol": "Harvest Readiness Standard",
                },
                "cooldown_minutes": 1440,
            }
        ],
    },
]

_STARTER_PACKS_BY_CODE: Dict[str, Dict[str, Any]] = {
    p["share_code"]: p for p in COOP_STARTER_PACKS
}


def _sb_creds() -> Tuple[str, str]:
    return _beeyield_url(), _beeyield_service_key()


def _sb_headers(service_key: str, prefer: str = "") -> Dict[str, str]:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _trim_shared_packs_mem() -> None:
    if len(_MEM_SHARED_PACKS) > _MEM_MAX_SHARED_PACKS:
        oldest_keys = list(_MEM_SHARED_PACKS.keys())[: len(_MEM_SHARED_PACKS) - _MEM_MAX_SHARED_PACKS]
        for k in oldest_keys:
            _MEM_SHARED_PACKS.pop(k, None)


# ============================================================================
# 1. Safe JsonLogic Validator & Evaluator
# ============================================================================


def _is_finite_number(val: Any) -> bool:
    if isinstance(val, bool):
        return False
    if isinstance(val, (int, float)):
        return math.isfinite(float(val))
    return False


def _to_number(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        f = float(val)
        return f if math.isfinite(f) else None
    if isinstance(val, str):
        s = val.strip()
        if not s:
            return None
        try:
            f = float(s)
            return f if math.isfinite(f) else None
        except ValueError:
            return None
    return None


def _truthy(val: Any) -> bool:
    if val is None or val is False:
        return False
    if isinstance(val, (int, float)):
        return val != 0 and math.isfinite(float(val))
    if isinstance(val, (str, list, tuple, dict, set)):
        return len(val) > 0
    return bool(val)


DEFAULT_MAX_EVAL_STEPS = 512
DEFAULT_MAX_ARRAY_LEN = 100


def _validate_node(
    node: Any,
    depth: int,
    max_depth: int,
    max_nodes: int,
    max_eval_steps: int,
    max_array_len: int,
    state: Dict[str, int],
) -> Optional[str]:
    if depth > max_depth:
        return f"JsonLogic depth exceeds maximum ({max_depth})"
    state["nodes"] += 1
    if state["nodes"] > max_nodes:
        return f"JsonLogic node count exceeds maximum ({max_nodes})"
    state["steps"] += 1
    if state["steps"] > max_eval_steps:
        return f"JsonLogic evaluation step budget exceeds maximum ({max_eval_steps})"

    if node is None or isinstance(node, (bool, str)):
        return None
    if isinstance(node, (int, float)):
        if not math.isfinite(float(node)):
            return "Non-finite numeric literal in JsonLogic"
        return None
    if isinstance(node, list):
        if len(node) > max_array_len:
            return f"JsonLogic array length ({len(node)}) exceeds maximum ({max_array_len})"
        for item in node:
            err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            if err:
                return err
        return None
    if not isinstance(node, dict):
        return f"Unsupported JsonLogic value type: {type(node).__name__}"

    if len(node) != 1:
        return "JsonLogic operation object must contain exactly one operator key"

    op, args = next(iter(node.items()))
    if op not in ALLOWED_JSONLOGIC_OPS:
        return f"Unsupported or unsafe JsonLogic operator: {op}"

    # Arity & argument shape validation
    if op == "var":
        if args is None or isinstance(args, (str, int)):
            return None
        if isinstance(args, list):
            if len(args) not in (1, 2):
                return "'var' array form requires 1 or 2 elements"
            if args[0] is not None and not isinstance(args[0], (str, int)):
                return "'var' path must be a string, integer, or null"
            if len(args) == 2:
                return _validate_node(args[1], depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            return None
        return "'var' argument must be a string, integer, null, or [path, default]"

    if op == "missing":
        if isinstance(args, str):
            return None
        if isinstance(args, list) and len(args) >= 1 and all(isinstance(x, str) for x in args):
            if len(args) > max_array_len:
                return f"'missing' array length ({len(args)}) exceeds maximum ({max_array_len})"
            return None
        return "'missing' requires a string or non-empty list of strings"

    if op in ("!", "!!"):
        if isinstance(args, list):
            if len(args) != 1:
                return f"'{op}' requires exactly 1 argument"
            return _validate_node(args[0], depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
        return _validate_node(args, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)

    if op in ("==", "!=", "===", "!==", "in", "/"):
        if not isinstance(args, list) or len(args) != 2:
            return f"'{op}' requires exactly 2 arguments"
        for item in args:
            err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            if err:
                return err
        return None

    if op in (">", ">=", "<", "<="):
        if not isinstance(args, list) or len(args) not in (2, 3):
            return f"'{op}' requires 2 or 3 arguments"
        for item in args:
            err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            if err:
                return err
        return None

    if op in ("and", "or"):
        if not isinstance(args, list) or len(args) < 1:
            return f"'{op}' requires a non-empty list of arguments"
        if len(args) > max_array_len:
            return f"'{op}' array length ({len(args)}) exceeds maximum ({max_array_len})"
        for item in args:
            err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            if err:
                return err
        return None

    if op in ("+", "*", "min", "max"):
        if isinstance(args, list):
            if len(args) < 1:
                return f"'{op}' requires at least 1 argument"
            if len(args) > max_array_len:
                return f"'{op}' array length ({len(args)}) exceeds maximum ({max_array_len})"
            for item in args:
                err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
                if err:
                    return err
            return None
        return _validate_node(args, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)

    if op == "-":
        if isinstance(args, list):
            if len(args) not in (1, 2):
                return "'-' requires 1 or 2 arguments"
            for item in args:
                err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
                if err:
                    return err
            return None
        return _validate_node(args, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)

    if op in ("some", "all"):
        if not isinstance(args, list) or len(args) != 2:
            return f"'{op}' requires [array_expr, condition_expr]"
        for item in args:
            err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            if err:
                return err
        return None

    if op == "if":
        if not isinstance(args, list) or len(args) < 2:
            return "'if' requires at least 2 arguments"
        if len(args) > max_array_len:
            return f"'if' array length ({len(args)}) exceeds maximum ({max_array_len})"
        for item in args:
            err = _validate_node(item, depth + 1, max_depth, max_nodes, max_eval_steps, max_array_len, state)
            if err:
                return err
        return None

    return f"Unsupported operator: {op}"


def validate_jsonlogic(
    rule: Any,
    max_depth: int = 12,
    max_nodes: int = 128,
    max_eval_steps: int = DEFAULT_MAX_EVAL_STEPS,
    max_array_len: int = DEFAULT_MAX_ARRAY_LEN,
) -> Tuple[bool, Optional[str]]:
    """Validate a JsonLogic AST against allowed operators, depth, node count, step budget, array cap, and arity."""
    if not isinstance(rule, dict):
        return False, "Top-level JsonLogic rule must be a JSON object"
    if max_eval_steps <= 0:
        return False, "max_eval_steps must be a positive integer"
    if max_array_len <= 0:
        return False, "max_array_len must be a positive integer"
    err = _validate_node(
        rule,
        depth=1,
        max_depth=max_depth,
        max_nodes=max_nodes,
        max_eval_steps=max_eval_steps,
        max_array_len=max_array_len,
        state={"nodes": 0, "steps": 0},
    )
    if err:
        return False, err
    return True, None


def _resolve_var(data: Any, path: Any, default: Any = None) -> Any:
    if path is None or path == "":
        return data if data is not None else default
    if isinstance(path, int):
        if isinstance(data, list) and 0 <= path < len(data):
            return data[path]
        return default
    parts = str(path).split(".")
    cur = data
    for part in parts:
        if isinstance(cur, dict):
            if part in cur:
                cur = cur[part]
            else:
                return default
        elif isinstance(cur, list):
            try:
                idx = int(part)
            except ValueError:
                return default
            if 0 <= idx < len(cur):
                cur = cur[idx]
            else:
                return default
        else:
            return default
    return cur


def _loose_equal(a: Any, b: Any) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a is b
    if _is_finite_number(a) and _is_finite_number(b):
        return float(a) == float(b)
    if isinstance(a, str) and isinstance(b, str):
        return a == b
    na = _to_number(a)
    nb = _to_number(b)
    if na is not None and nb is not None and (isinstance(a, (int, float)) or isinstance(b, (int, float))):
        return na == nb
    return a == b


def _strict_equal(a: Any, b: Any) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a is b
    if _is_finite_number(a) and _is_finite_number(b):
        return float(a) == float(b)
    return type(a) is type(b) and a == b


def _compare_pair(op: str, left: Any, right: Any) -> bool:
    # Handle None safely in numeric comparisons (never raise TypeError).
    if left is None or right is None:
        return False
    ln = _to_number(left)
    rn = _to_number(right)
    if ln is None or rn is None:
        if isinstance(left, str) and isinstance(right, str):
            if op == ">":
                return left > right
            if op == ">=":
                return left >= right
            if op == "<":
                return left < right
            if op == "<=":
                return left <= right
        return False
    if op == ">":
        return ln > rn
    if op == ">=":
        return ln >= rn
    if op == "<":
        return ln < rn
    if op == "<=":
        return ln <= rn
    return False


def _eval_node(
    node: Any,
    data: Any,
    state: Optional[Dict[str, int]] = None,
) -> Any:
    if state is None:
        state = {
            "steps": 0,
            "max_steps": DEFAULT_MAX_EVAL_STEPS,
            "max_array_len": DEFAULT_MAX_ARRAY_LEN,
        }
    state["steps"] += 1
    if state["steps"] > state["max_steps"]:
        raise ValueError(f"JsonLogic evaluation exceeded max_eval_steps ({state['max_steps']})")

    if node is None or isinstance(node, (bool, int, float, str)):
        return node
    if isinstance(node, list):
        if len(node) > state["max_array_len"]:
            raise ValueError(
                f"JsonLogic array length ({len(node)}) exceeds max_array_len ({state['max_array_len']})"
            )
        return [_eval_node(item, data, state) for item in node]
    if not isinstance(node, dict) or len(node) != 1:
        return None

    op, args = next(iter(node.items()))
    if op not in ALLOWED_JSONLOGIC_OPS:
        raise ValueError(f"Unsupported JsonLogic operator: {op}")

    if op == "var":
        if isinstance(args, list):
            path = args[0] if args else ""
            default = _eval_node(args[1], data, state) if len(args) > 1 else None
            return _resolve_var(data, path, default)
        return _resolve_var(data, args, None)

    if op == "missing":
        keys = [args] if isinstance(args, str) else list(args)
        if len(keys) > state["max_array_len"]:
            raise ValueError(
                f"JsonLogic 'missing' array length ({len(keys)}) exceeds max_array_len ({state['max_array_len']})"
            )
        missing_keys: List[str] = []
        sentinel = object()
        for k in keys:
            val = _resolve_var(data, k, sentinel)
            if val is sentinel or val is None or val == "":
                missing_keys.append(k)
        return missing_keys

    if op == "!":
        arg = args[0] if isinstance(args, list) else args
        return not _truthy(_eval_node(arg, data, state))

    if op == "!!":
        arg = args[0] if isinstance(args, list) else args
        return _truthy(_eval_node(arg, data, state))

    if op == "and":
        result: Any = True
        for item in args:
            result = _eval_node(item, data, state)
            if not _truthy(result):
                return result
        return result

    if op == "or":
        result = False
        for item in args:
            result = _eval_node(item, data, state)
            if _truthy(result):
                return result
        return result

    if op == "if":
        idx = 0
        while idx < len(args) - 1:
            if _truthy(_eval_node(args[idx], data, state)):
                return _eval_node(args[idx + 1], data, state)
            idx += 2
        if len(args) % 2 == 1:
            return _eval_node(args[-1], data, state)
        return None

    if op in ("==", "!=", "===", "!=="):
        a = _eval_node(args[0], data, state)
        b = _eval_node(args[1], data, state)
        if op == "==":
            return _loose_equal(a, b)
        if op == "!=":
            return not _loose_equal(a, b)
        if op == "===":
            return _strict_equal(a, b)
        return not _strict_equal(a, b)

    if op in (">", ">=", "<", "<="):
        vals = [_eval_node(item, data, state) for item in args]
        if len(vals) == 2:
            return _compare_pair(op, vals[0], vals[1])
        return _compare_pair(op, vals[0], vals[1]) and _compare_pair(op, vals[1], vals[2])

    if op == "in":
        needle = _eval_node(args[0], data, state)
        haystack = _eval_node(args[1], data, state)
        if needle is None or haystack is None:
            return False
        if isinstance(haystack, str):
            return str(needle).lower() in haystack.lower()
        if isinstance(haystack, (list, tuple, set)):
            if len(haystack) > state["max_array_len"]:
                raise ValueError(
                    f"JsonLogic 'in' array length ({len(haystack)}) exceeds max_array_len ({state['max_array_len']})"
                )
            if isinstance(needle, str):
                needle_low = needle.lower()
                return any(
                    (isinstance(item, str) and item.lower() == needle_low) or _loose_equal(needle, item)
                    for item in haystack
                )
            return any(_loose_equal(needle, item) for item in haystack)
        return False

    if op == "+":
        items = args if isinstance(args, list) else [args]
        vals = [_to_number(_eval_node(item, data, state)) for item in items]
        if len(vals) == 1:
            return vals[0]
        if any(v is None for v in vals):
            return None
        return sum(v for v in vals if v is not None)

    if op == "-":
        items = args if isinstance(args, list) else [args]
        vals = [_to_number(_eval_node(item, data, state)) for item in items]
        if any(v is None for v in vals):
            return None
        if len(vals) == 1:
            return -(vals[0] or 0.0)
        return (vals[0] or 0.0) - (vals[1] or 0.0)

    if op == "*":
        items = args if isinstance(args, list) else [args]
        vals = [_to_number(_eval_node(item, data, state)) for item in items]
        if any(v is None for v in vals):
            return None
        acc = 1.0
        for v in vals:
            acc *= v if v is not None else 1.0
        return acc

    if op == "/":
        a = _to_number(_eval_node(args[0], data, state))
        b = _to_number(_eval_node(args[1], data, state))
        if a is None or b is None or b == 0.0:
            return None
        return a / b

    if op in ("min", "max"):
        items = args if isinstance(args, list) else [args]
        nums = [v for v in (_to_number(_eval_node(item, data, state)) for item in items) if v is not None]
        if not nums:
            return None
        return min(nums) if op == "min" else max(nums)

    if op in ("some", "all"):
        arr = _eval_node(args[0], data, state)
        cond_expr = args[1]
        if not isinstance(arr, list) or len(arr) == 0:
            return False
        if len(arr) > state["max_array_len"]:
            raise ValueError(
                f"JsonLogic '{op}' array length ({len(arr)}) exceeds max_array_len ({state['max_array_len']})"
            )
        if op == "some":
            return any(_truthy(_eval_node(cond_expr, item, state)) for item in arr)
        return all(_truthy(_eval_node(cond_expr, item, state)) for item in arr)

    return None


def evaluate_jsonlogic(
    rule: Any,
    data: Optional[Dict[str, Any]] = None,
    *,
    max_eval_steps: int = DEFAULT_MAX_EVAL_STEPS,
    max_array_len: int = DEFAULT_MAX_ARRAY_LEN,
) -> Any:
    """Safely validate and evaluate a JsonLogic AST against `data` with DoS step & array caps."""
    if not isinstance(rule, dict):
        raise ValueError("JsonLogic rule must be a JSON object")
    ok, err = validate_jsonlogic(
        rule,
        max_eval_steps=max_eval_steps,
        max_array_len=max_array_len,
    )
    if not ok:
        raise ValueError(err or "Invalid JsonLogic rule")
    eval_state = {
        "steps": 0,
        "max_steps": max_eval_steps,
        "max_array_len": max_array_len,
    }
    return _eval_node(rule, data if data is not None else {}, state=eval_state)


# ============================================================================
# 2. Natural-Language (EN + Kiswahili) -> JsonLogic Compiler
# ============================================================================

_CROP_MAP: Tuple[Tuple[str, str], ...] = (
    ("avocado", "avocado"),
    ("parachichi", "avocado"),
    ("macadamia", "macadamia"),
    ("makadamia", "macadamia"),
    ("coffee", "coffee"),
    ("kahawa", "coffee"),
    ("mango", "mango"),
    ("embe", "mango"),
    ("sunflower", "sunflower"),
    ("alizeti", "sunflower"),
    ("citrus", "citrus"),
    ("machungwa", "citrus"),
)

_SW_MARKERS = (
    "niarifu",
    "nikumbushe",
    "nitumie",
    "kitalu",
    "mzinga",
    "mizinga",
    "uzito",
    "upepo",
    "joto",
    "baridi",
    "mvua",
    "uchavushaji",
    "parachichi",
    "makadamia",
    "kahawa",
    "kundi",
    "nyuki",
    "kuhama",
    "malisho",
    "maua",
    "ukosefu",
    "kiswahili",
    "swahili",
)


def _extract_farm_block(raw: str) -> Optional[str]:
    m = re.search(r"\b(?:block|kitalu)\s+([A-Za-z0-9_-]{1,20})\b", raw, flags=re.IGNORECASE)
    if not m:
        return None
    token = m.group(1).strip()
    if len(token) == 1 and token.isalpha():
        token = token.upper()
    return f"Block {token}"


def _extract_crops(low: str) -> List[str]:
    found: List[str] = []
    for kw, canonical in _CROP_MAP:
        if re.search(rf"\b{re.escape(kw)}\b", low) and canonical not in found:
            found.append(canonical)
    return found


def _has_event_or_connector(low: str) -> bool:
    # Remove "cropA or cropB" phrases so crop alternatives don't force an OR over events.
    cleaned = re.sub(
        r"\b(?:avocado|parachichi|macadamia|makadamia|coffee|kahawa|mango|embe|sunflower|alizeti|citrus|machungwa)"
        r"\s+(?:or|au|ama)\s+"
        r"(?:avocado|parachichi|macadamia|makadamia|coffee|kahawa|mango|embe|sunflower|alizeti|citrus|machungwa)\b",
        " ",
        low,
    )
    return bool(re.search(r"\b(?:or|au|ama)\b", cleaned))


def compile_nl_to_jsonlogic(rule_text: str) -> Dict[str, Any]:
    """
    Compile plain-text English or Kiswahili farm/apiary/pollination instructions
    into a validated JsonLogic AST and structured automation metadata.
    """
    raw = re.sub(r"\s+", " ", (rule_text or "").strip())
    low = raw.lower()
    if not raw:
        raise ValueError("rule_text is required")

    language = "sw" if any(re.search(rf"\b{re.escape(m)}\b", low) for m in _SW_MARKERS) else "en"
    if "english" in low and "kiswahili" not in low and "swahili" not in low:
        language = "en"

    channel_pref = "auto"
    for ch in ("whatsapp", "telegram", "imessage", "sms"):
        if re.search(rf"\b{ch}\b", low):
            channel_pref = ch
            break

    target_recipient = "owner"
    if "orchard manager" in low or "meneja wa shamba" in low:
        target_recipient = "orchard_manager"
    elif "agronomist" in low or "mtaalamu wa kilimo" in low:
        target_recipient = "agronomist"
    elif "cooperative" in low or "ushirika" in low:
        target_recipient = "cooperative"

    farm_block = _extract_farm_block(raw)
    crops = _extract_crops(low)

    scope_clauses: List[Dict[str, Any]] = []
    event_clauses: List[Dict[str, Any]] = []
    condition_json: Dict[str, Any] = {}
    detected_signals: List[str] = []

    if farm_block:
        scope_clauses.append({"==": [{"var": "block"}, farm_block]})
        condition_json["block"] = farm_block
        detected_signals.append("farm_block")

    # Bloom stage scope (EN + SW)
    if re.search(r"\b(?:peak\s+bloom|peak\b.*\bbloom|wakati\s+wa\s+maua|kilele\s+cha\s+maua)\b", low):
        scope_clauses.append({"==": [{"var": "bloom_stage"}, "peak"]})
        condition_json["bloom_stage"] = "peak"
        detected_signals.append("peak_bloom")
    elif "bloom" in low or "maua" in low:
        scope_clauses.append({"in": [{"var": "bloom_stage"}, ["early", "peak"]]})
        condition_json["bloom_stage"] = "active"
        detected_signals.append("bloom_window")

    if crops:
        if len(crops) == 1:
            scope_clauses.append({"==": [{"var": "crop"}, crops[0]]})
        else:
            scope_clauses.append({"in": [{"var": "crop"}, crops]})
        condition_json["crops"] = crops
        detected_signals.append("crop_filter")

    # 1. Weight drop (EN + SW)
    weight_m = re.search(
        r"(?:drops?|loses?|decreases?|down|uzito\s+(?:wa\s+\w+\s+)?(?:ukishuka|ukipungua|chini\s+ya|zaidi\s+ya))"
        r"(?:\s+(?:more\s+than|by|over|zaidi\s+ya|>=|>))?\s*(\d+(?:\.\d+)?)\s*kg",
        low,
    )
    if not weight_m and ("weight" in low or "uzito" in low) and any(
        w in low for w in ("drop", "loss", "ukishuka", "ukipungua", "pungua")
    ):
        weight_m = re.search(r"(\d+(?:\.\d+)?)\s*kg", low)
    if weight_m:
        drop_kg = round(abs(float(weight_m.group(1))), 3)
        event_clauses.append(
            {
                "or": [
                    {"<=": [{"var": "weight_delta_24h_kg"}, -drop_kg]},
                    {">": [{"var": "weight_drop_24h_kg"}, drop_kg]},
                ]
            }
        )
        condition_json["weight_delta_24h_kg_lte"] = -drop_kg
        condition_json["weight_drop_24h_kg_gt"] = drop_kg
        detected_signals.append("weight_drop")

    # 2. Acoustic swarming / queenless / absconding vs FrameSense visual swarm (EN + SW)
    has_explicit_acoustic = any(k in low for k in ("acoustic", "edgesound", "piping", "queenless"))
    has_visual_swarm_phrase = any(
        k in low for k in ("swarm signal", "swarm_signal_active", "visual swarm", "framesense swarm")
    )
    has_framesense_context = any(
        k in low
        for k in (
            "queen cell",
            "queen cup",
            "framesense",
            "comb",
            "drone brood",
            "brood solidity",
            "food store",
            "honey store",
            "deformed wing",
            "dwv",
            "varroa",
        )
    )
    if has_visual_swarm_phrase and not has_explicit_acoustic:
        event_clauses.append({"==": [{"var": "swarm_signal_active"}, True]})
        condition_json["swarm_signal_active"] = True
        detected_signals.append("swarm_signal")
    elif any(
        k in low
        for k in ("swarming", "swarm", "acoustic", "edgesound", "piping", "kundi", "kuhama")
    ):
        if has_framesense_context and not has_explicit_acoustic:
            if "queen cell" not in low and "queen cup" not in low:
                event_clauses.append({"==": [{"var": "swarm_signal_active"}, True]})
                condition_json["swarm_signal_active"] = True
                detected_signals.append("swarm_signal")
        elif "queenless" in low:
            event_clauses.append(
                {"in": [{"var": "acoustic_event"}, ["queenless", "roaring", "distress"]]}
            )
            detected_signals.append("acoustic_queenless")
        else:
            event_clauses.append(
                {"in": [{"var": "acoustic_event"}, list(SWARMING_ACOUSTIC_EVENTS)]}
            )
            detected_signals.append("acoustic_swarming")

    # 3. Foraging / pollination drop (EN + SW)
    if any(k in low for k in ("foraging", "pollination", "uchavushaji")) and any(
        k in low for k in ("drop", "low", "decline", "ukishuka", "pungua", "chini", "slow")
    ):
        foraging_m = re.search(r"(?:below|under|<|<=|chini\s+ya)\s*(0\.\d+|\d+(?:\.\d+)?)", low)
        threshold = float(foraging_m.group(1)) if foraging_m else 0.6
        event_clauses.append(
            {
                "or": [
                    {"==": [{"var": "foraging_drop"}, True]},
                    {"<": [{"var": "foraging_activity_index"}, threshold]},
                ]
            }
        )
        condition_json["foraging_activity_index_lt"] = threshold
        detected_signals.append("foraging_drop")

    # 4. Brood temperature & swing
    brood_swing_m = re.search(
        r"brood\s+temp(?:erature)?\s+swing\s*(?:>|>=|exceeds?|above|over)?\s*(\d+(?:\.\d+)?)",
        low,
    )
    if brood_swing_m:
        swing_val = float(brood_swing_m.group(1))
        event_clauses.append({">": [{"var": "brood_temp_swing_c"}, swing_val]})
        condition_json["brood_temp_swing_c_gt"] = swing_val
        detected_signals.append("brood_temp_swing")

    brood_low_m = re.search(
        r"brood\s+temp(?:erature)?\s*(?:drops?\s+below|below|under|<|<=)\s*(-?\d+(?:\.\d+)?)",
        low,
    )
    if brood_low_m:
        b_low = float(brood_low_m.group(1))
        event_clauses.append({"<": [{"var": "brood_temp_c"}, b_low]})
        condition_json["brood_temp_c_lt"] = b_low
        detected_signals.append("brood_temp_low")

    brood_high_m = re.search(
        r"brood\s+temp(?:erature)?\s*(?:exceeds?|above|over|>=|>)\s*(-?\d+(?:\.\d+)?)",
        low,
    )
    if brood_high_m:
        b_high = float(brood_high_m.group(1))
        event_clauses.append({">": [{"var": "brood_temp_c"}, b_high]})
        condition_json["brood_temp_c_gt"] = b_high
        detected_signals.append("brood_temp_high")

    # 5. Weather thresholds (wind, temp, rain) (EN + SW)
    wind_m = re.search(
        r"\b(?:wind(?:\s+speed)?|upepo)\s*(?:exceeds?|above|over|greater\s+than|unapozidi|ukizidi|zaidi\s+ya|juu\s+ya|>=|>)\s*(\d+(?:\.\d+)?)",
        low,
    )
    if wind_m:
        w_val = float(wind_m.group(1))
        event_clauses.append({">=": [{"var": "wind_kph"}, w_val]})
        condition_json["wind_kph_gte"] = w_val
        detected_signals.append("wind_kph")

    if "brood" not in low:
        temp_high_m = re.search(
            r"\b(?:temp(?:erature)?|joto)\s*(?:exceeds?|above|over|greater\s+than|linapozidi|likizidi|zaidi\s+ya|juu\s+ya|>=|>)\s*(-?\d+(?:\.\d+)?)",
            low,
        )
        if temp_high_m:
            t_hi = float(temp_high_m.group(1))
            event_clauses.append({">=": [{"var": "temp_c"}, t_hi]})
            condition_json["temp_c_gte"] = t_hi
            detected_signals.append("temp_high")

        temp_low_m = re.search(
            r"\b(?:temp(?:erature)?|joto|baridi)\s*(?:drops?\s+below|below|under|less\s+than|likishuka\s+chini\s+ya|chini\s+ya|<|<=)\s*(-?\d+(?:\.\d+)?)",
            low,
        )
        if temp_low_m:
            t_lo = float(temp_low_m.group(1))
            event_clauses.append({"<": [{"var": "temp_c"}, t_lo]})
            condition_json["temp_c_lt"] = t_lo
            detected_signals.append("temp_low")
        elif re.search(r"\bbaridi\b", low) and "temp_high" not in detected_signals:
            event_clauses.append({"<": [{"var": "temp_c"}, 12.0]})
            condition_json["temp_c_lt"] = 12.0
            detected_signals.append("temp_low")

    rain_m = re.search(
        r"\b(?:rain|precip(?:itation)?|mvua)\s*(?:exceeds?|above|over|inapozidi|ikizidi|zaidi\s+ya|juu\s+ya|>=|>)\s*(\d+(?:\.\d+)?)",
        low,
    )
    if rain_m:
        r_val = float(rain_m.group(1))
        event_clauses.append({">=": [{"var": "precip_mm"}, r_val]})
        condition_json["precip_mm_gte"] = r_val
        detected_signals.append("precip_mm")

    # 6. Varroa mites
    varroa_m = re.search(
        r"varroa(?:_per_100_bees|_mites_per_100|\s+mites?)?(?:\s+per\s+100(?:\s+bees)?)?\s*(?:exceeds?|above|over|reaches?|>=|>)\s*(\d+(?:\.\d+)?)",
        low,
    )
    if varroa_m or "varroa" in low:
        v_val = float(varroa_m.group(1)) if varroa_m else 3.0
        if varroa_m:
            event_clauses.append(
                {
                    "or": [
                        {">=": [{"var": "varroa_per_100_bees"}, v_val]},
                        {">=": [{"var": "varroa_mites_per_100"}, v_val]},
                    ]
                }
            )
        else:
            event_clauses.append(
                {
                    "or": [
                        {">=": [{"var": "varroa_mites_per_100"}, v_val]},
                        {">=": [{"var": "varroa_per_100_bees"}, v_val]},
                        {"in": [{"var": "pathology"}, ["varroa", "varroa_mite"]]},
                    ]
                }
            )
        condition_json["varroa_mites_per_100_gte"] = v_val
        condition_json["varroa_per_100_bees_gte"] = v_val
        detected_signals.append("varroa")

    # 6b. FrameSense comb / swarm / brood / food store signals
    queen_cup_m = re.search(
        r"queen\s+cups?(?:\s*(?:>=|>|exceeds?|above|over|reaches?|at\s+least)\s*(\d+(?:\.\d+)?))?",
        low,
    )
    if queen_cup_m:
        cup_val = int(float(queen_cup_m.group(1))) if queen_cup_m.group(1) else 1
        event_clauses.append({">=": [{"var": "queen_cup_count"}, cup_val]})
        condition_json["queen_cup_count_gte"] = cup_val
        detected_signals.append("queen_cups")

    capped_qc_m = re.search(
        r"capped\s+queen\s+cells?(?:\s*(?:>=|>|exceeds?|above|over|reaches?|at\s+least)\s*(\d+(?:\.\d+)?))?",
        low,
    )
    if not capped_qc_m and "queen cup" not in low:
        capped_qc_m = re.search(
            r"(?:(\d+)\s*(?:\+|or\s+more)?\s+)?queen\s+cells?(?:\s*(?:>=|>|exceeds?|above|over|reaches?|at\s+least)\s*(\d+(?:\.\d+)?))?",
            low,
        )
    if capped_qc_m:
        raw_num = next((g for g in capped_qc_m.groups() if g), None)
        qc_val = int(float(raw_num)) if raw_num else 1
        event_clauses.append({">=": [{"var": "capped_queen_cell_count"}, qc_val]})
        condition_json["capped_queen_cell_count_gte"] = qc_val
        detected_signals.append("capped_queen_cells")

    food_low_m = re.search(
        r"(?:food|honey)\s+stores?\s*(?:drops?\s+below|below|under|less\s+than|<|<=)\s*(\d+(?:\.\d+)?)\s*%?",
        low,
    )
    food_high_m = re.search(
        r"(?:food|honey)\s+stores?\s*(?:exceeds?|above|over|>=|>)\s*(\d+(?:\.\d+)?)\s*%?",
        low,
    )
    if food_low_m:
        fs_val = float(food_low_m.group(1))
        event_clauses.append({"<": [{"var": "food_stores_pct"}, fs_val]})
        condition_json["food_stores_pct_lt"] = fs_val
        detected_signals.append("food_stores")
    elif food_high_m:
        fs_hi = float(food_high_m.group(1))
        event_clauses.append({">=": [{"var": "food_stores_pct"}, fs_hi]})
        condition_json["food_stores_pct_gte"] = fs_hi
        detected_signals.append("food_stores")

    brood_sol_low_m = re.search(
        r"brood\s+solidity\s*(?:drops?\s+below|below|under|less\s+than|<|<=)\s*(\d+(?:\.\d+)?)\s*%?",
        low,
    )
    brood_sol_high_m = re.search(
        r"brood\s+solidity\s*(?:exceeds?|above|over|>=|>)\s*(\d+(?:\.\d+)?)\s*%?",
        low,
    )
    if brood_sol_low_m:
        bs_val = float(brood_sol_low_m.group(1))
        event_clauses.append({"<": [{"var": "brood_solidity_pct"}, bs_val]})
        condition_json["brood_solidity_pct_lt"] = bs_val
        detected_signals.append("brood_solidity")
    elif brood_sol_high_m:
        bs_hi = float(brood_sol_high_m.group(1))
        event_clauses.append({">=": [{"var": "brood_solidity_pct"}, bs_hi]})
        condition_json["brood_solidity_pct_gte"] = bs_hi
        detected_signals.append("brood_solidity")

    dwv_m = re.search(
        r"(?:deformed[\s_]+wing(?:\s+bees?)?|dwv)(?:\s*(?:>=|>|exceeds?|above|reaches?|at\s+least)\s*(\d+(?:\.\d+)?))?",
        low,
    )
    if dwv_m:
        dwv_val = int(float(dwv_m.group(1))) if dwv_m.group(1) else 1
        event_clauses.append({">=": [{"var": "deformed_wing_bee_count"}, dwv_val]})
        condition_json["deformed_wing_bee_count_gte"] = dwv_val
        detected_signals.append("deformed_wing")

    # 7. NDVI / Forage dearth
    ndvi_low_m = re.search(r"\bndvi\s*(?:drops?\s+below|below|under|chini\s+ya|<|<=)\s*(0\.\d+|\d+(?:\.\d+)?)", low)
    ndvi_high_m = re.search(r"\bndvi\s*(?:exceeds?|above|over|>=|>)\s*(0\.\d+|\d+(?:\.\d+)?)", low)
    if ndvi_low_m or any(k in low for k in ("forage dearth", "dearth", "ukosefu wa malisho", "ukame wa malisho")):
        ndvi_thr = float(ndvi_low_m.group(1)) if ndvi_low_m else 0.30
        event_clauses.append(
            {
                "or": [
                    {"<": [{"var": "ndvi"}, ndvi_thr]},
                    {"==": [{"var": "forage_dearth_risk"}, "high"]},
                ]
            }
        )
        condition_json["ndvi_lt"] = ndvi_thr
        condition_json["dearth_risk"] = "high"
        detected_signals.append("forage_dearth")
    elif ndvi_high_m:
        ndvi_hi = float(ndvi_high_m.group(1))
        event_clauses.append({">=": [{"var": "ndvi"}, ndvi_hi]})
        condition_json["ndvi_gte"] = ndvi_hi
        detected_signals.append("ndvi_high")

    # 8. Soil moisture
    soil_m = re.search(
        r"(?:soil\s+moisture|unyevu\s+wa\s+udongo)\s*(?:drops?\s+below|below|under|chini\s+ya|<|<=)\s*(\d+(?:\.\d+)?)\s*%?",
        low,
    )
    if soil_m:
        s_val = float(soil_m.group(1))
        event_clauses.append({"<": [{"var": "soil_moisture_pct"}, s_val]})
        condition_json["soil_moisture_pct_lt"] = s_val
        detected_signals.append("soil_moisture")

    # Build event expression
    event_expr: Optional[Dict[str, Any]] = None
    if len(event_clauses) == 1:
        event_expr = event_clauses[0]
    elif len(event_clauses) > 1:
        if _has_event_or_connector(low):
            # Flatten nested top-level "or" clauses (like weight_drop's dual representation) for cleaner AST
            flat_or: List[Dict[str, Any]] = []
            for cl in event_clauses:
                if len(cl) == 1 and "or" in cl and isinstance(cl["or"], list):
                    flat_or.extend(cl["or"])
                else:
                    flat_or.append(cl)
            event_expr = {"or": flat_or}
        else:
            event_expr = {"and": event_clauses}

    # Combine scope + event into JsonLogic AST
    all_parts: List[Dict[str, Any]] = [*scope_clauses]
    if event_expr is not None:
        all_parts.append(event_expr)

    if len(all_parts) == 1:
        jsonlogic_ast = all_parts[0]
    elif len(all_parts) > 1:
        jsonlogic_ast = {"and": all_parts}
    else:
        # Schedule / general fallback
        sched_hr = 7
        time_m = re.search(r"\b(?:(?:at|saa)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b", low)
        if time_m:
            hr = int(time_m.group(1))
            ampm = (time_m.group(3) or "").lower()
            if ampm == "pm" and hr < 12:
                hr += 12
            elif ampm == "am" and hr == 12:
                hr = 0
            if 0 <= hr <= 23:
                sched_hr = hr
        jsonlogic_ast = {"==": [{"var": "schedule_hour"}, sched_hr]}
        detected_signals.append("schedule")

    ok, err = validate_jsonlogic(jsonlogic_ast)
    if not ok:
        raise ValueError(f"Compiled JsonLogic failed validation: {err}")

    # Determine DB-safe trigger_type & action_type
    framesense_signals = {
        "varroa",
        "deformed_wing",
        "capped_queen_cells",
        "queen_cups",
        "food_stores",
        "brood_solidity",
        "swarm_signal",
    }
    if any(s in detected_signals for s in ("wind_kph", "temp_high", "temp_low", "precip_mm")) and not any(
        s in detected_signals
        for s in ("weight_drop", "acoustic_swarming", "acoustic_queenless", *framesense_signals)
    ):
        trigger_type = "weather_threshold"
    elif any(s in detected_signals for s in ("forage_dearth", "ndvi_high", "foraging_drop")):
        trigger_type = "forage_dearth"
    elif any(s in detected_signals for s in framesense_signals) and not any(
        s in detected_signals
        for s in ("weight_drop", "acoustic_swarming", "acoustic_queenless", "soil_moisture")
    ):
        trigger_type = "vision_pathology"
    elif detected_signals == ["schedule"]:
        trigger_type = "schedule"
    else:
        trigger_type = "webhook_event"

    action_type = "send_briefing" if trigger_type == "schedule" else "send_alert"

    signal_summary = ", ".join(detected_signals) if detected_signals else "schedule"
    human_summary = (
        f"Triggers {action_type} via {channel_pref} for {target_recipient}"
        + (f" in {farm_block}" if farm_block else "")
        + f" when signals match ({signal_summary})."
    )

    return {
        "rule_text": raw,
        "jsonlogic_json": jsonlogic_ast,
        "trigger_type": trigger_type,
        "action_type": action_type,
        "channel_preference": channel_pref,
        "farm_block": farm_block,
        "target_recipient": target_recipient,
        "condition_json": condition_json,
        "human_summary": human_summary,
        "detected_signals": detected_signals,
        "language": language,
    }


# ============================================================================
# 2b. FrameSense v2 Diagnostic Context Builder, Guardrails & Recipe Evaluator
# ============================================================================

_FRAMESENSE_PASS3_PEST_LABELS = frozenset(
    {
        "varroa_mite",
        "varroa",
        "deformed_wing_bee",
        "abnormal_larva",
        "queen_cup",
        "capped_queen_cell",
        "queen_bee",
    }
)


def _var_path_matches_set(path: str, vars_set: Collection[str]) -> bool:
    if path in vars_set:
        return True
    parts = path.split(".")
    if any(part in vars_set for part in parts):
        return True
    for suffix, flat_alias in _FRAMESENSE_DOTTED_PEST_SUFFIXES:
        if flat_alias in vars_set and (path == suffix or path.endswith(f".{suffix}")):
            return True
    return False


def rule_references_vars(rule: Any, vars_set: Collection[str]) -> bool:
    """Return True if a JsonLogic AST references any variable name in `vars_set`."""
    if not vars_set:
        return False
    if isinstance(rule, list):
        return any(rule_references_vars(item, vars_set) for item in rule)
    if not isinstance(rule, dict):
        return False

    if "var" in rule:
        raw_arg = rule["var"]
        if isinstance(raw_arg, list):
            path = raw_arg[0] if raw_arg else None
            if isinstance(path, str) and path and _var_path_matches_set(path, vars_set):
                return True
            if len(raw_arg) > 1 and rule_references_vars(raw_arg[1], vars_set):
                return True
        elif isinstance(raw_arg, str) and raw_arg:
            if _var_path_matches_set(raw_arg, vars_set):
                return True

    if "missing" in rule:
        raw_missing = rule["missing"]
        keys = [raw_missing] if isinstance(raw_missing, str) else (raw_missing if isinstance(raw_missing, list) else [])
        for key in keys:
            if isinstance(key, str) and key and _var_path_matches_set(key, vars_set):
                return True

    if "missing_some" in rule:
        raw_ms = rule["missing_some"]
        if isinstance(raw_ms, list) and len(raw_ms) >= 2 and isinstance(raw_ms[1], list):
            for key in raw_ms[1]:
                if isinstance(key, str) and key and _var_path_matches_set(key, vars_set):
                    return True

    for key, val in rule.items():
        if key in ("var", "missing", "missing_some"):
            continue
        if rule_references_vars(val, vars_set):
            return True
    return False


def build_framesense_rule_context(
    diagnostics: Mapping[str, Any],
    *,
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    block: Optional[str] = None,
) -> Dict[str, Any]:
    """Flatten FrameSense v2 `diagnostics` into top-level JsonLogic variables while preserving `diagnostics`."""
    diag = dict(diagnostics or {})
    issues = diag.get("issues") if isinstance(diag.get("issues"), Mapping) else {}
    issue_counts = issues.get("counts") if isinstance(issues.get("counts"), Mapping) else {}
    issue_detections = issues.get("detections") if isinstance(issues.get("detections"), list) else []
    varroa_info = issues.get("varroa_mite") if isinstance(issues.get("varroa_mite"), Mapping) else {}
    adult_bees = diag.get("adult_bees") if isinstance(diag.get("adult_bees"), Mapping) else {}
    swarm_signals = (
        diag.get("swarm_visual_signals")
        if isinstance(diag.get("swarm_visual_signals"), Mapping)
        else {}
    )
    cell_counts = diag.get("cell_counts") if isinstance(diag.get("cell_counts"), Mapping) else {}

    tier = str(diag.get("tier") or "").strip()
    resolution_mode = str(diag.get("resolution_mode") or "").strip()
    pest_status = str(diag.get("pest_screening_status") or "").strip().upper()
    insufficient_res = pest_status in ("INSUFFICIENT_RESOLUTION", "REJECTED")

    raw_varroa_per_100 = varroa_info.get("per_100_bees")
    if raw_varroa_per_100 is None and not insufficient_res:
        raw_varroa_per_100 = (
            diag.get("varroa_per_100_bees")
            if diag.get("varroa_per_100_bees") is not None
            else diag.get("varroa_mites_per_100")
        )
    varroa_per_100 = None if insufficient_res else _to_number(raw_varroa_per_100)

    varroa_count = int(
        _to_number(
            varroa_info.get("count")
            if varroa_info.get("count") is not None
            else (issue_counts.get("varroa_mite") if issue_counts.get("varroa_mite") is not None else diag.get("varroa_mite_count"))
        )
        or 0
    )
    deformed_wing_count = int(
        _to_number(
            issue_counts.get("deformed_wing_bee")
            if issue_counts.get("deformed_wing_bee") is not None
            else diag.get("deformed_wing_bee_count")
        )
        or 0
    )
    abnormal_larva_count = int(
        _to_number(
            issue_counts.get("abnormal_larva")
            if issue_counts.get("abnormal_larva") is not None
            else diag.get("abnormal_larva_count")
        )
        or 0
    )
    queen_cup_count = int(
        _to_number(
            swarm_signals.get("queen_cup_count")
            if swarm_signals.get("queen_cup_count") is not None
            else (issue_counts.get("queen_cup") if issue_counts.get("queen_cup") is not None else diag.get("queen_cup_count"))
        )
        or 0
    )
    capped_queen_cell_count = int(
        _to_number(
            swarm_signals.get("capped_queen_cell_count")
            if swarm_signals.get("capped_queen_cell_count") is not None
            else (
                issue_counts.get("capped_queen_cell")
                if issue_counts.get("capped_queen_cell") is not None
                else diag.get("capped_queen_cell_count")
            )
        )
        or 0
    )
    queen_present = bool(
        swarm_signals.get(
            "queen_present",
            diag.get("queen_present", bool((_to_number(issue_counts.get("queen_bee")) or 0) > 0)),
        )
    )
    drone_brood_pct = float(
        _to_number(
            swarm_signals.get("drone_brood_pct")
            if swarm_signals.get("drone_brood_pct") is not None
            else diag.get("drone_brood_pct")
        )
        or 0.0
    )
    swarm_signal_active = bool(
        swarm_signals.get(
            "swarm_signal_active",
            diag.get("swarm_signal_active", capped_queen_cell_count > 0 or queen_cup_count >= 2),
        )
    )
    food_stores_pct = float(_to_number(diag.get("food_stores_pct")) or 0.0)
    brood_solidity_pct = float(_to_number(diag.get("brood_solidity_pct")) or 0.0)
    adult_bee_count = int(
        _to_number(
            adult_bees.get("count") if adult_bees.get("count") is not None else diag.get("adult_bee_count")
        )
        or 0
    )
    bee_coverage_pct = float(
        _to_number(
            adult_bees.get("bee_coverage_pct")
            if adult_bees.get("bee_coverage_pct") is not None
            else diag.get("bee_coverage_pct")
        )
        or 0.0
    )
    triage_required = bool(diag.get("triage_required", False))
    eggs_val = int(_to_number(cell_counts.get("eggs") if cell_counts else diag.get("eggs")) or 0)

    pathology: List[str] = []
    if not insufficient_res:
        for label, count in issue_counts.items():
            if (_to_number(count) or 0) > 0 and str(label) not in pathology:
                pathology.append(str(label))
        for det in issue_detections:
            if isinstance(det, Mapping):
                lbl = str(det.get("label") or "").strip()
                if lbl and lbl not in pathology:
                    pathology.append(lbl)
        raw_path = diag.get("pathology")
        if isinstance(raw_path, list):
            for item in raw_path:
                s = str(item or "").strip()
                if s and s not in pathology:
                    pathology.append(s)
        elif isinstance(raw_path, str) and raw_path.strip() and raw_path.strip() not in pathology:
            pathology.append(raw_path.strip())
    else:
        raw_path = diag.get("pathology")
        if isinstance(raw_path, list):
            for item in raw_path:
                s = str(item or "").strip()
                if s and s.lower() not in _FRAMESENSE_PASS3_PEST_LABELS and s not in pathology:
                    pathology.append(s)

    resolved_hive_id = hive_id or diag.get("hive_id")
    resolved_hive_name = hive_name or diag.get("hive_name") or diag.get("hive_code")
    resolved_block = block or diag.get("block") or diag.get("farm_block")

    ctx: Dict[str, Any] = {
        "tier": tier,
        "resolution_mode": resolution_mode,
        "pest_screening_status": pest_status,
        "varroa_per_100_bees": varroa_per_100,
        "varroa_mites_per_100": varroa_per_100,
        "varroa_mite_count": varroa_count,
        "deformed_wing_bee_count": deformed_wing_count,
        "abnormal_larva_count": abnormal_larva_count,
        "queen_cup_count": queen_cup_count,
        "capped_queen_cell_count": capped_queen_cell_count,
        "queen_present": queen_present,
        "drone_brood_pct": drone_brood_pct,
        "swarm_signal_active": swarm_signal_active,
        "food_stores_pct": food_stores_pct,
        "brood_solidity_pct": brood_solidity_pct,
        "adult_bee_count": adult_bee_count,
        "bee_coverage_pct": bee_coverage_pct,
        "triage_required": triage_required,
        "eggs": eggs_val,
        "pathology": pathology,
        "diagnostics": diag,
    }
    if resolved_hive_id is not None:
        ctx["hive_id"] = resolved_hive_id
    if resolved_hive_name is not None:
        ctx["hive_name"] = resolved_hive_name
    if resolved_block is not None:
        ctx["block"] = resolved_block
    return ctx


def _format_framesense_whatsapp_alert(
    recipe: Mapping[str, Any],
    ctx: Mapping[str, Any],
    *,
    language: str = "en",
) -> str:
    lang = "sw" if str(language or "en").lower().startswith("sw") else "en"
    recipe_name = str(recipe.get("name") or "FrameSense Alert").strip()
    hive_label = str(ctx.get("hive_name") or ctx.get("hive_id") or "Primary Hive")
    block_label = str(ctx.get("block") or "").strip()
    loc_str = f"{hive_label} ({block_label})" if block_label else hive_label

    facts: List[str] = []
    v_100 = ctx.get("varroa_per_100_bees")
    if v_100 is not None and float(v_100) > 0:
        facts.append(f"Varroa {v_100}/100 bees")
    if int(ctx.get("deformed_wing_bee_count") or 0) > 0:
        facts.append(f"DWV={ctx['deformed_wing_bee_count']}")
    if int(ctx.get("capped_queen_cell_count") or 0) > 0:
        facts.append(f"Capped Queen Cells={ctx['capped_queen_cell_count']}")
    if int(ctx.get("queen_cup_count") or 0) > 0:
        facts.append(f"Queen Cups={ctx['queen_cup_count']}")
    if ctx.get("food_stores_pct") is not None:
        facts.append(f"Food Stores={ctx['food_stores_pct']}%")
    if ctx.get("brood_solidity_pct") is not None:
        facts.append(f"Brood Solidity={ctx['brood_solidity_pct']}%")
    if ctx.get("triage_required"):
        facts.append("Triage Review" if lang == "en" else "Ukaguzi wa Triage")
    fact_line = ", ".join(facts) if facts else "FrameSense condition matched"

    if lang == "sw":
        return (
            f"🐝 *Tahadhari ya FrameSense — {recipe_name}*\n"
            f"• *Mzinga*: {loc_str}\n"
            f"• *Vipimo*: {fact_line}\n"
            "• *Hatua*: Kagua mzinga mapema na uthibitishe matokeo."
        )
    return (
        f"🐝 *FrameSense Alert — {recipe_name}*\n"
        f"• *Hive*: {loc_str}\n"
        f"• *Metrics*: {fact_line}\n"
        "• *Action*: Inspect the hive promptly and log follow-up."
    )


def evaluate_framesense_recipes(
    recipes: Sequence[Mapping[str, Any]],
    diagnostics: Mapping[str, Any],
    *,
    language: str = "en",
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    block: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Evaluate active farmer-created JsonLogic recipes against FrameSense v2 `diagnostics`."""
    eval_ctx = build_framesense_rule_context(
        diagnostics,
        hive_id=hive_id,
        hive_name=hive_name,
        block=block,
    )
    pest_status = str(eval_ctx.get("pest_screening_status") or "").upper()
    tier = str(eval_ctx.get("tier") or "").upper()

    evaluations: List[Dict[str, Any]] = []
    for recipe in recipes:
        if not isinstance(recipe, Mapping):
            continue
        if recipe.get("enabled") is False:
            continue

        rid = str(recipe.get("id") or recipe.get("slug") or "")
        rname = str(recipe.get("name") or "FrameSense Recipe")
        act_pay = recipe.get("action_payload") if isinstance(recipe.get("action_payload"), Mapping) else {}
        rec_lang = str(act_pay.get("language") or language or "en")

        cond = recipe.get("condition_json") if isinstance(recipe.get("condition_json"), Mapping) else {}
        jl_rule = recipe.get("jsonlogic_json") or cond.get("jsonlogic")
        if not isinstance(jl_rule, dict) or not jl_rule:
            nl_text = str(recipe.get("natural_language_rule") or "").strip()
            if nl_text:
                try:
                    jl_rule = compile_nl_to_jsonlogic(nl_text).get("jsonlogic_json")
                except Exception:
                    jl_rule = None

        if not isinstance(jl_rule, dict) or not jl_rule:
            evaluations.append(
                {
                    "recipe_id": rid,
                    "name": rname,
                    "matched": False,
                    "reason": "missing_jsonlogic",
                    "message": "",
                    "whatsapp_message": "",
                    "language": rec_lang,
                }
            )
            continue

        if tier == "REJECTED" or pest_status == "REJECTED":
            evaluations.append(
                {
                    "recipe_id": rid,
                    "name": rname,
                    "matched": False,
                    "reason": "optical_gate_rejected",
                    "message": "",
                    "whatsapp_message": "",
                    "language": rec_lang,
                }
            )
            continue

        if pest_status == "INSUFFICIENT_RESOLUTION" and rule_references_vars(
            jl_rule, FRAMESENSE_PEST_SCREENING_VARS
        ):
            evaluations.append(
                {
                    "recipe_id": rid,
                    "name": rname,
                    "matched": False,
                    "reason": "insufficient_resolution",
                    "message": "",
                    "whatsapp_message": "",
                    "language": rec_lang,
                }
            )
            continue

        try:
            matched = bool(_truthy(evaluate_jsonlogic(jl_rule, eval_ctx)))
        except Exception:
            evaluations.append(
                {
                    "recipe_id": rid,
                    "name": rname,
                    "matched": False,
                    "reason": "jsonlogic_error",
                    "message": "",
                    "whatsapp_message": "",
                    "language": rec_lang,
                }
            )
            continue

        if not matched:
            evaluations.append(
                {
                    "recipe_id": rid,
                    "name": rname,
                    "matched": False,
                    "reason": "jsonlogic_not_matched",
                    "message": "",
                    "whatsapp_message": "",
                    "language": rec_lang,
                }
            )
            continue

        wa_msg = _format_framesense_whatsapp_alert(recipe, eval_ctx, language=rec_lang)
        evaluations.append(
            {
                "recipe_id": rid,
                "name": rname,
                "matched": True,
                "reason": "matched",
                "message": wa_msg,
                "whatsapp_message": wa_msg,
                "language": "sw" if rec_lang.lower().startswith("sw") else "en",
                "pest_screening_status": pest_status,
                "tier": tier,
            }
        )

    return evaluations


async def dispatch_framesense_recipe_alerts(
    user_id: str,
    diagnostics: Mapping[str, Any],
    *,
    recipes: Optional[Sequence[Mapping[str, Any]]] = None,
    language: str = "en",
    hive_id: Optional[str] = None,
    hive_name: Optional[str] = None,
    block: Optional[str] = None,
    dry_run: bool = True,
    phone_e164: Optional[str] = None,
) -> Dict[str, Any]:
    """Evaluate recipes against FrameSense v2 `diagnostics` and format/dispatch WhatsApp alerts."""
    uid = str(user_id or "").strip()
    active_recipes = list(recipes) if recipes is not None else await list_recipes(uid)
    evaluations = evaluate_framesense_recipes(
        active_recipes,
        diagnostics,
        language=language,
        hive_id=hive_id,
        hive_name=hive_name,
        block=block,
    )
    matched = [ev for ev in evaluations if ev.get("matched")]

    if dry_run:
        alerts = [
            {
                **item,
                "channel": "whatsapp",
                "address": phone_e164 or "",
                "status": "dry_run",
            }
            for item in matched
        ]
        return {
            "ok": True,
            "user_id": uid,
            "dry_run": True,
            "dispatched": len(alerts),
            "matched_count": len(matched),
            "alerts": alerts,
            "evaluations": evaluations,
            "sensors_connected": False,
        }

    try:
        from api._ceba_recipes import _resolve_user_bindings_and_fallback
        from api._messaging_channels import send_channel_message
    except ImportError:
        from _ceba_recipes import _resolve_user_bindings_and_fallback  # type: ignore
        from _messaging_channels import send_channel_message  # type: ignore

    channel = "whatsapp"
    address = str(phone_e164 or "").strip()
    if not address and uid:
        bindings = await _resolve_user_bindings_and_fallback(uid)
        wa_binding = next((b for b in bindings if b.get("channel") == "whatsapp"), None)
        target_binding = wa_binding or (bindings[0] if bindings else None)
        if target_binding:
            channel = str(target_binding.get("channel") or "whatsapp")
            address = str(target_binding.get("address") or "").strip()

    alerts_out: List[Dict[str, Any]] = []
    dispatched = 0
    for item in matched:
        if not address:
            alerts_out.append({**item, "channel": channel, "address": "", "status": "no_verified_channel"})
            continue
        delivery = await send_channel_message(channel, address, item["whatsapp_message"])
        status = str(delivery.get("status") or ("dry_run" if delivery.get("dry_run") else "failed"))
        if status in ("sent", "delivered", "dry_run"):
            dispatched += 1
        alerts_out.append(
            {
                **item,
                "channel": channel,
                "address": address,
                "status": status,
                "delivery": delivery,
            }
        )

    return {
        "ok": True,
        "user_id": uid,
        "dry_run": False,
        "dispatched": dispatched,
        "matched_count": len(matched),
        "alerts": alerts_out,
        "evaluations": evaluations,
        "sensors_connected": False,
    }


# ============================================================================
# 3. Cooperative Recipe Sharing
# ============================================================================


def _generate_share_code() -> str:
    return f"CEBA-PACK-{secrets.token_hex(2).upper()}"


def _sanitize_pack(row: Dict[str, Any]) -> Dict[str, Any]:
    code = str(row.get("share_code") or "")
    clone_count = int(row.get("clone_count") or 0)
    if code in _MEM_STARTER_CLONE_COUNTS:
        clone_count = max(clone_count, _MEM_STARTER_CLONE_COUNTS[code])
    return {
        "id": row.get("id"),
        "user_id": row.get("user_id"),
        "share_code": code,
        "title": row.get("title"),
        "description": row.get("description"),
        "crop_type": row.get("crop_type"),
        "season_tag": row.get("season_tag"),
        "rules_json": row.get("rules_json") if isinstance(row.get("rules_json"), list) else [],
        "jsonlogic_json": row.get("jsonlogic_json") if isinstance(row.get("jsonlogic_json"), dict) else {},
        "version": row.get("version") or "1.0.0",
        "is_public": bool(row.get("is_public", True)),
        "is_starter": bool(row.get("is_starter", False)),
        "clone_count": clone_count,
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
    }


async def publish_shared_recipe_pack(
    user_id: str,
    recipe_id: str,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Publish one of the user's recipes as a shareable `CEBA-PACK-XXXX` cooperative pack."""
    uid = str(user_id or "").strip()
    rid = str(recipe_id or "").strip()
    if not uid or not rid:
        raise ValueError("user_id and recipe_id are required")

    recipes = await list_recipes(uid)
    recipe = next(
        (r for r in recipes if str(r.get("id") or "") == rid or (r.get("slug") and str(r.get("slug")) == rid)),
        None,
    )
    if not recipe:
        raise LookupError(f"Recipe not found: {rid}")

    body = dict(payload or {})
    title = str(body.get("title") or recipe.get("name") or "Shared CEBA Recipe Pack").strip()[:140]
    if not title:
        raise ValueError("title cannot be empty")

    # Derive JsonLogic from recipe if not already present
    rule_jsonlogic = recipe.get("jsonlogic_json")
    if not isinstance(rule_jsonlogic, dict) or not rule_jsonlogic:
        nl = str(recipe.get("natural_language_rule") or "").strip()
        if nl:
            try:
                rule_jsonlogic = compile_nl_to_jsonlogic(nl)["jsonlogic_json"]
            except Exception:
                rule_jsonlogic = {}
        if not rule_jsonlogic:
            rule_jsonlogic = {}

    share_code = _generate_share_code()
    while share_code in _MEM_SHARED_PACKS or share_code in _STARTER_PACKS_BY_CODE:
        share_code = _generate_share_code()

    now_iso = datetime.now(timezone.utc).isoformat()
    pack_rule = {
        "slug": recipe.get("slug"),
        "name": recipe.get("name"),
        "description": recipe.get("description"),
        "trigger_type": recipe.get("trigger_type") or "webhook_event",
        "condition_json": recipe.get("condition_json") or {},
        "jsonlogic_json": rule_jsonlogic,
        "natural_language_rule": recipe.get("natural_language_rule"),
        "action_type": recipe.get("action_type") or "send_alert",
        "action_payload": recipe.get("action_payload") or {},
        "schedule_hour": recipe.get("schedule_hour"),
        "cooldown_minutes": recipe.get("cooldown_minutes", 360),
    }

    record: Dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "user_id": uid,
        "share_code": share_code,
        "title": title,
        "description": body.get("description") or recipe.get("description") or recipe.get("natural_language_rule"),
        "crop_type": (str(body.get("crop_type")).strip().lower() if body.get("crop_type") else None),
        "season_tag": (str(body.get("season_tag")).strip().lower() if body.get("season_tag") else None),
        "rules_json": [pack_rule],
        "jsonlogic_json": rule_jsonlogic,
        "version": str(body.get("version") or "1.0.0").strip() or "1.0.0",
        "is_public": bool(body.get("is_public", True)),
        "clone_count": 0,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{sb_url}/rest/v1/ceba_shared_recipe_packs",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=record,
                )
                if resp.status_code < 400:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        record = data[0]
        except Exception as exc:
            logger.warning("Supabase publish_shared_recipe_pack failed: %s", exc)

    _MEM_SHARED_PACKS[share_code] = dict(record)
    _trim_shared_packs_mem()
    return _sanitize_pack(record)


async def list_shared_recipe_packs(
    user_id: str,
    crop_type: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Return built-in `COOP_STARTER_PACKS` plus public/user-owned shared recipe packs."""
    uid = str(user_id or "").strip()
    crop_filter = str(crop_type or "").strip().lower() or None

    by_code: Dict[str, Dict[str, Any]] = {}
    for starter in COOP_STARTER_PACKS:
        by_code[starter["share_code"]] = _sanitize_pack(starter)

    for code, mem_pack in _MEM_SHARED_PACKS.items():
        if mem_pack.get("is_public", True) or str(mem_pack.get("user_id") or "") == uid:
            by_code[code] = _sanitize_pack(mem_pack)

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            or_filter = f"(is_public.eq.true,user_id.eq.{uid})" if uid else "(is_public.eq.true)"
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_shared_recipe_packs?or={quote(or_filter, safe='().,=')}&order=created_at.desc&limit=100",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list):
                        for row in rows:
                            sc = str(row.get("share_code") or "").strip()
                            if sc:
                                by_code[sc] = _sanitize_pack(row)
        except Exception as exc:
            logger.warning("Supabase list_shared_recipe_packs failed: %s", exc)

    packs = list(by_code.values())
    if crop_filter:
        packs = [
            p
            for p in packs
            if (str(p.get("crop_type") or "").strip().lower() == crop_filter)
        ]
    return packs


async def _find_shared_pack(user_id: str, share_code: str) -> Optional[Dict[str, Any]]:
    code = str(share_code or "").strip().upper()
    if not code:
        return None
    if code in _STARTER_PACKS_BY_CODE:
        return dict(_STARTER_PACKS_BY_CODE[code])
    if code in _MEM_SHARED_PACKS:
        pack = _MEM_SHARED_PACKS[code]
        if pack.get("is_public", True) or str(pack.get("user_id") or "") == user_id:
            return dict(pack)

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{sb_url}/rest/v1/ceba_shared_recipe_packs?share_code=eq.{quote(code, safe='')}&limit=1",
                    headers=_sb_headers(sb_key),
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        row = rows[0]
                        if row.get("is_public", True) or str(row.get("user_id") or "") == user_id:
                            return row
        except Exception as exc:
            logger.warning("Supabase _find_shared_pack failed: %s", exc)
    return None


async def _enrich_automation_metadata(
    user_id: str,
    recipe_id: str,
    extra: Dict[str, Any],
) -> Dict[str, Any]:
    """Persist pillar-1 extended columns on `ceba_automations` in mem and Supabase."""
    uid = str(user_id or "").strip()
    rid = str(recipe_id or "").strip()
    bucket = _MEM_AUTOMATIONS_BY_USER.get(uid, [])
    updated_mem: Optional[Dict[str, Any]] = None
    for idx, row in enumerate(bucket):
        if str(row.get("id") or "") == rid:
            merged = {**row, **extra}
            bucket[idx] = merged
            updated_mem = merged
            break

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key and rid:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.patch(
                    f"{sb_url}/rest/v1/ceba_automations?id=eq.{quote(rid, safe='')}&user_id=eq.{quote(uid, safe='')}",
                    headers=_sb_headers(sb_key, prefer="return=representation"),
                    json=extra,
                )
                if resp.status_code < 400:
                    rows = resp.json()
                    if isinstance(rows, list) and rows:
                        return rows[0]
        except Exception as exc:
            logger.warning("Supabase _enrich_automation_metadata failed: %s", exc)

    return updated_mem or extra


async def _increment_pack_clone_count(share_code: str, current_count: int) -> int:
    new_count = current_count + 1
    if share_code in _STARTER_PACKS_BY_CODE:
        _MEM_STARTER_CLONE_COUNTS[share_code] = max(
            _MEM_STARTER_CLONE_COUNTS.get(share_code, 0) + 1, new_count
        )
        return _MEM_STARTER_CLONE_COUNTS[share_code]

    if share_code in _MEM_SHARED_PACKS:
        _MEM_SHARED_PACKS[share_code]["clone_count"] = new_count
        _MEM_SHARED_PACKS[share_code]["updated_at"] = datetime.now(timezone.utc).isoformat()

    sb_url, sb_key = _sb_creds()
    if sb_url and sb_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.patch(
                    f"{sb_url}/rest/v1/ceba_shared_recipe_packs?share_code=eq.{quote(share_code, safe='')}",
                    headers=_sb_headers(sb_key),
                    json={
                        "clone_count": new_count,
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    },
                )
        except Exception as exc:
            logger.warning("Supabase _increment_pack_clone_count failed: %s", exc)
    return new_count


async def clone_shared_recipe_pack(
    user_id: str,
    share_code: str,
    farm_blocks: Optional[List[str]] = None,
    channel_preference: str = "auto",
) -> Dict[str, Any]:
    """
    Clone a shared recipe pack (`CEBA-COOP-*` or `CEBA-PACK-*`) into `user_id`'s
    `ceba_automations` (one recipe per rule x farm_block) and increment `clone_count`.
    """
    uid = str(user_id or "").strip()
    code = str(share_code or "").strip().upper()
    if not uid or not code:
        raise ValueError("user_id and share_code are required")

    pack = await _find_shared_pack(uid, code)
    if not pack:
        raise LookupError(f"Shared recipe pack not found: {code}")

    ch_pref = str(channel_preference or "auto").strip().lower()
    if ch_pref not in VALID_CHANNEL_PREFS:
        ch_pref = "auto"

    clean_blocks: List[Optional[str]] = []
    if farm_blocks:
        for blk in farm_blocks:
            b = str(blk or "").strip()
            if b and b not in clean_blocks:
                clean_blocks.append(b)
    if not clean_blocks:
        clean_blocks = [None]

    rules = pack.get("rules_json") if isinstance(pack.get("rules_json"), list) else []
    if not rules:
        rules = [
            {
                "name": pack.get("title") or code,
                "description": pack.get("description"),
                "trigger_type": "webhook_event",
                "condition_json": {},
                "jsonlogic_json": pack.get("jsonlogic_json") or {},
                "action_type": "send_alert",
                "action_payload": {"category": "proactive_recipe"},
                "cooldown_minutes": 360,
            }
        ]

    cloned_recipes: List[Dict[str, Any]] = []
    pack_version = str(pack.get("version") or "1.0.0")
    pack_slug = code.lower().replace("-", "_")

    for blk in clean_blocks:
        for rule in rules:
            if not isinstance(rule, dict):
                continue
            base_name = str(rule.get("name") or pack.get("title") or code).strip()
            recipe_name = f"{base_name} ({blk})" if blk else base_name
            base_logic = rule.get("jsonlogic_json") or pack.get("jsonlogic_json") or {}
            if blk and isinstance(base_logic, dict) and base_logic:
                scoped_logic: Any = {"and": [{"==": [{"var": "block"}, blk]}, base_logic]}
            else:
                scoped_logic = base_logic

            cond_json = dict(rule.get("condition_json") or {})
            if blk:
                cond_json["block"] = blk

            action_payload = dict(rule.get("action_payload") or {"category": "proactive_recipe"})
            action_payload["shared_from_code"] = code
            if blk:
                action_payload["farm_block"] = blk

            create_payload: Dict[str, Any] = {
                "name": recipe_name[:120],
                "description": rule.get("description") or pack.get("description"),
                "source": "custom",
                "trigger_type": rule.get("trigger_type") or "webhook_event",
                "condition_json": cond_json,
                "natural_language_rule": rule.get("natural_language_rule"),
                "action_type": rule.get("action_type") or "send_alert",
                "action_payload": action_payload,
                "channel_preference": ch_pref,
                "schedule_hour": rule.get("schedule_hour"),
                "cooldown_minutes": rule.get("cooldown_minutes", 360),
                "enabled": True,
            }
            created = await create_recipe(uid, create_payload, _resolve_preset=False)
            extra = {
                "jsonlogic_json": scoped_logic if isinstance(scoped_logic, dict) else {},
                "farm_block": blk,
                "crop_pack_slug": pack_slug,
                "crop_pack_version": pack_version,
                "shared_from_code": code,
            }
            enriched = await _enrich_automation_metadata(uid, str(created["id"]), extra)
            merged_recipe = {**created, **enriched}
            cloned_recipes.append(merged_recipe)

    current_count = int(pack.get("clone_count") or 0)
    if code in _MEM_STARTER_CLONE_COUNTS:
        current_count = max(current_count, _MEM_STARTER_CLONE_COUNTS[code])
    new_clone_count = await _increment_pack_clone_count(code, current_count)

    return {
        "share_code": code,
        "pack_title": pack.get("title"),
        "version": pack_version,
        "farm_blocks": [b for b in clean_blocks if b is not None],
        "cloned_recipes": cloned_recipes,
        "cloned_count": len(cloned_recipes),
        "clone_count": new_clone_count,
    }


# ============================================================================
# 4. FastAPI Route Registration
# ============================================================================


async def _require_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    try:
        from api._messaging_channels import _require_beeyield_messaging_user
    except ImportError:
        from _messaging_channels import _require_beeyield_messaging_user  # type: ignore
    return await _require_beeyield_messaging_user(request)


def register_jsonlogic_recipe_routes(app: FastAPI) -> None:
    """Register JsonLogic compiler & cooperative recipe pack sharing routes."""

    @app.post("/api/v1/messaging/recipes/compile")
    @app.post("/api/v1/messaging/recipes/compile/")
    async def compile_recipe_jsonlogic_endpoint(request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"msg_recipe_compile:{uid}", max_requests=60, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        sample_data = body.get("sample_data")
        if sample_data is not None and not isinstance(sample_data, dict):
            return JSONResponse(status_code=400, content={"error": "sample_data must be a JSON object"}, headers=cors)

        if "jsonlogic" in body and body["jsonlogic"] is not None:
            ast = body["jsonlogic"]
            ok, err = validate_jsonlogic(ast)
            if not ok:
                return JSONResponse(status_code=400, content={"error": err or "Invalid JsonLogic"}, headers=cors)
            result_payload: Dict[str, Any] = {
                "jsonlogic_json": ast,
                "valid": True,
                "sensors_connected": False,
            }
            if sample_data is not None:
                eval_val = evaluate_jsonlogic(ast, sample_data)
                result_payload["evaluation"] = {
                    "matched": bool(_truthy(eval_val)),
                    "result": eval_val,
                    "sample_data": sample_data,
                }
            return JSONResponse(content=result_payload, headers=cors)

        rule_text = str(body.get("rule") or body.get("natural_language_rule") or "").strip()
        if not rule_text:
            return JSONResponse(
                status_code=400,
                content={"error": "rule or natural_language_rule is required"},
                headers=cors,
            )

        try:
            compiled = compile_nl_to_jsonlogic(rule_text)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        response_payload: Dict[str, Any] = {
            **compiled,
            "valid": True,
            "sensors_connected": False,
        }
        if sample_data is not None:
            eval_val = evaluate_jsonlogic(compiled["jsonlogic_json"], sample_data)
            response_payload["evaluation"] = {
                "matched": bool(_truthy(eval_val)),
                "result": eval_val,
                "sample_data": sample_data,
            }
        return JSONResponse(content=response_payload, headers=cors)

    @app.get("/api/v1/messaging/recipes/shared")
    @app.get("/api/v1/messaging/recipes/shared/")
    async def list_shared_packs_endpoint(request: Request, crop_type: Optional[str] = None):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])
        packs = await list_shared_recipe_packs(uid, crop_type=crop_type)
        return JSONResponse(
            content={"packs": packs, "count": len(packs), "sensors_connected": False},
            headers=cors,
        )

    @app.post("/api/v1/messaging/recipes/{recipe_id}/share")
    @app.post("/api/v1/messaging/recipes/{recipe_id}/share/")
    async def share_recipe_pack_endpoint(recipe_id: str, request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"msg_recipe_share:{uid}", max_requests=20, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        try:
            pack = await publish_shared_recipe_pack(uid, recipe_id, body)
        except LookupError as exc:
            return JSONResponse(status_code=404, content={"error": str(exc)}, headers=cors)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        return JSONResponse(
            status_code=201,
            content={"pack": pack, "share_code": pack["share_code"], "sensors_connected": False},
            headers=cors,
        )

    @app.post("/api/v1/messaging/recipes/shared/{share_code}/clone")
    @app.post("/api/v1/messaging/recipes/shared/{share_code}/clone/")
    async def clone_shared_pack_endpoint(share_code: str, request: Request):
        cors = strict_cors_headers(request)
        user, auth_err = await _require_user(request)
        if auth_err is not None or not user:
            return auth_err
        uid = str(user["id"])

        if not check_rate_limit(f"msg_recipe_clone:{uid}", max_requests=30, window_seconds=900):
            return JSONResponse(status_code=429, content={"error": "Rate limit exceeded"}, headers=cors)

        try:
            body = await request.json()
        except Exception:
            body = {}
        if not isinstance(body, dict):
            return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)

        raw_blocks = body.get("farm_blocks")
        blocks: Optional[List[str]] = None
        if isinstance(raw_blocks, list):
            blocks = [str(b).strip() for b in raw_blocks if str(b).strip()]
        elif body.get("farm_block"):
            blocks = [str(body["farm_block"]).strip()]

        ch_pref = str(body.get("channel_preference") or "auto").strip().lower()

        try:
            result = await clone_shared_recipe_pack(
                uid,
                share_code,
                farm_blocks=blocks,
                channel_preference=ch_pref,
            )
        except LookupError as exc:
            return JSONResponse(status_code=404, content={"error": str(exc)}, headers=cors)
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        return JSONResponse(
            status_code=201,
            content={**result, "sensors_connected": False},
            headers=cors,
        )
