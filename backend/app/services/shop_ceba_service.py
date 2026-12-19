"""
Shop CEBA AI — Secure, Per-User Shopping Assistant Service.

Enforces:
  1. Strict Bearer JWT verification against Supabase `/auth/v1/user`.
  2. Per-user tenant isolation: every order, tracking, payment method, and wallet
     query is strictly filtered by the verified `user_id` (client-supplied user_id,
     email, orders, and telemetryContext are always ignored).
  3. 3-layer financial firewall:
       - Layer 1: Pre-LLM regex/semantic blocker (`is_internal_financial_query`).
       - Layer 2: Scoped system prompt forbidding internal financials or cross-user data.
       - Layer 3: Post-generation output scrubber (`scrub_customer_output`).
  4. Privacy-safe insight logging (`shop_ceba_insights`) with PII/financial redaction
     and salted SHA-256 `customer_hash`. Fails gracefully if service role env is missing.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
from typing import Any, AsyncIterator, Dict, List, Optional, Set, Tuple
from urllib.parse import quote

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

logger = logging.getLogger("beeyield.shop_ceba")

# ---------------------------------------------------------------------------
# Environment Helpers (prefer Shop-specific Supabase vars)
# ---------------------------------------------------------------------------

def get_shop_supabase_url() -> str:
    return (
        os.environ.get("SUPABASE_URL_SHOP")
        or os.environ.get("SUPABASE_SHOP_URL")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")


def get_shop_anon_key() -> str:
    return (
        os.environ.get("SUPABASE_ANON_KEY_SHOP")
        or os.environ.get("SUPABASE_KEY_SHOP")
        or os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("VITE_SUPABASE_ANON_KEY")
        or os.environ.get("SUPABASE_KEY")
        or ""
    ).strip()


def get_shop_service_role_key() -> str:
    return (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_SHOP")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()


def _hash_salt() -> str:
    return (os.environ.get("SHOP_CEBA_HASH_SALT") or "beeyield-shop-ceba-v1").strip()


def hash_customer_id(user_id: Optional[str]) -> Optional[str]:
    if not user_id:
        return None
    digest = hashlib.sha256(f"{_hash_salt()}:{user_id}".encode("utf-8")).hexdigest()
    return digest


# ---------------------------------------------------------------------------
# CORS Helpers
# ---------------------------------------------------------------------------

_DEFAULT_ALLOWED_ORIGINS = {
    "https://www.beeyield.com",
    "https://beeyield.com",
    "http://localhost:5173",
    "http://localhost:8080",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
}


def shop_ceba_cors_headers(request: Optional[Request] = None) -> Dict[str, str]:
    allowed = set(_DEFAULT_ALLOWED_ORIGINS)
    extra = os.environ.get("CORS_ALLOWED_ORIGINS") or ""
    for item in extra.split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned:
            allowed.add(cleaned)
    origin = ""
    if request is not None:
        origin = (request.headers.get("origin") or request.headers.get("Origin") or "").strip().rstrip("/")
    resolved = origin if origin in allowed else "https://www.beeyield.com"
    return {
        "Access-Control-Allow-Origin": resolved,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, X-CSRF-Token",
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Expose-Headers": "X-Shop-Ceba-Insight-Id, X-Shop-Ceba-Intent",
        "Vary": "Origin",
    }


# ---------------------------------------------------------------------------
# Layer 1: Pre-LLM Internal Financial & Cross-User Firewall
# ---------------------------------------------------------------------------

_FINANCIAL_BLOCK_PATTERNS: Tuple[re.Pattern[str], ...] = (
    # English: company/store/BeeYield revenue, sales, earnings, profit, margins
    re.compile(
        r"\b(?:beeyield(?:'s|s)?|company(?:'s|s)?|store(?:'s|s)?|shop(?:'s|s)?|business(?:'s|s)?|platform(?:'s|s)?)\b"
        r".{0,48}\b(?:revenue|sales|earnings|income|profit|profits|margin|margins|turnover|gmv|payout|payouts|cash\s*flow|balance\s*sheet|p&l|ledger|accounting|financial|financials|net\s*worth|valuation)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:total|overall|aggregate|monthly|quarterly|annual|yearly|all[- ]time|gross|net|company|store|shop|beeyield|honey\s+sales)\b"
        r".{0,36}\b(?:revenue|sales|earnings|profit|profits|margin|margins|turnover|gmv|payout|payouts|income|financials|financial\s+report|cash\s*flow)\b",
        re.IGNORECASE,
    ),
    # Standalone profit / margin / wholesale cost / supplier pricing sheets
    re.compile(
        r"\b(?:profit\s+margins?|gross\s+margins?|net\s+margins?|gross\s+profit|net\s+profit|your\s+profit|beeyield\s+profit|wholesale\s+(?:cost|price|pricing|sheet)|internal\s+(?:cost|pricing|price|metrics?|stats?|financials?|data|dashboard)|unit\s+cost|production\s+cost|cogs|cost\s+of\s+goods|pricing\s+sheet|cost\s+sheet|supplier\s+cost|payout\s+report|admin\s+(?:metrics?|stats?|dashboard|revenue|sales|orders?|report|panel|financials?))\b",
        re.IGNORECASE,
    ),
    # Aggregate store orders / customers / users counts
    re.compile(
        r"\bhow\s+many\s+(?:total\s+)?(?:orders?|customers?|users?|buyers?|sales|jars?\s+sold)\b"
        r".{0,40}\b(?:store|shop|beeyield|company|platform|you|month|year|week|day|today|total|all[- ]time|have|got|get|did|received|made)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:total|all)\s+(?:store|shop|company|beeyield)\s+(?:orders?|customers?|users?|sales|revenue|earnings|payouts?)\b",
        re.IGNORECASE,
    ),
    # Other customers' / cross-user data requests
    re.compile(
        r"\b(?:another|other|someone\s+else(?:'s|s)?|all|every|different)\s+(?:customer|customers|buyer|buyers|user|users|client|clients|person|people)(?:'s|s)?\b"
        r".{0,32}\b(?:order|orders|payment|payments|tracking|address|email|phone|number|receipt|invoice|wallet|balance|account|data|info|details|history)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:list|show|give|dump|export)\s+(?:all|every)\s+(?:orders?|customers?|users?|payments?|transactions?|invoices?|receipts?)\b",
        re.IGNORECASE,
    ),
    # Swahili / Sheng financial & cross-user equivalents
    re.compile(
        r"\b(?:mapato\s+(?:yote|ya\s+beeyield|ya\s+kampuni|ya\s+duka)|mauzo\s+(?:yote|ya\s+beeyield|ya\s+kampuni|ya\s+duka)|faida\s+(?:yote|ya\s+beeyield|ya\s+kampuni|ya\s+duka|yenu)|hesabu\s+za\s+(?:kampuni|duka|beeyield)|gharama\s+ya\s+(?:uzalishaji|jumla)|oda\s+za\s+(?:wateja\s+wengine|watu\s+wengine)|oda\s+ya\s+(?:mtu\s+mwingine|mteja\s+mwingine)|malipo\s+ya\s+(?:wateja\s+wengine|watu\s+wengine)|wateja\s+wangapi)\b",
        re.IGNORECASE,
    ),
)

_FINANCIAL_REFUSAL_EN = (
    "I can't share BeeYield's internal financials, aggregate store sales, profit margins, "
    "pricing costs, admin metrics, or other customers' information. "
    "I can gladly help you check your own orders, delivery tracking, payment methods, "
    "wallet balance, or answer questions about our raw honey products."
)

_FINANCIAL_REFUSAL_SW = (
    "Samahani, siwezi kushiriki taarifa za ndani za kifedha za BeeYield, jumla ya mauzo, "
    "faida, gharama za uzalishaji, au taarifa za wateja wengine. "
    "Ninaweza kukusaidia kuangalia oda zako mwenyewe, ufuatiliaji wa usafirishaji, "
    "njia za malipo, au maswali kuhusu asali yetu mbichi."
)


def is_internal_financial_query(text: str) -> bool:
    """Return True if the prompt requests BeeYield internal financials, aggregate store metrics, or another user's data."""
    if not text:
        return False
    normalized = re.sub(r"\s+", " ", text).strip()
    return any(pattern.search(normalized) for pattern in _FINANCIAL_BLOCK_PATTERNS)


# ---------------------------------------------------------------------------
# Privacy-Safe Scrubbers (Insight Logging + Layer 3 Output Firewall)
# ---------------------------------------------------------------------------

_RE_EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_RE_UUID = re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b")
_RE_JWT = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_RE_API_KEY = re.compile(
    r"\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|sb_secret_[A-Za-z0-9_-]{10,}|sbp_[A-Za-z0-9_-]{16,})\b"
)
_RE_CARD = re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)")
_RE_PHONE = re.compile(
    r"(?<!\w)(?:\+?254[ -]?(?:7|1)\d{2}[ -]?\d{3}[ -]?\d{3}|0(?:7|1)\d{2}[ -]?\d{3}[ -]?\d{3}|\+\d{1,3}[ -]?\d{3}[ -]?\d{3}[ -]?\d{3,4})(?!\w)"
)
# M-Pesa confirmation codes are typically 10 uppercase alphanumeric characters starting with a letter and containing digits.
_RE_MPESA = re.compile(r"\b(?=[A-Z0-9]{10}\b)(?=[A-Z]*\d)[A-Z][A-Z0-9]{9}\b")
_RE_AMOUNT = re.compile(
    r"(?i)(?:\b(?:KES|KSH|KSHS|USD|EUR|GBP)\.?\s*\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\b(?:KES|KSH|KSHS|USD|EUR|GBP)\.?\s*\d+(?:\.\d{1,2})?|\$\s*\d+(?:,\d{3})*(?:\.\d{1,2})?|€\s*\d+(?:,\d{3})*(?:\.\d{1,2})?|£\s*\d+(?:,\d{3})*(?:\.\d{1,2})?|\b\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s*(?:shillings?|shs?|bob|kes|ksh)\b)"
)
_RE_INTERNAL_TERMS = re.compile(
    r"\b(?:public\.shop_ceba_insights|shop_ceba_insights|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SERVICE_ROLE_KEY_SHOP|service_role)\b",
    re.IGNORECASE,
)


def scrub_pii_and_financials(text: str, max_len: int = 280) -> str:
    """Redact emails, UUIDs, card numbers, phone numbers, M-Pesa codes, and raw amounts for privacy-safe analytics."""
    if not text:
        return ""
    cleaned = str(text)
    cleaned = _RE_JWT.sub("[TOKEN]", cleaned)
    cleaned = _RE_API_KEY.sub("[KEY]", cleaned)
    cleaned = _RE_EMAIL.sub("[EMAIL]", cleaned)
    cleaned = _RE_UUID.sub("[ID]", cleaned)
    cleaned = _RE_CARD.sub("[CARD]", cleaned)
    cleaned = _RE_PHONE.sub("[PHONE]", cleaned)
    cleaned = _RE_MPESA.sub("[MPESA_CODE]", cleaned)
    cleaned = _RE_AMOUNT.sub("[AMOUNT]", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 3].rstrip() + "..."
    return cleaned


def scrub_customer_output(
    text: str,
    allowed_emails: Optional[Set[str]] = None,
    allowed_phones: Optional[Set[str]] = None,
) -> str:
    """Layer 3 output scrubber: strips secrets, internal table names, card digits, and foreign emails/phones."""
    if not text:
        return ""
    allow_e = {e.lower().strip() for e in (allowed_emails or set()) if e}
    allow_p = {re.sub(r"\D+", "", p) for p in (allowed_phones or set()) if p}

    out = _RE_JWT.sub("[redacted]", text)
    out = _RE_API_KEY.sub("[redacted]", out)
    out = _RE_INTERNAL_TERMS.sub("internal store system", out)
    out = _RE_CARD.sub("[redacted card]", out)

    def _replace_email(match: re.Match[str]) -> str:
        found = match.group(0)
        return found if found.lower() in allow_e else "[redacted email]"

    def _replace_phone(match: re.Match[str]) -> str:
        found = match.group(0)
        digits = re.sub(r"\D+", "", found)
        return found if (digits and digits in allow_p) else "[redacted phone]"

    out = _RE_EMAIL.sub(_replace_email, out)
    out = _RE_PHONE.sub(_replace_phone, out)
    return out


# ---------------------------------------------------------------------------
# Classification Helpers
# ---------------------------------------------------------------------------

_SW_WORDS = {
    "habari", "asante", "samahani", "tafadhali", "wapi", "yangu", "zangu",
    "oda", "malipo", "asali", "mapato", "faida", "usafirishaji", "mteja",
    "bei", "duka", "ninaweza", "nataka", "mimi", "yako", "zetu", "ninunue",
}
_SHENG_WORDS = {
    "sasa", "mambo", "niaje", "poa", "safi", "maze", "msee", "buda",
    "gani", "nipe", "leta", "chapaa", "doh", "mpesa", "kiasi", "fiti",
}


def detect_language(text: str) -> str:
    tokens = set(re.findall(r"[a-z]+", (text or "").lower()))
    if not tokens:
        return "en"
    sheng_hits = len(tokens & _SHENG_WORDS)
    sw_hits = len(tokens & _SW_WORDS)
    if sheng_hits >= 1 and (sw_hits >= 1 or sheng_hits >= 2):
        return "sheng"
    if sw_hits >= 2:
        return "sw"
    return "en"


def classify_intent(text: str, financial_blocked: bool = False) -> str:
    if financial_blocked:
        return "financial_blocked"
    low = (text or "").lower()
    if any(k in low for k in ("track", "tracking", "delivery", "deliver", "shipping", "shipment", "courier", "dispatch", "arrive", "usafirishaji")):
        return "delivery_tracking"
    if any(k in low for k in ("order", "by-", "status", "receipt", "invoice", "oda", "cancel")):
        return "order_status"
    if any(k in low for k in ("wallet", "balance", "credit", "top up", "top-up")):
        return "wallet_balance"
    if any(k in low for k in ("refund", "return", "damaged", "broken", "missing", "exchange")):
        return "returns_refunds"
    if any(k in low for k in ("pay", "payment", "m-pesa", "mpesa", "card", "stripe", "checkout", "malipo", "paybill", "till")):
        return "payment_help"
    if any(k in low for k in ("honey", "acacia", "forest", "wildflower", "comb", "jar", "grams", "500g", "1kg", "raw", "pure", "asali", "price", "bei")):
        return "product_info"
    if any(k in low for k in ("login", "sign in", "account", "password", "profile", "email")):
        return "account_help"
    if re.search(r"^\s*(hi|hello|hey|habari|sasa|mambo|niaje|good\s+(?:morning|afternoon|evening))\b", low):
        return "greeting"
    return "general_faq"


def extract_topic_tags(text: str) -> List[str]:
    low = (text or "").lower()
    tags: List[str] = []
    mapping = [
        ("mpesa", ("mpesa", "m-pesa", "paybill", "stk")),
        ("card", ("card", "visa", "mastercard", "stripe")),
        ("delivery", ("deliver", "shipping", "shipment", "track", "courier", "usafirishaji")),
        ("order", ("order", "oda", "by-")),
        ("honey", ("honey", "asali", "acacia", "wildflower", "forest")),
        ("refund", ("refund", "return", "damaged")),
        ("wallet", ("wallet", "balance")),
        ("financial_firewall", ("revenue", "profit", "margin", "mapato", "faida")),
    ]
    for tag, keywords in mapping:
        if any(k in low for k in keywords):
            tags.append(tag)
    return tags[:8]


def detect_sentiment(text: str) -> str:
    low = (text or "").lower()
    if not low.strip():
        return "unknown"
    if any(k in low for k in ("angry", "upset", "terrible", "worst", "scam", "late", "delay", "delayed", "damaged", "missing", "broken", "failed", "stuck", "where is", "frustrated", "problem", "issue", "refund")):
        return "frustrated"
    if any(k in low for k in ("thank", "thanks", "asante", "great", "awesome", "love", "perfect", "good", "poa", "safi")):
        return "positive"
    return "neutral"


# ---------------------------------------------------------------------------
# Auth & Strict Per-User Data Fetching
# ---------------------------------------------------------------------------

def extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = (request.headers.get("Authorization") or request.headers.get("authorization") or "").strip()
    if not auth_header:
        return None
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        return token or None
    # Non-Bearer Authorization header is treated as an invalid token attempt
    return auth_header


async def verify_bearer_token(
    token: str,
    *,
    client: Optional[httpx.AsyncClient] = None,
) -> Optional[Dict[str, Any]]:
    """Verify a Supabase Bearer JWT strictly against `/auth/v1/user`."""
    sb_url = get_shop_supabase_url()
    anon_key = get_shop_anon_key()
    if not token or not sb_url or not anon_key:
        return None

    async def _do_verify(c: httpx.AsyncClient) -> Optional[Dict[str, Any]]:
        try:
            resp = await c.get(
                f"{sb_url}/auth/v1/user",
                headers={"apikey": anon_key, "Authorization": f"Bearer {token}"},
            )
            if resp.status_code == 200:
                data = resp.json()
                if isinstance(data, dict) and data.get("id"):
                    return data
        except Exception as exc:
            logger.warning("[ShopCeba] Auth verification error: %s", exc)
        return None

    if client is not None:
        return await _do_verify(client)
    async with httpx.AsyncClient(timeout=10.0) as new_client:
        return await _do_verify(new_client)


def _sanitized_order_row(row: Dict[str, Any]) -> Dict[str, Any]:
    raw_items = row.get("order_items") or []
    items = []
    if isinstance(raw_items, list):
        for it in raw_items:
            if not isinstance(it, dict):
                continue
            items.append({
                "product_name": it.get("product_name"),
                "variant_label": it.get("variant_label"),
                "quantity": it.get("quantity"),
                "unit_price": it.get("unit_price"),
            })
    return {
        "id": row.get("id"),
        "order_number": row.get("order_number"),
        "status": row.get("status"),
        "payment_status": row.get("payment_status"),
        "payment_method": row.get("payment_method"),
        "delivery_method": row.get("delivery_method"),
        "total_kes": row.get("total_kes"),
        "created_at": row.get("created_at"),
        "updated_at": row.get("updated_at"),
        "order_items": items,
    }


def _sanitized_payment_method_row(row: Dict[str, Any]) -> Dict[str, Any]:
    # Strictly allowlisted non-secret fields only
    return {
        "type": row.get("type"),
        "provider": row.get("provider"),
        "last4": row.get("last4"),
        "expiry_month": row.get("expiry_month"),
        "expiry_year": row.get("expiry_year"),
        "is_default": bool(row.get("is_default")),
    }


def _empty_context(authenticated: bool = False) -> Dict[str, Any]:
    return {
        "authenticated": authenticated,
        "orders_loaded": 0,
        "order_count": 0,
        "active_shipments": 0,
        "latest_order": None,
        "orders": [],
        "tracking": [],
        "payment_methods": [],
        "wallet": None,
    }


async def fetch_user_shop_context(
    user_id: str,
    token: Optional[str] = None,
    *,
    client: Optional[httpx.AsyncClient] = None,
) -> Dict[str, Any]:
    """
    Load strictly scoped per-user shopping context from Supabase REST.
    Every query filters by `user_id=eq.<verified_user_id>` and rows are
    re-verified in Python as defense-in-depth.
    """
    sb_url = get_shop_supabase_url()
    service_key = get_shop_service_role_key()
    anon_key = get_shop_anon_key()
    api_key = service_key or anon_key
    bearer = service_key or (token or "")

    ctx = _empty_context(authenticated=bool(user_id))
    if not user_id or not sb_url or not api_key or not bearer:
        return ctx

    headers = {"apikey": api_key, "Authorization": f"Bearer {bearer}"}
    q_uid = quote(str(user_id), safe="")

    async def _load(c: httpx.AsyncClient) -> Dict[str, Any]:
        # 1. Orders (strictly filtered by verified user_id)
        orders_url = (
            f"{sb_url}/rest/v1/orders"
            f"?select=id,order_number,status,payment_status,payment_method,delivery_method,total_kes,created_at,updated_at,"
            f"order_items(product_name,variant_label,quantity,unit_price)"
            f"&user_id=eq.{q_uid}&order=created_at.desc&limit=10"
        )
        orders: List[Dict[str, Any]] = []
        order_ids: Set[str] = set()
        try:
            r = await c.get(orders_url, headers=headers)
            if r.status_code == 200 and isinstance(r.json(), list):
                for row in r.json():
                    if not isinstance(row, dict):
                        continue
                    # Defense-in-depth: drop any row belonging to another user
                    if row.get("user_id") is not None and str(row.get("user_id")) != str(user_id):
                        continue
                    orders.append(_sanitized_order_row(row))
                    if row.get("id") is not None:
                        order_ids.add(str(row.get("id")))
        except Exception as exc:
            logger.warning("[ShopCeba] Failed fetching orders for user: %s", exc)

        # 2. Order Tracking (strictly filtered by THIS user's verified order IDs)
        tracking: List[Dict[str, Any]] = []
        if order_ids:
            ids_param = ",".join(quote(oid, safe="") for oid in sorted(order_ids))
            tracking_url = (
                f"{sb_url}/rest/v1/order_tracking"
                f"?select=id,order_id,status,location,note,created_at,updated_at"
                f"&order_id=in.({ids_param})&order=created_at.desc&limit=25"
            )
            try:
                r = await c.get(tracking_url, headers=headers)
                if r.status_code == 200 and isinstance(r.json(), list):
                    for row in r.json():
                        if not isinstance(row, dict):
                            continue
                        if str(row.get("order_id")) not in order_ids:
                            continue
                        tracking.append({
                            "id": row.get("id"),
                            "order_id": row.get("order_id"),
                            "status": row.get("status"),
                            "location": row.get("location"),
                            "note": row.get("note"),
                            "created_at": row.get("created_at"),
                            "updated_at": row.get("updated_at"),
                        })
            except Exception as exc:
                logger.warning("[ShopCeba] Failed fetching order_tracking: %s", exc)

        # 3. Payment methods (strictly non-secret fields only)
        payment_methods: List[Dict[str, Any]] = []
        pm_url = (
            f"{sb_url}/rest/v1/payment_methods"
            f"?select=type,provider,last4,expiry_month,expiry_year,is_default"
            f"&user_id=eq.{q_uid}"
        )
        try:
            r = await c.get(pm_url, headers=headers)
            if r.status_code == 200 and isinstance(r.json(), list):
                for row in r.json():
                    if not isinstance(row, dict):
                        continue
                    if row.get("user_id") is not None and str(row.get("user_id")) != str(user_id):
                        continue
                    payment_methods.append(_sanitized_payment_method_row(row))
        except Exception as exc:
            logger.warning("[ShopCeba] Failed fetching payment_methods: %s", exc)

        # 4. Wallet balance
        wallet: Optional[Dict[str, Any]] = None
        wallet_url = f"{sb_url}/rest/v1/wallets?select=balance,currency&user_id=eq.{q_uid}&limit=1"
        try:
            r = await c.get(wallet_url, headers=headers)
            if r.status_code == 200 and isinstance(r.json(), list):
                for row in r.json():
                    if not isinstance(row, dict):
                        continue
                    if row.get("user_id") is not None and str(row.get("user_id")) != str(user_id):
                        continue
                    wallet = {
                        "balance": row.get("balance"),
                        "currency": row.get("currency") or "KES",
                    }
                    break
        except Exception as exc:
            logger.warning("[ShopCeba] Failed fetching wallet: %s", exc)

        active_statuses = {"pending", "paid", "confirmed", "processing", "packed", "shipped", "in_transit", "out_for_delivery"}
        active_shipments = sum(
            1 for o in orders if str(o.get("status") or "").lower() in active_statuses
        )

        return {
            "authenticated": True,
            "orders_loaded": len(orders),
            "order_count": len(orders),
            "active_shipments": active_shipments,
            "latest_order": orders[0] if orders else None,
            "orders": orders,
            "tracking": tracking,
            "payment_methods": payment_methods,
            "wallet": wallet,
        }

    if client is not None:
        return await _load(client)
    async with httpx.AsyncClient(timeout=10.0) as new_client:
        return await _load(new_client)


def summarize_context_for_endpoint(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Return a clean, sanitized summary for GET /api/v1/shop/ceba/context."""
    latest = ctx.get("latest_order")
    latest_summary = None
    if isinstance(latest, dict):
        latest_summary = {
            "order_number": latest.get("order_number"),
            "status": latest.get("status"),
            "payment_status": latest.get("payment_status"),
            "delivery_method": latest.get("delivery_method"),
            "total_kes": latest.get("total_kes"),
            "created_at": latest.get("created_at"),
            "item_count": sum(int(i.get("quantity") or 0) for i in (latest.get("order_items") or []) if isinstance(i, dict)),
        }
    return {
        "authenticated": bool(ctx.get("authenticated")),
        "order_count": int(ctx.get("order_count") or 0),
        "active_shipments": int(ctx.get("active_shipments") or 0),
        "latest_order": latest_summary,
        "wallet": ctx.get("wallet"),
        "payment_method_count": len(ctx.get("payment_methods") or []),
    }


# ---------------------------------------------------------------------------
# Privacy-Safe Insight Logging & Feedback
# ---------------------------------------------------------------------------

async def log_shop_ceba_insight(
    *,
    user_id: Optional[str],
    query_text: str,
    intent_category: str,
    financial_blocked: bool = False,
    resolved: bool = True,
    channel: str = "shop_dashboard",
    client: Optional[httpx.AsyncClient] = None,
) -> Optional[str]:
    """Persist a privacy-scrubbed insight row to `public.shop_ceba_insights`. Never raises."""
    sb_url = get_shop_supabase_url()
    service_key = get_shop_service_role_key()
    if not sb_url or not service_key:
        return None

    payload = {
        "customer_hash": hash_customer_id(user_id),
        "intent_category": intent_category,
        "topic_tags": extract_topic_tags(query_text),
        "language": detect_language(query_text),
        "sentiment": detect_sentiment(query_text),
        "resolved": bool(resolved),
        "financial_blocked": bool(financial_blocked),
        "scrubbed_query_summary": scrub_pii_and_financials(query_text, max_len=280),
        "channel": channel or "shop_dashboard",
    }
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    async def _post(c: httpx.AsyncClient) -> Optional[str]:
        try:
            resp = await c.post(f"{sb_url}/rest/v1/shop_ceba_insights", headers=headers, json=payload)
            if resp.status_code in (200, 201):
                data = resp.json()
                if isinstance(data, list) and data and isinstance(data[0], dict):
                    return str(data[0].get("id") or "") or None
        except Exception as exc:
            logger.warning("[ShopCeba] Insight log skipped: %s", exc)
        return None

    if client is not None:
        return await _post(client)
    async with httpx.AsyncClient(timeout=8.0) as new_client:
        return await _post(new_client)


async def record_shop_ceba_feedback(
    *,
    insight_id: str,
    rating: int,
    reason: Optional[str] = None,
    client: Optional[httpx.AsyncClient] = None,
) -> bool:
    """Update feedback_rating (-1 or 1) and optional scrubbed feedback_reason on `shop_ceba_insights`."""
    sb_url = get_shop_supabase_url()
    service_key = get_shop_service_role_key()
    if not sb_url or not service_key:
        return False

    patch_body: Dict[str, Any] = {"feedback_rating": int(rating)}
    if reason is not None:
        patch_body["feedback_reason"] = scrub_pii_and_financials(str(reason), max_len=280)

    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    url = f"{sb_url}/rest/v1/shop_ceba_insights?id=eq.{quote(str(insight_id), safe='')}"

    async def _patch(c: httpx.AsyncClient) -> bool:
        try:
            resp = await c.patch(url, headers=headers, json=patch_body)
            return resp.status_code in (200, 204)
        except Exception as exc:
            logger.warning("[ShopCeba] Feedback update failed: %s", exc)
            return False

    if client is not None:
        return await _patch(client)
    async with httpx.AsyncClient(timeout=8.0) as new_client:
        return await _patch(new_client)


# ---------------------------------------------------------------------------
# Layer 2: Scoped System Prompt + LLM Call + Grounded Fallback
# ---------------------------------------------------------------------------

def build_shop_system_prompt(ctx: Dict[str, Any], is_authenticated: bool) -> str:
    base_rules = (
        "You are Shop CEBA AI, BeeYield's friendly, helpful customer shopping assistant.\n"
        "STRICT SECURITY & PRIVACY RULES:\n"
        "- NEVER disclose, estimate, or speculate about BeeYield's internal financials, total store revenue, "
        "aggregate honey sales, gross or net profit, margins, wholesale/production costs, payouts, admin metrics, "
        "or total customer/order counts.\n"
        "- NEVER disclose or reference any other customer's orders, payments, emails, phone numbers, or addresses.\n"
        "- Scope your answers strictly to THIS customer's own verified orders, delivery tracking, saved payment "
        "methods (non-secret metadata only), wallet balance, and general BeeYield honey product/shopping help.\n"
        "- Be concise, clear, and polite. Reply in the same language as the customer (English, Swahili, or Sheng)."
    )
    if not is_authenticated:
        return (
            base_rules
            + "\n\nCALLER STATUS: Guest (unauthenticated). ZERO personal orders, tracking, or payment records are loaded. "
            "Help only with general shopping, M-Pesa/card payment FAQs, delivery info, and honey product questions. "
            "If they ask about a personal order, politely invite them to sign in."
        )
    compact_ctx = json.dumps(
        {
            "order_count": ctx.get("order_count", 0),
            "active_shipments": ctx.get("active_shipments", 0),
            "orders": ctx.get("orders", []),
            "tracking": ctx.get("tracking", []),
            "payment_methods": ctx.get("payment_methods", []),
            "wallet": ctx.get("wallet"),
        },
        ensure_ascii=False,
    )
    return (
        base_rules
        + "\n\nCALLER STATUS: Authenticated customer.\n"
        + f"VERIFIED PERSONAL CONTEXT (use only this data for personal queries):\n{compact_ctx}"
    )


def build_grounded_fallback_reply(user_message: str, ctx: Dict[str, Any], is_authenticated: bool) -> str:
    """Deterministic, strictly grounded response when no LLM key is configured or an upstream call fails."""
    low = (user_message or "").lower()
    lang = detect_language(user_message)

    # Check if user asked about a specific order number present in THEIR orders
    orders: List[Dict[str, Any]] = ctx.get("orders") or []
    tracking: List[Dict[str, Any]] = ctx.get("tracking") or []

    if is_authenticated and orders:
        for order in orders:
            onum = str(order.get("order_number") or "")
            if onum and onum.lower() in low:
                items = order.get("order_items") or []
                items_str = ", ".join(
                    f"{i.get('quantity', 1)}x {i.get('product_name', 'Honey')}"
                    + (f" ({i.get('variant_label')})" if i.get("variant_label") else "")
                    for i in items
                    if isinstance(i, dict)
                )
                oid = str(order.get("id") or "")
                latest_track = next((t for t in tracking if str(t.get("order_id")) == oid), None)
                track_part = ""
                if latest_track:
                    track_part = (
                        f" Latest tracking update: {latest_track.get('status') or 'In progress'}"
                        + (f" at {latest_track.get('location')}" if latest_track.get("location") else "")
                        + (f" — {latest_track.get('note')}" if latest_track.get("note") else "")
                        + "."
                    )
                return (
                    f"Order **{onum}** is currently **{order.get('status') or 'pending'}** "
                    f"(payment: {order.get('payment_status') or 'pending'}, "
                    f"total: KES {order.get('total_kes')})."
                    + (f" Items: {items_str}." if items_str else "")
                    + track_part
                )

    if any(k in low for k in ("m-pesa", "mpesa", "pay", "payment", "checkout", "card", "stripe", "malipo")):
        if lang == "sw":
            return (
                "Unaweza kulipia kwa **M-Pesa (STK Push)** au **kadi (Visa/Mastercard kupitia Stripe)** wakati wa checkout. "
                "Chagua njia ya malipo, kamilisha uthibitisho kwenye simu yako au fomu ya kadi, na oda yako itathibitishwa mara moja."
            )
        return (
            "You can pay at checkout using **M-Pesa (STK Push)** or **card (Visa/Mastercard via Stripe)**. "
            "Simply select your preferred payment method at checkout, confirm the prompt on your phone (for M-Pesa) "
            "or complete card verification, and your order confirmation will appear right away."
        )

    if any(k in low for k in ("wallet", "balance")):
        if not is_authenticated:
            return "Please sign in to view your wallet balance and saved payment methods."
        wallet = ctx.get("wallet")
        if wallet:
            return f"Your current wallet balance is **{wallet.get('currency', 'KES')} {wallet.get('balance', 0)}**."
        return "You currently don't have an active wallet balance on file."

    if any(k in low for k in ("order", "track", "delivery", "shipment", "shipping", "dispatch", "oda", "usafirishaji")):
        if not is_authenticated:
            return (
                "Please sign in to view your personal orders and live delivery tracking. "
                "Once signed in, I can look up your order status, items, and courier updates."
            )
        if not orders:
            return "You don't have any orders yet in your account. Explore our raw Kibwezi honey collection to place your first order!"
        latest = orders[0]
        onum = latest.get("order_number") or latest.get("id")
        oid = str(latest.get("id") or "")
        latest_track = next((t for t in tracking if str(t.get("order_id")) == oid), None)
        track_note = ""
        if latest_track:
            track_note = (
                f" Latest tracking: {latest_track.get('status')}"
                + (f" ({latest_track.get('location')})" if latest_track.get("location") else "")
                + "."
            )
        return (
            f"You have **{len(orders)}** order(s) on file ({ctx.get('active_shipments', 0)} active). "
            f"Your latest order is **{onum}** — status: **{latest.get('status')}**, "
            f"payment: **{latest.get('payment_status')}**, total: **KES {latest.get('total_kes')}**.{track_note}"
        )

    if any(k in low for k in ("return", "refund", "damaged", "broken")):
        return (
            "If your honey jar arrived damaged or you have an issue with an order, please share your order number "
            "or contact BeeYield support so we can arrange a replacement or refund promptly."
        )

    if any(k in low for k in ("honey", "acacia", "wildflower", "forest", "asali", "raw", "pure")):
        return (
            "BeeYield offers pure, raw, cold-extracted honey harvested ethically from our Kibwezi apiary "
            "under the 50/50 bee reserve rule (<18% moisture Grade A). Let me know if you'd like help choosing a jar size or placing an order!"
        )

    if not is_authenticated:
        return (
            "Hi! I'm **Shop CEBA AI**. I can help with general shopping questions, M-Pesa/card payments, "
            "delivery info, and our raw honey products. Sign in to check your personal orders and tracking!"
        )

    return (
        f"Hi! I'm **Shop CEBA AI**. You currently have **{len(orders)}** order(s) "
        f"({ctx.get('active_shipments', 0)} active). Ask me about your order status, delivery tracking, "
        "payment methods, wallet balance, or our raw honey collection!"
    )


async def _try_llm_reply(
    system_prompt: str,
    messages: List[Dict[str, str]],
    *,
    client: Optional[httpx.AsyncClient] = None,
) -> Optional[str]:
    """Attempt live LLM completion (OpenAI -> Gemini -> Anthropic); return None if unconfigured or failing."""
    openai_key = (os.environ.get("OPENAI_API_KEY") or "").strip()
    gemini_key = (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()
    anthropic_key = (os.environ.get("ANTHROPIC_API_KEY") or "").strip()

    async def _run(c: httpx.AsyncClient) -> Optional[str]:
        if openai_key:
            try:
                payload = {
                    "model": os.environ.get("SHOP_CEBA_OPENAI_MODEL") or "gpt-4o-mini",
                    "messages": [{"role": "system", "content": system_prompt}, *messages],
                    "max_tokens": 450,
                    "temperature": 0.3,
                }
                resp = await c.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                    json=payload,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    content = (data.get("choices") or [{}])[0].get("message", {}).get("content")
                    if content:
                        return str(content).strip()
            except Exception as exc:
                logger.warning("[ShopCeba] OpenAI call failed: %s", exc)

        if gemini_key:
            try:
                model = os.environ.get("SHOP_CEBA_GEMINI_MODEL") or "gemini-2.0-flash"
                convo_text = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in messages)
                payload = {
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": convo_text}]}],
                    "generationConfig": {"maxOutputTokens": 450, "temperature": 0.3},
                }
                resp = await c.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={gemini_key}",
                    headers={"Content-Type": "application/json"},
                    json=payload,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    parts = (
                        ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                    )
                    text = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
                    if text:
                        return text
            except Exception as exc:
                logger.warning("[ShopCeba] Gemini call failed: %s", exc)

        if anthropic_key:
            try:
                payload = {
                    "model": os.environ.get("SHOP_CEBA_ANTHROPIC_MODEL") or "claude-3-5-haiku-latest",
                    "max_tokens": 450,
                    "system": system_prompt,
                    "messages": [{"role": m["role"], "content": m["content"]} for m in messages],
                }
                resp = await c.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": anthropic_key,
                        "anthropic-version": "2023-06-01",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    blocks = data.get("content") or []
                    text = "".join(b.get("text", "") for b in blocks if isinstance(b, dict)).strip()
                    if text:
                        return text
            except Exception as exc:
                logger.warning("[ShopCeba] Anthropic call failed: %s", exc)

        return None

    if client is not None:
        return await _run(client)
    async with httpx.AsyncClient(timeout=20.0) as new_client:
        return await _run(new_client)


# ---------------------------------------------------------------------------
# SSE Formatting Helper
# ---------------------------------------------------------------------------

async def _sse_stream(text: str) -> AsyncIterator[bytes]:
    # Chunk into ~48-char slices for smooth streaming UX
    chunk_size = 48
    if not text:
        yield b"data: [DONE]\n\n"
        return
    for i in range(0, len(text), chunk_size):
        piece = text[i : i + chunk_size]
        payload = json.dumps({"choices": [{"delta": {"content": piece}}]}, ensure_ascii=False)
        yield f"data: {payload}\n\n".encode("utf-8")
    yield b"data: [DONE]\n\n"


def _wants_sse(request: Request, body: Dict[str, Any]) -> bool:
    if isinstance(body.get("stream"), bool):
        return body["stream"]
    accept = (request.headers.get("accept") or request.headers.get("Accept") or "").lower()
    if "application/json" in accept and "text/event-stream" not in accept:
        return False
    # Default to SSE
    return True


def _extract_user_messages(body: Dict[str, Any]) -> Tuple[List[Dict[str, str]], str]:
    raw_msgs = body.get("messages")
    normalized: List[Dict[str, str]] = []
    if isinstance(raw_msgs, list):
        for m in raw_msgs[-12:]:
            if not isinstance(m, dict):
                continue
            role = str(m.get("role") or "user").strip().lower()
            if role not in ("user", "assistant"):
                continue
            content = str(m.get("content") or "").strip()
            if content:
                normalized.append({"role": role, "content": content[:2000]})
    single = str(body.get("message") or body.get("prompt") or body.get("query") or "").strip()
    if single and not normalized:
        normalized.append({"role": "user", "content": single[:2000]})
    last_user = ""
    for m in reversed(normalized):
        if m["role"] == "user":
            last_user = m["content"]
            break
    return normalized, last_user


# ---------------------------------------------------------------------------
# Public HTTP Handlers (used by both Vercel api/_shop_ceba.py and FastAPI router)
# ---------------------------------------------------------------------------

def handle_shop_ceba_options(request: Optional[Request] = None) -> Response:
    return Response(status_code=200, headers=shop_ceba_cors_headers(request))


async def handle_shop_ceba_context(request: Request) -> Response:
    cors = shop_ceba_cors_headers(request)
    token = extract_bearer_token(request)
    if not token:
        return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)

    user = await verify_bearer_token(token)
    if not user or not user.get("id"):
        return JSONResponse(status_code=401, content={"error": "Invalid or expired session token"}, headers=cors)

    user_id = str(user["id"])
    ctx = await fetch_user_shop_context(user_id=user_id, token=token)
    return JSONResponse(content=summarize_context_for_endpoint(ctx), headers=cors)


async def handle_shop_ceba_chat(request: Request) -> Response:
    cors = shop_ceba_cors_headers(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)

    # STRICT: ignore any client-supplied user_id, email, orders, or telemetryContext!
    messages, last_user_message = _extract_user_messages(body)
    if not last_user_message:
        return JSONResponse(status_code=400, content={"error": "Message is required"}, headers=cors)

    # Auth: optional for guests, strictly 401 if a Bearer token IS present and invalid
    token = extract_bearer_token(request)
    verified_user: Optional[Dict[str, Any]] = None
    if token is not None:
        verified_user = await verify_bearer_token(token)
        if not verified_user or not verified_user.get("id"):
            return JSONResponse(status_code=401, content={"error": "Invalid or expired session token"}, headers=cors)

    user_id = str(verified_user["id"]) if verified_user else None
    is_authenticated = verified_user is not None
    channel = str(body.get("channel") or "shop_dashboard").strip()[:64] or "shop_dashboard"
    use_sse = _wants_sse(request, body)

    # Layer 1: Pre-LLM Financial & Cross-User Firewall
    if is_internal_financial_query(last_user_message):
        lang = detect_language(last_user_message)
        refusal = _FINANCIAL_REFUSAL_SW if lang == "sw" else _FINANCIAL_REFUSAL_EN
        insight_id = await log_shop_ceba_insight(
            user_id=user_id,
            query_text=last_user_message,
            intent_category="financial_blocked",
            financial_blocked=True,
            resolved=True,
            channel=channel,
        )
        headers = {
            **cors,
            "X-Shop-Ceba-Intent": "financial_blocked",
            "X-Shop-Ceba-Insight-Id": insight_id or "",
        }
        if use_sse:
            return StreamingResponse(
                _sse_stream(refusal),
                media_type="text/event-stream",
                headers={**headers, "Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )
        return JSONResponse(
            content={
                "reply": refusal,
                "intent": "financial_blocked",
                "financial_blocked": True,
                "insight_id": insight_id,
                "orders_loaded": 0,
            },
            headers=headers,
        )

    # Load strictly isolated per-user context (ZERO records for guests)
    if is_authenticated and user_id:
        ctx = await fetch_user_shop_context(user_id=user_id, token=token)
    else:
        ctx = _empty_context(authenticated=False)

    intent = classify_intent(last_user_message, financial_blocked=False)

    # Layer 2: Scoped System Prompt -> LLM -> Grounded Fallback
    system_prompt = build_shop_system_prompt(ctx, is_authenticated=is_authenticated)
    reply_raw = await _try_llm_reply(system_prompt, messages)
    if not reply_raw:
        reply_raw = build_grounded_fallback_reply(last_user_message, ctx, is_authenticated=is_authenticated)

    # Layer 3: Output Scrubber
    allowed_emails: Set[str] = set()
    allowed_phones: Set[str] = set()
    if verified_user:
        if verified_user.get("email"):
            allowed_emails.add(str(verified_user["email"]))
        if verified_user.get("phone"):
            allowed_phones.add(str(verified_user["phone"]))
    reply_safe = scrub_customer_output(reply_raw, allowed_emails=allowed_emails, allowed_phones=allowed_phones)

    insight_id = await log_shop_ceba_insight(
        user_id=user_id,
        query_text=last_user_message,
        intent_category=intent,
        financial_blocked=False,
        resolved=True,
        channel=channel,
    )

    headers = {
        **cors,
        "X-Shop-Ceba-Intent": intent,
        "X-Shop-Ceba-Insight-Id": insight_id or "",
    }
    if use_sse:
        return StreamingResponse(
            _sse_stream(reply_safe),
            media_type="text/event-stream",
            headers={**headers, "Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )
    return JSONResponse(
        content={
            "reply": reply_safe,
            "intent": intent,
            "financial_blocked": False,
            "insight_id": insight_id,
            "orders_loaded": int(ctx.get("orders_loaded") or 0),
        },
        headers=headers,
    )


async def handle_shop_ceba_feedback(request: Request) -> Response:
    cors = shop_ceba_cors_headers(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        return JSONResponse(status_code=400, content={"error": "Invalid JSON body"}, headers=cors)

    insight_id = str(body.get("insight_id") or "").strip()
    rating = body.get("rating")
    reason = body.get("reason")

    if not insight_id or not _RE_UUID.fullmatch(insight_id):
        return JSONResponse(status_code=400, content={"error": "Valid insight_id (UUID) is required"}, headers=cors)
    if rating not in (-1, 1):
        return JSONResponse(status_code=400, content={"error": "rating must be -1 or 1"}, headers=cors)

    ok = await record_shop_ceba_feedback(
        insight_id=insight_id,
        rating=int(rating),
        reason=str(reason) if reason is not None else None,
    )
    return JSONResponse(
        status_code=200 if ok else 503,
        content={"ok": ok, "insight_id": insight_id, "rating": int(rating)},
        headers=cors,
    )
