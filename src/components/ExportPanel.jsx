import { useAppState } from '../context/AppContext';
import { useAppActions } from '../hooks/useAppActions';

export default function ExportPanel() {
  const { state, dispatch } = useAppState();
  const { previewSpriteSheet, exportSpriteSheet, exportRig } = useAppActions();

  if (state.stage !== 'ready') return null;

  const s = state.exportSettings;

  const set = (key, val) =>
    dispatch({ type: 'SET_EXPORT', payload: { [key]: val } });

  return (
    <div className="panel-section export-section">
      <h2>Export</h2>

      <div className="export-grid">
        <label>Frames</label>
        <input
          type="number"
          min={1}
          max={120}
          value={s.frameCount}
          onChange={(e) => set('frameCount', parseInt(e.target.value) || 1)}
        />

        <label>Columns</label>
        <input
          type="number"
          min={1}
          max={32}
          value={s.cols}
          onChange={(e) => set('cols', parseInt(e.target.value) || 1)}
        />

        <label>Frame W</label>
        <input
          type="number"
          min={16}
          max={1024}
          step={16}
          value={s.frameW}
          onChange={(e) => set('frameW', parseInt(e.target.value) || 64)}
        />

        <label>Frame H</label>
        <input
          type="number"
          min={16}
          max={1024}
          step={16}
          value={s.frameH}
          onChange={(e) => set('frameH', parseInt(e.target.value) || 64)}
        />

        <label>Padding</label>
        <input
          type="number"
          min={0}
          max={16}
          value={s.padding}
          onChange={(e) => set('padding', parseInt(e.target.value) || 0)}
        />
      </div>

      <div className="export-buttons">
        <button className="btn" onClick={previewSpriteSheet}>
          Preview Sheet
        </button>
        <button className="btn primary" onClick={exportSpriteSheet}>
          Export PNG + JSON
        </button>
        <button className="btn" onClick={exportRig}>
          Export Rig Data
        </button>
      </div>

      {state.previewDataUrl && (
        <div className="preview-wrap">
          <h3>Preview</h3>
          <img
            className="sprite-preview"
            src={state.previewDataUrl}
            alt="Sprite sheet preview"
          />
        </div>
      )}
    </div>
  );
}
