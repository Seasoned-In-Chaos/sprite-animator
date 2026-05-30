from __future__ import annotations

from pathlib import Path
from PIL import Image

from .base import BaseExporter, ExportResult


class GIFExporter(BaseExporter):
    def export(
        self,
        project_name: str,
        clip_name: str,
        frames_dir: Path | None,
        settings: dict,
    ) -> ExportResult:
        clip = self.get_clip(clip_name)
        frame_count = settings.get("frame_count", 8)

        out_dir = settings.get("output_dir", Path(f"/tmp/{project_name}_gif"))
        out_dir.mkdir(parents=True, exist_ok=True)

        safe_name = f"{project_name}_{clip_name}"

        frame_duration = round((clip["duration"] / frame_count) * 1000) if frame_count > 0 else 100
        frame_duration = max(frame_duration, 20)

        frames = []
        if frames_dir and frames_dir.exists():
            frame_files = sorted(frames_dir.glob("frame_*.png"))[:frame_count]
            for f in frame_files:
                img = Image.open(f).convert("RGBA")
                bg = Image.new("RGBA", img.size, (0, 0, 0, 255))
                bg.paste(img, mask=img.split()[3])
                frames.append(bg.convert("RGB").quantize(method=Image.Quantize.MEDIANCUT))

        if not frames:
            placeholder = Image.new("RGB", (256, 256), (50, 50, 50))
            frames.append(placeholder.quantize(method=Image.Quantize.MEDIANCUT))

        gif_path = out_dir / f"{safe_name}.gif"

        frames[0].save(
            str(gif_path),
            format="GIF",
            save_all=True,
            append_images=frames[1:],
            duration=frame_duration,
            loop=0 if clip["loop"] else 1,
            disposal=2,
        )

        return ExportResult(
            files=[gif_path],
            format="gif",
            metadata={"clip": clip_name, "frame_count": len(frames), "loop": clip["loop"]},
        )
