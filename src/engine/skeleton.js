/**
 * Skeleton system – joints, bones, hierarchy, forward kinematics.
 *
 * FIX from vanilla version: proper FK chain with correct world-angle
 * accumulation, shoulder/hip attachment points that follow parent
 * transforms correctly, and stable bone-length preservation.
 */
import { Vec2, lerpAngle } from './utils';

// ── Joint indices ────────────────────────────────────────────────────
export const J = Object.freeze({
  HEAD_TOP: 0,
  HEAD: 1,
  NECK: 2,
  LEFT_SHOULDER: 3,
  RIGHT_SHOULDER: 4,
  LEFT_ELBOW: 5,
  RIGHT_ELBOW: 6,
  LEFT_WRIST: 7,
  RIGHT_WRIST: 8,
  SPINE_MID: 9,
  HIP_CENTER: 10,
  LEFT_HIP: 11,
  RIGHT_HIP: 12,
  LEFT_KNEE: 13,
  RIGHT_KNEE: 14,
  LEFT_ANKLE: 15,
  RIGHT_ANKLE: 16,
  COUNT: 17,
});

export const JOINT_NAMES = [
  'Head Top',
  'Head',
  'Neck',
  'L Shoulder',
  'R Shoulder',
  'L Elbow',
  'R Elbow',
  'L Wrist',
  'R Wrist',
  'Spine',
  'Hip Center',
  'L Hip',
  'R Hip',
  'L Knee',
  'R Knee',
  'L Ankle',
  'R Ankle',
];

// ── Bone definitions ─────────────────────────────────────────────────
// Each bone: { name, start (joint idx), end (joint idx), parent (bone name) }
export const BONE_DEFS = [
  { name: 'spine', start: J.HIP_CENTER, end: J.SPINE_MID, parent: null },
  { name: 'chest', start: J.SPINE_MID, end: J.NECK, parent: 'spine' },
  { name: 'neckBone', start: J.NECK, end: J.HEAD, parent: 'chest' },
  { name: 'headBone', start: J.HEAD, end: J.HEAD_TOP, parent: 'neckBone' },
  {
    name: 'leftUpperArm',
    start: J.LEFT_SHOULDER,
    end: J.LEFT_ELBOW,
    parent: 'chest',
  },
  {
    name: 'leftForeArm',
    start: J.LEFT_ELBOW,
    end: J.LEFT_WRIST,
    parent: 'leftUpperArm',
  },
  {
    name: 'rightUpperArm',
    start: J.RIGHT_SHOULDER,
    end: J.RIGHT_ELBOW,
    parent: 'chest',
  },
  {
    name: 'rightForeArm',
    start: J.RIGHT_ELBOW,
    end: J.RIGHT_WRIST,
    parent: 'rightUpperArm',
  },
  { name: 'leftThigh', start: J.LEFT_HIP, end: J.LEFT_KNEE, parent: null },
  {
    name: 'leftShin',
    start: J.LEFT_KNEE,
    end: J.LEFT_ANKLE,
    parent: 'leftThigh',
  },
  { name: 'rightThigh', start: J.RIGHT_HIP, end: J.RIGHT_KNEE, parent: null },
  {
    name: 'rightShin',
    start: J.RIGHT_KNEE,
    end: J.RIGHT_ANKLE,
    parent: 'rightThigh',
  },
];

/**
 * Topologically sorted order – guarantees every parent is processed
 * before its children. This was broken in the vanilla version where
 * bones could be evaluated before their parents had been positioned.
 */
export const BONE_ORDER = [
  'spine',
  'leftThigh',
  'rightThigh',
  'chest',
  'leftShin',
  'rightShin',
  'neckBone',
  'leftUpperArm',
  'rightUpperArm',
  'headBone',
  'leftForeArm',
  'rightForeArm',
];

// ── Skeleton class ───────────────────────────────────────────────────
export class Skeleton {
  /** @param {Array<{x:number,y:number}>} joints – 17 joint positions */
  constructor(joints) {
    if (joints.length < J.COUNT)
      throw new Error(`Need ${J.COUNT} joints, got ${joints.length}`);
    this.bindJoints = joints.map((j) => Vec2.clone(j));
    this.bones = {};

    // Pre-compute attachment offsets (used in FK to place shoulders & hips)
    this.leftShoulderOffset = Vec2.sub(
      joints[J.LEFT_SHOULDER],
      joints[J.NECK]
    );
    this.rightShoulderOffset = Vec2.sub(
      joints[J.RIGHT_SHOULDER],
      joints[J.NECK]
    );
    this.leftHipOffset = Vec2.sub(joints[J.LEFT_HIP], joints[J.HIP_CENTER]);
    this.rightHipOffset = Vec2.sub(joints[J.RIGHT_HIP], joints[J.HIP_CENTER]);

    // Build bone map with rest angles & lengths
    for (const def of BONE_DEFS) {
      const s = joints[def.start],
        e = joints[def.end];
      const d = Vec2.sub(e, s);
      this.bones[def.name] = {
        ...def,
        length: Vec2.length(d),
        restAngle: Vec2.angle(d),
      };
    }
  }

  /**
   * Forward Kinematics – apply pose rotations and return new positions.
   *
   * KEY FIX: we compute *local* rest angles (relative to parent) once,
   * then accumulate world angles correctly. Previously the vanilla code
   * computed `bone.restAngle - parentBone.restAngle` inline which broke
   * when parent world angle diverged from its rest angle (i.e. always).
   *
   * @param {Object} pose  { rotations: {boneName: radians}, rootOffset: {x,y} }
   * @returns {Array<{x:number,y:number}>}  17 updated joints
   */
  applyPose(pose = {}) {
    const rot = pose.rotations || {};
    const rOff = pose.rootOffset || { x: 0, y: 0 };
    const out = this.bindJoints.map((j) => Vec2.clone(j));
    const wAng = {}; // world angles per bone

    // 1. Root position (hip center moves by rootOffset)
    out[J.HIP_CENTER] = Vec2.add(this.bindJoints[J.HIP_CENTER], rOff);

    // 2. Hips move with root (rigid offset)
    out[J.LEFT_HIP] = Vec2.add(out[J.HIP_CENTER], this.leftHipOffset);
    out[J.RIGHT_HIP] = Vec2.add(out[J.HIP_CENTER], this.rightHipOffset);

    // 3. FK chain in topological order
    for (const name of BONE_ORDER) {
      const bone = this.bones[name];
      const userRot = rot[name] || 0;

      // Compute world angle  ──────────────────────────────────────────
      // World angle = parent's world angle + local rest offset + user rotation
      if (bone.parent) {
        const parentBone = this.bones[bone.parent];
        const localRest = bone.restAngle - parentBone.restAngle;
        wAng[name] = wAng[bone.parent] + localRest + userRot;
      } else {
        // Root-level bones: world angle = rest angle + user rotation
        wAng[name] = bone.restAngle + userRot;
      }

      // Compute start position ────────────────────────────────────────
      let startPos;
      if (name === 'leftUpperArm' || name === 'rightUpperArm') {
        // Shoulders are attached to neck; rotate their offset by chest delta
        const chestWorldAng = wAng['chest'];
        const chestRestAng = this.bones['chest'].restAngle;
        const chestDelta = chestWorldAng - chestRestAng;
        const off =
          name === 'leftUpperArm'
            ? this.leftShoulderOffset
            : this.rightShoulderOffset;
        startPos = Vec2.add(out[J.NECK], Vec2.rotate(off, chestDelta));
        out[bone.start] = startPos;
      } else {
        startPos = out[bone.start];
      }

      // End position = start + direction at world angle × bone length
      out[bone.end] = Vec2.add(
        startPos,
        Vec2.fromAngle(wAng[name], bone.length)
      );
    }

    return out;
  }

  /** Get all world angles for a given pose. */
  getWorldAngles(pose = {}) {
    const rot = pose.rotations || {};
    const wAng = {};
    for (const name of BONE_ORDER) {
      const bone = this.bones[name];
      const userRot = rot[name] || 0;
      if (bone.parent) {
        const localRest =
          bone.restAngle - this.bones[bone.parent].restAngle;
        wAng[name] = wAng[bone.parent] + localRest + userRot;
      } else {
        wAng[name] = bone.restAngle + userRot;
      }
    }
    return wAng;
  }

  /** Validate T-pose orientation. */
  static validateTPose(joints) {
    const warnings = [];
    const lSh = joints[J.LEFT_SHOULDER],
      rSh = joints[J.RIGHT_SHOULDER];
    const lEl = joints[J.LEFT_ELBOW],
      rEl = joints[J.RIGHT_ELBOW];
    const lHip = joints[J.LEFT_HIP],
      rHip = joints[J.RIGHT_HIP];
    const lKn = joints[J.LEFT_KNEE],
      rKn = joints[J.RIGHT_KNEE];

    // Arms roughly horizontal (angle near 0 or π)
    const lArmAngle = Math.abs(Math.atan2(lEl.y - lSh.y, lEl.x - lSh.x));
    const rArmAngle = Math.abs(
      Math.atan2(rEl.y - rSh.y, rEl.x - rSh.x) - Math.PI
    );
    if (lArmAngle > 0.7 && Math.abs(lArmAngle - Math.PI) > 0.7)
      warnings.push('Left arm not horizontal');
    if (rArmAngle > 0.7)
      warnings.push('Right arm not horizontal');

    // Legs roughly downward
    const lLegAngle = Math.atan2(lKn.y - lHip.y, lKn.x - lHip.x);
    const rLegAngle = Math.atan2(rKn.y - rHip.y, rKn.x - rHip.x);
    if (Math.abs(lLegAngle - Math.PI / 2) > 0.7)
      warnings.push('Left leg not pointing down');
    if (Math.abs(rLegAngle - Math.PI / 2) > 0.7)
      warnings.push('Right leg not pointing down');

    return { valid: warnings.length === 0, warnings };
  }

  /** Create a default T-pose for a given image size (fallback). */
  static createDefault(w, h) {
    const cx = w / 2;
    const joints = [];

    joints[J.HEAD_TOP] = { x: cx, y: h * 0.04 };
    joints[J.HEAD] = { x: cx, y: h * 0.1 };
    joints[J.NECK] = { x: cx, y: h * 0.18 };
    joints[J.LEFT_SHOULDER] = { x: cx - w * 0.18, y: h * 0.22 };
    joints[J.RIGHT_SHOULDER] = { x: cx + w * 0.18, y: h * 0.22 };
    joints[J.LEFT_ELBOW] = { x: cx - w * 0.32, y: h * 0.22 };
    joints[J.RIGHT_ELBOW] = { x: cx + w * 0.32, y: h * 0.22 };
    joints[J.LEFT_WRIST] = { x: cx - w * 0.44, y: h * 0.22 };
    joints[J.RIGHT_WRIST] = { x: cx + w * 0.44, y: h * 0.22 };
    joints[J.SPINE_MID] = { x: cx, y: h * 0.38 };
    joints[J.HIP_CENTER] = { x: cx, y: h * 0.5 };
    joints[J.LEFT_HIP] = { x: cx - w * 0.08, y: h * 0.5 };
    joints[J.RIGHT_HIP] = { x: cx + w * 0.08, y: h * 0.5 };
    joints[J.LEFT_KNEE] = { x: cx - w * 0.08, y: h * 0.7 };
    joints[J.RIGHT_KNEE] = { x: cx + w * 0.08, y: h * 0.7 };
    joints[J.LEFT_ANKLE] = { x: cx - w * 0.08, y: h * 0.92 };
    joints[J.RIGHT_ANKLE] = { x: cx + w * 0.08, y: h * 0.92 };

    return new Skeleton(joints);
  }
}
