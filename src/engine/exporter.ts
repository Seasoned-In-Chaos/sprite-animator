import { SpriteMesh } from './mesh';
import { Skeleton, JOINT_NAMES } from './skeleton';
import { Animator } from './animator';
import type { Vec2 as Vec2Type, SpriteSheetMeta, ExportSettings } from '../types/engine';

export class Exporter {
  private renderer: { renderFrameOffscreen: (mesh: SpriteMesh, image: HTMLCanvasElement, w: number, h: number) => HTMLCanvasElement };
  private mesh: SpriteMesh;
  private skeleton: Skeleton;
  private animator: Animator;
  private image: HTMLCanvasElement;

  constructor({
    renderer,
    mesh,
    skeleton,
    animator,
    image,
  }: {
    renderer: any;
    mesh: SpriteMesh;
    skeleton: Skeleton;
    animator: Animator;
    image: HTMLCanvasElement;
  }) {
    this.renderer = renderer;
    this.mesh = mesh;
    this.skeleton = skeleton;
    this.animator = animator;
    this.image = image;
  }

  generate(settings: ExportSettings & { animName?: string }): { canvas: HTMLCanvasElement; meta: SpriteSheetMeta } {
    const {
      frameCount = 8,
      cols = 4,
      frameW = 256,
      frameH = 256,
      padding = 1,
      animName = this.animator.clip?.name || 'animation',
    } = settings as any;

    const rows = Math.ceil(frameCount / cols);
    const cellW = frameW + padding * 2;
    const cellH = frameH + padding * 2;
    const sheetW = cols * cellW;
    const sheetH = rows * cellH;

    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d')!;

    const poses = this.animator.sampleFrames(frameCount);
    const frameMeta: SpriteSheetMeta['animation']['frames'] = [];
    const bindJoints = this.skeleton.bindJoints;
    const wAngBind = this.skeleton.getWorldAngles();

    for (let i = 0; i < frameCount; i++) {
      const pose = poses[i];
      const posedJoints = this.skeleton.applyPose(pose);
      const wAngPosed = this.skeleton.getWorldAngles(pose);

      this.mesh.deform(bindJoints, posedJoints, wAngBind, wAngPosed);
      const frameCanvas = this.renderer.renderFrameOffscreen(this.mesh, this.image, frameW, frameH);

      const col = i % cols;
      const row = Math.floor(i / cols);
      const dx = col * cellW + padding;
      const dy = row * cellH + padding;
      ctx.drawImage(frameCanvas, dx, dy);

      frameMeta.push({
        frame: { x: dx, y: dy, w: frameW, h: frameH },
        duration: Math.round(((this.animator.clip?.duration || 1) / frameCount) * 1000),
        pivot: { x: 0.5, y: 0.9 },
      });

      this.mesh.resetToBind();
    }

    const meta: SpriteSheetMeta = {
      image: `${animName}-spritesheet.png`,
      format: 'RGBA8888',
      size: { w: sheetW, h: sheetH },
      frameSize: { w: frameW, h: frameH },
      padding,
      animation: {
        name: animName,
        loop: this.animator.clip?.loop ?? true,
        frameCount,
        totalDuration: Math.round((this.animator.clip?.duration || 1) * 1000),
        frames: frameMeta,
      },
    };

    return { canvas, meta };
  }

  static downloadPNG(canvas: HTMLCanvasElement, filename: string): void {
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 'image/png');
  }

  static downloadJSON(data: unknown, filename: string): void {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  static downloadRigData(skeleton: Skeleton, filename: string): void {
    const data = {
      joints: skeleton.bindJoints.map((j, i) => ({
        name: JOINT_NAMES[i]?.toLowerCase().replace(/\s+/g, '_') || `joint_${i}`,
        x: Math.round(j.x * 100) / 100,
        y: Math.round(j.y * 100) / 100,
      })),
      bones: Object.values(skeleton.bones).map((b: any) => ({
        name: b.name,
        startJoint: b.start,
        endJoint: b.end,
        length: Math.round(b.length * 100) / 100,
        restAngle: Math.round(b.restAngle * 1000) / 1000,
        parent: b.parent,
      })),
    };
    Exporter.downloadJSON(data, filename);
  }
}
