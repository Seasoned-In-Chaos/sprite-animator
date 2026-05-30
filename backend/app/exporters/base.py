from __future__ import annotations

import json
import math
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

ANIMATION_CLIPS = {
    "idle": {
        "name": "idle", "label": "Idle", "duration": 1.8, "loop": True,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.05, "leftForeArm": 0.08, "rightUpperArm": 0.05, "rightForeArm": 0.08, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
            {"time": 0.5, "rootOffset": {"x": 0, "y": -3}, "bones": {"spine": -0.02, "chest": -0.02, "neckBone": 0.01, "headBone": 0.01, "leftUpperArm": 0.08, "leftForeArm": 0.12, "rightUpperArm": 0.08, "rightForeArm": 0.12, "leftThigh": 0, "leftShin": 0.02, "rightThigh": 0, "rightShin": 0.02}},
            {"time": 1, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.05, "leftForeArm": 0.08, "rightUpperArm": 0.05, "rightForeArm": 0.08, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
        ],
    },
    "walk": {
        "name": "walk", "label": "Walk", "duration": 0.8, "loop": True,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0.02, "chest": -0.02, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.35, "leftForeArm": 0.2, "rightUpperArm": -0.25, "rightForeArm": 0.4, "leftThigh": -0.45, "leftShin": 0.15, "rightThigh": 0.35, "rightShin": 0.5}},
            {"time": 0.25, "rootOffset": {"x": 0, "y": -5}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.15, "rightUpperArm": 0.1, "rightForeArm": 0.15, "leftThigh": 0, "leftShin": 0.3, "rightThigh": 0, "rightShin": 0.05}},
            {"time": 0.5, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": -0.02, "chest": 0.02, "neckBone": 0, "headBone": 0, "leftUpperArm": -0.25, "leftForeArm": 0.4, "rightUpperArm": 0.35, "rightForeArm": 0.2, "leftThigh": 0.35, "leftShin": 0.5, "rightThigh": -0.45, "rightShin": 0.15}},
            {"time": 0.75, "rootOffset": {"x": 0, "y": -5}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.15, "rightUpperArm": 0.1, "rightForeArm": 0.15, "leftThigh": 0, "leftShin": 0.05, "rightThigh": 0, "rightShin": 0.3}},
            {"time": 1, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0.02, "chest": -0.02, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.35, "leftForeArm": 0.2, "rightUpperArm": -0.25, "rightForeArm": 0.4, "leftThigh": -0.45, "leftShin": 0.15, "rightThigh": 0.35, "rightShin": 0.5}},
        ],
    },
    "run": {
        "name": "run", "label": "Run", "duration": 0.5, "loop": True,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0.10, "chest": -0.08, "neckBone": -0.03, "headBone": -0.02, "leftUpperArm": 0.6, "leftForeArm": 0.7, "rightUpperArm": -0.5, "rightForeArm": 0.9, "leftThigh": -0.7, "leftShin": 0.2, "rightThigh": 0.5, "rightShin": 0.9}},
            {"time": 0.25, "rootOffset": {"x": 0, "y": -12}, "bones": {"spine": 0.08, "chest": -0.04, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.15, "leftForeArm": 0.5, "rightUpperArm": 0.15, "rightForeArm": 0.5, "leftThigh": -0.1, "leftShin": 0.8, "rightThigh": 0.1, "rightShin": 0.1}},
            {"time": 0.5, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": -0.10, "chest": 0.08, "neckBone": -0.03, "headBone": -0.02, "leftUpperArm": -0.5, "leftForeArm": 0.9, "rightUpperArm": 0.6, "rightForeArm": 0.7, "leftThigh": 0.5, "leftShin": 0.9, "rightThigh": -0.7, "rightShin": 0.2}},
            {"time": 0.75, "rootOffset": {"x": 0, "y": -12}, "bones": {"spine": -0.08, "chest": 0.04, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.15, "leftForeArm": 0.5, "rightUpperArm": 0.15, "rightForeArm": 0.5, "leftThigh": 0.1, "leftShin": 0.1, "rightThigh": -0.1, "rightShin": 0.8}},
            {"time": 1, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0.10, "chest": -0.08, "neckBone": -0.03, "headBone": -0.02, "leftUpperArm": 0.6, "leftForeArm": 0.7, "rightUpperArm": -0.5, "rightForeArm": 0.9, "leftThigh": -0.7, "leftShin": 0.2, "rightThigh": 0.5, "rightShin": 0.9}},
        ],
    },
    "jump": {
        "name": "jump", "label": "Jump", "duration": 0.9, "loop": False,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 8}, "bones": {"spine": 0.08, "chest": 0.05, "neckBone": 0.05, "headBone": 0, "leftUpperArm": 0.3, "leftForeArm": 0.5, "rightUpperArm": 0.3, "rightForeArm": 0.5, "leftThigh": -0.4, "leftShin": 0.8, "rightThigh": -0.4, "rightShin": 0.8}},
            {"time": 0.2, "rootOffset": {"x": 0, "y": -30}, "bones": {"spine": -0.10, "chest": -0.08, "neckBone": -0.05, "headBone": -0.03, "leftUpperArm": -0.6, "leftForeArm": 0.1, "rightUpperArm": -0.6, "rightForeArm": 0.1, "leftThigh": 0.15, "leftShin": 0.05, "rightThigh": 0.15, "rightShin": 0.05}},
            {"time": 0.5, "rootOffset": {"x": 0, "y": -45}, "bones": {"spine": -0.05, "chest": -0.03, "neckBone": 0, "headBone": 0, "leftUpperArm": -0.3, "leftForeArm": 0.3, "rightUpperArm": -0.3, "rightForeArm": 0.3, "leftThigh": -0.2, "leftShin": 0.4, "rightThigh": 0.1, "rightShin": 0.3}},
            {"time": 0.75, "rootOffset": {"x": 0, "y": -15}, "bones": {"spine": 0.05, "chest": 0.03, "neckBone": 0.02, "headBone": 0, "leftUpperArm": 0.0, "leftForeArm": 0.4, "rightUpperArm": 0.0, "rightForeArm": 0.4, "leftThigh": -0.3, "leftShin": 0.6, "rightThigh": -0.3, "rightShin": 0.6}},
            {"time": 1, "rootOffset": {"x": 0, "y": 5}, "bones": {"spine": 0.08, "chest": 0.05, "neckBone": 0.05, "headBone": 0, "leftUpperArm": 0.3, "leftForeArm": 0.5, "rightUpperArm": 0.3, "rightForeArm": 0.5, "leftThigh": -0.4, "leftShin": 0.7, "rightThigh": -0.4, "rightShin": 0.7}},
        ],
    },
    "attack": {
        "name": "attack", "label": "Attack", "duration": 0.5, "loop": False,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.1, "rightUpperArm": 0.1, "rightForeArm": 0.1, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
            {"time": 0.2, "rootOffset": {"x": 3, "y": 0}, "bones": {"spine": 0.12, "chest": 0.08, "neckBone": 0.03, "headBone": 0, "leftUpperArm": 0.2, "leftForeArm": 0.3, "rightUpperArm": -1.2, "rightForeArm": 0.8, "leftThigh": -0.1, "leftShin": 0.15, "rightThigh": 0.1, "rightShin": 0.05}},
            {"time": 0.45, "rootOffset": {"x": -5, "y": 0}, "bones": {"spine": -0.15, "chest": -0.12, "neckBone": -0.05, "headBone": -0.02, "leftUpperArm": 0.3, "leftForeArm": 0.2, "rightUpperArm": 0.8, "rightForeArm": -0.3, "leftThigh": 0.1, "leftShin": 0.05, "rightThigh": -0.15, "rightShin": 0.1}},
            {"time": 1, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.1, "rightUpperArm": 0.1, "rightForeArm": 0.1, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
        ],
    },
    "hurt": {
        "name": "hurt", "label": "Hurt", "duration": 0.45, "loop": False,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.1, "rightUpperArm": 0.1, "rightForeArm": 0.1, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
            {"time": 0.2, "rootOffset": {"x": 8, "y": -3}, "bones": {"spine": -0.2, "chest": -0.15, "neckBone": -0.1, "headBone": 0.15, "leftUpperArm": -0.4, "leftForeArm": 0.6, "rightUpperArm": -0.4, "rightForeArm": 0.6, "leftThigh": -0.1, "leftShin": 0.2, "rightThigh": -0.1, "rightShin": 0.2}},
            {"time": 1, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.1, "rightUpperArm": 0.1, "rightForeArm": 0.1, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
        ],
    },
    "death": {
        "name": "death", "label": "Death", "duration": 1.0, "loop": False,
        "keyframes": [
            {"time": 0, "rootOffset": {"x": 0, "y": 0}, "bones": {"spine": 0, "chest": 0, "neckBone": 0, "headBone": 0, "leftUpperArm": 0.1, "leftForeArm": 0.1, "rightUpperArm": 0.1, "rightForeArm": 0.1, "leftThigh": 0, "leftShin": 0, "rightThigh": 0, "rightShin": 0}},
            {"time": 0.15, "rootOffset": {"x": 3, "y": -8}, "bones": {"spine": -0.15, "chest": -0.1, "neckBone": -0.1, "headBone": 0.2, "leftUpperArm": -0.5, "leftForeArm": 0.3, "rightUpperArm": -0.5, "rightForeArm": 0.3, "leftThigh": -0.2, "leftShin": 0.3, "rightThigh": -0.2, "rightShin": 0.3}},
            {"time": 0.5, "rootOffset": {"x": 10, "y": 15}, "bones": {"spine": -0.5, "chest": -0.3, "neckBone": -0.2, "headBone": 0.35, "leftUpperArm": -0.9, "leftForeArm": 0.4, "rightUpperArm": -1.0, "rightForeArm": 0.5, "leftThigh": -0.6, "leftShin": 0.8, "rightThigh": 0.2, "rightShin": 0.2}},
            {"time": 1, "rootOffset": {"x": 15, "y": 40}, "bones": {"spine": -1.2, "chest": -0.4, "neckBone": -0.3, "headBone": 0.5, "leftUpperArm": -1.1, "leftForeArm": 0.3, "rightUpperArm": -1.3, "rightForeArm": 0.5, "leftThigh": -0.8, "leftShin": 1.0, "rightThigh": 0.3, "rightShin": 0.4}},
        ],
    },
}


@dataclass
class ExportResult:
    files: list[Path]
    format: str
    total_size: int = 0
    metadata: dict = field(default_factory=dict)

    def __post_init__(self):
        if not self.total_size:
            self.total_size = sum(f.stat().st_size for f in self.files if f.exists())


class BaseExporter(ABC):
    @abstractmethod
    def export(
        self,
        project_name: str,
        clip_name: str,
        frames_dir: Optional[Path],
        settings: dict,
    ) -> ExportResult:
        pass

    @staticmethod
    def get_clip(clip_name: str) -> dict:
        clip = ANIMATION_CLIPS.get(clip_name)
        if not clip:
            raise ValueError(f"Unknown animation clip: {clip_name}")
        return clip
