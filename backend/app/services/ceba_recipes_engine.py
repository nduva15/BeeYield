"""
Safe JsonLogic CEBA Recipes Engine
==================================
Provides:
  1. Strict AST validation (`ALLOWED_OPS`, `ALLOWED_VARIABLES`, `MAX_AST_DEPTH = 6`)
  2. Null-safe JsonLogic evaluator (`evaluate_recipe_ast`)
  3. Simple rule / structured condition compiler (`compile_simple_recipe`)
  4. Built-in Cooperative Recipe Packs (`COOP_RECIPE_PACKS`)
  5. Fusion telemetry flattener (`build_telemetry_context_from_fusion`)
  6. Per-hive cooldown-enforced evaluator (`evaluate_farmer_recipes` -> `List[RecipeAlert]`)
"""

from __future__ import annotations

from contextlib import nullcontext
import copy
from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import math
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union
import uuid

from app.repositories.ceba_recipes_repository import CebaRecipesRepository

logger = logging.getLogger("beeyield.ceba_recipes_engine")

MAX_AST_DEPTH = 6

ALLOWED_OPS: frozenset[str] = frozenset(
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
        "if",
    }
)

KITCHEN_EXTERNAL_VARIABLES: frozenset[str] = frozenset(
    {
        # External LoRaWAN Soil Probes
        "soil.moisture_pct",
        "soil.temp_c",
        "soil.ec_ds_m",
        # External Farm Weather Stations
        "weather.rain_mm_24h",
        "weather.wind_kph",
        "weather.vpd_kpa",
        "weather.solar_wm2",
        # Crop-Spray Schedule & Toxicity State
        "spray.active",
        "spray.status",           # 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED'
        "spray.toxicity_class",   # 'LOW' | 'MODERATE' | 'HIGH_CONTACT'
        "spray.hours_until_start",
        "spray.reentry_hours",
        # External Hive Scale & Block Stage
        "hive_external.weight_kg",
        "hive_external.weight_7d_wcraw_delta_kg",
        "weight_7d_wcraw_delta_kg",
        "block_stage",
    }
)

ALLOWED_VARIABLES: frozenset[str] = frozenset(
    {
        # Identity / scope
        "hive_id",
        "block",
        "farm_block",
        "crop",
        "season",
        "bloom_stage",
        "sensors_connected",
        # DualTrackFusion posteriors
        "p_swarm_reproductive",
        "p_abscond_stress",
        "track",
        "tier",
        "piping_active",
        "thermal_spike",
        "acute_chilling_or_drop",
        "swarm_corroborators",
        "abscond_corroborators",
        # PLIP / Meikle weight & thermal
        "weight_kg",
        "weight_delta_24h_kg",
        "weight_drop_24h_kg",
        "wcraw_latest_kg",
        "wcraw_delta_7d_kg",
        "wa_amplitude_24h_kg",
        "acute_drop_2h_kg",
        "brood_temp_c",
        "brood_mean_24h_c",
        "brood_temp_swing_c",
        "brood_amplitude_ta_c",
        "thermal_instability_ti",
        "acute_brood_spike_c",
        "ambient_temp_c",
        "ambient_max_24h_c",
        # Acoustics
        "piping_detected",
        "piping_prob",
        "stft_14d_slope",
        "mel_7d_prob",
        "circadian_agitation_z",
        "acoustic_event",
        "acoustic_peak_hz",
        # FrameSense vision
        "capped_queen_cells",
        "queen_cups",
        "drone_brood_pct",
        "bee_coverage_pct",
        "food_stores_pct",
        "brood_pattern_score",
        "varroa_per_100_bees",
        "varroa_mites_per_100",
        "foraging_activity_index",
        "foraging_drop",
        # LoRaWAN soil/weather & spray schedules
        "soil_moisture_pct",
        "soil_temp_c",
        "soil_ec_ds_m",
        "humidity_pct",
        "wind_kph",
        "precip_mm",
        "rain_mm",
        "solar_irradiance_wm2",
        "ndvi",
        "forage_dearth_risk",
        "spray_window_active",
        "spray_reentry_hours",
        "spray_chemical",
        "spray_hazard_tier",
        "valve_open",
    }
) | KITCHEN_EXTERNAL_VARIABLES

_ALLOWED_SEVERITIES = frozenset({"CRITICAL", "HIGH", "ADVISORY", "MEDIUM", "LOW"})
_ALLOWED_TRIGGER_TYPES = frozenset(
    {
        "fusion_telemetry",
        "webhook_event",
        "weather_threshold",
        "forage_dearth",
        "schedule",
        "spray_schedule",
        "iot_telemetry",
    }
)

_DEFAULT_MAX_ARRAY_LEN = 100
_DEFAULT_MAX_EVAL_STEPS = 512


def _ensure_utc(dt: Optional[datetime] = None) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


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


# ============================================================================
# 1. Safe AST Validator
# ============================================================================


def _validate_ast_node(
    node: Any,
    op_depth: int,
    max_depth: int,
    max_nodes: int,
    max_array_len: int,
    state: Dict[str, int],
) -> Optional[str]:
    state["nodes"] += 1
    if state["nodes"] > max_nodes:
        return f"Recipe AST node count exceeds maximum ({max_nodes})"

    if node is None or isinstance(node, (bool, str)):
        return None

    if isinstance(node, (int, float)):
        if not math.isfinite(float(node)):
            return "Non-finite numeric literal in recipe AST"
        return None

    if isinstance(node, list):
        if len(node) > max_array_len:
            return f"Recipe AST array length ({len(node)}) exceeds maximum ({max_array_len})"
        for item in node:
            err = _validate_ast_node(
                item,
                op_depth=op_depth,
                max_depth=max_depth,
                max_nodes=max_nodes,
                max_array_len=max_array_len,
                state=state,
            )
            if err:
                return err
        return None

    if not isinstance(node, dict):
        return f"Unsupported recipe AST value type: {type(node).__name__}"

    next_depth = op_depth + 1
    if next_depth > max_depth:
        return f"Recipe AST operator depth ({next_depth}) exceeds maximum ({max_depth})"

    if len(node) != 1:
        return "Recipe AST operation object must contain exactly one operator key"

    op, args = next(iter(node.items()))
    if op not in ALLOWED_OPS:
        return f"Unsupported or unsafe recipe operator: {op!r}"

    if op == "var":
        if isinstance(args, str):
            if args not in ALLOWED_VARIABLES:
                return f"Variable {args!r} is not in ALLOWED_VARIABLES"
            return None
        if isinstance(args, list):
            if len(args) not in (1, 2):
                return "'var' array form requires 1 or 2 elements"
            var_path = args[0]
            if not isinstance(var_path, str) or var_path not in ALLOWED_VARIABLES:
                return f"Variable {var_path!r} is not in ALLOWED_VARIABLES"
            if len(args) == 2:
                return _validate_ast_node(
                    args[1],
                    op_depth=next_depth,
                    max_depth=max_depth,
                    max_nodes=max_nodes,
                    max_array_len=max_array_len,
                    state=state,
                )
            return None
        return "'var' argument must be a variable name or [variable_name, default]"

    if op == "missing":
        if isinstance(args, str):
            if args not in ALLOWED_VARIABLES:
                return f"Variable {args!r} in 'missing' is not in ALLOWED_VARIABLES"
            return None
        if (
            isinstance(args, list)
            and len(args) >= 1
            and all(isinstance(x, str) for x in args)
        ):
            if len(args) > max_array_len:
                return f"'missing' array length ({len(args)}) exceeds maximum ({max_array_len})"
            for var_name in args:
                if var_name not in ALLOWED_VARIABLES:
                    return f"Variable {var_name!r} in 'missing' is not in ALLOWED_VARIABLES"
            return None
        return "'missing' requires an allowed variable name or non-empty list of allowed variable names"

    if op in ("!", "!!"):
        if isinstance(args, list):
            if len(args) != 1:
                return f"'{op}' requires exactly 1 argument"
            return _validate_ast_node(
                args[0],
                op_depth=next_depth,
                max_depth=max_depth,
                max_nodes=max_nodes,
                max_array_len=max_array_len,
                state=state,
            )
        return _validate_ast_node(
            args,
            op_depth=next_depth,
            max_depth=max_depth,
            max_nodes=max_nodes,
            max_array_len=max_array_len,
            state=state,
        )

    if op in ("==", "!=", "===", "!==", "in", "/"):
        if not isinstance(args, list) or len(args) != 2:
            return f"'{op}' requires exactly 2 arguments"
        for item in args:
            err = _validate_ast_node(
                item,
                op_depth=next_depth,
                max_depth=max_depth,
                max_nodes=max_nodes,
                max_array_len=max_array_len,
                state=state,
            )
            if err:
                return err
        return None

    if op in (">", ">=", "<", "<="):
        if not isinstance(args, list) or len(args) not in (2, 3):
            return f"'{op}' requires 2 or 3 arguments"
        for item in args:
            err = _validate_ast_node(
                item,
                op_depth=next_depth,
                max_depth=max_depth,
                max_nodes=max_nodes,
                max_array_len=max_array_len,
                state=state,
            )
            if err:
                return err
        return None

    if op in ("and", "or"):
        if not isinstance(args, list) or len(args) < 1:
            return f"'{op}' requires a non-empty list of arguments"
        if len(args) > max_array_len:
            return f"'{op}' array length ({len(args)}) exceeds maximum ({max_array_len})"
        for item in args:
            err = _validate_ast_node(
                item,
                op_depth=next_depth,
                max_depth=max_depth,
                max_nodes=max_nodes,
                max_array_len=max_array_len,
                state=state,
            )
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
                err = _validate_ast_node(
                    item,
                    op_depth=next_depth,
                    max_depth=max_depth,
                    max_nodes=max_nodes,
                    max_array_len=max_array_len,
                    state=state,
                )
                if err:
                    return err
            return None
        return _validate_ast_node(
            args,
            op_depth=next_depth,
            max_depth=max_depth,
            max_nodes=max_nodes,
            max_array_len=max_array_len,
            state=state,
        )

    if op == "-":
        if isinstance(args, list):
            if len(args) not in (1, 2):
                return "'-' requires 1 or 2 arguments"
            for item in args:
                err = _validate_ast_node(
                    item,
                    op_depth=next_depth,
                    max_depth=max_depth,
                    max_nodes=max_nodes,
                    max_array_len=max_array_len,
                    state=state,
                )
                if err:
                    return err
            return None
        return _validate_ast_node(
            args,
            op_depth=next_depth,
            max_depth=max_depth,
            max_nodes=max_nodes,
            max_array_len=max_array_len,
            state=state,
        )

    if op == "if":
        if not isinstance(args, list) or len(args) < 2:
            return "'if' requires at least 2 arguments"
        if len(args) > max_array_len:
            return f"'if' array length ({len(args)}) exceeds maximum ({max_array_len})"
        for item in args:
            err = _validate_ast_node(
                item,
                op_depth=next_depth,
                max_depth=max_depth,
                max_nodes=max_nodes,
                max_array_len=max_array_len,
                state=state,
            )
            if err:
                return err
        return None

    return f"Unsupported operator: {op}"


def validate_recipe_ast(
    ast: Any,
    *,
    max_depth: int = MAX_AST_DEPTH,
    max_nodes: int = 64,
    max_array_len: int = _DEFAULT_MAX_ARRAY_LEN,
) -> Tuple[bool, Optional[str]]:
    """
    Validate a JsonLogic recipe AST against:
      - operator whitelist (`ALLOWED_OPS`)
      - variable whitelist (`ALLOWED_VARIABLES`)
      - operator-node nesting depth <= `max_depth` (`MAX_AST_DEPTH = 6`)
      - finite numbers (no NaN / Inf)
      - node count & arity bounds
    """
    if not isinstance(ast, dict):
        return False, "Top-level recipe AST must be a JSON object"
    if max_depth <= 0:
        return False, "max_depth must be a positive integer"
    if max_nodes <= 0:
        return False, "max_nodes must be a positive integer"
    err = _validate_ast_node(
        ast,
        op_depth=0,
        max_depth=max_depth,
        max_nodes=max_nodes,
        max_array_len=max_array_len,
        state={"nodes": 0},
    )
    if err:
        return False, err
    return True, None


def assert_valid_recipe_ast(
    ast: Any,
    *,
    max_depth: int = MAX_AST_DEPTH,
    max_nodes: int = 64,
) -> None:
    """Raise `ValueError` with a descriptive reason if `ast` is invalid."""
    ok, err = validate_recipe_ast(ast, max_depth=max_depth, max_nodes=max_nodes)
    if not ok:
        raise ValueError(err or "Invalid recipe AST")


# ============================================================================
# 2. Null-Safe Evaluator
# ============================================================================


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
    if na is not None and nb is not None and (
        isinstance(a, (int, float)) or isinstance(b, (int, float))
    ):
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
    """Null-safe, bool-safe, non-finite-safe comparison (`>`, `>=`, `<`, `<=`)."""
    if left is None or right is None:
        return False
    if isinstance(left, bool) or isinstance(right, bool):
        return False
    if isinstance(left, float) and not math.isfinite(left):
        return False
    if isinstance(right, float) and not math.isfinite(right):
        return False

    ln = _to_number(left)
    rn = _to_number(right)
    if ln is None or rn is None:
        if isinstance(left, str) and isinstance(right, str) and ln is None and rn is None:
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


def _resolve_context_var(ctx: Dict[str, Any], key: str) -> Any:
    """Resolve either a flat key (`ctx['soil.moisture_pct']`) or nested dotted path (`ctx['soil']['moisture_pct']`)."""
    if key in ctx and ctx[key] is not None:
        return ctx[key]
    if "." in key:
        cur: Any = ctx
        for part in key.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            else:
                return None
        return cur
    return None


def _eval_ast_node(
    node: Any,
    ctx: Dict[str, Any],
    state: Dict[str, int],
) -> Any:
    state["steps"] += 1
    if state["steps"] > state["max_steps"]:
        raise ValueError(f"Recipe evaluation exceeded step budget ({state['max_steps']})")

    if node is None or isinstance(node, (bool, int, float, str)):
        return node
    if isinstance(node, list):
        return [_eval_ast_node(item, ctx, state) for item in node]
    if not isinstance(node, dict) or len(node) != 1:
        return None

    op, args = next(iter(node.items()))
    if op not in ALLOWED_OPS:
        raise ValueError(f"Unsupported recipe operator: {op!r}")

    if op == "var":
        if isinstance(args, list):
            key = args[0]
            default = _eval_ast_node(args[1], ctx, state) if len(args) > 1 else None
        else:
            key = args
            default = None
        if not isinstance(key, str) or key not in ALLOWED_VARIABLES:
            return default
        resolved = _resolve_context_var(ctx, key)
        if resolved is not None:
            return resolved
        return default

    if op == "missing":
        keys = [args] if isinstance(args, str) else list(args)
        missing_keys: List[str] = []
        for k in keys:
            val = _resolve_context_var(ctx, k)
            if val is None or val == "":
                missing_keys.append(k)
        return missing_keys

    if op == "!":
        arg = args[0] if isinstance(args, list) else args
        return not _truthy(_eval_ast_node(arg, ctx, state))

    if op == "!!":
        arg = args[0] if isinstance(args, list) else args
        return _truthy(_eval_ast_node(arg, ctx, state))

    if op == "and":
        result: Any = True
        for item in args:
            result = _eval_ast_node(item, ctx, state)
            if not _truthy(result):
                return result
        return result

    if op == "or":
        result = False
        for item in args:
            result = _eval_ast_node(item, ctx, state)
            if _truthy(result):
                return result
        return result

    if op == "if":
        idx = 0
        while idx < len(args) - 1:
            if _truthy(_eval_ast_node(args[idx], ctx, state)):
                return _eval_ast_node(args[idx + 1], ctx, state)
            idx += 2
        if len(args) % 2 == 1:
            return _eval_ast_node(args[-1], ctx, state)
        return None

    if op in ("==", "!=", "===", "!=="):
        a = _eval_ast_node(args[0], ctx, state)
        b = _eval_ast_node(args[1], ctx, state)
        if op == "==":
            return _loose_equal(a, b)
        if op == "!=":
            return not _loose_equal(a, b)
        if op == "===":
            return _strict_equal(a, b)
        return not _strict_equal(a, b)

    if op in (">", ">=", "<", "<="):
        vals = [_eval_ast_node(item, ctx, state) for item in args]
        if len(vals) == 2:
            return _compare_pair(op, vals[0], vals[1])
        return _compare_pair(op, vals[0], vals[1]) and _compare_pair(op, vals[1], vals[2])

    if op == "in":
        needle = _eval_ast_node(args[0], ctx, state)
        haystack = _eval_ast_node(args[1], ctx, state)
        if needle is None or haystack is None:
            return False
        if isinstance(haystack, str):
            return str(needle).lower() in haystack.lower()
        if isinstance(haystack, (list, tuple, set)):
            if isinstance(needle, str):
                needle_low = needle.lower()
                return any(
                    (isinstance(item, str) and item.lower() == needle_low)
                    or _loose_equal(needle, item)
                    for item in haystack
                )
            return any(_loose_equal(needle, item) for item in haystack)
        return False

    if op == "+":
        items = args if isinstance(args, list) else [args]
        vals = [_to_number(_eval_ast_node(item, ctx, state)) for item in items]
        if len(vals) == 1:
            return vals[0]
        if any(v is None for v in vals):
            return None
        return sum(v for v in vals if v is not None)

    if op == "-":
        items = args if isinstance(args, list) else [args]
        vals = [_to_number(_eval_ast_node(item, ctx, state)) for item in items]
        if any(v is None for v in vals):
            return None
        if len(vals) == 1:
            return -(vals[0] or 0.0)
        return (vals[0] or 0.0) - (vals[1] or 0.0)

    if op == "*":
        items = args if isinstance(args, list) else [args]
        vals = [_to_number(_eval_ast_node(item, ctx, state)) for item in items]
        if any(v is None for v in vals):
            return None
        acc = 1.0
        for v in vals:
            acc *= v if v is not None else 1.0
        return acc

    if op == "/":
        a = _to_number(_eval_ast_node(args[0], ctx, state))
        b = _to_number(_eval_ast_node(args[1], ctx, state))
        if a is None or b is None or b == 0.0:
            return None
        return a / b

    if op in ("min", "max"):
        items = args if isinstance(args, list) else [args]
        nums = [
            v
            for v in (_to_number(_eval_ast_node(item, ctx, state)) for item in items)
            if v is not None
        ]
        if not nums:
            return None
        return min(nums) if op == "min" else max(nums)

    return None


def evaluate_recipe_ast(
    ast: Dict[str, Any],
    telemetry_context: Optional[Dict[str, Any]] = None,
) -> Any:
    """Validate `ast` and evaluate it null-safely against `telemetry_context`."""
    assert_valid_recipe_ast(ast)
    ctx = dict(telemetry_context) if isinstance(telemetry_context, dict) else {}
    return _eval_ast_node(
        ast,
        ctx,
        state={"steps": 0, "max_steps": _DEFAULT_MAX_EVAL_STEPS},
    )


# ============================================================================
# 3. Simple Rule & Structured Condition Compiler
# ============================================================================

_DICT_OP_ALIASES: Dict[str, str] = {
    "==": "==",
    "eq": "==",
    "!=": "!=",
    "ne": "!=",
    "===": "===",
    "!==": "!==",
    ">": ">",
    "gt": ">",
    ">=": ">=",
    "gte": ">=",
    "<": "<",
    "lt": "<",
    "<=": "<=",
    "lte": "<=",
    "in": "in",
}


def _validate_literal_value(val: Any) -> Any:
    if isinstance(val, float) and not math.isfinite(val):
        raise ValueError("Non-finite numeric value in rule specification")
    if isinstance(val, list):
        return [_validate_literal_value(x) for x in val]
    if isinstance(val, tuple):
        return [_validate_literal_value(x) for x in val]
    if isinstance(val, dict):
        raise ValueError("Nested dict literals are not supported in simple condition values")
    return val


def _compile_dict_spec(spec: Dict[str, Any]) -> Dict[str, Any]:
    if "logic" in spec and "conditions" in spec:
        logic = str(spec["logic"] or "").strip().lower()
        if logic not in ("and", "or"):
            raise ValueError(f"Unsupported logic operator: {logic!r}")
        conditions = spec.get("conditions")
        if not isinstance(conditions, list) or not conditions:
            raise ValueError("'conditions' must be a non-empty list")
        compiled_children = [_compile_dict_spec(c) for c in conditions]
        return {logic: compiled_children}

    field = spec.get("field") or spec.get("var") or spec.get("variable")
    raw_op = spec.get("op") or spec.get("operator")
    if not isinstance(field, str) or not field.strip():
        raise ValueError("Structured condition must specify a 'field' string")
    field = field.strip()
    if field not in ALLOWED_VARIABLES:
        raise ValueError(f"Variable {field!r} is not in ALLOWED_VARIABLES")
    if not isinstance(raw_op, str) or raw_op.strip().lower() not in _DICT_OP_ALIASES:
        raise ValueError(f"Unsupported condition operator: {raw_op!r}")
    op = _DICT_OP_ALIASES[raw_op.strip().lower()]
    if "value" not in spec:
        raise ValueError("Structured condition must specify a 'value'")
    val = _validate_literal_value(spec["value"])
    return {op: [{"var": field}, val]}


_NON_FINITE_TOKENS = frozenset(
    {"nan", "+nan", "-nan", "inf", "+inf", "-inf", "infinity", "+infinity", "-infinity"}
)


def _split_outside_quotes(
    text: str,
    *,
    keyword: Optional[str] = None,
    sep_char: Optional[str] = None,
) -> List[str]:
    parts: List[str] = []
    buf_start = 0
    quote_char: Optional[str] = None
    escaped = False
    bracket_depth = 0
    i = 0
    n = len(text)
    kw_re = (
        re.compile(rf"\s+{re.escape(keyword)}\s+", re.IGNORECASE)
        if keyword is not None
        else None
    )

    while i < n:
        ch = text[i]
        if quote_char is not None:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == quote_char:
                quote_char = None
            i += 1
            continue

        if ch in ('"', "'"):
            quote_char = ch
            i += 1
            continue
        if ch == "[":
            bracket_depth += 1
            i += 1
            continue
        if ch == "]" and bracket_depth > 0:
            bracket_depth -= 1
            i += 1
            continue

        if bracket_depth == 0:
            if sep_char is not None and ch == sep_char:
                parts.append(text[buf_start:i].strip())
                buf_start = i + 1
                i += 1
                continue
            if kw_re is not None and ch.isspace() and i > buf_start:
                m = kw_re.match(text, i)
                if m:
                    parts.append(text[buf_start:i].strip())
                    buf_start = m.end()
                    i = m.end()
                    continue
        i += 1

    tail = text[buf_start:].strip()
    if tail or parts:
        parts.append(tail)
    return [p for p in parts if p]


def _parse_scalar_token(raw_val: str) -> Any:
    s = raw_val.strip()
    if not s:
        raise ValueError("Empty value token in rule")
    if s.startswith("[") and s.endswith("]"):
        inner = s[1:-1].strip()
        if not inner:
            return []
        return [
            _parse_scalar_token(part)
            for part in _split_outside_quotes(inner, sep_char=",")
        ]
    if (s.startswith('"') and s.endswith('"')) or (s.startswith("'") and s.endswith("'")):
        return s[1:-1]
    low = s.lower()
    if low == "true":
        return True
    if low == "false":
        return False
    if low in ("null", "none"):
        return None
    if low in _NON_FINITE_TOKENS:
        raise ValueError(f"Non-finite numeric value in rule: {s!r}")
    # Strip trailing unit suffixes like % or C or kg or kph
    num_candidate = re.sub(
        r"(?:°?\s*c|%|kg|km/h|kph|mm|hours|hrs|h)$",
        "",
        s,
        flags=re.IGNORECASE,
    ).strip()
    if num_candidate.lower() in _NON_FINITE_TOKENS:
        raise ValueError(f"Non-finite numeric value in rule: {s!r}")
    if re.fullmatch(r"[+-]?\d+", num_candidate):
        return int(num_candidate)
    try:
        f = float(num_candidate)
    except ValueError:
        return s
    if not math.isfinite(f):
        raise ValueError(f"Non-finite numeric value in rule: {s!r}")
    return f


_CLAUSE_EXPR_RE = re.compile(
    r"^\s*([A-Za-z_][A-Za-z0-9_.]*)\s*(===|!==|==|!=|>=|<=|>|<|\bin\b)\s*(.+?)\s*$",
    re.IGNORECASE,
)

_NL_PHRASE_PATTERNS: Tuple[Tuple[re.Pattern[str], str, str], ...] = (
    (
        re.compile(
            r"\bbrood\s+temp(?:erature)?\s+(?:drops?\s+below|below|under)\s+(-?\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "brood_temp_c",
        "<",
    ),
    (
        re.compile(
            r"\bbrood\s+temp(?:erature)?\s+(?:exceeds?|above|over)\s+(-?\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "brood_temp_c",
        ">",
    ),
    (
        re.compile(
            r"\bsoil\s+moisture\s+(?:drops?\s+below|below|under)\s+(\d+(?:\.\d+)?)\s*%?",
            re.IGNORECASE,
        ),
        "soil_moisture_pct",
        "<",
    ),
    (
        re.compile(
            r"\bwind(?:\s+speed)?\s+(?:exceeds?|above|over|at\s+least)\s+(\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "wind_kph",
        ">=",
    ),
    (
        re.compile(
            r"\bambient\s+temp(?:erature)?\s+(?:exceeds?|above|over|at\s+least)\s+(-?\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "ambient_temp_c",
        ">=",
    ),
    (
        re.compile(
            r"\bndvi\s+(?:drops?\s+below|below|under)\s+(\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "ndvi",
        "<",
    ),
    (
        re.compile(
            r"\bforaging(?:\s+activity)?(?:\s+index)?\s+(?:drops?\s+below|below|under)\s+(\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "foraging_activity_index",
        "<",
    ),
    (
        re.compile(
            r"\bcapped\s+queen\s+cells?\s+(?:at\s+least|exceeds?|above|over)\s+(\d+)",
            re.IGNORECASE,
        ),
        "capped_queen_cells",
        ">=",
    ),
    (
        re.compile(
            r"\bvarroa(?:\s+mites?)?(?:\s+per\s+100(?:\s+bees)?)?\s+(?:exceeds?|above|over|reaches?|at\s+least)\s+(\d+(?:\.\d+)?)",
            re.IGNORECASE,
        ),
        "varroa_per_100_bees",
        ">=",
    ),
    (
        re.compile(
            r"\bweight\s+drops?(?:\s+by|\s+more\s+than|\s+over)?\s+(\d+(?:\.\d+)?)\s*kg",
            re.IGNORECASE,
        ),
        "weight_drop_24h_kg",
        ">",
    ),
)


def _compile_single_clause(clause: str) -> Dict[str, Any]:
    text_clause = clause.strip()
    if not text_clause:
        raise ValueError("Empty rule clause")

    m = _CLAUSE_EXPR_RE.match(text_clause)
    if m:
        field = m.group(1).strip()
        op = m.group(2).strip().lower()
        raw_val = m.group(3).strip()
        if field not in ALLOWED_VARIABLES:
            raise ValueError(f"Variable {field!r} is not in ALLOWED_VARIABLES")
        val = _parse_scalar_token(raw_val)
        return {op: [{"var": field}, val]}

    if re.search(r"\bspray\s+window\s+(?:is\s+)?active\b", text_clause, re.IGNORECASE):
        return {"==": [{"var": "spray_window_active"}, True]}

    for pattern, var_name, op in _NL_PHRASE_PATTERNS:
        pm = pattern.search(text_clause)
        if pm:
            val = _parse_scalar_token(pm.group(1))
            return {op: [{"var": var_name}, val]}

    raise ValueError(f"Could not parse simple recipe clause: {text_clause!r}")


def _compile_string_spec(spec: str) -> Dict[str, Any]:
    raw = spec.strip()
    if not raw:
        raise ValueError("Rule string cannot be empty")
    cleaned = re.sub(
        r"^(?:alert|notify|trigger|warn)\s+(?:when|if)\s+",
        "",
        raw,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"^(?:when|if)\s+", "", cleaned, flags=re.IGNORECASE).strip()

    or_parts = _split_outside_quotes(cleaned, keyword="or")
    if not or_parts:
        raise ValueError("Rule string contains no valid conditions")

    or_nodes: List[Dict[str, Any]] = []
    for or_part in or_parts:
        and_parts = _split_outside_quotes(or_part, keyword="and")
        if len(and_parts) == 1:
            or_nodes.append(_compile_single_clause(and_parts[0]))
        else:
            or_nodes.append({"and": [_compile_single_clause(p) for p in and_parts]})

    return or_nodes[0] if len(or_nodes) == 1 else {"or": or_nodes}


def _collect_ast_vars(node: Any, out: Optional[set[str]] = None) -> set[str]:
    acc = out if out is not None else set()
    if isinstance(node, list):
        for item in node:
            _collect_ast_vars(item, acc)
    elif isinstance(node, dict):
        if "var" in node:
            arg = node["var"]
            if isinstance(arg, str):
                acc.add(arg)
            elif isinstance(arg, list) and arg and isinstance(arg[0], str):
                acc.add(arg[0])
        elif "missing" in node:
            arg = node["missing"]
            if isinstance(arg, str):
                acc.add(arg)
            elif isinstance(arg, list):
                acc.update(x for x in arg if isinstance(x, str))
        for k, v in node.items():
            if k not in ("var", "missing"):
                _collect_ast_vars(v, acc)
    return acc


def _infer_trigger_type(ast: Dict[str, Any]) -> str:
    used = _collect_ast_vars(ast)
    if used & {
        "spray_window_active",
        "spray_reentry_hours",
        "spray_chemical",
        "spray_hazard_tier",
        "spray.active",
        "spray.status",
        "spray.toxicity_class",
        "spray.hours_until_start",
        "spray.reentry_hours",
    }:
        return "spray_schedule"
    if used & {
        "soil_moisture_pct",
        "soil_temp_c",
        "soil_ec_ds_m",
        "valve_open",
        "soil.moisture_pct",
        "soil.temp_c",
        "soil.ec_ds_m",
        "hive_external.weight_kg",
        "hive_external.weight_7d_wcraw_delta_kg",
    }:
        return "iot_telemetry"
    if used & {"ndvi", "forage_dearth_risk"}:
        return "forage_dearth"
    if used & {
        "wind_kph",
        "precip_mm",
        "rain_mm",
        "ambient_temp_c",
        "humidity_pct",
        "solar_irradiance_wm2",
        "weather.rain_mm_24h",
        "weather.wind_kph",
        "weather.vpd_kpa",
        "weather.solar_wm2",
    }:
        return "weather_threshold"
    return "fusion_telemetry"


def compile_simple_recipe(
    spec: Union[str, Dict[str, Any]],
    *,
    farmer_id: Optional[str] = None,
    name: Optional[str] = None,
    severity: str = "HIGH",
    cooldown_minutes: int = 360,
    hive_id: Optional[str] = None,
    trigger_type: Optional[str] = None,
    action_template_en: Optional[str] = None,
    action_template_sw: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Compile a simple rule string (e.g. `"brood_temp_c < 32.0"`) or structured
    condition dict (`{"field": ..., "op": ..., "value": ...}` or
    `{"logic": "and"|"or", "conditions": [...]}`) into a validated recipe dict
    ready for `CebaRecipesRepository.create_recipe(...)`.
    """
    if isinstance(spec, str):
        rule_ast = _compile_string_spec(spec)
        default_name = re.sub(r"\s+", " ", spec.strip())[:80]
    elif isinstance(spec, dict):
        rule_ast = _compile_dict_spec(spec)
        default_name = "Custom CEBA Recipe"
    else:
        raise ValueError("spec must be a rule string or structured dict")

    assert_valid_recipe_ast(rule_ast, max_depth=MAX_AST_DEPTH)

    norm_sev = str(severity or "HIGH").strip().upper()
    if norm_sev not in _ALLOWED_SEVERITIES:
        raise ValueError(
            f"severity must be one of {sorted(_ALLOWED_SEVERITIES)}, got {severity!r}"
        )

    cd_mins = int(cooldown_minutes)
    if cd_mins < 0:
        raise ValueError("cooldown_minutes must be >= 0")

    resolved_trigger_type = (
        str(trigger_type).strip().lower()
        if trigger_type is not None
        else _infer_trigger_type(rule_ast)
    )
    if resolved_trigger_type not in _ALLOWED_TRIGGER_TYPES:
        raise ValueError(
            f"trigger_type must be one of {sorted(_ALLOWED_TRIGGER_TYPES)}, got {trigger_type!r}"
        )

    resolved_name = (name or default_name).strip() or "Custom CEBA Recipe"
    resolved_en = (
        action_template_en
        if action_template_en is not None
        else f"Inspect hive conditions triggered by recipe: {resolved_name}."
    )

    out: Dict[str, Any] = {
        "name": resolved_name,
        "rule_ast": rule_ast,
        "severity": norm_sev,
        "cooldown_minutes": cd_mins,
        "trigger_type": resolved_trigger_type,
        "action_type": "send_alert",
        "action_template_en": resolved_en,
        "action_template_sw": action_template_sw,
        "hive_id": hive_id,
        "enabled": True,
    }
    if farmer_id is not None:
        out["farmer_id"] = str(farmer_id)
    if isinstance(spec, str):
        out["natural_language_rule"] = spec.strip()
    return out


# ============================================================================
# 4. Built-in Cooperative Recipe Packs
# ============================================================================


def _pack_uuid(pack_code: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"ceba:{pack_code}"))


COOP_RECIPE_PACKS: Dict[str, Dict[str, Any]] = {
    "PACK-SWARM-SPLIT": {
        "id": _pack_uuid("PACK-SWARM-SPLIT"),
        "pack_code": "PACK-SWARM-SPLIT",
        "slug": "pack_swarm_split",
        "name": "Cooperative Swarm Split Readiness",
        "description": (
            "Triggers when reproductive swarm probability >= 0.65, capped queen cells >= 1, "
            "queen piping is detected, or acute brood temperature spike >= 1.1 C."
        ),
        "trigger_type": "fusion_telemetry",
        "severity": "HIGH",
        "action_type": "send_alert",
        "action_template_en": (
            "Prepare a split box and inspect margin queen cells before prime swarm departure."
        ),
        "action_template_sw": (
            "Andaa sanduku la kugawanya kundi na kagua selu za malkia kabla nyuki hawajahama."
        ),
        "cooldown_minutes": 360,
        "enabled": True,
        "hive_id": None,
        "rule_ast": {
            "or": [
                {">=": [{"var": "p_swarm_reproductive"}, 0.65]},
                {">=": [{"var": "capped_queen_cells"}, 1]},
                {"==": [{"var": "piping_detected"}, True]},
                {">=": [{"var": "acute_brood_spike_c"}, 1.1]},
            ]
        },
    },
    "PACK-AVOCADO-BLOOM": {
        "id": _pack_uuid("PACK-AVOCADO-BLOOM"),
        "pack_code": "PACK-AVOCADO-BLOOM",
        "slug": "pack_avocado_bloom",
        "name": "Avocado Bloom & Spray Protection",
        "description": (
            "Protects pollinators during avocado / peak bloom when foraging drops (< 0.45), "
            "a spray window is active, wind >= 24 km/h, or ambient temperature >= 33 C."
        ),
        "trigger_type": "spray_schedule",
        "severity": "HIGH",
        "action_type": "send_alert",
        "action_template_en": (
            "Avocado bloom alert: pause agrochemical spraying, check entrance shading, "
            "and verify pollinator foraging activity."
        ),
        "action_template_sw": (
            "Tahadhari ya maua ya parachichi: sitisha kupulizia dawa, hakikisha kivuli, "
            "na fuatilia uchavushaji wa nyuki."
        ),
        "cooldown_minutes": 360,
        "enabled": True,
        "hive_id": None,
        "rule_ast": {
            "and": [
                {
                    "or": [
                        {"==": [{"var": "crop"}, "avocado"]},
                        {"==": [{"var": "bloom_stage"}, "peak"]},
                    ]
                },
                {
                    "or": [
                        {"<": [{"var": "foraging_activity_index"}, 0.45]},
                        {"==": [{"var": "spray_window_active"}, True]},
                        {">=": [{"var": "wind_kph"}, 24.0]},
                        {">=": [{"var": "ambient_temp_c"}, 33.0]},
                    ]
                },
            ]
        },
    },
    "PACK-DRYLAND-GUARD": {
        "id": _pack_uuid("PACK-DRYLAND-GUARD"),
        "pack_code": "PACK-DRYLAND-GUARD",
        "slug": "pack_dryland_guard",
        "name": "Dryland Dearth & Absconding Guard",
        "description": (
            "Critical dryland protection firing on absconding stress >= 0.55, 7-day Meikle weight "
            "loss <= -0.8 kg, soil moisture < 20%, NDVI < 0.30, or brood amplitude >= 2.2 C."
        ),
        "trigger_type": "forage_dearth",
        "severity": "CRITICAL",
        "action_type": "send_alert",
        "action_template_en": (
            "Dryland dearth stress: provide water, shade, and supplemental syrup feed immediately."
        ),
        "action_template_sw": (
            "Msongo wa ukame na uhaba wa malisho: weka maji, kivuli, na chakula cha ziada mara moja."
        ),
        "cooldown_minutes": 240,
        "enabled": True,
        "hive_id": None,
        "rule_ast": {
            "or": [
                {">=": [{"var": "p_abscond_stress"}, 0.55]},
                {"<=": [{"var": "wcraw_delta_7d_kg"}, -0.8]},
                {"<": [{"var": "soil_moisture_pct"}, 20.0]},
                {"<": [{"var": "ndvi"}, 0.30]},
                {">=": [{"var": "brood_amplitude_ta_c"}, 2.2]},
            ]
        },
    },
}

KITCHEN_RECIPE_PACKS: Dict[str, Dict[str, Any]] = {
    "PACK-SPRAY-BEE-SHIELD": {
        "id": _pack_uuid("PACK-SPRAY-BEE-SHIELD"),
        "pack_code": "PACK-SPRAY-BEE-SHIELD",
        "slug": "pack_spray_bee_shield",
        "name": "Pre-Spray Bee Protection Warning",
        "rule_name": "Pre-Spray Bee Protection Warning",
        "description": (
            "Triggers an immediate critical bee-safety warning when MODERATE or HIGH_CONTACT "
            "crop spraying is active or scheduled to begin within 12 hours on a hive block."
        ),
        "trigger_type": "spray_schedule",
        "severity": "CRITICAL",
        "action_type": "send_alert",
        "cooldown_hours": 6,
        "cooldown_minutes": 360,
        "enabled": True,
        "hive_id": None,
        "rule_ast": {
            "and": [
                {"in": [{"var": "spray.toxicity_class"}, ["MODERATE", "HIGH_CONTACT"]]},
                {
                    "or": [
                        {"==": [{"var": "spray.active"}, True]},
                        {"<=": [0, {"var": "spray.hours_until_start"}, 12]},
                    ]
                },
            ]
        },
        "logic_json": {
            "and": [
                {"in": [{"var": "spray.toxicity_class"}, ["MODERATE", "HIGH_CONTACT"]]},
                {
                    "or": [
                        {"==": [{"var": "spray.active"}, True]},
                        {"<=": [0, {"var": "spray.hours_until_start"}, 12]},
                    ]
                },
            ]
        },
        "action_template_en": (
            "URGENT SPRAY ALERT on {hive_id}: toxic crop spraying starts within 12h. "
            "Close hive entrances with ventilated screen at dusk or move hives upwind."
        ),
        "action_template_sw": (
            "TAHADHARI YA HARAKA YA DAWA kwenye {hive_id}: unyunyiziaji wa dawa kali unaanza ndani ya saa 12. "
            "Funga milango ya mizinga kwa wavu wa hewa jioni au hamisha mizinga."
        ),
    },
    "PACK-NECTAR-DROUGHT-WATCH": {
        "id": _pack_uuid("PACK-NECTAR-DROUGHT-WATCH"),
        "pack_code": "PACK-NECTAR-DROUGHT-WATCH",
        "slug": "pack_nectar_drought_watch",
        "name": "Soil Moisture & Nectar Dearth Alert",
        "rule_name": "Soil Moisture & Nectar Dearth Alert",
        "description": (
            "Triggers when LoRaWAN soil moisture falls to <= 14% alongside a 7-day hive weight "
            "decline <= -0.5 kg, signaling stalling forage flow and nectar dearth."
        ),
        "trigger_type": "forage_dearth",
        "severity": "ADVISORY",
        "action_type": "send_alert",
        "cooldown_hours": 48,
        "cooldown_minutes": 2880,
        "enabled": True,
        "hive_id": None,
        "rule_ast": {
            "and": [
                {"<=": [{"var": "soil.moisture_pct"}, 14.0]},
                {"<=": [{"var": "weight_7d_wcraw_delta_kg"}, -0.5]},
            ]
        },
        "logic_json": {
            "and": [
                {"<=": [{"var": "soil.moisture_pct"}, 14.0]},
                {"<=": [{"var": "weight_7d_wcraw_delta_kg"}, -0.5]},
            ]
        },
        "action_template_en": (
            "Dry soil (<=14%) and negative hive weight on {hive_id}. "
            "Forage flow is stalling—prepare supplemental feeding and water stations."
        ),
        "action_template_sw": (
            "Udongo umekauka (<=14%) na uzito wa {hive_id} unashuka. "
            "Maua yanapungua—andaa chakula cha nyongeza na maji karibu na mizinga."
        ),
    },
}

COOP_RECIPE_PACKS.update(KITCHEN_RECIPE_PACKS)

# Validate all built-in pack ASTs at import time as an invariant.
for _pack_key, _pack_def in COOP_RECIPE_PACKS.items():
    assert_valid_recipe_ast(_pack_def["rule_ast"], max_depth=MAX_AST_DEPTH)


# ============================================================================
# 5. RecipeAlert, Fusion Telemetry Context Flattener, & Evaluator
# ============================================================================


@dataclass(frozen=True)
class RecipeAlert:
    """Alert emitted when a CEBA JsonLogic recipe matches and passes cooldown."""

    recipe_id: str
    recipe_name: str
    pack_code: Optional[str]
    farmer_id: str
    hive_id: str
    alert_type: str
    severity: str
    evidence_summary: str
    recommended_action_en: str
    recommended_action_sw: str
    telemetry_context: Dict[str, Any]
    triggered_at: str
    cooldown_minutes: int
    trigger_id: Optional[str] = None

    @property
    def rule_name(self) -> str:
        return self.recipe_name

    @property
    def message_en(self) -> str:
        return self.recommended_action_en

    @property
    def message_sw(self) -> str:
        return self.recommended_action_sw


def _finite_or_none(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError, OverflowError):
        return None
    return f if math.isfinite(f) else None


def build_telemetry_context_from_fusion(
    fusion_event: Any,
    extra_context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Flatten a `DualTrackFusionEngine.evaluate()` `FusionEvent` (or contract dict)
    into canonical `telemetry_context` keys and merge `extra_context`.
    """
    if isinstance(fusion_event, dict):
        payload = copy.deepcopy(fusion_event)
    elif callable(getattr(fusion_event, "to_contract_dict", None)):
        payload = copy.deepcopy(fusion_event.to_contract_dict())
    else:
        payload = {
            "hive_id": getattr(fusion_event, "hive_id", None),
            "track": getattr(getattr(fusion_event, "track", None), "value", getattr(fusion_event, "track", None)),
            "tier": getattr(getattr(fusion_event, "tier", None), "value", getattr(fusion_event, "tier", None)),
            "posteriors": {
                "p_swarm_reproductive": getattr(fusion_event, "p_swarm_reproductive", None),
                "p_abscond_stress": getattr(fusion_event, "p_abscond_stress", None),
            },
            "evidence": copy.deepcopy(dict(getattr(fusion_event, "evidence", {}) or {})),
        }

    ctx: Dict[str, Any] = {}
    if payload.get("hive_id"):
        ctx["hive_id"] = str(payload["hive_id"])

    raw_track = payload.get("track")
    if raw_track is not None:
        ctx["track"] = str(getattr(raw_track, "value", raw_track)).upper()
    raw_tier = payload.get("tier")
    if raw_tier is not None:
        ctx["tier"] = str(getattr(raw_tier, "value", raw_tier)).upper()

    posteriors = payload.get("posteriors") if isinstance(payload.get("posteriors"), dict) else {}
    p_swarm = _finite_or_none(
        posteriors.get("p_swarm_reproductive")
        if "p_swarm_reproductive" in posteriors
        else payload.get("p_swarm_reproductive")
    )
    p_abscond = _finite_or_none(
        posteriors.get("p_abscond_stress")
        if "p_abscond_stress" in posteriors
        else payload.get("p_abscond_stress")
    )
    if p_swarm is not None:
        ctx["p_swarm_reproductive"] = p_swarm
    if p_abscond is not None:
        ctx["p_abscond_stress"] = p_abscond

    evidence = payload.get("evidence") if isinstance(payload.get("evidence"), dict) else {}
    for top_key in (
        "season",
        "piping_active",
        "thermal_spike",
        "acute_chilling_or_drop",
        "swarm_corroborators",
        "abscond_corroborators",
    ):
        if top_key in evidence and evidence[top_key] is not None:
            ctx[top_key] = evidence[top_key]

    any_sensor = False
    acoustics = evidence.get("acoustics")
    if isinstance(acoustics, dict):
        any_sensor = True
        for ac_key in ("piping_detected", "piping_prob", "stft_14d_slope", "mel_7d_prob"):
            if ac_key in acoustics and acoustics[ac_key] is not None:
                ctx[ac_key] = acoustics[ac_key]

    plip = evidence.get("plip")
    if isinstance(plip, dict):
        any_sensor = True
        weight = plip.get("weight")
        if isinstance(weight, dict):
            for w_key in (
                "wcraw_latest_kg",
                "wcraw_delta_7d_kg",
                "wa_amplitude_24h_kg",
                "acute_drop_2h_kg",
            ):
                if w_key in weight and weight[w_key] is not None:
                    ctx[w_key] = weight[w_key]
            if weight.get("wcraw_latest_kg") is not None:
                ctx.setdefault("weight_kg", weight["wcraw_latest_kg"])
            if weight.get("wcraw_delta_7d_kg") is not None:
                ctx.setdefault("weight_7d_wcraw_delta_kg", weight["wcraw_delta_7d_kg"])

        thermal = plip.get("thermal")
        if isinstance(thermal, dict):
            for t_key in (
                "brood_mean_24h_c",
                "brood_amplitude_ta_c",
                "thermal_instability_ti",
                "ambient_max_24h_c",
                "acute_brood_spike_c",
            ):
                if t_key in thermal and thermal[t_key] is not None:
                    ctx[t_key] = thermal[t_key]
            if thermal.get("brood_mean_24h_c") is not None:
                ctx.setdefault("brood_temp_c", thermal["brood_mean_24h_c"])
            if thermal.get("brood_amplitude_ta_c") is not None:
                ctx.setdefault("brood_temp_swing_c", thermal["brood_amplitude_ta_c"])
            if thermal.get("ambient_max_24h_c") is not None:
                ctx.setdefault("ambient_temp_c", thermal["ambient_max_24h_c"])

    framesense = evidence.get("framesense")
    if isinstance(framesense, dict):
        any_sensor = True
        for fs_key in (
            "capped_queen_cells",
            "queen_cups",
            "drone_brood_pct",
            "bee_coverage_pct",
            "food_stores_pct",
            "brood_pattern_score",
            "varroa_per_100_bees",
        ):
            if fs_key in framesense and framesense[fs_key] is not None:
                ctx[fs_key] = framesense[fs_key]

    if any_sensor:
        ctx.setdefault("sensors_connected", True)

    if isinstance(extra_context, dict):
        for k, v in extra_context.items():
            if v is not None:
                ctx[k] = copy.deepcopy(v)

    return ctx


def _summarize_matched_evidence(ast: Dict[str, Any], ctx: Dict[str, Any]) -> str:
    vars_used = sorted(_collect_ast_vars(ast))
    bits: List[str] = []
    for key in vars_used:
        val = _resolve_context_var(ctx, key)
        if val is not None:
            if isinstance(val, float):
                bits.append(f"{key}={round(val, 3)}")
            else:
                bits.append(f"{key}={val}")
        if len(bits) >= 4:
            break
    if not bits:
        return "recipe condition matched"
    return ", ".join(bits)[:140]


def _render_action_template(template: str, *, hive_id: str, block_id: Optional[str] = None) -> str:
    rendered = template.replace("{hive_id}", hive_id)
    if block_id:
        rendered = rendered.replace("{block_id}", block_id)
    return rendered


async def evaluate_farmer_recipes(
    farmer_id: str,
    hive_id: str,
    telemetry_context: Dict[str, Any],
    *,
    block_id: Optional[str] = None,
    repo: Optional[CebaRecipesRepository] = None,
    db: Optional[Any] = None,
    recipes: Optional[Sequence[Dict[str, Any]]] = None,
    now_utc: Optional[datetime] = None,
    record_triggers: bool = True,
    arm_cooldown: bool = True,
) -> List[RecipeAlert]:
    """
    Evaluate enabled CEBA JsonLogic recipes for `(farmer_id, hive_id)` against
    `telemetry_context`, enforcing per-`(recipe_id, hive_id)` cooldowns.
    """
    now = _ensure_utc(now_utc)
    clean_fid = str(farmer_id or "").strip()
    clean_hid = str(hive_id or "").strip()
    if not clean_fid or not clean_hid:
        return []

    eff_repo = repo if repo is not None else (db if hasattr(db, "list_enabled_recipes") else None)

    if recipes is not None:
        candidate_recipes = [copy.deepcopy(r) for r in recipes if isinstance(r, dict)]
    elif eff_repo is not None:
        candidate_recipes = await eff_repo.list_enabled_recipes(clean_fid, hive_id=clean_hid)
    else:
        return []

    ctx = copy.deepcopy(dict(telemetry_context or {}))
    ctx.setdefault("hive_id", clean_hid)
    if block_id:
        ctx.setdefault("block", str(block_id))
        ctx.setdefault("farm_block", str(block_id))

    alerts: List[RecipeAlert] = []
    for recipe in candidate_recipes:
        if recipe.get("enabled", True) is not True:
            continue
        r_hive = recipe.get("hive_id")
        if r_hive is not None and str(r_hive).strip() and str(r_hive).strip() != clean_hid:
            continue

        pack_code = str(recipe["pack_code"]).strip() if recipe.get("pack_code") else None
        recipe_name = str(recipe.get("name") or recipe.get("rule_name") or pack_code or "CEBA Recipe")
        recipe_id = str(
            recipe.get("id")
            or (_pack_uuid(pack_code) if pack_code else uuid.uuid5(uuid.NAMESPACE_URL, recipe_name))
        )
        rule_ast = recipe.get("rule_ast") or recipe.get("logic_json")
        if not isinstance(rule_ast, dict):
            continue

        lock_fn = getattr(eff_repo, "hive_recipe_lock", None) if eff_repo is not None else None
        lock_cm = lock_fn(recipe_id, clean_hid) if callable(lock_fn) else nullcontext()
        async with lock_cm:
            if eff_repo is not None:
                in_cd = await eff_repo.is_recipe_in_cooldown(
                    recipe_id=recipe_id,
                    hive_id=clean_hid,
                    now_utc=now,
                )
                if in_cd:
                    continue

            try:
                matched = evaluate_recipe_ast(rule_ast, ctx)
            except ValueError as exc:
                logger.warning("Skipping invalid recipe %s: %s", recipe_id, exc)
                continue

            if not _truthy(matched):
                continue

            severity = str(recipe.get("severity") or "ADVISORY").strip().upper()
            if severity not in _ALLOWED_SEVERITIES:
                severity = "ADVISORY"
            if recipe.get("cooldown_minutes") is not None:
                cooldown_minutes = max(0, int(recipe["cooldown_minutes"]))
            elif recipe.get("cooldown_hours") is not None:
                cooldown_minutes = max(0, int(float(recipe["cooldown_hours"]) * 60))
            else:
                cooldown_minutes = 360
            alert_type = f"recipe:{(pack_code or recipe_id).lower()}"
            evidence_summary = _summarize_matched_evidence(rule_ast, ctx)
            raw_en = str(
                recipe.get("action_template_en")
                or f"Inspect hive conditions for recipe {recipe_name}."
            )
            raw_sw = str(recipe.get("action_template_sw") or raw_en)
            action_en = _render_action_template(raw_en, hive_id=clean_hid, block_id=block_id)
            action_sw = _render_action_template(raw_sw, hive_id=clean_hid, block_id=block_id)

            trigger_id: Optional[str] = None
            if eff_repo is not None and record_triggers:
                alert_payload = {
                    "recipe_id": recipe_id,
                    "recipe_name": recipe_name,
                    "pack_code": pack_code,
                    "alert_type": alert_type,
                    "severity": severity,
                    "evidence_summary": evidence_summary,
                    "recommended_action_en": action_en,
                    "recommended_action_sw": action_sw,
                }
                trig = await eff_repo.record_recipe_trigger(
                    recipe_id=recipe_id,
                    farmer_id=clean_fid,
                    hive_id=clean_hid,
                    severity=severity,
                    telemetry_snapshot=ctx,
                    alert_payload=alert_payload,
                    cooldown_minutes=cooldown_minutes,
                    dispatched=False,
                    dispatch_status="pending",
                    arm_cooldown=arm_cooldown,
                    now_utc=now,
                )
                if isinstance(trig, dict) and trig.get("id"):
                    trigger_id = str(trig["id"])

            alerts.append(
                RecipeAlert(
                    recipe_id=recipe_id,
                    recipe_name=recipe_name,
                    pack_code=pack_code,
                    farmer_id=clean_fid,
                    hive_id=clean_hid,
                    alert_type=alert_type,
                    severity=severity,
                    evidence_summary=evidence_summary,
                    recommended_action_en=action_en,
                    recommended_action_sw=action_sw,
                    telemetry_context=copy.deepcopy(ctx),
                    triggered_at=now.isoformat(),
                    cooldown_minutes=cooldown_minutes,
                    trigger_id=trigger_id,
                )
            )

    return alerts
