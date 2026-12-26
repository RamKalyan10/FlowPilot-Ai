import { create } from 'zustand';
import { isOneDaySessionExpired } from '@/lib/firebase';

const savedWsId =
  typeof window !== 'undefined' && !isOneDaySessionExpired()
    ? window.localStorage.getItem('fp_workspace_id') || window.sessionStorage.getItem('fp_workspace_id')
    : null;
const savedTheme = typeof window !== 'undefined' ? window.localStorage.getItem('fp_theme') : null;
const initialTheme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark';

if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', initialTheme === 'dark');
}

export const useAppStore = create((set) => ({
  user: null,
  authLoading: true,
  activeWorkspaceId: savedWsId,
  theme: initialTheme,
  setUser: (user) => set({ user, authLoading: false }),
  setAuthLoading: (authLoading) => set({ authLoading }),
  setActiveWorkspaceId: (activeWorkspaceId) => {
    if (typeof window !== 'undefined') {
      if (activeWorkspaceId) {
        window.localStorage.setItem('fp_workspace_id', activeWorkspaceId);
        window.sessionStorage.setItem('fp_workspace_id', activeWorkspaceId);
      } else {
        window.localStorage.removeItem('fp_workspace_id');
        window.sessionStorage.removeItem('fp_workspace_id');
      }
    }
    set({ activeWorkspaceId });
  },
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next === 'dark');
      }
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('fp_theme', next);
      }
      return { theme: next };
    }),
}));
