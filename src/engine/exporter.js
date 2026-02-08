/**
 * Sprite-sheet exporter – composites frames into a grid PNG + JSON metadata.
 */

export class Exporter {
  constructor({ renderer, mesh, skeleton, animator, image }) {
    Object.assign(this, { renderer, mesh, skeleton, animator, image });
  }

  generate(settings) {
    const {
      frameCount = 8,
      cols = 4,
      frameW = 256,
      frameH = 256,
      padding = 1,
      animName = this.animator.clip?.name || 'animation',
    } = settings;

    const rows = Math.ceil(frameCount / cols);
    const cellW = frameW + padding * 2;
    const cellH = frameH + padding * 2;
    const sheetW = cols * cellW;
    const sheetH = rows * cellH;

    const canvas = document.createElement('canvas');
    canvas.width = sheetW;
    canvas.height = sheetH;
    const ctx = canvas.getContext('2d');

    const poses = this.animator.sampleFrames(frameCount);
    const frameMeta = [];
    const bindJoints = this.skeleton.bindJoints;
    const wAngBind = this.skeleton.getWorldAngles();

    for (let i = 0; i < frameCount; i++) {
      const pose = poses[i];
      const posedJoints = this.skeleton.applyPose(pose);
      const wAngPosed = this.skeleton.getWorldAngles(pose);

      this.mesh.deform(bindJoints, posedJoints, wAngBind, wAngPosed);
      const frameCanvas = this.renderer.renderFrameOffscreen(
        this.mesh,
        this.image,
        frameW,
        frameH
      );

      const col = i % cols;
      const row = Math.floor(i / cols);
      const dx = col * cellW + padding;
      const dy = row * cellH + padding;
      ctx.drawImage(frameCanvas, dx, dy);

      frameMeta.push({
        frame: { x: dx, y: dy, w: frameW, h: frameH },
        duration: Math.round(
          ((this.animator.clip?.duration || 1) / frameCount) * 1000
        ),
        pivot: { x: 0.5, y: 0.9 },
      });

      this.mesh.resetToBind();
    }

    const meta = {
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

  static downloadPNG(canvas, filename) {
    canvas.toBlob((blob) => {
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

  static downloadJSON(data, filename) {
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

  static downloadRigData(skeleton, filename) {
    const data = {
      joints: skeleton.bindJoints.map((j, i) => ({
        name: [
          'head_top', 'head', 'neck', 'l_shoulder', 'r_shoulder',
          'l_elbow', 'r_elbow', 'l_wrist', 'r_wrist',
          'spine_mid', 'hip_center', 'l_hip', 'r_hip',
          'l_knee', 'r_knee', 'l_ankle', 'r_ankle',
        ][i],
        x: Math.round(j.x * 100) / 100,
        y: Math.round(j.y * 100) / 100,
      })),
      bones: Object.values(skeleton.bones).map((b) => ({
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
