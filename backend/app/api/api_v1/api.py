"""
API Router - Registers all API endpoints
"""
from fastapi import APIRouter
from app.api.api_v1.endpoints import (
    company, auth, traceability, contact,
    forms, shop, blog, careers, media,
    services, jobs, notes, admin, iot,
    admin_extended, meters, beeyield, pollination, inspections, reports, harvests, tasks,
    settings, payments, labels, bluetooth, measurements,
    requests, image_analysis, acoustic, routing, forage, ai, integrations, usb_hub, reference_library,
    yield_forecast, sensors, ceba_ai, dashboard_command, whatsapp_ceba_ai, shop_ceba,
    kitchen_webhook, field_ops, admin_ai_traffic,
)



api_router = APIRouter()

# CEBA AI Multi-Tenant Scoped Context Engine (PRD v2.4)
api_router.include_router(ceba_ai.router, prefix="/ceba", tags=["CEBA AI Multi-Tenant"])
api_router.include_router(shop_ceba.router, prefix="/shop/ceba", tags=["Shop CEBA AI"])
api_router.include_router(whatsapp_ceba_ai.router, tags=["WhatsApp CEBA AI"])
api_router.include_router(kitchen_webhook.router, tags=["CEBA Kitchen Webhooks"])
api_router.include_router(field_ops.router, tags=["CEBA Field Ops"])
api_router.include_router(admin_ai_traffic.router, tags=["AI Crawler Traffic & Supervisor"])
api_router.include_router(dashboard_command.router, prefix="/dashboard", tags=["BeeYield Dashboard Command Center"])

# Labels endpoint
api_router.include_router(labels.router, prefix="/labels", tags=["Labels"])
api_router.include_router(labels.router, prefix="/beeyield/labels", tags=["Labels"])

# AI endpoints (Label Generator, etc.)
api_router.include_router(ai.router, prefix="/ai", tags=["AI"])

# Meters endpoint
api_router.include_router(meters.router, prefix="/meters", tags=["Meters"])

# BeeYield Dashboard (User-specific data)
api_router.include_router(beeyield.router, prefix="/beeyield", tags=["BeeYield Dashboard"])
# Harvests endpoints (Full CRUD for all users)
api_router.include_router(harvests.router, prefix="/harvests", tags=["Harvests"])
api_router.include_router(harvests.router, prefix="/beeyield/harvests", tags=["Harvests"])
# Tasks endpoints (Full CRUD for all users)
api_router.include_router(tasks.router, prefix="/tasks", tags=["Tasks"])
api_router.include_router(tasks.router, prefix="/beeyield/tasks", tags=["Tasks"])


api_router.include_router(reference_library.public_router, prefix="/beeyield/health", tags=["BeeYield Health Guide"])
api_router.include_router(yield_forecast.router, prefix="/beeyield/yield-forecast", tags=["Yield Forecast"])
api_router.include_router(bluetooth.router, prefix="/beeyield/bluetooth", tags=["Bluetooth"])
api_router.include_router(requests.router, prefix="/beeyield/requests", tags=["Support Requests"])
api_router.include_router(notes.router, prefix="/beeyield/notes", tags=["Notes"])

# OAuth integrations (QuickBooks / Shopify)
api_router.include_router(integrations.router, prefix="/integrations", tags=["Integrations"])

# USB hub (hardware pairing/sync sessions)
api_router.include_router(usb_hub.router, prefix="/hub", tags=["USB Hub"])


# Precision Pollination endpoint
api_router.include_router(pollination.router, prefix="/pollination", tags=["Precision Pollination"])

# Inspections endpoint
api_router.include_router(inspections.router, prefix="/inspections", tags=["Inspections"])
api_router.include_router(inspections.router, prefix="/beeyield/inspections", tags=["Inspections"])




# IoT endpoint
api_router.include_router(iot.router, prefix="/iot", tags=["IoT"])
api_router.include_router(sensors.router, prefix="/sensors", tags=["Sensors"])
api_router.include_router(sensors.router, prefix="/beeyield/sensors", tags=["Sensors"])

# Measurements (time-series, disease radar, land metrics)
api_router.include_router(measurements.router, prefix="/measurements", tags=["Measurements"])

# Core business endpoints
api_router.include_router(company.router, prefix="/company", tags=["Company"])
api_router.include_router(traceability.router, prefix="/traceability", tags=["Traceability"])
api_router.include_router(shop.router, prefix="/shop", tags=["Shop"])

# Payments (Stripe)
api_router.include_router(payments.router, prefix="/payments/stripe", tags=["Payments"])

# Services endpoints
api_router.include_router(services.router, prefix="/services", tags=["Services"])

# Content & CMS
api_router.include_router(blog.router, prefix="/blog", tags=["Blog"])
api_router.include_router(media.router, prefix="/media", tags=["Media"])

# Careers & Jobs (both paths for compatibility)
api_router.include_router(careers.router, prefix="/careers", tags=["Careers"])
api_router.include_router(jobs.router, prefix="/jobs", tags=["Jobs"])

# Forms & Contact
api_router.include_router(contact.router, prefix="/contact", tags=["Contact"])
api_router.include_router(forms.router, prefix="/forms", tags=["Forms"])

# Auth
api_router.include_router(auth.router, prefix="/auth", tags=["Auth"])

# Settings
api_router.include_router(settings.router, prefix="/settings", tags=["Settings"])

# Image Analysis
api_router.include_router(image_analysis.router, prefix="/image", tags=["Image Analysis"])

# Acoustic Analysis (Kaggle Remote Brain)
api_router.include_router(acoustic.router, prefix="/acoustic", tags=["Acoustic Analysis"])

# Economic Routing Planner
api_router.include_router(routing.router, prefix="/routing", tags=["Routing"])

# Forage & Weather Intelligence
api_router.include_router(forage.router, prefix="/forage", tags=["Forage Analysis"])
api_router.include_router(forage.router, prefix="/beeyield/forage", tags=["BeeYield Forage Analysis"])

# Reports Engine (PRD API spec: /api/v1/reports/generate)
api_router.include_router(reports.router, prefix="/reports", tags=["Reports Engine"])
api_router.include_router(reports.router, prefix="/beeyield/reports", tags=["Reports Engine"])

# Notes
api_router.include_router(notes.router, prefix="/notes", tags=["Notes"])

# Admin
api_router.include_router(admin.router, prefix="/admin", tags=["Admin"])
api_router.include_router(reference_library.admin_router, prefix="/admin/reference-library", tags=["Reference Library"])

# Admin Extended (Activity Logs, Documents, Payments, Tracing History)
api_router.include_router(admin_extended.router, prefix="/admin", tags=["Admin Extended"])

# Stats endpoint at root level
@api_router.get("/stats/impact")
async def get_impact_stats():
    """
    Get overall impact statistics.
    Dynamics: Tries to fetch from company_stats, falls back to real-time aggregation.
    """
    from app.db.supabase_db import db_select
    
    try:
        stats = await db_select("company_stats")
        if stats:
            return {
                "total_honey_kg": next((s["stat_value"] for s in stats if s["stat_key"] == "honey_produced"), "50,000+"),
                "hive_count": next((s["stat_value"] for s in stats if s["stat_key"] == "hives_managed"), "184"),
                "beekeepers": next((s["stat_value"] for s in stats if s["stat_key"] == "beekeepers_trained"), "500+"),
                "farmers_served": next((s["stat_value"] for s in stats if s["stat_key"] == "farmers_supported"), "1,200+"),
                "acres_pollinated": next((s["stat_value"] for s in stats if s["stat_key"] == "acres_pollinated"), "5")
            }
    except Exception:
        pass
    
    # Dynamic Fallback: Calculate from real data
    try:
        harvest_data = await db_select("harvests")
        total_kg = sum(float(h.get("quantity_kg", 0)) for h in harvest_data)
        
        hive_data = await db_select("hives")
        hive_count = len(hive_data)
        
        farmer_data = await db_select("farmers")
        farmer_count = len(farmer_data)
        
        return {
            "total_honey_kg": f"{int(total_kg)}kg" if total_kg > 0 else "0kg",
            "hive_count": str(hive_count) if hive_count > 0 else "0",
            "beekeepers": str(farmer_count) if farmer_count > 0 else "0",
            "farmers_served": "0", # Placeholder for CRM linkage
            "acres_pollinated": "0"
        }
    except Exception:
        return {
            "total_honey_kg": "0kg",
            "hive_count": "0",
            "beekeepers": "0",
            "farmers_served": "0",
            "acres_pollinated": "0"
        }


@api_router.get("/health")
def health_check():
    """
    Health check endpoint.
    """
    return {"status": "ok", "message": "BeeYield Backend is running smoothly"}


@api_router.get("/")
def api_root():
    """
    API root with available endpoints.
    """
    return {
        "message": "BeeYield API v1",
        "endpoints": {
            "company": "/api/v1/company",
            "traceability": "/api/v1/traceability",
            "shop": "/api/v1/shop",
            "services": "/api/v1/services",
            "blog": "/api/v1/blog",
            "careers": "/api/v1/careers",
            "jobs": "/api/v1/jobs",
            "contact": "/api/v1/contact",
            "contact_message": "/api/v1/contact/message",
            "newsletter": "/api/v1/contact/newsletter",
            "notes": "/api/v1/notes",
            "inspections": "/api/v1/inspections",
            "stats": "/api/v1/stats/impact"
        },
        "docs": "/docs"
    }
