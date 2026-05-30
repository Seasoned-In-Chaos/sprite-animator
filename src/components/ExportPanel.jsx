import React from 'react';
import useAnimationStore from '../stores/useAnimationStore';
import useProjectStore from '../stores/useProjectStore';
import usePipelineStore from '../stores/usePipelineStore';
import { requestExport, listExports, getExportDownloadUrl } from '../services/api';
import { JOINT_NAMES } from '../engine/skeleton';

const FORMAT_OPTIONS = [
  { value: 'png_json', label: 'PNG + JSON', icon: '🖼️' },
  { value: 'unity', label: 'Unity', icon: '🎮' },
  { value: 'godot', label: 'Godot', icon: '🕹️' },
  { value: 'phaser', label: 'Phaser', icon: '🌐' },
  { value: 'gif', label: 'GIF', icon: '🎞️' },
  { value: 'frames_zip', label: 'Frames ZIP', icon: '📁' },
];

export default function ExportPanel() {
  const exportSettings = useAnimationStore((s) => s.exportSettings);
  const previewDataUrl = useAnimationStore((s) => s.previewDataUrl);
  const currentClipName = useAnimationStore((s) => s.currentClipName);
  const currentProject = useProjectStore((s) => s.currentProject);
  const [exporting, setExporting] = React.useState(false);
  const [serverExports, setServerExports] = React.useState([]);

  const set = (key, val) => useAnimationStore.getState().setExportSettings({ [key]: val });

  React.useEffect(() => {
    if (currentProject) {
      listExports(currentProject.id).then(setServerExports).catch(() => {});
    }
  }, [currentProject]);

  const handleServerExport = async () => {
    const project = currentProject;
    if (!project) {
      usePipelineStore.getState().showToast('No project found — upload an image first', 'error');
      return;
    }
    setExporting(true);
    try {
      const result = await requestExport(project.id, {
        format: exportSettings.format,
        clip_name: currentClipName,
        frame_count: exportSettings.frameCount,
        cols: exportSettings.cols,
        frame_w: exportSettings.frameW,
        frame_h: exportSettings.frameH,
        padding: exportSettings.padding,
      });
      const url = getExportDownloadUrl(result.id);
      window.open(url, '_blank');
      const exportList = await listExports(project.id);
      setServerExports(exportList);
    } catch (err) {
      usePipelineStore.getState().showToast(`Export failed: ${err.message}`, 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadRig = () => {
    const joints = useProjectStore.getState().joints;
    if (!joints) return;
    const data = {
      joints: joints.map((j, i) => ({
        name: JOINT_NAMES[i] || `joint_${i}`,
        x: Math.round(j.x * 100) / 100,
        y: Math.round(j.y * 100) / 100,
      })),
    };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'character-rig.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="panel-section export-section">
      <h2>Export</h2>

      <div className="export-format-grid">
        {FORMAT_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            className={`format-btn ${exportSettings.format === opt.value ? 'active' : ''}`}
            onClick={() => set('format', opt.value)}
          >
            <span className="format-icon">{opt.icon}</span>
            <span className="format-label">{opt.label}</span>
          </button>
        ))}
      </div>

      <div className="export-grid">
        <label>Animation</label>
        <span className="export-value">{currentClipName}</span>

        <label>Frames</label>
        <input type="number" min={1} max={240} value={exportSettings.frameCount} onChange={(e) => set('frameCount', parseInt(e.target.value) || 1)} />

        <label>Columns</label>
        <input type="number" min={1} max={32} value={exportSettings.cols} onChange={(e) => set('cols', parseInt(e.target.value) || 1)} />

        <label>Frame W</label>
        <input type="number" min={16} max={1024} step={16} value={exportSettings.frameW} onChange={(e) => set('frameW', parseInt(e.target.value) || 64)} />

        <label>Frame H</label>
        <input type="number" min={16} max={1024} step={16} value={exportSettings.frameH} onChange={(e) => set('frameH', parseInt(e.target.value) || 64)} />

        <label>Padding</label>
        <input type="number" min={0} max={16} value={exportSettings.padding} onChange={(e) => set('padding', parseInt(e.target.value) || 0)} />
      </div>

      {previewDataUrl && (
        <div className="preview-wrap">
          <h3>Preview</h3>
          <img src={previewDataUrl} className="sprite-preview" alt="Sprite sheet preview" />
        </div>
      )}

      <div className="export-buttons">
        <button className="btn primary" onClick={handleServerExport} disabled={exporting}>
          {exporting ? 'Exporting...' : `Export ${FORMAT_OPTIONS.find(o => o.value === exportSettings.format)?.label || ''}`}
        </button>
        <button className="btn" onClick={handleDownloadRig}>
          Export Rig Data
        </button>
      </div>

      {serverExports.length > 0 && (
        <div className="export-history">
          <h3>Recent Exports</h3>
          {serverExports.slice(0, 5).map((exp) => (
            <div key={exp.id} className="export-history-item">
              <span className="export-format-tag">{exp.export_format}</span>
              <span className="export-clip-name">{exp.clip_name}</span>
              <button
                className="btn ghost small"
                onClick={() => window.open(getExportDownloadUrl(exp.id), '_blank')}
              >
                Download
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
