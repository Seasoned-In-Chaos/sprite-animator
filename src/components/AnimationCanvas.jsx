import { useEffect, useRef, useCallback } from 'react';
import useProjectStore from '../stores/useProjectStore';
import useAnimationStore from '../stores/useAnimationStore';
import useRigStore from '../stores/useRigStore';
import usePipelineStore from '../stores/usePipelineStore';
import { usePipeline } from '../hooks/usePipeline';
import { Vec2, BONE_DEFS } from '../engine';

function drawBones(ctx, joints, highlightJoint) {
  for (const bone of BONE_DEFS) {
    const a = joints[bone.start];
    const b = joints[bone.end];
    if (!a || !b) continue;

    const highlighted = bone.start === highlightJoint || bone.end === highlightJoint;

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = highlighted ? '#ffdd00' : 'rgba(0, 255, 255, 0.6)';
    ctx.lineWidth = highlighted ? 2.5 : 1.5;
    ctx.stroke();
  }
}

function drawJointDots(ctx, joints, highlightJoint) {
  for (let i = 0; i < joints.length; i++) {
    const p = joints[i];
    const highlighted = i === highlightJoint;
    const r = highlighted ? 8 : 5;

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = highlighted ? '#ffdd00' : '#00ffff';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (highlighted) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 221, 0, 0.4)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

export default function AnimationCanvas() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const dragRef = useRef({ active: false, jointIdx: -1 });
  const layoutRef = useRef({ scale: 1, ox: 0, oy: 0 });
  const ctxRef = useRef(null);

  const cleanImage = useProjectStore((s) => s.cleanImage);
  const originalImage = useProjectStore((s) => s.originalImage);
  const joints = useProjectStore((s) => s.joints);
  const currentPose = useAnimationStore((s) => s.currentPose);
  const normTime = useAnimationStore((s) => s.normTime);
  const showSkeleton = useAnimationStore((s) => s.showSkeleton);
  const showMesh = useAnimationStore((s) => s.showMesh);
  const highlightJoint = useAnimationStore((s) => s.highlightJoint);
  const skeleton = useRigStore((s) => s.skeleton);
  const mesh = useRigStore((s) => s.mesh);
  const showOriginal = usePipelineStore((s) => s.showOriginal);
  const { moveJoint } = usePipeline();

  const displayImage = showOriginal ? originalImage : (cleanImage || originalImage);

  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const resizeCanvas = () => {
      const cw = containerRef.current.clientWidth;
      const ch = containerRef.current.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      canvasRef.current.width = cw * dpr;
      canvasRef.current.height = ch * dpr;
      canvasRef.current.style.width = cw + 'px';
      canvasRef.current.style.height = ch + 'px';
      const ctx = canvasRef.current.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxRef.current = ctx;
    };

    resizeCanvas();

    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(containerRef.current);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!displayImage || !containerRef.current) return;
    const cw = containerRef.current.clientWidth;
    const ch = containerRef.current.clientHeight;
    const iw = displayImage.width || displayImage.naturalWidth;
    const ih = displayImage.height || displayImage.naturalHeight;
    const scale = Math.min(cw / iw, ch / ih, 1);
    const ox = (cw - iw * scale) / 2;
    const oy = (ch - ih * scale) / 2;
    layoutRef.current = { scale, ox, oy };
  }, [displayImage]);

  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx || !canvasRef.current) return;
    const { scale: sc, ox, oy } = layoutRef.current;
    const cw = canvasRef.current.width / (window.devicePixelRatio || 1);
    const ch = canvasRef.current.height / (window.devicePixelRatio || 1);

    ctx.clearRect(0, 0, cw, ch);

    if (!displayImage) return;

    const isAnimating = currentPose && mesh && skeleton && !showOriginal;

    if (isAnimating) {
      const posedJoints = skeleton.applyPose(currentPose);
      const wAngBind = skeleton.getWorldAngles();
      const wAngPosed = skeleton.getWorldAngles(currentPose);

      const bindPositions = mesh.positions.map((p) => ({ ...p }));
      mesh.deform(skeleton.bindJoints, posedJoints, wAngBind, wAngPosed);
      const posedPositions = mesh.positions.map((p) => ({ ...p }));

      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(sc, sc);
      for (const tri of mesh.triangles) {
        const [ai, bi, ci] = tri;
        const src = [mesh.uvs[ai], mesh.uvs[bi], mesh.uvs[ci]];
        const dst = [posedPositions[ai], posedPositions[bi], posedPositions[ci]];

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(dst[0].x, dst[0].y);
        ctx.lineTo(dst[1].x, dst[1].y);
        ctx.lineTo(dst[2].x, dst[2].y);
        ctx.closePath();
        ctx.clip();

        const det = (src[1].x - src[0].x) * (src[2].y - src[0].y) - (src[2].x - src[0].x) * (src[1].y - src[0].y);
        if (Math.abs(det) > 1e-10) {
          const invDet = 1 / det;
          const a = ((dst[1].x - dst[0].x) * (src[2].y - src[0].y) - (dst[2].x - dst[0].x) * (src[1].y - src[0].y)) * invDet;
          const b = ((dst[1].y - dst[0].y) * (src[2].y - src[0].y) - (dst[2].y - dst[0].y) * (src[1].y - src[0].y)) * invDet;
          const c = ((dst[2].x - dst[0].x) * (src[1].x - src[0].x) - (dst[1].x - dst[0].x) * (src[2].x - src[0].x)) * invDet;
          const d = ((dst[2].y - dst[0].y) * (src[1].x - src[0].x) - (dst[1].y - dst[0].y) * (src[2].x - src[0].x)) * invDet;
          const e = dst[0].x - a * src[0].x - c * src[0].y;
          const f = dst[0].y - b * src[0].x - d * src[0].y;
          ctx.setTransform(a, b, c, d, e, f);
          ctx.drawImage(cleanImage, 0, 0);
        }
        ctx.restore();
      }
      ctx.restore();

      if (showMesh) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(sc, sc);
        ctx.strokeStyle = 'rgba(255, 0, 255, 0.15)';
        ctx.lineWidth = 0.5;
        for (const tri of mesh.triangles) {
          ctx.beginPath();
          ctx.moveTo(posedPositions[tri[0]].x, posedPositions[tri[0]].y);
          ctx.lineTo(posedPositions[tri[1]].x, posedPositions[tri[1]].y);
          ctx.lineTo(posedPositions[tri[2]].x, posedPositions[tri[2]].y);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }

      mesh.resetToBind();

      if (showSkeleton) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(sc, sc);
        drawBones(ctx, posedJoints, highlightJoint);
        drawJointDots(ctx, posedJoints, highlightJoint);
        ctx.restore();
      }
    } else {
      const iw = displayImage.width || displayImage.naturalWidth;
      const ih = displayImage.height || displayImage.naturalHeight;
      ctx.drawImage(displayImage, ox, oy, iw * sc, ih * sc);

      if (joints && showSkeleton) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(sc, sc);
        drawBones(ctx, joints, highlightJoint);
        drawJointDots(ctx, joints, highlightJoint);
        ctx.restore();
      }
    }
  }, [displayImage, cleanImage, originalImage, showOriginal, currentPose, mesh, skeleton, joints, showSkeleton, showMesh, highlightJoint, normTime]);

  const canvasPos = useCallback((e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const onPointerDown = useCallback(
    (e) => {
      if (!joints) return;
      const p = canvasPos(e);
      const { scale: sc, ox, oy } = layoutRef.current;

      let bestDist = 16;
      let bestIdx = -1;
      for (let i = 0; i < joints.length; i++) {
        const jp = {
          x: joints[i].x * sc + ox,
          y: joints[i].y * sc + oy,
        };
        const d = Vec2.distance(p, jp);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        dragRef.current = { active: true, jointIdx: bestIdx };
        useAnimationStore.getState().setHighlightJoint(bestIdx);
        useAnimationStore.getState().setPlaying(false);
        canvasRef.current.style.cursor = 'grabbing';
      }
    },
    [joints, canvasPos]
  );

  useEffect(() => {
    const onMove = (e) => {
      if (!dragRef.current.active) return;
      const p = canvasPos(e);
      const { scale: sc, ox, oy } = layoutRef.current;
      const imgX = (p.x - ox) / sc;
      const imgY = (p.y - oy) / sc;
      moveJoint(dragRef.current.jointIdx, imgX, imgY);
    };

    const onUp = () => {
      if (dragRef.current.active) {
        dragRef.current = { active: false, jointIdx: -1 };
        useAnimationStore.getState().setHighlightJoint(-1);
        if (canvasRef.current) canvasRef.current.style.cursor = 'grab';
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [moveJoint, canvasPos]);

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas
        ref={canvasRef}
        id="main-canvas"
        style={{ cursor: joints ? 'grab' : 'default' }}
        onPointerDown={onPointerDown}
      />
    </div>
  );
}
