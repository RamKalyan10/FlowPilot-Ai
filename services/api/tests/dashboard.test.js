import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDashboardMetrics } from '../src/repositories/dashboardRepo.js';

test('formatDashboardMetrics maps snake_case and PostgreSQL lowercase aliases cleanly', () => {
  const snakeMetrics = formatDashboardMetrics({
    wfCounts: { total_workflows: '2', active_workflows: '2' },
    runCounts: { total_runs: '4', completed_runs: '3', failed_runs: '1', avg_duration_ms: '3416.25' },
    approvalCounts: { pending_approvals: '1' },
    usage: { monthly_runs: '4' },
  });

  assert.equal(snakeMetrics.totalWorkflows, 2);
  assert.equal(snakeMetrics.activeWorkflows, 2);
  assert.equal(snakeMetrics.totalRuns, 4);
  assert.equal(snakeMetrics.completedRuns, 3);
  assert.equal(snakeMetrics.failedRuns, 1);
  assert.equal(snakeMetrics.successRate, 75);
  assert.equal(snakeMetrics.avgDurationMs, 3416);
  assert.equal(snakeMetrics.pendingApprovals, 1);
  assert.equal(snakeMetrics.monthlyRuns, 4);

  const pgLowerMetrics = formatDashboardMetrics({
    wfCounts: { totalworkflows: '5', activeworkflows: '3' },
    runCounts: { totalruns: '10', completedruns: '10', failedruns: '0', avgdurationms: '2500' },
    approvalCounts: { pendingapprovals: '0' },
    usage: { monthlyruns: '10' },
  });

  assert.equal(pgLowerMetrics.totalWorkflows, 5);
  assert.equal(pgLowerMetrics.activeWorkflows, 3);
  assert.equal(pgLowerMetrics.totalRuns, 10);
  assert.equal(pgLowerMetrics.successRate, 100);
});
