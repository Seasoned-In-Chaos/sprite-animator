import { create } from 'zustand';
import { createProject, getProject, listProjects, saveJoints, getJoints } from '../services/api';

const useProjectStore = create((set, get) => ({
  projects: [],
  currentProject: null,
  originalImage: null,
  originalFile: null,
  cleanImage: null,
  joints: null,
  jointSource: null,

  loadProjects: async () => {
    try {
      const projects = await listProjects();
      set({ projects });
    } catch (e) {
      console.error('Failed to load projects:', e);
    }
  },

  createNewProject: async (name, description = '') => {
    const project = await createProject({ name, description });
    set((state) => ({ projects: [project, ...state.projects], currentProject: project }));
    return project;
  },

  loadProject: async (projectId) => {
    const data = await getProject(projectId);
    set({
      currentProject: { id: data.id, name: data.name, description: data.description },
      joints: data.joints,
      jointSource: data.joint_source,
    });
    return data;
  },

  setCurrentProject: (project) => set({ currentProject: project }),

  setOriginalImage: (img) => set({ originalImage: img }),
  setOriginalFile: (file) => set({ originalFile: file }),
  setCleanImage: (canvas) => set({ cleanImage: canvas }),

  setJoints: (joints, source = 'manual') => set({ joints, jointSource: source }),

  saveJointsToServer: async () => {
    const { currentProject, joints, jointSource } = get();
    if (!currentProject || !joints) return;
    await saveJoints(currentProject.id, joints, jointSource || 'manual');
  },

  clearProject: () => set({
    currentProject: null,
    originalImage: null,
    originalFile: null,
    cleanImage: null,
    joints: null,
    jointSource: null,
  }),
}));

export default useProjectStore;
