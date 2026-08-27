import React, { useCallback } from 'react';
import usePipelineStore from '../../stores/usePipelineStore';
import useProjectStore from '../../stores/useProjectStore';
import { removeBg } from '../../services/mlService';
import { detectPoseAuto } from '../../services/mlService';
import { Skeleton } from '../../engine/skeleton';
import ModelSelector from '../ModelSelector';

export default function ProcessPanel() {
  const { stage, mode, stepStatus, progress, statusMessage } = usePipelineStore();
  const { originalImage, originalFile, cleanImage, joints, jointSource } = useProjectStore();

  if (!['bg_removal', 'pose_detection'].includes(stage)) return null;

  return (
    <div className="process-panel">
      {stage === 'bg_removal' && (
        <BGRemovalSection
          originalImage={originalImage}
          cleanImage={cleanImage}
          progress={progress}
          statusMessage={statusMessage}
          mode={mode}
          stepStatus={stepStatus}
        />
      )}
      {stage === 'pose_detection' && (
        <PoseDetectionSection
          originalImage={originalImage}
          originalFile={originalFile}
          joints={joints}
          jointSource={jointSource}
          progress={progress}
          statusMessage={statusMessage}
          mode={mode}
          stepStatus={stepStatus}
        />
      )}
    </div>
  );
}

function BGRemovalSection({ originalImage, cleanImage, progress, statusMessage, mode, stepStatus }) {
  const [method, setMethod] = React.useState('auto');
  const [threshold, setThreshold] = React.useState(0.5);
  const [edgeBlur, setEdgeBlur] = React.useState(3);
  const [running, setRunning] = React.useState(false);
  const [showModels, setShowModels] = React.useState(false);
  const [selectedModel, setSelectedModel] = React.useState('auto');

  const handleRun = useCallback(async () => {
    if (!originalImage) return;
    setRunning(true);
    try {
      const runMethod = method === 'auto' ? undefined : method;
      const result = await removeBg(
        originalImage,
        (msg, pct) => usePipelineStore.getState().setProgress(pct, msg),
        runMethod,
        { threshold, edgeBlur }
      );
      useProjectStore.getState().setCleanImage(result.canvas);
      usePipelineStore.getState().completeStep('bg_removal');
    } catch (e) {
      usePipelineStore.getState().setError('bg_removal', e.message);
      usePipelineStore.getState().showToast(e.message, 'error');
    } finally {
      setRunning(false);
    }
  }, [originalImage, method, threshold, edgeBlur]);

  const handleApprove = () => {
    usePipelineStore.getState().goToNextStep();
  };

  const isComplete = stepStatus.bg_removal === 'complete';
  const isRunning = stepStatus.bg_removal === 'running' || running;

  return (
    <>
      <div className="process-panel-header">
        <h2>Background Removal</h2>
        <span className={`process-panel-status ${isComplete ? 'complete' : isRunning ? 'running' : 'pending'}`}>
          {isComplete ? 'Done' : isRunning ? 'Processing...' : 'Ready'}
        </span>
      </div>

      <div className="process-panel-body">
        <label className="option-row">
          <span className="option-label">Method</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="auto">Auto (Server → Browser)</option>
            <option value="server">Server (REMBG)</option>
            <option value="browser">Browser (MediaPipe)</option>
          </select>
        </label>

        {method !== 'server' && (
          <>
            <label className="option-row">
              <span className="option-label">Threshold {threshold.toFixed(2)}</span>
              <input type="range" min="0.1" max="0.95" step="0.05" value={threshold} onChange={(e) => setThreshold(parseFloat(e.target.value))} />
            </label>
            <label className="option-row">
              <span className="option-label">Edge Blur {edgeBlur}px</span>
              <input type="range" min="0" max="10" step="1" value={edgeBlur} onChange={(e) => setEdgeBlur(parseInt(e.target.value, 10))} />
            </label>
          </>
        )}

        <button className="btn ghost model-toggle-btn" onClick={() => setShowModels(!showModels)}>
          {showModels ? 'Hide' : 'Show'} AI Models
        </button>

        {showModels && (
          <ModelSelector
            type="bg_removal"
            value={selectedModel}
            onChange={(id) => {
              setSelectedModel(id);
              setMethod(id.includes('server') ? 'server' : 'browser');
            }}
          />
        )}

        {isRunning && (
          <div className="step-progress">
            <div className="progress-bar"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      <div className="process-panel-actions">
        <button className="btn primary" onClick={handleRun} disabled={isRunning || !originalImage}>
          {cleanImage ? 'Re-run' : 'Remove Background'}
        </button>
        {isComplete && mode === 'manual' && (
          <button className="btn primary" onClick={handleApprove}>Approve →</button>
        )}
      </div>
    </>
  );
}

function PoseDetectionSection({ originalImage, originalFile, joints, jointSource, progress, statusMessage, mode, stepStatus }) {
  const [running, setRunning] = React.useState(false);
  const [showModels, setShowModels] = React.useState(false);
  const [selectedModel, setSelectedModel] = React.useState('auto');
  const [poseMethod, setPoseMethod] = React.useState('auto');

  const handleRun = useCallback(async () => {
    if (!originalImage) return;
    setRunning(true);
    try {
      const result = await detectPoseAuto(
        originalImage, originalFile,
        (msg, pct) => usePipelineStore.getState().setProgress(pct, msg),
        poseMethod,
        selectedModel === 'auto' ? null : selectedModel
      );
      if (result && result.joints) {
        const mapped = result.joints.map((j) => ({ x: j.x, y: j.y }));
        useProjectStore.getState().setJoints(mapped, 'ml-auto');
        usePipelineStore.getState().completeStep('pose_detection');
      }
    } catch {
      const fallback = Skeleton.createDefault(originalImage.naturalWidth, originalImage.naturalHeight);
      useProjectStore.getState().setJoints(fallback.bindJoints, 'default');
      usePipelineStore.getState().completeStep('pose_detection');
    } finally {
      setRunning(false);
    }
  }, [originalImage, originalFile, poseMethod, selectedModel]);

  const handleDefault = () => {
    if (!originalImage) return;
    const fallback = Skeleton.createDefault(originalImage.naturalWidth, originalImage.naturalHeight);
    useProjectStore.getState().setJoints(fallback.bindJoints, 'default');
    usePipelineStore.getState().completeStep('pose_detection');
  };

  const handleApprove = () => {
    usePipelineStore.getState().goToNextStep();
  };

  const isComplete = stepStatus.pose_detection === 'complete';
  const isRunning = stepStatus.pose_detection === 'running' || running;

  return (
    <>
      <div className="process-panel-header">
        <h2>Pose Detection</h2>
        <span className={`process-panel-status ${isComplete ? 'complete' : isRunning ? 'running' : 'pending'}`}>
          {isComplete ? `${joints?.length || 0} joints` : isRunning ? 'Detecting...' : 'Ready'}
        </span>
      </div>

      <div className="process-panel-body">
        {joints && (
          <p className="process-panel-info">
            Detected {joints.length} joints via {jointSource}
          </p>
        )}

        <label className="option-row">
          <span className="option-label">Method</span>
          <select value={poseMethod} onChange={(e) => setPoseMethod(e.target.value)}>
            <option value="auto">Auto (Server → Browser)</option>
            <option value="server">Server (ONNX)</option>
            <option value="browser">Browser (TF.js)</option>
          </select>
        </label>

        <button className="btn ghost model-toggle-btn" onClick={() => setShowModels(!showModels)}>
          {showModels ? 'Hide' : 'Show'} AI Models
        </button>

        {showModels && (
          <ModelSelector
            type="pose_detection"
            value={selectedModel}
            onChange={(id) => {
              setSelectedModel(id);
              setPoseMethod(id.includes('onnx') || id.includes('server') ? 'server' : 'browser');
            }}
          />
        )}

        {isRunning && (
          <div className="step-progress">
            <div className="progress-bar"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      <div className="process-panel-actions">
        <button className="btn primary" onClick={handleRun} disabled={isRunning || !originalImage}>
          {joints ? 'Re-detect' : 'Detect Pose'}
        </button>
        <button className="btn ghost" onClick={handleDefault} disabled={!originalImage}>
          Use Default T-Pose
        </button>
        {isComplete && mode === 'manual' && (
          <button className="btn primary" onClick={handleApprove}>Approve →</button>
        )}
      </div>
    </>
  );
}
