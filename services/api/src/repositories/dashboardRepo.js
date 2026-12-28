import { getTidbPool, getRedis } from '../config/databases.js';

export function formatDashboardMetrics({ wfCounts = {}, runCounts = {}, approvalCounts = {}, usage = {}, recentWorkflows = [], recentRuns = [] }) {
  const totalWorkflows = Number(wfCounts.total_workflows ?? wfCounts.totalworkflows ?? wfCounts.totalWorkflows ?? 0);
  const activeWorkflows = Number(wfCounts.active_workflows ?? wfCounts.activeworkflows ?? wfCounts.activeWorkflows ?? 0);
  const totalRuns = Number(runCounts.total_runs ?? runCounts.totalruns ?? runCounts.totalRuns ?? 0);
  const completedRuns = Number(runCounts.completed_runs ?? runCounts.completedruns ?? runCounts.completedRuns ?? 0);
  const failedRuns = Number(runCounts.failed_runs ?? runCounts.failedruns ?? runCounts.failedRuns ?? 0);
  const rawAvg = runCounts.avg_duration_ms ?? runCounts.avgdurationms ?? runCounts.avgDurationMs;
  const pendingApprovals = Number(approvalCounts.pending_approvals ?? approvalCounts.pendingapprovals ?? approvalCounts.pendingApprovals ?? 0);
  const monthlyRuns = Number(usage.monthly_runs ?? usage.monthlyruns ?? usage.monthlyRuns ?? 0);

  return {
    totalWorkflows,
    activeWorkflows,
    totalRuns,
    completedRuns,
    failedRuns,
    successRate: totalRuns > 0 ? Math.round((completedRuns / totalRuns) * 1000) / 10 : null,
    avgDurationMs: rawAvg !== null && rawAvg !== undefined ? Math.round(Number(rawAvg)) : null,
    pendingApprovals,
    monthlyRuns,
    recentWorkflows,
    recentRuns,
  };
}

export async function getWorkspaceDashboardMetrics(workspaceId) {
  const cacheKey = `cache:dashboard:${workspaceId}`;
  try {
    const redis = getRedis();
    if (redis && redis.status === 'ready') {
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);
    }
  } catch {
    // Non-fatal cache read fallback
  }

  const pool = getTidbPool();
  const [
    [[wfCounts]],
    [[runCounts]],
    [[approvalCounts]],
    [recentRuns],
    [recentWorkflows],
    [[usage]],
  ] = await Promise.all([
    pool.query(
      `SELECT
         COUNT(*) AS total_workflows,
         SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_workflows
       FROM workflows
       WHERE workspace_id = ? AND status != 'archived'`,
      [workspaceId]
    ),
    pool.query(
      `SELECT
         COUNT(*) AS total_runs,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_runs,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_runs,
         AVG(CASE WHEN duration_ms IS NOT NULL THEN duration_ms ELSE NULL END) AS avg_duration_ms
       FROM workflow_runs
       WHERE workspace_id = ? AND created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY)`,
      [workspaceId]
    ),
    pool.query(
      `SELECT COUNT(*) AS pending_approvals
       FROM approvals
       WHERE workspace_id = ? AND status = 'pending'`,
      [workspaceId]
    ),
    pool.query(
      `SELECT r.id, r.workflow_id, w.name AS workflow_name, r.status, r.trigger_type, r.execution_mode, r.duration_ms, r.created_at
       FROM workflow_runs r
       LEFT JOIN workflows w ON w.id = r.workflow_id
       WHERE r.workspace_id = ?
       ORDER BY r.created_at DESC
       LIMIT 10`,
      [workspaceId]
    ),
    pool.query(
      `SELECT id, name, status, current_version, updated_at
       FROM workflows
       WHERE workspace_id = ? AND status != 'archived'
       ORDER BY updated_at DESC
       LIMIT 4`,
      [workspaceId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(quantity), 0) AS monthly_runs
       FROM usage_records
       WHERE workspace_id = ? AND usage_type = 'workflow_run' AND created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY)`,
      [workspaceId]
    ),
  ]);

  const formatted = formatDashboardMetrics({
    wfCounts,
    runCounts,
    approvalCounts,
    usage,
    recentWorkflows,
    recentRuns,
  });

  try {
    const redis = getRedis();
    if (redis && redis.status === 'ready') {
      await redis.set(cacheKey, JSON.stringify(formatted), 'EX', 10);
    }
  } catch {
    // ignore cache write failure
  }

  return formatted;
}

export async function listNotifications(workspaceId, userId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT * FROM notifications WHERE workspace_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 50`,
    [workspaceId, userId]
  );
  return rows;
}

export async function markNotificationRead(workspaceId, userId, notificationId) {
  const pool = getTidbPool();
  await pool.query(
    'UPDATE notifications SET read_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ? AND user_id = ?',
    [notificationId, workspaceId, userId]
  );
}
