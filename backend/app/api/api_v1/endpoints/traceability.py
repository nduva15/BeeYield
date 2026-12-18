import logging
import re
from typing import Optional, Any
from fastapi import APIRouter, HTTPException, Request, BackgroundTasks, Depends
from app.core import security
from app.schemas import traceability as schemas
from app.services import traceability_service
from app.blockchain.honey_chain import honey_blockchain

logger = logging.getLogger(__name__)

router = APIRouter()

def get_token(request: Request) -> Optional[str]:
    """Extract raw token from Authorization header"""
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header.split(" ")[1]
    return None

@router.get("/code/{code}", response_model=schemas.TraceResponse)
async def get_trace_by_code(code: str, request: Request, background_tasks: BackgroundTasks, token: Optional[str] = Depends(get_token)):
    """
    Public endpoint to trace honey by its batch code (e.g. from jar).
    Returns full journey: Farmer -> Apiary -> Hive -> Harvest -> Processing.
    """
    # Enforce: only new 2026 season batches are eligible for active retail scanning
    pre_2026 = re.search(r"20(1\d|2[0-5])", code)
    if pre_2026:
        raise HTTPException(
            status_code=400,
            detail=f"Batch Archive Policy: Only new 2026 season batches (60kg season yield) can be scanned. Batches from {pre_2026.group(0)} and earlier are already sold and archived.",
        )

    try:
        result = await traceability_service.get_trace_journey(code, token=token)

        if result:
            harvest_date = str(result.harvest_date or "")
            if harvest_date and not harvest_date.startswith("2026"):
                raise HTTPException(
                    status_code=400,
                    detail="Batch Archive Policy: This batch is from an earlier season that was already sold. Only 2026 season batches (60kg active reserve) are available for verification.",
                )
            return result

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Internal error while tracing batch '%s': %s", code, exc)
        raise HTTPException(
            status_code=500,
            detail="Internal error while tracing batch.",
        )

    raise HTTPException(status_code=404, detail=f"Traceability code '{code}' not found. Please verify the code on your jar.")

@router.get("/chain", response_model=dict[str, Any])
def get_blockchain_status():
    """
    Get current status and stats of the BeeYield Blockchain.
    Transparency endpoint.
    """
    return {
        "status": "active",
        "stats": honey_blockchain.get_chain_stats(),
        "latest_blocks": honey_blockchain.get_chain_history(limit=5)
    }

@router.post("/farmers", response_model=dict[str, Any])
async def create_farmer(
    farmer_in: schemas.FarmerCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token),
):
    """Register a new farmer/beekeeper."""
    return await traceability_service.register_farmer(farmer_in, token=token)

@router.post("/apiaries", response_model=dict[str, Any])
async def create_apiary(
    apiary_in: schemas.ApiaryCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token),
):
    """Register a new apiary location."""
    return await traceability_service.register_apiary(apiary_in, token=token)

@router.post("/hives", response_model=dict[str, Any])
async def create_hive(
    hive_in: schemas.HiveCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token),
):
    """Register a new hive."""
    return await traceability_service.register_hive(hive_in, token=token)

@router.post("/sensors", response_model=dict[str, Any])
async def record_sensor_data(
    sensor_in: schemas.HiveSensorData,
    current_user: dict = Depends(security.get_current_user),
):
    """Record IoT sensor data for a hive."""
    return traceability_service.record_sensor_data(sensor_in)

@router.post("/harvests", response_model=dict[str, Any])
async def record_harvest(
    harvest_in: schemas.HarvestCreate,
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token),
):
    """Record a harvest."""
    return await traceability_service.record_harvest(harvest_in, token=token)

@router.get("/harvests", response_model=list[dict[str, Any]])
async def get_harvests(limit: int = 100, token: Optional[str] = Depends(get_token)):
    """Get all harvests with full joined data for dashboard."""
    return await traceability_service.get_all_harvests(limit=limit, token=token)

@router.get("/apiaries", response_model=list[dict[str, Any]])
async def get_apiaries(limit: int = 100, token: Optional[str] = Depends(get_token)):
    """Get all apiaries."""
    return await traceability_service.get_all_apiaries(limit=limit, token=token)

@router.get("/hives", response_model=list[dict[str, Any]])
async def get_hives(limit: int = 100, token: Optional[str] = Depends(get_token)):
    """Get all hives."""
    return await traceability_service.get_all_hives(limit=limit, token=token)

@router.post("/batches", response_model=dict[str, Any])
async def create_batch(
    batch_in: dict[str, Any],
    current_user: dict = Depends(security.get_current_user),
    token: Optional[str] = Depends(get_token),
):
    """Create a final product batch."""
    return await traceability_service.create_batch(batch_in, token=token)

@router.get("/batches", response_model=list[dict[str, Any]])
async def get_batches(limit: int = 100, year: Optional[int] = 2026, token: Optional[str] = Depends(get_token)):
    """Get active honey batches (defaulting strictly to 2026 season)."""
    return await traceability_service.get_all_batches(limit=limit, token=token, year=year or 2026)


@router.get("/public-batches", response_model=list[dict[str, Any]])
async def get_public_batches(
    owner_name: str = "Timothy Nduva",
    verified_only: bool = True,
    limit: int = 60,
    token: Optional[str] = Depends(get_token),
):
    """Get deterministic public traceability batches filtered to 2026 season (60kg active reserve)."""
    return await traceability_service.get_public_batches(
        owner_name=owner_name,
        verified_only=verified_only,
        limit=limit,
        token=token,
    )


# ==================== POLYGON BLOCKCHAIN ENDPOINTS ====================

@router.get("/polygon/status", response_model=dict[str, Any])
def get_polygon_status():
    """
    Get Polygon network connection status.
    Returns network info, connection state, and cached anchor count.
    """
    from app.services.polygon_service import polygon_service
    return polygon_service.get_network_status()


@router.get("/polygon/verify/{batch_code}", response_model=dict[str, Any])
def verify_on_polygon(batch_code: str):
    """
    Verify a batch's anchoring status on the Polygon blockchain.
    Returns verification details including tx hash and PolygonScan URL.
    """
    from app.services.polygon_service import polygon_service
    return polygon_service.verify_batch_on_chain(batch_code)


@router.post("/polygon/anchor/{batch_code}", response_model=dict[str, Any])
def anchor_to_polygon(
    batch_code: str,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(security.get_current_user),
):
    """
    Manually anchor a batch hash to the Polygon blockchain.
    This creates an immutable public record of the batch.
    """
    from app.services.polygon_service import polygon_service
    
    # Get batch data from HoneyChain
    trace_result = honey_blockchain.trace_batch(batch_code)
    
    if not trace_result.get('found'):
        raise HTTPException(status_code=404, detail=f"Batch '{batch_code}' not found in HoneyChain")
    
    # Compute hash from batch data
    batch_data = trace_result.get('batch_details', {})
    data_hash = polygon_service.compute_batch_hash(batch_code, batch_data)
    
    # Anchor to Polygon
    result = polygon_service.anchor_batch_hash(
        batch_code=batch_code,
        data_hash=data_hash,
        metadata={
            "honeychain_block": trace_result.get('block_hash'),
            "honey_type": batch_data.get('honey_type'),
            "farmer_id": batch_data.get('farmer_id')
        }
    )
    
    return result


@router.get("/polygon/anchors", response_model=list[dict[str, Any]])
def get_all_polygon_anchors(limit: int = 50):
    """
    Get all batches anchored to Polygon.
    Returns list of anchored batches with their verification details.
    """
    from app.services.polygon_service import polygon_service
    return polygon_service.get_all_anchors(limit=limit)
