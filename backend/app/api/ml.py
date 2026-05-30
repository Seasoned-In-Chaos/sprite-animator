import asyncio
import json
import time
import base64
from io import BytesIO
from pathlib import Path

from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import Project, ProjectImage, ProjectJoint
from app.ml.gpu_detect import gpu_status
from app.schemas import MLStatus

router = APIRouter()

_ml_models: dict = {}


def _discover_model_files() -> dict:
    discovered = {}
    models_dir = settings.models_dir
    if models_dir.exists():
        for f in sorted(models_dir.iterdir()):
            if f.is_file() and f.suffix in ('.onnx', '.pt', '.pth', '.tflite', '.wasm'):
                name = f.stem
                discovered[name] = {
                    "file": f.name,
                    "size_mb": round(f.stat().st_size / (1024 * 1024), 1),
                    "status": "loaded" if name in _ml_models or any(name in k for k in _ml_models) else "available",
                }
    return discovered


def _get_ml_status() -> MLStatus:
    built_in = {
        "movenet": "loaded" if "movenet" in _ml_models else "not_loaded",
        "rembg": "loaded" if "rembg" in _ml_models else "not_loaded",
    }
    discovered = _discover_model_files()
    return MLStatus(
        available=True,
        gpu=gpu_status.to_dict(),
        models={**built_in, **discovered},
        ml_mode=settings.ml_mode,
    )


@router.get("/status", response_model=MLStatus)
async def ml_status():
    return _get_ml_status()


def _sse_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@router.post("/remove-bg")
async def remove_bg(
    file: UploadFile = File(...),
):
    if "rembg" not in _ml_models:
        try:
            from rembg import new_session as rembg_session
            _ml_models["rembg"] = rembg_session("u2net")
        except Exception as e:
            raise HTTPException(503, f"REMBG model not available: {e}")

    contents = await file.read()

    async def generate():
        yield _sse_event("progress", {"step": "bg_removal", "progress": 10, "message": "Loading image..."})
        await asyncio.sleep(0.01)

        from rembg import remove as rembg_remove
        from PIL import Image as PILImage

        yield _sse_event("progress", {"step": "bg_removal", "progress": 30, "message": "Removing background..."})

        input_img = PILImage.open(BytesIO(contents))
        loop = asyncio.get_event_loop()

        t0 = time.time()
        output_img = await loop.run_in_executor(
            None,
            lambda: rembg_remove(input_img, session=_ml_models["rembg"]),
        )
        elapsed = int((time.time() - t0) * 1000)

        yield _sse_event("progress", {"step": "bg_removal", "progress": 80, "message": "Encoding result..."})
        await asyncio.sleep(0.01)

        buf = BytesIO()
        output_img.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")

        yield _sse_event("progress", {"step": "bg_removal", "progress": 100, "message": "Done"})
        yield _sse_event("result", {
            "imageData": f"data:image/png;base64,{b64}",
            "method": "server-rembg",
            "timingMs": elapsed,
            "gpuUsed": gpu_status.gpu_available,
        })

    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/detect-pose")
async def detect_pose(
    file: UploadFile = File(...),
):
    if "movenet" not in _ml_models:
        try:
            import onnxruntime as ort
            model_path = settings.models_dir / "movenet_singlepose_lightning_4.onnx"
            if not model_path.exists():
                raise HTTPException(
                    503,
                    f"MoveNet model not found at {model_path}. Run scripts/download_models.py first.",
                )
            _ml_models["movenet"] = ort.InferenceSession(
                str(model_path),
                providers=gpu_status.get_onnx_provider(),
            )
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(503, f"MoveNet model load failed: {e}")

    contents = await file.read()

    async def generate():
        import numpy as np
        from PIL import Image as PILImage

        yield _sse_event("progress", {"step": "pose_detection", "progress": 10, "message": "Loading image..."})
        await asyncio.sleep(0.01)

        img = PILImage.open(BytesIO(contents)).convert("RGB")
        orig_w, orig_h = img.size

        yield _sse_event("progress", {"step": "pose_detection", "progress": 30, "message": "Preprocessing..."})

        input_size = 192
        resized = img.resize((input_size, input_size), PILImage.BILINEAR)
        input_arr = np.array(resized, dtype=np.float32)
        input_arr = input_arr.reshape(1, input_size, input_size, 3)

        yield _sse_event("progress", {"step": "pose_detection", "progress": 50, "message": "Running MoveNet..."})

        session = _ml_models["movenet"]
        input_name = session.get_inputs()[0].name
        loop = asyncio.get_event_loop()

        t0 = time.time()
        outputs = await loop.run_in_executor(
            None,
            lambda: session.run(None, {input_name: input_arr}),
        )
        elapsed = int((time.time() - t0) * 1000)

        keypoints = outputs[0][0][0]

        MOVENET_KEYPOINTS = [
            "nose", "left_eye", "right_eye", "left_ear", "right_ear",
            "left_shoulder", "right_shoulder", "left_elbow", "right_elbow",
            "left_wrist", "right_wrist", "left_hip", "right_hip",
            "left_knee", "right_knee", "left_ankle", "right_ankle",
        ]

        JOINT_MAP = {
            "nose": ("head", 0),
            "left_shoulder": ("left_shoulder", 5),
            "right_shoulder": ("right_shoulder", 6),
            "left_elbow": ("left_elbow", 7),
            "right_elbow": ("right_elbow", 8),
            "left_wrist": ("left_wrist", 9),
            "right_wrist": ("right_wrist", 10),
            "left_hip": ("left_hip", 11),
            "right_hip": ("right_hip", 12),
            "left_knee": ("left_knee", 13),
            "right_knee": ("right_knee", 14),
            "left_ankle": ("left_ankle", 15),
        }

        yield _sse_event("progress", {"step": "pose_detection", "progress": 80, "message": "Mapping joints..."})

        joints = []
        warnings = []

        left_shoulder = right_shoulder = left_hip = right_hip = nose = None

        left_shoulder = right_shoulder = left_hip = right_hip = nose = None
        neck_x = neck_y = None

        for kp_idx, kp_data in enumerate(keypoints):
            y_norm, x_norm, conf = float(kp_data[0]), float(kp_data[1]), float(kp_data[2])
            kp_name = MOVENET_KEYPOINTS[kp_idx]

            if kp_name in JOINT_MAP:
                joint_name, joint_idx = JOINT_MAP[kp_name]
                x_px = x_norm * orig_w
                y_px = y_norm * orig_h

                while len(joints) <= joint_idx:
                    joints.append({"x": 0, "y": 0, "confidence": 0, "name": ""})

                joints[joint_idx] = {
                    "x": round(x_px, 1),
                    "y": round(y_px, 1),
                    "confidence": round(conf, 3),
                    "name": joint_name,
                }

                if kp_name == "left_shoulder":
                    left_shoulder = (x_px, y_px)
                elif kp_name == "right_shoulder":
                    right_shoulder = (x_px, y_px)
                elif kp_name == "left_hip":
                    left_hip = (x_px, y_px)
                elif kp_name == "right_hip":
                    right_hip = (x_px, y_px)
                elif kp_name == "nose":
                    nose = (x_px, y_px)

        if left_shoulder and right_shoulder:
            neck_x = (left_shoulder[0] + right_shoulder[0]) / 2
            neck_y = (left_shoulder[1] + right_shoulder[1]) / 2
            joints.insert(2, {"x": round(neck_x, 1), "y": round(neck_y, 1), "confidence": 0.9, "name": "neck"})

        if left_hip and right_hip:
            hip_x = (left_hip[0] + right_hip[0]) / 2
            hip_y = (left_hip[1] + right_hip[1]) / 2
            joints.append({"x": round(hip_x, 1), "y": round(hip_y, 1), "confidence": 0.9, "name": "hip_center"})

        if nose and left_shoulder and right_shoulder:
            head_x = nose[0]
            head_y = nose[1] - abs(right_shoulder[1] - nose[1]) * 0.3
            joints.insert(1, {"x": round(head_x, 1), "y": round(head_y, 1), "confidence": 0.7, "name": "head"})

            head_top_y = nose[1] - abs(right_shoulder[1] - nose[1]) * 0.8
            joints.insert(0, {"x": round(head_x, 1), "y": round(head_top_y, 1), "confidence": 0.6, "name": "head_top"})

        if neck_x is not None and left_hip and right_hip:
            spine_x = neck_x
            spine_y = (neck_y + (left_hip[1] + right_hip[1]) / 2) / 2
            joints.append({"x": round(spine_x, 1), "y": round(spine_y, 1), "confidence": 0.8, "name": "spine_mid"})

        yield _sse_event("progress", {"step": "pose_detection", "progress": 100, "message": "Done"})
        yield _sse_event("result", {
            "joints": joints[:18],
            "method": "server-movenet-onnx",
            "timingMs": elapsed,
            "gpuUsed": gpu_status.gpu_available,
            "warnings": warnings,
        })

    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/process-pipeline")
async def process_pipeline(
    project_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    async def generate():
        yield _sse_event("progress", {"step": "upload", "progress": 10, "message": "Processing upload..."})
        contents = await file.read()

        from PIL import Image as PILImage
        img = PILImage.open(BytesIO(contents))
        orig_w, orig_h = img.size

        yield _sse_event("progress", {"step": "upload", "progress": 100, "message": "Upload complete"})

        if settings.ml_mode != "browser-only":
            try:
                if "rembg" not in _ml_models:
                    from rembg import new_session as rembg_session
                    _ml_models["rembg"] = rembg_session("u2net")

                yield _sse_event("progress", {"step": "bg_removal", "progress": 20, "message": "Removing background (server)..."})
                from rembg import remove as rembg_remove

                loop = asyncio.get_event_loop()
                clean_img = await loop.run_in_executor(
                    None,
                    lambda: rembg_remove(img, session=_ml_models["rembg"]),
                )

                clean_dir = settings.uploads_dir / project_id
                clean_dir.mkdir(parents=True, exist_ok=True)
                clean_path = clean_dir / "clean.png"
                clean_img.save(str(clean_path), format="PNG")

                record = ProjectImage(
                    project_id=project_id,
                    image_type="clean",
                    file_path=f"uploads/{project_id}/clean.png",
                    width=clean_img.width,
                    height=clean_img.height,
                    file_size=clean_path.stat().st_size,
                )
                db.add(record)
                await db.commit()

                yield _sse_event("progress", {"step": "bg_removal", "progress": 100, "message": "Background removed"})
            except Exception as e:
                yield _sse_event("warning", {"step": "bg_removal", "message": f"Server BG removal failed: {e}. Use browser fallback."})

        if settings.ml_mode != "browser-only":
            try:
                if "movenet" not in _ml_models:
                    import onnxruntime as ort
                    model_path = settings.models_dir / "movenet_singlepose_lightning_4.onnx"
                    if model_path.exists():
                        _ml_models["movenet"] = ort.InferenceSession(
                            str(model_path),
                            providers=gpu_status.get_onnx_provider(),
                        )

                if "movenet" in _ml_models:
                    yield _sse_event("progress", {"step": "pose_detection", "progress": 30, "message": "Detecting pose (server)..."})

                    import numpy as np
                    input_size = 192
                    resized = img.resize((input_size, input_size), PILImage.BILINEAR)
                    input_arr = np.array(resized, dtype=np.float32).reshape(1, input_size, input_size, 3)

                    session = _ml_models["movenet"]
                    input_name = session.get_inputs()[0].name
                    outputs = await loop.run_in_executor(
                        None, lambda: session.run(None, {input_name: input_arr})
                    )

                    yield _sse_event("progress", {"step": "pose_detection", "progress": 100, "message": "Pose detected"})
                    yield _sse_event("complete", {"status": "success", "steps_completed": ["upload", "bg_removal", "pose_detection"]})
                    return

            except Exception as e:
                yield _sse_event("warning", {"step": "pose_detection", "message": f"Server pose detection failed: {e}. Use browser fallback."})

        yield _sse_event("complete", {"status": "partial", "message": "Some steps need browser fallback"})

    return StreamingResponse(generate(), media_type="text/event-stream")
