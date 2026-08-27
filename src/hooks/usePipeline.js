import { useCallback, useRef } from 'react';
import usePipelineStore, { STEP_STATUSES } from '../stores/usePipelineStore';
import useProjectStore from '../stores/useProjectStore';
import useAnimationStore from '../stores/useAnimationStore';
import useRigStore from '../stores/useRigStore';
import { checkServerML, removeBg, detectPoseAuto } from '../services/mlService';
import { uploadImage, saveJoints, getMLStatus } from '../services/api';
import { updateServerModels } from '../services/modelRegistry';
import { Skeleton, SpriteMesh, ALL_CLIPS, Animator } from '../engine';

export function usePipeline() {
  const pipeline = usePipelineStore();
  const projectStore = useProjectStore();
  const animStore = useAnimationStore();
  const meshRebuildTimer = useRef(null);
  const animatorRef = useRef(new Animator());
  const rendererRef = useRef(null);

  const setProgress = pipeline.setProgress;
  const setStepStatus = pipeline.setStepStatus;
  const completeStep = pipeline.completeStep;
  const setError = pipeline.setError;
  const mode = pipeline.mode;

  const loadImage = useCallback(async (file) => {
    try {
      setStepStatus('upload', STEP_STATUSES.running);
      setProgress(10, 'Loading image...');

      const url = URL.createObjectURL(file);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });

      projectStore.setOriginalImage(img);
      projectStore.setOriginalFile(file);

      if (!useProjectStore.getState().currentProject) {
        const projectName = file.name.replace(/\.[^.]+$/, '');
        await projectStore.createNewProject(projectName);
      }

      const currentProject = useProjectStore.getState().currentProject;
      if (currentProject) {
        try {
          await uploadImage(currentProject.id, file);
        } catch (e) {
          console.warn('Server upload failed (continuing locally):', e.message);
        }
      }

      completeStep('upload');
      setProgress(100, 'Image loaded');

      if (usePipelineStore.getState().mode === 'automatic') {
        return runBGRemoval(img, file);
      }
    } catch (e) {
      setError('upload', e.message);
      usePipelineStore.getState().showToast(e.message, 'error');
    }
  }, [mode, projectStore.currentProject]);

  const runBGRemoval = useCallback(async (img, file) => {
    try {
      setStepStatus('bg_removal', STEP_STATUSES.running);
      setProgress(0, 'Removing background...');

      await checkServerML();

      try {
        const mlStatus = await getMLStatus();
        updateServerModels(mlStatus);
      } catch { /* ignore */ }

      const result = await removeBg(file, (msg, pct) => setProgress(pct, msg));

      projectStore.setCleanImage(result.canvas);
      completeStep('bg_removal');
      setProgress(100, `Background removed (${result.method})`);

      if (mode === 'automatic') {
        return runPoseDetection(img, file);
      }
    } catch (e) {
      setError('bg_removal', e.message);
      usePipelineStore.getState().showToast(e.message, 'error');
    }
  }, [mode]);

  const runPoseDetection = useCallback(async (img, file) => {
    try {
      setStepStatus('pose_detection', STEP_STATUSES.running);
      setProgress(0, 'Detecting pose...');

      let joints = null;
      let warnings = [];

      const result = await detectPoseAuto(img, file, (msg, pct) => setProgress(pct, msg));

      if (result && result.joints && result.joints.length > 0) {
        joints = result.joints.map((j) => ({ x: j.x, y: j.y }));
        warnings = result.warnings || [];
      }

      if (!joints) {
        const fallback = Skeleton.createDefault(
          projectStore.originalImage.naturalWidth,
          projectStore.originalImage.naturalHeight
        );
        joints = fallback.bindJoints;
        warnings.push('Using default joint placement - drag to adjust.');
      }

      projectStore.setJoints(joints, 'ml-auto');
      completeStep('pose_detection');
      setProgress(100, 'Pose detected');

      if (mode === 'automatic') {
        return runRigging(joints);
      }
    } catch (e) {
      setError('pose_detection', e.message);
      usePipelineStore.getState().showToast(e.message, 'error');
    }
  }, [mode, projectStore.originalImage]);

  const runRigging = useCallback((joints) => {
    try {
      setStepStatus('rigging', STEP_STATUSES.running);
      setProgress(30, 'Building rig...');

      const skeleton = new Skeleton(joints);
      const mesh = projectStore.cleanImage
        ? new SpriteMesh(projectStore.cleanImage, joints)
        : null;

      useRigStore.getState().setRig(skeleton, mesh);
      useAnimationStore.getState().setShowSkeleton(true);
      completeStep('rigging');
      setProgress(100, 'Rig ready. Adjust joints or preview animations.');

      const currentProject = useProjectStore.getState().currentProject;
      if (currentProject) {
        saveJoints(currentProject.id, joints, 'ml-auto').catch(() => {});
      }

      if (mode === 'automatic') {
        selectAnimation('idle');
      }
    } catch (e) {
      setError('rigging', e.message);
      usePipelineStore.getState().showToast(e.message, 'error');
    }
  }, [mode, projectStore.cleanImage, projectStore.currentProject]);

  const selectAnimation = useCallback((name) => {
    const allClips = [...ALL_CLIPS, ...useAnimationStore.getState().customClips];
    const clip = allClips.find((c) => c.name === name);
    if (!clip) return;
    animStore.setCurrentClip(name);
    const animator = animatorRef.current;
    animator.onFrame = (pose, normTime) => {
      animStore.setPose(pose, normTime);

      const skeleton = useRigStore.getState().skeleton;
      const mesh = useRigStore.getState().mesh;
      if (skeleton && mesh) {
        const bindJoints = skeleton.bindJoints;
        const wAngBind = skeleton.getWorldAngles();
        const posedJoints = skeleton.applyPose(pose);
        const wAngPosed = skeleton.getWorldAngles(pose);
        mesh.deform(bindJoints, posedJoints, wAngBind, wAngPosed);
      }
    };
    animator.setClip(clip, true);
    animStore.setPlaying(true);
  }, []);

  const animatorPlay = useCallback(() => {
    animatorRef.current.play();
    animStore.setPlaying(true);
  }, []);

  const animatorPause = useCallback(() => {
    animatorRef.current.pause();
    animStore.setPlaying(false);
  }, []);

  const animatorStop = useCallback(() => {
    animatorRef.current.stop();
    animStore.setPlaying(false);
    animStore.setPose(null, 0);
  }, []);

  const animatorSeek = useCallback((t) => {
    animatorRef.current.seek(t);
    animStore.setPlaying(false);
  }, []);

  const animatorStepFrame = useCallback((dir) => {
    animatorRef.current.stepFrame(30, dir);
  }, []);

  const animatorSetSpeed = useCallback((speed) => {
    animatorRef.current.speed = speed;
    animStore.setSpeed(speed);
  }, []);

  const importClip = useCallback((jsonStr) => {
    try {
      const clip = JSON.parse(jsonStr);
      if (!clip.name || !clip.keyframes || !Array.isArray(clip.keyframes)) {
        throw new Error('Invalid clip format');
      }
      animStore.addCustomClip(clip);
      return clip;
    } catch (e) {
      usePipelineStore.getState().showToast('Invalid animation clip file', 'error');
      return null;
    }
  }, []);

  const exportClip = useCallback((name) => {
    const allClips = [...ALL_CLIPS, ...useAnimationStore.getState().customClips];
    const clip = allClips.find((c) => c.name === name);
    if (!clip) return;
    const json = JSON.stringify(clip, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${clip.name}-animation.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const moveJoint = useCallback((index, x, y) => {
    const joints = projectStore.joints;
    if (!joints) return;
    const newJoints = joints.map((j) => ({ ...j }));
    newJoints[index] = { x, y };

    const skeleton = new Skeleton(newJoints);
    projectStore.setJoints(newJoints, 'manual');
    useRigStore.getState().setSkeleton(skeleton);

    clearTimeout(meshRebuildTimer.current);
    meshRebuildTimer.current = setTimeout(() => {
      if (projectStore.cleanImage) {
        useRigStore.getState().rebuildMesh(projectStore.cleanImage, newJoints);
      }
    }, 250);
  }, [projectStore.joints, projectStore.cleanImage]);

  const resetJoints = useCallback(() => {
    if (!projectStore.originalImage) return;
    const sk = Skeleton.createDefault(
      projectStore.originalImage.naturalWidth,
      projectStore.originalImage.naturalHeight
    );
    const joints = sk.bindJoints;
    projectStore.setJoints(joints, 'default');
    useRigStore.getState().setRig(sk, projectStore.cleanImage ? new SpriteMesh(projectStore.cleanImage, joints) : null);
    setProgress(100, 'Joints reset to default.');
  }, [projectStore.originalImage, projectStore.cleanImage]);

  const runFullPipeline = useCallback(async (file) => {
    pipeline.setMode('automatic');
    await loadImage(file);
  }, [loadImage]);

  const runManualStep = useCallback(async (step, ...args) => {
    pipeline.setMode('manual');
    switch (step) {
      case 'upload': return loadImage(...args);
      case 'bg_removal': return runBGRemoval(...args);
      case 'pose_detection': return runPoseDetection(...args);
      case 'rigging': return runRigging(...args);
      case 'animation': return selectAnimation(...args);
      default: break;
    }
  }, [loadImage, runBGRemoval, runPoseDetection, runRigging, selectAnimation]);

  return {
    animatorRef,
    rendererRef,
    runFullPipeline,
    runManualStep,
    selectAnimation,
    moveJoint,
    resetJoints,
    animatorPlay,
    animatorPause,
    animatorStop,
    animatorSeek,
    animatorStepFrame,
    animatorSetSpeed,
    importClip,
    exportClip,
  };
}
