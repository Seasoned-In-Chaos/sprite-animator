import { useCallback } from 'react';
import usePipelineStore from '../../stores/usePipelineStore';
import { usePipeline } from '../../hooks/usePipeline';

export default function CanvasDropZone() {
  const { runManualStep, runFullPipeline } = usePipeline();
  const mode = usePipelineStore((s) => s.mode);

  const handleFile = useCallback((file) => {
    if (mode === 'automatic') {
      runFullPipeline(file);
    } else {
      usePipelineStore.getState().setStage('upload');
      runManualStep('upload', file);
    }
  }, [mode, runFullPipeline, runManualStep]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleChange = useCallback((e) => {
    const file = e.target.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div
      className="canvas-drop-zone"
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onDrop={handleDrop}
    >
      <span className="canvas-drop-icon">📤</span>
      <p className="canvas-drop-title">Drop a T-pose character image here</p>
      <p className="canvas-drop-hint">PNG, JPG, or WebP — 512 to 2048px recommended</p>
      <label className="btn primary canvas-drop-btn">
        Browse Files
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleChange}
          hidden
        />
      </label>
    </div>
  );
}
