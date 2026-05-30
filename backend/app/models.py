from __future__ import annotations

import uuid
from datetime import datetime, timezone
from sqlalchemy import String, Text, Integer, ForeignKey, text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[str] = mapped_column(String(30), default=_now)
    updated_at: Mapped[str] = mapped_column(String(30), default=_now, onupdate=_now)

    images: Mapped[list[ProjectImage]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    joints: Mapped[list[ProjectJoint]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    joint_history: Mapped[list[JointEditHistory]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    animations: Mapped[list[ProjectAnimation]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    exports: Mapped[list[ProjectExport]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )


class ProjectImage(Base):
    __tablename__ = "project_images"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    image_type: Mapped[str] = mapped_column(
        String(20), nullable=False
    )
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[str] = mapped_column(String(30), default=_now)

    project: Mapped[Project] = relationship(back_populates="images")


class ProjectJoint(Base):
    __tablename__ = "project_joints"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    joints_json: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[str] = mapped_column(String(30), default=_now)

    project: Mapped[Project] = relationship(back_populates="joints")


class JointEditHistory(Base):
    __tablename__ = "joint_edit_history"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    joints_json: Mapped[str] = mapped_column(Text, nullable=False)
    edit_type: Mapped[str] = mapped_column(String(20), nullable=False)
    edited_joints: Mapped[str] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(30), default=_now)

    project: Mapped[Project] = relationship(back_populates="joint_history")


class ProjectAnimation(Base):
    __tablename__ = "project_animations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    clip_name: Mapped[str] = mapped_column(String(50), nullable=False)
    is_custom: Mapped[int] = mapped_column(Integer, default=0)
    keyframes_json: Mapped[str] = mapped_column(Text, nullable=True)
    created_at: Mapped[str] = mapped_column(String(30), default=_now)

    project: Mapped[Project] = relationship(back_populates="animations")


class ProjectExport(Base):
    __tablename__ = "project_exports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    export_format: Mapped[str] = mapped_column(String(20), nullable=False)
    clip_name: Mapped[str] = mapped_column(String(50), nullable=False)
    settings_json: Mapped[str] = mapped_column(Text, nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[str] = mapped_column(String(30), default=_now)

    project: Mapped[Project] = relationship(back_populates="exports")


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text, nullable=False)
