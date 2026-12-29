import { config } from '../config/env.js';
import { logger } from '../observability/logger.js';

let lastWakeAttemptAt = 0;
let inFlightWake = null;

/**
 * Fires a debounced, non-blocking GET /health ping to the worker service so
 * suspended Web Services (such as Render free tier) wake promptly when work is queued.
 */
export async function triggerWorkerWake({
  reason = 'queued_work',
  workerUrl,
  fetchImpl = globalThis.fetch,
  nowFn = Date.now,
  debounceMs = 30000,
} = {}) {
  const isCustomTestCall = Boolean(workerUrl) || fetchImpl !== globalThis.fetch;
  if (!isCustomTestCall && (config.nodeEnv === 'test' || process.env.NODE_TEST_CONTEXT)) {
    return { skipped: true, reason: 'test_env' };
  }

  const baseUrl = String(workerUrl ?? config.workerUrl ?? '').trim().replace(/\/$/, '');
  if (!baseUrl || typeof fetchImpl !== 'function') {
    return { skipped: true, reason: 'missing_target' };
  }

  const now = nowFn();
  if (inFlightWake) {
    return inFlightWake;
  }
  if (now - lastWakeAttemptAt < debounceMs) {
    return { skipped: true, reason: 'debounced' };
  }

  lastWakeAttemptAt = now;
  inFlightWake = (async () => {
    try {
      const res = await fetchImpl(`${baseUrl}/health`, {
        method: 'GET',
        signal: AbortSignal.timeout(45000),
      });
      logger.debug({ status: res.status, reason }, 'Worker wake ping completed');
      return { skipped: false, ok: res.ok, status: res.status };
    } catch (err) {
      logger.debug({ err: err.message, reason }, 'Worker wake ping failed');
      return { skipped: false, ok: false, error: err.message };
    } finally {
      inFlightWake = null;
    }
  })();

  return inFlightWake;
}

export function resetWorkerWakeStateForTest() {
  lastWakeAttemptAt = 0;
  inFlightWake = null;
}
