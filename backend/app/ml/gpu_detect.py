import structlog

logger = structlog.get_logger()


class GPUStatus:
    def __init__(self) -> None:
        self.gpu_available: bool = False
        self.gpu_type: str = "cpu"
        self.onnx_providers: list[str] = []

    def detect(self) -> None:
        try:
            import onnxruntime as ort
            available_providers = ort.get_available_providers()
        except ImportError:
            logger.warn("onnxruntime_not_installed", gpu_type="cpu")
            self.onnx_providers = []
            self.gpu_available = False
            self.gpu_type = "cpu"
            return

        self.onnx_providers = available_providers

        if "CUDAExecutionProvider" in available_providers:
            self.gpu_available = True
            self.gpu_type = "cuda"
        elif "DmlExecutionProvider" in available_providers:
            self.gpu_available = True
            self.gpu_type = "directml"
        elif "CoreMLExecutionProvider" in available_providers:
            self.gpu_available = True
            self.gpu_type = "coreml"
        else:
            self.gpu_available = False
            self.gpu_type = "cpu"

        logger.info(
            "gpu_detection_complete",
            gpu_type=self.gpu_type,
            available_providers=available_providers,
        )

    def get_onnx_provider(self) -> list[str]:
        try:
            import onnxruntime as ort
            if self.gpu_type == "cuda":
                return ["CUDAExecutionProvider", "CPUExecutionProvider"]
            if self.gpu_type == "directml":
                return ["DmlExecutionProvider", "CPUExecutionProvider"]
        except ImportError:
            pass
        return ["CPUExecutionProvider"]

    def to_dict(self) -> dict:
        return {
            "available": self.gpu_available,
            "type": self.gpu_type,
            "onnx_providers": self.onnx_providers,
        }


gpu_status = GPUStatus()
