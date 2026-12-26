import crypto from 'node:crypto';
import { getTidbPool } from '../config/databases.js';

export async function listWorkspaceTriggerSubscriptions(workspaceId, workflowId = null) {
  const pool = getTidbPool();
  if (workflowId) {
    const [rows] = await pool.query(
      'SELECT * FROM trigger_subscriptions WHERE workspace_id = ? AND workflow_id = ? ORDER BY created_at DESC',
      [workspaceId, workflowId]
    );
    return rows;
  }
  const [rows] = await pool.query(
    'SELECT * FROM trigger_subscriptions WHERE workspace_id = ? ORDER BY created_at DESC',
    [workspaceId]
  );
  return rows;
}

export async function createTriggerSubscription({
  workspaceId,
  workflowId,
  integrationId,
  provider,
  eventType,
  externalSubscriptionId = null,
  cursorOrHistoryId = null,
  expiresAt = null,
}) {
  const pool = getTidbPool();
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO trigger_subscriptions (
       id, workflow_id, workspace_id, integration_id, provider, event_type,
       external_subscription_id, subscription_status, cursor_or_history_id, expires_at,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [
      id,
      workflowId,
      workspaceId,
      integrationId,
      provider,
      eventType,
      externalSubscriptionId,
      cursorOrHistoryId,
      expiresAt,
    ]
  );
  const [rows] = await pool.query('SELECT * FROM trigger_subscriptions WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

export async function updateTriggerSubscriptionStatus(workspaceId, triggerId, status) {
  const pool = getTidbPool();
  await pool.query(
    'UPDATE trigger_subscriptions SET subscription_status = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ?',
    [status, triggerId, workspaceId]
  );
  const [rows] = await pool.query(
    'SELECT * FROM trigger_subscriptions WHERE id = ? AND workspace_id = ? LIMIT 1',
    [triggerId, workspaceId]
  );
  return rows[0] || null;
}

export async function deleteTriggerSubscription(workspaceId, triggerId) {
  const pool = getTidbPool();
  await pool.query('DELETE FROM trigger_subscriptions WHERE id = ? AND workspace_id = ?', [triggerId, workspaceId]);
}

export async function findActiveSubscriptionsForProviderEvent(provider, eventType = null) {
  const pool = getTidbPool();
  if (eventType) {
    const [rows] = await pool.query(
      `SELECT ts.*, w.current_version
       FROM trigger_subscriptions ts
       INNER JOIN workflows w ON w.id = ts.workflow_id
       WHERE ts.provider = ? AND ts.event_type = ? AND ts.subscription_status = 'active' AND w.status = 'active'`,
      [provider, eventType]
    );
    return rows;
  }
  const [rows] = await pool.query(
    `SELECT ts.*, w.current_version
     FROM trigger_subscriptions ts
     INNER JOIN workflows w ON w.id = ts.workflow_id
     WHERE ts.provider = ? AND ts.subscription_status = 'active' AND w.status = 'active'`,
    [provider]
  );
  return rows;
}

export async function markTriggerReceived(triggerId) {
  const pool = getTidbPool();
  await pool.query(
    'UPDATE trigger_subscriptions SET last_received_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
    [triggerId]
  );
}
