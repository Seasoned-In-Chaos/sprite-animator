import { create } from 'zustand';
import { Skeleton, SpriteMesh } from '../engine';

const useRigStore = create((set, get) => ({
  skeleton: null,
  mesh: null,

  setRig: (skeleton, mesh) => set({ skeleton, mesh }),
  setSkeleton: (skeleton) => set({ skeleton }),
  setMesh: (mesh) => set({ mesh }),

  rebuildMesh: (cleanImage, joints) => {
    if (cleanImage) {
      const mesh = new SpriteMesh(cleanImage, joints);
      set({ mesh });
    }
  },

  clearRig: () => set({ skeleton: null, mesh: null }),
}));

export default useRigStore;
