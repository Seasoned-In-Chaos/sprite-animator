from __future__ import annotations

import json
import zipfile
from pathlib import Path

from .base import BaseExporter, ExportResult


class GodotExporter(BaseExporter):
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

        out_dir = settings.get("output_dir", Path(f"/tmp/{project_name}_godot"))
        out_dir.mkdir(parents=True, exist_ok=True)

        safe_name = f"{project_name}_{clip_name}"
        sheet_filename = f"{safe_name}-spritesheet.png"
        tres_path = out_dir / f"{safe_name}-spriteframes.tres"
        tscn_path = out_dir / f"{safe_name}-animated.tscn"

        rows = max(1, (frame_count + cols - 1) // cols) if frame_count > 0 else 1

        frame_duration = round((clip["duration"] / frame_count) * 1000) if frame_count > 0 else 100

        speed_scale = 1.0
        loop_prefix = "" if clip["loop"] else "  loop: false\n"

        tres_content = f"""[gd_resource type="SpriteFrames" format=3]

[resource]
animations = [{{
"frames": [{{
"duration": 1.0,
"texture": ExtResource("1_{clip_name}")
}}],
"loop": {str(clip["loop"]).lower()},
"name": &"{clip_name}",
"speed": {speed_scale}
}}]
"""
        frames_list = ", ".join(
            f'{{"duration": 1.0, "texture": null}}' for _ in range(frame_count)
        )
        tres_content = f"""[gd_resource type="SpriteFrames" format=3]

[resource]
animations = [{{
"frames": [{frames_list}],
"loop": {str(clip["loop"]).lower()},
"name": &"{clip_name}",
"speed": {speed_scale}
}}]
"""
        tres_path.write_text(tres_content)

        tscn_content = f"""[gd_scene load_steps=2 format=3]

[ext_resource type="Texture2D" uid="uid://c_{safe_name}" path="res://{sheet_filename}" id="1_{clip_name}"]

[node name="{safe_name}" type="AnimatedSprite2D"]
sprite_frames = SubResource("SpriteFrames_1")
animation = &"{clip_name}"
autoplay = &"{clip_name}"

[sub_resource type="SpriteFrames" id="SpriteFrames_1"]
animations = [{{
"frames": [{{
"duration": 1.0,
"texture": ExtResource("1_{clip_name}")
}}],
"loop": {str(clip["loop"]).lower()},
"name": &"{clip_name}",
"speed": {speed_scale}
}}]
"""
        tscn_path.write_text(tscn_content)

        import_content = f"""[remap]

importer="texture"
type="CompressedTexture2D"
uid="uid://c_{safe_name}"
path="res://.import/{sheet_filename}-{_simple_hash(sheet_filename)}.ctex"
metadata={{
"vram_texture": false
}}

[deps]

source_file="res://{sheet_filename}"

[params]

compress/mode=0
compress/lossy_quality=0.7
compress/hdr_compression=1
compress/bptc_ldr=0
compress/normal_map=0
compress/channel_pack=0
mipmaps/generate=false
mipmaps/limit=-1
roughness/mode=0
roughness/src_normal=""
process/fix_alpha_border=true
process/premult_alpha=false
process/normal_map_invert_y=false
process/hdr_as_srgb=false
process/hdr_clamp_exposure=false
process/size_limit=0
detect_3d/compress_to=1
"""
        import_path = out_dir / f"{sheet_filename}.import"
        import_path.write_text(import_content)

        zip_path = out_dir / f"{safe_name}-godot.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(tres_path, f"{safe_name}/{tres_path.name}")
            zf.write(tscn_path, f"{safe_name}/{tscn_path.name}")
            zf.write(import_path, f"{safe_name}/{import_path.name}")

        for p in [tres_path, tscn_path, import_path]:
            p.unlink(missing_ok=True)

        return ExportResult(
            files=[zip_path],
            format="godot",
            metadata={"clip": clip_name, "frame_count": frame_count},
        )


def _simple_hash(s: str) -> str:
    import hashlib
    return hashlib.md5(s.encode()).hexdigest()[:8]
