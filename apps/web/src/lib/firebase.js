import { initializeApp, getApps } from 'firebase/app';
import { getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth';

export const ONE_DAY_SESSION_MS = 24 * 60 * 60 * 1000;
const SESSION_EXPIRY_KEY = 'fp_session_expires_at';
const SESSION_TOKEN_KEY = 'fp_session_token';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.authDomain
);

let authInstance = null;

export function getFirebaseClientAuth() {
  if (!isFirebaseConfigured) return null;
  if (!authInstance) {
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
    setPersistence(authInstance, browserLocalPersistence).catch(() => {});
  }
  return authInstance;
}

export function markOneDaySessionStarted(forceReset = false) {
  if (typeof window === 'undefined') return;
  const existing = Number(window.localStorage.getItem(SESSION_EXPIRY_KEY) || 0);
  if (forceReset || !existing || Date.now() >= existing) {
    window.localStorage.setItem(SESSION_EXPIRY_KEY, String(Date.now() + ONE_DAY_SESSION_MS));
  }
}

export function isOneDaySessionExpired() {
  if (typeof window === 'undefined') return false;
  const exp = Number(window.localStorage.getItem(SESSION_EXPIRY_KEY) || 0);
  return Boolean(exp && Date.now() > exp);
}

export function getStoredSessionToken() {
  if (typeof window === 'undefined') return null;
  if (isOneDaySessionExpired()) {
    clearStoredSession();
    return null;
  }
  return window.localStorage.getItem(SESSION_TOKEN_KEY) || null;
}

export function setStoredSessionToken(token, expiresAtIso = null) {
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem(SESSION_TOKEN_KEY, token);
  if (expiresAtIso) {
    const ts = new Date(expiresAtIso).getTime();
    if (!Number.isNaN(ts)) window.localStorage.setItem(SESSION_EXPIRY_KEY, String(ts));
  } else {
    markOneDaySessionStarted(false);
  }
}

export function clearStoredSession() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_EXPIRY_KEY);
  window.localStorage.removeItem(SESSION_TOKEN_KEY);
  window.localStorage.removeItem('fp_workspace_id');
}
