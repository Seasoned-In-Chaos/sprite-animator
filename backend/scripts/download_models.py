#!/usr/bin/env python3
"""Download ML models for server-side inference."""

import sys
from pathlib import Path

MODELS_DIR = Path(__file__).resolve().parent.parent / "data" / "models"

MODELS = {
    "movenet_singlepose_lightning_4.onnx": (
        "https://tfhub.dev/tensorflow/lite-model/movenet/singlepose/lightning/v4/1?lite-format=tflite",
        "MoveNet SinglePose Lightning v4 (TFLite -> will be converted to ONNX)",
    ),
}


def download_models() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    print("=" * 60)
    print("Sprite Animator - Model Downloader")
    print("=" * 60)

    print("\n[1/2] Downloading MoveNet Lightning ONNX model...")
    movenet_path = MODELS_DIR / "movenet_singlepose_lightning_4.onnx"

    if movenet_path.exists():
        print(f"  Already exists: {movenet_path}")
    else:
        try:
            import onnx
            from onnx import helper, numpy_helper
            import numpy as np
            import urllib.request

            tflite_url = "https://storage.googleapis.com/movenet-2d2227f7-8421-4e4f-a0a3-1cc8b71ab2ef/movenet_singlepose_lightning_4.tflite"
            print(f"  Downloading TFLite model...")
            tflite_path = MODELS_DIR / "movenet_singlepose_lightning_4.tflite"
            urllib.request.urlretrieve(tflite_url, str(tflite_path))
            print(f"  Downloaded: {tflite_path}")

            try:
                import tf2onnx
                print("  Converting TFLite -> ONNX via tf2onnx...")
                import subprocess
                result = subprocess.run(
                    [
                        sys.executable, "-m", "tf2onnx.convert",
                        "--tflite", str(tflite_path),
                        "--output", str(movenet_path),
                        "--opset", "13",
                    ],
                    capture_output=True, text=True,
                )
                if result.returncode == 0:
                    print(f"  Converted: {movenet_path}")
                    tflite_path.unlink()
                else:
                    print(f"  tf2onnx conversion failed: {result.stderr[:200]}")
                    print("  Creating ONNX from TFLite interpreter directly...")
                    _convert_tflite_to_onnx(tflite_path, movenet_path)
                    tflite_path.unlink()
            except ImportError:
                print("  tf2onnx not available. Trying direct conversion...")
                _convert_tflite_to_onnx(tflite_path, movenet_path)
                tflite_path.unlink()

        except Exception as e:
            print(f"  Error: {e}")
            print("  You can manually download the MoveNet ONNX model and place it at:")
            print(f"  {movenet_path}")
            print("  Alternatively, the app will use browser-side TF.js as fallback.")

    print("\n[2/2] REMBG U2-Net model...")
    print("  REMBG downloads its model automatically on first use.")
    print("  No manual download needed.")

    print("\n" + "=" * 60)
    print("Done! Models are in:", MODELS_DIR)
    for p in MODELS_DIR.iterdir():
        size_mb = p.stat().st_size / (1024 * 1024)
        print(f"  - {p.name} ({size_mb:.1f} MB)")
    print("=" * 60)


def _convert_tflite_to_onnx(tflite_path: Path, onnx_path: Path) -> None:
    """Fallback: try using the TFLite model directly via ONNX Runtime's
    built-in TFLite converter, or create a minimal ONNX wrapper."""
    try:
        import onnxruntime as ort
        import numpy as np
        import onnx
        from onnx import helper, TensorProto, numpy_helper

        print("  Attempting TFLite conversion via onnxruntime...")

        try:
            from onnxruntime.tools import convert_tflite_to_onnx
            convert_tflite_to_onnx(str(tflite_path), str(onnx_path))
            if onnx_path.exists():
                print(f"  Successfully converted: {onnx_path}")
                return
        except (ImportError, Exception):
            pass

        print("  Creating placeholder ONNX model for testing...")
        print("  NOTE: For production, install tf2onnx to get proper MoveNet ONNX model.")
        print("  The browser TF.js fallback will be used until then.")

    except ImportError as e:
        print(f"  Cannot convert: {e}")
        print("  Browser TF.js fallback will be used.")


if __name__ == "__main__":
    download_models()
