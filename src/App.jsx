import PipelineHeader from './components/pipeline/PipelineHeader';
import AnimationCanvas from './components/AnimationCanvas';
import RigPanel from './components/RigPanel';
import AnimationPanel from './components/AnimationPanel';
import ExportPanel from './components/ExportPanel';
import CanvasDropZone from './components/pipeline/CanvasDropZone';
import ProcessPanel from './components/pipeline/ProcessPanel';
import SettingsDrawer from './components/pipeline/SettingsDrawer';
import useProjectStore from './stores/useProjectStore';
import usePipelineStore from './stores/usePipelineStore';
import { usePipeline } from './hooks/usePipeline';
import { useCallback } from 'react';
import './App.css';
import './components/pipeline/Pipeline.css';

function App() {
  const hasImage = useProjectStore((s) => !!s.originalImage);
  const hasJoints = useProjectStore((s) => !!s.joints);
  const stage = usePipelineStore((s) => s.stage);
  const showSettings = usePipelineStore((s) => s.showSettings);
  const showOriginal = usePipelineStore((s) => s.showOriginal);
  const toast = usePipelineStore((s) => s.toast);
  const { runManualStep, runFullPipeline } = usePipeline();

  const isProcessing = ['bg_removal', 'pose_detection'].includes(stage);
  const isWorkspace = hasJoints && ['rigging', 'animation', 'export'].includes(stage);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (hasImage) return;
    const file = e.dataTransfer.files[0];
    if (!file) return;
    const mode = usePipelineStore.getState().mode;
    if (mode === 'automatic') {
      runFullPipeline(file);
    } else {
      usePipelineStore.getState().setStage('upload');
      runManualStep('upload', file);
    }
  }, [hasImage, runFullPipeline, runManualStep]);

  return (
    <div className="app-layout">
      <PipelineHeader />
      {toast && (
        <div className={`toast toast-${toast.type}`}>
          <span>{toast.message}</span>
          <button className="toast-close" onClick={() => usePipelineStore.getState().clearToast()}>✕</button>
        </div>
      )}
      <div className="workspace">
        {!isWorkspace && <aside className="panel left placeholder" />}
        {isWorkspace && <RigPanel />}

        <main
          className="canvas-area"
          onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onDrop={handleDrop}
        >
          {!hasImage && <CanvasDropZone />}
          {hasImage && <AnimationCanvas />}
          {hasImage && isProcessing && (
            <button
              className="show-original-btn"
              onClick={() => usePipelineStore.getState().toggleShowOriginal()}
            >
              {showOriginal ? '👁 Result' : '👁 Original'}
            </button>
          )}
        </main>

        <div className="right-panels">
          {isProcessing && <ProcessPanel />}
          {isWorkspace && (
            <>
              <div className="right-tabs">
                <button
                  className={`right-tab ${stage === 'animation' || stage === 'rigging' ? 'active' : ''}`}
                  onClick={() => usePipelineStore.getState().setStage('animation')}
                >
                  Animate
                </button>
                <button
                  className={`right-tab ${stage === 'export' ? 'active' : ''}`}
                  onClick={() => usePipelineStore.getState().setStage('export')}
                >
                  Export
                </button>
              </div>
              {(stage === 'animation' || stage === 'rigging') && <AnimationPanel />}
              {stage === 'export' && <ExportPanel />}
            </>
          )}
          {!isProcessing && !isWorkspace && (
            <div className="right-panel-placeholder">
              <p>Upload an image to begin</p>
            </div>
          )}
        </div>
      </div>
      {showSettings && <SettingsDrawer />}
    </div>
  );
}

export default App;
