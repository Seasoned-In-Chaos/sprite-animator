/**
 * ML-based background removal using TF.js BodySegmentation (SelfieSegmentation).
 *
 * Pipeline:  load image → segment body → create alpha mask → return clean image.
 *
 * This runs BEFORE meshing so the mesh only covers the character, not the background.
 */
import * as tf from '@tensorflow/tfjs';
import * as bodySegmentation from '@tensorflow-models/body-segmentation';

let segmenter = null;
let loading = false;
let backendReady = false;

async function ensureBackend(onProgress) {
  if (backendReady) return true;
  const backends = ['webgpu', 'webgl', 'cpu'];
  for (const be of backends) {
    try {
      tf.setBackend(be);
      await tf.ready();
      onProgress?.(`TF.js backend: ${be}`);
      backendReady = true;
      return true;
    } catch {
      continue;
    }
  }
  onProgress?.('No TF.js backend available');
  return false;
}

/**
 * Load the segmentation model.
 * Uses MediaPipe SelfieSegmentation via the TF.js runtime.
 */
export async function loadSegmenter(onProgress) {
  if (segmenter) return true;
  if (loading) return false;
  loading = true;

  try {
    onProgress?.('Loading TF.js backend…');
    const backendOk = await ensureBackend(onProgress);
    if (!backendOk) {
      loading = false;
      return false;
    }

    onProgress?.('Loading body segmentation model…');

    // Use the general model type — works in more browsers
    segmenter = await bodySegmentation.createSegmenter(
      bodySegmentation.SupportedModels.MediaPipeSelfieSegmentation,
      {
        runtime: 'tfjs',
        modelType: 'general',
      }
    );

    onProgress?.('Segmentation model ready.');
    loading = false;
    return true;
  } catch (err) {
    console.error('Segmenter load failed:', err);
    onProgress?.(`Segmenter load failed: ${err.message}`);
    loading = false;
    return false;
  }
}

/**
 * Remove background from an image.
 *
 * @param {HTMLImageElement | HTMLCanvasElement} imageEl
 * @param {Object} opts
 * @param {number} opts.threshold    – mask threshold (0-1, default 0.5)
 * @param {number} opts.edgeBlur     – feathering radius in px (default 3)
 * @param {Function} opts.onProgress – progress callback
 * @returns {{ canvas: HTMLCanvasElement, mask: ImageData }}
 */
export async function removeBackground(imageEl, opts = {}) {
  const { threshold = 0.5, edgeBlur = 3, onProgress } = opts;

  const w = imageEl.naturalWidth || imageEl.width;
  const h = imageEl.naturalHeight || imageEl.height;

  // If the image already has transparency (PNG), check if BG removal is even needed
  const hasAlpha = checkExistingAlpha(imageEl, w, h);

  if (hasAlpha) {
    onProgress?.('Image already has transparency – skipping ML removal.');
    // Return image as-is on a canvas
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(imageEl, 0, 0);
    return { canvas: c, mask: null, skipped: true };
  }

  if (!segmenter) {
    const ok = await loadSegmenter(onProgress);
    if (!ok) {
      onProgress?.('Segmenter unavailable – returning image without BG removal.');
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(imageEl, 0, 0);
      return { canvas: c, mask: null, skipped: true };
    }
  }

  onProgress?.('Segmenting body…');

  // Run segmentation
  const people = await segmenter.segmentPeople(imageEl, {
    flipHorizontal: false,
    multiSegmentation: false,
    segmentBodyParts: false,
  });

  if (!people || people.length === 0) {
    onProgress?.('No person detected – returning original.');
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(imageEl, 0, 0);
    return { canvas: c, mask: null, skipped: true };
  }

  onProgress?.('Applying mask…');

  // Get binary mask
  const maskData = await bodySegmentation.toBinaryMask(
    people,
    { r: 255, g: 255, b: 255, a: 255 }, // foreground
    { r: 0, g: 0, b: 0, a: 0 },          // background
    false,
    threshold
  );

  // Create output canvas
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const ctx = outCanvas.getContext('2d');

  // Draw original image
  ctx.drawImage(imageEl, 0, 0);

  // Get image pixels
  const imgData = ctx.getImageData(0, 0, w, h);
  const pixels = imgData.data;

  // Apply mask: zero out alpha where mask is black
  // maskData is an ImageData – its dimensions may differ from the image, so
  // we need to handle scaling.
  const mW = maskData.width;
  const mH = maskData.height;
  const md = maskData.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Map image pixel to mask pixel
      const mx = Math.round((x / w) * (mW - 1));
      const my = Math.round((y / h) * (mH - 1));
      const mi = (my * mW + mx) * 4;
      const maskAlpha = md[mi + 3]; // alpha channel of mask

      const pi = (y * w + x) * 4;

      if (maskAlpha < 128) {
        // Background pixel – make transparent
        pixels[pi + 3] = 0;
      } else if (edgeBlur > 0 && maskAlpha < 240) {
        // Edge pixel – feather
        pixels[pi + 3] = Math.round(pixels[pi + 3] * (maskAlpha / 255));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  onProgress?.('Background removed.');

  return { canvas: outCanvas, mask: maskData, skipped: false };
}

/**
 * Check if an image already has significant transparency.
 */
function checkExistingAlpha(img, w, h) {
  const c = document.createElement('canvas');
  c.width = Math.min(w, 256); // sample at lower res for speed
  c.height = Math.min(h, 256);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;

  let transparentCount = 0;
  const total = c.width * c.height;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 20) transparentCount++;
  }

  // If >10% of pixels are transparent, assume it already has alpha
  return transparentCount / total > 0.1;
}

export function isSegmenterLoaded() {
  return !!segmenter;
}
