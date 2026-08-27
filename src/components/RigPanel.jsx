import { useCallback, useState } from 'react';
import useProjectStore from '../stores/useProjectStore';
import useAnimationStore from '../stores/useAnimationStore';
import usePipelineStore from '../stores/usePipelineStore';
import { usePipeline } from '../hooks/usePipeline';
import { detectPoseAuto } from '../services/mlService';
import { checkServerML } from '../services/mlService';
import { JOINT_NAMES, Skeleton, SpriteMesh } from '../engine';
import useRigStore from '../stores/useRigStore';

export default function RigPanel() {
  const joints = useProjectStore((s) => s.joints);
  const originalImage = useProjectStore((s) => s.originalImage);
  const originalFile = useProjectStore((s) => s.originalFile);
  const cleanImage = useProjectStore((s) => s.cleanImage);
  const showSkeleton = useAnimationStore((s) => s.showSkeleton);
  const showMesh = useAnimationStore((s) => s.showMesh);
  const { resetJoints } = usePipeline();
  const [detecting, setDetecting] = useState(false);

  const reDetectPose = useCallback(async () => {
    if (!originalImage) return;
    setDetecting(true);
    try {
      await checkServerML();
      const result = await detectPoseAuto(originalImage, originalFile, (msg, pct) => {
        usePipelineStore.getState().setProgress(pct, msg);
      });
      let newJoints = null;
      if (result && result.joints && result.joints.length > 0) {
        newJoints = result.joints.map((j) => ({ x: j.x, y: j.y }));
      }
      if (!newJoints) {
        const fallback = Skeleton.createDefault(
          originalImage.naturalWidth,
          originalImage.naturalHeight
        );
        newJoints = fallback.bindJoints;
      }
      useProjectStore.getState().setJoints(newJoints, 'ml-redetect');
      const sk = new Skeleton(newJoints);
      const mesh = cleanImage ? new SpriteMesh(cleanImage, newJoints) : null;
      useRigStore.getState().setRig(sk, mesh);
    } catch (e) {
      console.error('Re-detect pose failed:', e);
    } finally {
      setDetecting(false);
    }
  }, [originalImage, originalFile, cleanImage]);

  const rebuildRig = useCallback(() => {
    if (!joints) return;
    const sk = new Skeleton(joints);
    const mesh = cleanImage ? new SpriteMesh(cleanImage, joints) : null;
    useRigStore.getState().setRig(sk, mesh);
  }, [joints, cleanImage]);

  return (
    <aside className="panel left">
      <div className="panel-section">
        <h2>Skeleton Joints</h2>
        <p className="hint">Drag joints on the canvas to adjust.</p>
        {joints ? (
          <ul className="joint-list">
            {joints.map((j, i) => (
              <li
                key={i}
                onPointerEnter={() => useAnimationStore.getState().setHighlightJoint(i)}
                onPointerLeave={() => useAnimationStore.getState().setHighlightJoint(-1)}
              >
                {JOINT_NAMES[i]} ({Math.round(j.x)}, {Math.round(j.y)})
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">Upload an image to see joints.</p>
        )}
        {joints && (
          <div className="rig-actions">
            <button className="btn small" onClick={reDetectPose} disabled={detecting || !originalImage}>
              {detecting ? 'Detecting...' : 'Re-detect Pose'}
            </button>
            <button className="btn small" onClick={rebuildRig}>
              Rebuild Rig
            </button>
            <button className="btn small" onClick={resetJoints}>
              Reset to Default
            </button>
          </div>
        )}
      </div>

      <div className="panel-section">
        <h3>Overlays</h3>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={showSkeleton}
            onChange={() => useAnimationStore.getState().toggleSkeleton()}
          />
          Show skeleton
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={showMesh}
            onChange={() => useAnimationStore.getState().toggleMesh()}
          />
          Show mesh wireframe
        </label>
      </div>
    </aside>
  );
}
