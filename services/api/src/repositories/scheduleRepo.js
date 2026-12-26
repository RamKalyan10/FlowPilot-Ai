import crypto from 'node:crypto';
import cronParser from 'cron-parser';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { getTidbPool } from '../config/databases.js';

export function normalizeCronExpression(expr) {
  const parts = String(expr || '0 9 * * *').trim().split(/\s+/).filter(Boolean);
  if (parts.length > 5) {
    return parts.slice(0, 5).join(' ');
  }
  return parts.join(' ');
}

export async function listSchedules(workspaceId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT s.*, w.name AS workflow_name
     FROM schedules s
     LEFT JOIN workflows w ON w.id = s.workflow_id
     WHERE s.workspace_id = ? ORDER BY s.created_at DESC`,
    [workspaceId]
  );
  return rows;
}

export async function createSchedule({ workspaceId, workflowId, cronExpression, timezone = 'UTC', nextFireAt }) {
  const pool = getTidbPool();
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO schedules (id, workflow_id, workspace_id, cron_expression, timezone, enabled, next_fire_at, schedule_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, 1, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, workflowId, workspaceId, cronExpression, timezone, nextFireAt || new Date()]
  );
  const [rows] = await pool.query('SELECT * FROM schedules WHERE id = ?', [id]);
  return rows[0];
}

export async function updateSchedule(workspaceId, scheduleId, { cronExpression, timezone, enabled, nextFireAt }) {
  const pool = getTidbPool();
  const fields = [];
  const params = [];
  if (cronExpression !== undefined) {
    fields.push('cron_expression = ?');
    params.push(cronExpression);
  }
  if (timezone !== undefined) {
    fields.push('timezone = ?');
    params.push(timezone);
  }
  if (enabled !== undefined) {
    fields.push('enabled = ?');
    params.push(enabled ? 1 : 0);
  }
  if (nextFireAt !== undefined) {
    fields.push('next_fire_at = ?');
    params.push(nextFireAt);
  }
  if (fields.length > 0) {
    fields.push('schedule_version = schedule_version + 1', 'updated_at = UTC_TIMESTAMP(3)');
    params.push(scheduleId, workspaceId);
    await pool.query(`UPDATE schedules SET ${fields.join(', ')} WHERE id = ? AND workspace_id = ?`, params);
  }
  const [rows] = await pool.query('SELECT * FROM schedules WHERE id = ? AND workspace_id = ?', [
    scheduleId,
    workspaceId,
  ]);
  return rows[0] || null;
}

export async function deleteSchedule(workspaceId, scheduleId) {
  const pool = getTidbPool();
  await pool.query('DELETE FROM schedules WHERE id = ? AND workspace_id = ?', [scheduleId, workspaceId]);
}

export async function syncScheduleForWorkflow({ workspaceId, workflowId, definition, enabled }) {
  const pool = getTidbPool();
  const triggerNode = definition?.nodes?.find((n) => n.id === definition?.trigger?.nodeId);
  if (!triggerNode || triggerNode.type !== 'trigger.schedule') {
    await pool.query('UPDATE schedules SET enabled = 0, updated_at = UTC_TIMESTAMP(3) WHERE workflow_id = ? AND workspace_id = ?', [
      workflowId,
      workspaceId,
    ]);
    return null;
  }

  const cronExpression = normalizeCronExpression(triggerNode.config?.cron || '0 9 * * *');
  const timezone = triggerNode.config?.timezone || 'UTC';
  let nextFireAt;
  try {
    nextFireAt = cronParser.parseExpression(cronExpression, { tz: timezone }).next().toDate();
  } catch (err) {
    if (!enabled) {
      nextFireAt = new Date(Date.now() + 60000);
    } else {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        `Invalid schedule cron "${triggerNode.config?.cron}" or timezone "${timezone}": use 5-field cron like "0 10 24 * *"`,
        400
      );
    }
  }

  const [existing] = await pool.query('SELECT id FROM schedules WHERE workflow_id = ? AND workspace_id = ? LIMIT 1', [
    workflowId,
    workspaceId,
  ]);
  if (existing.length > 0) {
    await pool.query(
      `UPDATE schedules SET cron_expression = ?, timezone = ?, enabled = ?, next_fire_at = ?, schedule_version = schedule_version + 1, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [cronExpression, timezone, enabled ? 1 : 0, nextFireAt, existing[0].id]
    );
    return existing[0].id;
  }
  if (!enabled) return null;
  const created = await createSchedule({ workspaceId, workflowId, cronExpression, timezone, nextFireAt });
  return created.id;
}
