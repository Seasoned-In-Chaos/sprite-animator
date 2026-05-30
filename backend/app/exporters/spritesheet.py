from __future__ import annotations

import json
import math
from pathlib import Path
from PIL import Image

from .base import BaseExporter, ExportResult


class SpritesheetExporter(BaseExporter):
    def export(
        self,
        project_name: str,
        clip_name: str,
        frames_dir: Path | None,
        settings: dict,
    ) -> ExportResult:
        clip = self.get_clip(clip_name)
        frame_count = settings.get("frame_count", 8)
        cols = settings.get("cols", 4)
        frame_w = settings.get("frame_w", 256)
        frame_h = settings.get("frame_h", 256)
        padding = settings.get("padding", 2)

        rows = math.ceil(frame_count / cols) if frame_count > 0 else 1
        cell_w = frame_w + padding * 2
        cell_h = frame_h + padding * 2
        sheet_w = cols * cell_w
        sheet_h = rows * cell_h

        sheet = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))

        frame_duration = round((clip["duration"] / frame_count) * 1000) if frame_count > 0 else 100
        frame_meta = []

        if frames_dir and frames_dir.exists():
            frame_files = sorted(frames_dir.glob("frame_*.png"))[:frame_count]
            for i, frame_path in enumerate(frame_files):
                frame_img = Image.open(frame_path).resize((frame_w, frame_h), Image.LANCZOS)
                col = i % cols
                row = i // cols
                dx = col * cell_w + padding
                dy = row * cell_h + padding
                sheet.paste(frame_img, (dx, dy))
                frame_meta.append({
                    "frame": {"x": dx, "y": dy, "w": frame_w, "h": frame_h},
                    "duration": frame_duration,
                    "pivot": {"x": 0.5, "y": 0.9},
                })

        out_dir = settings.get("output_dir")
        if out_dir:
            out_dir.mkdir(parents=True, exist_ok=True)

        safe_name = f"{project_name}_{clip_name}"
        png_path = out_dir / f"{safe_name}-spritesheet.png" if out_dir else Path(f"{safe_name}-spritesheet.png")
        sheet.save(str(png_path), format="PNG")

        meta = {
            "image": png_path.name,
            "format": "RGBA8888",
            "size": {"w": sheet_w, "h": sheet_h},
            "frameSize": {"w": frame_w, "h": frame_h},
            "padding": padding,
            "animation": {
                "name": clip_name,
                "loop": clip["loop"],
                "frameCount": len(frame_meta),
                "totalDuration": round(clip["duration"] * 1000),
                "frames": frame_meta,
            },
        }

        json_path = png_path.with_suffix(".json")
        json_path.write_text(json.dumps(meta, indent=2))

        return ExportResult(files=[png_path, json_path], format="png_json", metadata=meta)
