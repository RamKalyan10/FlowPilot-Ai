import http from 'node:http';
import crypto from 'node:crypto';
import promClient from 'prom-client';

export const workerRegistry = new promClient.Registry();

workerRegistry.setDefaultLabels({
  service: 'flowpilot-worker',
  environment: process.env.NODE_ENV || 'development',
});

if (process.env.NODE_ENV !== 'test') {
  promClient.collectDefaultMetrics({
    register: workerRegistry,
    prefix: 'flowpilot_process_',
    eventLoopMonitoringPrecision: 20,
  });
}

// --- Queue Metrics ---
export const queueJobsWaitingGauge = new promClient.Gauge({
  name: 'flowpilot_queue_jobs_waiting',
  help: 'Number of waiting jobs in BullMQ queue',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobsActiveGauge = new promClient.Gauge({
  name: 'flowpilot_queue_jobs_active',
  help: 'Number of active jobs in BullMQ queue',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobsDelayedGauge = new promClient.Gauge({
  name: 'flowpilot_queue_jobs_delayed',
  help: 'Number of delayed jobs in BullMQ queue',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobsCompletedTotal = new promClient.Counter({
  name: 'flowpilot_queue_jobs_completed_total',
  help: 'Total completed BullMQ jobs',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobsFailedTotal = new promClient.Counter({
  name: 'flowpilot_queue_jobs_failed_total',
  help: 'Total failed BullMQ jobs',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobsRetriedTotal = new promClient.Counter({
  name: 'flowpilot_queue_jobs_retried_total',
  help: 'Total retried BullMQ jobs',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobsStalledTotal = new promClient.Counter({
  name: 'flowpilot_queue_jobs_stalled_total',
  help: 'Total stalled BullMQ jobs',
  labelNames: ['queue'],
  registers: [workerRegistry],
});

export const queueJobDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_queue_job_duration_seconds',
  help: 'Duration of BullMQ job processing in seconds',
  labelNames: ['queue', 'status'],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 30, 60, 180],
  registers: [workerRegistry],
});

// --- Workflow & Node Execution Metrics ---
export const workflowRunsTotal = new promClient.Counter({
  name: 'flowpilot_workflow_runs_total',
  help: 'Total workflow runs by terminal or wait status and execution mode',
  labelNames: ['status', 'mode'],
  registers: [workerRegistry],
});

export const workflowRunsActiveGauge = new promClient.Gauge({
  name: 'flowpilot_workflow_runs_active',
  help: 'Currently running workflow executions in worker',
  registers: [workerRegistry],
});

export const workflowDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_workflow_duration_seconds',
  help: 'Workflow run execution duration in seconds',
  labelNames: ['status'],
  buckets: [0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300],
  registers: [workerRegistry],
});

export const workflowFailureCategoryTotal = new promClient.Counter({
  name: 'flowpilot_workflow_failure_categories_total',
  help: 'Workflow failure counts categorized by error code',
  labelNames: ['error_code'],
  registers: [workerRegistry],
});

export const nodeExecutionsTotal = new promClient.Counter({
  name: 'flowpilot_node_executions_total',
  help: 'Total workflow node executions',
  labelNames: ['node_type', 'provider', 'status'],
  registers: [workerRegistry],
});

export const nodeDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_node_duration_seconds',
  help: 'Duration of individual node executions in seconds',
  labelNames: ['node_type', 'provider', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 30],
  registers: [workerRegistry],
});

export const nodeRetriesTotal = new promClient.Counter({
  name: 'flowpilot_node_retries_total',
  help: 'Total node/provider request retries performed',
  labelNames: ['provider', 'node_type'],
  registers: [workerRegistry],
});

export const nodeTimeoutsTotal = new promClient.Counter({
  name: 'flowpilot_node_timeouts_total',
  help: 'Total node/provider execution timeouts',
  labelNames: ['provider', 'node_type'],
  registers: [workerRegistry],
});

export const httpNodeFailuresTotal = new promClient.Counter({
  name: 'flowpilot_http_node_failures_total',
  help: 'Failures inside http.request workflow nodes',
  labelNames: ['error_type'],
  registers: [workerRegistry],
});

// --- Integration & Browser Automation Metrics ---
export const integrationRequestsTotal = new promClient.Counter({
  name: 'flowpilot_integration_requests_total',
  help: 'Worker integration API calls executed across providers',
  labelNames: ['provider', 'operation', 'result'],
  registers: [workerRegistry],
});

export const integrationDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_integration_duration_seconds',
  help: 'Integration execution latency in seconds',
  labelNames: ['provider', 'operation'],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 20],
  registers: [workerRegistry],
});

export const integrationErrorsTotal = new promClient.Counter({
  name: 'flowpilot_integration_errors_total',
  help: 'Worker integration errors by classification',
  labelNames: ['provider', 'error_type'],
  registers: [workerRegistry],
});

export const playwrightDurationSeconds = new promClient.Histogram({
  name: 'flowpilot_playwright_duration_seconds',
  help: 'Playwright browser node duration in seconds',
  labelNames: ['action', 'result'],
  buckets: [0.1, 0.5, 1, 2.5, 5, 10, 20, 30, 60],
  registers: [workerRegistry],
});

export const playwrightFailuresTotal = new promClient.Counter({
  name: 'flowpilot_playwright_failures_total',
  help: 'Playwright browser automation failures',
  labelNames: ['action', 'error_type'],
  registers: [workerRegistry],
});

export const workerUptimeGauge = new promClient.Gauge({
  name: 'flowpilot_worker_uptime_seconds',
  help: 'FlowPilot worker process uptime in seconds',
  registers: [workerRegistry],
});

export async function refreshQueueMetrics(runQueue, queueName = 'workflow-runs') {
  if (!runQueue || typeof runQueue.getJobCounts !== 'function') return;
  try {
    const counts = await runQueue.getJobCounts('waiting', 'active', 'delayed');
    queueJobsWaitingGauge.set({ queue: queueName }, counts.waiting ?? 0);
    queueJobsActiveGauge.set({ queue: queueName }, counts.active ?? 0);
    queueJobsDelayedGauge.set({ queue: queueName }, counts.delayed ?? 0);
  } catch {
    // Non-fatal: avoid interrupting queue worker if count probe briefly fails
  }
}

function isLoopback(addr = '') {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

export function isWorkerMetricsAuthorized(req) {
  const expected = process.env.METRICS_AUTH_TOKEN || '';
  const isProd = process.env.NODE_ENV === 'production';

  if (!expected) {
    if (isProd) return { allowed: false, status: 503, reason: 'METRICS_AUTH_TOKEN is required in production' };
    const ip = req.socket?.remoteAddress || '';
    if (isLoopback(ip)) return { allowed: true };
    return { allowed: false, status: 401, reason: 'Metrics authentication required' };
  }

  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const provided = bearer || String(req.headers['x-metrics-token'] || '');
  if (
    !provided ||
    provided.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  ) {
    return { allowed: false, status: 401, reason: 'Invalid metrics token' };
  }
  return { allowed: true };
}

export function createWorkerHttpHandler({ runQueue } = {}) {
  return async (req, res) => {
    const pathUrl = String(req.url || '/').split('?')[0];
    if (pathUrl === '/metrics') {
      const auth = isWorkerMetricsAuthorized(req);
      if (!auth.allowed) {
        res.writeHead(auth.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: auth.reason }));
        return;
      }
      workerUptimeGauge.set(process.uptime());
      await refreshQueueMetrics(runQueue);
      res.writeHead(200, { 'Content-Type': workerRegistry.contentType });
      res.end(await workerRegistry.metrics());
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'flowpilot-worker' }));
  };
}

export function startWorkerMetricsServer({ runQueue, port, logger }) {
  const listenPort =
    port ?? Number(process.env.WORKER_METRICS_PORT || process.env.WORKER_PORT || (process.env.NODE_ENV === 'production' ? process.env.PORT || 10000 : 9102));

  const server = http.createServer(createWorkerHttpHandler({ runQueue }));
  server.listen(listenPort, () => {
    logger?.info({ port: listenPort }, 'Worker metrics and health endpoint listening');
  });
  return server;
}
