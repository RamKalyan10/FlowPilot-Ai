import { useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppStore } from '@/stores/useAppStore';
import { useCopilotStore } from '@/stores/useCopilotStore';
import { useCopilotContext } from './useCopilotContext';
import {
  listCopilotSessions,
  createCopilotSession,
  getCopilotSession,
  deleteCopilotSession,
  sendCopilotMessageStream,
  confirmCopilotAction,
  cancelCopilotAction,
  getCopilotPreferences,
  updateCopilotPreferences,
  clearCopilotMemory,
} from '@/services/copilotApi';
import { resolveNavigationAction } from '@/features/copilot/copilotRoutes';

export const DEFAULT_COPILOT_PREFERENCES = {
  voiceEnabled: true,
  autoSpeak: false,
  preferredVoice: '',
  speechRate: 1.0,
  language: 'en-IN',
  preferredMode: 'auto',
  verbosity: 'balanced',
  retentionDays: 90,
};

export function useCopilot({ speechSynthesis } = {}) {
  const workspaceId = useAppStore((s) => s.activeWorkspaceId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { context } = useCopilotContext();
  const abortRef = useRef(null);

  const {
    activeSessionId,
    mode,
    setActiveSessionId,
    setMessages,
    appendMessage,
    replaceOrAppendAssistantResult,
    setTaskState,
    setStreaming,
    setError,
    setLastNavigationNotice,
    resetConversation,
  } = useCopilotStore();

  const sessionsQuery = useQuery({
    queryKey: ['copilot-sessions', workspaceId],
    queryFn: listCopilotSessions,
    enabled: Boolean(workspaceId),
  });

  const preferencesQuery = useQuery({
    queryKey: ['copilot-preferences', workspaceId],
    queryFn: getCopilotPreferences,
    enabled: Boolean(workspaceId),
  });

  const applyNavigation = useCallback(
    (navAction) => {
      const targetPath = resolveNavigationAction(navAction);
      if (!targetPath) return false;
      navigate(targetPath);
      setLastNavigationNotice(navAction.reason || `Navigated to ${targetPath}`);
      return true;
    },
    [navigate, setLastNavigationNotice]
  );

  const loadSession = useCallback(
    async (sessionId) => {
      setError('');
      const res = await getCopilotSession(sessionId);
      setActiveSessionId(res.session.id);
      setMessages(res.messages || []);
      setTaskState(res.taskState || null);
      return res;
    },
    [setActiveSessionId, setError, setMessages, setTaskState]
  );

  const startNewSession = useCallback(async () => {
    setError('');
    resetConversation();
    if (!workspaceId) return null;
    const res = await createCopilotSession({ mode });
    setActiveSessionId(res.session.id);
    queryClient.invalidateQueries({ queryKey: ['copilot-sessions', workspaceId] });
    return res.session;
  }, [mode, queryClient, resetConversation, setActiveSessionId, setError, workspaceId]);

  const removeSession = useCallback(
    async (sessionId) => {
      await deleteCopilotSession(sessionId);
      if (sessionId === activeSessionId) {
        resetConversation();
      }
      queryClient.invalidateQueries({ queryKey: ['copilot-sessions', workspaceId] });
    },
    [activeSessionId, queryClient, resetConversation, workspaceId]
  );

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false, null, '');
  }, [setStreaming]);

  const sendMessage = useCallback(
    async (text, { inputMode = 'text' } = {}) => {
      const trimmed = String(text || '').trim();
      if (!trimmed) return null;
      if (!workspaceId) {
        setError('Select or create a workspace before using Copilot.');
        return null;
      }

      setError('');
      let sid = activeSessionId;
      if (!sid) {
        const created = await createCopilotSession({ mode });
        sid = created.session.id;
        setActiveSessionId(sid);
      }

      appendMessage({
        id: `tmp-${Date.now()}`,
        role: 'user',
        content: trimmed,
        inputMode,
        messageType: inputMode === 'voice' ? 'voice_transcript' : 'text',
        _optimistic: true,
        createdAt: new Date().toISOString(),
      });

      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true, 'understanding_request', 'Understanding your request...');

      try {
        const res = await sendCopilotMessageStream(
          sid,
          {
            message: trimmed,
            inputMode,
            mode,
            context,
          },
          {
            signal: controller.signal,
            onStatus: (evt) => {
              setStreaming(true, evt.status, evt.message || '');
            },
          }
        );

        replaceOrAppendAssistantResult({
          userMessage: res.userMessage,
          assistantMessage: res.assistantMessage,
          taskState: res.taskState,
        });

        queryClient.invalidateQueries({ queryKey: ['copilot-sessions', workspaceId] });
        if (res.savedWorkflow) {
          queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
          queryClient.invalidateQueries({ queryKey: ['dashboard-metrics', workspaceId] });
        }
        if (res.oauthRedirectUrl) {
          window.location.href = res.oauthRedirectUrl;
          return res;
        }
        if (res.navigationAction) {
          applyNavigation(res.navigationAction);
        }

        const prefs = preferencesQuery.data?.preferences;
        const replyText = res.assistantMessage?.content || '';
        if (
          speechSynthesis?.supported &&
          prefs?.voiceEnabled &&
          prefs?.autoSpeak &&
          replyText.length > 0 &&
          replyText.length <= 360
        ) {
          speechSynthesis.speak(replyText, res.assistantMessage?.id);
        }

        return res;
      } catch (err) {
        if (err.name === 'AbortError') {
          setError('Response generation stopped.');
        } else {
          setError(err.message || 'Failed to get Copilot response.');
        }
        return null;
      } finally {
        abortRef.current = null;
        setStreaming(false, null, '');
      }
    },
    [
      activeSessionId,
      appendMessage,
      applyNavigation,
      context,
      mode,
      preferencesQuery.data,
      queryClient,
      replaceOrAppendAssistantResult,
      setActiveSessionId,
      setError,
      setStreaming,
      speechSynthesis,
      workspaceId,
    ]
  );

  const confirmAction = useCallback(
    async (actionId) => {
      if (!activeSessionId) return null;
      setError('');
      const res = await confirmCopilotAction(activeSessionId, actionId);
      if (res.assistantMessage) {
        appendMessage(res.assistantMessage);
      }
      queryClient.invalidateQueries({ queryKey: ['workflows', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workflow'] });
      queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['approvals', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-metrics', workspaceId] });
      if (res.navigationAction) {
        applyNavigation(res.navigationAction);
      }
      return res;
    },
    [activeSessionId, appendMessage, applyNavigation, queryClient, setError, workspaceId]
  );

  const cancelAction = useCallback(
    async (actionId) => {
      if (!activeSessionId) return null;
      setError('');
      return cancelCopilotAction(activeSessionId, actionId);
    },
    [activeSessionId, setError]
  );

  const savePreferences = useCallback(
    async (prefs) => {
      const res = await updateCopilotPreferences(prefs);
      queryClient.invalidateQueries({ queryKey: ['copilot-preferences', workspaceId] });
      return res;
    },
    [queryClient, workspaceId]
  );

  const clearMemory = useCallback(async () => {
    await clearCopilotMemory();
    setTaskState(null);
  }, [setTaskState]);

  const sessions = useMemo(() => sessionsQuery.data?.sessions || [], [sessionsQuery.data]);
  const preferences = useMemo(
    () => preferencesQuery.data?.preferences || DEFAULT_COPILOT_PREFERENCES,
    [preferencesQuery.data]
  );

  return {
    sessions,
    preferences,
    context,
    applyNavigation,
    loadSession,
    startNewSession,
    removeSession,
    sendMessage,
    stopGeneration,
    confirmAction,
    cancelAction,
    savePreferences,
    clearMemory,
  };
}
