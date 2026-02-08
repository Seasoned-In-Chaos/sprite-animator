/**
 * Math utilities, vector operations, easing functions.
 */

// ── Vector2 Operations ──────────────────────────────────────────────
export const Vec2 = {
  create: (x = 0, y = 0) => ({ x, y }),
  clone: (v) => ({ x: v.x, y: v.y }),
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
  scale: (v, s) => ({ x: v.x * s, y: v.y * s }),
  length: (v) => Math.sqrt(v.x * v.x + v.y * v.y),
  lengthSq: (v) => v.x * v.x + v.y * v.y,
  distance: (a, b) => Vec2.length(Vec2.sub(a, b)),
  dot: (a, b) => a.x * b.x + a.y * b.y,
  midpoint: (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),

  normalize(v) {
    const l = Vec2.length(v);
    return l > 1e-6 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 };
  },

  lerp: (a, b, t) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  }),

  rotate(v, angle) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
  },

  angle: (v) => Math.atan2(v.y, v.x),
  fromAngle: (angle, len = 1) => ({
    x: Math.cos(angle) * len,
    y: Math.sin(angle) * len,
  }),
};

// ── Scalar Utilities ─────────────────────────────────────────────────
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// ── Easing Functions ─────────────────────────────────────────────────
export const Easing = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => t * (2 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => --t * t * t + 1,
  easeInOutCubic: (t) =>
    t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  easeInSine: (t) => 1 - Math.cos((t * Math.PI) / 2),
  easeOutSine: (t) => Math.sin((t * Math.PI) / 2),
  easeInOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  easeOutElastic(t) {
    if (t === 0 || t === 1) return t;
    return (
      Math.pow(2, -10 * t) *
        Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) +
      1
    );
  },
  easeOutBounce(t) {
    const n1 = 7.5625,
      d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

// ── Geometry ─────────────────────────────────────────────────────────
export function pointToSegmentDist(p, a, b) {
  const ab = Vec2.sub(b, a);
  const lenSq = Vec2.lengthSq(ab);
  if (lenSq < 1e-10) return Vec2.distance(p, a);
  const t = clamp(Vec2.dot(Vec2.sub(p, a), ab) / lenSq, 0, 1);
  const proj = Vec2.add(a, Vec2.scale(ab, t));
  return Vec2.distance(p, proj);
}

export function computeAffineTransform(src, dst) {
  const det =
    src[0].x * (src[1].y - src[2].y) -
    src[0].y * (src[1].x - src[2].x) +
    (src[1].x * src[2].y - src[2].x * src[1].y);
  if (Math.abs(det) < 1e-10) return null;
  const inv = 1 / det;
  const i00 = (src[1].y - src[2].y) * inv;
  const i01 = (src[2].y - src[0].y) * inv;
  const i02 = (src[0].y - src[1].y) * inv;
  const i10 = (src[2].x - src[1].x) * inv;
  const i11 = (src[0].x - src[2].x) * inv;
  const i12 = (src[1].x - src[0].x) * inv;
  const i20 = (src[1].x * src[2].y - src[2].x * src[1].y) * inv;
  const i21 = (src[2].x * src[0].y - src[0].x * src[2].y) * inv;
  const i22 = (src[0].x * src[1].y - src[1].x * src[0].y) * inv;
  return {
    a: i00 * dst[0].x + i01 * dst[1].x + i02 * dst[2].x,
    b: i00 * dst[0].y + i01 * dst[1].y + i02 * dst[2].y,
    c: i10 * dst[0].x + i11 * dst[1].x + i12 * dst[2].x,
    d: i10 * dst[0].y + i11 * dst[1].y + i12 * dst[2].y,
    e: i20 * dst[0].x + i21 * dst[1].x + i22 * dst[2].x,
    f: i20 * dst[0].y + i21 * dst[1].y + i22 * dst[2].y,
  };
}

export function triangleArea(a, b, c) {
  return 0.5 * ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
}
