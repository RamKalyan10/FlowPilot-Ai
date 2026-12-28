import crypto from 'node:crypto';
import promClient from 'prom-client';
import { config } from '../config/env.js';

export const apiRegistry = new promClient.Registry();

apiRegistry.setDefaultLabels({
  service: 'flowpilot-api',
  environment: config.nodeEnv || 'development',
});

if (config.nodeEnv !== 'test') {
  promClient.collectDefaultMetrics({
    register: apiRegistry,
    prefix: 'flowpilot_process_',
    eventLoopMonitoringPrecision: 20,
  });
}

const SLOW_THRESHOLD_MS = Number(process.env.SLOW_HTTP_THRESHOLD_MS || 1000);

export const httpRequestsTotal = new promClient.Counter({
  name: 'flowpilot_http_requests_total',
  help: 'Total number of HTTP requests handled by FlowPilot API',
  labelNames: ['method', 'route', 'status_class', 'status'],
  registers: [apiRegistry],
});

export const httpRequestsInFlight = new promClient.Gauge({
  name: 'flowpilot_http_requests_in_flight',
  help: 'Number of HTTP requests currently in progress',
  registers: [apiRegistry],
});

export const httpErrorsTotal = new promClient.Counter({
  name: 'flowpilot_http_errors_total',
  help: 'Total HTTP 4xx and 5xx responses returned by FlowPilot API',
  labelNames: ['method', 'route', 'status_class'],
  registers: [apiRegistry],
});

export const httpSlowRequestsTotal = new promClient.Counter({
  name: 'flowpilot_http_slow_requests_total',
  help: 'Total HTTP requests exceeding slow endpoint threshold',
  labelNames: ['method', 'route'],
  registers: [apiRegistry],
});

export const httpRequestDuration = new promClient.Histogram({
  name: 'flowpilot_http_request_duration_seconds',
  help: 'HTTP request latency distribution in seconds',
  labelNames: ['method', 'route', 'status_class'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [apiRegistry],
});

export const apiUptimeGauge = new promClient.Gauge({
  name: 'flowpilot_api_uptime_seconds',
  help: 'FlowPilot API process uptime in seconds',
  registers: [apiRegistry],
});

export const registeredUsersTotalGauge = new promClient.Gauge({
  name: 'flowpilot_users_total',
  help: 'Total registered users in FlowPilot',
  registers: [apiRegistry],
});

export const activeUsers24hGauge = new promClient.Gauge({
  name: 'flowpilot_active_users_24h',
  help: 'Users active within the last 24 hours',
  registers: [apiRegistry],
});

export const presentActiveUsersGauge = new promClient.Gauge({
  name: 'flowpilot_present_active_users',
  help: 'Distinct authenticated users active in the last 15 minutes',
  registers: [apiRegistry],
});

export const activeSessionUsersGauge = new promClient.Gauge({
  name: 'flowpilot_active_session_users',
  help: 'Distinct users holding live non-expired backend sessions in Redis',
  registers: [apiRegistry],
});

export const workspacesTotalGauge = new promClient.Gauge({
  name: 'flowpilot_workspaces_total',
  help: 'Total active workspaces in FlowPilot',
  registers: [apiRegistry],
});

const PRESENT_USER_WINDOW_MS = 15 * 60 * 1000;
const presentUsersMap = new Map();
let presentUsersRedisProvider = null;
let platformStatsProvider = null;
let lastStatsFetchMs = 0;
let lastDbRecent15mCount = 0;
let dependencyHealthProvider = null;
let lastDepFetchMs = 0;

export function registerPresentUsersRedisProvider(fn) {
  presentUsersRedisProvider = fn;
}

export function pruneAndGetMemoryPresentUsers(now = Date.now()) {
  const cutoff = now - PRESENT_USER_WINDOW_MS;
  for (const [k, ts] of presentUsersMap.entries()) {
    if (ts < cutoff) presentUsersMap.delete(k);
  }
  return presentUsersMap.size;
}

export function recordPresentActiveUser(userId, now = Date.now()) {
  if (!userId) return;
  const anonKey = crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 24);
  presentUsersMap.set(anonKey, now);
  const baseCount = Math.max(pruneAndGetMemoryPresentUsers(now), lastDbRecent15mCount);
  presentActiveUsersGauge.set(baseCount);

  if (presentUsersRedisProvider) {
    try {
      const redis = presentUsersRedisProvider();
      if (redis && redis.status === 'ready') {
        redis
          .pipeline()
          .zadd('flowpilot:metrics:present_users', now, anonKey)
          .zremrangebyscore('flowpilot:metrics:present_users', '-inf', now - PRESENT_USER_WINDOW_MS)
          .expire('flowpilot:metrics:present_users', 1800)
          .exec()
          .catch(() => {});
      }
    } catch {
      // ignore Redis telemetry failures
    }
  }
}

export async function refreshPresentActiveUsers(now = Date.now()) {
  let count = Math.max(pruneAndGetMemoryPresentUsers(now), lastDbRecent15mCount);
  if (presentUsersRedisProvider) {
    try {
      const redis = presentUsersRedisProvider();
      if (redis && redis.status === 'ready') {
        const cutoff = now - PRESENT_USER_WINDOW_MS;
        await redis.zremrangebyscore('flowpilot:metrics:present_users', '-inf', cutoff);
        const redisCount = await redis.zcard('flowpilot:metrics:present_users');
        if (typeof redisCount === 'number' && redisCount > count) {
          count = redisCount;
        }

        // Count distinct users with live non-expired auth:session:* keys in Redis
        if (typeof redis.scan === 'function') {
          let cursor = '0';
          const sessionKeys = [];
          do {
            const [nextCursor, batch] = await redis.scan(cursor, 'MATCH', 'auth:session:*', 'COUNT', 200);
            cursor = nextCursor;
            if (Array.isArray(batch)) sessionKeys.push(...batch);
          } while (cursor !== '0' && sessionKeys.length < 2000);

          if (sessionKeys.length > 0 && typeof redis.mget === 'function') {
            const values = await redis.mget(...sessionKeys);
            const liveUserIds = new Set();
            for (const raw of values) {
              if (!raw) continue;
              try {
                const parsed = JSON.parse(raw);
                if (parsed?.userId && (!parsed.expiresAt || Number(parsed.expiresAt) > now)) {
                  liveUserIds.add(String(parsed.userId));
                }
              } catch {
                // ignore malformed session entry
              }
            }
            activeSessionUsersGauge.set(liveUserIds.size);
          } else {
            activeSessionUsersGauge.set(0);
          }
        }
      }
    } catch {
      // fall back to in-memory/DB count
    }
  }
  presentActiveUsersGauge.set(count);
  return count;
}

export function registerPlatformStatsProvider(fn) {
  platformStatsProvider = fn;
}

export async function refreshPlatformUserCounts(force = false) {
  if (!platformStatsProvider) return;
  const now = Date.now();
  if (!force && now - lastStatsFetchMs < 30000) return;
  lastStatsFetchMs = now;
  try {
    const stats = await platformStatsProvider();
    if (stats && typeof stats.usersTotal === 'number') registeredUsersTotalGauge.set(stats.usersTotal);
    if (stats && typeof stats.activeUsers24h === 'number') activeUsers24hGauge.set(stats.activeUsers24h);
    if (stats && typeof stats.workspacesTotal === 'number') workspacesTotalGauge.set(stats.workspacesTotal);
    if (stats && typeof stats.recentUsers15m === 'number') {
      lastDbRecent15mCount = stats.recentUsers15m;
    }
  } catch {
    // Non-fatal: keep previous cached metric value if database is briefly unreachable
  }
}

export function registerDependencyHealthProvider(fn) {
  dependencyHealthProvider = fn;
}

export async function refreshDependencyHealth(force = false) {
  if (!dependencyHealthProvider) return;
  const now = Date.now();
  if (!force && now - lastDepFetchMs < 30000) return;
  lastDepFetchMs = now;
  try {
    await dependencyHealthProvider();
  } catch {
    // Non-fatal: dependency health provider handles per-dependency gauges
  }
}

export const dependencyHealthGauge = new promClient.Gauge({
  name: 'flowpilot_dependency_health',
  help: 'Health of backend dependencies (1 = healthy, 0 = unhealthy)',
  labelNames: ['dependency'],
  registers: [apiRegistry],
});

export const workflowCreationsTotal = new promClient.Counter({
  name: 'flowpilot_workflow_creations_total',
  help: 'Workflow definitions created via API',
  labelNames: ['status'],
  registers: [apiRegistry],
});

export const workflowExecutionRequestsTotal = new promClient.Counter({
  name: 'flowpilot_workflow_execution_requests_total',
  help: 'Workflow execution requests submitted via API',
  labelNames: ['mode', 'trigger_type'],
  registers: [apiRegistry],
});

export const integrationOperationsTotal = new promClient.Counter({
  name: 'flowpilot_integration_operations_total',
  help: 'Integration management operations (connect, callback, test, disconnect)',
  labelNames: ['provider', 'operation', 'result'],
  registers: [apiRegistry],
});

export const integrationDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_integration_duration_seconds',
  help: 'Integration API check and OAuth operation duration in seconds',
  labelNames: ['provider', 'operation'],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [apiRegistry],
});

export const integrationErrorsTotal = new promClient.Counter({
  name: 'flowpilot_integration_errors_total',
  help: 'Integration errors categorized by provider and error_type',
  labelNames: ['provider', 'error_type'],
  registers: [apiRegistry],
});

export const webVitalsHistogram = new promClient.Histogram({
  name: 'flowpilot_web_vitals',
  help: 'Real user Web Vitals reported by FlowPilot web client (LCP/INP/FCP/TTFB in ms, CLS scalar)',
  labelNames: ['metric', 'route', 'rating'],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 50, 100, 300, 800, 1800, 4000],
  registers: [apiRegistry],
});

export const frontendErrorsTotal = new promClient.Counter({
  name: 'flowpilot_frontend_errors_total',
  help: 'Client-side JavaScript errors and unhandled rejections',
  labelNames: ['type', 'route'],
  registers: [apiRegistry],
});

export const frontendApiFailuresTotal = new promClient.Counter({
  name: 'flowpilot_frontend_api_failures_total',
  help: 'API failures observed from browser client',
  labelNames: ['route', 'status_class'],
  registers: [apiRegistry],
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_ID_RE = /^[0-9a-f]{16,}$/i;
const NUM_ID_RE = /^\d+$/;

export function sanitizeRoutePath(rawPath = '/') {
  const clean = String(rawPath).split('?')[0] || '/';
  const segments = clean.split('/').map((seg) => {
    if (!seg) return seg;
    if (UUID_RE.test(seg) || HEX_ID_RE.test(seg) || NUM_ID_RE.test(seg)) return ':id';
    return seg;
  });
  return segments.join('/') || '/';
}

export function normalizeRoute(req) {
  if (req.route?.path) {
    const base = req.baseUrl || '';
    const routePath = typeof req.route.path === 'string' ? req.route.path : '';
    return `${base}${routePath}` || '/';
  }
  return sanitizeRoutePath(req.originalUrl || req.path || '/');
}

export function statusClass(code) {
  if (code >= 500) return '5xx';
  if (code >= 400) return '4xx';
  if (code >= 300) return '3xx';
  if (code >= 200) return '2xx';
  return '1xx';
}

export function httpMetricsMiddleware(req, res, next) {
  if (req.path === '/metrics') {
    return next();
  }
  httpRequestsInFlight.inc();
  const startNs = process.hrtime.bigint();
  res.on('finish', () => {
    httpRequestsInFlight.dec();
    const durationSec = Number(process.hrtime.bigint() - startNs) / 1e9;
    const route = normalizeRoute(req);
    const method = req.method || 'GET';
    const cls = statusClass(res.statusCode);
    const status = String(res.statusCode);

    httpRequestsTotal.inc({ method, route, status_class: cls, status });
    httpRequestDuration.observe({ method, route, status_class: cls }, durationSec);
    if (res.statusCode >= 400) {
      httpErrorsTotal.inc({ method, route, status_class: cls });
    }
    if (durationSec * 1000 >= SLOW_THRESHOLD_MS) {
      httpSlowRequestsTotal.inc({ method, route });
    }
  });
  next();
}

export function getExpectedMetricsToken() {
  return process.env.METRICS_AUTH_TOKEN || '';
}

function isLoopbackIp(ip = '') {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function metricsAuthMiddleware(req, res, next) {
  const expected = getExpectedMetricsToken();
  const isProd = (process.env.NODE_ENV || config.nodeEnv) === 'production';

  if (!expected) {
    if (isProd) {
      return res.status(503).json({ error: { code: 'METRICS_DISABLED', message: 'METRICS_AUTH_TOKEN is required in production' } });
    }
    const clientIp = req.ip || req.socket?.remoteAddress || '';
    if (isLoopbackIp(clientIp)) {
      return next();
    }
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Metrics authentication required' } });
  }

  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = bearerToken || String(req.headers['x-metrics-token'] || '');

  if (
    !provided ||
    provided.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  ) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid metrics token' } });
  }
  return next();
}

export async function renderMetricsResponse(_req, res) {
  apiUptimeGauge.set(process.uptime());
  await refreshDependencyHealth();
  await refreshPlatformUserCounts();
  await refreshPresentActiveUsers();
  res.setHeader('Content-Type', apiRegistry.contentType);
  res.end(await apiRegistry.metrics());
}

export function setDependencyHealth(dependency, ok) {
  dependencyHealthGauge.set({ dependency }, ok ? 1 : 0);
}
