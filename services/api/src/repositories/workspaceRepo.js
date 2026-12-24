import crypto from 'node:crypto';
import { getTidbPool } from '../config/databases.js';

export async function listUserWorkspaces(userId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT w.id, w.name, w.slug, w.owner_user_id, w.status, w.settings_json, w.created_at, w.updated_at, wm.role
     FROM workspaces w
     INNER JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = ? AND wm.status = 'active' AND w.status = 'active'
     ORDER BY w.created_at ASC`,
    [userId]
  );
  return rows;
}

export async function getWorkspaceMembership(workspaceId, userId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT id, workspace_id, user_id, role, status
     FROM workspace_members
     WHERE workspace_id = ? AND user_id = ?
     LIMIT 1`,
    [workspaceId, userId]
  );
  return rows[0] || null;
}

export async function createWorkspace({ name, slug, ownerUserId, settings = {} }) {
  const pool = getTidbPool();
  const conn = await pool.getConnection();
  const workspaceId = crypto.randomUUID();
  const memberId = crypto.randomUUID();

  const defaultSettings = {
    defaultTimezone: 'UTC',
    approvalPolicy: {
      read_only: false,
      write: true,
      destructive: true,
      bulk: true,
      external_communication: true,
      account_change: true,
      sensitive_data: true,
      browser_action: true,
      high_impact_http: true,
    },
    ...settings,
  };

  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO workspaces (id, name, slug, owner_user_id, status, settings_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [workspaceId, name, slug, ownerUserId, JSON.stringify(defaultSettings)]
    );
    await conn.query(
      `INSERT INTO workspace_members (id, workspace_id, user_id, role, status, joined_at, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', 'active', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [memberId, workspaceId, ownerUserId]
    );
    await conn.commit();
    return getWorkspaceById(workspaceId);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function getWorkspaceById(workspaceId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    'SELECT id, name, slug, owner_user_id, status, settings_json, created_at, updated_at FROM workspaces WHERE id = ? LIMIT 1',
    [workspaceId]
  );
  return rows[0] || null;
}

export async function updateWorkspace(workspaceId, { name, settings }) {
  const pool = getTidbPool();
  const fields = [];
  const params = [];

  if (name !== undefined) {
    fields.push('name = ?');
    params.push(name);
  }
  if (settings !== undefined) {
    fields.push('settings_json = ?');
    params.push(JSON.stringify(settings));
  }
  if (fields.length > 0) {
    fields.push('updated_at = UTC_TIMESTAMP(3)');
    params.push(workspaceId);
    await pool.query(`UPDATE workspaces SET ${fields.join(', ')} WHERE id = ?`, params);
  }
  return getWorkspaceById(workspaceId);
}

export async function listWorkspaceMembers(workspaceId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT wm.id, wm.workspace_id, wm.user_id, wm.role, wm.status, wm.joined_at, u.email, u.display_name, u.avatar_url
     FROM workspace_members wm
     INNER JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = ?
     ORDER BY wm.created_at ASC`,
    [workspaceId]
  );
  return rows;
}

export async function addWorkspaceMemberByEmail(workspaceId, { email, role, invitedBy }) {
  const pool = getTidbPool();
  const [users] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (users.length === 0) {
    return null;
  }
  const userId = users[0].id;
  const memberId = crypto.randomUUID();
  await pool.query(
    `INSERT INTO workspace_members (id, workspace_id, user_id, role, status, invited_by, joined_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'active', ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [memberId, workspaceId, userId, role, invitedBy]
  );
  return memberId;
}

export async function updateWorkspaceMemberRole(workspaceId, memberId, role) {
  const pool = getTidbPool();
  await pool.query(
    'UPDATE workspace_members SET role = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ?',
    [role, memberId, workspaceId]
  );
}

export async function removeWorkspaceMember(workspaceId, memberId) {
  const pool = getTidbPool();
  await pool.query('DELETE FROM workspace_members WHERE id = ? AND workspace_id = ? AND role != "owner"', [
    memberId,
    workspaceId,
  ]);
}
