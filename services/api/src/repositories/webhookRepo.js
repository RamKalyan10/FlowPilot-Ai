import crypto from 'node:crypto';
import { getTidbPool } from '../config/databases.js';
import { sha256Hex } from '../auth/crypto.js';

export async function createWebhookEndpoint({ workspaceId, workflowId }) {
  const pool = getTidbPool();
  const id = crypto.randomUUID();
  const publicId = crypto.randomBytes(16).toString('hex');
  const rawSecret = crypto.randomBytes(32).toString('hex');
  const secretHash = sha256Hex(rawSecret);

  await pool.query(
    `INSERT INTO webhook_endpoints (id, workspace_id, workflow_id, public_id, secret_hash, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, workspaceId, workflowId, publicId, secretHash]
  );

  return { id, publicId, secret: rawSecret };
}

export async function getWebhookByPublicId(publicId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT we.*, w.current_version, w.status AS workflow_status
     FROM webhook_endpoints we
     INNER JOIN workflows w ON w.id = we.workflow_id
     WHERE we.public_id = ? AND we.status = 'active' LIMIT 1`,
    [publicId]
  );
  return rows[0] || null;
}

export async function recordWebhookEvent({ endpointId, provider, externalEventId, idempotencyKey, verificationStatus }) {
  const pool = getTidbPool();
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO webhook_events (id, endpoint_id, provider, external_event_id, idempotency_key, verification_status, processing_status, received_at)
     VALUES (?, ?, ?, ?, ?, ?, 'processed', UTC_TIMESTAMP(3))`,
    [id, endpointId, provider, externalEventId || null, idempotencyKey, verificationStatus]
  );
  await pool.query('UPDATE webhook_endpoints SET last_received_at = UTC_TIMESTAMP(3) WHERE id = ?', [endpointId]);
  return id;
}
