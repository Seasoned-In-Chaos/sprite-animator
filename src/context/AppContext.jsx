import { createContext, useContext, useReducer, useRef, useCallback } from 'react';
import { Animator } from '../engine';

// ── State shape ──────────────────────────────────────────────────────
const initialState = {
  // Pipeline stage: 'upload' → 'processing' → 'ready'
  stage: 'upload',
  status: 'Drop a T-pose character image to begin.',
  progress: 0,
  warnings: [],

  // Image data
  originalImage: null,   // HTMLImageElement (raw upload)
  cleanImage: null,      // HTMLCanvasElement (BG-removed)

  // Rig data
  joints: null,          // Array<{x,y}> – 17 joints (editable)
  skeleton: null,        // Skeleton instance
  mesh: null,            // SpriteMesh instance

  // Animation
  currentClipName: 'idle',
  currentPose: null,
  normTime: 0,
  playing: false,
  speed: 1,

  // Display
  showSkeleton: true,
  showMesh: false,
  highlightJoint: -1,

  // Export
  exportSettings: {
    frameCount: 8,
    cols: 4,
    frameW: 256,
    frameH: 256,
    padding: 1,
  },
  previewDataUrl: null,
};

// ── Reducer ──────────────────────────────────────────────────────────
function reducer(state, action) {
  switch (action.type) {
    case 'SET_STATUS':
      return { ...state, status: action.payload };
    case 'SET_PROGRESS':
      return { ...state, progress: action.payload };
    case 'SET_STAGE':
      return { ...state, stage: action.payload };
    case 'SET_WARNINGS':
      return { ...state, warnings: action.payload || [] };
    case 'SET_IMAGES':
      return {
        ...state,
        originalImage: action.payload.original,
        cleanImage: action.payload.clean,
      };
    case 'SET_RIG':
      return {
        ...state,
        joints: action.payload.joints,
        skeleton: action.payload.skeleton,
        mesh: action.payload.mesh,
      };
    case 'SET_JOINTS':
      return { ...state, joints: [...action.payload] };
    case 'SET_SKELETON':
      return { ...state, skeleton: action.payload };
    case 'SET_MESH':
      return { ...state, mesh: action.payload };
    case 'SET_CLIP':
      return { ...state, currentClipName: action.payload };
    case 'SET_POSE':
      return { ...state, currentPose: action.payload.pose, normTime: action.payload.normTime };
    case 'SET_PLAYING':
      return { ...state, playing: action.payload };
    case 'SET_SPEED':
      return { ...state, speed: action.payload };
    case 'TOGGLE_SKELETON':
      return { ...state, showSkeleton: !state.showSkeleton };
    case 'TOGGLE_MESH':
      return { ...state, showMesh: !state.showMesh };
    case 'SET_HIGHLIGHT':
      return { ...state, highlightJoint: action.payload };
    case 'SET_EXPORT':
      return { ...state, exportSettings: { ...state.exportSettings, ...action.payload } };
    case 'SET_PREVIEW':
      return { ...state, previewDataUrl: action.payload };
    default:
      return state;
  }
}

// ── Context ──────────────────────────────────────────────────────────
const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const animatorRef = useRef(new Animator());
  const rendererRef = useRef(null);

  return (
    <AppContext.Provider value={{ state, dispatch, animatorRef, rendererRef }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppState must be inside AppProvider');
  return ctx;
}
