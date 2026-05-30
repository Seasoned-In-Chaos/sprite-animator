from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import init_db
from app.ml.gpu_detect import gpu_status
from app.api import projects, upload, ml, system, export

logger = structlog.get_logger()


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.ensure_dirs()
    await init_db()
    logger.info("database_initialized", db=str(settings.data_dir / "sprite-animator.db"))

    gpu_status.detect()
    logger.info(
        "gpu_detected",
        gpu_type=gpu_status.gpu_type,
        gpu_available=gpu_status.gpu_available,
    )

    yield
    logger.info("shutdown")


app = FastAPI(
    title="Sprite Animator",
    version="1.0.0",
    description="Self-hosted 2D sprite rigging and animation tool",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url, "http://localhost:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router, prefix="/api", tags=["system"])
app.include_router(projects.router, prefix="/api/projects", tags=["projects"])
app.include_router(upload.router, prefix="/api", tags=["upload"])
app.include_router(ml.router, prefix="/api/ml", tags=["ml"])
app.include_router(export.router, prefix="/api/exports", tags=["exports"])
