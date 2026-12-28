import crypto from 'node:crypto';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import {
  integrationRequestsTotal,
  integrationDurationSeconds,
  integrationErrorsTotal,
  nodeRetriesTotal,
  nodeTimeoutsTotal,
} from '../../observability/metrics.js';

/**
 * Shared HTTP request wrapper with timeout, structured error classification,
 * safe retry handling on 429/5xx only when idempotent, and Prometheus metrics.
 */
export async function providerFetch(
  url,
  options = {},
  { provider = 'provider', operation = 'api_call', supportsRetry = true, maxRetries = 2, timeoutMs = 15000, rawText = false } = {}
) {
  const startNs = process.hrtime.bigint();
  let attempt = 0;
  let lastErr;

  const recordOutcome = (result, errorType = null) => {
    integrationRequestsTotal.inc({ provider, operation, result });
    integrationDurationSeconds.observe({ provider, operation }, Number(process.hrtime.bigint() - startNs) / 1e9);
    if (errorType) {
      integrationErrorsTotal.inc({ provider, error_type: errorType });
    }
  };

  while (attempt <= (supportsRetry ? maxRetries : 0)) {
    attempt += 1;
    try {
      const res = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status === 429 && supportsRetry && attempt <= maxRetries) {
        nodeRetriesTotal.inc({ provider, node_type: operation });
        const retryAfterSec = Number(res.headers.get('retry-after') || 1);
        const delayMs = Math.min(Math.max(retryAfterSec * 1000, 300), 5000);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }

      if (res.status >= 500 && supportsRetry && attempt <= maxRetries) {
        nodeRetriesTotal.inc({ provider, node_type: operation });
        await new Promise((r) => setTimeout(r, 300 * attempt));
        continue;
      }

      if (rawText) {
        const text = await res.text();
        if (!res.ok) {
          recordOutcome('error', res.status === 429 ? 'rate_limit' : res.status >= 500 ? 'http_5xx' : 'http_4xx');
          throw new AppError(
            ERROR_CODES.EXTERNAL_API_ERROR,
            `${provider} API error (${res.status}): ${text.slice(0, 300)}`,
            res.status >= 400 && res.status < 500 ? res.status : 502
          );
        }
        recordOutcome('success');
        return text;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          data?.error?.message ||
          data?.error_description ||
          data?.message ||
          data?.description ||
          (Array.isArray(data?.errors) ? data.errors[0]?.message : '') ||
          `${provider} HTTP ${res.status}`;
        const isAuth = res.status === 401 || res.status === 403;
        const code = isAuth ? ERROR_CODES.INTEGRATION_AUTH_ERROR : ERROR_CODES.EXTERNAL_API_ERROR;
        const errType = isAuth ? 'auth_error' : res.status === 429 ? 'rate_limit' : res.status >= 500 ? 'http_5xx' : 'http_4xx';
        recordOutcome('error', errType);
        throw new AppError(code, `${provider}: ${msg}`, res.status >= 400 && res.status < 500 ? res.status : 502);
      }
      recordOutcome('success');
      return data;
    } catch (err) {
      lastErr = err;
      if (err instanceof AppError) throw err;
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('timeout');
      if (isTimeout) {
        nodeTimeoutsTotal.inc({ provider, node_type: operation });
      }
      if (!supportsRetry || attempt > maxRetries) {
        recordOutcome('error', isTimeout ? 'timeout' : 'network_error');
        throw new AppError(ERROR_CODES.EXTERNAL_API_ERROR, `${provider} request failed: ${err.message}`, 502);
      }
      nodeRetriesTotal.inc({ provider, node_type: operation });
      await new Promise((r) => setTimeout(r, 250 * attempt));
    }
  }

  recordOutcome('error', 'retry_exhausted');
  throw lastErr || new AppError(ERROR_CODES.EXTERNAL_API_ERROR, `${provider} request failed`, 502);
}

/**
 * Mints a short-lived GCP OAuth2 Bearer token from a Service Account JSON credential.
 */
export async function mintGcpAccessToken(serviceAccountJson, scope) {
  const sa =
    typeof serviceAccountJson === 'string' ? JSON.parse(serviceAccountJson) : serviceAccountJson;
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(unsigned);
  const signature = sign.sign(sa.private_key, 'base64url');

  const data = await providerFetch(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
    },
    { provider: 'GCP Auth', supportsRetry: true }
  );
  if (!data.access_token) {
    throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, 'Failed to mint GCP access token', 401);
  }
  return data.access_token;
}

export function assertWritePermission(integration, provider, action) {
  if (integration?.access_mode === 'disabled') {
    throw new AppError(ERROR_CODES.FORBIDDEN, `Integration "${provider}" is disabled`, 403);
  }
  let perms = null;
  if (integration?.allowed_permissions_json) {
    try {
      const parsed = JSON.parse(integration.allowed_permissions_json);
      if (Array.isArray(parsed)) perms = parsed;
    } catch {
      perms = null;
    }
  }
  if (Array.isArray(perms)) {
    const hasWrite = perms.some((p) => p.includes('write') || p.includes('delete') || p.includes('trigger') || p.includes('send'));
    if (!hasWrite) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        `Integration "${provider}" does not have write permission enabled for "${action}"`,
        403
      );
    }
    return;
  }
  if (integration?.access_mode === 'read_only') {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      `Integration "${provider}" is in Read-Only mode; "${action}" requires Read & Write permission`,
      403
    );
  }
}
