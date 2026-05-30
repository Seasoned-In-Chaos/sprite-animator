from __future__ import annotations

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: str = ""


class ProjectUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = None


class ProjectOut(BaseModel):
    id: str
    name: str
    description: str
    created_at: str
    updated_at: str

    model_config = {"from_attributes": True}


class ProjectDetail(ProjectOut):
    joints: Optional[list[dict]] = None
    joint_source: Optional[str] = None
    images: list[ImageOut] = []
    animations: list[AnimationOut] = []


class ImageOut(BaseModel):
    id: str
    image_type: str
    file_path: str
    width: int
    height: int
    file_size: int

    model_config = {"from_attributes": True}


class JointData(BaseModel):
    x: float
    y: float
    confidence: float = 1.0


class JointsInput(BaseModel):
    joints: list[JointData]
    source: str = "manual"


class JointsOut(BaseModel):
    id: str
    joints: list[JointData]
    source: str
    created_at: str


class AnimationOut(BaseModel):
    id: str
    clip_name: str
    is_custom: bool
    keyframes: Optional[dict] = None

    model_config = {"from_attributes": True}


class ExportRequest(BaseModel):
    format: str = Field(..., pattern="^(png_json|unity|godot|phaser|gif|frames_zip)$")
    clip_name: str = "idle"
    frame_count: int = Field(8, ge=1, le=240)
    cols: int = Field(4, ge=1, le=32)
    frame_w: int = Field(256, ge=16, le=1024)
    frame_h: int = Field(256, ge=16, le=1024)
    padding: int = Field(2, ge=0, le=16)


class ExportOut(BaseModel):
    id: str
    export_format: str
    clip_name: str
    file_path: str
    file_size: int
    created_at: str

    model_config = {"from_attributes": True}


class MLStatus(BaseModel):
    available: bool
    gpu: dict
    models: dict
    ml_mode: str
    model_config = {"extra": "ignore"}


class HealthResponse(BaseModel):
    status: str = "ok"
    version: str = "1.0.0"
    ml: MLStatus


class SSEProgress(BaseModel):
    step: str
    progress: int
    message: str


class PipelineStep(BaseModel):
    step: str
    action: str = "run"
    options: dict = {}
