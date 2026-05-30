import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.exporters.base import ANIMATION_CLIPS, ExportResult
from app.exporters.spritesheet import SpritesheetExporter
from app.exporters.unity import UnityExporter
from app.exporters.godot import GodotExporter
from app.exporters.phaser import PhaserExporter
from app.exporters.gif import GIFExporter
from app.exporters.frames_zip import FramesZipExporter


@pytest.fixture
def tmp_out(tmp_path):
    return tmp_path


@pytest.fixture
def frames_dir(tmp_path):
    from PIL import Image
    fdir = tmp_path / "frames" / "idle"
    fdir.mkdir(parents=True)
    for i in range(8):
        img = Image.new("RGBA", (256, 256), (100, 50, 200, 255))
        img.save(str(fdir / f"frame_{i:04d}.png"))
    return fdir


def test_animation_clips_exist():
    assert len(ANIMATION_CLIPS) == 7
    assert "idle" in ANIMATION_CLIPS
    assert "walk" in ANIMATION_CLIPS
    assert ANIMATION_CLIPS["idle"]["loop"] is True
    assert ANIMATION_CLIPS["death"]["loop"] is False


def test_spritesheet_exporter(tmp_out, frames_dir):
    exporter = SpritesheetExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="idle",
        frames_dir=frames_dir,
        settings={"frame_count": 8, "cols": 4, "frame_w": 256, "frame_h": 256, "padding": 2, "output_dir": tmp_out},
    )
    assert result.format == "png_json"
    assert len(result.files) == 2
    assert result.files[0].suffix == ".png"
    assert result.files[1].suffix == ".json"
    assert result.files[0].exists()
    assert result.files[1].exists()
    assert result.total_size > 0


def test_unity_exporter(tmp_out, frames_dir):
    exporter = UnityExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="idle",
        frames_dir=frames_dir,
        settings={"frame_count": 8, "cols": 4, "frame_w": 256, "frame_h": 256, "padding": 2, "output_dir": tmp_out},
    )
    assert result.format == "unity"
    assert len(result.files) == 1
    assert result.files[0].suffix == ".zip"
    assert result.files[0].exists()


def test_godot_exporter(tmp_out, frames_dir):
    exporter = GodotExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="walk",
        frames_dir=frames_dir,
        settings={"frame_count": 8, "cols": 4, "frame_w": 256, "frame_h": 256, "padding": 2, "output_dir": tmp_out},
    )
    assert result.format == "godot"
    assert result.files[0].suffix == ".zip"
    assert result.files[0].exists()


def test_phaser_exporter(tmp_out):
    exporter = PhaserExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="idle",
        frames_dir=None,
        settings={"frame_count": 8, "cols": 4, "frame_w": 256, "frame_h": 256, "padding": 2, "output_dir": tmp_out},
    )
    assert result.format == "phaser"
    assert result.files[0].suffix == ".json"
    assert result.files[0].exists()

    import json
    data = json.loads(result.files[0].read_text())
    assert "textures" in data
    assert "animations" in data
    assert "idle" in data["animations"]


def test_gif_exporter(tmp_out, frames_dir):
    exporter = GIFExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="idle",
        frames_dir=frames_dir,
        settings={"frame_count": 8, "output_dir": tmp_out},
    )
    assert result.format == "gif"
    assert result.files[0].suffix == ".gif"
    assert result.files[0].exists()


def test_frames_zip_exporter(tmp_out, frames_dir):
    exporter = FramesZipExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="idle",
        frames_dir=frames_dir,
        settings={"frame_count": 8, "frame_w": 256, "frame_h": 256, "output_dir": tmp_out},
    )
    assert result.format == "frames_zip"
    assert result.files[0].suffix == ".zip"
    assert result.files[0].exists()

    import zipfile
    with zipfile.ZipFile(result.files[0]) as zf:
        names = zf.namelist()
        assert len(names) == 8


def test_export_result_total_size(tmp_out, frames_dir):
    exporter = SpritesheetExporter()
    result = exporter.export(
        project_name="test_char",
        clip_name="idle",
        frames_dir=frames_dir,
        settings={"frame_count": 4, "cols": 2, "frame_w": 128, "frame_h": 128, "padding": 1, "output_dir": tmp_out},
    )
    assert result.total_size > 0


def test_unknown_clip_raises():
    exporter = SpritesheetExporter()
    with pytest.raises(ValueError, match="Unknown animation clip"):
        exporter.export(
            project_name="test",
            clip_name="nonexistent",
            frames_dir=None,
            settings={"frame_count": 1, "cols": 1, "frame_w": 64, "frame_h": 64, "padding": 0, "output_dir": tmp_out},
        )
