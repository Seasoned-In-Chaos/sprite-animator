import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import Project, ProjectImage, ProjectExport
from app.schemas import ExportRequest, ExportOut
from app.exporters.spritesheet import SpritesheetExporter
from app.exporters.unity import UnityExporter
from app.exporters.godot import GodotExporter
from app.exporters.phaser import PhaserExporter
from app.exporters.gif import GIFExporter
from app.exporters.frames_zip import FramesZipExporter

router = APIRouter()

EXPORTERS = {
    "png_json": SpritesheetExporter,
    "unity": UnityExporter,
    "godot": GodotExporter,
    "phaser": PhaserExporter,
    "gif": GIFExporter,
    "frames_zip": FramesZipExporter,
}


@router.post("/{project_id}/export", response_model=ExportOut)
async def create_export(
    project_id: str,
    req: ExportRequest,
    db: AsyncSession = Depends(get_db),
):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    exporter_cls = EXPORTERS.get(req.format)
    if not exporter_cls:
        raise HTTPException(400, f"Unsupported export format: {req.format}")

    export_dir = settings.exports_dir / project_id
    export_dir.mkdir(parents=True, exist_ok=True)

    frames_dir = settings.uploads_dir / project_id / "frames" / req.clip_name
    if not frames_dir.exists():
        frames_dir = None

    export_settings = {
        "frame_count": req.frame_count,
        "cols": req.cols,
        "frame_w": req.frame_w,
        "frame_h": req.frame_h,
        "padding": req.padding,
        "output_dir": export_dir,
    }

    try:
        exporter = exporter_cls()
        result = exporter.export(
            project_name=project.name.replace(" ", "_").lower(),
            clip_name=req.clip_name,
            frames_dir=frames_dir,
            settings=export_settings,
        )
    except Exception as e:
        raise HTTPException(500, f"Export generation failed: {str(e)}")

    primary_file = result.files[0] if result.files else None
    if not primary_file or not primary_file.exists():
        raise HTTPException(500, "Export produced no output file")

    rel_path = f"exports/{project_id}/{primary_file.name}"
    record = ProjectExport(
        project_id=project_id,
        export_format=req.format,
        clip_name=req.clip_name,
        settings_json=json.dumps(export_settings),
        file_path=rel_path,
        file_size=primary_file.stat().st_size,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    return ExportOut(
        id=record.id,
        export_format=record.export_format,
        clip_name=record.clip_name,
        file_path=record.file_path,
        file_size=record.file_size,
        created_at=record.created_at,
    )


@router.get("/{project_id}/exports", response_model=list[ExportOut])
async def list_exports(project_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(ProjectExport)
        .where(ProjectExport.project_id == project_id)
        .order_by(ProjectExport.created_at.desc())
    )
    return result.scalars().all()


@router.get("/{export_id}/download")
async def download_export(export_id: str, db: AsyncSession = Depends(get_db)):
    record = await db.get(ProjectExport, export_id)
    if not record:
        raise HTTPException(404, "Export not found")

    file_path = settings.data_dir / record.file_path
    if not file_path.exists():
        raise HTTPException(404, "Export file missing on disk")

    from fastapi.responses import FileResponse

    media_type = "application/zip" if file_path.suffix == ".zip" else "image/png"
    if file_path.suffix == ".json":
        media_type = "application/json"
    elif file_path.suffix == ".gif":
        media_type = "image/gif"

    return FileResponse(file_path, media_type=media_type, filename=file_path.name)
