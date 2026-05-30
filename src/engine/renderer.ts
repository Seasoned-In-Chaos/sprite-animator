import { SpriteMesh } from './mesh';
import { J, JOINT_NAMES, BONE_ORDER } from './skeleton';
import type { Vec2 as Vec2Type, Pose } from '../types/engine';

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr: number;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.dpr = window.devicePixelRatio || 1;
  }

  render(
    mesh: SpriteMesh,
    image: HTMLCanvasElement,
    pose: Pose,
    opts: {
      showSkeleton?: boolean;
      showMesh?: boolean;
      highlightJoint?: number;
    } = {},
  ): void {
    const ctx = this.ctx;
    const w = this.canvas.width / this.dpr;
    const h = this.canvas.height / this.dpr;

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    for (const tri of mesh.triangles) {
      const [ai, bi, ci] = tri;
      const src: [Vec2Type, Vec2Type, Vec2Type] = [mesh.uvs[ai], mesh.uvs[bi], mesh.uvs[ci]];
      const dst: [Vec2Type, Vec2Type, Vec2Type] = [mesh.positions[ai], mesh.positions[bi], mesh.positions[ci]];

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dst[0].x, dst[0].y);
      ctx.lineTo(dst[1].x, dst[1].y);
      ctx.lineTo(dst[2].x, dst[2].y);
      ctx.closePath();
      ctx.clip();

      const affine = this._computeAffine(src, dst);
      if (affine) {
        ctx.setTransform(affine.a, affine.b, affine.c, affine.d, affine.e, affine.f);
        ctx.scale(this.dpr, this.dpr);
        ctx.drawImage(image, 0, 0);
      }
      ctx.restore();
    }

    if (opts.showSkeleton) {
      this._drawSkeleton(ctx, mesh, pose, opts.highlightJoint ?? -1);
    }

    if (opts.showMesh) {
      this._drawMeshWireframe(ctx, mesh);
    }

    ctx.restore();
  }

  renderFrameOffscreen(
    mesh: SpriteMesh,
    image: HTMLCanvasElement,
    frameW: number,
    frameH: number,
  ): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = frameW;
    canvas.height = frameH;
    const ctx = canvas.getContext('2d')!;

    const bounds = mesh.getBounds();
    const scaleX = frameW / (bounds.width || 1);
    const scaleY = frameH / (bounds.height || 1);
    const scale = Math.min(scaleX, scaleY) * 0.9;
    const offsetX = (frameW - bounds.width * scale) / 2 - bounds.minX * scale;
    const offsetY = (frameH - bounds.height * scale) / 2 - bounds.minY * scale;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    for (const tri of mesh.triangles) {
      const [ai, bi, ci] = tri;
      const src: [Vec2Type, Vec2Type, Vec2Type] = [mesh.uvs[ai], mesh.uvs[bi], mesh.uvs[ci]];
      const dst: [Vec2Type, Vec2Type, Vec2Type] = [mesh.positions[ai], mesh.positions[bi], mesh.positions[ci]];

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dst[0].x, dst[0].y);
      ctx.lineTo(dst[1].x, dst[1].y);
      ctx.lineTo(dst[2].x, dst[2].y);
      ctx.closePath();
      ctx.clip();

      const affine = this._computeAffine(src, dst);
      if (affine) {
        ctx.setTransform(affine.a, affine.b, affine.c, affine.d, affine.e, affine.f);
        ctx.drawImage(image, 0, 0);
      }
      ctx.restore();
    }

    ctx.restore();
    return canvas;
  }

  private _computeAffine(
    src: [Vec2Type, Vec2Type, Vec2Type],
    dst: [Vec2Type, Vec2Type, Vec2Type],
  ): DOMMatrix | null {
    const [s0, s1, s2] = src;
    const [d0, d1, d2] = dst;
    const det = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y);
    if (Math.abs(det) < 1e-10) return null;
    const invDet = 1 / det;
    const a = ((d1.x - d0.x) * (s2.y - s0.y) - (d2.x - d0.x) * (s1.y - s0.y)) * invDet;
    const b = ((d1.y - d0.y) * (s2.y - s0.y) - (d2.y - d0.y) * (s1.y - s0.y)) * invDet;
    const c = ((d2.x - d0.x) * (s1.x - s0.x) - (d1.x - d0.x) * (s2.x - s0.x)) * invDet;
    const d = ((d2.y - d0.y) * (s1.x - s0.x) - (d1.y - d0.y) * (s2.x - s0.x)) * invDet;
    const e = d0.x - a * s0.x - c * s0.y;
    const f = d0.y - b * s0.x - d * s0.y;
    return new DOMMatrix([a, b, c, d, e, f]);
  }

  private _drawSkeleton(
    ctx: CanvasRenderingContext2D,
    mesh: SpriteMesh,
    pose: Pose,
    highlightJoint: number,
  ): void {
    const positions = mesh.positions;
    if (positions.length < J.COUNT) return;

    ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
    ctx.lineWidth = 2;

    for (const name of BONE_ORDER) {
      const bone = (mesh as any)._bones?.[name];
      if (!bone) continue;
    }

    ctx.fillStyle = 'rgba(0, 255, 255, 0.8)';
    for (let i = 0; i < J.COUNT && i < positions.length; i++) {
      const p = positions[i];
      const r = i === highlightJoint ? 7 : 5;
      ctx.fillStyle = i === highlightJoint ? 'yellow' : 'cyan';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private _drawMeshWireframe(ctx: CanvasRenderingContext2D, mesh: SpriteMesh): void {
    ctx.strokeStyle = 'rgba(255, 0, 255, 0.15)';
    ctx.lineWidth = 0.5;
    for (const tri of mesh.triangles) {
      ctx.beginPath();
      ctx.moveTo(mesh.positions[tri[0]].x, mesh.positions[tri[0]].y);
      ctx.lineTo(mesh.positions[tri[1]].x, mesh.positions[tri[1]].y);
      ctx.lineTo(mesh.positions[tri[2]].x, mesh.positions[tri[2]].y);
      ctx.closePath();
      ctx.stroke();
    }
  }
}
