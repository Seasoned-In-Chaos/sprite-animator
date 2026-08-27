/**
 * Pose detection using TF.js MoveNet.
 * Maps MoveNet keypoints → our 17-joint skeleton layout.
 */
import * as tf from '@tensorflow/tfjs';
import * as poseDetection from '@tensorflow-models/pose-detection';
import { Vec2 } from './utils';
import { J, Skeleton } from './skeleton';

let detector = null;
let modelLoaded = false;
let loadedModelId = null;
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

const MODEL_TYPE_MAP = {
  'movenet-lightning': 'SINGLEPOSE_LIGHTNING',
  'movenet-thunder': 'SINGLEPOSE_THUNDER',
};

export async function loadPoseModel(onProgress, modelId = 'movenet-lightning') {
  const requestedType = MODEL_TYPE_MAP[modelId] || 'SINGLEPOSE_LIGHTNING';
  if (modelLoaded && detector && loadedModelId === modelId) return true;

  if (detector?.dispose) detector.dispose();
  detector = null;
  modelLoaded = false;

  try {
    onProgress?.('Loading TF.js backend…');
    const backendOk = await ensureBackend(onProgress);
    if (!backendOk) return false;

    onProgress?.(`Loading MoveNet ${modelId === 'movenet-thunder' ? 'Thunder' : 'Lightning'} model…`);
    detector = await poseDetection.createDetector(
      poseDetection.SupportedModels.MoveNet,
      {
        modelType: poseDetection.movenet.modelType[requestedType],
      }
    );

    modelLoaded = true;
    loadedModelId = modelId;
    onProgress?.('Pose model ready.');
    return true;
  } catch (err) {
    console.error('Pose model failed:', err);
    onProgress?.(`Pose model failed: ${err.message}`);
    return false;
  }
}

/**
 * MoveNet keypoints → our internal joints.
 *
 * MoveNet indices:
 *  0 nose, 1 left_eye, 2 right_eye, 3 left_ear, 4 right_ear,
 *  5 left_shoulder, 6 right_shoulder, 7 left_elbow, 8 right_elbow,
 *  9 left_wrist, 10 right_wrist, 11 left_hip, 12 right_hip,
 *  13 left_knee, 14 right_knee, 15 left_ankle, 16 right_ankle
 */
function mapMoveNetToJoints(kps) {
  const kp = (i) => ({ x: kps[i].x, y: kps[i].y, score: kps[i].score });

  const nose = kp(0);
  const lSh = kp(5), rSh = kp(6);
  const lEl = kp(7), rEl = kp(8);
  const lWr = kp(9), rWr = kp(10);
  const lHip = kp(11), rHip = kp(12);
  const lKn = kp(13), rKn = kp(14);
  const lAn = kp(15), rAn = kp(16);

  const neck      = Vec2.midpoint(lSh, rSh);
  const hipCenter = Vec2.midpoint(lHip, rHip);
  const spineMid  = Vec2.midpoint(neck, hipCenter);
  const headTop   = Vec2.add(nose, Vec2.scale(Vec2.sub(nose, neck), 0.7));

  const joints = [];
  joints[J.HEAD_TOP]       = headTop;
  joints[J.HEAD]           = { x: nose.x, y: nose.y };
  joints[J.NECK]           = neck;
  joints[J.LEFT_SHOULDER]  = { x: lSh.x, y: lSh.y };
  joints[J.RIGHT_SHOULDER] = { x: rSh.x, y: rSh.y };
  joints[J.LEFT_ELBOW]     = { x: lEl.x, y: lEl.y };
  joints[J.RIGHT_ELBOW]    = { x: rEl.x, y: rEl.y };
  joints[J.LEFT_WRIST]     = { x: lWr.x, y: lWr.y };
  joints[J.RIGHT_WRIST]    = { x: rWr.x, y: rWr.y };
  joints[J.SPINE_MID]      = spineMid;
  joints[J.HIP_CENTER]     = hipCenter;
  joints[J.LEFT_HIP]       = { x: lHip.x, y: lHip.y };
  joints[J.RIGHT_HIP]      = { x: rHip.x, y: rHip.y };
  joints[J.LEFT_KNEE]      = { x: lKn.x, y: lKn.y };
  joints[J.RIGHT_KNEE]     = { x: rKn.x, y: rKn.y };
  joints[J.LEFT_ANKLE]     = { x: lAn.x, y: lAn.y };
  joints[J.RIGHT_ANKLE]    = { x: rAn.x, y: rAn.y };

  const avgScore = kps.reduce((s, k) => s + k.score, 0) / kps.length;
  return { joints, avgScore };
}

/**
 * Run pose detection on an image.
 * @param {HTMLImageElement | HTMLCanvasElement} imageEl
 * @returns {{ joints, avgScore, warnings }}
 */
export async function detectPose(imageEl) {
  if (!modelLoaded || !detector) {
    throw new Error('Pose model not loaded');
  }

  const poses = await detector.estimatePoses(imageEl, {
    flipHorizontal: false,
  });

  if (!poses || poses.length === 0) {
    return {
      joints: null,
      avgScore: 0,
      warnings: ['No pose detected. Place joints manually.'],
    };
  }

  const { joints, avgScore } = mapMoveNetToJoints(poses[0].keypoints);
  const warnings = [];

  if (avgScore < 0.3)
    warnings.push('Low detection confidence – adjust joints manually.');

  const val = Skeleton.validateTPose(joints);
  if (!val.valid) warnings.push(...val.warnings);

  return { joints, avgScore, warnings };
}

export function isPoseModelLoaded(modelId = null) {
  return modelLoaded && (!modelId || loadedModelId === modelId);
}
