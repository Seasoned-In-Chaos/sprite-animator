from __future__ import annotations

import json
import zipfile
from pathlib import Path
from PIL import Image

from .base import BaseExporter, ExportResult


class UnityExporter(BaseExporter):
    GUID_PREFIX = "sprite-animator-"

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
        pixels_to_unit = settings.get("pixels_to_unit", 100)

        out_dir = settings.get("output_dir", Path(f"/tmp/{project_name}_unity"))
        out_dir.mkdir(parents=True, exist_ok=True)

        safe_name = f"{project_name}_{clip_name}"
        sheet_path = out_dir / f"{safe_name}-spritesheet.png"
        meta_path = out_dir / f"{safe_name}-spritesheet.png.meta"
        anim_path = out_dir / f"{safe_name}-anim.anim"
        anim_meta_path = out_dir / f"{safe_name}-anim.anim.meta"
        ctrl_path = out_dir / f"{safe_name}-controller.controller"
        ctrl_meta_path = out_dir / f"{safe_name}-controller.controller.meta"

        rows = max(1, (frame_count + cols - 1) // cols) if frame_count > 0 else 1

        import hashlib
        def _guid(name: str) -> str:
            return hashlib.md5(f"{self.GUID_PREFIX}{name}".encode()).hexdigest()[:24].ljust(32, "0")

        sheet_guid = _guid(f"{safe_name}-sheet")
        anim_guid = _guid(f"{safe_name}-anim")
        ctrl_guid = _guid(f"{safe_name}-ctrl")

        meta_content = f"""fileFormatVersion: 2
guid: {sheet_guid}
TextureImporter:
  fileIDToRecycleName:
  {"".join(f"    {i}: _{i}\n" for i in range(frame_count))}
  externalObjects: {{}}
  serializedVersion: 9
  spriteMode: 2
  spriteExtrude: 1
  spriteMeshType: 1
  alignment: 0
  spritePivot: {{x: 0.5, y: 0.0}}
  spritePixelsToUnits: {pixels_to_unit}
  spriteMeshType: 1
  textureType: 8
  textureShape: 1
  filterMode: 0
  spriteSheet:
    sprites:
{self._generate_unity_sprites(frame_count, cols, frame_w, frame_h, padding)}
    outline: []
    physicsShape: []
  spritePackingTag: 
  platformSettings:
  - buildTarget: DefaultTexturePlatform
    maxTextureSize: 2048
    resizeAlgorithm: 0
    textureFormat: -1
    compressionQuality: 50
    crunchedCompression: 0
"""
        meta_path.write_text(meta_content)

        frame_duration = round((clip["duration"] / frame_count) * 1000) if frame_count > 0 else 100
        loop_time = 1 if clip["loop"] else 0

        anim_content = f"""%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!74 &7400000
AnimationClip:
  m_Name: {safe_name}-anim
  m_Legacy: 0
  m_Compressed: 0
  m_UseHighQualityCurve: 1
  m_RotationCurves: []
  m_CompressedRotationCurves: []
  m_PositionCurves: []
  m_ScaleCurves: []
  m_FloatCurves: []
  m_PPtrCurves:
  - curve:
{self._generate_unity_pptr_frames(frame_count, cols, frame_w, frame_h, padding, sheet_guid)}
    attribute: m_Sprite
    path: 
    classID: 212
    script: {{fileID: 0}}
  m_SampleRate: {round(1000 / frame_duration) if frame_duration > 0 else 30}
  m_WrapMode: {loop_time}
  m_CurveBinding:
  - path: 
    attribute: m_Sprite
    classID: 212
    script: {{fileID: 0}}
  m_EditorCurves: []
  m_EulerEditorCurves: []
  m_HasGenericRootTransform: 0
  m_HasMotionFloatCurves: 0
  m_Events: []
"""
        anim_path.write_text(anim_content)

        anim_meta_content = f"""fileFormatVersion: 2
guid: {anim_guid}
NativeFormatImporter:
  externalObjects: {{}}
  mainObjectFileID: 7400000
  userData: 
  assetBundleName: 
  assetBundleVariant: 
"""
        anim_meta_path.write_text(anim_meta_content)

        ctrl_content = f"""%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!91 &9100000
AnimatorController:
  m_Name: {safe_name}-controller
  m_AnimatorParameters: []
  m_AnimatorLayers:
  - serializedVersion: 5
    m_Name: Base Layer
    m_StateMachine: {{fileID: 110700000}}
    m_Mask: {{fileID: 0}}
    m_BlendingMode: 0
    m_SyncedLayerIndex: -1
    m_DefaultWeight: 0
    m_IKPass: 0
    m_SyncedLayerAffectsTiming: 0
    m_Controller: {{fileID: 9100000}}
--- !u!1107 &110700000
AnimatorStateMachine:
  m_ObjectHideFlags: 1
  m_PrefabParentObject: {{fileID: 0}}
  m_PrefabInternal: {{fileID: 0}}
  m_Name: Base Layer
  m_States:
  - ID: 110200000
    Name: {safe_name}-anim
    speed: 1
    cycleBlend: 0
    IKOnFeet: 0
    writeDefaultValues: 1
    loopTime: {loop_time}
    loopBlend: 0
    loopBlendPosition: 0
    loopBlendOrientation: 0
    position: {{x: 264, y: 108, z: 0}}
    stateMachine: {{fileID: 0}}
    motion: {{fileID: 7400000, guid: {anim_guid}, type: 2}}
    transition: []
    transitions: []
    m_ParentStateMachine: {{fileID: 0}}
    m_ChildStateMachine: []
  m_EntryTransitions: []
  m_DefaultState: {{fileID: 110200000}}
  m_ChildStates: []
  m_ChildStateMachines: []
"""
        ctrl_path.write_text(ctrl_content)

        ctrl_meta_content = f"""fileFormatVersion: 2
guid: {ctrl_guid}
NativeFormatImporter:
  externalObjects: {{}}
  mainObjectFileID: 9100000
  userData: 
  assetBundleName: 
  assetBundleVariant: 
"""
        ctrl_meta_path.write_text(ctrl_meta_content)

        zip_path = out_dir / f"{safe_name}-unity.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            if sheet_path.exists():
                zf.write(sheet_path, f"{safe_name}/{sheet_path.name}")
            zf.write(meta_path, f"{safe_name}/{meta_path.name}")
            zf.write(anim_path, f"{safe_name}/{anim_path.name}")
            zf.write(anim_meta_path, f"{safe_name}/{anim_meta_path.name}")
            zf.write(ctrl_path, f"{safe_name}/{ctrl_path.name}")
            zf.write(ctrl_meta_path, f"{safe_name}/{ctrl_meta_path.name}")

        for p in [meta_path, anim_path, anim_meta_path, ctrl_path, ctrl_meta_path]:
            p.unlink(missing_ok=True)

        return ExportResult(
            files=[zip_path],
            format="unity",
            metadata={"clip": clip_name, "frame_count": frame_count},
        )

    def _generate_unity_sprites(self, frame_count, cols, frame_w, frame_h, padding):
        lines = []
        for i in range(frame_count):
            col = i % cols
            row = i // cols
            x = col * (frame_w + padding * 2) + padding
            y = row * (frame_h + padding * 2) + padding
            lines.append(
                f"    - first: {{fileID: {i}, guid: , type: 0}}\n"
                f"      rect:\n"
                f"        serializedVersion: 2\n"
                f"        x: {x}\n"
                f"        y: {y}\n"
                f"        width: {frame_w}\n"
                f"        height: {frame_h}\n"
                f"      alignment: 0\n"
                f"      pivot: {{x: 0.5, y: 0.0}}\n"
                f"      border: {{x: 0, y: 0, z: 0, w: 0}}\n"
            )
        return "".join(lines)

    def _generate_unity_pptr_frames(self, frame_count, cols, frame_w, frame_h, padding, sheet_guid):
        lines = []
        for i in range(frame_count):
            col = i % cols
            row = i // cols
            x = col * (frame_w + padding * 2) + padding
            y = row * (frame_h + padding * 2) + padding
            lines.append(
                f"    - time: {i}\n"
                f"      value: {{fileID: {i}, guid: {sheet_guid}, type: 3}}\n"
            )
        return "".join(lines)
