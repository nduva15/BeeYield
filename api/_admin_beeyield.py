"""
Vercel-native BeeYield Admin Aggregation Endpoints.

Self-contained inside `api/` (underscore-prefixed so Vercel does not mount it as
a separate serverless function). Uses the BeeYield Supabase service-role key
server-side ONLY after verifying the caller's JWT belongs to an authorized admin,
allowing the Admin Dashboard to see every new signup, farmer, apiary/location,
hive per farmer, harvest, and batch across the entire BeeYield platform while
keeping normal users strictly isolated via per-user RLS.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

logger = logging.getLogger("beeyield.vercel_admin")

ADMIN_CORS_HEADERS: Dict[str, str] = {
    "Access-Control-Allow-Origin": "https://www.beeyield.com",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-CSRF-Token",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
}


def _admin_cors(request: Optional[Request] = None) -> Dict[str, str]:
    try:
        from api._security_guards import strict_cors_headers  # type: ignore
    except ImportError:
        from _security_guards import strict_cors_headers  # type: ignore
    return strict_cors_headers(request)

SOLE_ADMIN_EMAIL = (
    os.environ.get("ADMIN_EMAIL")
    or os.environ.get("SUPER_ADMIN_EMAIL")
    or "timothynduva349@gmail.com"
).strip().lower()

DEFAULT_ADMIN_EMAILS = {SOLE_ADMIN_EMAIL}


def _beeyield_url() -> str:
    return (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or ""
    ).rstrip("/")


def _beeyield_service_key() -> str:
    return (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or ""
    ).strip()


def _auth_project_candidates() -> List[Tuple[str, str]]:
    """All Supabase projects an admin might sign in through (CEBA, BeeYield, Shop)."""
    pairs: List[Tuple[str, str]] = []
    candidates = [
        (
            os.environ.get("SUPABASE_URL_CEBA") or os.environ.get("VITE_SUPABASE_URL_CEBA"),
            os.environ.get("SUPABASE_KEY_CEBA") or os.environ.get("VITE_SUPABASE_ANON_KEY_CEBA"),
        ),
        (
            os.environ.get("SUPABASE_URL_BEEYIELD") or os.environ.get("VITE_SUPABASE_URL_BEEYIELD"),
            os.environ.get("SUPABASE_KEY_BEEYIELD")
            or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD")
            or os.environ.get("VITE_SUPABASE_ANON_KEY_BEEYIELD")
            or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD"),
        ),
        (
            os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL"),
            os.environ.get("SUPABASE_ANON_KEY")
            or os.environ.get("VITE_SUPABASE_ANON_KEY")
            or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
            or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY"),
        ),
    ]
    seen: set[str] = set()
    for url, key in candidates:
        u = (url or "").rstrip("/")
        k = (key or "").strip()
        if u and k and u not in seen:
            seen.add(u)
            pairs.append((u, k))
    return pairs


def _allowed_admin_emails() -> set[str]:
    """Single-admin allowlist: only the sole verified admin email is permitted."""
    sole = (
        os.environ.get("ADMIN_EMAIL")
        or os.environ.get("SUPER_ADMIN_EMAIL")
        or "timothynduva349@gmail.com"
    ).strip().lower()
    return {sole} if sole else {"timothynduva349@gmail.com"}


def _is_email_verified(user_data: Dict[str, Any]) -> bool:
    return bool(
        user_data.get("email_confirmed_at")
        or user_data.get("confirmed_at")
        or user_data.get("emailVerified") is True
    )


def _is_admin_user_payload(user_data: Dict[str, Any]) -> bool:
    """
    Verified admin check: checks sole verified admin allowlist OR server-controlled
    app_metadata.role (never client-modifiable user_metadata).
    """
    email = str(user_data.get("email") or "").strip().lower()
    if not email or not _is_email_verified(user_data):
        return False
    if email in _allowed_admin_emails():
        return True
    app_meta = user_data.get("app_metadata") if isinstance(user_data.get("app_metadata"), dict) else {}
    app_role = str(app_meta.get("role") or "").strip().lower()
    return app_role in ("admin", "super_admin", "superadmin")


async def _is_db_admin_user(client: httpx.AsyncClient, user_id: str) -> bool:
    """Fallback check against public.profiles.role using server-side service key."""
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key or not user_id:
        return False
    rows = await _service_get_json(
        client,
        f"{base_url}/rest/v1/profiles?select=role&id=eq.{quote(user_id)}&limit=1",
        service_key,
    )
    if isinstance(rows, list) and rows:
        role = str(rows[0].get("role") or "").strip().lower()
        return role in ("admin", "super_admin", "superadmin")
    return False


async def _require_admin_user(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    cors = _admin_cors(request)
    auth_header = request.headers.get("Authorization") or request.headers.get("authorization") or ""
    token = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
    if not token:
        # Return 404 to conceal the existence of admin API routes from unauthenticated callers
        return None, JSONResponse(
            status_code=404,
            content={"error": "Not found"},
            headers=cors,
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        for base_url, api_key in _auth_project_candidates():
            try:
                resp = await client.get(
                    f"{base_url}/auth/v1/user",
                    headers={"apikey": api_key, "Authorization": f"Bearer {token}"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict) and data.get("id"):
                        if _is_admin_user_payload(data) or (
                            _is_email_verified(data) and await _is_db_admin_user(client, str(data["id"]))
                        ):
                            return data, None
                        return None, JSONResponse(
                            status_code=404,
                            content={"error": "Not found"},
                            headers=cors,
                        )
            except Exception as exc:
                logger.warning("Admin auth check failed against %s: %s", base_url, exc)
                continue

    return None, JSONResponse(
        status_code=404,
        content={"error": "Not found"},
        headers=cors,
    )


async def _service_get_json(client: httpx.AsyncClient, url: str, service_key: str) -> Any:
    try:
        resp = await client.get(
            url,
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
            },
        )
        if resp.status_code < 400:
            return resp.json()
        logger.warning("Supabase admin GET %s returned HTTP %s", url, resp.status_code)
    except Exception as exc:
        logger.warning("Supabase admin GET %s failed: %s", url, exc)
    return []


async def _service_get_table(
    client: httpx.AsyncClient,
    base_url: str,
    table: str,
    service_key: str,
    order_candidates: Tuple[str, ...] = ("created_at.desc",),
    limit: int = 2000,
) -> List[Dict[str, Any]]:
    """Fetches a table via service-role key, falling back cleanly if an order column differs."""
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }
    urls = [f"{base_url}/rest/v1/{table}?select=*&order={col}&limit={limit}" for col in order_candidates]
    urls.append(f"{base_url}/rest/v1/{table}?select=*&limit={limit}")
    for url in urls:
        try:
            resp = await client.get(url, headers=headers)
            if resp.status_code < 400:
                payload = resp.json()
                if isinstance(payload, list):
                    return payload
        except Exception as exc:
            logger.warning("Supabase admin table GET %s failed: %s", url, exc)
    return []


async def fetch_beeyield_admin_snapshot() -> Dict[str, Any]:
    """
    Fetches all BeeYield signups, profiles, farmers, apiaries/locations, hives,
    harvests, and batches using the BeeYield service-role key, and enriches every
    record with farmer/owner attribution.
    """
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return {
            "configured": False,
            "users": [],
            "farmers": [],
            "apiaries": [],
            "hives": [],
            "harvests": [],
            "batches": [],
            "stats": {},
        }

    async with httpx.AsyncClient(timeout=15.0) as client:
        auth_users_res, profiles_res, farmers_res, apiaries_res, hives_res, harvests_res, batches_res = (
            await asyncio.gather(
                _service_get_json(client, f"{base_url}/auth/v1/admin/users?page=1&per_page=1000", service_key),
                _service_get_table(client, base_url, "profiles", service_key, ("created_at.desc",), 1000),
                _service_get_table(client, base_url, "farmers", service_key, ("created_at.desc",), 1000),
                _service_get_table(client, base_url, "apiaries", service_key, ("created_at.desc",), 2000),
                _service_get_table(client, base_url, "hives", service_key, ("created_at.desc",), 5000),
                _service_get_table(client, base_url, "harvests", service_key, ("harvest_date.desc", "date.desc", "created_at.desc"), 5000),
                _service_get_table(client, base_url, "honey_batches", service_key, ("harvest_date.desc", "created_at.desc"), 5000),
            )
        )

    raw_auth_users = auth_users_res.get("users", []) if isinstance(auth_users_res, dict) else (auth_users_res if isinstance(auth_users_res, list) else [])
    raw_profiles = profiles_res if isinstance(profiles_res, list) else []
    raw_farmers = farmers_res if isinstance(farmers_res, list) else []
    raw_apiaries = apiaries_res if isinstance(apiaries_res, list) else []
    raw_hives = hives_res if isinstance(hives_res, list) else []
    raw_harvests = harvests_res if isinstance(harvests_res, list) else []
    raw_batches = batches_res if isinstance(batches_res, list) else []

    # Strip synthetic test / demo / mock / smoke records so Admin shows only real production data
    def _is_test_email(val: Any) -> bool:
        e = str(val or "").strip().lower()
        if not e:
            return False
        local, _, domain = e.partition("@")
        if domain in ("example.com", "example.org", "example.net", "test.com", "test.local", "mailinator.com", "localhost"):
            return True
        if domain.endswith(".test") or domain.endswith(".example") or domain.endswith(".invalid"):
            return True
        if any(local.startswith(p) for p in ("test", "demo", "mock", "dummy", "smoke", "e2e", "seed", "fake", "qa-test", "qa_test")):
            if local in ("test", "demo", "mock", "dummy", "smoke", "e2e", "seed", "fake") or any(
                local.startswith(f"{p}{sep}") for p in ("test", "demo", "mock", "dummy", "smoke", "e2e", "seed", "fake") for sep in (".", "_", "-", "+")
            ) or local.startswith("testuser") or local.startswith("demouser"):
                return True
        return False

    def _is_test_label(val: Any) -> bool:
        s = str(val or "").strip().lower()
        if not s:
            return False
        if s in ("test", "test user", "test farmer", "test apiary", "test hive", "demo", "demo user", "demo farmer", "demo apiary", "mock keeper", "mock farm", "dummy", "dummy user", "sample", "john doe"):
            return True
        for prefix in ("test-", "test_", "demo-", "demo_", "mock-", "mock_", "seed-", "seed_", "smoke-", "smoke_", "e2e-", "e2e_", "dummy-", "dummy_"):
            if s.startswith(prefix):
                return True
        return False

    def _is_test_row(row: Dict[str, Any]) -> bool:
        if not isinstance(row, dict):
            return True
        if row.get("is_test") is True or row.get("is_demo") is True:
            return True
        for k in ("email", "farmer_email", "customer_email", "user_email"):
            if _is_test_email(row.get(k)):
                return True
        for k in ("batch_code", "hive_code", "order_number", "invoice_number", "name", "full_name", "farmer_name", "apiary_name", "farm_name"):
            if _is_test_label(row.get(k)):
                return True
        return False

    excluded_user_ids: set[str] = set()
    filtered_auth_users = []
    for u in raw_auth_users:
        if not isinstance(u, dict) or not u.get("id"):
            continue
        meta = u.get("user_metadata") if isinstance(u.get("user_metadata"), dict) else {}
        if (
            _is_test_email(u.get("email"))
            or _is_test_label(meta.get("full_name"))
            or _is_test_label(meta.get("name"))
            or meta.get("is_test") is True
        ):
            excluded_user_ids.add(str(u["id"]))
            continue
        filtered_auth_users.append(u)
    raw_auth_users = filtered_auth_users

    filtered_profiles = []
    for p in raw_profiles:
        if not isinstance(p, dict) or not p.get("id"):
            continue
        pid = str(p["id"])
        if pid in excluded_user_ids or _is_test_row(p):
            excluded_user_ids.add(pid)
            continue
        filtered_profiles.append(p)
    raw_profiles = filtered_profiles

    excluded_farmer_ids: set[str] = set()
    filtered_farmers = []
    for f in raw_farmers:
        if not isinstance(f, dict):
            continue
        if str(f.get("user_id") or "") in excluded_user_ids or _is_test_row(f):
            if f.get("id"):
                excluded_farmer_ids.add(str(f["id"]))
            continue
        filtered_farmers.append(f)
    raw_farmers = filtered_farmers

    excluded_apiary_ids: set[str] = set()
    filtered_apiaries = []
    for a in raw_apiaries:
        if not isinstance(a, dict):
            continue
        if (
            str(a.get("user_id") or "") in excluded_user_ids
            or str(a.get("farmer_id") or "") in excluded_farmer_ids
            or _is_test_row(a)
        ):
            if a.get("id"):
                excluded_apiary_ids.add(str(a["id"]))
            continue
        filtered_apiaries.append(a)
    raw_apiaries = filtered_apiaries

    excluded_hive_ids: set[str] = set()
    filtered_hives = []
    for h in raw_hives:
        if not isinstance(h, dict):
            continue
        if (
            str(h.get("user_id") or "") in excluded_user_ids
            or str(h.get("farmer_id") or "") in excluded_farmer_ids
            or str(h.get("apiary_id") or "") in excluded_apiary_ids
            or _is_test_row(h)
        ):
            if h.get("id"):
                excluded_hive_ids.add(str(h["id"]))
            continue
        filtered_hives.append(h)
    raw_hives = filtered_hives

    raw_harvests = [
        hr for hr in raw_harvests
        if isinstance(hr, dict)
        and str(hr.get("user_id") or "") not in excluded_user_ids
        and str(hr.get("farmer_id") or "") not in excluded_farmer_ids
        and str(hr.get("hive_id") or "") not in excluded_hive_ids
        and not _is_test_row(hr)
    ]

    raw_batches = [
        b for b in raw_batches
        if isinstance(b, dict)
        and str(b.get("user_id") or "") not in excluded_user_ids
        and str(b.get("farmer_id") or "") not in excluded_farmer_ids
        and str(b.get("hive_id") or "") not in excluded_hive_ids
        and not _is_test_row(b)
    ]

    profiles_by_id: Dict[str, Dict[str, Any]] = {
        str(p["id"]): p for p in raw_profiles if isinstance(p, dict) and p.get("id")
    }
    farmers_by_id: Dict[str, Dict[str, Any]] = {}
    farmers_by_user_id: Dict[str, Dict[str, Any]] = {}
    farmers_by_email: Dict[str, Dict[str, Any]] = {}
    for f in raw_farmers:
        if not isinstance(f, dict):
            continue
        if f.get("id"):
            farmers_by_id[str(f["id"])] = f
        if f.get("user_id"):
            farmers_by_user_id[str(f["user_id"])] = f
        if f.get("email"):
            farmers_by_email[str(f["email"]).strip().lower()] = f

    # 1. Build unified user/signup directory keyed by user_id
    def _normalize_occupation(val: Any) -> str:
        raw = str(val or "").strip().lower()
        if raw == "farmer":
            return "farmer"
        if raw in ("apiarist", "beekeeper"):
            return "apiarist"
        if raw in ("pollination", "commercial_pollinator", "pollinator"):
            return "pollination"
        return raw

    users_by_id: Dict[str, Dict[str, Any]] = {}
    for u in raw_auth_users:
        if not isinstance(u, dict) or not u.get("id"):
            continue
        uid = str(u["id"])
        meta = u.get("user_metadata") if isinstance(u.get("user_metadata"), dict) else {}
        app_meta = u.get("app_metadata") if isinstance(u.get("app_metadata"), dict) else {}
        prof = profiles_by_id.get(uid, {})
        raw_email = str(u.get("email") or prof.get("email") or "").strip().lower()
        farmer_row = farmers_by_user_id.get(uid) or (farmers_by_email.get(raw_email) if raw_email else None) or {}

        email = u.get("email") or prof.get("email") or farmer_row.get("email") or ""
        full_name = (
            prof.get("full_name")
            or meta.get("full_name")
            or meta.get("name")
            or farmer_row.get("name")
            or (email.split("@")[0] if email else "Beekeeper")
        )
        phone = prof.get("phone") or meta.get("phone") or u.get("phone") or farmer_row.get("phone") or ""
        id_number = (
            prof.get("id_number")
            or meta.get("id_number")
            or farmer_row.get("id_number")
            or farmer_row.get("farmer_number")
            or farmer_row.get("member_number")
            or ""
        )
        profile_acres = float(
            prof.get("acres")
            or meta.get("acres")
            or farmer_row.get("acres")
            or farmer_row.get("farm_acres")
            or 0
        )
        country = prof.get("country") or meta.get("country") or ""
        county = prof.get("county") or farmer_row.get("county") or ""
        region = prof.get("region") or meta.get("region") or farmer_row.get("region") or ""
        farm_name = prof.get("farm_name") or meta.get("farm_name") or ""
        occupation = _normalize_occupation(
            prof.get("occupation")
            or prof.get("user_role_type")
            or meta.get("occupation")
            or meta.get("user_role_type")
            or farmer_row.get("occupation")
        )
        heard_from = prof.get("heard_from") or meta.get("heard_from") or ""
        onboarding_completed = bool(prof.get("onboarding_completed") or meta.get("onboarding_completed"))
        provider = app_meta.get("provider") or "email"

        users_by_id[uid] = {
            "id": uid,
            "user_id": uid,
            "farmer_record_id": str(farmer_row.get("id") or "") or None,
            "farmer_code": farmer_row.get("farmer_id") or farmer_row.get("farmer_number") or "",
            "email": email,
            "full_name": full_name,
            "name": full_name,
            "first_name": full_name.split(" ")[0] if full_name else "",
            "last_name": " ".join(full_name.split(" ")[1:]) if full_name and " " in full_name else "",
            "phone": phone,
            "id_number": id_number,
            "acres": round(profile_acres, 2),
            "experience_years": int(farmer_row.get("experience_years") or 0),
            "story": farmer_row.get("story") or prof.get("bio") or "",
            "country": country,
            "county": county,
            "region": region,
            "ward": farmer_row.get("ward") or prof.get("ward") or "",
            "latitude": farmer_row.get("latitude"),
            "longitude": farmer_row.get("longitude"),
            "farm_name": farm_name,
            "occupation": occupation,
            "user_role_type": occupation,
            "heard_from": heard_from,
            "onboarding_completed": onboarding_completed,
            "location_name": farmer_row.get("location_name") or region or county or country or "",
            "avatar_url": prof.get("avatar_url") or meta.get("avatar_url") or meta.get("picture"),
            "provider": provider,
            "role": prof.get("role") or meta.get("role") or "beekeeper",
            "account_type": occupation or "beekeeper",
            "verification_status": "verified" if u.get("email_confirmed_at") else "pending",
            "certification_status": farmer_row.get("certification_status") or ("verified" if u.get("email_confirmed_at") else "pending"),
            "is_active": True,
            "status": "active",
            "created_at": u.get("created_at") or prof.get("created_at") or "",
            "last_sign_in_at": u.get("last_sign_in_at") or "",
            "apiaries_count": 0,
            "hives_count": 0,
            "harvests_count": 0,
            "batches_count": 0,
            "total_harvest_kg": 0.0,
            "locations": [],
        }

    # Ensure any profile or farmer row without an auth.users match is also included
    for uid, prof in profiles_by_id.items():
        if uid not in users_by_id:
            email = prof.get("email") or ""
            full_name = prof.get("full_name") or (email.split("@")[0] if email else "Beekeeper")
            occupation = _normalize_occupation(prof.get("occupation") or prof.get("user_role_type"))
            users_by_id[uid] = {
                "id": uid,
                "user_id": uid,
                "email": email,
                "full_name": full_name,
                "name": full_name,
                "first_name": full_name.split(" ")[0] if full_name else "",
                "last_name": " ".join(full_name.split(" ")[1:]) if full_name and " " in full_name else "",
                "phone": prof.get("phone") or "",
                "id_number": prof.get("id_number") or "",
                "acres": round(float(prof.get("acres") or 0), 2),
                "country": prof.get("country") or "",
                "county": prof.get("county") or "",
                "region": prof.get("region") or "",
                "farm_name": prof.get("farm_name") or "",
                "occupation": occupation,
                "user_role_type": occupation,
                "heard_from": prof.get("heard_from") or "",
                "onboarding_completed": bool(prof.get("onboarding_completed")),
                "location_name": prof.get("region") or prof.get("county") or prof.get("country") or "",
                "avatar_url": prof.get("avatar_url"),
                "provider": "email",
                "role": prof.get("role") or "beekeeper",
                "account_type": occupation or "beekeeper",
                "verification_status": "verified",
                "certification_status": "verified",
                "is_active": True,
                "status": "active",
                "created_at": prof.get("created_at") or "",
                "last_sign_in_at": "",
                "apiaries_count": 0,
                "hives_count": 0,
                "harvests_count": 0,
                "batches_count": 0,
                "total_harvest_kg": 0.0,
                "locations": [],
            }

    users_by_email: Dict[str, str] = {
        str(u.get("email") or "").strip().lower(): uid
        for uid, u in users_by_id.items()
        if u.get("email")
    }
    users_by_farmer_record_id: Dict[str, str] = {
        str(u["farmer_record_id"]): uid
        for uid, u in users_by_id.items()
        if u.get("farmer_record_id")
    }

    def _resolve_owner(row: Dict[str, Any]) -> Tuple[Optional[str], str, str]:
        uid = str(row.get("user_id") or "")
        if uid and uid in users_by_id:
            u = users_by_id[uid]
            return uid, u["full_name"], u["email"]
        fid = str(row.get("farmer_id") or "")
        if fid and fid in users_by_farmer_record_id:
            matched_uid = users_by_farmer_record_id[fid]
            u = users_by_id[matched_uid]
            return matched_uid, u["full_name"], u["email"]
        if fid and fid in farmers_by_id:
            f = farmers_by_id[fid]
            f_uid = str(f.get("user_id") or "")
            if f_uid and f_uid in users_by_id:
                u = users_by_id[f_uid]
                return f_uid, u["full_name"], u["email"]
            f_email = str(f.get("email") or "").strip().lower()
            if f_email and f_email in users_by_email:
                matched_uid = users_by_email[f_email]
                u = users_by_id[matched_uid]
                return matched_uid, u["full_name"], u["email"]
            return None, f.get("name") or "Beekeeper", f.get("email") or ""
        row_email = str(row.get("farmer_email") or row.get("email") or "").strip().lower()
        if row_email and row_email in users_by_email:
            matched_uid = users_by_email[row_email]
            u = users_by_id[matched_uid]
            return matched_uid, u["full_name"], u["email"]
        return uid or None, "Unassigned Beekeeper", ""

    # 2. Index and enrich Apiaries / Locations
    apiaries_by_id: Dict[str, Dict[str, Any]] = {}
    hive_counts_by_apiary: Dict[str, int] = {}
    for h in raw_hives:
        if isinstance(h, dict) and h.get("apiary_id"):
            aid = str(h["apiary_id"])
            hive_counts_by_apiary[aid] = hive_counts_by_apiary.get(aid, 0) + 1

    enriched_apiaries: List[Dict[str, Any]] = []
    for a in raw_apiaries:
        if not isinstance(a, dict):
            continue
        aid = str(a.get("id") or "")
        owner_uid, owner_name, owner_email = _resolve_owner(a)
        loc_parts = [p for p in [a.get("location_name"), a.get("county"), a.get("region")] if p]
        loc_label = ", ".join(dict.fromkeys(loc_parts)) or a.get("name") or ""
        hive_cnt = hive_counts_by_apiary.get(aid, 0)

        apiary_acres = float(a.get("acres") or a.get("acreage") or a.get("area_acres") or 0)
        enriched = {
            **a,
            "owner_user_id": owner_uid,
            "acres": round(apiary_acres, 2),
            "farmer_name": owner_name,
            "farmer_email": owner_email,
            "farmer_phone": users_by_id[owner_uid]["phone"] if owner_uid and owner_uid in users_by_id else "",
            "farmer": {"id": owner_uid or a.get("farmer_id"), "name": owner_name, "email": owner_email},
            "hive_count": hive_cnt,
            "location_display": loc_label,
        }
        enriched_apiaries.append(enriched)
        if aid:
            apiaries_by_id[aid] = enriched

        if owner_uid and owner_uid in users_by_id:
            u = users_by_id[owner_uid]
            u["apiaries_count"] += 1
            if apiary_acres > 0:
                u["acres"] = round(float(u.get("acres") or 0) + apiary_acres, 2)
            if loc_label and loc_label not in u["locations"]:
                u["locations"].append(loc_label)
            if not u["location_name"] and loc_label:
                u["location_name"] = loc_label

    # 3. Index and enrich Hives (per farmer & apiary)
    hives_by_id: Dict[str, Dict[str, Any]] = {}
    enriched_hives: List[Dict[str, Any]] = []
    for h in raw_hives:
        if not isinstance(h, dict):
            continue
        hid = str(h.get("id") or "")
        aid = str(h.get("apiary_id") or "")
        apiary_obj = apiaries_by_id.get(aid, {})
        owner_uid, owner_name, owner_email = _resolve_owner(h)
        if owner_name == "Unassigned Beekeeper" and apiary_obj.get("farmer_name"):
            owner_name = apiary_obj["farmer_name"]
            owner_email = apiary_obj.get("farmer_email", "")
            owner_uid = str(apiary_obj.get("user_id") or "") or owner_uid

        enriched = {
            **h,
            "owner_user_id": owner_uid,
            "hive_code": h.get("hive_code") or h.get("name") or hid[:8],
            "apiary_name": apiary_obj.get("name") or h.get("apiary_name") or "",
            "location_name": apiary_obj.get("location_display") or apiary_obj.get("location_name") or "",
            "farmer_name": owner_name,
            "farmer_email": owner_email,
            "apiary": {"id": aid, "name": apiary_obj.get("name") or "", "location_name": apiary_obj.get("location_name") or ""},
            "farmer": {"id": owner_uid or h.get("farmer_id"), "name": owner_name, "email": owner_email},
        }
        enriched_hives.append(enriched)
        if hid:
            hives_by_id[hid] = enriched

        if owner_uid and owner_uid in users_by_id:
            users_by_id[owner_uid]["hives_count"] += 1

    # 4. Enrich Harvests
    enriched_harvests: List[Dict[str, Any]] = []
    for hr in raw_harvests:
        if not isinstance(hr, dict):
            continue
        hid = str(hr.get("hive_id") or "")
        hive_obj = hives_by_id.get(hid, {})
        aid = str(hr.get("apiary_id") or hive_obj.get("apiary_id") or "")
        apiary_obj = apiaries_by_id.get(aid, {})
        owner_uid, owner_name, owner_email = _resolve_owner(hr)
        if owner_name == "Unassigned Beekeeper" and hive_obj.get("farmer_name"):
            owner_name = hive_obj["farmer_name"]
            owner_email = hive_obj.get("farmer_email", "")
            owner_uid = str(hive_obj.get("user_id") or "") or owner_uid

        qty = float(hr.get("quantity_kg") or hr.get("weight_kg") or 0)
        enriched = {
            **hr,
            "owner_user_id": owner_uid,
            "quantity_kg": qty,
            "hive_code": hive_obj.get("hive_code") or hr.get("hive_code") or hr.get("hive_label") or "",
            "apiary_name": apiary_obj.get("name") or hive_obj.get("apiary_name") or "",
            "location_name": apiary_obj.get("location_display") or hive_obj.get("location_name") or "",
            "farmer_name": owner_name,
            "farmer_email": owner_email,
            "hive": {"id": hid, "hive_code": hive_obj.get("hive_code") or ""},
            "farmer": {"id": owner_uid or hr.get("farmer_id"), "name": owner_name, "email": owner_email},
        }
        enriched_harvests.append(enriched)

        if owner_uid and owner_uid in users_by_id:
            users_by_id[owner_uid]["harvests_count"] += 1
            users_by_id[owner_uid]["total_harvest_kg"] = round(users_by_id[owner_uid]["total_harvest_kg"] + qty, 2)

    # 5. Enrich Batches (merge honey_batches + harvest batch codes so every farmer's batch shows up)
    enriched_batches: List[Dict[str, Any]] = []
    seen_batch_codes: set[str] = set()
    harvest_by_code = {
        str(hr.get("batch_code")): hr for hr in enriched_harvests if hr.get("batch_code")
    }

    for b in raw_batches:
        if not isinstance(b, dict):
            continue
        code = str(b.get("batch_code") or b.get("id") or "")
        if code:
            seen_batch_codes.add(code)
        linked_hr = harvest_by_code.get(code, {})
        owner_uid, owner_name, owner_email = _resolve_owner(b)
        if owner_name == "Unassigned Beekeeper" and linked_hr.get("farmer_name"):
            owner_name = linked_hr["farmer_name"]
            owner_email = linked_hr.get("farmer_email", "")
            owner_uid = str(linked_hr.get("user_id") or "") or owner_uid

        enriched = {
            **b,
            "owner_user_id": owner_uid or linked_hr.get("owner_user_id") or linked_hr.get("user_id"),
            "user_id": b.get("user_id") or owner_uid or linked_hr.get("user_id"),
            "farmer_id": b.get("farmer_id") or linked_hr.get("farmer_id"),
            "hive_id": b.get("hive_id") or linked_hr.get("hive_id"),
            "apiary_id": b.get("apiary_id") or linked_hr.get("apiary_id"),
            "batch_code": code,
            "farmer_name": b.get("farmer_name") or owner_name,
            "farmer_email": owner_email or linked_hr.get("farmer_email") or "",
            "hive_code": b.get("hive_code") or linked_hr.get("hive_code") or "",
            "apiary_name": b.get("apiary_name") or linked_hr.get("apiary_name") or "",
            "location_name": linked_hr.get("location_name") or b.get("location_county") or b.get("location_region") or "",
            "quantity_kg": float(b.get("quantity_kg") or linked_hr.get("quantity_kg") or 0),
        }
        enriched_batches.append(enriched)
        if owner_uid and owner_uid in users_by_id:
            users_by_id[owner_uid]["batches_count"] += 1

    # Include harvest-derived batches not yet mirrored in honey_batches
    for hr in enriched_harvests:
        code = str(hr.get("batch_code") or "").strip()
        if not code or code in seen_batch_codes:
            continue
        seen_batch_codes.add(code)
        enriched_batches.append(
            {
                "id": hr.get("id") or code,
                "owner_user_id": hr.get("owner_user_id") or hr.get("user_id"),
                "user_id": hr.get("user_id") or hr.get("owner_user_id"),
                "farmer_id": hr.get("farmer_id"),
                "hive_id": hr.get("hive_id"),
                "apiary_id": hr.get("apiary_id"),
                "batch_code": code,
                "honey_type": hr.get("honey_type") or "Raw Honey",
                "harvest_date": hr.get("harvest_date") or "",
                "quantity_kg": hr.get("quantity_kg") or 0,
                "color_grade": hr.get("color_grade") or "",
                "farmer_name": hr.get("farmer_name") or "",
                "farmer_email": hr.get("farmer_email") or "",
                "hive_code": hr.get("hive_code") or "",
                "apiary_name": hr.get("apiary_name") or "",
                "location_name": hr.get("location_name") or "",
                "status": "verified" if hr.get("is_verified") else "recorded",
                "created_at": hr.get("created_at") or "",
            }
        )
        owner_uid = str(hr.get("owner_user_id") or hr.get("user_id") or "")
        if owner_uid and owner_uid in users_by_id:
            users_by_id[owner_uid]["batches_count"] += 1

    # Sort users newest signup first
    users_list = sorted(
        users_by_id.values(),
        key=lambda u: str(u.get("created_at") or ""),
        reverse=True,
    )

    # Merge explicit farmers table rows that don't have a user_id
    farmers_list = list(users_list)
    seen_farmer_emails = {str(u.get("email") or "").lower() for u in users_list if u.get("email")}
    for f in raw_farmers:
        if not isinstance(f, dict):
            continue
        f_uid = str(f.get("user_id") or "")
        f_email = str(f.get("email") or "").lower()
        if (f_uid and f_uid in users_by_id) or (f_email and f_email in seen_farmer_emails):
            continue
        f_id_str = str(f.get("id") or "")
        f_name_lower = str(f.get("name") or "").strip().lower()
        linked_batches_cnt = sum(
            1
            for b in enriched_batches
            if (f_id_str and str(b.get("farmer_id") or "") == f_id_str)
            or (f_email and str(b.get("farmer_email") or "").strip().lower() == f_email)
            or (f_name_lower and str(b.get("farmer_name") or "").strip().lower() == f_name_lower)
        )
        farmers_list.append(
            {
                **f,
                "full_name": f.get("name") or "Farmer",
                "apiaries_count": sum(1 for a in enriched_apiaries if str(a.get("farmer_id") or "") == f_id_str),
                "hives_count": sum(1 for h in enriched_hives if str(h.get("farmer_id") or "") == f_id_str),
                "harvests_count": sum(1 for hr in enriched_harvests if str(hr.get("farmer_id") or "") == f_id_str),
                "batches_count": linked_batches_cnt,
                "total_harvest_kg": round(
                    sum(float(hr.get("quantity_kg") or 0) for hr in enriched_harvests if str(hr.get("farmer_id") or "") == f_id_str),
                    2,
                ),
                "locations": [f.get("location_name")] if f.get("location_name") else [],
            }
        )

    cutoff_7d = datetime.now(timezone.utc) - timedelta(days=7)
    new_signups_7d = 0
    for u in users_list:
        created = str(u.get("created_at") or "")
        if created:
            try:
                dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
                if dt >= cutoff_7d:
                    new_signups_7d += 1
            except ValueError:
                pass

    # Total honey processed includes ALL honey harvested across every farmer in the dashboard
    # plus any honey_batches not already counted via a matching harvest batch_code (zero double-counting).
    harvested_kg = sum(float(hr.get("quantity_kg") or 0) for hr in enriched_harvests)
    harvest_codes_counted = {
        str(hr.get("batch_code") or "").strip().lower()
        for hr in enriched_harvests
        if hr.get("batch_code")
    }
    extra_batch_kg = sum(
        float(b.get("quantity_kg") or 0)
        for b in raw_batches
        if isinstance(b, dict)
        and str(b.get("batch_code") or "").strip().lower() not in harvest_codes_counted
    )
    total_honey_kg = round(harvested_kg + extra_batch_kg, 2)
    total_acres = round(sum(float(u.get("acres") or 0) for u in farmers_list), 2)

    occupation_counts = {
        "farmer": sum(1 for u in users_list if u.get("occupation") == "farmer"),
        "apiarist": sum(1 for u in users_list if u.get("occupation") == "apiarist"),
        "pollination": sum(1 for u in users_list if u.get("occupation") == "pollination"),
        "unspecified": sum(1 for u in users_list if u.get("occupation") not in ("farmer", "apiarist", "pollination")),
    }

    return {
        "configured": True,
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "users": users_list,
        "farmers": farmers_list,
        "apiaries": enriched_apiaries,
        "hives": enriched_hives,
        "harvests": enriched_harvests,
        "batches": enriched_batches,
        "stats": {
            "total_users": len(users_list),
            "total_farmers": len(farmers_list),
            "total_apiaries": len(enriched_apiaries),
            "total_hives": len(enriched_hives),
            "total_harvests": len(enriched_harvests),
            "total_batches": len(enriched_batches),
            "total_honey_kg": total_honey_kg,
            "total_acres": total_acres,
            "new_signups_7d": new_signups_7d,
            "occupation_counts": occupation_counts,
        },
    }


def register_admin_routes(app: FastAPI) -> None:
    """Mount all BeeYield admin live aggregation endpoints onto the Vercel FastAPI app."""

    @app.get("/api/v1/admin/beeyield-overview")
    async def admin_beeyield_overview(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot, headers=_admin_cors(request))

    @app.get("/api/v1/admin/dashboard-stats")
    async def admin_dashboard_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["stats"], headers=_admin_cors(request))

    @app.get("/api/v1/admin/users")
    @app.get("/api/v1/admin/accounts")
    async def admin_list_users(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["users"], headers=_admin_cors(request))

    @app.get("/api/v1/admin/accounts/stats")
    async def admin_account_stats(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        users_list = snapshot["users"]
        occ = snapshot["stats"].get("occupation_counts", {})
        return JSONResponse(
            content={
                "total_accounts": len(users_list),
                "active_accounts": sum(1 for u in users_list if u.get("is_active", True)),
                "by_type": {
                    "farmer": occ.get("farmer", 0),
                    "apiarist": occ.get("apiarist", 0),
                    "pollination": occ.get("pollination", 0),
                    "unspecified": occ.get("unspecified", 0),
                },
                "occupation_counts": occ,
            },
            headers=_admin_cors(request),
        )

    @app.get("/api/v1/admin/farmers")
    async def admin_list_farmers(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["farmers"], headers=_admin_cors(request))

    @app.get("/api/v1/admin/apiaries")
    async def admin_list_apiaries(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["apiaries"], headers=_admin_cors(request))

    @app.get("/api/v1/admin/hives")
    async def admin_list_hives(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["hives"], headers=_admin_cors(request))

    @app.get("/api/v1/admin/harvests")
    async def admin_list_harvests(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["harvests"], headers=_admin_cors(request))

    @app.get("/api/v1/admin/batches")
    async def admin_list_batches(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(content=snapshot["batches"], headers=_admin_cors(request))

    @app.post("/api/v1/admin/sync-all")
    async def admin_sync_all(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        snapshot = await fetch_beeyield_admin_snapshot()
        return JSONResponse(
            content={"status": "synced", "synced_at": snapshot.get("synced_at"), "stats": snapshot["stats"]},
            headers=_admin_cors(request),
        )

    # ============== ADMIN FARMERS / PARTNERS WRITE ROUTES ==============
    @app.post("/api/v1/admin/farmers")
    @app.post("/api/v1/admin/farmers/")
    async def admin_create_farmer(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _create_admin_farmer(body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/farmers/{farmer_id}")
    @app.put("/api/v1/admin/farmers/{farmer_id}/")
    @app.patch("/api/v1/admin/farmers/{farmer_id}")
    @app.patch("/api/v1/admin/farmers/{farmer_id}/")
    async def admin_update_farmer(farmer_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _update_admin_farmer(farmer_id, body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/farmers/{farmer_id}")
    @app.delete("/api/v1/admin/farmers/{farmer_id}/")
    async def admin_delete_farmer(farmer_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_admin_farmer(farmer_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # ============== ADMIN USERS / ACCOUNTS WRITE ROUTES ==============
    @app.post("/api/v1/admin/users")
    @app.post("/api/v1/admin/users/")
    async def admin_create_user(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _create_admin_user(body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/users/{user_id}")
    @app.put("/api/v1/admin/users/{user_id}/")
    @app.patch("/api/v1/admin/users/{user_id}")
    @app.patch("/api/v1/admin/users/{user_id}/")
    async def admin_update_user(user_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _update_admin_user(user_id, body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/users/{user_id}/role")
    @app.patch("/api/v1/admin/users/{user_id}/role")
    async def admin_update_user_role(user_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        role_val = str(body.get("role") or "user").strip()
        status_code, payload = await _update_admin_user(user_id, {"role": role_val})
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/users/{user_id}")
    @app.delete("/api/v1/admin/users/{user_id}/")
    async def admin_delete_user(user_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _delete_admin_user(user_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    # ============== ADMIN APIARIES / HIVES / HARVESTS / BATCHES WRITE ROUTES ==============
    @app.post("/api/v1/admin/apiaries")
    @app.post("/api/v1/admin/apiaries/")
    async def admin_create_apiary(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_create("apiaries", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/apiaries/{item_id}")
    @app.put("/api/v1/admin/apiaries/{item_id}/")
    @app.patch("/api/v1/admin/apiaries/{item_id}")
    @app.patch("/api/v1/admin/apiaries/{item_id}/")
    async def admin_update_apiary(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_update("apiaries", item_id, body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/apiaries/{item_id}")
    @app.delete("/api/v1/admin/apiaries/{item_id}/")
    async def admin_delete_apiary(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _admin_table_delete("apiaries", item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.post("/api/v1/admin/hives")
    @app.post("/api/v1/admin/hives/")
    async def admin_create_hive(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_create("hives", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/hives/{item_id}")
    @app.put("/api/v1/admin/hives/{item_id}/")
    @app.patch("/api/v1/admin/hives/{item_id}")
    @app.patch("/api/v1/admin/hives/{item_id}/")
    async def admin_update_hive(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_update("hives", item_id, body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/hives/{item_id}")
    @app.delete("/api/v1/admin/hives/{item_id}/")
    async def admin_delete_hive(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _admin_table_delete("hives", item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.post("/api/v1/admin/harvests")
    @app.post("/api/v1/admin/harvests/")
    async def admin_create_harvest(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_create("harvests", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/harvests/{item_id}")
    @app.put("/api/v1/admin/harvests/{item_id}/")
    @app.patch("/api/v1/admin/harvests/{item_id}")
    @app.patch("/api/v1/admin/harvests/{item_id}/")
    async def admin_update_harvest(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_update("harvests", item_id, body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/harvests/{item_id}")
    @app.delete("/api/v1/admin/harvests/{item_id}/")
    async def admin_delete_harvest(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _admin_table_delete("harvests", item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.post("/api/v1/admin/batches")
    @app.post("/api/v1/admin/batches/")
    async def admin_create_batch(request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_create("honey_batches", body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.put("/api/v1/admin/batches/{item_id}")
    @app.put("/api/v1/admin/batches/{item_id}/")
    @app.patch("/api/v1/admin/batches/{item_id}")
    @app.patch("/api/v1/admin/batches/{item_id}/")
    async def admin_update_batch(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        body = await _parse_json_body(request)
        status_code, payload = await _admin_table_update("honey_batches", item_id, body)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))

    @app.delete("/api/v1/admin/batches/{item_id}")
    @app.delete("/api/v1/admin/batches/{item_id}/")
    async def admin_delete_batch(item_id: str, request: Request):
        _, err = await _require_admin_user(request)
        if err:
            return err
        status_code, payload = await _admin_table_delete("honey_batches", item_id)
        return JSONResponse(status_code=status_code, content=payload, headers=_admin_cors(request))


async def _parse_json_body(request: Request) -> Dict[str, Any]:
    try:
        raw = await request.json()
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def _extract_missing_column(error_text: str) -> Optional[str]:
    if not error_text:
        return None
    patterns = [
        r"Could not find the '([^']+)' column",
        r'column "([^"]+)" of relation',
        r"column '([^']+)' of relation",
        r'record "new" has no field "([^"]+)"',
    ]
    for pat in patterns:
        m = re.search(pat, error_text, flags=re.IGNORECASE)
        if m:
            return m.group(1)
    return None


def _service_headers(service_key: str, prefer: Optional[str] = None) -> Dict[str, str]:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _parse_response_payload(resp: httpx.Response) -> Any:
    try:
        return resp.json()
    except Exception:
        return resp.text


async def _service_write_with_schema_retry(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    service_key: str,
    payload: Dict[str, Any],
    prefer: str = "return=representation",
) -> Tuple[int, Any]:
    working = {k: v for k, v in payload.items() if v is not None}
    if not working:
        return 200, []

    last_status = 500
    last_data: Any = {"detail": "Empty write payload"}
    for _ in range(10):
        resp = await client.request(
            method,
            url,
            headers=_service_headers(service_key, prefer=prefer),
            json=working,
        )
        last_status = resp.status_code
        last_data = _parse_response_payload(resp)
        if last_status < 400:
            return last_status, last_data

        err_text = last_data if isinstance(last_data, str) else str(last_data)
        missing_col = _extract_missing_column(err_text)
        if missing_col and missing_col in working:
            logger.info("Stripping unsupported column '%s' during admin %s %s", missing_col, method, url)
            working.pop(missing_col, None)
            if not working:
                return 200, []
            continue
        break

    return last_status, last_data


def _clean_generic_payload(raw: Dict[str, Any]) -> Dict[str, Any]:
    uuid_or_date_keys = {
        "farmer_id",
        "user_id",
        "apiary_id",
        "hive_id",
        "harvest_date",
        "packaged_date",
        "installation_date",
        "last_inspection_date",
    }
    cleaned: Dict[str, Any] = {}
    for k, v in raw.items():
        if v is None:
            continue
        if k in {"id", "created_at", "updated_at", "farmer_record_id", "original_email"}:
            continue
        if k in uuid_or_date_keys and isinstance(v, str) and not v.strip():
            continue
        cleaned[k] = v
    return cleaned


async def _admin_table_create(table: str, body: Dict[str, Any]) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    payload = _clean_generic_payload(body)
    if not payload:
        return 400, {"detail": f"No valid fields provided to create {table}"}

    async with httpx.AsyncClient(timeout=15.0) as client:
        status, data = await _service_write_with_schema_retry(
            client, "POST", f"{base_url}/rest/v1/{table}", service_key, payload
        )
        if status >= 400:
            logger.warning("Admin create %s failed (%s): %s", table, status, data)
            return status, {"detail": f"Failed to create {table} record"}
        if isinstance(data, list) and data:
            return 200, data[0]
        return 200, data


async def _admin_table_update(table: str, item_id: str, body: Dict[str, Any]) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    payload = _clean_generic_payload(body)
    if not payload:
        return 400, {"detail": f"No valid fields provided to update {table}"}

    safe_id = quote(item_id, safe="")
    async with httpx.AsyncClient(timeout=15.0) as client:
        status, data = await _service_write_with_schema_retry(
            client, "PATCH", f"{base_url}/rest/v1/{table}?id=eq.{safe_id}", service_key, payload
        )
        if status >= 400:
            logger.warning("Admin update %s/%s failed (%s): %s", table, item_id, status, data)
            return status, {"detail": f"Failed to update {table} record"}
        if isinstance(data, list) and data:
            return 200, data[0]
        return 200, {"id": item_id, **payload}


async def _admin_table_delete(table: str, item_id: str) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    safe_id = quote(item_id, safe="")
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.delete(
            f"{base_url}/rest/v1/{table}?id=eq.{safe_id}",
            headers=_service_headers(service_key, prefer="return=minimal"),
        )
        if resp.status_code >= 400:
            logger.warning("Admin delete %s/%s failed (%s): %s", table, item_id, resp.status_code, _parse_response_payload(resp))
            return resp.status_code, {"detail": f"Failed to delete {table} record"}
        return 200, {"success": True, "id": item_id}


async def _create_admin_farmer(body: Dict[str, Any]) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    full_name = str(body.get("name") or body.get("full_name") or "").strip()
    if not full_name:
        return 400, {"detail": "Farmer name is required"}

    farmer_payload: Dict[str, Any] = {
        "name": full_name,
        "phone": body.get("phone"),
        "email": body.get("email"),
        "id_number": body.get("id_number"),
        "experience_years": int(body.get("experience_years") or 0) if body.get("experience_years") is not None else 0,
        "story": body.get("story") if body.get("story") is not None else body.get("bio"),
        "latitude": body.get("latitude"),
        "longitude": body.get("longitude"),
        "location_name": body.get("location_name"),
        "region": body.get("region"),
        "county": body.get("county"),
        "ward": body.get("ward"),
        "certification_status": body.get("certification_status") or "pending",
        "status": body.get("status") or "active",
    }
    if body.get("user_id"):
        farmer_payload["user_id"] = str(body["user_id"]).strip()

    async with httpx.AsyncClient(timeout=15.0) as client:
        status, data = await _service_write_with_schema_retry(
            client, "POST", f"{base_url}/rest/v1/farmers", service_key, farmer_payload
        )
        if status >= 400:
            logger.warning("Admin farmer registration failed (%s): %s", status, data)
            return status, {"detail": "Failed to register farmer"}
        if isinstance(data, list) and data:
            return 200, data[0]
        return 200, data


async def _update_admin_farmer(farmer_id: str, body: Dict[str, Any]) -> Tuple[int, Any]:
    """
    Updates a farmer/partner profile across BeeYield's dual identity model:
      1. `public.profiles` (when the partner is backed by a BeeYield user account)
      2. `public.farmers` (updating an existing row or creating a linked row when needed)
      3. `auth.users` `user_metadata` (keeping live directory metadata in sync)
    """
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    name_val = body.get("name") if body.get("name") is not None else body.get("full_name")
    full_name = str(name_val).strip() if name_val is not None else None
    phone_val = str(body["phone"]).strip() if body.get("phone") is not None else None
    email_val = str(body["email"]).strip() if body.get("email") is not None else None
    original_email = str(body.get("original_email") or "").strip().lower()
    lookup_emails = [e for e in dict.fromkeys([original_email, (email_val or "").lower()]) if e]

    id_number_val = str(body["id_number"]).strip() if body.get("id_number") is not None else None
    county_val = str(body["county"]).strip() if body.get("county") is not None else None
    region_val = str(body["region"]).strip() if body.get("region") is not None else None
    ward_val = str(body["ward"]).strip() if body.get("ward") is not None else None
    location_val = str(body["location_name"]).strip() if body.get("location_name") is not None else None
    story_val = body.get("story") if body.get("story") is not None else body.get("bio")
    experience_val = (
        int(body["experience_years"])
        if body.get("experience_years") is not None and str(body.get("experience_years")).strip() != ""
        else None
    )
    lat_val = body.get("latitude")
    lng_val = body.get("longitude")
    farm_name_val = body.get("farm_name")
    occupation_val = body.get("occupation") or body.get("user_role_type")
    acres_val = body.get("acres")

    candidate_user_id = str(body.get("user_id") or "").strip() or None
    candidate_farmer_record_id = str(body.get("farmer_record_id") or "").strip() or None

    profile_payload: Dict[str, Any] = {}
    if full_name is not None and full_name != "":
        profile_payload["full_name"] = full_name
    if phone_val is not None:
        profile_payload["phone"] = phone_val
    if email_val:
        profile_payload["email"] = email_val
    if id_number_val is not None:
        profile_payload["id_number"] = id_number_val
    if county_val is not None:
        profile_payload["county"] = county_val
    if region_val is not None:
        profile_payload["region"] = region_val
    if story_val is not None:
        profile_payload["bio"] = story_val
    if farm_name_val is not None:
        profile_payload["farm_name"] = farm_name_val
    if occupation_val is not None:
        profile_payload["occupation"] = occupation_val
        profile_payload["user_role_type"] = occupation_val
    if acres_val is not None:
        profile_payload["acres"] = acres_val

    farmer_payload: Dict[str, Any] = {}
    if full_name is not None and full_name != "":
        farmer_payload["name"] = full_name
    if phone_val is not None:
        farmer_payload["phone"] = phone_val
    if email_val is not None and email_val != "":
        farmer_payload["email"] = email_val
    if id_number_val is not None:
        farmer_payload["id_number"] = id_number_val
    if experience_val is not None:
        farmer_payload["experience_years"] = experience_val
    if story_val is not None:
        farmer_payload["story"] = story_val
    if lat_val is not None:
        farmer_payload["latitude"] = lat_val
    if lng_val is not None:
        farmer_payload["longitude"] = lng_val
    if location_val is not None:
        farmer_payload["location_name"] = location_val
    if region_val is not None:
        farmer_payload["region"] = region_val
    if county_val is not None:
        farmer_payload["county"] = county_val
    if ward_val is not None:
        farmer_payload["ward"] = ward_val
    if body.get("certification_status") is not None:
        farmer_payload["certification_status"] = body["certification_status"]
    if body.get("status") is not None:
        farmer_payload["status"] = body["status"]

    updated_profile: Optional[Dict[str, Any]] = None
    updated_farmer: Optional[Dict[str, Any]] = None
    auth_synced = False
    errors: List[str] = []

    async with httpx.AsyncClient(timeout=15.0) as client:
        # 1. Resolve matching profile and auth user
        resolved_uid: Optional[str] = None
        existing_profile: Optional[Dict[str, Any]] = None

        for uid_try in [u for u in dict.fromkeys([candidate_user_id, farmer_id]) if u]:
            rows = await _service_get_json(
                client, f"{base_url}/rest/v1/profiles?id=eq.{quote(uid_try, safe='')}&limit=1", service_key
            )
            if isinstance(rows, list) and rows:
                existing_profile = rows[0]
                resolved_uid = str(existing_profile["id"])
                break

        if not existing_profile and lookup_emails:
            for em in lookup_emails:
                rows = await _service_get_json(
                    client, f"{base_url}/rest/v1/profiles?email=ilike.{quote(em, safe='')}&limit=1", service_key
                )
                if isinstance(rows, list) and rows:
                    existing_profile = rows[0]
                    resolved_uid = str(existing_profile["id"])
                    break

        # Check auth.users if we still need to verify whether candidate_user_id / farmer_id is an auth user
        existing_auth_user: Optional[Dict[str, Any]] = None
        for uid_try in [u for u in dict.fromkeys([resolved_uid, candidate_user_id, farmer_id]) if u]:
            try:
                auth_resp = await client.get(
                    f"{base_url}/auth/v1/admin/users/{quote(uid_try, safe='')}",
                    headers=_service_headers(service_key),
                )
                if auth_resp.status_code == 200:
                    auth_json = auth_resp.json()
                    if isinstance(auth_json, dict) and auth_json.get("id"):
                        existing_auth_user = auth_json
                        resolved_uid = str(auth_json["id"])
                        break
            except Exception as exc:
                logger.debug("Auth lookup for %s skipped: %s", uid_try, exc)

        # 2. Update or upsert public.profiles when a user account exists
        if existing_profile and profile_payload:
            p_status, p_data = await _service_write_with_schema_retry(
                client,
                "PATCH",
                f"{base_url}/rest/v1/profiles?id=eq.{quote(resolved_uid or str(existing_profile['id']), safe='')}",
                service_key,
                profile_payload,
            )
            if p_status < 400:
                updated_profile = p_data[0] if isinstance(p_data, list) and p_data else profile_payload
            else:
                errors.append(f"profiles update failed ({p_status}): {p_data}")
        elif resolved_uid and profile_payload:
            upsert_payload = {"id": resolved_uid, **profile_payload}
            p_status, p_data = await _service_write_with_schema_retry(
                client,
                "POST",
                f"{base_url}/rest/v1/profiles?on_conflict=id",
                service_key,
                upsert_payload,
                prefer="resolution=merge-duplicates,return=representation",
            )
            if p_status < 400:
                updated_profile = p_data[0] if isinstance(p_data, list) and p_data else upsert_payload
            else:
                errors.append(f"profiles upsert failed ({p_status}): {p_data}")

        # 3. Find and update matching public.farmers row (or insert linked row so farmer-only fields persist)
        existing_farmer: Optional[Dict[str, Any]] = None
        for fid_try in [f for f in dict.fromkeys([candidate_farmer_record_id, farmer_id]) if f]:
            rows = await _service_get_json(
                client, f"{base_url}/rest/v1/farmers?id=eq.{quote(fid_try, safe='')}&limit=1", service_key
            )
            if isinstance(rows, list) and rows:
                existing_farmer = rows[0]
                break

        if not existing_farmer and resolved_uid:
            rows = await _service_get_json(
                client, f"{base_url}/rest/v1/farmers?user_id=eq.{quote(resolved_uid, safe='')}&limit=1", service_key
            )
            if isinstance(rows, list) and rows:
                existing_farmer = rows[0]

        if not existing_farmer and lookup_emails:
            for em in lookup_emails:
                rows = await _service_get_json(
                    client, f"{base_url}/rest/v1/farmers?email=ilike.{quote(em, safe='')}&limit=1", service_key
                )
                if isinstance(rows, list) and rows:
                    existing_farmer = rows[0]
                    break

        if existing_farmer and farmer_payload:
            target_farmer_row_id = str(existing_farmer["id"])
            f_status, f_data = await _service_write_with_schema_retry(
                client,
                "PATCH",
                f"{base_url}/rest/v1/farmers?id=eq.{quote(target_farmer_row_id, safe='')}",
                service_key,
                farmer_payload,
            )
            if f_status < 400:
                updated_farmer = f_data[0] if isinstance(f_data, list) and f_data else {**existing_farmer, **farmer_payload}
            else:
                errors.append(f"farmers update failed ({f_status}): {f_data}")
        elif not existing_farmer and farmer_payload:
            # Create a linked farmers record so experience_years, story, location_name, ward, GPS persist
            insert_farmer = {
                "name": full_name or (existing_profile or {}).get("full_name") or "Partner",
                **farmer_payload,
            }
            if resolved_uid:
                insert_farmer["user_id"] = resolved_uid
            f_status, f_data = await _service_write_with_schema_retry(
                client,
                "POST",
                f"{base_url}/rest/v1/farmers",
                service_key,
                insert_farmer,
            )
            if f_status < 400:
                updated_farmer = f_data[0] if isinstance(f_data, list) and f_data else insert_farmer
            else:
                logger.info("Optional farmers row insert skipped/failed (%s): %s", f_status, f_data)
                if not updated_profile:
                    errors.append(f"farmers insert failed ({f_status}): {f_data}")

        # 4. Sync auth.users user_metadata when the partner has an Auth account
        if existing_auth_user and resolved_uid:
            existing_meta = (
                dict(existing_auth_user.get("user_metadata"))
                if isinstance(existing_auth_user.get("user_metadata"), dict)
                else {}
            )
            meta_updates: Dict[str, Any] = {}
            if full_name:
                meta_updates["full_name"] = full_name
                meta_updates["name"] = full_name
            if phone_val is not None:
                meta_updates["phone"] = phone_val
            if id_number_val is not None:
                meta_updates["id_number"] = id_number_val
            if region_val is not None:
                meta_updates["region"] = region_val
            if county_val is not None:
                meta_updates["county"] = county_val
            if farm_name_val is not None:
                meta_updates["farm_name"] = farm_name_val
            if occupation_val is not None:
                meta_updates["occupation"] = occupation_val
                meta_updates["user_role_type"] = occupation_val

            if meta_updates:
                existing_meta.update(meta_updates)
                try:
                    auth_put = await client.put(
                        f"{base_url}/auth/v1/admin/users/{quote(resolved_uid, safe='')}",
                        headers=_service_headers(service_key),
                        json={"user_metadata": existing_meta},
                    )
                    if auth_put.status_code < 400:
                        auth_synced = True
                    else:
                        logger.warning("Auth metadata sync returned %s: %s", auth_put.status_code, auth_put.text)
                except Exception as exc:
                    logger.warning("Auth metadata sync failed: %s", exc)

    if updated_profile or updated_farmer or auth_synced:
        merged = {
            "id": farmer_id,
            "user_id": resolved_uid,
            "farmer_record_id": str((updated_farmer or {}).get("id") or "") or candidate_farmer_record_id,
            **(updated_profile or {}),
            **(updated_farmer or {}),
        }
        if full_name:
            merged["name"] = full_name
            merged["full_name"] = full_name
        return 200, merged

    if errors:
        logger.warning("Admin farmer update errors for %s: %s", farmer_id, errors)
    return 400, {
        "detail": "Failed to update farmer profile",
    }


async def _delete_admin_farmer(farmer_id: str) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    safe_id = quote(farmer_id, safe="")
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp_by_id = await client.delete(
            f"{base_url}/rest/v1/farmers?id=eq.{safe_id}",
            headers=_service_headers(service_key, prefer="return=representation"),
        )
        deleted_rows = _parse_response_payload(resp_by_id) if resp_by_id.status_code < 400 else []
        if not deleted_rows:
            await client.delete(
                f"{base_url}/rest/v1/farmers?user_id=eq.{safe_id}",
                headers=_service_headers(service_key, prefer="return=minimal"),
            )
        return 200, {"success": True, "id": farmer_id}


async def _create_admin_user(body: Dict[str, Any]) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "").strip()
    if not email or not password:
        return 400, {"detail": "Email and password are required"}

    first_name = str(body.get("first_name") or "").strip()
    last_name = str(body.get("last_name") or "").strip()
    full_name = str(body.get("full_name") or f"{first_name} {last_name}".strip() or email.split("@")[0]).strip()
    role = str(body.get("role") or "user").strip()

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            f"{base_url}/auth/v1/admin/users",
            headers=_service_headers(service_key),
            json={
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {
                    "full_name": full_name,
                    "first_name": first_name,
                    "last_name": last_name,
                    "role": role,
                },
            },
        )
        data = _parse_response_payload(resp)
        if resp.status_code >= 400:
            logger.warning("Admin user creation failed (%s): %s", resp.status_code, data)
            return resp.status_code, {"detail": "Failed to create user"}

        uid = data.get("id") if isinstance(data, dict) else None
        if uid:
            await _service_write_with_schema_retry(
                client,
                "POST",
                f"{base_url}/rest/v1/profiles?on_conflict=id",
                service_key,
                {"id": uid, "email": email, "full_name": full_name, "role": role},
                prefer="resolution=merge-duplicates,return=representation",
            )
        return 200, data


async def _update_admin_user(user_id: str, body: Dict[str, Any]) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    first_name = str(body.get("first_name") or "").strip()
    last_name = str(body.get("last_name") or "").strip()
    combined_name = f"{first_name} {last_name}".strip()
    full_name = str(body.get("full_name") or body.get("name") or combined_name).strip()

    profile_payload: Dict[str, Any] = {}
    if full_name:
        profile_payload["full_name"] = full_name
    for key in ("email", "phone", "role", "region", "county", "farm_name", "id_number", "occupation", "user_role_type", "bio"):
        if body.get(key) is not None:
            profile_payload[key] = body[key]

    safe_id = quote(user_id, safe="")
    updated_profile: Any = None
    auth_updated = False

    async with httpx.AsyncClient(timeout=15.0) as client:
        if profile_payload:
            p_status, p_data = await _service_write_with_schema_retry(
                client,
                "PATCH",
                f"{base_url}/rest/v1/profiles?id=eq.{safe_id}",
                service_key,
                profile_payload,
            )
            if p_status < 400:
                updated_profile = p_data[0] if isinstance(p_data, list) and p_data else profile_payload

        # Sync auth user metadata too
        try:
            auth_get = await client.get(
                f"{base_url}/auth/v1/admin/users/{safe_id}",
                headers=_service_headers(service_key),
            )
            if auth_get.status_code == 200:
                auth_user = auth_get.json()
                meta = dict(auth_user.get("user_metadata") or {}) if isinstance(auth_user, dict) else {}
                if full_name:
                    meta["full_name"] = full_name
                if first_name:
                    meta["first_name"] = first_name
                if last_name:
                    meta["last_name"] = last_name
                if body.get("role") is not None:
                    meta["role"] = body["role"]
                if body.get("phone") is not None:
                    meta["phone"] = body["phone"]
                auth_put_body: Dict[str, Any] = {"user_metadata": meta}
                if body.get("password"):
                    auth_put_body["password"] = str(body["password"])
                auth_put = await client.put(
                    f"{base_url}/auth/v1/admin/users/{safe_id}",
                    headers=_service_headers(service_key),
                    json=auth_put_body,
                )
                if auth_put.status_code < 400:
                    auth_updated = True
        except Exception as exc:
            logger.warning("Admin auth user update failed for %s: %s", user_id, exc)

    if updated_profile is not None or auth_updated:
        return 200, {"id": user_id, **(updated_profile if isinstance(updated_profile, dict) else profile_payload)}
    return 400, {"detail": "Failed to update user profile"}


async def _delete_admin_user(user_id: str) -> Tuple[int, Any]:
    base_url = _beeyield_url()
    service_key = _beeyield_service_key()
    if not base_url or not service_key:
        return 503, {"detail": "BeeYield Supabase service key is not configured"}

    safe_id = quote(user_id, safe="")
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.delete(
            f"{base_url}/auth/v1/admin/users/{safe_id}",
            headers=_service_headers(service_key),
        )
        await client.delete(
            f"{base_url}/rest/v1/profiles?id=eq.{safe_id}",
            headers=_service_headers(service_key, prefer="return=minimal"),
        )
        if resp.status_code >= 400 and resp.status_code != 404:
            logger.warning("Admin user deletion failed (%s): %s", resp.status_code, _parse_response_payload(resp))
            return resp.status_code, {"detail": "Failed to delete user"}
        return 200, {"success": True, "id": user_id}
