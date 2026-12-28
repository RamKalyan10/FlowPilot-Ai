import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  sanitizeTelemetryRoute,
  sanitizeTelemetryMessage,
  reportApiFailure,
  reportFrontendError,
  flushTelemetry,
} from '@/observability/telemetry';

describe('Frontend Web Vitals & Error Telemetry', () => {
  beforeEach(() => {
    window.__FLOWPILOT_FORCE_TELEMETRY__ = true;
  });

  afterEach(() => {
    delete window.__FLOWPILOT_FORCE_TELEMETRY__;
    vi.restoreAllMocks();
  });

  it('normalizes routes by stripping UUIDs, hex IDs, query params, and hashes', () => {
    expect(sanitizeTelemetryRoute('/editor/123e4567-e89b-12d3-a456-426614174000?tab=logs#top')).toBe('/editor/:id');
    expect(sanitizeTelemetryRoute('/executions/507f1f77bcf86cd799439011')).toBe('/executions/:id');
    expect(sanitizeTelemetryRoute('/integrations')).toBe('/integrations');
  });

  it('redacts sensitive tokens and secrets from error messages', () => {
    const raw = 'Fetch failed Bearer secretJwt123 with token=my_tok&api_key=abc';
    const scrubbed = sanitizeTelemetryMessage(raw);
    expect(scrubbed).not.toContain('secretJwt123');
    expect(scrubbed).not.toContain('my_tok');
    expect(scrubbed).not.toContain('abc');
    expect(scrubbed).toContain('[REDACTED]');
  });

  it('queues API failures and JS errors and flushes safely without leaking sensitive data', () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchSpy);

    reportApiFailure('/api/v1/workflows/123e4567-e89b-12d3-a456-426614174000/execute', 502);
    reportFrontendError('js_error', new Error('Render crashed Bearer tok_123'));
    flushTelemetry();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, reqInit] = fetchSpy.mock.calls[0];
    const body = JSON.parse(reqInit.body);
    expect(body.events).toHaveLength(2);
    expect(body.events[0].route).toBe('/api/v1/workflows/:id/execute');
    expect(body.events[1].message).not.toContain('tok_123');
  });
});
