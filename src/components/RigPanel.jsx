import { useAppState } from '../context/AppContext';
import { useAppActions } from '../hooks/useAppActions';
import { JOINT_NAMES } from '../engine';

export default function RigPanel() {
  const { state, dispatch } = useAppState();
  const { resetJoints } = useAppActions();

  if (state.stage !== 'ready') return null;

  return (
    <aside className="panel left">
      {/* Warnings */}
      {state.warnings.length > 0 && (
        <div className="warnings">
          {state.warnings.map((w, i) => (
            <div key={i} className="warning-item">⚠ {w}</div>
          ))}
        </div>
      )}

      {/* Joint list */}
      <div className="panel-section">
        <h2>Skeleton Joints</h2>
        <p className="hint">Drag joints on the canvas to adjust.</p>
        <ul className="joint-list">
          {state.joints?.map((j, i) => (
            <li
              key={i}
              onPointerEnter={() => dispatch({ type: 'SET_HIGHLIGHT', payload: i })}
              onPointerLeave={() => dispatch({ type: 'SET_HIGHLIGHT', payload: -1 })}
            >
              {JOINT_NAMES[i]} ({Math.round(j.x)}, {Math.round(j.y)})
            </li>
          ))}
        </ul>
        <button className="btn small" onClick={resetJoints} style={{ marginTop: 8 }}>
          Reset to Default
        </button>
      </div>

      {/* Overlays */}
      <div className="panel-section">
        <h3>Overlays</h3>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={state.showSkeleton}
            onChange={() => dispatch({ type: 'TOGGLE_SKELETON' })}
          />
          Show skeleton
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={state.showMesh}
            onChange={() => dispatch({ type: 'TOGGLE_MESH' })}
          />
          Show mesh wireframe
        </label>
      </div>
    </aside>
  );
}
