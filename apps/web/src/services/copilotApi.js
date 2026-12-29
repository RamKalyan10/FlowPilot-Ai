import { apiRequest } from '@/services/apiClient';
import { getFirebaseClientAuth } from '@/lib/firebase';
import { useAppStore } from '@/stores/useAppStore';

const API_BASE = import.meta.env.DEV
  ? '/api/v1'
  : import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

export function listCopilotSessions() {
  return apiRequest('/copilot/sessions');
}

export function createCopilotSession(body = {}) {
  return apiRequest('/copilot/sessions', { method: 'POST', body });
}

export function getCopilotSession(sessionId) {
  return apiRequest(`/copilot/sessions/${sessionId}`);
}

export function deleteCopilotSession(sessionId) {
  return apiRequest(`/copilot/sessions/${sessionId}`, { method: 'DELETE' });
}

export function confirmCopilotAction(sessionId, actionId) {
  return apiRequest(`/copilot/sessions/${sessionId}/actions/${actionId}/confirm`, { method: 'POST' });
}

export function cancelCopilotAction(sessionId, actionId) {
  return apiRequest(`/copilot/sessions/${sessionId}/actions/${actionId}/cancel`, { method: 'POST' });
}

export function getCopilotPreferences() {
  return apiRequest('/copilot/preferences');
}

export function updateCopilotPreferences(prefs) {
  return apiRequest('/copilot/preferences', { method: 'PATCH', body: prefs });
}

export function clearCopilotMemory() {
  return apiRequest('/copilot/memory', { method: 'DELETE' });
}

export function transcribeCopilotAudio({ audioBase64, mimeType, language }) {
  return apiRequest('/copilot/transcribe', {
    method: 'POST',
    body: { audioBase64, mimeType, language },
  });
}

/**
 * Sends a Copilot message using SSE streaming over fetch (with JSON fallback).
 */
export async function sendCopilotMessageStream(
  sessionId,
  payload,
  { onStatus = () => {}, signal } = {}
) {
  const auth = getFirebaseClientAuth();
  const token = auth?.currentUser ? await auth.currentUser.getIdToken(false) : null;
  const workspaceId = useAppStore.getState().activeWorkspaceId;

  const res = await fetch(`${API_BASE}/copilot/sessions/${sessionId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Copilot request failed (${res.status})`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream') || !res.body) {
    return res.json();
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx;
    while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);

      let eventType = 'message';
      let dataStr = '';
      for (const line of rawEvent.split('\n')) {
        if (line.startsWith('event:')) eventType = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;

      const parsed = JSON.parse(dataStr);
      if (eventType === 'status') {
        onStatus(parsed);
      } else if (eventType === 'result') {
        finalResult = parsed;
      } else if (eventType === 'error') {
        throw new Error(parsed?.error?.message || 'Copilot streaming error');
      }
    }
  }

  if (!finalResult) {
    throw new Error('Copilot stream ended before delivering a response.');
  }
  return finalResult;
}
