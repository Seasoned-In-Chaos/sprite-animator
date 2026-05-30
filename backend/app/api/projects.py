import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, delete as sa_delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Project, ProjectImage, ProjectJoint, ProjectAnimation
from app.schemas import ProjectCreate, ProjectUpdate, ProjectOut, ProjectDetail, ImageOut, AnimationOut

router = APIRouter()


@router.get("", response_model=list[ProjectOut])
async def list_projects(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Project).order_by(Project.updated_at.desc()))
    return result.scalars().all()


@router.post("", response_model=ProjectOut, status_code=201)
async def create_project(data: ProjectCreate, db: AsyncSession = Depends(get_db)):
    project = Project(name=data.name, description=data.description)
    db.add(project)
    await db.commit()
    await db.refresh(project)
    return project


@router.get("/{project_id}", response_model=ProjectDetail)
async def get_project(project_id: str, db: AsyncSession = Depends(get_db)):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    joints_result = await db.execute(
        select(ProjectJoint)
        .where(ProjectJoint.project_id == project_id)
        .order_by(ProjectJoint.created_at.desc())
        .limit(1)
    )
    latest_joints = joints_result.scalar_one_or_none()

    images_result = await db.execute(
        select(ProjectImage).where(ProjectImage.project_id == project_id)
    )
    images = images_result.scalars().all()

    anims_result = await db.execute(
        select(ProjectAnimation).where(ProjectAnimation.project_id == project_id)
    )
    animations = anims_result.scalars().all()

    return ProjectDetail(
        id=project.id,
        name=project.name,
        description=project.description,
        created_at=project.created_at,
        updated_at=project.updated_at,
        joints=json.loads(latest_joints.joints_json) if latest_joints else None,
        joint_source=latest_joints.source if latest_joints else None,
        images=[ImageOut.model_validate(img) for img in images],
        animations=[
            AnimationOut(
                id=a.id,
                clip_name=a.clip_name,
                is_custom=bool(a.is_custom),
                keyframes=json.loads(a.keyframes_json) if a.keyframes_json else None,
            )
            for a in animations
        ],
    )


@router.put("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: str, data: ProjectUpdate, db: AsyncSession = Depends(get_db)
):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    if data.name is not None:
        project.name = data.name
    if data.description is not None:
        project.description = data.description

    await db.commit()
    await db.refresh(project)
    return project


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: str, db: AsyncSession = Depends(get_db)):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    await db.delete(project)
    await db.commit()


@router.get("/{project_id}/joints")
async def get_joints(project_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(ProjectJoint)
        .where(ProjectJoint.project_id == project_id)
        .order_by(ProjectJoint.created_at.desc())
        .limit(1)
    )
    joints = result.scalar_one_or_none()
    if not joints:
        return {"joints": None, "source": None}
    return {"joints": json.loads(joints.joints_json), "source": joints.source}


@router.put("/{project_id}/joints")
async def save_joints(
    project_id: str,
    data: dict,
    db: AsyncSession = Depends(get_db),
):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    joints_data = data.get("joints", [])
    source = data.get("source", "manual")

    joint_record = ProjectJoint(
        project_id=project_id,
        joints_json=json.dumps([j if isinstance(j, dict) else j for j in joints_data]),
        source=source,
    )
    db.add(joint_record)
    await db.commit()
    return {"status": "saved"}


@router.get("/{project_id}/joints/history")
async def get_joint_history(project_id: str, db: AsyncSession = Depends(get_db), limit: int = 50):
    from app.models import JointEditHistory

    result = await db.execute(
        select(JointEditHistory)
        .where(JointEditHistory.project_id == project_id)
        .order_by(JointEditHistory.created_at.desc())
        .limit(limit)
    )
    history = result.scalars().all()
    return [
        {
            "id": h.id,
            "joints": json.loads(h.joints_json),
            "edit_type": h.edit_type,
            "edited_joints": json.loads(h.edited_joints) if h.edited_joints else None,
            "created_at": h.created_at,
        }
        for h in history
    ]


@router.post("/{project_id}/joints/undo")
async def undo_joints(project_id: str, db: AsyncSession = Depends(get_db)):
    from app.models import JointEditHistory

    result = await db.execute(
        select(JointEditHistory)
        .where(JointEditHistory.project_id == project_id)
        .order_by(JointEditHistory.created_at.desc())
        .limit(2)
    )
    history = result.scalars().all()

    if len(history) < 2:
        raise HTTPException(400, "Nothing to undo")

    previous = history[1]
    joint_record = ProjectJoint(
        project_id=project_id,
        joints_json=previous.joints_json,
        source="undo",
    )
    db.add(joint_record)
    await db.delete(history[0])
    await db.commit()
    return {"joints": json.loads(previous.joints_json)}


@router.post("/{project_id}/joints/redo")
async def redo_joints(project_id: str, db: AsyncSession = Depends(get_db)):
    raise HTTPException(400, "No redo state available")
