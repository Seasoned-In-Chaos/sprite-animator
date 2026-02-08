import { useAppState } from '../context/AppContext';
import { useAppActions } from '../hooks/useAppActions';
import { ALL_CLIPS } from '../engine';

export default function AnimationPanel() {
  const { state, dispatch } = useAppState();
  const { selectAnimation, play, pause, stop, stepFrame, seek, setSpeed } = useAppActions();

  if (state.stage !== 'ready') return null;

  return (
    <aside className="panel right">
      {/* Animation selector */}
      <div className="panel-section">
        <h2>Animation</h2>
        <select
          className="select"
          value={state.currentClipName}
          onChange={(e) => selectAnimation(e.target.value)}
        >
          {ALL_CLIPS.map((c) => (
            <option key={c.name} value={c.name}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Playback controls */}
      <div className="panel-section">
        <h3>Playback</h3>
        <div className="control-row">
          <button className="btn icon" onClick={() => stepFrame(-1)} title="Step back">⏮</button>
          {state.playing ? (
            <button className="btn icon" onClick={pause} title="Pause">⏸</button>
          ) : (
            <button className="btn icon" onClick={play} title="Play">▶</button>
          )}
          <button className="btn icon" onClick={stop} title="Stop">⏹</button>
          <button className="btn icon" onClick={() => stepFrame(1)} title="Step forward">⏭</button>
        </div>
      </div>

      {/* Timeline */}
      <div className="panel-section">
        <h3>Timeline</h3>
        <input
          className="slider timeline"
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={state.normTime || 0}
          onChange={(e) => seek(parseFloat(e.target.value))}
        />
        <span className="time-label">{((state.normTime || 0) * 100).toFixed(0)}%</span>
      </div>

      {/* Speed */}
      <div className="panel-section">
        <h3>Speed</h3>
        <div className="speed-row">
          <input
            className="slider"
            type="range"
            min={0.1}
            max={3}
            step={0.1}
            value={state.speed}
            onChange={(e) => setSpeed(parseFloat(e.target.value))}
          />
          <span className="speed-label">{state.speed.toFixed(1)}×</span>
        </div>
      </div>
    </aside>
  );
}
