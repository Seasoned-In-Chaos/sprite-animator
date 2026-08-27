import asyncio
import json
import time
import base64
import shutil
from urllib.request import Request as UrlRequest, urlopen
from io import BytesIO
from pathlib import Path

from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, Query, Request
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
_active_pose_model_id: str | None = None
_pose_inference_lock = asyncio.Semaphore(1)

DEFAULT_POSE_MODEL_ID = "movenet-onnx"
POSE_MODEL_PREFERENCE = ["movenet-onnx-fp16", "movenet-onnx-int8", DEFAULT_POSE_MODEL_ID]
MIN_MODEL_SIZE_BYTES = 500_000
POSE_MODELS = {
    "movenet-onnx": {
        "filename": "movenet_singlepose_lightning_4.onnx",
        "url": "https://huggingface.co/Xenova/movenet-singlepose-lightning/resolve/main/onnx/model.onnx?download=true",
    },
    "movenet-onnx-fp16": {
        "filename": "movenet_singlepose_lightning_4_fp16.onnx",
        "url": "https://huggingface.co/Xenova/movenet-singlepose-lightning/resolve/main/onnx/model_fp16.onnx?download=true",
    },
    "movenet-onnx-int8": {
        "filename": "movenet_singlepose_lightning_4_int8.onnx",
        "url": "https://huggingface.co/Xenova/movenet-singlepose-lightning/resolve/main/onnx/model_int8.onnx?download=true",
    },
}
MODEL_ALIASES = {"movenet": "movenet-onnx"}


def _resolve_pose_model_id(model_id: str) -> str:
    resolved = MODEL_ALIASES.get(model_id, model_id)
    if resolved not in POSE_MODELS:
        raise HTTPException(400, f"Unsupported pose model: {model_id}")
    return resolved


def _pose_model_path(model_id: str) -> Path:
    return settings.models_dir / POSE_MODELS[model_id]["filename"]


def _pose_model_state(model_id: str) -> str:
    if model_id in _ml_models:
        return "loaded"
    path = _pose_model_path(model_id)
    if path.exists() and path.stat().st_size > MIN_MODEL_SIZE_BYTES:
        return "available"
    return "not_downloaded"


def _preferred_pose_model_id() -> str:
    for model_id in POSE_MODEL_PREFERENCE:
        if _pose_model_state(model_id) in ("available", "loaded"):
            return model_id
    return DEFAULT_POSE_MODEL_ID


def _load_pose_model(model_id: str):
    global _active_pose_model_id

    if _active_pose_model_id != model_id:
        for pose_id in POSE_MODELS:
            _ml_models.pop(pose_id, None)
        _active_pose_model_id = model_id

    if model_id not in _ml_models:
        import onnxruntime as ort

        model_path = _pose_model_path(model_id)
        if not model_path.exists():
            raise HTTPException(
                503,
                f"MoveNet model not found at {model_path}. Download it from Settings > Models first.",
            )
        _ml_models[model_id] = ort.InferenceSession(
            str(model_path),
            providers=gpu_status.get_onnx_provider(),
        )
    return _ml_models[model_id]


def _get_ml_status() -> MLStatus:
    built_in = {
        "movenet": _pose_model_state(DEFAULT_POSE_MODEL_ID),
        "rembg": "loaded" if "rembg" in _ml_models else "not_loaded",
    }
    discovered = {model_id: _pose_model_state(model_id) for model_id in POSE_MODELS}
    return MLStatus(
        available=True,
        gpu=gpu_status.to_dict(),
        models={**built_in, **discovered},
        ml_mode=settings.ml_mode,
    )


@router.get("/status", response_model=MLStatus)
async def ml_status():
    return _get_ml_status()


@router.post("/models/{model_id}/download")
async def download_movenet_model(model_id: str):
    """Download and validate one server-side MoveNet ONNX variant."""
    model_id = _resolve_pose_model_id(model_id)
    model_info = POSE_MODELS[model_id]
    settings.models_dir.mkdir(parents=True, exist_ok=True)
    model_path = _pose_model_path(model_id)

    if model_path.exists() and model_path.stat().st_size > MIN_MODEL_SIZE_BYTES:
        return {
            "status": "already_present",
            "model": model_id,
            "filename": model_info["filename"],
            "size_mb": round(model_path.stat().st_size / (1024 * 1024), 1),
            "source": model_info["url"],
        }

    temp_path = model_path.with_suffix(".download")

    def download_and_validate() -> int:
        request = UrlRequest(model_info["url"], headers={"User-Agent": "sprite-animator"})
        with urlopen(request, timeout=180) as response, temp_path.open("wb") as output:
            shutil.copyfileobj(response, output)

        size = temp_path.stat().st_size
        if size <= MIN_MODEL_SIZE_BYTES:
            raise ValueError("Downloaded model is unexpectedly small")

        import onnxruntime as ort
        ort.InferenceSession(str(temp_path), providers=["CPUExecutionProvider"])
        return size

    try:
        size = await asyncio.to_thread(download_and_validate)
        temp_path.replace(model_path)
        _ml_models.pop(model_id, None)
        return {
            "status": "downloaded",
            "model": model_id,
            "filename": model_info["filename"],
            "size_mb": round(size / (1024 * 1024), 1),
            "source": model_info["url"],
        }
    except Exception as e:
        raise HTTPException(502, f"MoveNet model download failed: {e}") from e
    finally:
        temp_path.unlink(missing_ok=True)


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
    model: str = Query(DEFAULT_POSE_MODEL_ID),
):
    model_id = _resolve_pose_model_id(model)
    try:
        session = _load_pose_model(model_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(503, f"MoveNet model load failed: {e}") from e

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
        # The downloaded MoveNet ONNX export expects int32 input pixels.
        input_arr = np.array(resized, dtype=np.int32)
        input_arr = input_arr.reshape(1, input_size, input_size, 3)

        yield _sse_event("progress", {"step": "pose_detection", "progress": 50, "message": "Running MoveNet..."})

        input_name = session.get_inputs()[0].name
        loop = asyncio.get_event_loop()

        t0 = time.time()
        async with _pose_inference_lock:
            outputs = await loop.run_in_executor(
                None,
                lambda: session.run(None, {input_name: input_arr}),
            )
        elapsed = int((time.time() - t0) * 1000)
        providers = session.get_providers()
        gpu_used = any(p in providers for p in ("CUDAExecutionProvider", "TensorrtExecutionProvider"))

        keypoints = outputs[0][0][0]

        yield _sse_event("progress", {"step": "pose_detection", "progress": 80, "message": "Mapping joints..."})

        keypoint_names = [
            "nose", "left_eye", "right_eye", "left_ear", "right_ear",
            "left_shoulder", "right_shoulder", "left_elbow", "right_elbow",
            "left_wrist", "right_wrist", "left_hip", "right_hip",
            "left_knee", "right_knee", "left_ankle", "right_ankle",
        ]
        points = {}

        for kp_idx, kp_data in enumerate(keypoints):
            y_norm, x_norm, conf = float(kp_data[0]), float(kp_data[1]), float(kp_data[2])
            kp_name = keypoint_names[kp_idx]
            points[kp_name] = {
                "x": x_norm * orig_w,
                "y": y_norm * orig_h,
                "confidence": round(conf, 3),
            }

        def midpoint(a, b, name):
            return {
                "x": round((a["x"] + b["x"]) / 2, 1),
                "y": round((a["y"] + b["y"]) / 2, 1),
                "confidence": round(min(a["confidence"], b["confidence"]), 3),
                "name": name,
            }

        nose = points["nose"]
        left_shoulder = points["left_shoulder"]
        right_shoulder = points["right_shoulder"]
        left_hip = points["left_hip"]
        right_hip = points["right_hip"]
        neck = midpoint(left_shoulder, right_shoulder, "neck")
        hip_center = midpoint(left_hip, right_hip, "hip_center")
        spine_mid = midpoint(neck, hip_center, "spine_mid")
        head_top = {
            "x": round(nose["x"], 1),
            "y": round(nose["y"] - abs(neck["y"] - nose["y"]) * 0.7, 1),
            "confidence": nose["confidence"],
            "name": "head_top",
        }

        def point(name):
            p = points[name]
            return {"x": round(p["x"], 1), "y": round(p["y"], 1), "confidence": p["confidence"], "name": name}

        joints = [
            head_top, {**point("nose"), "name": "head"}, neck,
            point("left_shoulder"), point("right_shoulder"),
            point("left_elbow"), point("right_elbow"),
            point("left_wrist"), point("right_wrist"), spine_mid, hip_center,
            point("left_hip"), point("right_hip"),
            point("left_knee"), point("right_knee"),
            point("left_ankle"), point("right_ankle"),
        ]
        warnings = []

        yield _sse_event("progress", {"step": "pose_detection", "progress": 100, "message": "Done"})
        yield _sse_event("result", {
            "joints": joints[:18],
            "method": f"server-{model_id}",
            "timingMs": elapsed,
            "gpuUsed": gpu_used,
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
                model_id = _preferred_pose_model_id()
                session = _load_pose_model(model_id)
                if session:
                    yield _sse_event("progress", {"step": "pose_detection", "progress": 30, "message": "Detecting pose (server)..."})

                    import numpy as np
                    input_size = 192
                    resized = img.resize((input_size, input_size), PILImage.BILINEAR)
                    input_arr = np.array(resized, dtype=np.int32).reshape(1, input_size, input_size, 3)

                    input_name = session.get_inputs()[0].name
                    async with _pose_inference_lock:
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
