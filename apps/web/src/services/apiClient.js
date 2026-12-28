import { getFirebaseClientAuth, getStoredSessionToken, setStoredSessionToken, clearStoredSession } from '@/lib/firebase';
import { useAppStore } from '@/stores/useAppStore';
import { reportApiFailure } from '@/observability/telemetry';

const API_BASE = import.meta.env.DEV
  ? '/api/v1'
  : import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

async function doFetch(path, options, forceRefresh = false) {
  const auth = getFirebaseClientAuth();
  const token = auth?.currentUser ? await auth.currentUser.getIdToken(forceRefresh) : null;
  const sessionToken = getStoredSessionToken();
  const workspaceId = options.workspaceId || useAppStore.getState().activeWorkspaceId;

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(sessionToken ? { 'X-Session-Token': sessionToken } : {}),
    ...(workspaceId ? { 'X-Workspace-Id': workspaceId } : {}),
    ...(options.headers || {}),
  };

  return fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });
}

export async function createBackendOneDaySession(idToken) {
  const res = await fetch(`${API_BASE}/auth/session`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (data?.sessionToken) {
    setStoredSessionToken(data.sessionToken, data.expiresAt);
  }
  return data;
}

export async function logoutBackendSession() {
  const sessionToken = getStoredSessionToken();
  await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...(sessionToken ? { 'X-Session-Token': sessionToken } : {}),
    },
  }).catch(() => {});
  clearStoredSession();
}

export async function apiRequest(path, options = {}) {
  let res = await doFetch(path, options, false);
  if (res.status === 401) {
    res = await doFetch(path, options, true);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    reportApiFailure(path, res.status);
    const msg = data?.error?.message || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.code = data?.error?.code;
    err.details = data?.error?.details;
    err.status = res.status;
    throw err;
  }
  return data;
}
