const STORAGE_KEY = 'sprite-animator-models';

const BUILTIN_MODELS = [
  {
    id: 'movenet-lightning',
    name: 'MoveNet Lightning',
    type: 'pose_detection',
    source: 'browser',
    description: 'Fast single-pose detection (TF.js)',
    enabled: true,
    config: {},
  },
  {
    id: 'movenet-thunder',
    name: 'MoveNet Thunder',
    type: 'pose_detection',
    source: 'browser',
    description: 'Accurate single-pose detection (TF.js)',
    enabled: true,
    config: {},
  },
  {
    id: 'movenet-onnx',
    name: 'MoveNet Lightning (ONNX)',
    type: 'pose_detection',
    source: 'server',
    description: 'Server-side MoveNet, standard quality',
    enabled: true,
    config: {},
  },
  {
    id: 'movenet-onnx-fp16',
    name: 'MoveNet Lightning (ONNX FP16)',
    type: 'pose_detection',
    source: 'server',
    description: 'Recommended balance: 4.8 MB model',
    enabled: true,
    config: {},
  },
  {
    id: 'movenet-onnx-int8',
    name: 'MoveNet Lightning (ONNX INT8)',
    type: 'pose_detection',
    source: 'server',
    description: 'Smallest download: 2.8 MB model',
    enabled: true,
    config: {},
  },
  {
    id: 'rembg-u2net',
    name: 'REMBG U2-Net',
    type: 'bg_removal',
    source: 'server',
    description: 'Server-side background removal (U2-Net)',
    enabled: true,
    config: {},
  },
  {
    id: 'mediapipe-selfie',
    name: 'MediaPipe SelfieSegmentation',
    type: 'bg_removal',
    source: 'browser',
    description: 'Browser-side background removal (TF.js)',
    enabled: true,
    config: {},
  },
];

let serverModels = {};
let configData = null;

function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return {};
}

function persist(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* ignore */ }
}

export function getAllModels() {
  const persisted = loadPersisted();
  return BUILTIN_MODELS.map((m) => ({
    ...m,
    enabled: persisted[m.id] !== undefined ? persisted[m.id] : m.enabled,
    serverStatus: m.source === 'server' ? (serverModels[m.id] || 'not_downloaded') : null,
    loaded: getLoadedState(m),
  }));
}

function getLoadedState(model) {
  if (model.source === 'server') {
    return serverModels[model.id] === 'loaded';
  }
  return false;
}

export function getModelsByType(type) {
  return getAllModels().filter((m) => m.type === type && m.enabled);
}

export function getActiveModel(type, source) {
  const models = getModelsByType(type);
  if (source) {
    if (source === 'server') {
      const preference = ['movenet-onnx-fp16', 'movenet-onnx-int8', 'movenet-onnx'];
      const available = preference
        .map((id) => models.find((m) => m.id === id))
        .find((m) => m && (m.serverStatus === 'available' || m.serverStatus === 'loaded'));
      if (available) return available;
    }
    const match = models.find((m) => m.source === source);
    if (match) return match;
  }
  return models[0] || null;
}

export function setModelEnabled(modelId, enabled) {
  const persisted = loadPersisted();
  persisted[modelId] = enabled;
  persist(persisted);
}

export function updateServerModels(mlStatus) {
  if (!mlStatus || !mlStatus.models) return;
  const poseModels = ['movenet-onnx', 'movenet-onnx-fp16', 'movenet-onnx-int8'];
  for (const id of poseModels) {
    serverModels[id] = mlStatus.models[id] || 'not_downloaded';
  }
  // Keep compatibility with older backend status responses.
  serverModels['movenet-onnx'] = mlStatus.models['movenet-onnx'] || mlStatus.models.movenet || 'not_downloaded';
  serverModels['rembg-u2net'] = mlStatus.models.rembg || 'not_loaded';
}

export function setConfigData(config) {
  configData = config;
}

export function getConfigData() {
  return configData;
}

export function registerModel(model) {
  const existing = BUILTIN_MODELS.find((m) => m.id === model.id);
  if (existing) return;
  BUILTIN_MODELS.push({
    ...model,
    enabled: model.enabled !== undefined ? model.enabled : true,
    config: model.config || {},
  });
}

export function resetAll() {
  localStorage.removeItem(STORAGE_KEY);
}
