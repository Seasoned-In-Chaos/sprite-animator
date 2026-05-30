export interface Vec2 {
  x: number;
  y: number;
}

export interface Joint {
  x: number;
  y: number;
  confidence?: number;
  name?: string;
}

export interface BoneDef {
  name: string;
  start: number;
  end: number;
  parent: string | null;
  length: number;
  restAngle: number;
}

export interface Pose {
  rotations: Record<string, number>;
  rootOffset: Vec2;
}

export interface Keyframe {
  time: number;
  rootOffset: Vec2;
  bones: Record<string, number>;
}

export interface AnimationClip {
  name: string;
  label: string;
  duration: number;
  loop: boolean;
  easing: string;
  keyframes: Keyframe[];
}

export interface MeshVertex {
  x: number;
  y: number;
}

export interface MeshWeight {
  bone: number;
  weight: number;
}

export interface SpriteMeshData {
  positions: MeshVertex[];
  bindPositions: MeshVertex[];
  uvs: MeshVertex[];
  triangles: number[][];
  weights: MeshWeight[][];
  image: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface ExportSettings {
  frameCount: number;
  cols: number;
  frameW: number;
  frameH: number;
  padding: number;
  format: ExportFormat;
}

export type ExportFormat = 'png_json' | 'unity' | 'godot' | 'phaser' | 'gif' | 'frames_zip';

export type PipelineStage = 'idle' | 'upload' | 'bg_removal' | 'pose_detection' | 'rigging' | 'animation' | 'export';

export type StepStatus = 'pending' | 'running' | 'complete' | 'error' | 'skipped';

export interface BGRemovalResult {
  canvas: HTMLCanvasElement;
  method: string;
  timingMs: number;
  gpuUsed: boolean;
}

export interface PoseDetectionResult {
  joints: Joint[];
  warnings: string[];
  method: string;
  timingMs: number;
  gpuUsed: boolean;
}

export interface SpriteSheetMeta {
  image: string;
  format: string;
  size: { w: number; h: number };
  frameSize: { w: number; h: number };
  padding: number;
  animation: {
    name: string;
    loop: boolean;
    frameCount: number;
    totalDuration: number;
    frames: Array<{
      frame: { x: number; y: number; w: number; h: number };
      duration: number;
      pivot: { x: number; y: number };
    }>;
  };
}

export interface ProjectData {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  joints?: Joint[] | null;
  joint_source?: string | null;
  images?: ImageData[];
  animations?: AnimationData[];
}

export interface ImageData {
  id: string;
  image_type: string;
  file_path: string;
  width: number;
  height: number;
  file_size: number;
}

export interface AnimationData {
  id: string;
  clip_name: string;
  is_custom: boolean;
  keyframes?: Record<string, unknown> | null;
}

export interface ExportData {
  id: string;
  export_format: string;
  clip_name: string;
  file_path: string;
  file_size: number;
  created_at: string;
}
