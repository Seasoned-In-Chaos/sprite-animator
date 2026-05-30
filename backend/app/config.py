from pydantic_settings import BaseSettings
from pathlib import Path
from typing import Literal


class Settings(BaseSettings):
    host: str = "0.0.0.0"
    port: int = 8000
    debug: bool = False

    data_dir: Path = Path("./data")
    uploads_dir: Path = Path("./data/uploads")
    exports_dir: Path = Path("./data/exports")
    models_dir: Path = Path("./data/models")

    database_url: str = "sqlite+aiosqlite:///./data/sprite-animator.db"

    ml_mode: Literal["auto", "server-only", "browser-only"] = "auto"
    gpu_preference: Literal["auto", "cuda", "directml", "cpu"] = "auto"

    max_upload_size_mb: int = 50
    max_image_dimension: int = 4096
    max_export_frames: int = 240

    frontend_url: str = "http://localhost:5173"

    model_config = {"env_file": ".env", "env_prefix": "SA_", "extra": "ignore"}

    def ensure_dirs(self) -> None:
        for d in [self.data_dir, self.uploads_dir, self.exports_dir, self.models_dir]:
            d.mkdir(parents=True, exist_ok=True)


settings = Settings()
