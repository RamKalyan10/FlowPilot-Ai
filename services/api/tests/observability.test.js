import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Writable } from 'node:stream';
import pino from 'pino';
import { createApp } from '../src/app.js';
import {
  apiRegistry,
  sanitizeRoutePath,
  httpRequestsTotal,
  registerPlatformStatsProvider,
  registerPresentUsersRedisProvider,
  registerDependencyHealthProvider,
  refreshDependencyHealth,
  setDependencyHealth,
  refreshPlatformUserCounts,
  recordPresentActiveUser,
  refreshPresentActiveUsers,
} from '../src/observability/metrics.js';

async function requestLocal(app, method, path, headers = {}, body = null) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // plain text (e.g. Prometheus exposition)
    }
    return { status: res.status, text, json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('metrics endpoint rejects unauthenticated scrapes when METRICS_AUTH_TOKEN is configured', async () => {
  const prevToken = process.env.METRICS_AUTH_TOKEN;
  process.env.METRICS_AUTH_TOKEN = 'super-secret-scrape-token';
  try {
    const app = createApp();
    const unauth = await requestLocal(app, 'GET', '/metrics');
    assert.equal(unauth.status, 401);

    const wrong = await requestLocal(app, 'GET', '/metrics', { Authorization: 'Bearer wrong' });
    assert.equal(wrong.status, 401);

    const ok = await requestLocal(app, 'GET', '/metrics', { Authorization: 'Bearer super-secret-scrape-token' });
    assert.equal(ok.status, 200);
    assert.match(ok.text, /flowpilot_api_uptime_seconds/);
  } finally {
    if (prevToken === undefined) delete process.env.METRICS_AUTH_TOKEN;
    else process.env.METRICS_AUTH_TOKEN = prevToken;
  }
});

test('metrics endpoint fails closed in production when METRICS_AUTH_TOKEN is unset', async () => {
  const prevToken = process.env.METRICS_AUTH_TOKEN;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.METRICS_AUTH_TOKEN;
  process.env.NODE_ENV = 'production';
  try {
    const app = createApp();
    const res = await requestLocal(app, 'GET', '/metrics');
    assert.equal(res.status, 503);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevToken !== undefined) process.env.METRICS_AUTH_TOKEN = prevToken;
  }
});

test('HTTP instrumentation records metrics, excludes /metrics, and prevents ID high cardinality', async () => {
  const prevToken = process.env.METRICS_AUTH_TOKEN;
  process.env.METRICS_AUTH_TOKEN = 'test-metrics-token';
  try {
    assert.equal(
      sanitizeRoutePath('/api/v1/workflows/123e4567-e89b-12d3-a456-426614174000/runs/507f1f77bcf86cd799439011'),
      '/api/v1/workflows/:id/runs/:id'
    );

    const app = createApp();
    // Hit an unauthenticated API endpoint -> 401 error metric & duration recorded
    await requestLocal(app, 'GET', '/api/v1/workflows/123e4567-e89b-12d3-a456-426614174000');

    const scrape = await requestLocal(app, 'GET', '/metrics', { 'X-Metrics-Token': 'test-metrics-token' });
    assert.equal(scrape.status, 200);
    assert.match(scrape.text, /flowpilot_http_requests_total/);
    assert.match(scrape.text, /flowpilot_http_request_duration_seconds_bucket/);
    assert.match(scrape.text, /route="\/api\/v1\/workflows\/:id"/);
    assert.doesNotMatch(scrape.text, /123e4567-e89b-12d3-a456-426614174000/);
    assert.doesNotMatch(scrape.text, /route="\/metrics"/);
  } finally {
    if (prevToken === undefined) delete process.env.METRICS_AUTH_TOKEN;
    else process.env.METRICS_AUTH_TOKEN = prevToken;
  }
});

test('POST /api/v1/telemetry/web accepts valid Web Vitals and rejects invalid payloads', async () => {
  const app = createApp();
  const valid = await requestLocal(app, 'POST', '/api/v1/telemetry/web', {}, {
    events: [
      { kind: 'web_vital', name: 'LCP', value: 1240, rating: 'good', route: '/workflows/123e4567-e89b-12d3-a456-426614174000' },
      { kind: 'api_failure', route: '/api/v1/runs', statusCode: 502 },
    ],
  });
  assert.equal(valid.status, 202);
  assert.equal(valid.json.accepted, true);
  assert.equal(valid.json.count, 2);

  const metricsText = await apiRegistry.metrics();
  assert.match(metricsText, /flowpilot_web_vitals_count\{.*metric="LCP",route="\/workflows\/:id",rating="good".*\} 1/);
  assert.match(metricsText, /flowpilot_frontend_api_failures_total\{.*route="\/api\/v1\/runs",status_class="5xx".*\} 1/);

  const invalid = await requestLocal(app, 'POST', '/api/v1/telemetry/web', {}, { events: [] });
  assert.equal(invalid.status, 400);
});

test('structured logger redacts tokens and secrets', () => {
  const chunks = [];
  const dest = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(chunk.toString('utf8'));
      cb();
    },
  });
  const testLogger = pino(
    {
      redact: { paths: ['token', 'password', 'secret', '*.apiKey'], censor: '[REDACTED]' },
    },
    dest
  );
  testLogger.info({ token: 'secret-jwt', password: 'pw', nested: { apiKey: 'sk-123456' } }, 'Auth test');
  const logged = chunks.join('');
  assert.doesNotMatch(logged, /secret-jwt/);
  assert.doesNotMatch(logged, /sk-123456/);
  assert.match(logged, /\[REDACTED\]/);
  assert.ok(httpRequestsTotal);
});

test('platform user and workspace count gauges refresh safely from provider', async () => {
  registerPlatformStatsProvider(async () => ({
    usersTotal: 14,
    activeUsers24h: 6,
    workspacesTotal: 11,
  }));
  await refreshPlatformUserCounts(true);
  const text = await apiRegistry.metrics();
  assert.match(text, /flowpilot_users_total\{.*\} 14/);
  assert.match(text, /flowpilot_active_users_24h\{.*\} 6/);
  assert.match(text, /flowpilot_workspaces_total\{.*\} 11/);
});

test('present active users tracks distinct anonymized users within a 15-minute sliding window', async () => {
  registerPresentUsersRedisProvider(null);
  const now = Date.now();
  recordPresentActiveUser('user-stale', now - 16 * 60 * 1000);
  recordPresentActiveUser('user-alpha', now - 6 * 60 * 1000);
  recordPresentActiveUser('user-alpha', now);
  recordPresentActiveUser('user-beta', now);

  const count = await refreshPresentActiveUsers(now);
  assert.equal(count, 2);

  const text = await apiRegistry.metrics();
  assert.match(text, /flowpilot_present_active_users\{.*\} 2/);
  assert.doesNotMatch(text, /user-alpha/);
  assert.doesNotMatch(text, /user-beta/);
});

test('distributed rate limiter enforces per-user identity limits independently and returns 429', async () => {
  const { createDistributedRateLimiter } = await import('../src/middleware/distributedRateLimit.js');
  const limiter = createDistributedRateLimiter({ prefix: 'unit_test', windowMs: 60000, max: 2 });

  const makeReq = (token) => ({
    headers: { 'x-session-token': token },
    ip: '10.0.0.1',
  });
  const makeRes = () => {
    const headers = {};
    let statusCode = 200;
    let body = null;
    return {
      headers,
      get statusCode() { return statusCode; },
      get body() { return body; },
      setHeader(k, v) { headers[k] = v; },
      status(code) { statusCode = code; return this; },
      json(payload) { body = payload; return this; },
    };
  };

  let nextCalls = 0;
  await limiter(makeReq('user-session-A'), makeRes(), () => { nextCalls += 1; });
  await limiter(makeReq('user-session-A'), makeRes(), () => { nextCalls += 1; });
  const blockedRes = makeRes();
  await limiter(makeReq('user-session-A'), blockedRes, () => { nextCalls += 1; });
  assert.equal(nextCalls, 2);
  assert.equal(blockedRes.statusCode, 429);

  // Separate user behind the exact same proxy IP (10.0.0.1) is NOT blocked
  const userBRes = makeRes();
  await limiter(makeReq('user-session-B'), userBRes, () => { nextCalls += 1; });
  assert.equal(nextCalls, 3);
  assert.equal(userBRes.statusCode, 200);
});

test('dependency health provider refreshes Redis, TiDB, and MongoDB gauges during metrics scrape', async () => {
  registerDependencyHealthProvider(async () => {
    setDependencyHealth('tidb', true);
    setDependencyHealth('mongodb', true);
    setDependencyHealth('redis', true);
  });
  await refreshDependencyHealth(true);
  const text = await apiRegistry.metrics();
  assert.match(text, /flowpilot_dependency_health\{.*dependency="redis".*\} 1/);
  assert.match(text, /flowpilot_dependency_health\{.*dependency="tidb".*\} 1/);
  assert.match(text, /flowpilot_dependency_health\{.*dependency="mongodb".*\} 1/);
});
