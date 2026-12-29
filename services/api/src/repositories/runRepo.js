import crypto from 'node:crypto';
import { getTidbPool, getMongoDb } from '../config/databases.js';
import { injectTraceContext } from '../observability/tracing.js';
import { triggerWorkerWake } from '../services/workerWake.js';

export async function createWorkflowRunWithOutbox({
  workspaceId,
  workflowId,
  workflowVersion,
  triggerType,
  executionMode = 'live',
  input = {},
  idempotencyKey,
  triggeredByUserId = null,
}) {
  const runId = crypto.randomUUID();
  const outboxId = crypto.randomUUID();
  const idemKey = idempotencyKey || `${workflowId}:${runId}`;

  const db = await getMongoDb();
  const ctxRes = await db.collection('workflow_run_contexts').insertOne({
    runId,
    workflowId,
    workspaceId,
    workflowVersion,
    executionMode,
    input,
    executionVariables: {},
    currentCheckpoint: {},
    status: 'queued',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const inputDocId = ctxRes.insertedId.toString();

  const pool = getTidbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO workflow_runs (id, workflow_id, workspace_id, workflow_version, trigger_type, execution_mode, status, idempotency_key, input_document_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [runId, workflowId, workspaceId, workflowVersion, triggerType, executionMode, idemKey, inputDocId]
    );

    await conn.query(
      `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json, status, attempts, available_at, created_at)
       VALUES (?, 'run.dispatched', 'workflow_run', ?, ?, 'pending', 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        outboxId,
        runId,
        JSON.stringify({
          runId,
          workflowId,
          workspaceId,
          workflowVersion,
          executionMode,
          traceContext: injectTraceContext(),
        }),
      ]
    );

    if (triggeredByUserId) {
      await conn.query(
        `INSERT INTO usage_records (id, workspace_id, user_id, usage_type, quantity, reference_id, created_at)
         VALUES (?, ?, ?, 'workflow_run', 1, ?, UTC_TIMESTAMP(3))`,
        [crypto.randomUUID(), workspaceId, triggeredByUserId, runId]
      );
    }

    await conn.commit();
    void triggerWorkerWake({ reason: 'run_enqueued' });
  } catch (err) {
    await conn.rollback();
    await db.collection('workflow_run_contexts').deleteOne({ _id: ctxRes.insertedId }).catch(() => {});
    throw err;
  } finally {
    conn.release();
  }

  return getRunById(workspaceId, runId);
}

export async function listRuns(workspaceId, { workflowId, status, limit = 50, offset = 0 } = {}) {
  const pool = getTidbPool();
  let sql = `SELECT r.*, w.name AS workflow_name
             FROM workflow_runs r
             LEFT JOIN workflows w ON w.id = r.workflow_id
             WHERE r.workspace_id = ?`;
  const params = [workspaceId];

  if (workflowId) {
    sql += ' AND r.workflow_id = ?';
    params.push(workflowId);
  }
  if (status) {
    sql += ' AND r.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY r.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(limit), Number(offset));

  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function getRunById(workspaceId, runId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT r.*, w.name AS workflow_name
     FROM workflow_runs r
     LEFT JOIN workflows w ON w.id = r.workflow_id
     WHERE r.id = ? AND r.workspace_id = ? LIMIT 1`,
    [runId, workspaceId]
  );
  if (rows.length === 0) return null;
  const db = await getMongoDb();
  const context = await db.collection('workflow_run_contexts').findOne({ runId });
  return { ...rows[0], context };
}

export async function listRunNodes(workspaceId, runId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT nr.* FROM node_runs nr
     INNER JOIN workflow_runs r ON r.id = nr.run_id
     WHERE nr.run_id = ? AND r.workspace_id = ?
     ORDER BY nr.created_at ASC`,
    [runId, workspaceId]
  );
  return rows;
}

export async function getNodeRunDetail(workspaceId, runId, nodeRunId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT nr.* FROM node_runs nr
     INNER JOIN workflow_runs r ON r.id = nr.run_id
     WHERE nr.id = ? AND nr.run_id = ? AND r.workspace_id = ? LIMIT 1`,
    [nodeRunId, runId, workspaceId]
  );
  if (rows.length === 0) return null;
  const nr = rows[0];
  const db = await getMongoDb();
  const record = await db.collection('node_execution_records').findOne({
    runId,
    nodeId: nr.node_id,
    attempt: nr.attempt,
  });
  return { ...nr, record };
}

export async function listRunEvents(workspaceId, runId, afterSequence = 0) {
  const db = await getMongoDb();
  return db
    .collection('execution_events')
    .find({ runId, workspaceId, sequence: { $gt: Number(afterSequence) } })
    .sort({ sequence: 1 })
    .limit(500)
    .toArray();
}

export async function requestRunCancel(workspaceId, runId) {
  const pool = getTidbPool();
  const [res] = await pool.query(
    `UPDATE workflow_runs
     SET status = 'cancelled', ended_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
     WHERE id = ? AND workspace_id = ? AND status IN ('queued', 'validating', 'running', 'waiting_approval', 'waiting', 'retrying')`,
    [runId, workspaceId]
  );
  return res.affectedRows > 0;
}
