/**
 * Canvas renderer – draws deformed mesh, skeleton, wireframe.
 */
import { computeAffineTransform, triangleArea, Vec2 } from './utils';
import { BONE_DEFS } from './skeleton';

const JOINT_COLOR = '#00e5ff';
const JOINT_HL = '#ffea00';
const BONE_COLOR = 'rgba(0,229,255,0.6)';
const MESH_WIRE = 'rgba(0,255,128,0.25)';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  resize(w, h) {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    const dpr = window.devicePixelRatio || 1;
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  drawMesh(mesh, image, ox = 0, oy = 0, sc = 1) {
    const ctx = this.ctx;
    for (const tri of mesh.triangles) {
      const src = tri.map((i) => mesh.uvs[i]);
      const dst = tri.map((i) => ({
        x: mesh.positions[i].x * sc + ox,
        y: mesh.positions[i].y * sc + oy,
      }));
      if (Math.abs(triangleArea(dst[0], dst[1], dst[2])) < 0.1) continue;
      const xf = computeAffineTransform(src, dst);
      if (!xf) continue;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dst[0].x, dst[0].y);
      ctx.lineTo(dst[1].x, dst[1].y);
      ctx.lineTo(dst[2].x, dst[2].y);
      ctx.closePath();
      ctx.clip();
      ctx.setTransform(xf.a, xf.b, xf.c, xf.d, xf.e, xf.f);
      ctx.drawImage(image, 0, 0);
      ctx.restore();
    }
  }

  drawImage(image, ox = 0, oy = 0, sc = 1) {
    this.ctx.drawImage(
      image,
      ox,
      oy,
      (image.naturalWidth || image.width) * sc,
      (image.naturalHeight || image.height) * sc
    );
  }

  drawSkeleton(joints, ox = 0, oy = 0, sc = 1, highlight = -1) {
    const ctx = this.ctx;
    const p = (j) => ({ x: j.x * sc + ox, y: j.y * sc + oy });

    ctx.lineWidth = 2.5;
    ctx.strokeStyle = BONE_COLOR;
    for (const def of BONE_DEFS) {
      const a = p(joints[def.start]);
      const b = p(joints[def.end]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (let i = 0; i < joints.length; i++) {
      const jp = p(joints[i]);
      const hl = i === highlight;
      ctx.beginPath();
      ctx.arc(jp.x, jp.y, hl ? 7 : 5, 0, Math.PI * 2);
      ctx.fillStyle = hl ? JOINT_HL : JOINT_COLOR;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#000';
      ctx.stroke();
    }
  }

  drawMeshWireframe(mesh, ox = 0, oy = 0, sc = 1) {
    const ctx = this.ctx;
    ctx.strokeStyle = MESH_WIRE;
    ctx.lineWidth = 0.5;
    for (const tri of mesh.triangles) {
      const pts = tri.map((i) => ({
        x: mesh.positions[i].x * sc + ox,
        y: mesh.positions[i].y * sc + oy,
      }));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  renderFrameOffscreen(mesh, image, frameW, frameH) {
    const oc = document.createElement('canvas');
    oc.width = frameW;
    oc.height = frameH;
    const octx = oc.getContext('2d');

    const bounds = mesh.getBounds();
    const sc = Math.min(frameW / (bounds.width + 4), frameH / (bounds.height + 4));
    const offX = (frameW - bounds.width * sc) / 2 - bounds.minX * sc;
    const offY = (frameH - bounds.height * sc) / 2 - bounds.minY * sc;

    for (const tri of mesh.triangles) {
      const src = tri.map((i) => mesh.uvs[i]);
      const dst = tri.map((i) => ({
        x: mesh.positions[i].x * sc + offX,
        y: mesh.positions[i].y * sc + offY,
      }));
      if (Math.abs(triangleArea(dst[0], dst[1], dst[2])) < 0.05) continue;
      const xf = computeAffineTransform(src, dst);
      if (!xf) continue;

      octx.save();
      octx.beginPath();
      octx.moveTo(dst[0].x, dst[0].y);
      octx.lineTo(dst[1].x, dst[1].y);
      octx.lineTo(dst[2].x, dst[2].y);
      octx.closePath();
      octx.clip();
      octx.setTransform(xf.a, xf.b, xf.c, xf.d, xf.e, xf.f);
      octx.drawImage(image, 0, 0);
      octx.restore();
    }

    return oc;
  }
}
