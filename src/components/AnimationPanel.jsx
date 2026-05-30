import React, { useRef } from 'react';
import useAnimationStore from '../stores/useAnimationStore';
import { usePipeline } from '../hooks/usePipeline';
import { ALL_CLIPS } from '../engine';

export default function AnimationPanel() {
  const currentClipName = useAnimationStore((s) => s.currentClipName);
  const customClips = useAnimationStore((s) => s.customClips);
  const playing = useAnimationStore((s) => s.playing);
  const normTime = useAnimationStore((s) => s.normTime);
  const speed = useAnimationStore((s) => s.speed);
  const {
    selectAnimation,
    animatorPlay,
    animatorPause,
    animatorStop,
    animatorSeek,
    animatorStepFrame,
    animatorSetSpeed,
    importClip,
    exportClip,
  } = usePipeline();
  const fileInputRef = useRef(null);

  const handleImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const clip = importClip(ev.target.result);
      if (clip) selectAnimation(clip.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="animation-panel-content">
      <div className="panel-section">
        <h3>Clip</h3>
        <select
          className="select"
          value={currentClipName}
          onChange={(e) => selectAnimation(e.target.value)}
        >
          <optgroup label="Built-in">
            {ALL_CLIPS.map((c) => (
              <option key={c.name} value={c.name}>{c.label}</option>
            ))}
          </optgroup>
          {customClips.length > 0 && (
            <optgroup label="Custom">
              {customClips.map((c) => (
                <option key={c.name} value={c.name}>{c.label || c.name}</option>
              ))}
            </optgroup>
          )}
        </select>
        <div className="clip-actions">
          <button className="btn ghost small" onClick={() => exportClip(currentClipName)} title="Export clip as JSON">
            Export Clip
          </button>
          <button className="btn ghost small" onClick={() => fileInputRef.current?.click()} title="Import clip from JSON">
            Import Clip
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImport}
            hidden
          />
        </div>
      </div>

      <div className="panel-section">
        <h3>Playback</h3>
        <div className="control-row">
          <button className="btn icon" onClick={() => animatorStepFrame(-1)} title="Step back">⏮</button>
          {playing ? (
            <button className="btn icon" onClick={animatorPause} title="Pause">⏸</button>
          ) : (
            <button className="btn icon" onClick={animatorPlay} title="Play">▶</button>
          )}
          <button className="btn icon" onClick={animatorStop} title="Stop">⏹</button>
          <button className="btn icon" onClick={() => animatorStepFrame(1)} title="Step forward">⏭</button>
        </div>
      </div>

      <div className="panel-section">
        <h3>Timeline</h3>
        <input
          className="slider timeline"
          type="range"
          min={0}
          max={1}
          step={0.001}
          value={normTime || 0}
          onChange={(e) => animatorSeek(parseFloat(e.target.value))}
        />
        <span className="time-label">{((normTime || 0) * 100).toFixed(0)}%</span>
      </div>

      <div className="panel-section">
        <h3>Speed</h3>
        <div className="speed-row">
          <input
            className="slider"
            type="range"
            min={0.1}
            max={3}
            step={0.1}
            value={speed}
            onChange={(e) => animatorSetSpeed(parseFloat(e.target.value))}
          />
          <span className="speed-label">{speed.toFixed(1)}×</span>
        </div>
      </div>
    </div>
  );
}
