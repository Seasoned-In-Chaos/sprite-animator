import { create } from 'zustand';

const PIPELINE_STAGES = ['idle', 'upload', 'bg_removal', 'pose_detection', 'rigging', 'animation', 'export'];
const STEP_STATUSES = { pending: 'pending', running: 'running', complete: 'complete', error: 'error', skipped: 'skipped' };

function initialStepStatus() {
  const s = {};
  PIPELINE_STAGES.forEach((st) => { s[st] = STEP_STATUSES.pending; });
  return s;
}

let toastTimer = null;

const usePipelineStore = create((set, get) => ({
  stage: 'idle',
  mode: 'automatic',
  stepStatus: initialStepStatus(),
  progress: 0,
  statusMessage: 'Drop a T-pose character image to begin.',
  errors: {},
  canProceed: false,
  showSettings: false,
  showOriginal: false,
  toast: null,

  setStage: (stage) => set((state) => ({
    stage,
    progress: 0,
    statusMessage: '',
    stepStatus: {
      ...state.stepStatus,
      [stage]: state.stepStatus[stage] === 'complete' ? 'complete' : 'running',
    },
  })),
  setMode: (mode) => set({ mode }),

  setStepStatus: (stage, status) => set((state) => ({
    stepStatus: { ...state.stepStatus, [stage]: status },
    stage,
  })),

  setProgress: (progress, message) => set((state) => ({
    progress,
    statusMessage: message || state.statusMessage,
  })),

  setError: (stage, error) => set((state) => ({
    errors: { ...state.errors, [stage]: error },
    stepStatus: { ...state.stepStatus, [stage]: 'error' },
  })),

  setCanProceed: (val) => set({ canProceed: val }),

  completeStep: (stage) => set((state) => ({
    stepStatus: { ...state.stepStatus, [stage]: 'complete' },
    canProceed: true,
  })),

  reset: () => set({
    stage: 'idle',
    stepStatus: initialStepStatus(),
    progress: 0,
    statusMessage: 'Drop a T-pose character image to begin.',
    errors: {},
    canProceed: false,
    showOriginal: false,
  }),

  getActiveStepIndex: () => PIPELINE_STAGES.indexOf(get().stage),

  goToNextStep: () => {
    const { stage, stepStatus } = get();
    const idx = PIPELINE_STAGES.indexOf(stage);
    if (idx < PIPELINE_STAGES.length - 1) {
      const nextStage = PIPELINE_STAGES[idx + 1];
      set({
        stage: nextStage,
        stepStatus: { ...stepStatus, [stage]: 'complete', [nextStage]: 'running' },
        progress: 0,
        canProceed: false,
      });
    }
  },

  goToPrevStep: () => {
    const { stage, stepStatus } = get();
    const idx = PIPELINE_STAGES.indexOf(stage);
    if (idx > 1) {
      const prevStage = PIPELINE_STAGES[idx - 1];
      set({
        stage: prevStage,
        stepStatus: { ...stepStatus, [prevStage]: 'running' },
        progress: 0,
        canProceed: false,
      });
    }
  },

  toggleSettings: () => set((s) => ({ showSettings: !s.showSettings })),
  toggleShowOriginal: () => set((s) => ({ showOriginal: !s.showOriginal })),

  showToast: (message, type = 'error') => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { message, type } });
    toastTimer = setTimeout(() => set({ toast: null }), 5000);
  },
  clearToast: () => set({ toast: null }),
}));

export { PIPELINE_STAGES, STEP_STATUSES };
export default usePipelineStore;
