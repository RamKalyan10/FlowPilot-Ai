import crypto from 'node:crypto';
import { getTidbPool, getMongoDb } from '../config/databases.js';
import { triggerWorkerWake } from '../services/workerWake.js';

export async function listApprovals(workspaceId, { status } = {}) {
  const pool = getTidbPool();
  let sql = `SELECT a.*, w.name AS workflow_name
             FROM approvals a
             LEFT JOIN workflows w ON w.id = a.workflow_id
             WHERE a.workspace_id = ?`;
  const params = [workspaceId];
  if (status) {
    sql += ' AND a.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY a.created_at DESC';
  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function getApprovalById(workspaceId, approvalId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT a.*, w.name AS workflow_name
     FROM approvals a
     LEFT JOIN workflows w ON w.id = a.workflow_id
     WHERE a.id = ? AND a.workspace_id = ? LIMIT 1`,
    [approvalId, workspaceId]
  );
  if (rows.length === 0) return null;
  const approval = rows[0];
  let actionPreview = null;
  if (approval.requested_action_document_id) {
    const db = await getMongoDb();
    const doc = await db.collection('node_execution_records').findOne({
      runId: approval.run_id,
      nodeId: approval.node_id,
    });
    actionPreview = doc ? doc.input : null;
  }
  return { ...approval, actionPreview };
}

export async function resolveApproval({ workspaceId, approvalId, decision, reviewedBy, comment = '' }) {
  const pool = getTidbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      'SELECT * FROM approvals WHERE id = ? AND workspace_id = ? AND status = "pending" LIMIT 1 FOR UPDATE',
      [approvalId, workspaceId]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return null;
    }
    const approval = rows[0];

    await conn.query(
      `UPDATE approvals
       SET status = ?, reviewed_by = ?, review_comment = ?, reviewed_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [decision, reviewedBy, comment, approvalId]
    );

    const outboxId = crypto.randomUUID();
    await conn.query(
      `INSERT INTO outbox_events (id, event_type, aggregate_type, aggregate_id, payload_json, status, attempts, available_at, created_at)
       VALUES (?, 'run.approval_resolved', 'workflow_run', ?, ?, 'pending', 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        outboxId,
        approval.run_id,
        JSON.stringify({
          runId: approval.run_id,
          approvalId,
          nodeId: approval.node_id,
          decision,
          workspaceId,
        }),
      ]
    );

    await conn.commit();
    void triggerWorkerWake({ reason: 'approval_resolved' });
    return getApprovalById(workspaceId, approvalId);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
