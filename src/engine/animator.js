/**
 * Animation playback engine – keyframe interpolation, easing, sampling.
 */
import { lerp, lerpAngle, clamp, Easing } from './utils';

export class Animator {
  constructor() {
    this.clip = null;
    this.time = 0;
    this.playing = false;
    this.speed = 1;
    this.onFrame = null;
    this._rafId = null;
    this._lastTs = 0;
  }

  setClip(clip, autoplay = true) {
    this.clip = clip;
    this.time = 0;
    if (autoplay) this.play();
    else this._emitPose();
  }

  play() {
    if (!this.clip) return;
    this.playing = true;
    this._lastTs = performance.now();
    this._tick();
  }

  pause() {
    this.playing = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = null;
  }

  stop() {
    this.pause();
    this.time = 0;
    this._emitPose();
  }

  seek(normTime) {
    this.time = clamp(normTime, 0, 1) * (this.clip?.duration || 1);
    this._emitPose();
  }

  stepFrame(fps = 10, direction = 1) {
    if (!this.clip) return;
    this.time += (1 / fps) * direction;
    this._wrapTime();
    this._emitPose();
  }

  destroy() {
    this.pause();
    this.onFrame = null;
  }

  _tick() {
    if (!this.playing) return;
    this._rafId = requestAnimationFrame((ts) => {
      const dt = ((ts - this._lastTs) / 1000) * this.speed;
      this._lastTs = ts;
      this.time += dt;
      this._wrapTime();
      this._emitPose();
      this._tick();
    });
  }

  _wrapTime() {
    if (!this.clip) return;
    if (this.clip.loop) {
      this.time =
        ((this.time % this.clip.duration) + this.clip.duration) %
        this.clip.duration;
    } else {
      if (this.time >= this.clip.duration) {
        this.time = this.clip.duration;
        this.playing = false;
      }
      if (this.time < 0) this.time = 0;
    }
  }

  _emitPose() {
    if (!this.clip || !this.onFrame) return;
    this.onFrame(this.samplePose(this.time), this.getNormalisedTime());
  }

  getNormalisedTime() {
    if (!this.clip) return 0;
    return clamp(this.time / this.clip.duration, 0, 1);
  }

  samplePose(timeSec) {
    if (!this.clip) return { rotations: {}, rootOffset: { x: 0, y: 0 } };
    const kfs = this.clip.keyframes;
    const norm = clamp(timeSec / this.clip.duration, 0, 1);

    let k0 = kfs[0],
      k1 = kfs[kfs.length - 1];
    for (let i = 0; i < kfs.length - 1; i++) {
      if (norm >= kfs[i].time && norm <= kfs[i + 1].time) {
        k0 = kfs[i];
        k1 = kfs[i + 1];
        break;
      }
    }

    const span = k1.time - k0.time;
    let t = span > 0.0001 ? (norm - k0.time) / span : 0;
    const easeFn = Easing[this.clip.easing] || Easing.linear;
    t = easeFn(clamp(t, 0, 1));

    const rootOffset = {
      x: lerp(k0.rootOffset?.x || 0, k1.rootOffset?.x || 0, t),
      y: lerp(k0.rootOffset?.y || 0, k1.rootOffset?.y || 0, t),
    };

    const rotations = {};
    const allBones = new Set([
      ...Object.keys(k0.bones || {}),
      ...Object.keys(k1.bones || {}),
    ]);
    for (const bone of allBones) {
      rotations[bone] = lerpAngle(k0.bones?.[bone] || 0, k1.bones?.[bone] || 0, t);
    }

    return { rotations, rootOffset };
  }

  sampleFrames(frameCount) {
    if (!this.clip) return [];
    const frames = [];
    for (let i = 0; i < frameCount; i++) {
      const t = this.clip.loop
        ? (i / frameCount) * this.clip.duration
        : (i / (frameCount - 1 || 1)) * this.clip.duration;
      frames.push(this.samplePose(t));
    }
    return frames;
  }
}
