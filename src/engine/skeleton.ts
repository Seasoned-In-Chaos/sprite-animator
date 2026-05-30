import { Vec2, lerpAngle } from './utils';
import type { Vec2 as Vec2Type, Pose, BoneDef } from '../types/engine';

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

export const JOINT_NAMES: string[] = [
  'Head Top', 'Head', 'Neck',
  'L Shoulder', 'R Shoulder',
  'L Elbow', 'R Elbow',
  'L Wrist', 'R Wrist',
  'Spine', 'Hip Center',
  'L Hip', 'R Hip',
  'L Knee', 'R Knee',
  'L Ankle', 'R Ankle',
];

interface BoneDefInternal extends BoneDef {}

export const BONE_DEFS: BoneDefInternal[] = [
  { name: 'spine', start: J.HIP_CENTER, end: J.SPINE_MID, parent: null, length: 0, restAngle: 0 },
  { name: 'chest', start: J.SPINE_MID, end: J.NECK, parent: 'spine', length: 0, restAngle: 0 },
  { name: 'neckBone', start: J.NECK, end: J.HEAD, parent: 'chest', length: 0, restAngle: 0 },
  { name: 'headBone', start: J.HEAD, end: J.HEAD_TOP, parent: 'neckBone', length: 0, restAngle: 0 },
  { name: 'leftUpperArm', start: J.LEFT_SHOULDER, end: J.LEFT_ELBOW, parent: 'chest', length: 0, restAngle: 0 },
  { name: 'leftForeArm', start: J.LEFT_ELBOW, end: J.LEFT_WRIST, parent: 'leftUpperArm', length: 0, restAngle: 0 },
  { name: 'rightUpperArm', start: J.RIGHT_SHOULDER, end: J.RIGHT_ELBOW, parent: 'chest', length: 0, restAngle: 0 },
  { name: 'rightForeArm', start: J.RIGHT_ELBOW, end: J.RIGHT_WRIST, parent: 'rightUpperArm', length: 0, restAngle: 0 },
  { name: 'leftThigh', start: J.LEFT_HIP, end: J.LEFT_KNEE, parent: null, length: 0, restAngle: 0 },
  { name: 'leftShin', start: J.LEFT_KNEE, end: J.LEFT_ANKLE, parent: 'leftThigh', length: 0, restAngle: 0 },
  { name: 'rightThigh', start: J.RIGHT_HIP, end: J.RIGHT_KNEE, parent: null, length: 0, restAngle: 0 },
  { name: 'rightShin', start: J.RIGHT_KNEE, end: J.RIGHT_ANKLE, parent: 'rightThigh', length: 0, restAngle: 0 },
];

export const BONE_ORDER: string[] = [
  'spine', 'leftThigh', 'rightThigh',
  'chest', 'leftShin', 'rightShin',
  'neckBone', 'leftUpperArm', 'rightUpperArm',
  'headBone', 'leftForeArm', 'rightForeArm',
];

export class Skeleton {
  bindJoints: Vec2Type[];
  bones: Record<string, BoneDefInternal>;
  private leftShoulderOffset: Vec2Type;
  private rightShoulderOffset: Vec2Type;
  private leftHipOffset: Vec2Type;
  private rightHipOffset: Vec2Type;

  constructor(joints: Vec2Type[]) {
    if (joints.length < J.COUNT)
      throw new Error(`Need ${J.COUNT} joints, got ${joints.length}`);

    this.bindJoints = joints.map((j) => Vec2.clone(j));
    this.bones = {};

    this.leftShoulderOffset = Vec2.sub(joints[J.LEFT_SHOULDER], joints[J.NECK]);
    this.rightShoulderOffset = Vec2.sub(joints[J.RIGHT_SHOULDER], joints[J.NECK]);
    this.leftHipOffset = Vec2.sub(joints[J.LEFT_HIP], joints[J.HIP_CENTER]);
    this.rightHipOffset = Vec2.sub(joints[J.RIGHT_HIP], joints[J.HIP_CENTER]);

    for (const def of BONE_DEFS) {
      const s = joints[def.start];
      const e = joints[def.end];
      const d = Vec2.sub(e, s);
      this.bones[def.name] = {
        ...def,
        length: Vec2.length(d),
        restAngle: Vec2.angle(d),
      };
    }
  }

  applyPose(pose: Pose = { rotations: {}, rootOffset: { x: 0, y: 0 } }): Vec2Type[] {
    const rot = pose.rotations || {};
    const rOff = pose.rootOffset || { x: 0, y: 0 };
    const out: Vec2Type[] = this.bindJoints.map((j) => Vec2.clone(j));
    const wAng: Record<string, number> = {};

    out[J.HIP_CENTER] = Vec2.add(this.bindJoints[J.HIP_CENTER], rOff);
    out[J.LEFT_HIP] = Vec2.add(out[J.HIP_CENTER], this.leftHipOffset);
    out[J.RIGHT_HIP] = Vec2.add(out[J.HIP_CENTER], this.rightHipOffset);

    for (const name of BONE_ORDER) {
      const bone = this.bones[name];
      const userRot = rot[name] || 0;

      if (bone.parent) {
        const parentBone = this.bones[bone.parent!];
        const localRest = bone.restAngle - parentBone.restAngle;
        wAng[name] = wAng[bone.parent!] + localRest + userRot;
      } else {
        wAng[name] = bone.restAngle + userRot;
      }

      let startPos: Vec2Type;
      if (name === 'leftUpperArm' || name === 'rightUpperArm') {
        const chestWorldAng = wAng['chest'];
        const chestRestAng = this.bones['chest'].restAngle;
        const chestDelta = chestWorldAng - chestRestAng;
        const off = name === 'leftUpperArm' ? this.leftShoulderOffset : this.rightShoulderOffset;
        startPos = Vec2.add(out[J.NECK], Vec2.rotate(off, chestDelta));
        out[bone.start] = startPos;
      } else {
        startPos = out[bone.start];
      }

      out[bone.end] = Vec2.add(startPos, Vec2.fromAngle(wAng[name], bone.length));
    }

    return out;
  }

  getWorldAngles(pose: Pose = { rotations: {}, rootOffset: { x: 0, y: 0 } }): Record<string, number> {
    const rot = pose.rotations || {};
    const wAng: Record<string, number> = {};
    for (const name of BONE_ORDER) {
      const bone = this.bones[name];
      const userRot = rot[name] || 0;
      if (bone.parent) {
        const localRest = bone.restAngle - this.bones[bone.parent!].restAngle;
        wAng[name] = wAng[bone.parent!] + localRest + userRot;
      } else {
        wAng[name] = bone.restAngle + userRot;
      }
    }
    return wAng;
  }

  static validateTPose(joints: Vec2Type[]): { valid: boolean; warnings: string[] } {
    const warnings: string[] = [];
    const lSh = joints[J.LEFT_SHOULDER];
    const rSh = joints[J.RIGHT_SHOULDER];
    const lEl = joints[J.LEFT_ELBOW];
    const rEl = joints[J.RIGHT_ELBOW];
    const lHip = joints[J.LEFT_HIP];
    const rHip = joints[J.RIGHT_HIP];
    const lKn = joints[J.LEFT_KNEE];
    const rKn = joints[J.RIGHT_KNEE];

    const lArmAngle = Math.abs(Math.atan2(lEl.y - lSh.y, lEl.x - lSh.x));
    const rArmAngle = Math.abs(Math.atan2(rEl.y - rSh.y, rEl.x - rSh.x) - Math.PI);
    if (lArmAngle > 0.7 && Math.abs(lArmAngle - Math.PI) > 0.7)
      warnings.push('Left arm not horizontal');
    if (rArmAngle > 0.7)
      warnings.push('Right arm not horizontal');

    const lLegAngle = Math.atan2(lKn.y - lHip.y, lKn.x - lHip.x);
    const rLegAngle = Math.atan2(rKn.y - rHip.y, rKn.x - rHip.x);
    if (Math.abs(lLegAngle - Math.PI / 2) > 0.7)
      warnings.push('Left leg not pointing down');
    if (Math.abs(rLegAngle - Math.PI / 2) > 0.7)
      warnings.push('Right leg not pointing down');

    return { valid: warnings.length === 0, warnings };
  }

  static createDefault(w: number, h: number): Skeleton {
    const cx = w / 2;
    const joints: Vec2Type[] = [];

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
