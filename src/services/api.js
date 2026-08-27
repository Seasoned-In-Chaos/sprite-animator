const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `API error ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export async function getHealth() {
  return request('/api/health');
}

export async function getConfig() {
  return request('/api/config');
}

export async function getMLStatus() {
  return request('/api/ml/status');
}

export async function downloadMoveNetModel(modelId = 'movenet-onnx') {
  return request(`/api/ml/models/${encodeURIComponent(modelId)}/download`, { method: 'POST' });
}

export async function listProjects() {
  return request('/api/projects');
}

export async function createProject(data) {
  return request('/api/projects', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function getProject(projectId) {
  return request(`/api/projects/${projectId}`);
}

export async function updateProject(projectId, data) {
  return request(`/api/projects/${projectId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteProject(projectId) {
  return request(`/api/projects/${projectId}`, { method: 'DELETE' });
}

export async function uploadImage(projectId, file) {
  const formData = new FormData();
  formData.append('file', file);
  const url = `${API_BASE}/api/projects/${projectId}/upload`;
  const res = await fetch(url, { method: 'POST', body: formData });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `Upload failed: ${res.status}`);
  }
  return res.json();
}

export async function replaceImage(projectId, file) {
  const formData = new FormData();
  formData.append('file', file);
  const url = `${API_BASE}/api/projects/${projectId}/replace-image`;
  const res = await fetch(url, { method: 'PUT', body: formData });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `Replace failed: ${res.status}`);
  }
  return res.json();
}

export async function getImageUrl(projectId, imageType) {
  return `${API_BASE}/api/projects/${projectId}/image/${imageType}`;
}

export async function getJoints(projectId) {
  return request(`/api/projects/${projectId}/joints`);
}

export async function saveJoints(projectId, joints, source = 'manual') {
  return request(`/api/projects/${projectId}/joints`, {
    method: 'PUT',
    body: JSON.stringify({ joints, source }),
  });
}

export async function undoJoints(projectId) {
  return request(`/api/projects/${projectId}/joints/undo`, { method: 'POST' });
}

export async function getJointHistory(projectId, limit = 50) {
  return request(`/api/projects/${projectId}/joints/history?limit=${limit}`);
}

export async function requestExport(projectId, exportConfig) {
  return request(`/api/exports/${projectId}/export`, {
    method: 'POST',
    body: JSON.stringify(exportConfig),
  });
}

export async function listExports(projectId) {
  try {
    return await request(`/api/exports/${projectId}/exports`);
  } catch {
    return [];
  }
}

export function getExportDownloadUrl(exportId) {
  return `${API_BASE}/api/exports/${exportId}/download`;
}
