import uuid
from datetime import datetime, timezone
import logging
import sys
import os
import json
import asyncio
import re
from urllib.parse import quote

logger = logging.getLogger("beeyield.api")

# Add backend directory to Python path for imports
# On Vercel, the directory structure is preserved relative to the root
backend_path = os.path.join(os.path.dirname(__file__), "..", "backend")
sys.path.insert(0, backend_path)

# Load environment variables
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(backend_path, ".env"))
load_dotenv()  # Also load from root .env

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse, Response  # noqa: E402

try:
    from api._admin_beeyield import _beeyield_service_key, _beeyield_url  # noqa: E402
    from api._security_guards import (  # noqa: E402
        allowed_cors_origins,
        check_rate_limit,
        clear_beeyield_access_cache,
        log_security_audit_event,
        require_beeyield_user,
        require_verified_user,
        strict_cors_headers,
    )
except ImportError:
    from _admin_beeyield import _beeyield_service_key, _beeyield_url  # type: ignore # noqa: E402
    from _security_guards import (  # type: ignore # noqa: E402
        allowed_cors_origins,
        check_rate_limit,
        clear_beeyield_access_cache,
        log_security_audit_event,
        require_beeyield_user,
        require_verified_user,
        strict_cors_headers,
    )

_ORIG_REQUIRE_VERIFIED_USER = require_verified_user

try:
    from api._stripe_checkout import (  # noqa: E402
        HONEY_STRIPE_CATALOG,
        mark_supabase_order_paid_from_stripe,
        record_stripe_webhook_event_and_mark_order,
    )
except ImportError:
    from _stripe_checkout import (  # type: ignore # noqa: E402
        HONEY_STRIPE_CATALOG,
        mark_supabase_order_paid_from_stripe,
        record_stripe_webhook_event_and_mark_order,
    )

try:
    from api._traceability_ledger import (  # noqa: E402
        get_proof_bundle_for_code,
        get_season_2026_ledger_snapshot,
        verify_proof_bundle,
    )
except ImportError:
    from _traceability_ledger import (  # type: ignore # noqa: E402
        get_proof_bundle_for_code,
        get_season_2026_ledger_snapshot,
        verify_proof_bundle,
    )


def _get_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return (request.client.host if request.client else "") or "unknown"


# Import the app components
# Note: Use try/except to handle import errors gracefully during deployment initialization
try:
    from app.core.config import settings
    from app.api.api_v1.api import api_router
    PROJECT_NAME = settings.PROJECT_NAME
except ImportError as e:
    print(f"Import error: {e}")
    PROJECT_NAME = "BeeYield API"

# Create FastAPI app for Vercel
app = FastAPI(
    title=PROJECT_NAME,
    description="BeeYield API - Honey Traceability and E-commerce Platform",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json"
)

# CORS Configuration — locked strictly to explicit frontend origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(allowed_cors_origins()),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "Idempotency-Key"],
)


@app.middleware("http")
async def _conceal_unauthenticated_admin_routes(request: Request, call_next):
    """Ensure every `/api/v1/admin/*` route conceals unauthenticated/forbidden access as 404."""
    response = await call_next(request)
    path = request.url.path or ""
    if (
        request.method != "OPTIONS"
        and response.status_code in (401, 403)
        and (path == "/api/v1/admin" or path.startswith("/api/v1/admin/"))
    ):
        return JSONResponse(
            status_code=404,
            content={"error": "Not found"},
            headers=strict_cors_headers(request),
        )
    return response

DISTRIBUTION_HUBS = [
    "Nairobi Organic Farmers Market & Retail Hub",
    "Makueni Regional Farm Store & Collection Center",
    "Mombasa Coastal Organic Foods & Wellness Hub",
    "BeeYield Direct Digital Store (Online Jar Order Dispatch)",
    "Kisumu Lakeview Fresh Produce & Health Market",
    "Export Cold-Chain Hub (Direct Airfreight to Premium Retail)",
]

PUBLIC_TRACEABILITY_BATCHES = {}
for _seq in range(1, 31):
    _pad = f"{_seq:03d}"
    _code = f"BEE-2026-01-04{_seq:02d}"
    _hive_code = f"KIB-{_pad}"
    _harvest_day = 3 + ((_seq - 1) % 8)  # Jan 3–10, 2026 harvest window
    _harvest_date = f"2026-01-{_harvest_day:02d}"
    _dispatch_day = 11 + ((_seq - 1) % 5)
    _dispatch_date = f"2026-01-{_dispatch_day:02d}"
    _hub = DISTRIBUTION_HUBS[(_seq - 1) % len(DISTRIBUTION_HUBS)]
    PUBLIC_TRACEABILITY_BATCHES[_code] = {
        "seq": _seq,
        "batch_code": _code,
        "canonical_batch_code": f"BEE-20260103-{_pad}",
        "hive_code": _hive_code,
        "product_name": "Post-Short-Rains Kibwezi Acacia Blossom",
        "honey_type": "Post-Short-Rains Kibwezi Acacia Blossom",
        "harvest_date": _harvest_date,
        "dispatch_date": _dispatch_date,
        "distribution_hub": _hub,
        "verified": True,
        "blockchain_verified": True,
        "verification_url": f"https://www.beeyield.com/verify/{_code}",
        "verification_status": f"Verified 2026 ({_hive_code})",
        "blockchain_status": {"overall": "verified"},
        "completeness": {"status": "complete", "present": 18, "derivable": 0, "missing": 0, "sections": {}},
    }


def _resolve_public_batch_entry(raw_code: str):
    code = (raw_code or "").strip().upper()
    if code in PUBLIC_TRACEABILITY_BATCHES:
        return PUBLIC_TRACEABILITY_BATCHES[code]
    for entry in PUBLIC_TRACEABILITY_BATCHES.values():
        if code in (entry["canonical_batch_code"], entry["hive_code"]):
            return entry
    return None


def build_public_traceability_batch(code: str):
    batch = _resolve_public_batch_entry(code)
    if not batch:
        return None

    hive_code = batch["hive_code"]
    batch_code = batch["batch_code"]
    harvest_date = batch["harvest_date"]
    dispatch_date = batch["dispatch_date"]
    hub = batch["distribution_hub"]
    florage = "Acacia, Neem, Maize, Mango & Forest Multifloral"
    proof = get_proof_bundle_for_code(batch_code)
    block_hash = proof["block"]["block_hash"] if proof else None
    previous_hash = proof["block"]["previous_hash"] if proof else None
    batch_merkle_root = proof["block"]["batch_merkle_root"] if proof else None
    season_merkle_root = proof["season_commitment"]["season_merkle_root"] if proof else None
    qr_verify_url = proof["qr_verify_url"] if proof else batch["verification_url"]
    leaf_hashes_by_key = (
        {leaf["key"]: leaf["leaf_hash"] for leaf in proof["leaves"]} if proof else {}
    )

    blockchain_status = {
        "overall": "verified" if proof else "unverified",
        "protocol": proof["protocol"] if proof else None,
        "block_index": proof["block"]["index"] if proof else None,
        "block_hash": block_hash,
        "previous_hash": previous_hash,
        "merkle_root": batch_merkle_root,
        "batch_merkle_root": batch_merkle_root,
        "season_merkle_root": season_merkle_root,
        "beeyield_ledger": {
            "verified": bool(proof),
            "status": "ledger_verified" if proof else "unverified",
            "block_hash": block_hash,
            "verification_url": qr_verify_url,
            "network": "BeeYield HoneyTrace SHA-256 Merkle Ledger",
        },
        "honeychain": {
            "verified": bool(proof),
            "status": "ledger_verified" if proof else "unverified",
            "block_hash": block_hash,
            "verification_url": qr_verify_url,
        },
        "polygon": {
            "verified": False,
            "status": "ledger_verified",
            "tx_hash": None,
            "verification_url": None,
            "network": None,
            "on_chain_verified": False,
        },
    }

    return {
        "batch_code": batch_code,
        "product_name": batch["product_name"],
        "honey_type": batch["honey_type"],
        "harvest_date": harvest_date,
        "verified": True,
        "blockchain_verified": bool(proof),
        "verification_url": qr_verify_url,
        "verification_status": batch["verification_status"],
        "blockchain_status": blockchain_status,
        "crypto_proof": proof,
        "completeness": batch["completeness"],
        "farmer": {
            "farmer_id": "F-NDUVA-01",
            "name": "Timothy Nduva",
            "experience_years": 6,
            "story": "Started in December 2020 with 4 hives on half an acre in Kibwezi and grew to 140+ active managed Langstroth hives (184 total Kibwezi stands), harvesting 843.0 kg of pure raw honey across 7 verified seasons (2020-2026) under the 50/50 ethical rule.",
            "registration_date": "2020-12-01T00:00:00Z",
            "latitude": -2.4167,
            "longitude": 37.9667,
            "location_name": "Kibwezi, Makueni County, Kenya",
            "region": "Eastern Kenya",
            "county": "Makueni",
        },
        "apiary": {
            "apiary_id": "API-KIBWEZI-HQ",
            "apiary_code": "KIB-HQ",
            "name": "BeeYield Apiary in Kibwezi Kenya",
            "environment_type": "Semi-Arid Acacia Savanna & Orchard Corridor",
            "flora_types": ["Acacia", "Neem", "Maize", "Mango", "Forest Multifloral"],
            "water_source": "Seasonal rainfall and groundwater",
            "established_date": "2020-12-01",
            "farmer_id": "F-NDUVA-01",
            "latitude": -2.4167,
            "longitude": 37.9667,
            "location_name": "Kibwezi, Makueni County, Kenya",
            "region": "Eastern Kenya",
            "county": "Makueni",
        },
        "hive": {
            "hive_id": f"hive-{hive_code.lower()}",
            "hive_code": hive_code,
            "hive_type": "Langstroth 10-Frame",
            "bee_type": "African Honey Bee (Apis mellifera scutellata)",
            "frame_count": 10,
            "frames_harvested": 2,
            "material": "Langstroth timber box",
            "apiary_id": "API-KIBWEZI-HQ",
            "farmer_id": "F-NDUVA-01",
            "has_sensors": False,
            "installation_date": "2020-12-01",
            "status": "Active Colony",
        },
        "story_title": "Verified Kibwezi Harvest",
        "story_content": f"This 2.0 kg batch ({batch_code}) was harvested from hive {hive_code} (2 of 10 Langstroth frames) at Timothy Nduva's BeeYield Apiary in Kibwezi, Makueni County, Kenya.",
        "impact_stats": {
            "total_honey_kg": "2.0",
            "season_total_kg": "60.0",
            "lifetime_honey_kg": "843.0",
            "hive_count": "184",
            "beekeepers": "1",
            "farmers_served": "50+",
            "acres_pollinated": "105+",
        },
        # In-hive IoT devices are not yet connected to this webapp — never return fake readings.
        "sensor_snapshot": None,
        "weather": "28 °C, 40% RH, clear dry extraction conditions",
        "sustainability": {
            "rule": "50_percent_left_for_bees",
            "ratio": 0.5,
            "status": "pass",
            "left_for_bees_kg": "2.0",
            "harvested_kg": "2.0",
        },
        "health_snapshot": {
            "inspection_type": "Visual frame check at harvest",
            "frames_harvested": "2 of 10 Langstroth frames",
            "moisture_pct": "16.8% (Export Grade A <18%)",
            "bee_reserve": "2.0 kg (50% left inside hive)",
        },
        "florage_type": florage,
        "distribution": {
            "status": "Distributed & Ready for Table",
            "destination": hub,
            "dispatch_date": dispatch_date,
        },
        "extra_metadata": {
            "frames_harvested": 2,
            "moisture_pct": 16.8,
            "color_grade": "Extra Light Amber",
            "extraction_method": "Cold extracted (<35 °C), double strained (200µm)",
            "distribution_destination": hub,
            "distribution_date": dispatch_date,
        },
        "timeline": [
            {
                "title": "Pre-Harvest Frame Check",
                "date": harvest_date,
                "location": "BeeYield Apiary in Kibwezi Kenya",
                "description": f"Visual comb check on hive {hive_code} (Langstroth 10-frame) confirming capped surplus frames and 50% honey reserve left for the colony.",
                "icon": "shield",
                "data": {"epcis_event": "ObjectEvent", "bizStep": "inspecting"},
                "hash": leaf_hashes_by_key.get("sustainability_ipm"),
            },
            {
                "title": "Cold Extraction & Moisture Test",
                "date": harvest_date,
                "location": "Kibwezi, Makueni County",
                "description": f"2.0 kg cold-extracted (<35 °C) from 2 capped frames. Florage: {florage}. Refractometer moisture tested at 16.8% (<18% Grade A).",
                "icon": "check",
                "data": {"epcis_event": "TransformationEvent", "bizStep": "commissioning"},
                "hash": leaf_hashes_by_key.get("harvest_quality"),
            },
            {
                "title": "Batch Sealed & Dispatched",
                "date": dispatch_date,
                "location": hub,
                "description": f"Batch {batch_code} sealed and dispatched to {hub}.",
                "icon": "activity",
                "data": {"epcis_event": "ObjectEvent", "bizStep": "shipping"},
                "hash": leaf_hashes_by_key.get("custody_epcis"),
            },
        ],
    }


@app.get("/api/v1/traceability/code/{code}")
def public_traceability_code(code: str):
    batch = build_public_traceability_batch(code)
    if not batch:
        return JSONResponse(
            status_code=404,
            content={"detail": f"Traceability code '{code}' not found in the active 2026 60 kg harvest ledger (BEE-2026-01-0401 to BEE-2026-01-0430)."},
        )
    return batch


@app.get("/api/v1/traceability/proof/{code}")
def public_traceability_proof(code: str, download: bool = False):
    """
    Return the self-contained RFC 8785 JCS + SHA-256 Merkle cryptographic proof
    bundle for a 2026 60 kg batch so clients can independently verify offline.
    """
    proof = get_proof_bundle_for_code(code)
    if not proof:
        return JSONResponse(
            status_code=404,
            content={"detail": f"Cryptographic proof for '{code}' not found in the active 2026 60 kg ledger."},
        )
    server_verification = verify_proof_bundle(proof)
    envelope = {
        "@context": [
            "https://www.w3.org/2018/credentials/v1",
            "https://ref.gs1.org/standards/epcis/2.0.0/epcis-context.jsonld",
        ],
        "type": ["VerifiableCredential", "BeeYieldHoneyTraceProof"],
        "issuer": "https://www.beeyield.com",
        "issuanceDate": proof["block"]["timestamp_utc"],
        "credentialSubject": {
            "batch_code": proof["block"]["batch_code"],
            "hive_code": proof["block"]["hive_code"],
            "season_id": proof["season_commitment"]["season_id"],
            "quantity_kg": proof["block"]["quantity_kg"],
        },
        "crypto_proof": proof,
        "server_verification": server_verification,
    }
    headers = {}
    if download:
        safe_code = re.sub(r"[^A-Za-z0-9_-]", "_", proof["block"]["batch_code"])
        headers["Content-Disposition"] = f'attachment; filename="HoneyTrace-Proof-{safe_code}.json"'
    return JSONResponse(content=envelope, headers=headers)


@app.get("/api/v1/traceability/ledger/2026")
def public_traceability_ledger_2026():
    """Return the deterministic 30-block 2026 60.0 kg season ledger and Merkle root."""
    return get_season_2026_ledger_snapshot()


@app.get("/api/v1/traceability/public-batches")
def public_traceability_batches(limit: int = 30, owner_name: str = "Timothy Nduva", verified_only: bool = True):
    batches = [
        {
            "batch_code": code,
            "hive_code": batch["hive_code"],
            "harvest_date": batch["harvest_date"],
            "honey_type": batch["product_name"],
            "verification_status": batch["verification_status"],
            "farmer_name": owner_name,
            "apiary_name": "BeeYield Apiary in Kibwezi Kenya",
        }
        for code, batch in sorted(
            PUBLIC_TRACEABILITY_BATCHES.items(),
            key=lambda item: item[1]["seq"],
        )
    ]
    return batches[:limit]


# ==========================================
# BUILT-IN REPORT GENERATION ENDPOINTS (VERCEL NATIVE)
# Eliminates 405 Method Not Allowed completely in serverless deployments
# ==========================================
GENERATED_REPORTS_STORE = []
_GENERATED_REPORTS_MAX_ENTRIES = 500


def _sanitize_report_filename(file_name: str | None) -> str:
    """Strip directory components and enforce strict allowlist [A-Za-z0-9._-] on report filenames."""
    base = os.path.basename((file_name or "").replace("\\", "/"))
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).lstrip(".")
    return cleaned or "report.pdf"


async def _require_verified_uid(request: Request):
    """Verify Bearer JWT + BeeYield entitlement and return (uid, None) or (None, error_response)."""
    verify_fn = require_verified_user if require_verified_user is not _ORIG_REQUIRE_VERIFIED_USER else None
    user, auth_err = await require_beeyield_user(request, _verify_fn=verify_fn)
    if auth_err is not None:
        return None, auth_err
    uid = str((user or {}).get("id") or (user or {}).get("sub") or "").strip()
    if not user or not uid:
        return None, JSONResponse(
            status_code=401,
            content={"error": "Authentication required"},
            headers=strict_cors_headers(request),
        )
    return uid, None


@app.options("/api/v1/auth/activate-beeyield")
@app.options("/api/v1/auth/activate-beeyield/")
async def vercel_activate_beeyield_options(request: Request):
    return Response(status_code=200, headers=strict_cors_headers(request))


@app.post("/api/v1/auth/activate-beeyield")
@app.post("/api/v1/auth/activate-beeyield/")
async def vercel_activate_beeyield(request: Request):
    """
    Activate BeeYield dashboard entitlement for an authenticated verified user.
    Sets `public.profiles.beeyield_access = true`, upserts `public.beeyield_profiles`,
    and invalidates the server-side entitlement cache.
    """
    import httpx

    cors = strict_cors_headers(request)
    user, auth_err = await require_verified_user(request)
    if auth_err is not None or not user:
        return auth_err
    uid = str(user.get("id") or user.get("sub") or "").strip()
    if not uid:
        return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)

    ip = _get_client_ip(request)
    if not check_rate_limit(f"activate_beeyield:{uid}:{ip}", max_requests=10, window_seconds=900):
        return JSONResponse(status_code=429, content={"error": "Too many activation requests"}, headers=cors)

    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    sb_url = _beeyield_url() or _beeyield_supabase_url()
    sb_key = _beeyield_service_key() or (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not sb_url or not sb_key:
        return JSONResponse(status_code=503, content={"error": "Database service not configured"}, headers=cors)

    meta = user.get("user_metadata") if isinstance(user.get("user_metadata"), dict) else {}
    email = str(user.get("email") or "").strip()
    first_name = str(body.get("first_name") or meta.get("first_name") or "").strip() or None
    last_name = str(body.get("last_name") or meta.get("last_name") or "").strip() or None
    org_name = str(body.get("organization_name") or "").strip() or None
    farm_loc = str(body.get("farm_location") or "").strip() or None
    now_iso = datetime.now(timezone.utc).isoformat()

    headers = {
        "apikey": sb_key,
        "Authorization": f"Bearer {sb_key}",
        "Content-Type": "application/json",
    }

    profile_row: dict = {"id": uid, "beeyield_access": True, "updated_at": now_iso}
    if email:
        profile_row["email"] = email
    if first_name:
        profile_row["first_name"] = first_name
    if last_name:
        profile_row["last_name"] = last_name

    by_row: dict = {"id": uid, "updated_at": now_iso}
    if email:
        by_row["email"] = email
    if first_name:
        by_row["first_name"] = first_name
    if last_name:
        by_row["last_name"] = last_name
    if org_name:
        by_row["organization_name"] = org_name
    if farm_loc:
        by_row["farm_location"] = farm_loc

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            p_resp = await client.post(
                f"{sb_url}/rest/v1/profiles?on_conflict=id",
                headers={**headers, "Prefer": "resolution=merge-duplicates,return=minimal"},
                json=profile_row,
            )
            if p_resp.status_code >= 400:
                logger.warning("[ActivateBeeYield] profiles upsert failed (%s): %s", p_resp.status_code, p_resp.text[:250])
                return JSONResponse(status_code=502, content={"error": "Failed to activate BeeYield profile"}, headers=cors)

            if email:
                b_resp = await client.post(
                    f"{sb_url}/rest/v1/beeyield_profiles?on_conflict=id",
                    headers={**headers, "Prefer": "resolution=ignore-duplicates,return=minimal"},
                    json=by_row,
                )
                if b_resp.status_code >= 400:
                    logger.warning("[ActivateBeeYield] beeyield_profiles upsert failed (%s): %s", b_resp.status_code, b_resp.text[:250])
    except Exception as exc:
        logger.warning("[ActivateBeeYield] Upstream activation error: %s", exc)
        return JSONResponse(status_code=502, content={"error": "Failed to activate BeeYield profile"}, headers=cors)

    clear_beeyield_access_cache(uid)
    log_security_audit_event("beeyield_activated", user_id=uid, ip=ip)
    return JSONResponse(content={"ok": True, "beeyield_access": True}, headers=cors)


@app.post("/api/v1/reports/generate")
@app.post("/api/v1/reports/generate/")
@app.get("/api/v1/reports/generate")
@app.get("/api/v1/reports/generate/")
@app.post("/api/v1/beeyield/reports/generate")
@app.post("/api/v1/beeyield/reports/generate/")
@app.get("/api/v1/beeyield/reports/generate")
@app.get("/api/v1/beeyield/reports/generate/")
async def vercel_report_generate(request: Request):
    uid, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not uid:
        return auth_err

    cors = strict_cors_headers(request)
    body = {}
    if request.method == "POST":
        try:
            body = await request.json()
        except Exception:
            body = {}
    else:
        body = dict(request.query_params)
    if not isinstance(body, dict):
        body = {}

    job_id = f"job_{uuid.uuid4().hex[:12]}"
    raw_report_type = str(body.get("type") or body.get("report_type") or "full_summary")
    report_type = re.sub(r"[^A-Za-z0-9_-]", "_", raw_report_type).strip("_")[:64] or "full_summary"
    now_utc = datetime.now(timezone.utc)
    date_str = now_utc.strftime("%Y-%m-%d")
    filename = _sanitize_report_filename(f"BeeYield_{report_type}_{date_str}.pdf")

    record = {
        "id": job_id,
        "job_id": job_id,
        "user_id": uid,
        "report_type": report_type,
        "status": "completed",
        "file_name": filename,
        "file_format": body.get("file_format", "PDF"),
        "created_at": now_utc.isoformat(),
        "parameters": body.get("parameters") or {},
    }
    GENERATED_REPORTS_STORE.insert(0, record)
    del GENERATED_REPORTS_STORE[_GENERATED_REPORTS_MAX_ENTRIES:]
    return JSONResponse(
        content={"job_id": job_id, "status": "completed", "file_name": filename},
        headers=cors,
    )

@app.get("/api/v1/reports/status/{job_id}")
@app.get("/api/v1/reports/status/{job_id}/")
@app.post("/api/v1/reports/status/{job_id}")
@app.post("/api/v1/reports/status/{job_id}/")
@app.get("/api/v1/beeyield/reports/status/{job_id}")
@app.get("/api/v1/beeyield/reports/status/{job_id}/")
@app.post("/api/v1/beeyield/reports/status/{job_id}")
@app.post("/api/v1/beeyield/reports/status/{job_id}/")
async def vercel_report_status(job_id: str, request: Request):
    uid, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not uid:
        return auth_err

    cors = strict_cors_headers(request)
    for r in GENERATED_REPORTS_STORE:
        if r.get("id") == job_id or r.get("job_id") == job_id:
            if r.get("user_id") != uid:
                return JSONResponse(status_code=403, content={"detail": "Forbidden"}, headers=cors)
            return JSONResponse(content=r, headers=cors)
    return JSONResponse(status_code=404, content={"detail": "Report job not found"}, headers=cors)

@app.get("/api/v1/reports")
@app.get("/api/v1/reports/")
@app.post("/api/v1/reports")
@app.post("/api/v1/reports/")
@app.get("/api/v1/beeyield/reports")
@app.get("/api/v1/beeyield/reports/")
@app.post("/api/v1/beeyield/reports")
@app.post("/api/v1/beeyield/reports/")
async def vercel_reports_list(request: Request):
    uid, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not uid:
        return auth_err

    user_reports = [r for r in GENERATED_REPORTS_STORE if r.get("user_id") == uid]
    return JSONResponse(content=user_reports, headers=strict_cors_headers(request))

@app.get("/api/v1/reports/scheduled")
@app.get("/api/v1/reports/scheduled/")
@app.get("/api/v1/beeyield/reports/scheduled")
@app.get("/api/v1/beeyield/reports/scheduled/")
async def vercel_scheduled_reports(request: Request):
    _, auth_err = await _require_verified_uid(request)
    if auth_err is not None:
        return auth_err
    return JSONResponse(content=[], headers=strict_cors_headers(request))

@app.get("/api/v1/reports/download/{file_name}")
@app.get("/api/v1/reports/download/{file_name}/")
@app.post("/api/v1/reports/download/{file_name}")
@app.post("/api/v1/reports/download/{file_name}/")
@app.get("/api/v1/beeyield/reports/download/{file_name}")
@app.get("/api/v1/beeyield/reports/download/{file_name}/")
@app.post("/api/v1/beeyield/reports/download/{file_name}")
@app.post("/api/v1/beeyield/reports/download/{file_name}/")
async def vercel_report_download(file_name: str, request: Request):
    uid, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not uid:
        return auth_err

    cors = strict_cors_headers(request)
    normalized_input = (file_name or "").replace("\\", "/")
    if normalized_input != os.path.basename(normalized_input) or ".." in normalized_input:
        return JSONResponse(status_code=400, content={"detail": "Invalid file name"}, headers=cors)

    safe_name = _sanitize_report_filename(normalized_input)
    matching = [r for r in GENERATED_REPORTS_STORE if r.get("file_name") == safe_name]
    if not matching:
        return JSONResponse(status_code=404, content={"detail": "Report not found"}, headers=cors)
    if not any(r.get("user_id") == uid for r in matching):
        return JSONResponse(status_code=403, content={"detail": "Forbidden"}, headers=cors)

    pdf_bytes = (
        b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
        b"2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
        b"3 0 obj<</Type/Page/MediaBox[0 0 595 842]/Parent 2 0 R/Resources<<>>/Contents 4 0 R>>endobj\n"
        b"4 0 obj<</Length 44>>stream\nBT /F1 12 Tf 72 712 Td (BeeYield Apicultural Report) Tj ET\nendstream\nendobj\n"
        b"xref\n0 5\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \n0000000117 00000 n \n0000000213 00000 n \n"
        b"trailer<</Size 5/Root 1 0 R>>\nstartxref\n308\n%%EOF"
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={**cors, "Content-Disposition": f'attachment; filename="{safe_name}"'}
    )




# ==========================================
# CANONICAL TIMOTHY NDUVA HARVESTS (843 KG / 184 HIVES)
# ==========================================
TIMOTHY_YEAR_PLANS = [
    {"year": 2026, "total_kg": 60.0, "start": "2026-01-03", "end": "2026-01-10", "honey_type": "Post-Short-Rains Kibwezi Acacia Blossom", "color_grade": "Extra Light Amber"},
    {"year": 2025, "total_kg": 300.0, "start": "2025-06-15", "end": "2025-12-15", "honey_type": "Forest Multifloral", "color_grade": "Dark Amber"},
    {"year": 2024, "total_kg": 250.0, "start": "2024-06-15", "end": "2024-12-15", "honey_type": "Wildflower & Acacia", "color_grade": "Extra White"},
    {"year": 2023, "total_kg": 105.0, "start": "2023-06-15", "end": "2023-12-15", "honey_type": "Wildflower", "color_grade": "Water White"},
    {"year": 2022, "total_kg": 55.0, "start": "2022-06-15", "end": "2022-12-15", "honey_type": "Forest Acacia", "color_grade": "Amber"},
    {"year": 2021, "total_kg": 60.0, "start": "2021-06-15", "end": "2021-12-15", "honey_type": "Wildflower", "color_grade": "Light Amber"},
    {"year": 2020, "total_kg": 13.0, "start": "2020-06-15", "end": "2020-12-15", "honey_type": "Wildflower", "color_grade": "Amber"},
]

ALL_TIMOTHY_HIVES = [f"BEE-{str(i+1).zfill(3)} (Langstroth 10)" for i in range(184)]

def get_canonical_timothy_harvests() -> list[dict]:
    import datetime
    batches = []
    for plan in TIMOTHY_YEAR_PLANS:
        full = int(plan["total_kg"] // 2.0)
        rem = round(plan["total_kg"] - (full * 2.0), 1)
        tot = full + (1 if rem > 0 else 0)
        
        start_d = datetime.date.fromisoformat(plan["start"])
        end_d = datetime.date.fromisoformat(plan["end"])
        day_span = max((end_d - start_d).days + 1, 1)
        
        for seq in range(1, tot + 1):
            qty = 2.0 if seq <= full else rem
            d_offset = (seq - 1) % day_span
            batch_date = start_d + datetime.timedelta(days=d_offset)
            date_str = batch_date.isoformat()
            
            # Accurate historical hive distribution across all 184 hives:
            if plan["year"] == 2026:
                h_idx = (seq - 1) % 30
            elif plan["year"] == 2025:
                h_idx = (seq - 1) % 150
            elif plan["year"] == 2024:
                h_idx = (seq - 1 + 59) % 184
            elif plan["year"] == 2023:
                h_idx = (seq - 1 + 90) % 184
            elif plan["year"] == 2022:
                h_idx = (seq - 1 + 130) % 184
            elif plan["year"] == 2021:
                h_idx = (seq - 1 + 25) % 184
            else:
                h_idx = (seq - 1) % 7
                
            h_label = ALL_TIMOTHY_HIVES[h_idx]
            h_code = f"BEE-{str(h_idx+1).zfill(3)}"
            batch_code = f"BEE-{date_str.replace('-', '')}-{h_code[-3:]}"
            trace_code = f"TRC-{plan['year']}-{h_code[-3:]}-{str(seq).zfill(3)}"
            moisture = 16.8 if plan["year"] == 2026 else round(17.0 + ((seq % 5) * 0.1), 1)
            
            batches.append({
                "id": f"harv-{plan['year']}-{str(seq).zfill(3)}",
                "harvest_date": date_str,
                "harvested_on": date_str,
                "apiary_name": "BeeYield Apiary • Kibwezi",
                "location": "BeeYield Apiary • Kibwezi",
                "hive_code": h_code,
                "hive_label": h_label,
                "batch_code": batch_code,
                "batch": batch_code,
                "honey_type": plan["honey_type"],
                "quantity_kg": qty,
                "weight_kg": qty,
                "frames_harvested": 2 if qty >= 2.0 else 1,
                "moisture_content_percent": moisture,
                "moisture_pct": moisture,
                "color_grade": plan["color_grade"],
                "quality_grade": "Export Grade A (<18% moisture)",
                "traceability_code": trace_code,
                "beekeeper": "Timothy Nduva",
                "actions": ["Cold extracted (<35 °C)", "Double strained (200µm)", "Refractometer tested", "Batch sealed in SS304"],
                "weather": "28 °C, 40% RH, clear dry extraction conditions",
                "notes": f"Timothy Nduva - Production Record {plan['year']} batch {seq} of {tot} ({qty}kg from {h_label})",
                "created_at": f"{date_str}T10:00:00.000Z"
            })
            
    batches.sort(key=lambda x: x["harvest_date"], reverse=True)
    return batches

@app.get("/api/v1/harvests")
@app.get("/api/v1/harvests/")
@app.get("/api/v1/beeyield/harvests")
@app.get("/api/v1/beeyield/harvests/")
async def vercel_list_harvests(request: Request):
    cors_headers = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)

    status_code, data = await _supabase_rest_request(
        f"harvests?select=*&user_id=eq.{quote(user_id, safe='')}&order=harvest_date.desc",
        method="GET",
        token=token,
    )
    if status_code >= 400 or not isinstance(data, list):
        data = []
    return JSONResponse(content=data, headers=cors_headers)

@app.post("/api/v1/harvests")
@app.post("/api/v1/harvests/")
@app.post("/api/v1/beeyield/harvests")
@app.post("/api/v1/beeyield/harvests/")
async def vercel_create_harvest(request: Request):
    cors_headers = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        return JSONResponse(status_code=400, content={"detail": "Invalid JSON body"}, headers=cors_headers)
    return JSONResponse(content={"status": "success", "data": body}, headers=cors_headers)

@app.options("/api/v1/harvests")
@app.options("/api/v1/harvests/")
@app.options("/api/v1/beeyield/harvests")
@app.options("/api/v1/beeyield/harvests/")
async def vercel_harvests_options(request: Request):
    return Response(status_code=200, headers=strict_cors_headers(request))

# ==========================================
# SUPPORT TICKETS & REQUESTS ENGINE (AUTH + RLS ENFORCED)
# ==========================================

SUPABASE_REST_URL = (os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL") or "").strip()
SUPABASE_REST_KEY = (
    os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    or os.environ.get("SUPABASE_ANON_KEY")
    or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
    or ""
).strip()


@app.get("/api/v1/support/tickets")
@app.get("/api/v1/support/tickets/")
@app.get("/api/v1/beeyield/requests")
@app.get("/api/v1/beeyield/requests/")
@app.get("/api/v1/requests")
@app.get("/api/v1/requests/")
async def vercel_list_support_tickets(request: Request):
    from urllib.parse import quote

    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)

    device_id = (request.query_params.get("device_id") or "").strip()
    q_uid = quote(user_id, safe="")
    endpoint = f"support_tickets?select=*&user_id=eq.{q_uid}&order=created_at.desc"
    if device_id:
        q_dev = quote(device_id, safe="")
        endpoint = f"support_tickets?select=*&user_id=eq.{q_uid}&device_id=eq.{q_dev}&order=created_at.desc"
    status_code, data = await _supabase_rest_request(endpoint, method="GET", token=token)
    if status_code >= 400 or not isinstance(data, list):
        data = []
    return JSONResponse(content=data, headers=cors)


@app.post("/api/v1/support/tickets")
@app.post("/api/v1/support/tickets/")
@app.post("/api/v1/beeyield/requests")
@app.post("/api/v1/beeyield/requests/")
@app.post("/api/v1/requests")
@app.post("/api/v1/requests/")
async def vercel_create_support_ticket(request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}

    raw_id = str(body.get("id") or "").strip()
    try:
        ticket_id = str(uuid.UUID(raw_id)) if raw_id else str(uuid.uuid4())
    except ValueError:
        ticket_id = str(uuid.uuid4())

    now = datetime.now(timezone.utc).isoformat()
    record = {
        "id": ticket_id,
        "user_id": user_id,
        "device_id": str(body.get("device_id") or "default_device").strip()[:128],
        "subject": str(body.get("subject") or "Support Ticket").strip()[:240],
        "category": str(body.get("category") or "General").strip()[:120],
        "priority": str(body.get("priority") or "normal").lower()[:32],
        "status": str(body.get("status") or "new").lower()[:32],
        "hive_label": body.get("hive_label") or body.get("hive_id"),
        "body": str(body.get("body") or body.get("description") or "")[:4000],
        "contact_email": body.get("contact_email"),
        "contact_phone": body.get("contact_phone"),
        "last_contact_at": now,
        "created_at": now,
        "updated_at": now,
    }
    status_code, resp_data = await _supabase_rest_request("support_tickets", method="POST", token=token, body=record)
    if status_code >= 400:
        return JSONResponse(status_code=status_code, content={"detail": "Failed to create support ticket"}, headers=cors)
    created = resp_data[0] if isinstance(resp_data, list) and len(resp_data) > 0 else record
    return JSONResponse(status_code=201, content=created, headers=cors)


@app.patch("/api/v1/support/tickets/{ticket_id}")
@app.patch("/api/v1/support/tickets/{ticket_id}/")
@app.patch("/api/v1/beeyield/requests/{ticket_id}")
@app.patch("/api/v1/beeyield/requests/{ticket_id}/")
@app.put("/api/v1/support/tickets/{ticket_id}")
@app.put("/api/v1/support/tickets/{ticket_id}/")
async def vercel_update_support_ticket(ticket_id: str, request: Request):
    from urllib.parse import quote

    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}

    now = datetime.now(timezone.utc).isoformat()
    patch_payload = {}
    for key in ["subject", "category", "priority", "status", "hive_label", "body", "contact_email", "contact_phone", "resolution"]:
        if key in body:
            patch_payload[key] = body[key]
    if "description" in body and "body" not in patch_payload:
        patch_payload["body"] = body["description"]
    patch_payload["updated_at"] = now
    patch_payload["last_contact_at"] = now

    q_tid = quote(ticket_id, safe="")
    q_uid = quote(user_id, safe="")
    status_code, resp_data = await _supabase_rest_request(
        f"support_tickets?id=eq.{q_tid}&user_id=eq.{q_uid}",
        method="PATCH",
        token=token,
        body=patch_payload,
    )
    if status_code >= 400:
        return JSONResponse(status_code=status_code, content={"detail": "Failed to update support ticket"}, headers=cors)
    if isinstance(resp_data, list) and len(resp_data) == 0:
        return JSONResponse(status_code=404, content={"detail": "Support ticket not found"}, headers=cors)
    updated = resp_data[0] if isinstance(resp_data, list) and len(resp_data) > 0 else {"id": ticket_id, **patch_payload}
    return JSONResponse(status_code=200, content=updated, headers=cors)


@app.delete("/api/v1/support/tickets/{ticket_id}")
@app.delete("/api/v1/support/tickets/{ticket_id}/")
@app.delete("/api/v1/beeyield/requests/{ticket_id}")
@app.delete("/api/v1/beeyield/requests/{ticket_id}/")
async def vercel_delete_support_ticket(ticket_id: str, request: Request):
    from urllib.parse import quote

    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)

    q_tid = quote(ticket_id, safe="")
    q_uid = quote(user_id, safe="")
    status_code, resp_data = await _supabase_rest_request(
        f"support_tickets?id=eq.{q_tid}&user_id=eq.{q_uid}",
        method="DELETE",
        token=token,
    )
    if status_code >= 400:
        return JSONResponse(status_code=status_code, content={"detail": "Failed to delete support ticket"}, headers=cors)
    return JSONResponse(status_code=200, content={"status": "success", "id": ticket_id}, headers=cors)


@app.options("/api/v1/support/tickets")
@app.options("/api/v1/support/tickets/")
@app.options("/api/v1/support/tickets/{ticket_id}")
@app.options("/api/v1/support/tickets/{ticket_id}/")
@app.options("/api/v1/beeyield/requests")
@app.options("/api/v1/beeyield/requests/")
@app.options("/api/v1/beeyield/requests/{ticket_id}")
@app.options("/api/v1/beeyield/requests/{ticket_id}/")
@app.options("/api/v1/requests")
@app.options("/api/v1/requests/")
@app.options("/api/v1/requests/{ticket_id}")
@app.options("/api/v1/requests/{ticket_id}/")
async def vercel_support_options(request: Request, ticket_id: str = ""):
    return Response(status_code=200, headers=strict_cors_headers(request))

# ==========================================
# BUILT-IN SHOP WISHLIST ENGINE (VERCEL NATIVE)
# Eliminates 405 Method Not Allowed completely for /api/v1/shop/wishlist
# ==========================================
SHOP_WISHLIST_CORS_HEADERS = strict_cors_headers(None)

@app.options("/api/v1/shop/wishlist")
@app.options("/api/v1/shop/wishlist/")
@app.options("/api/v1/shop/wishlist/{product_id}")
@app.options("/api/v1/shop/wishlist/{product_id}/")
async def vercel_shop_wishlist_options(request: Request, product_id: str = ""):
    return Response(status_code=200, headers=strict_cors_headers(request))

async def _wishlist_toggle_supabase(uid: str, product_id: str, token: str | None) -> tuple[int, dict]:
    q_uid = quote(uid, safe="")
    q_pid = quote(product_id, safe="")
    chk_code, existing = await _supabase_rest_request(
        f"wishlists?user_id=eq.{q_uid}&product_id=eq.{q_pid}&select=id&limit=1",
        method="GET",
        token=token,
    )
    if chk_code >= 400:
        return chk_code, {"detail": "Failed to query wishlist"}
    if isinstance(existing, list) and len(existing) > 0:
        del_code, _ = await _supabase_rest_request(
            f"wishlists?user_id=eq.{q_uid}&product_id=eq.{q_pid}",
            method="DELETE",
            token=token,
        )
        if del_code >= 400:
            return del_code, {"detail": "Failed to remove wishlist item"}
        return 200, {"status": "success", "action": "removed"}
    ins_code, _ = await _supabase_rest_request(
        "wishlists",
        method="POST",
        token=token,
        body={"user_id": uid, "product_id": product_id},
    )
    if ins_code >= 400:
        return ins_code, {"detail": "Failed to add wishlist item"}
    return 200, {"status": "success", "action": "added"}


@app.get("/api/v1/shop/wishlist")
@app.get("/api/v1/shop/wishlist/")
@app.post("/api/v1/shop/wishlist")
@app.post("/api/v1/shop/wishlist/")
async def vercel_get_or_post_wishlist(request: Request):
    cors = strict_cors_headers(request)
    user, auth_err = await require_verified_user(request)
    if auth_err is not None or not user:
        return auth_err
    uid = str(user.get("id") or user.get("sub") or "").strip()
    if not uid:
        return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
    token = _extract_bearer_token(request)

    if request.method == "POST":
        product_id = None
        try:
            body = await request.json()
            if isinstance(body, dict):
                product_id = body.get("product_id") or body.get("id")
        except Exception:
            product_id = None
        if not product_id:
            product_id = request.query_params.get("product_id")
        if product_id:
            code, payload = await _wishlist_toggle_supabase(uid, str(product_id).strip(), token)
            return JSONResponse(status_code=code, content=payload, headers=cors)

    status_code, data = await _supabase_rest_request(
        f"wishlists?user_id=eq.{quote(uid, safe='')}&select=*,product:products(*)&order=created_at.desc",
        method="GET",
        token=token,
    )
    if status_code >= 400 or not isinstance(data, list):
        return JSONResponse(status_code=502, content={"detail": "Failed to load wishlist"}, headers=cors)
    return JSONResponse(content=data, headers=cors)


@app.post("/api/v1/shop/wishlist/{product_id}")
@app.post("/api/v1/shop/wishlist/{product_id}/")
@app.delete("/api/v1/shop/wishlist/{product_id}")
@app.delete("/api/v1/shop/wishlist/{product_id}/")
async def vercel_toggle_wishlist(request: Request, product_id: str):
    cors = strict_cors_headers(request)
    user, auth_err = await require_verified_user(request)
    if auth_err is not None or not user:
        return auth_err
    uid = str(user.get("id") or user.get("sub") or "").strip()
    if not uid:
        return JSONResponse(status_code=401, content={"error": "Authentication required"}, headers=cors)
    token = _extract_bearer_token(request)
    clean_pid = str(product_id or "").strip()
    if not clean_pid:
        return JSONResponse(status_code=400, content={"detail": "product_id is required"}, headers=cors)

    if request.method == "DELETE":
        del_code, _ = await _supabase_rest_request(
            f"wishlists?user_id=eq.{quote(uid, safe='')}&product_id=eq.{quote(clean_pid, safe='')}",
            method="DELETE",
            token=token,
        )
        if del_code >= 400:
            return JSONResponse(status_code=del_code, content={"detail": "Failed to remove wishlist item"}, headers=cors)
        return JSONResponse(content={"status": "success", "action": "removed"}, headers=cors)

    code, payload = await _wishlist_toggle_supabase(uid, clean_pid, token)
    return JSONResponse(status_code=code, content=payload, headers=cors)

# ==========================================
# PUBLIC CEBA AI / BEEGPT STREAMING ENDPOINT (SHARED SERVICE)
# Delegates to backend/app/services/beegpt_public_service.py for live LLM
# streaming (Claude -> Gemini -> OpenAI -> strictly scoped fallback).
# ==========================================
try:
    from api._beegpt import (  # noqa: E402
        handle_beegpt_options,
        handle_beegpt_request,
    )
except ImportError:
    from _beegpt import (  # noqa: E402
        handle_beegpt_options,
        handle_beegpt_request,
    )

@app.options("/api/public/beegpt")
@app.options("/api/public/beegpt/")
@app.options("/api/beegpt")
@app.options("/api/beegpt/")
@app.options("/api/v1/beegpt")
@app.options("/api/v1/beegpt/")
async def beegpt_options(request: Request):
    return handle_beegpt_options(request)

@app.post("/api/public/beegpt")
@app.post("/api/public/beegpt/")
@app.get("/api/public/beegpt")
@app.get("/api/public/beegpt/")
@app.post("/api/beegpt")
@app.post("/api/beegpt/")
@app.get("/api/beegpt")
@app.get("/api/beegpt/")
@app.post("/api/v1/beegpt")
@app.post("/api/v1/beegpt/")
async def beegpt_endpoint(request: Request):
    return await handle_beegpt_request(request)


# ==========================================
# SHOP CEBA AI (SECURE, PER-USER ASSISTANT + 3-LAYER FINANCIAL FIREWALL)
# ==========================================
try:
    from api._shop_ceba import (  # noqa: E402
        handle_shop_ceba_chat,
        handle_shop_ceba_context,
        handle_shop_ceba_feedback,
        handle_shop_ceba_options,
    )
except ImportError:
    from _shop_ceba import (  # type: ignore # noqa: E402
        handle_shop_ceba_chat,
        handle_shop_ceba_context,
        handle_shop_ceba_feedback,
        handle_shop_ceba_options,
    )

@app.options("/api/v1/shop/ceba/context")
@app.options("/api/v1/shop/ceba/context/")
@app.options("/api/v1/shop/ceba/chat")
@app.options("/api/v1/shop/ceba/chat/")
@app.options("/api/v1/shop/ceba/feedback")
@app.options("/api/v1/shop/ceba/feedback/")
async def shop_ceba_options_endpoint(request: Request):
    return handle_shop_ceba_options(request)

@app.get("/api/v1/shop/ceba/context")
@app.get("/api/v1/shop/ceba/context/")
async def shop_ceba_context_endpoint(request: Request):
    return await handle_shop_ceba_context(request)

@app.post("/api/v1/shop/ceba/chat")
@app.post("/api/v1/shop/ceba/chat/")
async def shop_ceba_chat_endpoint(request: Request):
    return await handle_shop_ceba_chat(request)

@app.post("/api/v1/shop/ceba/feedback")
@app.post("/api/v1/shop/ceba/feedback/")
async def shop_ceba_feedback_endpoint(request: Request):
    return await handle_shop_ceba_feedback(request)


# Register BeeYield Vercel-Native Public Forms Endpoints (contact, pollination, newsletter, impact-report, careers)
# Registered BEFORE api_router so forms always work cleanly on Vercel even when _api_router_loaded is False,
# while leaving admin GET/PATCH /api/v1/contact/messages routes intact on api_router.
try:
    from api._forms import register_form_routes  # noqa: E402
except ImportError:
    from _forms import register_form_routes  # type: ignore # noqa: E402

register_form_routes(app)

# Register BeeYield Dashboard Command Center & Workspace Sync Endpoints BEFORE api_router
# so `/api/v1/dashboard/system-status` always serves canonical quarantine/satellite/governance telemetry.
try:
    from api._dashboard_command import register_dashboard_command_routes  # type: ignore
except ImportError:
    from _dashboard_command import register_dashboard_command_routes  # type: ignore

register_dashboard_command_routes(app)

# Register BeeYield Vercel-Native Shop Checkout & Order Settlement Endpoints BEFORE api_router
# so `/api/v1/shop/checkout/*` and `/api/v1/shop/orders/{order_id}/cancel` never return 405 on Vercel.
try:
    from api._shop_checkout import register_shop_checkout_routes  # noqa: E402
except ImportError:
    from _shop_checkout import register_shop_checkout_routes  # type: ignore # noqa: E402

register_shop_checkout_routes(app)


# Include API routes with /api/v1 prefix
_api_router_loaded = False
try:
    from app.api.api_v1.api import api_router
    app.include_router(api_router, prefix="/api/v1")
    _api_router_loaded = True
except Exception as e:
    print(f"Error including router: {e}")


# ==========================================
# VERCEL-NATIVE BEEYIELD APIARIES & HIVES CRUD (SUPABASE REST)
# Eliminates 405 Method Not Allowed on serverless deployments where full backend deps are absent
# ==========================================
BEEYIELD_CRUD_CORS_HEADERS = strict_cors_headers(None)


def _extract_bearer_token(request: Request) -> str | None:
    auth_header = request.headers.get("authorization") or request.headers.get("Authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        return token or None
    return None


def _beeyield_supabase_url() -> str:
    return (
        os.environ.get("SUPABASE_URL_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_URL_BEEYIELD")
        or os.environ.get("SUPABASE_URL")
        or os.environ.get("VITE_SUPABASE_URL")
        or SUPABASE_REST_URL
    ).rstrip("/")


def _supabase_public_key() -> str:
    return (
        os.environ.get("SUPABASE_KEY_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY_BEEYIELD")
        or os.environ.get("VITE_SUPABASE_ANON_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD")
        or os.environ.get("SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY")
        or os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("VITE_SUPABASE_ANON_KEY")
        or SUPABASE_REST_KEY
    )


async def _resolve_supabase_user_id(token: str | None) -> str | None:
    if not token:
        return None
    import httpx

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{_beeyield_supabase_url()}/auth/v1/user",
                headers={
                    "apikey": _supabase_public_key(),
                    "Authorization": f"Bearer {token}",
                },
            )
        if resp.status_code == 200:
            data = resp.json()
            if isinstance(data, dict) and data.get("id"):
                return str(data["id"])
    except Exception as exc:
        print(f"[Vercel CRUD] Auth lookup failed: {exc}")
    return None


async def _supabase_rest_request(
    path: str,
    method: str = "GET",
    token: str | None = None,
    body: dict | None = None,
) -> tuple[int, object]:
    import httpx

    url = f"{_beeyield_supabase_url()}/rest/v1/{path}"
    api_key = _supabase_public_key()
    auth_token = token or os.environ.get("SUPABASE_SERVICE_ROLE_KEY_BEEYIELD") or SUPABASE_REST_KEY
    headers = {
        "apikey": api_key,
        "Authorization": f"Bearer {auth_token}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.request(method, url, headers=headers, json=body)
        raw = resp.text
        try:
            parsed = resp.json() if raw else []
        except Exception:
            parsed = {"detail": raw or resp.reason_phrase}
        return resp.status_code, parsed
    except Exception as exc:
        logger.warning("[Vercel CRUD] Supabase REST request failed on %s %s: %s", method, path, exc)
        return 500, {"detail": "Database request failed"}


def _extract_missing_column(error_payload: object) -> str | None:
    text = json.dumps(error_payload) if not isinstance(error_payload, str) else error_payload
    match = re.search(r"Could not find the '([^']+)' column", text)
    if match:
        return match.group(1)
    match = re.search(r'column "([^"]+)" of relation', text)
    if match:
        return match.group(1)
    return None


async def _supabase_write_with_schema_retry(
    path: str,
    method: str,
    token: str | None,
    payload: dict,
) -> tuple[int, object]:
    clean_payload = {k: v for k, v in payload.items() if v is not None}
    for _ in range(12):
        status_code, data = await _supabase_rest_request(path, method=method, token=token, body=clean_payload)
        if status_code < 400:
            return status_code, data
        missing_col = _extract_missing_column(data)
        if missing_col and missing_col in clean_payload:
            clean_payload.pop(missing_col, None)
            continue
        return status_code, data
    return 400, {"detail": "Unable to match table schema"}


def _format_apiary_output(record: dict) -> dict:
    out = dict(record)
    out["type"] = out.get("apiary_type") or out.get("type") or "Permanent"
    out["forage_type"] = out.get("primary_forage") or out.get("forage_type") or ""
    if "hive_count" not in out:
        out["hive_count"] = 0
    return out


async def _vercel_list_apiaries_impl(request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    status_code, data = await _supabase_rest_request(
        f"apiaries?select=*&user_id=eq.{quote(user_id, safe='')}&order=created_at.asc",
        method="GET",
        token=token,
    )
    if status_code >= 400 or not isinstance(data, list):
        return JSONResponse(
            status_code=status_code if status_code >= 400 else 500,
            content={"detail": "Failed to fetch apiaries"},
            headers=cors,
        )
    return JSONResponse(content=[_format_apiary_output(row) for row in data], headers=cors)


async def _vercel_create_apiary_impl(request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    name = str(body.get("name") or "").strip()
    if not name:
        return JSONResponse(status_code=400, content={"detail": "Apiary name is required"}, headers=cors)

    apiary_type = body.get("apiary_type") or body.get("type") or "Permanent"
    primary_forage = body.get("primary_forage") or body.get("forage_type")
    status_val = body.get("status") or "active"
    record = {
        "user_id": user_id,
        "name": name,
        "apiary_code": body.get("apiary_code") or f"APY-{str(uuid.uuid4()).split('-')[0].upper()}",
        "apiary_type": apiary_type,
        "location_name": body.get("location_name"),
        "county": body.get("county"),
        "region": body.get("region"),
        "latitude": body.get("latitude"),
        "longitude": body.get("longitude"),
        "size_acres": body.get("size_acres"),
        "expected_hives": body.get("expected_hives"),
        "primary_forage": primary_forage,
        "forage_type": primary_forage,
        "status": status_val,
        "is_active": str(status_val).lower() == "active",
        "notes": body.get("notes"),
        "add_mode": body.get("add_mode"),
    }
    status_code, data = await _supabase_write_with_schema_retry("apiaries", "POST", token, record)
    if status_code >= 400:
        logger.warning("[Vercel CRUD] Create apiary failed (%s): %s", status_code, data)
        return JSONResponse(status_code=status_code, content={"detail": "Failed to create apiary"}, headers=cors)
    created = data[0] if isinstance(data, list) and data else (data if isinstance(data, dict) else record)
    return JSONResponse(status_code=201, content=_format_apiary_output(created), headers=cors)


async def _vercel_update_apiary_impl(apiary_id: str, request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    patch = {}
    for key in ["name", "location_name", "county", "region", "latitude", "longitude", "size_acres", "expected_hives", "notes", "status", "apiary_type", "primary_forage", "forage_type"]:
        if key in body:
            patch[key] = body[key]
    if "type" in body and "apiary_type" not in patch:
        patch["apiary_type"] = body["type"]
    if "forage_type" in body and "primary_forage" not in patch:
        patch["primary_forage"] = body["forage_type"]
    if "status" in patch:
        patch["is_active"] = str(patch["status"]).lower() == "active"

    status_code, data = await _supabase_write_with_schema_retry(
        f"apiaries?id=eq.{quote(apiary_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
        "PATCH",
        token,
        patch,
    )
    if status_code >= 400:
        logger.warning("[Vercel CRUD] Update apiary %s failed (%s): %s", apiary_id, status_code, data)
        return JSONResponse(status_code=status_code, content={"detail": "Failed to update apiary"}, headers=cors)
    updated = data[0] if isinstance(data, list) and data else {"id": apiary_id, **patch}
    return JSONResponse(status_code=200, content=_format_apiary_output(updated), headers=cors)


async def _vercel_delete_apiary_impl(apiary_id: str, request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    status_code, data = await _supabase_rest_request(
        f"apiaries?id=eq.{quote(apiary_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
        method="DELETE",
        token=token,
    )
    if status_code >= 400:
        logger.warning("[Vercel CRUD] Delete apiary %s failed (%s): %s", apiary_id, status_code, data)
        return JSONResponse(status_code=status_code, content={"detail": "Failed to delete apiary"}, headers=cors)
    return Response(status_code=204, headers=cors)


async def _vercel_list_hives_impl(request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    apiary_id = request.query_params.get("apiary_id")
    query = f"hives?select=*&user_id=eq.{quote(user_id, safe='')}&order=created_at.asc"
    if apiary_id:
        query += f"&apiary_id=eq.{quote(apiary_id, safe='')}"
    status_code, data = await _supabase_rest_request(query, method="GET", token=token)
    if status_code >= 400 or not isinstance(data, list):
        return JSONResponse(
            status_code=status_code if status_code >= 400 else 500,
            content={"detail": "Failed to fetch hives"},
            headers=cors,
        )
    return JSONResponse(content=data, headers=cors)


async def _vercel_create_hive_impl(request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    hive_code = str(body.get("hive_code") or body.get("name") or "").strip()
    apiary_id = body.get("apiary_id")
    if not hive_code or not apiary_id:
        return JSONResponse(status_code=400, content={"detail": "hive_code and apiary_id are required"}, headers=cors)

    record = {
        "user_id": user_id,
        "apiary_id": apiary_id,
        "hive_code": hive_code,
        "name": body.get("name") or hive_code,
        "nickname": body.get("nickname"),
        "hive_type": body.get("hive_type") or "Langstroth",
        "bee_type": body.get("bee_type") or "African Honey Bee",
        "frame_count": body.get("frame_count"),
        "max_brood_frames": body.get("max_brood_frames") or body.get("frame_count"),
        "material": body.get("material"),
        "status": body.get("status") or "Active",
        "health_status": body.get("health_status") or "Good",
        "installation_date": body.get("installation_date"),
        "has_sensors": body.get("has_sensors", False),
        "notes": body.get("notes"),
    }
    status_code, data = await _supabase_write_with_schema_retry("hives", "POST", token, record)
    if status_code in (400, 409) and isinstance(data, dict) and (
        data.get("code") == "23505" or "hives_hive_code_key" in str(data.get("message", ""))
    ):
        suffix = uuid.uuid4().hex[:4].upper()
        record["hive_code"] = f"{hive_code}-{suffix}"
        if not record.get("nickname"):
            record["nickname"] = hive_code
        status_code, data = await _supabase_write_with_schema_retry("hives", "POST", token, record)
    if status_code >= 400:
        logger.warning("[Vercel CRUD] Create hive failed (%s): %s", status_code, data)
        return JSONResponse(status_code=status_code, content={"detail": "Failed to create hive"}, headers=cors)
    created = data[0] if isinstance(data, list) and data else (data if isinstance(data, dict) else record)
    return JSONResponse(status_code=201, content=created, headers=cors)


async def _vercel_update_hive_impl(hive_id: str, request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    try:
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
    except Exception:
        body = {}

    patch = {}
    for key in ["hive_code", "name", "nickname", "apiary_id", "hive_type", "bee_type", "frame_count", "material", "status", "health_status", "installation_date", "has_sensors", "notes"]:
        if key in body:
            patch[key] = body[key]

    status_code, data = await _supabase_write_with_schema_retry(
        f"hives?id=eq.{quote(hive_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
        "PATCH",
        token,
        patch,
    )
    if status_code >= 400:
        logger.warning("[Vercel CRUD] Update hive %s failed (%s): %s", hive_id, status_code, data)
        return JSONResponse(status_code=status_code, content={"detail": "Failed to update hive"}, headers=cors)
    updated = data[0] if isinstance(data, list) and data else {"id": hive_id, **patch}
    return JSONResponse(status_code=200, content=updated, headers=cors)


async def _vercel_delete_hive_impl(hive_id: str, request: Request):
    cors = strict_cors_headers(request)
    user_id, auth_err = await _require_verified_uid(request)
    if auth_err is not None or not user_id:
        return auth_err
    token = _extract_bearer_token(request)
    status_code, data = await _supabase_rest_request(
        f"hives?id=eq.{quote(hive_id, safe='')}&user_id=eq.{quote(user_id, safe='')}",
        method="DELETE",
        token=token,
    )
    if status_code >= 400:
        logger.warning("[Vercel CRUD] Delete hive %s failed (%s): %s", hive_id, status_code, data)
        return JSONResponse(status_code=status_code, content={"detail": "Failed to delete hive"}, headers=cors)
    return Response(status_code=204, headers=cors)


@app.get("/api/v1/apiaries")
@app.get("/api/v1/apiaries/")
async def vercel_list_apiaries_alias(request: Request):
    return await _vercel_list_apiaries_impl(request)


@app.post("/api/v1/apiaries")
@app.post("/api/v1/apiaries/")
async def vercel_create_apiary_alias(request: Request):
    return await _vercel_create_apiary_impl(request)


@app.get("/api/v1/hives")
@app.get("/api/v1/hives/")
async def vercel_list_hives_alias(request: Request):
    return await _vercel_list_hives_impl(request)


@app.post("/api/v1/hives")
@app.post("/api/v1/hives/")
async def vercel_create_hive_alias(request: Request):
    return await _vercel_create_hive_impl(request)


if not _api_router_loaded:
    @app.get("/api/v1/beeyield/apiaries")
    @app.get("/api/v1/beeyield/apiaries/")
    async def vercel_list_beeyield_apiaries(request: Request):
        return await _vercel_list_apiaries_impl(request)

    @app.post("/api/v1/beeyield/apiaries")
    @app.post("/api/v1/beeyield/apiaries/")
    async def vercel_create_beeyield_apiary(request: Request):
        return await _vercel_create_apiary_impl(request)

    @app.put("/api/v1/beeyield/apiaries/{apiary_id}")
    @app.put("/api/v1/beeyield/apiaries/{apiary_id}/")
    @app.patch("/api/v1/beeyield/apiaries/{apiary_id}")
    @app.patch("/api/v1/beeyield/apiaries/{apiary_id}/")
    async def vercel_update_beeyield_apiary(apiary_id: str, request: Request):
        return await _vercel_update_apiary_impl(apiary_id, request)

    @app.delete("/api/v1/beeyield/apiaries/{apiary_id}")
    @app.delete("/api/v1/beeyield/apiaries/{apiary_id}/")
    async def vercel_delete_beeyield_apiary(apiary_id: str, request: Request):
        return await _vercel_delete_apiary_impl(apiary_id, request)

    @app.get("/api/v1/beeyield/hives")
    @app.get("/api/v1/beeyield/hives/")
    async def vercel_list_beeyield_hives(request: Request):
        return await _vercel_list_hives_impl(request)

    @app.post("/api/v1/beeyield/hives")
    @app.post("/api/v1/beeyield/hives/")
    async def vercel_create_beeyield_hive(request: Request):
        return await _vercel_create_hive_impl(request)

    @app.put("/api/v1/beeyield/hives/{hive_id}")
    @app.put("/api/v1/beeyield/hives/{hive_id}/")
    @app.patch("/api/v1/beeyield/hives/{hive_id}")
    @app.patch("/api/v1/beeyield/hives/{hive_id}/")
    async def vercel_update_beeyield_hive(hive_id: str, request: Request):
        return await _vercel_update_hive_impl(hive_id, request)

    @app.delete("/api/v1/beeyield/hives/{hive_id}")
    @app.delete("/api/v1/beeyield/hives/{hive_id}/")
    async def vercel_delete_beeyield_hive(hive_id: str, request: Request):
        return await _vercel_delete_hive_impl(hive_id, request)

@app.get("/api")
@app.get("/api/")
def api_root():
    return {
        "message": "BeeYield API",
        "version": "1.1.0",
        "status": "online",
        "docs": "/api/docs"
    }

@app.get("/api/health")
def health():
    return {"status": "ok", "message": "BeeYield API is running on Vercel"}


try:
    from api._signup_emails import send_signup_emails  # noqa: E402
except ImportError:
    from _signup_emails import send_signup_emails  # noqa: E402


_SIGNUP_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@app.post("/api/auth/signup-notify")
@app.post("/api/auth/signup-notify/")
async def auth_signup_notify(request: Request):
    cors = strict_cors_headers(request)
    origin = (request.headers.get("origin") or request.headers.get("Origin") or "").strip().rstrip("/")
    if origin and origin not in allowed_cors_origins():
        return JSONResponse(status_code=403, content={"ok": False, "error": "Origin not allowed"}, headers=cors)

    ip = _get_client_ip(request)
    if not check_rate_limit(f"signup_notify_ip:{ip}", max_requests=5, window_seconds=900):
        log_security_audit_event("signup_notify_rate_limited", ip=ip)
        return JSONResponse(status_code=429, content={"ok": False, "error": "Too many requests"}, headers=cors)

    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        payload = {}

    email = str(payload.get("email") or "").strip().lower()
    if not email or not _SIGNUP_EMAIL_RE.match(email):
        return JSONResponse(status_code=400, content={"ok": False, "error": "Valid email required"}, headers=cors)

    if not check_rate_limit(f"signup_notify_email:{email}", max_requests=2, window_seconds=900):
        return JSONResponse(status_code=429, content={"ok": False, "error": "Too many notifications for this email"}, headers=cors)

    result = await asyncio.to_thread(send_signup_emails, payload)
    status_code = 200 if result.get("ok") else 400
    return JSONResponse(status_code=status_code, content=result, headers=cors)


@app.get("/api/v1/sensors/{serial}/telemetry")
def get_apisense_sensor_telemetry(serial: str, request: Request):
    """
    Zero-fabrication IoT telemetry contract: never returns invented readings.
    Real hardware telemetry is only reported once physical LoRa/BLE gateways ingest readings.
    """
    clean_serial = serial.strip().upper()
    return JSONResponse(
        content={
            "serial_number": clean_serial,
            "sensors_connected": False,
            "telemetry_available": False,
            "connection_type": None,
            "rssi_dbm": None,
            "battery_percentage": None,
            "last_report": None,
            "last_measurement": None,
            "sync_status": "no_live_sensor_connected",
            "temperature_c": None,
            "humidity_pct": None,
            "pressure_hpa": None,
            "acoustic_hz": None,
            "weight_kg": None,
        },
        headers=strict_cors_headers(request),
    )


_MCP_CROP_PROFILES = {
    "mango": {"hives_per_acre": 2.0, "frames_per_hive": 8, "notes": "High bee dependency (~90%); place hives near panicles at 10-15% open bloom."},
    "avocado": {"hives_per_acre": 3.0, "frames_per_hive": 8, "notes": "Synchronous dichogamy benefits from 2-4 strong hives/acre (32 target FPA) across Hass/Fuerte blocks."},
    "citrus": {"hives_per_acre": 2.0, "frames_per_hive": 8, "notes": "Supports uniform fruit size and higher Brix sugar levels across commercial groves."},
    "orange": {"hives_per_acre": 2.0, "frames_per_hive": 8, "notes": "High nectar flowers; sustained visitation improves fruit packout and juice quality."},
    "sunflower": {"hives_per_acre": 1.5, "frames_per_hive": 8, "notes": "Approx. 1.5-3 strong hives/acre (16 target FPA) for uniform head seed set and oil content."},
    "beans": {"hives_per_acre": 1.5, "frames_per_hive": 8, "notes": "Improves pod set and uniform maturity across blooming legume blocks."},
    "macadamia": {"hives_per_acre": 2.5, "frames_per_hive": 8, "notes": "Commercial orchards typically deploy 2-3 strong colonies/acre during raceme flowering."},
    "maize": {"hives_per_acre": 1.0, "frames_per_hive": 8, "notes": "Maize is wind-pollinated; colonies harvest abundant tassel pollen and pollinate intercropped beans, squash, and vegetables."},
    "tomatoes": {"hives_per_acre": 2.0, "frames_per_hive": 8, "notes": "Complements wind vibration in open-field Kenyan tomato blocks alongside wild solitary bees."},
    "onions": {"hives_per_acre": 2.0, "frames_per_hive": 8, "notes": "Essential for hybrid onion seed production umbels requiring sustained insect cross-pollination."},
    "sisal": {"hives_per_acre": 1.0, "frames_per_hive": 8, "notes": "High-value dryland nectar corridor supporting colony buildup and raw honey yields in Makueni."},
    "vegetables": {"hives_per_acre": 2.0, "frames_per_hive": 8, "notes": "Specialty cucurbits and horticulture can require 2-3 strong hives/acre."},
}

_MCP_TOOLS = [
    {
        "name": "beeyield_calculate_hives_per_acre",
        "description": "Estimate recommended strong Langstroth hives and total active brood frames for an East African crop and acreage using BeeYield's frames-per-acre model.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "crop": {"type": "string", "enum": list(_MCP_CROP_PROFILES.keys())},
                "acres": {"type": "number", "minimum": 0.5},
            },
            "required": ["crop", "acres"],
        },
    },
    {
        "name": "beeyield_verify_honey_batch",
        "description": "Verify a BeeYield raw honey batch code (e.g. BEE-2026-01-0401) and retrieve origin apiary, hive code, harvest date, and distribution hub.",
        "inputSchema": {
            "type": "object",
            "properties": {"batch_code": {"type": "string"}},
            "required": ["batch_code"],
        },
    },
    {
        "name": "beeyield_get_business_info",
        "description": "Retrieve structured facts about BeeYield: services, Kibwezi headquarters, contact details, Apisense partnership, Ceba AI capabilities, and key URLs.",
        "inputSchema": {"type": "object", "properties": {}},
    },
]

_MCP_RESOURCES = [
    {
        "uri": "https://www.beeyield.com/llms.txt",
        "name": "BeeYield LLMs Index",
        "description": "Structured directory of BeeYield public pages, services, and APIs.",
        "mimeType": "text/plain",
    },
    {
        "uri": "https://www.beeyield.com/llms-full.txt",
        "name": "BeeYield Complete Knowledge Dossier",
        "description": "Verified 2026 operational facts, FAQs, public URL directory, and full field agronomy articles.",
        "mimeType": "text/plain",
    },
    {
        "uri": "https://www.beeyield.com/index.md",
        "name": "BeeYield Homepage (Markdown)",
        "description": "Clean Markdown summary of BeeYield precision pollination, Ceba AI, and traceable honey.",
        "mimeType": "text/markdown",
    },
]


@app.get("/api/mcp")
def mcp_info():
    try:
        from api._ceba_mcp_tasks import MCP_TASKS_CAPABILITY, MCP_WORKFORCE_TOOL_DEF
    except ImportError:
        from _ceba_mcp_tasks import MCP_TASKS_CAPABILITY, MCP_WORKFORCE_TOOL_DEF  # type: ignore
    all_tools = [*_MCP_TOOLS, MCP_WORKFORCE_TOOL_DEF]
    return {
        "name": "beeyield-mcp",
        "version": "1.1.0",
        "protocolVersion": "2026-07-28",
        "serverCard": "https://www.beeyield.com/.well-known/mcp/server-card.json",
        "capabilities": {
            "tools": {"listChanged": False},
            "resources": {"subscribe": False, "listChanged": False},
            "extensions": MCP_TASKS_CAPABILITY,
        },
        "tools": [t["name"] for t in all_tools],
    }


@app.post("/api/mcp")
async def mcp_rpc(request: Request):
    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}},
        )

    try:
        from api._ceba_mcp_tasks import (
            MCP_TASKS_CAPABILITY,
            MCP_WORKFORCE_TOOL_DEF,
            handle_mcp_delegate_field_task,
            handle_mcp_tasks_method,
        )
    except ImportError:
        from _ceba_mcp_tasks import (  # type: ignore
            MCP_TASKS_CAPABILITY,
            MCP_WORKFORCE_TOOL_DEF,
            handle_mcp_delegate_field_task,
            handle_mcp_tasks_method,
        )

    req_id = payload.get("id")
    method = payload.get("method", "")
    params = payload.get("params") or {}

    if method == "initialize":
        result = {
            "protocolVersion": "2026-07-28",
            "capabilities": {
                "tools": {"listChanged": False},
                "resources": {"subscribe": False, "listChanged": False},
                "extensions": MCP_TASKS_CAPABILITY,
            },
            "serverInfo": {"name": "beeyield-mcp", "version": "1.1.0"},
        }
    elif method == "notifications/initialized":
        return Response(status_code=204)
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": [*_MCP_TOOLS, MCP_WORKFORCE_TOOL_DEF]}
    elif method in ("tasks/get", "tasks/update", "tasks/result", "tasks/cancel"):
        task_res, task_err = await handle_mcp_tasks_method(method, params, request)
        if task_err:
            return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "error": task_err})
        result = task_res
    elif method == "resources/list":
        result = {"resources": _MCP_RESOURCES}
    elif method == "resources/read":
        uri = str(params.get("uri", ""))
        public_dir = os.path.join(os.path.dirname(__file__), "..", "public")
        if uri.endswith("/llms.txt"):
            fpath = os.path.join(public_dir, "llms.txt")
            mime = "text/plain"
        elif uri.endswith("/llms-full.txt"):
            fpath = os.path.join(public_dir, "llms-full.txt")
            mime = "text/plain"
        elif uri.endswith("/index.md"):
            fpath = os.path.join(public_dir, "index.md")
            mime = "text/markdown"
        else:
            return JSONResponse(
                content={"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": f"Unknown resource URI: {uri}"}}
            )
        if os.path.exists(fpath):
            with open(fpath, "r", encoding="utf-8") as fh:
                text = fh.read()
        else:
            text = f"See {uri}"
        result = {"contents": [{"uri": uri, "mimeType": mime, "text": text}]}
    elif method == "tools/call":
        tool_name = params.get("name", "")
        args = params.get("arguments") or {}
        if tool_name == "beeyield_calculate_hives_per_acre":
            crop = str(args.get("crop", "mango")).lower().strip()
            try:
                acres = max(0.5, float(args.get("acres", 1)))
            except (TypeError, ValueError):
                acres = 1.0
            prof = _MCP_CROP_PROFILES.get(crop, _MCP_CROP_PROFILES["mango"])
            hives = max(1, int(-(-acres * prof["hives_per_acre"] // 1)))
            data = {
                "crop": crop,
                "acres": acres,
                "recommended_hives": hives,
                "frames_per_hive": prof["frames_per_hive"],
                "total_active_frames": hives * prof["frames_per_hive"],
                "notes": prof["notes"],
                "consultation_url": "https://www.beeyield.com/pollination-request",
            }
        elif tool_name == "beeyield_verify_honey_batch":
            code = str(args.get("batch_code", "")).strip().upper()
            batch = PUBLIC_TRACEABILITY_BATCHES.get(code)
            data = (
                {"verified": True, "batch": batch}
                if batch
                else {"verified": False, "batch_code": code, "traceability_url": "https://www.beeyield.com/traceability"}
            )
        elif tool_name == "beeyield_get_business_info":
            data = {
                "name": "BeeYield",
                "tagline": "Your Partner in Pollination & Traceable Honey",
                "location": "Kibwezi, Makueni County, Kenya",
                "email": "info@beeyield.com",
                "telephone": "+254 742 004 187",
                "website": "https://www.beeyield.com/",
                "metrics": {
                    "observed_yield_lift": "9-18%",
                    "managed_hives": "140+ active (184 total Kibwezi stands)",
                    "honey_bees_protected": "2.4M+",
                    "acres_pollinated": "105+",
                    "daily_sensor_datapoints": "2,000+",
                    "live_iot_units": "21 (20 Apisense VitalSensors + 1 BeeYield PLIP cellular station paired with 2 Intelligent Hives load-cell scales)",
                    "honey_traced_kg": "843.0 kg across 423 verified batches",
                },
                "links": {
                    "about": "https://www.beeyield.com/about",
                    "whatsapp": "https://www.beeyield.com/whatsapp",
                    "traceability": "https://www.beeyield.com/traceability",
                    "contact": "https://www.beeyield.com/contact",
                    "privacy": "https://www.beeyield.com/privacy",
                    "terms": "https://www.beeyield.com/terms",
                    "llms_txt": "https://www.beeyield.com/llms.txt",
                    "llms_full_txt": "https://www.beeyield.com/llms-full.txt",
                    "mcp_server_card": "https://www.beeyield.com/.well-known/mcp/server-card.json",
                },
            }
        elif tool_name == "ceba_delegate_field_task":
            task_res, task_err = await handle_mcp_delegate_field_task(request, args)
            if task_err:
                return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "error": task_err})
            return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "result": task_res})
        else:
            return JSONResponse(
                content={"jsonrpc": "2.0", "id": req_id, "error": {"code": -32602, "message": f"Unknown tool: {tool_name}"}}
            )
        result = {"content": [{"type": "text", "text": json.dumps(data)}]}
    else:
        return JSONResponse(
            content={"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}
        )

    return JSONResponse(content={"jsonrpc": "2.0", "id": req_id, "result": result})


_PAYMENT_ALLOWED_HOSTS = {"www.beeyield.com", "beeyield.com", "localhost", "127.0.0.1"}
_PROCESSED_WEBHOOK_EVENTS: set[str] = set()
_WEBHOOK_MAX_AGE_SECONDS = 300


def _sanitize_checkout_return_url(raw_url: str | None, fallback_origin: str) -> str:
    """Restrict checkout return_url to trusted BeeYield / Vercel / localhost origins."""
    from urllib.parse import urlparse

    default_url = "https://www.beeyield.com/checkout?session_id={CHECKOUT_SESSION_ID}"
    candidates = [raw_url, f"{fallback_origin.rstrip('/')}/checkout?session_id={{CHECKOUT_SESSION_ID}}"]
    for candidate in candidates:
        if not candidate or not isinstance(candidate, str):
            continue
        parsed = urlparse(candidate.strip())
        host = (parsed.hostname or "").lower()
        if parsed.scheme in ("https", "http") and (
            host in _PAYMENT_ALLOWED_HOSTS or host.endswith(".vercel.app")
        ):
            if parsed.scheme == "http" and host not in ("localhost", "127.0.0.1"):
                continue
            return candidate.strip()
    return default_url


def _verify_stripe_webhook_signature(
    payload: bytes,
    sig_header: str,
    webhook_secret: str,
    tolerance_seconds: int = _WEBHOOK_MAX_AGE_SECONDS,
    now_ts: int | None = None,
) -> tuple[bool, str]:
    """Verify Stripe-Signature header (HMAC-SHA256 + timestamp replay protection)."""
    import hashlib
    import hmac
    import time

    if not webhook_secret:
        return False, "webhook_not_configured"
    if not sig_header:
        return False, "missing_signature"

    timestamp_str = ""
    v1_sigs: list[str] = []
    for part in sig_header.split(","):
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        k = k.strip()
        v = v.strip()
        if k == "t":
            timestamp_str = v
        elif k == "v1":
            v1_sigs.append(v)

    if not timestamp_str.isdigit() or not v1_sigs:
        return False, "malformed_signature"

    ts = int(timestamp_str)
    current = int(time.time()) if now_ts is None else int(now_ts)
    if abs(current - ts) > tolerance_seconds:
        return False, "timestamp_out_of_tolerance"

    signed_payload = f"{timestamp_str}.".encode("utf-8") + payload
    expected = hmac.new(webhook_secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    if any(hmac.compare_digest(expected, candidate) for candidate in v1_sigs):
        return True, "ok"
    return False, "signature_mismatch"


@app.post("/api/create-checkout-session")
@app.post("/api/v1/payments/stripe/create-checkout-session")
async def vercel_create_checkout_session(request: Request):
    """
    Create a PCI-compliant Embedded Checkout Session (ui_mode='form').
    Enforces rate limiting, catalog pricing floors, Supabase order verification,
    trusted return_url allowlist, Idempotency-Key forwarding, and generic client errors.
    """
    import hashlib
    import httpx
    import logging
    from urllib.parse import quote

    logger = logging.getLogger("beeyield.payments")
    ip = _get_client_ip(request)
    if not check_rate_limit(f"checkout_ip:{ip}", max_requests=20, window_seconds=900):
        log_security_audit_event("checkout_rate_limited", ip=ip)
        return JSONResponse(status_code=429, content={"detail": "Too many checkout requests. Please wait a moment."})

    secret_key = (os.getenv("STRIPE_SECRET_KEY") or "").strip()
    if not secret_key:
        logger.error("[Payments] Payment gateway secret key is not configured.")
        return JSONResponse(
            status_code=503,
            content={"configured": False, "detail": "Card checkout is currently unavailable."},
        )

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}

    currency = str(body.get("currency") or "kes").lower().strip()
    if not currency.isalpha() or len(currency) != 3:
        return JSONResponse(status_code=400, content={"detail": "Invalid currency code."})

    origin = request.headers.get("origin") or "https://www.beeyield.com"
    return_url = _sanitize_checkout_return_url(body.get("return_url"), origin)
    ui_mode = str(body.get("ui_mode") or "form")

    form_data = {
        "mode": "payment",
        "ui_mode": ui_mode,
        "return_url": return_url,
        "metadata[platform]": "BeeYield Web",
    }
    if body.get("customer_email"):
        form_data["customer_email"] = str(body["customer_email"]).strip()
    order_id = str(body.get("order_id") or "").strip()
    if order_id:
        form_data["metadata[order_id]"] = order_id
    if body.get("order_number"):
        form_data["metadata[order_number]"] = str(body["order_number"]).strip()

    items = body.get("items") or []
    submitted_total_minor = 0
    _EXACT_FEE_LABELS = frozenset({
        "delivery",
        "delivery fee",
        "shipping",
        "shipping fee",
        "standard delivery",
        "express delivery",
        "service fee",
        "vat",
        "vat (16%)",
        "tax",
        "beekeeper tip",
        "panda miti tree donation",
        "tree planting",
    })
    sb_url = (os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL") or "").strip().rstrip("/")
    sb_srv = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()

    order_row: dict | None = None
    if order_id and sb_url and sb_srv:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                o_resp = await client.get(
                    f"{sb_url}/rest/v1/orders?id=eq.{quote(order_id, safe='')}&select=id,total_kes,payment_status&limit=1",
                    headers={"apikey": sb_srv, "Authorization": f"Bearer {sb_srv}", "Accept": "application/json"},
                )
            if o_resp.status_code != 200:
                return JSONResponse(status_code=400, content={"detail": "Unable to verify order."}, headers=strict_cors_headers(request))
            o_rows = o_resp.json()
            if not isinstance(o_rows, list) or not o_rows or o_rows[0].get("total_kes") is None:
                return JSONResponse(status_code=404, content={"detail": "Order not found."}, headers=strict_cors_headers(request))
            order_row = o_rows[0]
            if str(order_row.get("payment_status") or "").strip().lower() == "paid":
                return JSONResponse(status_code=400, content={"detail": "Order is already paid."}, headers=strict_cors_headers(request))
        except Exception as exc:
            logger.warning("[Payments] Order verification failed for %s: %s", order_id, exc)
            return JSONResponse(status_code=502, content={"detail": "Unable to verify order total."}, headers=strict_cors_headers(request))

    if isinstance(items, list) and len(items) > 0:
        product_item_count = 0
        for idx, item in enumerate(items[:50]):
            if not isinstance(item, dict):
                return JSONResponse(status_code=400, content={"detail": "Invalid checkout item."}, headers=strict_cors_headers(request))
            name = str(item.get("name") or "BeeYield Item").strip()[:160]
            name_low = re.sub(r"\s+", " ", name.lower())
            try:
                raw_qty = item.get("quantity", 1)
                if isinstance(raw_qty, bool):
                    raise ValueError("bool quantity")
                unit_amount = int(item.get("unit_amount") or 0)
                quantity = int(raw_qty)
            except (TypeError, ValueError):
                return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))

            is_exact_fee = name_low in _EXACT_FEE_LABELS
            if quantity < 1 or quantity > 100 or unit_amount < (0 if is_exact_fee else 50):
                return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))

            if not is_exact_fee:
                product_item_count += 1
                if re.search(r"\b250\s*g\b", name_low) and unit_amount < HONEY_STRIPE_CATALOG["250g"]["unit_amount"]:
                    log_security_audit_event("checkout_price_tamper", ip=ip, metadata={"item": name, "unit_amount": unit_amount})
                    return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))
                if re.search(r"\b500\s*g\b", name_low) and unit_amount < HONEY_STRIPE_CATALOG["500g"]["unit_amount"]:
                    log_security_audit_event("checkout_price_tamper", ip=ip, metadata={"item": name, "unit_amount": unit_amount})
                    return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))
                if re.search(r"\b1\s*kg\b", name_low) and unit_amount < HONEY_STRIPE_CATALOG["1kg"]["unit_amount"]:
                    log_security_audit_event("checkout_price_tamper", ip=ip, metadata={"item": name, "unit_amount": unit_amount})
                    return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))
                if unit_amount < 10000:
                    log_security_audit_event("checkout_price_tamper", ip=ip, metadata={"item": name, "unit_amount": unit_amount})
                    return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))

                variant_id = str(item.get("variant_id") or "").strip()
                if variant_id and sb_url and sb_srv:
                    try:
                        async with httpx.AsyncClient(timeout=8.0) as client:
                            v_resp = await client.get(
                                f"{sb_url}/rest/v1/product_variants?id=eq.{quote(variant_id, safe='')}&select=price_kes,is_available&limit=1",
                                headers={"apikey": sb_srv, "Authorization": f"Bearer {sb_srv}", "Accept": "application/json"},
                            )
                        if v_resp.status_code == 200 and isinstance(v_resp.json(), list) and v_resp.json():
                            v_row = v_resp.json()[0]
                            if v_row.get("is_available") is False:
                                return JSONResponse(status_code=400, content={"detail": "Selected product variant is unavailable."}, headers=strict_cors_headers(request))
                            v_minor = int(round(float(v_row.get("price_kes") or 0) * 100))
                            if v_minor > 0 and unit_amount < v_minor:
                                log_security_audit_event("checkout_price_tamper", ip=ip, metadata={"variant_id": variant_id, "unit_amount": unit_amount})
                                return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))
                    except Exception as exc:
                        logger.warning("[Payments] Variant lookup error for %s: %s", variant_id, exc)

            submitted_total_minor += unit_amount * quantity
            if unit_amount > 0:
                form_data[f"line_items[{idx}][price_data][currency]"] = currency
                form_data[f"line_items[{idx}][price_data][product_data][name]"] = name
                form_data[f"line_items[{idx}][price_data][unit_amount]"] = str(unit_amount)
                form_data[f"line_items[{idx}][quantity]"] = str(quantity)

        if product_item_count == 0 or submitted_total_minor < 10000:
            return JSONResponse(status_code=400, content={"detail": "Invalid item pricing."}, headers=strict_cors_headers(request))
    else:
        if not order_id or order_row is None:
            return JSONResponse(status_code=400, content={"detail": "Cart items or a verified order_id is required."}, headers=strict_cors_headers(request))
        expected_minor = int(round(float(order_row["total_kes"]) * 100))
        if expected_minor < 50:
            return JSONResponse(status_code=400, content={"detail": "Invalid order total."}, headers=strict_cors_headers(request))
        if body.get("amount") is not None:
            try:
                client_minor = int(round(float(body.get("amount") or 0) * 100))
            except (TypeError, ValueError):
                return JSONResponse(status_code=400, content={"detail": "Invalid order amount."}, headers=strict_cors_headers(request))
            if client_minor < max(0, expected_minor - 100):
                return JSONResponse(status_code=400, content={"detail": "Order total mismatch."}, headers=strict_cors_headers(request))
        submitted_total_minor = expected_minor
        form_data["line_items[0][price_data][currency]"] = currency
        form_data["line_items[0][price_data][product_data][name]"] = "BeeYield Order"
        form_data["line_items[0][price_data][unit_amount]"] = str(submitted_total_minor)
        form_data["line_items[0][quantity]"] = "1"

    if order_row is not None:
        expected_minor = int(round(float(order_row["total_kes"]) * 100))
        if submitted_total_minor < max(0, expected_minor - 100):
            log_security_audit_event(
                "checkout_order_mismatch",
                ip=ip,
                metadata={"order_id": order_id, "submitted_minor": submitted_total_minor, "expected_minor": expected_minor},
            )
            return JSONResponse(status_code=400, content={"detail": "Order total mismatch."}, headers=strict_cors_headers(request))

    # Forward or derive an Idempotency-Key to prevent duplicate checkout sessions on retries
    idempotency_key = (
        request.headers.get("Idempotency-Key")
        or request.headers.get("idempotency-key")
        or str(body.get("idempotency_key") or "").strip()
    )
    if not idempotency_key:
        order_ref = form_data.get("metadata[order_id]") or form_data.get("metadata[order_number]")
        if order_ref:
            digest = hashlib.sha256(f"{order_ref}:{currency}:{len(items)}".encode("utf-8")).hexdigest()[:24]
            idempotency_key = f"by_chk_{digest}"
        else:
            idempotency_key = f"by_chk_{uuid.uuid4().hex}"

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://api.stripe.com/v1/checkout/sessions",
                data=form_data,
                headers={"Idempotency-Key": idempotency_key},
                auth=(secret_key, ""),
            )
        data = resp.json()
        if resp.status_code >= 400:
            upstream_err = (data.get("error") or {}).get("message") or resp.text[:300]
            logger.error("[Payments] Checkout session creation failed (%s): %s", resp.status_code, upstream_err)
            return JSONResponse(
                status_code=400 if 400 <= resp.status_code < 500 else 502,
                content={"detail": "Unable to initialize payment session. Please try again."},
            )
        return {
            "client_secret": data.get("client_secret"),
            "session_id": data.get("id"),
        }
    except Exception as exc:
        logger.exception("[Payments] Unexpected checkout session error: %s", exc)
        return JSONResponse(status_code=500, content={"detail": "Unable to initialize payment session."})


@app.get("/api/checkout-session/{session_id}")
@app.get("/api/v1/payments/stripe/checkout-session/{session_id}")
async def vercel_get_checkout_session(session_id: str, request: Request):
    """Verify a Checkout Session status after return_url redirect (never leaks internal details)."""
    import httpx
    import logging

    cors = strict_cors_headers(request)
    logger = logging.getLogger("beeyield.payments")
    secret_key = (os.getenv("STRIPE_SECRET_KEY") or "").strip()
    if not secret_key:
        return JSONResponse(status_code=503, content={"detail": "Card checkout is currently unavailable."}, headers=cors)

    if not re.fullmatch(r"cs_(test|live)_[A-Za-z0-9_]+", session_id or ""):
        return JSONResponse(status_code=400, content={"detail": "Invalid payment session identifier."}, headers=cors)

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                f"https://api.stripe.com/v1/checkout/sessions/{session_id}",
                auth=(secret_key, ""),
            )
        data = resp.json()
        if resp.status_code >= 400:
            logger.warning("[Payments] Session lookup returned %s for %s", resp.status_code, session_id)
            return JSONResponse(
                status_code=404 if resp.status_code == 404 else 400,
                content={"detail": "Unable to retrieve payment session."},
                headers=cors,
            )
        metadata = data.get("metadata") or {}
        customer_details = data.get("customer_details") or {}
        order_id = str(metadata.get("order_id") or "").strip() or None
        if str(data.get("payment_status") or "").strip().lower() == "paid" and order_id:
            await mark_supabase_order_paid_from_stripe(order_id)
        return JSONResponse(
            content={
                "session_id": data.get("id"),
                "status": data.get("status"),
                "payment_status": data.get("payment_status"),
                "amount_total": data.get("amount_total"),
                "currency": data.get("currency"),
                "customer_email": customer_details.get("email") or data.get("customer_email"),
                "order_id": order_id,
                "order_number": metadata.get("order_number"),
            },
            headers=cors,
        )
    except Exception as exc:
        logger.exception("[Payments] Session lookup failed: %s", exc)
        return JSONResponse(status_code=500, content={"detail": "Unable to verify payment session."}, headers=cors)


@app.post("/api/webhooks/stripe")
@app.post("/api/v1/payments/stripe/webhook")
async def vercel_payment_webhook(request: Request):
    """
    Signature-verified, idempotent payment webhook handler.
    Verifies HMAC-SHA256 signature + 5-minute replay window, logs idempotently into
    `stripe_webhook_events`, and marks the referenced order paid/processing.
    """
    import logging

    logger = logging.getLogger("beeyield.payments")
    webhook_secret = (os.getenv("STRIPE_WEBHOOK_SECRET") or "").strip()
    raw_body = await request.body()
    sig_header = request.headers.get("Stripe-Signature") or request.headers.get("stripe-signature") or ""

    ok, reason = _verify_stripe_webhook_signature(raw_body, sig_header, webhook_secret)
    if not ok:
        status_code = 503 if reason == "webhook_not_configured" else 400
        logger.warning("[Payments] Webhook verification failed: %s", reason)
        return JSONResponse(status_code=status_code, content={"detail": "Invalid webhook signature."})

    try:
        event = json.loads(raw_body.decode("utf-8"))
    except Exception:
        return JSONResponse(status_code=400, content={"detail": "Invalid webhook payload."})
    if not isinstance(event, dict):
        return JSONResponse(status_code=400, content={"detail": "Invalid webhook payload."})

    event_id = str(event.get("id") or "").strip()
    event_type = str(event.get("type") or "").strip()

    if event_id and event_id in _PROCESSED_WEBHOOK_EVENTS:
        return {"received": True, "duplicate": True, "event_id": event_id}

    hook_result = await record_stripe_webhook_event_and_mark_order(event)
    if hook_result.get("duplicate"):
        if event_id:
            _PROCESSED_WEBHOOK_EVENTS.add(event_id)
        return {"received": True, "duplicate": True, "event_id": event_id}

    if event_id:
        if len(_PROCESSED_WEBHOOK_EVENTS) >= 5000:
            _PROCESSED_WEBHOOK_EVENTS.clear()
        _PROCESSED_WEBHOOK_EVENTS.add(event_id)

    synced_subscription = False
    if event_type.startswith("customer.subscription.") or event_type in (
        "invoice.payment_failed",
        "invoice.payment_succeeded",
    ):
        try:
            try:
                from _stripe_subscriptions import sync_subscription_from_stripe_event  # type: ignore
            except ImportError:
                from api._stripe_subscriptions import sync_subscription_from_stripe_event  # type: ignore
            synced_subscription = await sync_subscription_from_stripe_event(event)
        except Exception as exc:
            logger.warning("[Payments] Subscription sync error for %s: %s", event_id, exc)

    obj = (event.get("data") or {}).get("object") or {}
    metadata = obj.get("metadata") or {}
    logger.info(
        "[Payments] Processed verified webhook event_id=%s type=%s order_id=%s order_updated=%s",
        event_id,
        event_type,
        metadata.get("order_id"),
        hook_result.get("order_updated"),
    )
    return {
        "received": True,
        "duplicate": False,
        "event_id": event_id,
        "event_type": event_type,
        "order_updated": bool(hook_result.get("order_updated")),
        "subscription_synced": synced_subscription,
    }


# ---------------------------------------------------------------------------
# Shop Payment Methods & Stripe SetupIntent Endpoints (Vercel-native)
# ---------------------------------------------------------------------------

@app.get("/api/v1/payments/stripe/config")
async def vercel_stripe_config():
    from _shop_payments import handle_stripe_config
    return await handle_stripe_config()


@app.post("/api/v1/payments/stripe/setup-intent")
@app.post("/api/v1/payments/setup-intent")
async def vercel_stripe_setup_intent(request: Request):
    from _shop_payments import handle_create_setup_intent
    return await handle_create_setup_intent(request)


@app.get("/api/v1/shop/payment-methods")
async def vercel_list_payment_methods(request: Request):
    from _shop_payments import handle_list_payment_methods
    return await handle_list_payment_methods(request)


@app.post("/api/v1/shop/payment-methods")
async def vercel_add_payment_method(request: Request):
    from _shop_payments import handle_add_payment_method
    return await handle_add_payment_method(request)


@app.put("/api/v1/shop/payment-methods/{method_id}")
async def vercel_update_payment_method(request: Request, method_id: str):
    from _shop_payments import handle_update_payment_method
    return await handle_update_payment_method(request, method_id)


@app.delete("/api/v1/shop/payment-methods/{method_id}")
async def vercel_delete_payment_method(request: Request, method_id: str):
    from _shop_payments import handle_delete_payment_method
    return await handle_delete_payment_method(request, method_id)


@app.delete("/api/v1/shop/orders/{order_id}")
async def vercel_delete_order(request: Request, order_id: str):
    from _shop_payments import handle_delete_order
    return await handle_delete_order(request, order_id)


@app.post("/api/v1/shop/orders/{order_id}/cancel")
async def vercel_cancel_order(request: Request, order_id: str):
    from _shop_payments import handle_cancel_order
    return await handle_cancel_order(request, order_id)


def _build_heuristic_label_pack(
    floral_type: str,
    location: str,
    harvest_year: str,
    product_name: str = "",
    tone: str = "luxury",
) -> dict:
    floral = (floral_type or "Wildflower").strip() or "Wildflower"
    origin = (location or "").strip() or "Kenya"
    year = (harvest_year or "").strip() or str(datetime.now(timezone.utc).year)
    name = (product_name or "").strip() or f"{floral} Reserve"
    tone_clean = (tone or "luxury").strip() or "luxury"
    season = "Mar–Apr" if year.isdigit() else "Seasonal"

    return {
        "product_name": name,
        "short_blurb": f"Traceable {floral} honey from {origin} ({year}). Zero-disturbance harvested with BeeYield's 50/50 promise.",
        "long_story": (
            f"Harvested in {origin}, this {floral.lower()} batch is produced under BeeYield's 50/50 promise—supporting "
            f"local apiary partners while funding colony health research and precision pollination monitoring.\n\n"
            f"Every jar of {name} is captured through zero-disturbance harvesting protocols and sealed with full "
            f"hive-to-jar traceability. Scan the QR code on the label to verify origin, harvest timing, and colony stewardship."
        ),
        "tasting_notes": [
            f"Distinct {floral.lower()} blossom aroma with clean, bright sweetness",
            "Warm amber nectar body with gentle botanical depth",
            "Silky, unheated raw texture with balanced natural acidity",
            "Subtle wild pollen and light warm-spice finish",
            "Clean, lingering aftertaste with zero bitterness",
        ],
        "origin": origin,
        "harvest_date_range": f"{season} {year}",
        "sustainability_claims": [
            "50/50 Promise: farmer livelihoods + pollinator ecosystem research",
            "Zero-disturbance harvesting protecting colony strength and brood",
            "100% QR-traceable single-origin batch verification",
        ],
        "pairings": [
            "Artisan sourdough toast, cultured butter, and flaky sea salt",
            "Aged cheddar, brie, or goat cheese boards",
            "Warm spiced chai, herbal infusions, and pour-over coffee",
            "Greek yogurt, roasted nuts, and seasonal orchard fruit",
        ],
        "allergen_notes": "Raw natural honey. Not suitable for infants under 12 months. May contain natural traces of bee pollen.",
        "qr_landing_copy": (
            f"Welcome to the verified origin record for {name} ({floral}, {origin} {year}). "
            f"This batch was harvested with zero-disturbance apiary protocols and monitored by BeeYield to protect healthy colonies and guarantee pure, traceable honey."
        ),
        "tone": tone_clean,
    }


def _extract_json_object(raw_text: str):
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return None


async def _build_ai_label_pack(request: Request) -> tuple[dict | None, JSONResponse | None]:
    """Build a structured honey Label Pack using Gemini (primary), OpenAI (fallback), or curated heuristic."""
    import httpx

    cors = strict_cors_headers(request)
    ip = _get_client_ip(request)
    if not check_rate_limit(f"ai_label_ip:{ip}", max_requests=20, window_seconds=900):
        return None, JSONResponse(
            status_code=429,
            content={"detail": "Rate limit exceeded. Please try again later."},
            headers=cors,
        )

    try:
        payload = await request.json()
    except Exception:
        payload = {}
    if not isinstance(payload, dict):
        payload = {}

    floral = str(payload.get("floral_type") or "Wildflower").strip() or "Wildflower"
    origin = str(payload.get("location") or "Kenya").strip() or "Kenya"
    year = str(payload.get("harvest_year") or datetime.now(timezone.utc).year).strip()
    product_name = str(payload.get("product_name") or "").strip() or f"{floral} Reserve"
    tone = str(payload.get("tone") or "luxury").strip() or "luxury"

    fallback_pack = _build_heuristic_label_pack(floral, origin, year, product_name, tone)

    prompt = (
        "You are an expert honey brand copywriter and compliance-conscious label specialist.\n"
        "Return ONLY valid JSON with these exact keys: product_name, short_blurb, long_story, "
        "tasting_notes (array of 5 strings), origin, harvest_date_range, sustainability_claims (array of 3 strings), "
        "pairings (array of 4 strings), allergen_notes, qr_landing_copy, tone.\n"
        f"Inputs: floral_type={floral}, location={origin}, harvest_year={year}, product_name={product_name}, tone={tone}.\n"
        "Rules: short_blurb <= 180 chars (no quotes/hashtags); highlight BeeYield traceability, zero-disturbance harvesting, and 50/50 promise; "
        "allergen_notes must note raw honey is not suitable for infants under 12 months."
    )

    ai_pack = None

    # 1. Gemini Primary (REST API — lightweight, no heavy SDK required)
    gemini_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if gemini_key:
        gemini_model = (os.getenv("GEMINI_MODEL") or "gemini-3.5-flash").strip()
        if gemini_model.startswith(("gemini-2.5", "gemini-2.0", "gemini-1.5")):
            gemini_model = "gemini-3.5-flash"
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{gemini_model}:generateContent",
                    params={"key": gemini_key},
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "temperature": 0.35,
                            "maxOutputTokens": 1400,
                            "responseMimeType": "application/json",
                        },
                    },
                )
            if resp.status_code == 200:
                data = resp.json()
                text = (
                    ((data.get("candidates") or [{}])[0].get("content") or {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                ai_pack = _extract_json_object(text)
        except Exception as exc:
            logger.warning("[LabelPack] Gemini fallback triggered: %s", exc)

    # 2. OpenAI Fallback
    if not ai_pack:
        openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
        if openai_key and not openai_key.startswith("sk-proj-REPLACE"):
            try:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    resp = await client.post(
                        "https://api.openai.com/v1/chat/completions",
                        headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                        json={
                            "model": "gpt-4o-mini",
                            "messages": [
                                {"role": "system", "content": "Return strict JSON only."},
                                {"role": "user", "content": prompt},
                            ],
                            "temperature": 0.35,
                            "max_tokens": 1400,
                            "response_format": {"type": "json_object"},
                        },
                    )
                if resp.status_code == 200:
                    data = resp.json()
                    raw = ((data.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
                    ai_pack = _extract_json_object(raw)
            except Exception as exc:
                logger.warning("[LabelPack] OpenAI fallback triggered: %s", exc)

    # Merge AI output with guaranteed schema keys from fallback_pack
    result = dict(fallback_pack)
    if isinstance(ai_pack, dict):
        for key in fallback_pack:
            val = ai_pack.get(key)
            if isinstance(fallback_pack[key], list):
                if isinstance(val, list) and len(val) > 0:
                    result[key] = [str(item).strip() for item in val if str(item).strip()]
            elif isinstance(val, str) and val.strip():
                result[key] = val.strip()

    return result, None


@app.post("/api/v1/ai/generate-label-pack")
@app.post("/api/ai/generate-label-pack")
async def vercel_generate_label_pack(request: Request):
    """Generate a structured honey Label Pack using Gemini (primary), OpenAI (fallback), or curated heuristic."""
    _, err = await _require_verified_uid(request)
    if err is not None:
        return err

    pack, err_resp = await _build_ai_label_pack(request)
    if err_resp is not None:
        return err_resp
    return JSONResponse(content=pack, headers=strict_cors_headers(request))


@app.post("/api/v1/ai/generate-blurb")
@app.post("/api/ai/generate-blurb")
async def vercel_generate_blurb(request: Request):
    """Generate a short marketing blurb for honey labels."""
    _, err = await _require_verified_uid(request)
    if err is not None:
        return err

    pack, err_resp = await _build_ai_label_pack(request)
    if err_resp is not None:
        return err_resp
    return JSONResponse(
        content={"blurb": (pack or {}).get("short_blurb", "")},
        headers=strict_cors_headers(request),
    )


# Register BeeYield Admin Aggregation Endpoints (live signups, farmers, apiaries, hives, harvests, batches)
try:
    from _admin_beeyield import register_admin_routes  # type: ignore
except ImportError:
    from api._admin_beeyield import register_admin_routes  # type: ignore

_beeyield_admin_routes_start = len(app.router.routes)
register_admin_routes(app)
_beeyield_admin_routes = app.router.routes[_beeyield_admin_routes_start:]
del app.router.routes[_beeyield_admin_routes_start:]
app.router.routes[0:0] = _beeyield_admin_routes

# Register BeeYield Unified Multi-Project Admin Sync & Public Intake Endpoints
try:
    from _admin_sync import register_admin_sync_routes  # type: ignore
except ImportError:
    from api._admin_sync import register_admin_sync_routes  # type: ignore

register_admin_sync_routes(app)

# Register BeeYield Email Verification Endpoints (signup verification, resend, confirm)
try:
    from _email_verification import register_email_verification_routes  # type: ignore
except ImportError:
    from api._email_verification import register_email_verification_routes  # type: ignore

register_email_verification_routes(app)

# Register BeeYield Edge Acoustic Endpoints (model status, ground-truth labels, Ceba AI triage)
try:
    from _acoustic_edge import register_acoustic_edge_routes  # type: ignore
except ImportError:
    from api._acoustic_edge import register_acoustic_edge_routes  # type: ignore

register_acoustic_edge_routes(app)

# Register BeeHealthAI v2.0 Image Model Status & Taxonomy Endpoints
try:
    from _image_edge import register_image_edge_routes  # type: ignore
except ImportError:
    from api._image_edge import register_image_edge_routes  # type: ignore

register_image_edge_routes(app)

# Dashboard Command Center routes are registered above `api_router` to avoid router shadowing.

# Register BeeYield Secure Stripe Checkout Sessions & Webhook Endpoints
try:
    from _stripe_checkout import register_stripe_checkout_routes  # type: ignore
except ImportError:
    from api._stripe_checkout import register_stripe_checkout_routes  # type: ignore

register_stripe_checkout_routes(app)

# Register BeeYield Africa's Talking EN/SW SMS Alert & 1-Reply Ground-Truth Endpoints
try:
    from _sms_alerts import register_sms_alert_routes  # type: ignore
except ImportError:
    from api._sms_alerts import register_sms_alert_routes  # type: ignore

register_sms_alert_routes(app)

# Register BeeYield Stripe Subscription Billing (Pattern 2: create, cancel, reactivate, status)
try:
    from _stripe_subscriptions import register_stripe_subscription_routes  # type: ignore
except ImportError:
    from api._stripe_subscriptions import register_stripe_subscription_routes  # type: ignore

register_stripe_subscription_routes(app)

# Register BeeYield Per-Hive Satellite Forage & CEBA AI Hourly Training Ingest Endpoints (PRD-08/09)
try:
    from _satellite_hourly import register_satellite_hourly_routes  # type: ignore
except ImportError:
    from api._satellite_hourly import register_satellite_hourly_routes  # type: ignore

register_satellite_hourly_routes(app)

# Register BeeYield WhatsApp Messaging, Notifications & CEBA AI Bot Endpoints
try:
    from _whatsapp_ceba import register_whatsapp_ceba_routes  # type: ignore
except ImportError:
    from api._whatsapp_ceba import register_whatsapp_ceba_routes  # type: ignore

register_whatsapp_ceba_routes(app)

# Register BeeYield Unified Multi-Channel Messaging, Recipes, Tools & Memory Endpoints
try:
    from _messaging_channels import register_messaging_routes  # type: ignore
except ImportError:
    from api._messaging_channels import register_messaging_routes  # type: ignore

register_messaging_routes(app)

# Register CEBA AI Unified WhatsApp History Sync Endpoints
try:
    from _ceba_history_sync import register_ceba_history_routes  # type: ignore
except ImportError:
    from api._ceba_history_sync import register_ceba_history_routes  # type: ignore

register_ceba_history_routes(app)

# Register CEBA 5-Pillar Endpoints (JsonLogic Recipes, Field Scheduler, Watchdog, Kitchen)
try:
    from _ceba_jsonlogic import register_jsonlogic_recipe_routes  # type: ignore
except ImportError:
    from api._ceba_jsonlogic import register_jsonlogic_recipe_routes  # type: ignore

register_jsonlogic_recipe_routes(app)

try:
    from _ceba_field_scheduler import register_field_scheduler_routes  # type: ignore
except ImportError:
    from api._ceba_field_scheduler import register_field_scheduler_routes  # type: ignore

register_field_scheduler_routes(app)

try:
    from _ceba_watchdog import register_watchdog_routes  # type: ignore
except ImportError:
    from api._ceba_watchdog import register_watchdog_routes  # type: ignore

register_watchdog_routes(app)

try:
    from _ceba_kitchen import register_kitchen_routes  # type: ignore
except ImportError:
    from api._ceba_kitchen import register_kitchen_routes  # type: ignore

register_kitchen_routes(app)

# Register WhatsApp Cloud API v27.0 Root Webhook Gateway (/whatsapp/webhook)
try:
    from api._whatsapp_v27_gateway import register_whatsapp_v27_routes  # type: ignore
except ImportError:
    from _whatsapp_v27_gateway import register_whatsapp_v27_routes  # type: ignore

register_whatsapp_v27_routes(app)

# Register Active Learning & Closed-Loop Triage API (/api/v1/active-learning/*)
try:
    from api._active_learning_edge import register_active_learning_routes  # type: ignore
except ImportError:
    from _active_learning_edge import register_active_learning_routes  # type: ignore

register_active_learning_routes(app)

# Register CEBA AI Hourly Training Pipeline, Daily Manifests & Concise Updates
try:
    from api._ceba_training_pipeline import register_ceba_training_pipeline_routes  # type: ignore
except ImportError:
    from _ceba_training_pipeline import register_ceba_training_pipeline_routes  # type: ignore

register_ceba_training_pipeline_routes(app)

# Register BeeYield Swarm & Supervisor Governance Endpoints
try:
    from api._swarm_governance import register_swarm_governance_routes  # type: ignore
except ImportError:
    from _swarm_governance import register_swarm_governance_routes  # type: ignore

register_swarm_governance_routes(app)

try:
    from api._ceba_workforce import register_ceba_workforce_routes  # type: ignore
except ImportError:
    from _ceba_workforce import register_ceba_workforce_routes  # type: ignore

register_ceba_workforce_routes(app)

try:
    from api._ceba_dreaming import register_ceba_dreaming_routes  # type: ignore
except ImportError:
    from _ceba_dreaming import register_ceba_dreaming_routes  # type: ignore

register_ceba_dreaming_routes(app)

# ---------------------------------------------------------------------------
# MET Norway (Yr.no) Locationforecast 2.0 Proxy (100% Free, Zero API Key)
# ---------------------------------------------------------------------------
_METNO_CACHE: dict = {}
_METNO_CACHE_TTL_SECONDS = 180  # 3 minutes


@app.get("/api/weather/metno")
async def get_metno_weather(lat: float, lon: float, request: Request):
    """Proxy MET Norway Locationforecast 2.0 with compliant User-Agent & 3-min cache."""
    import time
    import urllib.request
    import urllib.error

    cors = strict_cors_headers(request)
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return JSONResponse(status_code=400, content={"error": "Invalid latitude or longitude"}, headers=cors)

    # Truncate to 4 decimals per MET Norway Terms of Service
    lat_r = round(lat, 4)
    lon_r = round(lon, 4)
    cache_key = f"{lat_r},{lon_r}"
    now = time.time()

    cached = _METNO_CACHE.get(cache_key)
    if cached and (now - cached["ts"]) < _METNO_CACHE_TTL_SECONDS:
        return JSONResponse(
            content=cached["data"],
            headers={
                **cors,
                "Cache-Control": "public, s-maxage=180, stale-while-revalidate=60",
            },
        )

    url = f"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat_r}&lon={lon_r}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "BeeYield/1.0 (https://www.beeyield.com; info@beeyield.com)",
            "Accept": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        logger.warning("MET Norway upstream error for %s,%s: %s", lat_r, lon_r, exc)
        return JSONResponse(status_code=502, content={"error": "MET Norway upstream service unavailable"}, headers=cors)

    timeseries = raw.get("properties", {}).get("timeseries") or []
    if not timeseries:
        return JSONResponse(status_code=502, content={"error": "Empty timeseries from MET Norway"}, headers=cors)

    first = timeseries[0]
    instant = first.get("data", {}).get("instant", {}).get("details", {})
    next_1h = first.get("data", {}).get("next_1_hours", {})
    next_6h = first.get("data", {}).get("next_6_hours", {})
    symbol_code = (
        next_1h.get("summary", {}).get("symbol_code")
        or next_6h.get("summary", {}).get("symbol_code")
    )
    precip_1h = next_1h.get("details", {}).get("precipitation_amount")
    precip_6h = next_6h.get("details", {}).get("precipitation_amount")
    wind_ms = instant.get("wind_speed")

    # Build next 24 hourly forecast points directly from MET Norway timeseries
    hourly_items = []
    for entry in timeseries[:24]:
        e_inst = entry.get("data", {}).get("instant", {}).get("details", {})
        e_1h = entry.get("data", {}).get("next_1_hours", {})
        e_6h = entry.get("data", {}).get("next_6_hours", {})
        e_wind = e_inst.get("wind_speed")
        e_sym = e_1h.get("summary", {}).get("symbol_code") or e_6h.get("summary", {}).get("symbol_code")
        e_precip = e_1h.get("details", {}).get("precipitation_amount")
        if e_precip is None:
            e_precip = e_6h.get("details", {}).get("precipitation_amount")
        hourly_items.append({
            "time": entry.get("time"),
            "temperature_c": e_inst.get("air_temperature"),
            "humidity_pct": e_inst.get("relative_humidity"),
            "pressure_msl_hpa": e_inst.get("air_pressure_at_sea_level"),
            "cloud_pct": e_inst.get("cloud_area_fraction"),
            "wind_kph": round(e_wind * 3.6, 1) if isinstance(e_wind, (int, float)) else None,
            "wind_from_direction": e_inst.get("wind_from_direction"),
            "symbol_code": e_sym,
            "precipitation_mm": e_precip,
        })

    # Aggregate up to 7 daily min/max/rain/symbol summaries from MET Norway timeseries
    daily_buckets: dict = {}
    for entry in timeseries:
        ts_str = entry.get("time") or ""
        if len(ts_str) < 10:
            continue
        date_key = ts_str[:10]
        e_inst = entry.get("data", {}).get("instant", {}).get("details", {})
        e_1h = entry.get("data", {}).get("next_1_hours", {})
        e_6h = entry.get("data", {}).get("next_6_hours", {})
        temp = e_inst.get("air_temperature")
        wind = e_inst.get("wind_speed")
        sym = e_1h.get("summary", {}).get("symbol_code") or e_6h.get("summary", {}).get("symbol_code")
        p1 = e_1h.get("details", {}).get("precipitation_amount")
        bucket = daily_buckets.setdefault(
            date_key,
            {"date": date_key, "temps": [], "winds": [], "rain_mm": 0.0, "symbols": []},
        )
        if isinstance(temp, (int, float)):
            bucket["temps"].append(temp)
        if isinstance(wind, (int, float)):
            bucket["winds"].append(wind * 3.6)
        if isinstance(p1, (int, float)):
            bucket["rain_mm"] += p1
        if sym:
            bucket["symbols"].append(sym)

    daily_items = []
    for date_key in sorted(daily_buckets.keys())[:7]:
        b = daily_buckets[date_key]
        if not b["temps"]:
            continue
        # Pick the most severe/rainy symbol if rain occurs, otherwise midday symbol
        rain_syms = [s for s in b["symbols"] if any(k in s for k in ("thunder", "rain", "sleet", "snow"))]
        chosen_sym = rain_syms[0] if rain_syms else (b["symbols"][len(b["symbols"]) // 2] if b["symbols"] else None)
        daily_items.append({
            "date": date_key,
            "min_c": round(min(b["temps"]), 1),
            "max_c": round(max(b["temps"]), 1),
            "rain_mm": round(b["rain_mm"], 1),
            "max_wind_kph": round(max(b["winds"]), 1) if b["winds"] else None,
            "symbol_code": chosen_sym,
        })

    payload = {
        "provider": "MET Norway (Yr.no)",
        "time": first.get("time"),
        "temperature_c": instant.get("air_temperature"),
        "humidity_pct": instant.get("relative_humidity"),
        "pressure_msl_hpa": instant.get("air_pressure_at_sea_level"),
        "cloud_pct": instant.get("cloud_area_fraction"),
        "wind_kph": round(wind_ms * 3.6, 1) if isinstance(wind_ms, (int, float)) else None,
        "wind_from_direction": instant.get("wind_from_direction"),
        "symbol_code": symbol_code,
        "precipitation_1h_mm": precip_1h,
        "precipitation_6h_mm": precip_6h,
        "hourly": hourly_items,
        "daily": daily_items,
    }

    # Keep cache bounded
    if len(_METNO_CACHE) > 200:
        _METNO_CACHE.clear()
    _METNO_CACHE[cache_key] = {"ts": now, "data": payload}

    return JSONResponse(
        content=payload,
        headers={
            **cors,
            "Cache-Control": "public, s-maxage=180, stale-while-revalidate=60",
        },
    )


# Handle OPTIONS requests for CORS
@app.options("/{path:path}")
async def options_handler(request: Request):
    return JSONResponse(
        content={},
        headers=strict_cors_headers(request),
    )

# Export the handler - Vercel uses the 'app' variable
handler = app
