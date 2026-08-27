import { getMLStatus } from './api';
import { fetchSSE } from './sse';
import { loadPoseModel, detectPose, isPoseModelLoaded } from '../engine/poseDetector';
import { removeBackground } from '../engine/backgroundRemoval';
import { getActiveModel } from './modelRegistry';

let serverMLAvailable = null;

export async function checkServerML() {
  try {
    const status = await getMLStatus();
    serverMLAvailable = status.available;
    return status;
  } catch {
    serverMLAvailable = false;
    return { available: false, gpu: { available: false, type: 'cpu' }, models: {} };
  }
}

export function isServerMLAvailable() {
  return serverMLAvailable === true;
}

export async function removeBgServer(file, onProgress) {
  return new Promise((resolve, reject) => {
    fetchSSE('/api/ml/remove-bg', file, {
      onProgress: (data) => {
        if (onProgress) onProgress(data.message, data.progress);
      },
      onResult: (data) => resolve(data),
      onError: (err) => reject(err),
    });
  });
}

export async function removeBgBrowser(image, onProgress, opts = {}) {
  if (onProgress) onProgress('Loading browser ML model...', 10);
  const result = await removeBackground(image, {
    threshold: opts.threshold ?? 0.5,
    edgeBlur: opts.edgeBlur ?? 3,
    onProgress: (msg) => { if (onProgress) onProgress(msg, 50); },
  });
  return {
    canvas: result.canvas,
    method: 'browser-mediapipe',
    timingMs: result.timingMs || 0,
    gpuUsed: false,
  };
}

export async function removeBg(fileOrImage, onProgress, method = 'auto', opts = {}) {
  const useServer = method === 'auto' || method === 'server';
  const useBrowser = method === 'auto' || method === 'browser';

  if (useServer && serverMLAvailable && fileOrImage instanceof File) {
    try {
      if (onProgress) onProgress('Removing background (server)...', 0);
      const sseResult = await new Promise((resolve, reject) => {
        fetchSSE('/api/ml/remove-bg', fileOrImage, {
          onProgress: (data) => {
            if (onProgress) onProgress(data.message, data.progress);
          },
          onResult: (data) => resolve(data),
          onError: (err) => reject(err),
        });
      });

      const img = new Image();
      img.src = sseResult.imageData;
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });

      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);

      return { canvas, method: sseResult.method, timingMs: sseResult.timingMs, gpuUsed: sseResult.gpuUsed };
    } catch (e) {
      if (method === 'server') throw e;
      console.warn('Server BG removal failed, falling back to browser:', e.message);
    }
  }

  if (useBrowser) {
    try {
      if (fileOrImage instanceof HTMLImageElement || fileOrImage instanceof HTMLCanvasElement) {
        return removeBgBrowser(fileOrImage, onProgress, opts);
      }
      if (fileOrImage instanceof File) {
        if (onProgress) onProgress('Loading image for browser ML...', 10);
        const img = new Image();
        img.src = URL.createObjectURL(fileOrImage);
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
        try {
          return await removeBgBrowser(img, onProgress, opts);
        } finally {
          URL.revokeObjectURL(img.src);
        }
      }
    } catch (e) {
      if (method === 'browser') throw e;
      console.warn('Browser BG removal failed:', e.message);
    }
  }

  if (onProgress) onProgress('BG removal unavailable — using original image', 100);
  if (fileOrImage instanceof HTMLImageElement || fileOrImage instanceof HTMLCanvasElement) {
    const canvas = document.createElement('canvas');
    canvas.width = fileOrImage.naturalWidth || fileOrImage.width;
    canvas.height = fileOrImage.naturalHeight || fileOrImage.height;
    canvas.getContext('2d').drawImage(fileOrImage, 0, 0);
    return { canvas, method: 'none', timingMs: 0, gpuUsed: false, skipped: true };
  }
  if (fileOrImage instanceof File) {
    const img = new Image();
    img.src = URL.createObjectURL(fileOrImage);
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    URL.revokeObjectURL(img.src);
    return { canvas, method: 'none', timingMs: 0, gpuUsed: false, skipped: true };
  }
  throw new Error('Cannot process this input type');
}

export async function detectPoseServer(file, onProgress, modelId = 'movenet-onnx') {
  return new Promise((resolve, reject) => {
    fetchSSE(`/api/ml/detect-pose?model=${encodeURIComponent(modelId)}`, file, {
      onProgress: (data) => {
        if (onProgress) onProgress(data.message, data.progress);
      },
      onResult: (data) => resolve(data),
      onError: (err) => reject(err),
    });
  });
}

export async function detectPoseBrowser(image, onProgress, modelId = 'movenet-lightning') {
  if (onProgress) onProgress('Loading browser pose model...', 10);
  if (!isPoseModelLoaded(modelId)) {
    await loadPoseModel(
      (msg) => { if (onProgress) onProgress(msg, 30); },
      modelId
    );
  }
  if (onProgress) onProgress('Detecting pose (browser)...', 60);
  const result = await detectPose(image);
  return {
    joints: result.joints,
    warnings: result.warnings || [],
    method: `browser-${modelId}`,
    timingMs: result.timingMs || 0,
    gpuUsed: false,
  };
}

export async function detectPoseAuto(image, file, onProgress, method = 'auto', selectedModel = null) {
  const useServer = method === 'auto' || method === 'server';
  const useBrowser = method === 'auto' || method === 'browser';
  const selectedServerModel = selectedModel?.startsWith('movenet-onnx')
    ? selectedModel
    : getActiveModel('pose_detection', 'server')?.id || 'movenet-onnx';
  const selectedBrowserModel = selectedModel && !selectedModel.startsWith('movenet-onnx')
    ? selectedModel
    : getActiveModel('pose_detection', 'browser')?.id || 'movenet-lightning';

  if (useServer && serverMLAvailable && file) {
    try {
      if (onProgress) onProgress('Detecting pose (server)...', 0);
      return await detectPoseServer(file, onProgress, selectedServerModel);
    } catch (e) {
      if (method === 'server') throw e;
      console.warn('Server pose detection failed, falling back to browser:', e.message);
    }
  }

  if (useBrowser) {
    try {
      return await detectPoseBrowser(image, onProgress, selectedBrowserModel);
    } catch (e) {
      if (method === 'browser') throw e;
      console.warn('Browser pose detection failed:', e.message);
    }
  }

  if (onProgress) onProgress('Pose detection unavailable — using default T-pose', 100);
  return { joints: null, warnings: ['ML unavailable. Using default T-pose.'], method: 'none', timingMs: 0, gpuUsed: false };
}
