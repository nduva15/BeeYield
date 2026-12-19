import logging
import os
from datetime import datetime
from typing import Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Request
from pydantic import BaseModel
from app.db.supabase_db import db_select, db_insert, db_update, db_delete, db_upsert, get_supabase
from app.services.account_relink_service import relink_beeyield_account
from app.services import traceability_service
from app.services.traceability_batch_service import get_all_batch_views, sync_public_batch_from_harvest
from app.core import security
from app.core.config import settings

logger = logging.getLogger(__name__)

router = APIRouter()


def _normalize_admin_harvest_row(row: dict[str, Any]) -> dict[str, Any]:
    if row.get("date") and not row.get("harvest_date"):
        row["harvest_date"] = row["date"]
    if row.get("weight_kg") is not None and row.get("quantity_kg") is None:
        row["quantity_kg"] = row["weight_kg"]
    if row.get("floral_source") and not row.get("nectar_source"):
        row["nectar_source"] = row["floral_source"]
    if row.get("moisture_content") is not None and row.get("moisture_content_percent") is None:
        row["moisture_content_percent"] = row["moisture_content"]
    if row.get("hive"):
        row["hive_code"] = row["hive"].get("hive_code")
        if row["hive"].get("apiary") and not row.get("apiary"):
            row["apiary"] = row["hive"]["apiary"]
    return row


async def _get_admin_harvest_by_id(harvest_id: str, token: Optional[str]) -> Optional[dict[str, Any]]:
    rows = await db_select(
        "harvests",
        filters={"id": harvest_id},
        columns="*,hive:hives(*,apiary:apiaries(*)),farmer:farmers(*)",
        limit=1,
        token=token,
    )
    if not rows:
        return None
    return _normalize_admin_harvest_row(rows[0])


async def _resolve_admin_hive_context(hive_id: str, token: Optional[str]) -> dict[str, Any]:
    hives = await db_select("hives", filters={"id": hive_id}, limit=1, token=token)
    if not hives:
        raise HTTPException(status_code=404, detail="Hive not found")
    return hives[0]

# --- Security Helpers ---

_ADMIN_ROLES = frozenset({"admin", "superadmin", "super_admin"})


async def check_admin_role(current_user: dict = Depends(security.get_current_user)):
    """
    Ensure the current user has server-verified admin privileges.
    Never trusts client-writable `user_metadata.role`; checks `app_metadata.role`,
    verified sole admin email, `public.profiles.role`, or `public.admin_users`.
    """
    app_metadata = current_user.get("app_metadata") if isinstance(current_user.get("app_metadata"), dict) else {}
    user_metadata = current_user.get("user_metadata") if isinstance(current_user.get("user_metadata"), dict) else {}

    app_role = str(app_metadata.get("role") or "").strip().lower()
    if app_role in _ADMIN_ROLES:
        return current_user

    email = str(current_user.get("email") or "").strip().lower()
    sole_admin = (
        os.getenv("ADMIN_EMAIL")
        or os.getenv("SUPER_ADMIN_EMAIL")
        or getattr(settings, "ADMIN_EMAIL", "timothynduva349@gmail.com")
        or "timothynduva349@gmail.com"
    ).strip().lower()
    email_verified = bool(
        current_user.get("email_confirmed_at")
        or current_user.get("confirmed_at")
        or app_metadata.get("email_verified") is True
        or user_metadata.get("email_verified") is True
    )
    if email and email == sole_admin and email_verified:
        return current_user

    uid = str(current_user.get("sub") or current_user.get("id") or "").strip()
    if uid and getattr(settings, "SUPABASE_SERVICE_ROLE_KEY", None):
        prof_rows = await db_select(
            "profiles",
            columns="role",
            filters={"id": uid},
            limit=1,
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )
        if prof_rows and str(prof_rows[0].get("role") or "").strip().lower() in _ADMIN_ROLES:
            return current_user

        admin_rows = await db_select(
            "admin_users",
            columns="user_id",
            filters={"user_id": uid},
            limit=1,
            token=settings.SUPABASE_SERVICE_ROLE_KEY,
        )
        if admin_rows:
            return current_user

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have administrative privileges."
    )

def get_token(request: Request) -> Optional[str]:
    """Extract raw token from Authorization header"""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split(" ")[1]
    return None

# --- Schemas ---
class VariantCreate(BaseModel):
    id: Optional[str] = None
    size: str
    price_kes: float
    stock_quantity: int
    is_available: bool = True

class ProductCreate(BaseModel):
    name: str
    description: Optional[str] = None
    category: str
    price_kes: Optional[float] = 0
    stock_quantity: Optional[int] = 0
    is_active: bool = True
    images: list[str] = []
    variants: Optional[list[VariantCreate]] = []

class ProductUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    price_kes: Optional[float] = None
    stock_quantity: Optional[int] = None
    is_active: Optional[bool] = None
    images: Optional[list[str]] = None
    variants: Optional[list[VariantCreate]] = None

class UserCreate(BaseModel):
    email: str
    password: str
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    role: str = "user"

class UserUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    email: Optional[str] = None
    role: Optional[str] = None


class BeeYieldAccountRelinkRequest(BaseModel):
    target_user_id: str
    target_email: Optional[str] = None
    source_user_id: str
    apiary_id: str
    farmer_name: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    phone: Optional[str] = None
    location_name: Optional[str] = None
    county: Optional[str] = None
    region: Optional[str] = None
    dry_run: bool = False

# --- Orders ---

def _is_test_order(order: dict[str, Any]) -> bool:
    if order.get("is_test") is True or order.get("is_demo") is True or order.get("is_simulated") is True:
        return True
    for key in ("status", "payment_status", "payment_method", "payment_provider"):
        val = str(order.get(key) or "").strip().lower()
        if val in ("test", "mock", "fake", "simulated", "sandbox", "demo"):
            return True
    shipping = order.get("shipping_address") if isinstance(order.get("shipping_address"), dict) else {}
    for email_raw in (order.get("customer_email"), order.get("email"), shipping.get("email")):
        e = str(email_raw or "").strip().lower()
        if not e:
            continue
        local, _, domain = e.partition("@")
        if domain in ("example.com", "example.org", "example.net", "test.com", "test.local", "mailinator.com", "localhost") or domain.endswith((".test", ".example", ".invalid")):
            return True
        if any(local == p or local.startswith(f"{p}.") or local.startswith(f"{p}_") or local.startswith(f"{p}-") or local.startswith(f"{p}+") for p in ("test", "demo", "mock", "dummy", "smoke", "e2e", "seed", "fake", "sandbox")):
            return True
    for label_raw in (order.get("order_number"), order.get("customer_name"), shipping.get("full_name"), shipping.get("name"), order.get("mpesa_receipt_number")):
        s = str(label_raw or "").strip().lower()
        if not s:
            continue
        if s in ("test", "test user", "test customer", "test order", "demo", "demo order", "fake order", "john doe", "jane doe", "dummy"):
            return True
        if s.startswith(("test-", "test_", "demo-", "demo_", "mock-", "mock_", "fake-", "fake_", "sim-", "sim_", "dummy-")):
            return True
    return False


@router.get("/orders", response_model=list[dict[str, Any]])
async def get_all_orders(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all real (non-test/non-simulated) orders. Requires admin.
    """
    raw_orders = await db_select("orders", token=token)
    orders = [o for o in raw_orders if not _is_test_order(o)]
    for order in orders:
         if order.get("id"):
             order["items"] = await db_select("order_items", filters={"order_id": order["id"]}, token=token)
    return orders

@router.put("/orders/{order_id}/status", response_model=dict[str, Any])
async def update_order_status(
    order_id: str, 
    status_update: dict[str, str],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Update the status of an order. Requires admin.
    """
    status_val = status_update.get("status")
    if not status_val:
        raise HTTPException(status_code=400, detail="Status is required")
    
    return await db_update("orders", {"status": status_val}, {"id": order_id}, token=token)

# --- Newsletter ---

@router.get("/newsletter", response_model=list[dict[str, Any]])
async def get_newsletter_subscribers(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all newsletter subscribers. Requires admin.
    """
    return await db_select("newsletter_subscribers", token=token)

# --- Products ---

@router.get("/products", response_model=list[dict[str, Any]])
async def get_all_products(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all products (including inactive). Requires admin.
    """
    products = await db_select("products", token=token)
    for product in products:
        product["variants"] = await db_select("product_variants", filters={"product_id": product["id"]}, token=token)
    return products

@router.post("/products", response_model=dict[str, Any])
async def create_product(
    product_in: ProductCreate,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Create a new product. Requires admin.
    """
    data = product_in.model_dump()
    variants_data = data.pop("variants", [])
    
    product_data = {
        "name": data["name"],
        "description": data["description"],
        "category": data["category"],
        "is_active": data["is_active"],
        "images": data["images"]
    }
    result = await db_insert("products", product_data, token=token)
    
    if not result.get("success"):
        logger.error("Failed to create product: %s", result.get("error"))
        raise HTTPException(status_code=500, detail="Failed to create product")
        
    inserted_data = result.get("data")
    if not inserted_data or len(inserted_data) == 0:
         raise HTTPException(status_code=500, detail="Failed to retrieve inserted product ID")
         
    product_id = inserted_data[0].get("id")
    
    if variants_data:
        for v in variants_data:
            variant_insert = {
                "product_id": product_id,
                "size": v.get("size", "Standard"),
                "price_kes": v.get("price_kes", 0),
                "stock_quantity": v.get("stock_quantity", 0),
                "is_available": v.get("is_available", True)
            }
            await db_insert("product_variants", variant_insert, token=token)
    elif product_id and (data.get("price_kes") is not None or data.get("stock_quantity") is not None):
        if data.get("price_kes") > 0 or data.get("stock_quantity") > 0:
            variant_data = {
                "product_id": product_id,
                "size": "Standard",
                "price_kes": data.get("price_kes", 0),
                "stock_quantity": data.get("stock_quantity", 0),
                "is_available": True
            }
            await db_insert("product_variants", variant_data, token=token)
        
    return {"status": "success", "id": product_id, "data": inserted_data[0]}

@router.put("/products/{product_id}", response_model=dict[str, Any])
async def update_product(
    product_id: str,
    product_in: ProductUpdate,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Update a product and its variants (pricing/stock). Requires admin.
    """
    data = product_in.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No data to update")

    svc_token = token or settings.SUPABASE_SERVICE_ROLE_KEY
    variants_data = data.pop("variants", None)
    price_kes = data.pop("price_kes", None)
    stock_quantity = data.pop("stock_quantity", None)

    result: dict[str, Any] = {"success": True, "data": []}
    if data:
        result = await db_update("products", data, {"id": product_id}, token=svc_token)

    existing_variants = await db_select(
        "product_variants",
        filters={"product_id": product_id},
        token=svc_token,
    )

    if variants_data is not None:
        by_id = {str(v.get("id")): v for v in existing_variants if v.get("id")}
        by_size = {str(v.get("size") or "").strip().lower(): v for v in existing_variants}
        for v in variants_data:
            v_id = str(v.get("id") or "").strip()
            v_size = str(v.get("size") or "Standard").strip()
            target_variant = by_id.get(v_id) or by_size.get(v_size.lower())
            variant_fields = {
                "size": v_size,
                "price_kes": float(v.get("price_kes") or 0),
                "stock_quantity": int(v.get("stock_quantity") or 0),
                "is_available": bool(v.get("is_available", True)),
            }
            if target_variant and target_variant.get("id"):
                await db_update("product_variants", variant_fields, {"id": target_variant["id"]}, token=svc_token)
            else:
                await db_insert("product_variants", {"product_id": product_id, **variant_fields}, token=svc_token)
    elif price_kes is not None or stock_quantity is not None:
        patch: dict[str, Any] = {}
        if price_kes is not None:
            patch["price_kes"] = float(price_kes)
        if stock_quantity is not None:
            patch["stock_quantity"] = int(stock_quantity)
            patch["is_available"] = int(stock_quantity) > 0
        if existing_variants:
            await db_update("product_variants", patch, {"id": existing_variants[0]["id"]}, token=svc_token)
        else:
            await db_insert(
                "product_variants",
                {
                    "product_id": product_id,
                    "size": "Standard",
                    "price_kes": float(price_kes or 0),
                    "stock_quantity": int(stock_quantity or 0),
                    "is_available": True,
                },
                token=svc_token,
            )

    updated_variants = await db_select("product_variants", filters={"product_id": product_id}, token=svc_token)
    if isinstance(result, dict):
        result["variants"] = updated_variants
    return result

@router.delete("/products/{product_id}")
async def delete_product(
    product_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Soft delete product. Requires admin.
    """
    return await db_update("products", {"is_active": False}, {"id": product_id}, token=token)


# --- Users / Team ---

@router.get("/users", response_model=list[dict[str, Any]])
async def get_all_users(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all users. Requires admin.
    """
    supabase = get_supabase()
    if not supabase:
        raise HTTPException(status_code=500, detail="Database connection failed")
    
    try:
        users = await db_select("profiles", token=token)
        if not users:
            admin_users = supabase.auth.admin.list_users()
            users = [
                {
                    "id": u.id,
                    "email": u.email,
                    "role": u.user_metadata.get("role", "user") if u.user_metadata else "user",
                    "first_name": u.user_metadata.get("first_name") if u.user_metadata else "",
                    "last_name": u.user_metadata.get("last_name") if u.user_metadata else "",
                    "created_at": u.created_at
                } for u in admin_users.users
            ]
        return users
    except Exception as e:
        print(f"User Fetch Error: {e}")
        return []

@router.put("/users/{user_id}/role")
async def update_user_role(
    user_id: str, 
    role_update: dict[str, str],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Update user role. Requires admin.
    """
    role = role_update.get("role")
    if not role:
        raise HTTPException(status_code=400, detail="Role is required")
    
    supabase = get_supabase()
    if not supabase:
         raise HTTPException(status_code=500, detail="Database connection failed")
         
    try:
        supabase.auth.admin.update_user_by_id(
            user_id,
            attributes={"user_metadata": {"role": role}}
        )
        await db_update("profiles", {"role": role}, {"id": user_id}, token=token)
        return {"status": "success", "message": f"User role updated to {role}"}
    except Exception as e:
        logger.exception("Failed to update user role for %s: %s", user_id, e)
        raise HTTPException(status_code=500, detail="Failed to update user role")

@router.post("/users", response_model=dict[str, Any])
async def create_user(
    user_in: UserCreate,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Create user. Requires admin.
    """
    supabase = get_supabase()
    if not supabase:
        raise HTTPException(status_code=500, detail="Database connection failed")
        
    try:
        auth_res = supabase.auth.admin.create_user({
            "email": user_in.email,
            "password": user_in.password,
            "user_metadata": {
                "first_name": user_in.first_name,
                "last_name": user_in.last_name,
                "role": user_in.role,
                "full_name": f"{user_in.first_name} {user_in.last_name}".strip()
            },
            "email_confirm": True
        })
        
        user_id = getattr(auth_res, 'id', None)
        if not user_id and hasattr(auth_res, 'user'):
            user_id = auth_res.user.id
            
        if not user_id:
             raise HTTPException(status_code=400, detail="Failed to create user in auth")
            
        profile_data = {
            "id": user_id, 
            "email": user_in.email, 
            "first_name": user_in.first_name,
            "last_name": user_in.last_name,
            "full_name": f"{user_in.first_name} {user_in.last_name}".strip(),
            "role": user_in.role
        }
        res = await db_insert("profiles", profile_data, token=token)
        if not res.get("success"):
            if "duplicate key" not in res.get("error", "").lower():
                print(f"Warning: Profile insertion failed: {res.get('error')}")
        
        return {"status": "success", "user_id": user_id}

    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Error creating user: %s", e)
        raise HTTPException(status_code=500, detail="Failed to create user")

@router.put("/users/{user_id}", response_model=dict[str, Any])
async def update_user_details(
    user_id: str, 
    user_in: UserUpdate,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Update user details. Requires admin.
    """
    data = user_in.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No data to update")
        
    supabase = get_supabase()
    if not supabase:
         raise HTTPException(status_code=500, detail="Database connection failed")
         
    try:
        meta = {}
        if "first_name" in data:
            meta["first_name"] = data["first_name"]
        if "last_name" in data:
            meta["last_name"] = data["last_name"]
        if "role" in data:
            meta["role"] = data["role"]
        
        updates = {}
        if meta:
            updates["user_metadata"] = meta
        if "email" in data:
            updates["email"] = data["email"]
        
        if updates:
            supabase.auth.admin.update_user_by_id(user_id, attributes=updates)
            
        await db_update("profiles", data, {"id": user_id}, token=token)
        return {"status": "success", "message": "User updated"}

    except Exception as e:
        logger.exception("Error updating user %s: %s", user_id, e)
        raise HTTPException(status_code=500, detail="Failed to update user")

@router.delete("/users/{user_id}")
async def delete_user(
    user_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Delete user. Requires admin.
    """
    supabase = get_supabase()
    if not supabase:
        raise HTTPException(status_code=500, detail="Database connection failed")
    try:
        supabase.auth.admin.delete_user(user_id)
        await db_delete("profiles", {"id": user_id}, token=token)
        return {"status": "success"}
    except Exception as e:
        logger.exception("Error deleting user %s: %s", user_id, e)
        raise HTTPException(status_code=500, detail="Failed to delete user")

@router.get("/contact", response_model=list[dict[str, Any]])
async def get_contact_submissions(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all contact submissions. Requires admin.
    """
    return await db_select("contact_submissions", order_by="created_at", ascending=False, token=token)

@router.put("/contact/{contact_id}/status", response_model=dict[str, Any])
async def update_contact_status(
    contact_id: str, 
    status_update: dict[str, str],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Update contact request status. Requires admin.
    """
    status_val = status_update.get("status")
    if not status_val:
         raise HTTPException(status_code=400, detail="Status is required")
    return await db_update("contact_submissions", {"status": status_val}, {"id": contact_id}, token=token)

@router.delete("/contact/{contact_id}")
async def delete_contact(
    contact_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    return await db_delete("contact_submissions", {"id": contact_id}, token=token)

# --- Newsletter CRUD ---
@router.delete("/newsletter/{subscriber_id}")
async def delete_subscriber(
    subscriber_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    return await db_delete("newsletter_subscribers", {"id": subscriber_id}, token=token)

# --- Pollination Contracts ---
@router.get("/pollination", response_model=list[dict[str, Any]])
async def get_pollination_contracts(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    return await db_select("pollination_contracts", order_by="created_at", ascending=False, token=token)

@router.put("/pollination/{contract_id}/status", response_model=dict[str, Any])
async def update_pollination_status(
    contract_id: str, 
    status_update: dict[str, str],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    status_val = status_update.get("status")
    if not status_val:
         raise HTTPException(status_code=400, detail="Status is required")
    return await db_update("pollination_contracts", {"status": status_val}, {"id": contract_id}, token=token)

@router.delete("/pollination/{contract_id}")
async def delete_pollination_contract(
    contract_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    return await db_delete("pollination_contracts", {"id": contract_id}, token=token)


# --- Stock Movements ---

@router.get("/stock", response_model=list[dict[str, Any]])
async def get_stock_movements(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """Get all stock movements. Requires admin."""
    return await db_select("stock_movements", order_by="created_at", ascending=False, token=token)

@router.post("/stock", response_model=dict[str, Any])
async def create_stock_movement(
    movement_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """Register a new stock movement. Requires admin."""
    res = await db_insert("stock_movements", movement_in, token=token)
    if not res.get("success"):
        logger.error("Failed to record stock movement: %s", res.get("error"))
        raise HTTPException(status_code=500, detail="Failed to record movement")
    return res.get("data")[0] if res.get("data") else movement_in



# --- Generic Table Data ---

@router.get("/table/{table_name}")
async def get_admin_table_data(
    table_name: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    General purpose table fetcher with specific logic for honey data.
    """
    try:
        supabase = get_supabase()
        if not supabase:
            raise HTTPException(status_code=500, detail="Database connection failed")

        if table_name == "pollination_requests" or table_name == "pollination_contracts":
            res = supabase.table("pollination_contracts").select("*, farmer:farmers(name)").order("created_at", desc=True).execute()
            data = res.data if res.data else []
            for item in data:
                if item.get("farmer"):
                    item["name"] = item["farmer"].get("name")
                    item["farmer_name"] = item["farmer"].get("name")
            return data
            
        if table_name == "honey_batches" or table_name == "products":
            return await db_select(table_name, order_by="created_at", ascending=False, token=token)

        # Default select
        return await db_select(table_name, token=token)
    except Exception as e:
        print(f"Table fetch error for {table_name}: {e}")
        return []

# --- Dashboard Stats ---

@router.get("/stats", response_model=dict[str, Any])
async def get_admin_stats(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """Calculate high-level dashboard stats. Requires admin."""
    try:
        # Fallback counts if DB is empty
        orders = await db_select("orders", token=token)
        products = await db_select("products", token=token)
        users = await db_select("profiles", token=token)
        farmers = await db_select("farmers", token=token)
        harvests = await db_select("harvests", token=token)
        apiaries = await db_select("apiaries", token=token)
        hives = await db_select("hives", token=token)
        batches = await get_all_batch_views(token=token, limit=5000)
        
        # Fetch pollination contracts with farmer name
        supabase = get_supabase()
        if not supabase:
            raise HTTPException(status_code=500, detail="Database connection failed")
        
        res = supabase.table("pollination_contracts").select("*, farmer:farmers(name)").order("created_at", desc=True).execute()
        pollination = res.data if res.data else []
        
        # Flatten farmer name into the record for UI compatibility
        for item in pollination:
            if item.get("farmer"):
                item["farmer_name"] = item["farmer"].get("name")
                del item["farmer"]  # Remove the nested farmer object

        if not apiaries or len(apiaries) == 0:
            from app.blockchain.honey_chain import honey_blockchain
            apiaries = [b["data"] for b in honey_blockchain.search_by_type(honey_blockchain.BlockType.APIARY_REGISTRATION)]
            
        if not hives or len(hives) == 0:
            from app.blockchain.honey_chain import honey_blockchain
            hives = [b["data"] for b in honey_blockchain.search_by_type(honey_blockchain.BlockType.HIVE_REGISTRATION)]

        total_revenue = sum(float(o.get("total_kes") or 0) for o in orders if o.get("status") != "cancelled")
        total_honey_kg = sum(
            float(
                b.get("quantity_kg", 0)
                or b.get("total_quantity_kg", 0)
                or b.get("weight_kg", 0)
            )
            for b in (batches if batches else harvests)
        )
        total_acres = sum(float(p.get("farm_size_acres", 0)) for p in pollination)
        
        return {
            "total_orders": len(orders),
            "total_products": len(products),
            "total_users": len(users),
            "total_batches": len(batches),
            "total_apiaries": len(apiaries),
            "total_hives": len(hives),
            "total_farmers": len(farmers),
            "total_harvests": len(harvests),
            "total_pollination": len(pollination),
            "total_revenue_kes": total_revenue,
            "total_honey_kg": total_honey_kg,
            "total_acres": total_acres,
            "pending_orders": len([o for o in orders if o.get("status") == "pending"]),
            "active_products": len([p for p in products if p.get("is_active")]),
            "last_updated": datetime.utcnow().isoformat()
        }
    except Exception as e:
        logger.exception("Stats Error: %s", e)
        return {"error": "Failed to compute admin stats"}

@router.post("/sync-all")
async def sync_all_data(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Unified Sync: Pulls data from Blockchain and ensures critical tables are populated.
    """
    from app.blockchain.honey_chain import honey_blockchain
    sync_results = {"batches": 0, "apiaries": 0, "hives": 0, "farmers": 0}
    
    # Sync Batches
    bc_batches = honey_blockchain.search_by_type(honey_blockchain.BlockType.BATCH_CREATION)
    for b in bc_batches:
        await db_upsert("honey_batches", b["data"], on_conflict="id", token=token)
        sync_results["batches"] += 1
        
    # Sync Apiaries
    bc_apiaries = honey_blockchain.search_by_type(honey_blockchain.BlockType.APIARY_REGISTRATION)
    for a in bc_apiaries:
        await db_upsert("apiaries", a["data"], on_conflict="id", token=token)
        sync_results["apiaries"] += 1
        
    # Sync Hives
    bc_hives = honey_blockchain.search_by_type(honey_blockchain.BlockType.HIVE_REGISTRATION)
    for h in bc_hives:
        await db_upsert("hives", h["data"], on_conflict="id", token=token)
        sync_results["hives"] += 1

    return {"status": "success", "synced": sync_results}


@router.post("/relink-beeyield-account", response_model=dict[str, Any])
async def relink_beeyield_account_admin(
    body: BeeYieldAccountRelinkRequest,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token),
):
    """
    Reattach an orphaned BeeYield ownership graph to the intended user/farmer account.
    """
    try:
        return await relink_beeyield_account(
            target_user_id=body.target_user_id,
            target_email=body.target_email,
            source_user_id=body.source_user_id,
            apiary_id=body.apiary_id,
            farmer_name=body.farmer_name,
            first_name=body.first_name,
            last_name=body.last_name,
            phone=body.phone,
            location_name=body.location_name,
            county=body.county,
            region=body.region,
            dry_run=body.dry_run,
            token=token,
        )
    except Exception as exc:
        logger.exception("Relink failed: %s", exc)
        raise HTTPException(status_code=500, detail="Relink operation failed") from exc

# --- Traceability (Honey Chain) ---

@router.post("/batches", response_model=dict[str, Any])
async def create_batch(
    batch_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Create a new batch in the blockchain. Requires admin.
    """
    return await traceability_service.create_batch(batch_in, token=token)

@router.get("/batches", response_model=list[dict[str, Any]])
async def get_batches_db(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all batches from the canonical normalized batch view. Requires admin.
    """
    try:
        return await get_all_batch_views(token=token, limit=2000)
    except Exception as e:
        print(f"DB Batch Fetch Error: {e}")
        return []


@router.get("/account-audit", response_model=dict[str, Any])
async def audit_account_data(
    email: Optional[str] = None,
    user_id: Optional[str] = None,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token),
):
    """
    Audit the data completeness for a target account.
    """
    if not email and not user_id:
        raise HTTPException(status_code=400, detail="Provide email or user_id")

    return await traceability_service.audit_account(email=email, user_id=user_id, token=token)

@router.put("/batches/{batch_id}", response_model=dict[str, Any])
async def update_batch_admin(
    batch_id: str,
    batch_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Update a batch record.
    """
    res = await db_update("honey_batches", batch_in, {"id": batch_id}, token=token)
    if not res.get("success"):
        logger.error("Failed to update batch %s: %s", batch_id, res.get("error"))
        raise HTTPException(status_code=500, detail="Failed to update batch")
    return res.get("data")[0] if res.get("data") else batch_in

@router.delete("/batches/{batch_id}")
async def delete_batch(
    batch_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """Delete a batch."""
    return await db_delete("honey_batches", {"id": batch_id}, token=token)

# --- Farmers ---

@router.get("/farmers", response_model=list[dict[str, Any]])
async def get_all_farmers(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """
    Get all registered farmers. Requires admin.
    """
    data = []
    try:
        data = await db_select("farmers", order_by="created_at", ascending=False, token=token)
    except Exception as e:
        print(f"DB Farmer Fetch Error: {e}")

    if not data or len(data) == 0:
        from app.blockchain.honey_chain import honey_blockchain
        blockchain_farmers = honey_blockchain.search_by_type(honey_blockchain.BlockType.FARMER_REGISTRATION)
        if blockchain_farmers:
            data = [b["data"] for b in blockchain_farmers]

    return data

@router.post("/farmers", response_model=dict[str, Any])
async def create_farmer_admin(
    farmer_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    """
    Create a new farmer record. Requires admin.
    """
    from app.schemas import traceability as schemas
    try:
        f_schema = schemas.FarmerCreate(**farmer_in)
        return await traceability_service.register_farmer(f_schema, token=token)
    except Exception as e:
        if not farmer_in.get('farmer_id'):
            import uuid
            farmer_in['farmer_id'] = f"F-{str(uuid.uuid4())[:8].upper()}"
        
        res = await db_insert("farmers", farmer_in, token=token)
        if not res.get("success"):
            logger.error("Failed to register farmer (%s): %s", res.get("error"), e)
            raise HTTPException(status_code=500, detail="Failed to register farmer")
        return res.get("data")[0] if res.get("data") else farmer_in

@router.put("/farmers/{farmer_id}", response_model=dict[str, Any])
async def update_farmer_admin(
    farmer_id: str, 
    farmer_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    res = await db_update("farmers", farmer_in, {"id": farmer_id}, token=token)
    if not res.get("success"):
        logger.error("Failed to update farmer %s: %s", farmer_id, res.get("error"))
        raise HTTPException(status_code=500, detail="Failed to update farmer")
    return res.get("data")[0] if res.get("data") else farmer_in

@router.delete("/farmers/{farmer_id}")
async def delete_farmer_admin(
    farmer_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    res = await db_delete("farmers", {"id": farmer_id}, token=token)
    if not res.get("success"):
        logger.error("Failed to delete farmer %s: %s", farmer_id, res.get("error"))
        raise HTTPException(status_code=500, detail="Failed to delete farmer")
    return {"status": "success"}

# --- Apiaries & Hives ---

@router.get("/apiaries", response_model=list[dict[str, Any]])
async def get_all_apiaries(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    data = []
    try:
        data = await db_select("apiaries", columns="*,farmer:farmers(*)", order_by="created_at", ascending=False, token=token)
    except Exception as exc:
        logger.warning("Failed to fetch apiaries from DB, falling back to blockchain: %s", exc)
    
    if not data:
        from app.blockchain.honey_chain import honey_blockchain
        blocks = honey_blockchain.search_by_type(honey_blockchain.BlockType.APIARY_REGISTRATION)
        data = [b["data"] for b in blocks]
    return data

@router.post("/apiaries", response_model=dict[str, Any])
async def create_apiary_admin(
    apiary_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    from app.schemas import traceability as schemas
    if isinstance(apiary_in, dict):
        if not apiary_in.get('apiary_code'):
            import uuid
            apiary_in['apiary_code'] = f"APY-{str(uuid.uuid4())[:8].upper()}"
        
        try:
            apiary_obj = schemas.ApiaryCreate(**apiary_in)
            return await traceability_service.register_apiary(apiary_obj, token=token)
        except Exception:
            return await traceability_service.register_apiary(apiary_in, token=token)
    
    return await traceability_service.register_apiary(apiary_in, token=token)

@router.get("/hives", response_model=list[dict[str, Any]])
async def get_all_hives(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    data = []
    try:
        data = await db_select("hives", columns="*,apiary:apiaries(*),farmer:farmers(*)", order_by="created_at", ascending=False, token=token)
    except Exception as exc:
        logger.warning("Failed to fetch hives from DB, falling back to blockchain: %s", exc)
    
    if not data:
        from app.blockchain.honey_chain import honey_blockchain
        blocks = honey_blockchain.search_by_type(honey_blockchain.BlockType.HIVE_REGISTRATION)
        data = [b["data"] for b in blocks]
    return data

@router.post("/hives", response_model=dict[str, Any])
async def create_hive_admin(
    hive_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token)
):
    return await traceability_service.register_hive(hive_in, token=token)


# --- Harvests ---

@router.get("/harvests", response_model=list[dict[str, Any]])
async def get_all_harvests(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    try:
        rows = await db_select(
            "harvests",
            columns="*,hive:hives(*,apiary:apiaries(*)),farmer:farmers(*)",
            order_by="date",
            ascending=False,
            limit=5000,
            token=token,
        )
        return [_normalize_admin_harvest_row(row) for row in rows]
    except Exception as exc:
        print(f"Harvest Fetch Error: {exc}")
        return []


@router.post("/harvests", response_model=dict[str, Any])
async def create_harvest_admin(
    harvest_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token),
):
    data = dict(harvest_in)
    hive_id = data.get("hive_id")
    if not hive_id:
        raise HTTPException(status_code=400, detail="hive_id is required")

    hive = await _resolve_admin_hive_context(str(hive_id), token)
    data["apiary_id"] = data.get("apiary_id") or hive.get("apiary_id")

    if not data.get("apiary_id"):
        raise HTTPException(status_code=400, detail="apiary_id could not be resolved from hive")

    if "harvest_date" in data:
        data["date"] = data.pop("harvest_date")
    if "quantity_kg" in data:
        data["weight_kg"] = data.pop("quantity_kg")
    if "nectar_source" in data:
        data["floral_source"] = data.pop("nectar_source")
    if "moisture_content_percent" in data and "moisture_content" not in data:
        data["moisture_content"] = data.pop("moisture_content_percent")

    if not data.get("user_id"):
        if data.get("farmer_id"):
            farmers = await db_select("farmers", filters={"id": data["farmer_id"]}, limit=1, token=token)
            if farmers and farmers[0].get("user_id"):
                data["user_id"] = farmers[0]["user_id"]
        if not data.get("user_id"):
            apiaries = await db_select("apiaries", filters={"id": data["apiary_id"]}, limit=1, token=token)
            if apiaries and apiaries[0].get("user_id"):
                data["user_id"] = apiaries[0]["user_id"]

    if "harvest_code" not in data or not data.get("harvest_code"):
        import uuid
        data["harvest_code"] = f"HRV-{str(uuid.uuid4()).split('-')[0].upper()}"

    if not data.get("batch_code"):
        hive_code = hive.get("hive_code", "HIVE")
        flora_raw = data.get("florage_type") or data.get("honey_type") or data.get("floral_source") or "MFL"
        flora_tag = str(flora_raw).replace(" ", "")[:3].upper()
        try:
            date_tag = datetime.fromisoformat(str(data.get("date") or datetime.utcnow().date().isoformat())).strftime("%y%m%d")
        except Exception:
            date_tag = datetime.utcnow().strftime("%y%m%d")
        data["batch_code"] = f"BTCH-{hive_code}-{flora_tag}-{date_tag}"

    result = await db_insert("harvests", data, token=token)
    if not result.get("success"):
        logger.error("Failed to create harvest: %s", result.get("error"))
        raise HTTPException(status_code=500, detail="Failed to create harvest")

    harvest_id = (result.get("data") or [{}])[0].get("id")
    if harvest_id:
        enriched = await _get_admin_harvest_by_id(harvest_id, token)
        if enriched:
            try:
                enriched["public_batch"] = await sync_public_batch_from_harvest(enriched, token=token)
            except Exception as exc:
                logger.warning("Failed to sync public batch for harvest %s: %s", harvest_id, exc)
            return enriched

    return (result.get("data") or [data])[0]


@router.put("/harvests/{harvest_id}", response_model=dict[str, Any])
async def update_harvest_admin(
    harvest_id: str,
    harvest_in: dict[str, Any],
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token),
):
    existing = await db_select("harvests", filters={"id": harvest_id}, limit=1, token=token)
    if not existing:
        raise HTTPException(status_code=404, detail="Harvest not found")

    data = dict(harvest_in)
    hive_id = data.get("hive_id") or existing[0].get("hive_id")
    if hive_id and not data.get("apiary_id"):
        hive = await _resolve_admin_hive_context(str(hive_id), token)
        data["apiary_id"] = hive.get("apiary_id")

    if "harvest_date" in data:
        data["date"] = data.pop("harvest_date")
    if "quantity_kg" in data:
        data["weight_kg"] = data.pop("quantity_kg")
    if "nectar_source" in data:
        data["floral_source"] = data.pop("nectar_source")
    if "moisture_content_percent" in data and "moisture_content" not in data:
        data["moisture_content"] = data.pop("moisture_content_percent")

    result = await db_update("harvests", data, {"id": harvest_id}, token=token)
    if not result.get("success"):
        logger.error("Failed to update harvest %s: %s", harvest_id, result.get("error"))
        raise HTTPException(status_code=500, detail="Failed to update harvest")

    enriched = await _get_admin_harvest_by_id(harvest_id, token)
    if enriched:
        try:
            enriched["public_batch"] = await sync_public_batch_from_harvest(enriched, token=token)
        except Exception as exc:
            logger.warning("Failed to sync public batch for updated harvest %s: %s", harvest_id, exc)
        return enriched
    return (result.get("data") or [data])[0]


@router.delete("/harvests/{harvest_id}")
async def delete_harvest_admin(
    harvest_id: str,
    current_admin: dict = Depends(check_admin_role),
    token: Optional[str] = Depends(get_token),
):
    result = await db_delete("harvests", {"id": harvest_id}, token=token)
    if not result.get("success"):
        logger.error("Failed to delete harvest %s: %s", harvest_id, result.get("error"))
        raise HTTPException(status_code=500, detail="Failed to delete harvest")
    return {"status": "success"}

# --- Database Cleanup (Danger Zone) ---

@router.delete("/danger/clear-traceability")
async def clear_all_traceability(current_admin: dict = Depends(check_admin_role), token: Optional[str] = Depends(get_token)):
    """Wipe all traceability data from DB. Use with caution!"""
    app_metadata = current_admin.get("app_metadata") if isinstance(current_admin.get("app_metadata"), dict) else {}
    email = str(current_admin.get('email') or '').strip().lower()
    is_super = str(app_metadata.get('role') or '').strip().lower() == 'super_admin' or email in ['timothy.mathuva@strathmore.edu', 'timothynduva349@gmail.com']
    
    if not is_super:
        raise HTTPException(status_code=403, detail="Super-admin privileges required for this action.")
        
    try:
        await db_delete("hives", {}, token=token)
        await db_delete("apiaries", {}, token=token)
        await db_delete("farmers", {}, token=token)
        await db_delete("honey_batches", {}, token=token)
        return {"success": True, "message": "All traceability records purged from database."}
    except Exception as e:
        logger.exception("Failed to purge traceability records: %s", e)
        raise HTTPException(status_code=500, detail="Failed to purge traceability records")

