import { useCallback, useRef } from 'react';
import { useAppState } from '../context/AppContext';
import {
  removeBackground,
  loadPoseModel,
  detectPose,
  isPoseModelLoaded,
  Skeleton,
  SpriteMesh,
  ALL_CLIPS,
  Exporter,
  Renderer,
} from '../engine';

/**
 * Central hook that orchestrates the full pipeline:
 *   upload → BG removal → pose detection → rig → animate → export
 */
export function useAppActions() {
  const { state, dispatch, animatorRef, rendererRef } = useAppState();
  const meshRebuildTimer = useRef(null);

  // ── Image loading + full pipeline ──────────────────────────────────
  const loadImage = useCallback(
    async (file) => {
      const valid = ['image/png', 'image/jpeg', 'image/webp'];
      if (!valid.includes(file.type)) {
        dispatch({ type: 'SET_STATUS', payload: 'Unsupported format. Use PNG, JPG, or WebP.' });
        return;
      }

      dispatch({ type: 'SET_STAGE', payload: 'processing' });
      dispatch({ type: 'SET_STATUS', payload: 'Loading image…' });
      dispatch({ type: 'SET_PROGRESS', payload: 10 });

      // 1. Load image
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
        img.src = url;
      });

      dispatch({ type: 'SET_PROGRESS', payload: 20 });

      // 2. BACKGROUND REMOVAL (step 1 – before anything else)
      dispatch({ type: 'SET_STATUS', payload: 'Removing background…' });
      const { canvas: cleanCanvas } = await removeBackground(img, {
        onProgress: (msg) => dispatch({ type: 'SET_STATUS', payload: msg }),
      });

      dispatch({ type: 'SET_IMAGES', payload: { original: img, clean: cleanCanvas } });
      dispatch({ type: 'SET_PROGRESS', payload: 50 });

      // 3. POSE DETECTION
      dispatch({ type: 'SET_STATUS', payload: 'Detecting pose…' });
      let joints = null;
      let warnings = [];

      if (!isPoseModelLoaded()) {
        await loadPoseModel((msg) =>
          dispatch({ type: 'SET_STATUS', payload: msg })
        );
      }

      if (isPoseModelLoaded()) {
        try {
          const result = await detectPose(img);
          joints = result.joints;
          warnings = result.warnings || [];
        } catch (err) {
          console.error(err);
          warnings.push('Pose detection failed: ' + err.message);
        }
      }

      if (!joints) {
        const fallback = Skeleton.createDefault(img.naturalWidth, img.naturalHeight);
        joints = fallback.bindJoints;
        warnings.push('Using default joint placement – drag to adjust.');
      }

      dispatch({ type: 'SET_WARNINGS', payload: warnings });
      dispatch({ type: 'SET_PROGRESS', payload: 70 });

      // 4. BUILD RIG (skeleton + mesh operate on BG-removed image)
      dispatch({ type: 'SET_STATUS', payload: 'Building rig…' });
      const skeleton = new Skeleton(joints);
      const mesh = new SpriteMesh(cleanCanvas, joints);

      dispatch({ type: 'SET_RIG', payload: { joints, skeleton, mesh } });
      dispatch({ type: 'SET_PROGRESS', payload: 100 });
      dispatch({ type: 'SET_STAGE', payload: 'ready' });
      dispatch({ type: 'SET_STATUS', payload: 'Rig ready. Adjust joints or preview animations.' });

      // 5. Auto-select idle
      selectAnimation('idle');
    },
    [dispatch]
  );

  // ── Animation selection ────────────────────────────────────────────
  const selectAnimation = useCallback(
    (name) => {
      const clip = ALL_CLIPS.find((c) => c.name === name);
      if (!clip) return;
      dispatch({ type: 'SET_CLIP', payload: name });
      const animator = animatorRef.current;
      animator.onFrame = (pose, normTime) => {
        dispatch({ type: 'SET_POSE', payload: { pose, normTime } });
      };
      animator.setClip(clip, true);
      dispatch({ type: 'SET_PLAYING', payload: true });
    },
    [dispatch, animatorRef]
  );

  // ── Playback ───────────────────────────────────────────────────────
  const play = useCallback(() => {
    animatorRef.current.play();
    dispatch({ type: 'SET_PLAYING', payload: true });
  }, [animatorRef, dispatch]);

  const pause = useCallback(() => {
    animatorRef.current.pause();
    dispatch({ type: 'SET_PLAYING', payload: false });
  }, [animatorRef, dispatch]);

  const stop = useCallback(() => {
    animatorRef.current.stop();
    dispatch({ type: 'SET_PLAYING', payload: false });
  }, [animatorRef, dispatch]);

  const stepFrame = useCallback(
    (dir) => animatorRef.current.stepFrame(10, dir),
    [animatorRef]
  );

  const seek = useCallback(
    (t) => animatorRef.current.seek(t),
    [animatorRef]
  );

  const setSpeed = useCallback(
    (v) => {
      animatorRef.current.speed = v;
      dispatch({ type: 'SET_SPEED', payload: v });
    },
    [animatorRef, dispatch]
  );

  // ── Joint editing ──────────────────────────────────────────────────
  const moveJoint = useCallback(
    (index, x, y) => {
      if (!state.joints) return;
      const newJoints = state.joints.map((j) => ({ ...j }));
      newJoints[index] = { x, y };

      // Lightweight: rebuild skeleton immediately
      const skeleton = new Skeleton(newJoints);
      dispatch({ type: 'SET_JOINTS', payload: newJoints });
      dispatch({ type: 'SET_SKELETON', payload: skeleton });

      // Debounce mesh rebuild (expensive)
      clearTimeout(meshRebuildTimer.current);
      meshRebuildTimer.current = setTimeout(() => {
        if (state.cleanImage) {
          const mesh = new SpriteMesh(state.cleanImage, newJoints);
          dispatch({ type: 'SET_MESH', payload: mesh });
        }
      }, 250);
    },
    [state.joints, state.cleanImage, dispatch]
  );

  const resetJoints = useCallback(() => {
    if (!state.originalImage) return;
    const sk = Skeleton.createDefault(
      state.originalImage.naturalWidth,
      state.originalImage.naturalHeight
    );
    const joints = sk.bindJoints;
    const skeleton = new Skeleton(joints);
    const mesh = state.cleanImage ? new SpriteMesh(state.cleanImage, joints) : null;
    dispatch({ type: 'SET_RIG', payload: { joints, skeleton, mesh } });
    dispatch({ type: 'SET_STATUS', payload: 'Joints reset to default.' });
  }, [state.originalImage, state.cleanImage, dispatch]);

  // ── Export ─────────────────────────────────────────────────────────
  const previewSpriteSheet = useCallback(() => {
    if (!state.mesh || !state.skeleton || !rendererRef.current) return;
    const exporter = new Exporter({
      renderer: rendererRef.current,
      mesh: state.mesh,
      skeleton: state.skeleton,
      animator: animatorRef.current,
      image: state.cleanImage,
    });
    const { canvas } = exporter.generate(state.exportSettings);
    dispatch({ type: 'SET_PREVIEW', payload: canvas.toDataURL('image/png') });
  }, [state.mesh, state.skeleton, state.cleanImage, state.exportSettings, animatorRef, rendererRef, dispatch]);

  const exportSpriteSheet = useCallback(() => {
    if (!state.mesh || !state.skeleton || !rendererRef.current) return;
    const animName = state.currentClipName;
    const exporter = new Exporter({
      renderer: rendererRef.current,
      mesh: state.mesh,
      skeleton: state.skeleton,
      animator: animatorRef.current,
      image: state.cleanImage,
    });
    const settings = { ...state.exportSettings, animName };
    const { canvas, meta } = exporter.generate(settings);

    Exporter.downloadPNG(canvas, `${animName}-spritesheet.png`);
    Exporter.downloadJSON(meta, `${animName}-spritesheet.json`);
    dispatch({
      type: 'SET_STATUS',
      payload: `Exported ${animName} (${settings.frameCount} frames).`,
    });
  }, [state, animatorRef, rendererRef, dispatch]);

  const exportRig = useCallback(() => {
    if (!state.skeleton) return;
    Exporter.downloadRigData(state.skeleton, 'character-rig.json');
    dispatch({ type: 'SET_STATUS', payload: 'Exported rig data.' });
  }, [state.skeleton, dispatch]);

  return {
    loadImage,
    selectAnimation,
    play,
    pause,
    stop,
    stepFrame,
    seek,
    setSpeed,
    moveJoint,
    resetJoints,
    previewSpriteSheet,
    exportSpriteSheet,
    exportRig,
  };
}
