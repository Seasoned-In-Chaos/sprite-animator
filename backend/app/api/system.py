from fastapi import APIRouter
from app.ml.gpu_detect import gpu_status
from app.schemas import HealthResponse, MLStatus
from app.config import settings

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
async def health_check():
    ml_status = MLStatus(
        available=True,
        gpu=gpu_status.to_dict(),
        models={"movenet": "not_loaded", "rembg": "not_loaded"},
        ml_mode=settings.ml_mode,
    )
    return HealthResponse(status="ok", version="1.0.0", ml=ml_status)


@router.get("/config")
async def get_config():
    return {
        "ml_mode": settings.ml_mode,
        "gpu_preference": settings.gpu_preference,
        "gpu_detected": gpu_status.to_dict(),
        "max_upload_size_mb": settings.max_upload_size_mb,
        "max_image_dimension": settings.max_image_dimension,
        "max_export_frames": settings.max_export_frames,
    }
