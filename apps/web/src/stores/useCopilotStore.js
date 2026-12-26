import { create } from 'zustand';

const savedOpen = typeof window !== 'undefined' ? window.sessionStorage.getItem('fp_copilot_open') === 'true' : false;
const savedSessionId = typeof window !== 'undefined' ? window.sessionStorage.getItem('fp_copilot_session_id') : null;

export const useCopilotStore = create((set) => ({
  isOpen: savedOpen,
  isFullscreen: false,
  showHistory: false,
  showSettings: false,
  activeSessionId: savedSessionId || null,
  mode: 'auto',
  messages: [],
  taskState: null,
  isStreaming: false,
  streamStatus: null,
  streamStatusMessage: '',
  error: '',
  unreadCount: 0,
  lastNavigationNotice: null,

  setOpen: (isOpen) => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('fp_copilot_open', String(Boolean(isOpen)));
    }
    set((s) => ({
      isOpen: Boolean(isOpen),
      unreadCount: isOpen ? 0 : s.unreadCount,
    }));
  },
  toggleOpen: () =>
    set((s) => {
      const next = !s.isOpen;
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem('fp_copilot_open', String(next));
      }
      return { isOpen: next, unreadCount: next ? 0 : s.unreadCount };
    }),
  setFullscreen: (isFullscreen) => set({ isFullscreen: Boolean(isFullscreen) }),
  setShowHistory: (showHistory) => set({ showHistory: Boolean(showHistory), showSettings: false }),
  setShowSettings: (showSettings) => set({ showSettings: Boolean(showSettings), showHistory: false }),
  setMode: () => set({ mode: 'auto' }),
  setActiveSessionId: (activeSessionId) => {
    if (typeof window !== 'undefined') {
      if (activeSessionId) window.sessionStorage.setItem('fp_copilot_session_id', activeSessionId);
      else window.sessionStorage.removeItem('fp_copilot_session_id');
    }
    set({ activeSessionId });
  },
  setMessages: (messages) => set({ messages: Array.isArray(messages) ? messages : [] }),
  appendMessage: (msg) =>
    set((s) => ({
      messages: [...s.messages, msg],
      unreadCount: s.isOpen ? 0 : s.unreadCount + (msg.role === 'assistant' ? 1 : 0),
    })),
  replaceOrAppendAssistantResult: ({ userMessage, assistantMessage, taskState }) =>
    set((s) => {
      const filtered = s.messages.filter((m) => !m._optimistic);
      const next = [...filtered];
      if (userMessage) next.push(userMessage);
      if (assistantMessage) next.push(assistantMessage);
      return {
        messages: next,
        taskState: taskState ?? s.taskState,
        unreadCount: s.isOpen ? 0 : s.unreadCount + 1,
      };
    }),
  setTaskState: (taskState) => set({ taskState }),
  setStreaming: (isStreaming, streamStatus = null, streamStatusMessage = '') =>
    set({ isStreaming, streamStatus, streamStatusMessage }),
  setError: (error) => set({ error: error || '' }),
  setLastNavigationNotice: (lastNavigationNotice) => set({ lastNavigationNotice }),
  resetConversation: () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('fp_copilot_session_id');
    }
    set({
      activeSessionId: null,
      messages: [],
      taskState: null,
      error: '',
      streamStatus: null,
      streamStatusMessage: '',
    });
  },
}));
