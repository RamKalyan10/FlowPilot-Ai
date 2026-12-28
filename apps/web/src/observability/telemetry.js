import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

const API_BASE = import.meta.env.DEV
  ? '/api/v1'
  : import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_ID_RE = /^[0-9a-f]{16,}$/i;
const NUM_ID_RE = /^\d+$/;

export function sanitizeTelemetryRoute(raw = '/') {
  const pathOnly = String(raw || '/').split('?')[0].split('#')[0] || '/';
  return (
    pathOnly
      .split('/')
      .map((seg) => {
        if (!seg) return seg;
        if (UUID_RE.test(seg) || HEX_ID_RE.test(seg) || NUM_ID_RE.test(seg)) return ':id';
        return seg;
      })
      .join('/') || '/'
  );
}

export function sanitizeTelemetryMessage(raw = '') {
  return String(raw || '')
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]')
    .replace(/(token=|key=|api_key=|secret=|password=)[^\s&]+/gi, '$1[REDACTED]')
    .slice(0, 200);
}

const queue = [];
let flushTimer = null;
let initialized = false;

export function isTelemetryEnabled() {
  if (typeof window === 'undefined') return false;
  if (import.meta.env.MODE === 'test' && !window.__FLOWPILOT_FORCE_TELEMETRY__) return false;
  return import.meta.env.VITE_TELEMETRY_ENABLED !== 'false';
}

export function flushTelemetry() {
  if (queue.length === 0 || typeof window === 'undefined') return;
  const batch = queue.splice(0, 25);
  const payload = JSON.stringify({ events: batch });
  const endpoint = `${API_BASE}/telemetry/web`;

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && document.visibilityState === 'hidden') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon(endpoint, blob);
      return;
    }
    if (typeof fetch === 'function') {
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        credentials: 'include',
      }).catch(() => {});
    }
  } catch {
    // Never break UI because of telemetry transport failures
  }
}

function enqueue(event) {
  if (!isTelemetryEnabled()) return;
  if (queue.length >= 50) queue.shift();
  queue.push({
    ...event,
    route: sanitizeTelemetryRoute(event.route || (typeof window !== 'undefined' ? window.location.pathname : '/')),
    appVersion: APP_VERSION,
  });
  if (queue.length >= 10) {
    flushTelemetry();
    return;
  }
  if (!flushTimer && typeof window !== 'undefined') {
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      flushTelemetry();
    }, 3000);
  }
}

export function reportFrontendError(kind, err) {
  const msg = sanitizeTelemetryMessage(err?.message || String(err || 'Unknown client error'));
  enqueue({
    kind: kind === 'unhandled_rejection' ? 'unhandled_rejection' : 'js_error',
    message: msg,
  });
}

export function reportApiFailure(path, statusCode) {
  if (String(path).includes('/telemetry/')) return;
  enqueue({
    kind: 'api_failure',
    route: sanitizeTelemetryRoute(path),
    statusCode: Number(statusCode) || 500,
  });
}

export function initFrontendTelemetry() {
  if (initialized || !isTelemetryEnabled()) return;
  initialized = true;

  const handleVital = (metric) => {
    enqueue({
      kind: 'web_vital',
      name: metric.name,
      value: Math.round(metric.name === 'CLS' ? metric.value * 1000 : metric.value) / (metric.name === 'CLS' ? 1000 : 1),
      rating: metric.rating || 'unknown',
    });
  };

  onLCP(handleVital);
  onINP(handleVital);
  onCLS(handleVital);
  onFCP(handleVital);
  onTTFB(handleVital);

  window.addEventListener('error', (event) => {
    reportFrontendError('js_error', event.error || { message: event.message });
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportFrontendError('unhandled_rejection', event.reason);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushTelemetry();
  });
}
