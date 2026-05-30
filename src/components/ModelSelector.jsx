import React, { useMemo, useState } from 'react';
import { getAllModels, setModelEnabled } from '../services/modelRegistry';

export default function ModelSelector({ type, value, onChange }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const models = useMemo(
    () => getAllModels().filter((m) => m.type === type),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [type, refreshKey]
  );

  const handleToggle = (modelId, enabled) => {
    setModelEnabled(modelId, enabled);
    setRefreshKey((k) => k + 1);
  };

  const enabledModels = models.filter((m) => m.enabled);

  return (
    <div className="model-selector">
      <div className="model-selector-header">
        <span className="model-selector-title">AI Models</span>
        <span className="model-selector-count">{enabledModels.length} enabled</span>
      </div>

      <div className="model-list">
        {models.map((model) => (
          <div
            key={model.id}
            className={`model-item ${model.enabled ? 'enabled' : 'disabled'} ${value === model.id ? 'selected' : ''}`}
          >
            <div className="model-item-left">
              <label className="model-toggle">
                <input
                  type="checkbox"
                  checked={model.enabled}
                  onChange={(e) => handleToggle(model.id, e.target.checked)}
                />
                <span className="model-toggle-slider" />
              </label>
              <div className="model-item-info">
                <span className="model-item-name">{model.name}</span>
                <span className="model-item-desc">{model.description}</span>
              </div>
            </div>
            <div className="model-item-right">
              <span className={`model-source-tag ${model.source}`}>{model.source}</span>
              {model.loaded && <span className="model-loaded-badge">loaded</span>}
              {model.enabled && (
                <button
                  className={`model-select-btn ${value === model.id ? 'active' : ''}`}
                  onClick={() => onChange(model.id)}
                  title="Use this model"
                >
                  {value === model.id ? 'Active' : 'Select'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
