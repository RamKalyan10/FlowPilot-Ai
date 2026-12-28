import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createWorkerHttpHandler,
  refreshQueueMetrics,
  workflowRunsTotal,
  nodeExecutionsTotal,
  playwrightDurationSeconds,
  queueJobsCompletedTotal,
  workerRegistry,
} from '../src/observability/metrics.js';

test('worker /metrics enforces bearer authentication and exports queue & workflow metrics', async () => {
  const prevToken = process.env.METRICS_AUTH_TOKEN;
  process.env.METRICS_AUTH_TOKEN = 'worker-scrape-secret';
  const mockQueue = {
    getJobCounts: async () => ({ waiting: 4, active: 2, delayed: 1 }),
  };

  const server = http.createServer(createWorkerHttpHandler({ runQueue: mockQueue }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);

    const unauth = await fetch(`http://127.0.0.1:${port}/metrics`);
    assert.equal(unauth.status, 401);

    workflowRunsTotal.inc({ status: 'completed', mode: 'live' });
    nodeExecutionsTotal.inc({ node_type: 'github.get_file', provider: 'github', status: 'completed' });
    playwrightDurationSeconds.observe({ action: 'browser.navigate', result: 'success' }, 0.85);
    queueJobsCompletedTotal.inc({ queue: 'workflow-runs' });
    await refreshQueueMetrics(mockQueue, 'workflow-runs');

    const ok = await fetch(`http://127.0.0.1:${port}/metrics`, {
      headers: { Authorization: 'Bearer worker-scrape-secret' },
    });
    assert.equal(ok.status, 200);
    const body = await ok.text();
    assert.match(body, /flowpilot_queue_jobs_waiting\{.*queue="workflow-runs".*\} 4/);
    assert.match(body, /flowpilot_queue_jobs_active\{.*queue="workflow-runs".*\} 2/);
    assert.match(body, /flowpilot_workflow_runs_total\{.*status="completed",mode="live".*\} \d+/);
    assert.match(body, /flowpilot_node_executions_total\{.*node_type="github.get_file",provider="github",status="completed".*\} \d+/);
    assert.match(body, /flowpilot_playwright_duration_seconds_count\{.*action="browser.navigate",result="success".*\} \d+/);
    assert.ok(workerRegistry);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevToken === undefined) delete process.env.METRICS_AUTH_TOKEN;
    else process.env.METRICS_AUTH_TOKEN = prevToken;
  }
});

test('worker /metrics fails closed in production without METRICS_AUTH_TOKEN', async () => {
  const prevToken = process.env.METRICS_AUTH_TOKEN;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.METRICS_AUTH_TOKEN;
  process.env.NODE_ENV = 'production';
  const server = http.createServer(createWorkerHttpHandler({}));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/metrics`);
    assert.equal(res.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    process.env.NODE_ENV = prevEnv;
    if (prevToken !== undefined) process.env.METRICS_AUTH_TOKEN = prevToken;
  }
});

test('normalizeGeminiModel upgrades deprecated gemini-1.5 models cleanly', async () => {
  const { normalizeGeminiModel } = await import('../src/nodes/providers/storageFormsFinanceAi.js');
  assert.equal(normalizeGeminiModel('gemini-1.5-pro'), 'gemini-2.5-pro');
  assert.equal(normalizeGeminiModel('models/gemini-1.5-pro-latest'), 'gemini-2.5-pro');
  assert.equal(normalizeGeminiModel('gemini-1.5-flash'), 'gemini-2.5-flash');
  assert.equal(normalizeGeminiModel(''), 'gemini-2.5-flash');
  assert.equal(normalizeGeminiModel('gemini-2.5-flash'), 'gemini-2.5-flash');
});
