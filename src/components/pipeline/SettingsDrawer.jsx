import React, { useEffect, useState } from 'react';
import { downloadMoveNetModel, getConfig, getMLStatus } from '../../services/api';
import { getAllModels, setModelEnabled, updateServerModels, setConfigData } from '../../services/modelRegistry';
import usePipelineStore from '../../stores/usePipelineStore';

export default function SettingsDrawer() {
  const [config, setConfig] = useState(null);
  const [mlStatus, setMlStatus] = useState(null);
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('general');
  const [downloadingModel, setDownloadingModel] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [cfg, ml] = await Promise.all([getConfig(), getMLStatus()]);
        setConfig(cfg);
        setMlStatus(ml);
        setConfigData(cfg);
        updateServerModels(ml);
        setModels(getAllModels());
      } catch (e) {
        console.error('Failed to load settings:', e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleToggleModel = (modelId, enabled) => {
    setModelEnabled(modelId, enabled);
    setModels(getAllModels());
  };

  const handleDownloadMoveNet = async (modelId) => {
    setDownloadingModel(true);
    setDownloadError('');
    try {
      await downloadMoveNetModel(modelId);
      const nextStatus = await getMLStatus();
      setMlStatus(nextStatus);
      updateServerModels(nextStatus);
      setModels(getAllModels());
    } catch (e) {
      setDownloadError(e.message);
    } finally {
      setDownloadingModel(false);
    }
  };

  const handleClose = () => {
    usePipelineStore.getState().toggleSettings();
  };

  const poseModels = models.filter((m) => m.type === 'pose_detection');
  const bgModels = models.filter((m) => m.type === 'bg_removal');

  return (
    <div className="settings-drawer" onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}>
      <div className="settings-drawer-content">
        <div className="settings-header">
          <h2>Settings</h2>
          <button className="btn ghost settings-close" onClick={handleClose}>✕</button>
        </div>

        <div className="settings-tabs">
          {[{ id: 'general', label: 'General' }, { id: 'gpu', label: 'GPU' }, { id: 'models', label: 'Models' }].map((tab) => (
            <button
              key={tab.id}
              className={`settings-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="settings-body">
          {loading && <div className="settings-loading">Loading settings...</div>}

          {!loading && activeTab === 'general' && config && (
            <div className="settings-section">
              <h3>ML Configuration</h3>
              <div className="settings-grid">
                <div className="settings-field">
                  <label>ML Mode</label>
                  <span className="settings-value">{config.ml_mode}</span>
                  <span className="settings-hint">Set via SA_ML_MODE env var</span>
                </div>
                <div className="settings-field">
                  <label>GPU Preference</label>
                  <span className="settings-value">{config.gpu_preference}</span>
                  <span className="settings-hint">Set via SA_GPU_PREFERENCE env var</span>
                </div>
                <div className="settings-field">
                  <label>Max Upload Size</label>
                  <span className="settings-value">{config.max_upload_size_mb} MB</span>
                </div>
                <div className="settings-field">
                  <label>Max Image Dimension</label>
                  <span className="settings-value">{config.max_image_dimension}px</span>
                </div>
                <div className="settings-field">
                  <label>Max Export Frames</label>
                  <span className="settings-value">{config.max_export_frames}</span>
                </div>
              </div>
            </div>
          )}

          {!loading && activeTab === 'gpu' && mlStatus && (
            <div className="settings-section">
              <h3>GPU Status</h3>
              <div className="settings-grid">
                <div className="settings-field">
                  <label>GPU Available</label>
                  <span className={`settings-value ${mlStatus.gpu?.available ? 'success' : 'warning'}`}>
                    {mlStatus.gpu?.available ? 'Yes' : 'No'}
                  </span>
                </div>
                <div className="settings-field">
                  <label>GPU Type</label>
                  <span className="settings-value">{mlStatus.gpu?.type || 'cpu'}</span>
                </div>
                <div className="settings-field">
                  <label>Server ML Available</label>
                  <span className={`settings-value ${mlStatus.available ? 'success' : 'warning'}`}>
                    {mlStatus.available ? 'Yes' : 'No'}
                  </span>
                </div>
                {mlStatus.gpu?.device_name && (
                  <div className="settings-field">
                    <label>Device</label>
                    <span className="settings-value">{mlStatus.gpu.device_name}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {!loading && activeTab === 'models' && (
            <div className="settings-section">
              <h3>Pose Detection Models</h3>
              <div className="settings-model-list">
                {poseModels.map((model) => (
                  <div key={model.id} className={`settings-model-item ${model.enabled ? 'enabled' : 'disabled'}`}>
                    <label className="model-toggle">
                      <input type="checkbox" checked={model.enabled} onChange={(e) => handleToggleModel(model.id, e.target.checked)} />
                      <span className="model-toggle-slider" />
                    </label>
                    <div className="settings-model-info">
                      <span className="settings-model-name">{model.name}</span>
                      <span className="settings-model-desc">{model.description}</span>
                    </div>
                    <div className="settings-model-badges">
                      <span className={`model-source-tag ${model.source}`}>{model.source}</span>
                      {model.loaded && <span className="model-loaded-badge">loaded</span>}
                      {model.source === 'server' && model.type === 'pose_detection' && (
                        <button
                          className="model-select-btn"
                          onClick={() => handleDownloadMoveNet(model.id)}
                          disabled={downloadingModel}
                        >
                          {downloadingModel ? 'Downloading…' : model.serverStatus === 'available' || model.loaded ? 'Download again' : 'Download'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <h3>Background Removal Models</h3>
              <div className="settings-model-list">
                {bgModels.map((model) => (
                  <div key={model.id} className={`settings-model-item ${model.enabled ? 'enabled' : 'disabled'}`}>
                    <label className="model-toggle">
                      <input type="checkbox" checked={model.enabled} onChange={(e) => handleToggleModel(model.id, e.target.checked)} />
                      <span className="model-toggle-slider" />
                    </label>
                    <div className="settings-model-info">
                      <span className="settings-model-name">{model.name}</span>
                      <span className="settings-model-desc">{model.description}</span>
                    </div>
                    <div className="settings-model-badges">
                      <span className={`model-source-tag ${model.source}`}>{model.source}</span>
                      {model.loaded && <span className="model-loaded-badge">loaded</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {downloadError && <div className="model-download-error">{downloadError}</div>}
        </div>
      </div>
    </div>
  );
}
