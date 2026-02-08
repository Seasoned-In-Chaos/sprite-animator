import { useAppState } from '../context/AppContext';

export default function Header() {
  const { state } = useAppState();

  return (
    <header className="app-header">
      <h1 className="app-title">Sprite Animator</h1>
      <span className="app-subtitle">2D Character Rigging &amp; Animation Tool</span>
      <div className="status-area">
        <span className="status-text">{state.status}</span>
        {state.stage === 'processing' && (
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: `${state.progress}%` }}
            />
          </div>
        )}
      </div>
    </header>
  );
}
