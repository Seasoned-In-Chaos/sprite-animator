import { create } from 'zustand';

const CUSTOM_CLIPS_KEY = 'sprite-animator-custom-clips';

function loadCustomClips() {
  try {
    const raw = localStorage.getItem(CUSTOM_CLIPS_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return [];
}

function saveCustomClips(clips) {
  try {
    localStorage.setItem(CUSTOM_CLIPS_KEY, JSON.stringify(clips));
  } catch { /* ignore */ }
}

const useAnimationStore = create((set, get) => ({
  currentClipName: 'idle',
  currentPose: null,
  normTime: 0,
  playing: false,
  speed: 1,

  showSkeleton: true,
  showMesh: false,
  highlightJoint: -1,

  customClips: loadCustomClips(),

  setCurrentClip: (name) => set({ currentClipName: name }),
  setPose: (pose, normTime) => set({ currentPose: pose, normTime }),
  setPlaying: (val) => set({ playing: val }),
  setSpeed: (speed) => set({ speed }),

  toggleSkeleton: () => set((s) => ({ showSkeleton: !s.showSkeleton })),
  setShowSkeleton: (val) => set({ showSkeleton: val }),
  toggleMesh: () => set((s) => ({ showMesh: !s.showMesh })),
  setHighlightJoint: (idx) => set({ highlightJoint: idx }),

  exportSettings: {
    frameCount: 8,
    cols: 4,
    frameW: 256,
    frameH: 256,
    padding: 2,
    format: 'png_json',
  },
  previewDataUrl: null,

  setExportSettings: (settings) => set((s) => ({
    exportSettings: { ...s.exportSettings, ...settings },
  })),
  setPreview: (url) => set({ previewDataUrl: url }),

  addCustomClip: (clip) => set((s) => {
    const filtered = s.customClips.filter((c) => c.name !== clip.name);
    const updated = [...filtered, clip];
    saveCustomClips(updated);
    return { customClips: updated };
  }),

  removeCustomClip: (name) => set((s) => {
    const updated = s.customClips.filter((c) => c.name !== name);
    saveCustomClips(updated);
    return { customClips: updated };
  }),
}));

export default useAnimationStore;
