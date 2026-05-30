import { Vec2, clamp, pointToSegmentDist } from './utils';
import { BONE_DEFS, BONE_ORDER } from './skeleton';
import type { Vec2 as Vec2Type, Pose } from '../types/engine';

const MAX_INFLUENCES = 4;
const GRID_COLS = 20;
const GRID_ROWS = 28;

export class SpriteMesh {
  image: HTMLCanvasElement;
  width: number;
  height: number;
  positions: Vec2Type[];
  bindPositions: Vec2Type[];
  uvs: Vec2Type[];
  triangles: number[][];
  weights: Array<Array<{ bone: number; weight: number }>>;
  private alpha: Uint8Array;

  constructor(cleanImage: HTMLCanvasElement, bindJoints: Vec2Type[]) {
    this.image = cleanImage;
    this.width = cleanImage.width;
    this.height = cleanImage.height;
    this.alpha = this._extractAlpha(cleanImage);
    this.positions = [];
    this.bindPositions = [];
    this.uvs = [];
    this.triangles = [];
    this.weights = [];

    this._buildGrid();
    this._cullTransparent();
    this._computeWeights(bindJoints);
    this.bindPositions = this.positions.map((p) => Vec2.clone(p));
  }

  private _extractAlpha(canvas: HTMLCanvasElement): Uint8Array {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;    const data = ctx.getImageData(0, 0, this.width, this.height).data;
    const alpha = new Uint8Array(this.width * this.height);
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = data[i * 4 + 3];
    }
    return alpha;
  }

  private _buildGrid(): void {
    const cols = GRID_COLS;
    const rows = GRID_ROWS;

    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const x = (c / cols) * this.width;
        const y = (r / rows) * this.height;
        this.positions.push({ x, y });
        this.uvs.push({ x, y });
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tl = r * (cols + 1) + c;
        const tr = tl + 1;
        const bl = (r + 1) * (cols + 1) + c;
        const br = bl + 1;
        this.triangles.push([tl, tr, bl]);
        this.triangles.push([tr, br, bl]);
      }
    }
  }

  private _cullTransparent(): void {
    this.triangles = this.triangles.filter((tri) => this._triHasPixels(tri));
  }

  private _triHasPixels(tri: number[]): boolean {
    const [a, b, c] = tri.map((i) => this.positions[i]);
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(this.width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(this.height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));

    const step = Math.max(1, Math.floor(Math.max(maxX - minX, maxY - minY) / 5));
    for (let y = minY; y <= maxY; y += step) {
      for (let x = minX; x <= maxX; x += step) {
        if (this.alpha[y * this.width + x] > 20) return true;
      }
    }
    const cx = Math.round((a.x + b.x + c.x) / 3);
    const cy = Math.round((a.y + b.y + c.y) / 3);
    if (
      cx >= 0 && cx < this.width &&
      cy >= 0 && cy < this.height &&
      this.alpha[cy * this.width + cx] > 20
    )
      return true;

    return false;
  }

  private _computeWeights(joints: Vec2Type[]): void {
    const segments = BONE_DEFS.map((def) => ({
      name: def.name,
      a: Vec2.clone(joints[def.start]),
      b: Vec2.clone(joints[def.end]),
    }));

    this.weights = this.positions.map((p) => {
      const dists = segments.map((seg, bi) => ({
        bi,
        dist: pointToSegmentDist(p, seg.a, seg.b),
      }));
      dists.sort((a, b) => a.dist - b.dist);

      const topN = dists.slice(0, MAX_INFLUENCES);
      const sigma = Math.max(topN[0].dist, 8);

      let entries = topN.map((d) => ({
        bone: d.bi,
        weight: 1 / (d.dist * d.dist + sigma * 0.3 + 1),
      }));

      const sum = entries.reduce((s, e) => s + e.weight, 0);
      if (sum > 0) entries.forEach((e) => (e.weight /= sum));
      return entries;
    });
  }

  deform(
    bindJoints: Vec2Type[],
    posedJoints: Vec2Type[],
    wAngBind: Record<string, number>,
    wAngPosed: Record<string, number>,
  ): void {
    const transforms = BONE_DEFS.map((def) => {
      const bStart = bindJoints[def.start];
      const pStart = posedJoints[def.start];
      const dAngle = (wAngPosed[def.name] || 0) - (wAngBind[def.name] || 0);
      return { bStart, pStart, dAngle };
    });

    for (let vi = 0; vi < this.positions.length; vi++) {
      const bind = this.bindPositions[vi];
      let x = 0;
      let y = 0;

      for (const { bone, weight } of this.weights[vi]) {
        const t = transforms[bone];
        const dx = bind.x - t.bStart.x;
        const dy = bind.y - t.bStart.y;
        const cos = Math.cos(t.dAngle);
        const sin = Math.sin(t.dAngle);
        x += (t.pStart.x + dx * cos - dy * sin) * weight;
        y += (t.pStart.y + dx * sin + dy * cos) * weight;
      }

      this.positions[vi].x = x;
      this.positions[vi].y = y;
    }
  }

  resetToBind(): void {
    for (let i = 0; i < this.positions.length; i++) {
      this.positions[i].x = this.bindPositions[i].x;
      this.positions[i].y = this.bindPositions[i].y;
    }
  }

  getBounds(): { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number } {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const tri of this.triangles) {
      for (const vi of tri) {
        const p = this.positions[vi];
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }
}
