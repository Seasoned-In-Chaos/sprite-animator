from __future__ import annotations

import json
from pathlib import Path

from .base import BaseExporter, ExportResult


class PhaserExporter(BaseExporter):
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

        out_dir = settings.get("output_dir", Path(f"/tmp/{project_name}_phaser"))
        out_dir.mkdir(parents=True, exist_ok=True)

        safe_name = f"{project_name}_{clip_name}"
        sheet_filename = f"{safe_name}-spritesheet.png"

        rows = max(1, (frame_count + cols - 1) // cols) if frame_count > 0 else 1
        frame_duration = round((clip["duration"] / frame_count) * 1000) if frame_count > 0 else 100

        frames_hash = {}
        frames_array = []

        for i in range(frame_count):
            col = i % cols
            row = i // cols
            x = col * (frame_w + padding * 2) + padding
            y = row * (frame_h + padding * 2) + padding

            frame_key = f"{clip_name}_{i:04d}"
            frame_data = {
                "frame": {"x": x, "y": frame_h * rows - y - frame_h, "w": frame_w, "h": frame_h},
                "rotated": False,
                "trimmed": False,
                "spriteSourceSize": {"x": 0, "y": 0, "w": frame_w, "h": frame_h},
                "sourceSize": {"w": frame_w, "h": frame_h},
                "duration": frame_duration,
            }
            frames_hash[frame_key] = frame_data
            frames_array.append(frame_key)

        atlas_json = {
            "textures": [
                {
                    "image": sheet_filename,
                    "frames": frames_hash,
                }
            ],
            "meta": {
                "app": "sprite-animator",
                "version": "1.0",
                "image": sheet_filename,
                "format": "RGBA8888",
                "size": {"w": cols * (frame_w + padding * 2), "h": rows * (frame_h + padding * 2)},
                "scale": 1,
                "frameCount": frame_count,
            },
            "animations": {
                clip_name: frames_array,
            },
        }

        json_path = out_dir / f"{safe_name}-phaser-atlas.json"
        json_path.write_text(json.dumps(atlas_json, indent=2))

        return ExportResult(
            files=[json_path],
            format="phaser",
            metadata={"clip": clip_name, "frame_count": frame_count},
        )
