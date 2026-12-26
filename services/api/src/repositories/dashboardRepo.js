import { getTidbPool } from '../config/databases.js';

export async function getWorkspaceDashboardMetrics(workspaceId) {
  const pool = getTidbPool();
  const [[wfCounts]] = await pool.query(
    `SELECT
       COUNT(*) AS totalWorkflows,
       SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeWorkflows
     FROM workflows
     WHERE workspace_id = ? AND status != 'archived'`,
    [workspaceId]
  );

  const [[runCounts]] = await pool.query(
    `SELECT
       COUNT(*) AS totalRuns,
       SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedRuns,
       SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failedRuns,
       AVG(CASE WHEN duration_ms IS NOT NULL THEN duration_ms ELSE NULL END) AS avgDurationMs
     FROM workflow_runs
     WHERE workspace_id = ? AND created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY)`,
    [workspaceId]
  );

  const [[approvalCounts]] = await pool.query(
    `SELECT COUNT(*) AS pendingApprovals
     FROM approvals
     WHERE workspace_id = ? AND status = 'pending'`,
    [workspaceId]
  );

  const [recentRuns] = await pool.query(
    `SELECT r.id, r.workflow_id, w.name AS workflow_name, r.status, r.trigger_type, r.execution_mode, r.duration_ms, r.created_at
     FROM workflow_runs r
     LEFT JOIN workflows w ON w.id = r.workflow_id
     WHERE r.workspace_id = ?
     ORDER BY r.created_at DESC
     LIMIT 10`,
    [workspaceId]
  );

  const [recentWorkflows] = await pool.query(
    `SELECT id, name, status, current_version, updated_at
     FROM workflows
     WHERE workspace_id = ? AND status != 'archived'
     ORDER BY updated_at DESC
     LIMIT 4`,
    [workspaceId]
  );

  const [[usage]] = await pool.query(
    `SELECT COALESCE(SUM(quantity), 0) AS monthlyRuns
     FROM usage_records
     WHERE workspace_id = ? AND usage_type = 'workflow_run' AND created_at >= DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 DAY)`,
    [workspaceId]
  );

  const totalRuns = Number(runCounts.totalRuns || 0);
  const completedRuns = Number(runCounts.completedRuns || 0);

  return {
    totalWorkflows: Number(wfCounts.totalWorkflows || 0),
    activeWorkflows: Number(wfCounts.activeWorkflows || 0),
    totalRuns,
    completedRuns,
    failedRuns: Number(runCounts.failedRuns || 0),
    successRate: totalRuns > 0 ? Math.round((completedRuns / totalRuns) * 1000) / 10 : null,
    avgDurationMs: runCounts.avgDurationMs ? Math.round(Number(runCounts.avgDurationMs)) : null,
    pendingApprovals: Number(approvalCounts.pendingApprovals || 0),
    monthlyRuns: Number(usage.monthlyRuns || 0),
    recentWorkflows,
    recentRuns,
  };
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
