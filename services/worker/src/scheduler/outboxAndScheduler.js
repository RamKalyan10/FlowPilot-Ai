import crypto from 'node:crypto';
import cronParser from 'cron-parser';
import { getTidbPool, getMongoDb, logger } from '../config.js';

/**
 * Polls TiDB transactional outbox and dispatches BullMQ jobs idempotently.
 */
export async function processOutboxBatch(runQueue) {
  const pool = getTidbPool();
  const [events] = await pool.query(
    `SELECT * FROM outbox_events
     WHERE status = 'pending' AND available_at <= UTC_TIMESTAMP(3)
     ORDER BY created_at ASC LIMIT 25`
  );

  for (const evt of events) {
    try {
      const payload = typeof evt.payload_json === 'string' ? JSON.parse(evt.payload_json) : evt.payload_json;
      if (evt.event_type === 'run.dispatched') {
        await runQueue.add(
          'workflow-run',
          { runId: payload.runId },
          { jobId: `run_${payload.runId}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 } }
        );
      } else if (evt.event_type === 'run.approval_resolved') {
        await runQueue.add(
          'workflow-run',
          {
            runId: payload.runId,
            resumeFromNodeId: payload.nodeId,
            approvalDecision: payload.decision,
          },
          { jobId: `resume_${payload.runId}_${payload.approvalId}`, attempts: 3 }
        );
      }

      await pool.query(
        `UPDATE outbox_events SET status = 'processed', processed_at = UTC_TIMESTAMP(3) WHERE id = ?`,
        [evt.id]
      );
    } catch (err) {
      logger.error({ err: err.message, outboxId: evt.id }, 'Outbox dispatch failed');
      await pool.query(
        `UPDATE outbox_events SET attempts = attempts + 1, available_at = DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 SECOND) WHERE id = ?`,
        [evt.id]
      );
    }
  }
}

/**
 * Loads due enabled schedules from TiDB, dispatches runs idempotently, and updates next_fire_at.
 */
export async function processDueSchedules() {
  const pool = getTidbPool();
  const db = await getMongoDb();

  const [due] = await pool.query(
    `SELECT s.*, w.current_version, w.status AS workflow_status
     FROM schedules s
     INNER JOIN workflows w ON w.id = s.workflow_id
     WHERE s.enabled = 1 AND s.next_fire_at <= UTC_TIMESTAMP(3) AND w.status = 'active'
     LIMIT 20`
  );

  for (const sched of due) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const interval = cronParser.parseExpression(sched.cron_expression, { tz: sched.timezone || 'UTC' });
      const nextFire = interval.next().toDate();
      const fireSlot = new Date(sched.next_fire_at).toISOString();
      const idempotencyKey = `sched:${sched.id}:${fireSlot}`;
      const runId = crypto.randomUUID();

      await db.collection('workflow_run_contexts').insertOne({
        runId,
        workflowId: sched.workflow_id,
        workspaceId: sched.workspace_id,
        workflowVersion: sched.current_version,
        executionMode: 'live',
        input: { scheduledAt: fireSlot, timezone: sched.timezone },
        executionVariables: {},
        currentCheckpoint: {},
        status: 'queued',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await conn.query(
        `INSERT INTO workflow_runs (id, workflow_id, workspace_id, workflow_version, trigger_type, execution_mode, status, idempotency_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'trigger.schedule', 'live', 'queued', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [runId, sched.workflow_id, sched.workspace_id, sched.current_version, idempotencyKey]
      );

      await conn.query(
        `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json, status, attempts, available_at, created_at)
         VALUES (?, 'run.dispatched', 'workflow_run', ?, ?, 'pending', 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [crypto.randomUUID(), runId, JSON.stringify({ runId, workflowId: sched.workflow_id, workspaceId: sched.workspace_id })]
      );

      await conn.query(
        `UPDATE schedules SET last_fire_at = UTC_TIMESTAMP(3), next_fire_at = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
        [nextFire, sched.id]
      );

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      logger.error({ err: err.message, scheduleId: sched.id }, 'Failed to dispatch scheduled run');
    } finally {
      conn.release();
    }
  }
}
