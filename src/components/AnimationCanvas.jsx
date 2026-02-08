import { useEffect, useRef, useCallback } from 'react';
import { useAppState } from '../context/AppContext';
import { useAppActions } from '../hooks/useAppActions';
import { Renderer, Vec2 } from '../engine';

export default function AnimationCanvas() {
  const { state, dispatch, rendererRef } = useAppState();
  const { moveJoint, pause } = useAppActions();
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const dragRef = useRef({ active: false, jointIdx: -1 });
  const layoutRef = useRef({ scale: 1, ox: 0, oy: 0 });

  // ── Initialise renderer ────────────────────────────────────────────
  useEffect(() => {
    if (canvasRef.current && !rendererRef.current) {
      rendererRef.current = new Renderer(canvasRef.current);
    }
  }, [rendererRef]);

  // ── Fit canvas when image or container changes ─────────────────────
  useEffect(() => {
    if (!state.cleanImage || !containerRef.current || !rendererRef.current) return;
    const cw = containerRef.current.clientWidth;
    const ch = containerRef.current.clientHeight;
    const iw = state.cleanImage.width;
    const ih = state.cleanImage.height;
    const scale = Math.min(cw / iw, ch / ih, 1);
    const ox = (cw - iw * scale) / 2;
    const oy = (ch - ih * scale) / 2;
    layoutRef.current = { scale, ox, oy };
    rendererRef.current.resize(cw, ch);
  }, [state.cleanImage, rendererRef]);

  // ── Render loop ────────────────────────────────────────────────────
  useEffect(() => {
    const r = rendererRef.current;
    if (!r || !state.cleanImage) return;
    const { scale: sc, ox, oy } = layoutRef.current;

    r.clear();

    if (state.currentPose && state.mesh && state.skeleton) {
      const posedJoints = state.skeleton.applyPose(state.currentPose);
      const wAngBind = state.skeleton.getWorldAngles();
      const wAngPosed = state.skeleton.getWorldAngles(state.currentPose);

      state.mesh.deform(state.skeleton.bindJoints, posedJoints, wAngBind, wAngPosed);
      r.drawMesh(state.mesh, state.cleanImage, ox, oy, sc);

      if (state.showMesh) {
        r.drawMeshWireframe(state.mesh, ox, oy, sc);
      }

      state.mesh.resetToBind();

      if (state.showSkeleton) {
        r.drawSkeleton(posedJoints, ox, oy, sc, state.highlightJoint);
      }
    } else {
      r.drawImage(state.cleanImage, ox, oy, sc);
      if (state.joints && state.showSkeleton) {
        r.drawSkeleton(state.joints, ox, oy, sc, state.highlightJoint);
      }
    }
  }, [
    state.cleanImage,
    state.currentPose,
    state.mesh,
    state.skeleton,
    state.joints,
    state.showSkeleton,
    state.showMesh,
    state.highlightJoint,
    rendererRef,
  ]);

  // ── Joint dragging ─────────────────────────────────────────────────
  const canvasPos = useCallback((e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const onPointerDown = useCallback(
    (e) => {
      if (!state.joints) return;
      const p = canvasPos(e);
      const { scale: sc, ox, oy } = layoutRef.current;

      let bestDist = 14;
      let bestIdx = -1;
      for (let i = 0; i < state.joints.length; i++) {
        const jp = {
          x: state.joints[i].x * sc + ox,
          y: state.joints[i].y * sc + oy,
        };
        const d = Vec2.distance(p, jp);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        dragRef.current = { active: true, jointIdx: bestIdx };
        dispatch({ type: 'SET_HIGHLIGHT', payload: bestIdx });
        pause();
        canvasRef.current.style.cursor = 'grabbing';
      }
    },
    [state.joints, dispatch, pause, canvasPos]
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
        dispatch({ type: 'SET_HIGHLIGHT', payload: -1 });
        if (canvasRef.current) canvasRef.current.style.cursor = 'grab';
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [moveJoint, dispatch, canvasPos]);

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas
        ref={canvasRef}
        id="main-canvas"
        style={{ cursor: 'grab' }}
        onPointerDown={onPointerDown}
      />
    </div>
  );
}
