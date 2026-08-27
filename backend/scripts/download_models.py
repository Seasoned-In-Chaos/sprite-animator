#!/usr/bin/env python3
"""Download the server-side MoveNet model."""

import shutil
import argparse
from pathlib import Path
from urllib.request import Request, urlopen

import onnxruntime as ort


MODELS_DIR = Path(__file__).resolve().parent.parent / "data" / "models"
MODELS = {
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


def download_movenet(model_id: str) -> None:
    model_info = MODELS[model_id]
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    model_path = MODELS_DIR / model_info["filename"]
    temp_path = model_path.with_suffix(".download")

    if model_path.exists() and model_path.stat().st_size > 1_000_000:
        print(f"MoveNet already exists: {model_path}")
        return

    print(f"Downloading {model_id}...")
    try:
        request = Request(model_info["url"], headers={"User-Agent": "sprite-animator"})
        with urlopen(request, timeout=180) as response, temp_path.open("wb") as output:
            shutil.copyfileobj(response, output)

        if temp_path.stat().st_size <= 1_000_000:
            raise RuntimeError("Downloaded model is unexpectedly small")

        print("Validating ONNX model on CPU...")
        session = ort.InferenceSession(str(temp_path), providers=["CPUExecutionProvider"])
        input_info = session.get_inputs()[0]
        output_info = session.get_outputs()[0]
        print(f"  input: {input_info.name} {input_info.shape} {input_info.type}")
        print(f"  output: {output_info.name} {output_info.shape} {output_info.type}")

        temp_path.replace(model_path)
        print(f"Saved: {model_path} ({model_path.stat().st_size / (1024 * 1024):.1f} MB)")
    finally:
        temp_path.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Download a server-side MoveNet ONNX variant")
    parser.add_argument("--model", choices=MODELS, default="movenet-onnx")
    args = parser.parse_args()
    download_movenet(args.model)
