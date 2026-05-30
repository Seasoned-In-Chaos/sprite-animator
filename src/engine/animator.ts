import { Vec2, lerp, lerpAngle, EASING } from './utils';
import type { Vec2 as Vec2Type, Pose, AnimationClip, Keyframe } from '../types/engine';

export class Animator {
  clip: AnimationClip | null = null;
  speed: number = 1;
  playing: boolean = false;
  normTime: number = 0;
  onFrame: ((pose: Pose, normTime: number) => void) | null = null;

  private _lastTimestamp: number = 0;
  private _rafId: number = 0;

  setClip(clip: AnimationClip, autoPlay: boolean = false): void {
    this.clip = clip;
    this.normTime = 0;
    this.playing = false;
    if (autoPlay) this.play();
  }

  play(): void {
    if (this.playing || !this.clip) return;
    this.playing = true;
    this._lastTimestamp = performance.now();
    this._tick(this._lastTimestamp);
  }

  pause(): void {
    this.playing = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }

  stop(): void {
    this.pause();
    this.normTime = 0;
  }

  seek(t: number): void {
    this.normTime = clamp(t, 0, 1);
    if (this.clip) {
      const pose = this._computePose(this.normTime);
      this.onFrame?.(pose, this.normTime);
    }
  }

  stepFrame(fps: number, dir: 1 | -1): void {
    if (!this.clip) return;
    const step = 1 / (this.clip.duration * fps);
    this.seek(this.normTime + step * dir);
  }

  sampleFrames(count: number): Pose[] {
    if (!this.clip) return [];
    const poses: Pose[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / count;
      poses.push(this._computePose(t));
    }
    return poses;
  }

  private _tick = (timestamp: number): void => {
    if (!this.playing || !this.clip) return;

    const dt = (timestamp - this._lastTimestamp) / 1000;
    this._lastTimestamp = timestamp;

    this.normTime += (dt * this.speed) / this.clip.duration;

    if (this.normTime >= 1) {
      if (this.clip.loop) {
        this.normTime = this.normTime % 1;
      } else {
        this.normTime = 1;
        this.playing = false;
      }
    }

    const pose = this._computePose(this.normTime);
    this.onFrame?.(pose, this.normTime);

    if (this.playing) {
      this._rafId = requestAnimationFrame(this._tick);
    }
  };

  private _computePose(normTime: number): Pose {
    if (!this.clip) return { rotations: {}, rootOffset: { x: 0, y: 0 } };

    const kfs = this.clip.keyframes;
    const t = this.clip.loop ? normTime % 1 : Math.min(normTime, 1);

    let prevKf = kfs[0];
    let nextKf = kfs[kfs.length - 1];

    for (let i = 0; i < kfs.length - 1; i++) {
      if (t >= kfs[i].time && t <= kfs[i + 1].time) {
        prevKf = kfs[i];
        nextKf = kfs[i + 1];
        break;
      }
    }

    const span = nextKf.time - prevKf.time;
    const localT = span > 0 ? (t - prevKf.time) / span : 0;

    const easeFn = EASING[this.clip.easing] || EASING.linear;
    const easedT = easeFn(localT);

    const rotations: Record<string, number> = {};
    const allBoneNames = new Set<string>([
      ...Object.keys(prevKf.bones),
      ...Object.keys(nextKf.bones),
    ]);
    for (const name of allBoneNames) {
      const a = prevKf.bones[name] || 0;
      const b = nextKf.bones[name] || 0;
      rotations[name] = lerpAngle(a, b, easedT);
    }

    const rootOffset = Vec2.lerp(prevKf.rootOffset, nextKf.rootOffset, easedT);

    return { rotations, rootOffset };
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
