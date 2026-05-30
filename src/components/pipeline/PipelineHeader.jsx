import usePipelineStore, { PIPELINE_STAGES } from '../../stores/usePipelineStore';

const STEP_ICONS = {
  upload: '📤',
  bg_removal: '✂️',
  pose_detection: '🦴',
  rigging: '🔗',
  animation: '🎬',
  export: '📦',
};

const STEP_LABELS = {
  upload: 'Upload',
  bg_removal: 'BG',
  pose_detection: 'Pose',
  rigging: 'Rig',
  animation: 'Animate',
  export: 'Export',
};

const STATUS_COLORS = {
  pending: '#555',
  running: '#6c63ff',
  complete: '#22c55e',
  error: '#ef4444',
  skipped: '#666',
};

export default function PipelineHeader() {
  const { stage, mode, stepStatus, progress, statusMessage } = usePipelineStore();
  const visibleSteps = PIPELINE_STAGES.filter((s) => s !== 'idle');

  return (
    <div className="pipeline-header-bar">
      <div className="pipeline-header-left">
        <span className="pipeline-title">Sprite Animator</span>
        <div className="pipeline-mode-toggle">
          <button
            className={`mode-btn ${mode === 'manual' ? 'active' : ''}`}
            onClick={() => usePipelineStore.getState().setMode('manual')}
          >
            Manual
          </button>
          <button
            className={`mode-btn ${mode === 'automatic' ? 'active' : ''}`}
            onClick={() => usePipelineStore.getState().setMode('automatic')}
          >
            Auto
          </button>
        </div>
      </div>

      <div className="pipeline-header-steps">
        {visibleSteps.map((step, idx) => {
          const status = stepStatus[step] || 'pending';
          const isActive = step === stage;
          const isClickable = status === 'complete' || isActive;
          const color = STATUS_COLORS[status];

          return (
            <span key={step} className="pipeline-header-step">
              {idx > 0 && <span className="step-sep" style={{ color: stepStatus[visibleSteps[idx - 1]] === 'complete' ? '#22c55e' : '#333' }}>›</span>}
              <span
                className={`step-pill ${isActive ? 'active' : ''} ${status} ${isClickable ? 'clickable' : ''}`}
                style={{ borderColor: isActive ? color : 'transparent' }}
                onClick={isClickable ? () => usePipelineStore.getState().setStage(step) : undefined}
              >
                <span className="step-icon">{STEP_ICONS[step]}</span>
                <span className="step-label">{STEP_LABELS[step]}</span>
                {status === 'running' && <span className="step-pct">{progress}%</span>}
                {status === 'complete' && <span className="step-check">✓</span>}
                {status === 'error' && <span className="step-err">!</span>}
              </span>
            </span>
          );
        })}
      </div>

      {statusMessage && (
        <div className="pipeline-header-status">
          {stepStatus[stage] === 'running' && (
            <div className="pipeline-progress-bar">
              <div className="pipeline-progress-fill" style={{ width: `${progress}%` }} />
            </div>
          )}
          <span className="pipeline-status-text">{statusMessage}</span>
        </div>
      )}

      <button
        className="settings-gear-btn"
        onClick={() => usePipelineStore.getState().toggleSettings()}
        title="Settings"
      >
        ⚙
      </button>
    </div>
  );
}
