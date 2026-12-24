import { create } from 'zustand';

const savedWsId = typeof window !== 'undefined' ? window.sessionStorage.getItem('fp_workspace_id') : null;

export const useAppStore = create((set) => ({
  user: null,
  authLoading: true,
  activeWorkspaceId: savedWsId,
  theme: 'light',
  setUser: (user) => set({ user, authLoading: false }),
  setAuthLoading: (authLoading) => set({ authLoading }),
  setActiveWorkspaceId: (activeWorkspaceId) => {
    if (typeof window !== 'undefined') {
      if (activeWorkspaceId) window.sessionStorage.setItem('fp_workspace_id', activeWorkspaceId);
      else window.sessionStorage.removeItem('fp_workspace_id');
    }
    set({ activeWorkspaceId });
  },
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      return { theme: next };
    }),
}));
