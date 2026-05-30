import uuid
import shutil
from pathlib import Path

from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from PIL import Image

from app.config import settings
from app.database import get_db
from app.models import Project, ProjectImage

router = APIRouter()

ALLOWED_TYPES = {"image/png", "image/jpeg", "image/webp"}
ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


def _validate_image(file: UploadFile) -> None:
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            400,
            f"Unsupported format: {file.content_type}. Use PNG, JPG, or WebP.",
        )

    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported file extension: {ext}")


async def _save_and_record(
    project_id: str,
    file: UploadFile,
    image_type: str,
    db: AsyncSession,
) -> ProjectImage:
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    upload_dir = settings.uploads_dir / project_id
    upload_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename or "").suffix.lower() or ".png"
    filename = f"{image_type}{ext}"
    dest = upload_dir / filename

    contents = await file.read()
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if len(contents) > max_bytes:
        raise HTTPException(400, f"File too large. Max {settings.max_upload_size_mb}MB.")

    with open(dest, "wb") as f:
        f.write(contents)

    with Image.open(dest) as img:
        width, height = img.size

    if width > settings.max_image_dimension or height > settings.max_image_dimension:
        dest.unlink(missing_ok=True)
        raise HTTPException(
            400,
            f"Image too large: {width}x{height}. Max dimension: {settings.max_image_dimension}px.",
        )

    existing = await db.execute(
        select(ProjectImage).where(
            ProjectImage.project_id == project_id,
            ProjectImage.image_type == image_type,
        )
    )
    old = existing.scalar_one_or_none()
    if old:
        old_path = settings.data_dir / old.file_path
        if old_path.exists():
            old_path.unlink()
        await db.delete(old)

    rel_path = f"uploads/{project_id}/{filename}"
    record = ProjectImage(
        project_id=project_id,
        image_type=image_type,
        file_path=rel_path,
        width=width,
        height=height,
        file_size=len(contents),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return record


@router.post("/projects/{project_id}/upload", response_model=dict)
async def upload_image(
    project_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    _validate_image(file)
    record = await _save_and_record(project_id, file, "original", db)
    return {
        "id": record.id,
        "image_type": record.image_type,
        "file_path": record.file_path,
        "width": record.width,
        "height": record.height,
    }


@router.get("/projects/{project_id}/image/{image_type}")
async def get_image(project_id: str, image_type: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(ProjectImage).where(
            ProjectImage.project_id == project_id,
            ProjectImage.image_type == image_type,
        )
    )
    record = result.scalar_one_or_none()
    if not record:
        raise HTTPException(404, f"Image type '{image_type}' not found for project")

    file_path = settings.data_dir / record.file_path
    if not file_path.exists():
        raise HTTPException(404, "Image file missing on disk")

    from fastapi.responses import FileResponse
    return FileResponse(file_path, media_type="image/png")


@router.put("/projects/{project_id}/replace-image", response_model=dict)
async def replace_image(
    project_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    _validate_image(file)
    record = await _save_and_record(project_id, file, "original", db)
    return {
        "id": record.id,
        "image_type": record.image_type,
        "file_path": record.file_path,
        "width": record.width,
        "height": record.height,
    }
