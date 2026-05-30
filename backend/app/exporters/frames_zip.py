from __future__ import annotations

import zipfile
from pathlib import Path
from PIL import Image

from .base import BaseExporter, ExportResult


class FramesZipExporter(BaseExporter):
    def export(
        self,
        project_name: str,
        clip_name: str,
        frames_dir: Path | None,
        settings: dict,
    ) -> ExportResult:
        clip = self.get_clip(clip_name)
        frame_count = settings.get("frame_count", 8)
        frame_w = settings.get("frame_w", 256)
        frame_h = settings.get("frame_h", 256)

        out_dir = settings.get("output_dir", Path(f"/tmp/{project_name}_frames"))
        out_dir.mkdir(parents=True, exist_ok=True)

        safe_name = f"{project_name}_{clip_name}"
        zip_path = out_dir / f"{safe_name}-frames.zip"

        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            if frames_dir and frames_dir.exists():
                frame_files = sorted(frames_dir.glob("frame_*.png"))[:frame_count]
                for i, frame_path in enumerate(frame_files):
                    img = Image.open(frame_path)
                    if img.size != (frame_w, frame_h):
                        img = img.resize((frame_w, frame_h), Image.LANCZOS)
                    frame_name = f"{safe_name}_frame_{i:04d}.png"

                    import io
                    buf = io.BytesIO()
                    img.save(buf, format="PNG")
                    zf.writestr(frame_name, buf.getvalue())
            else:
                placeholder = Image.new("RGBA", (frame_w, frame_h), (0, 0, 0, 0))
                import io
                buf = io.BytesIO()
                placeholder.save(buf, format="PNG")
                zf.writestr(f"{safe_name}_frame_0000.png", buf.getvalue())

        return ExportResult(
            files=[zip_path],
            format="frames_zip",
            metadata={"clip": clip_name, "frame_count": frame_count},
        )
