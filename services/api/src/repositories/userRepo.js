import crypto from 'node:crypto';
import { getTidbPool } from '../config/databases.js';

export async function findUserById(userId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    'SELECT id, firebase_uid, email, display_name, avatar_url, timezone, status, created_at, updated_at, last_login_at FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  const user = rows[0] || null;
  if (user) {
    // Keep last_login_at reasonably fresh (at most once per 5 min) for session-cookie requests
    const lastMs = user.last_login_at ? new Date(user.last_login_at).getTime() : 0;
    if (!lastMs || Date.now() - lastMs > 5 * 60 * 1000) {
      pool
        .query('UPDATE users SET last_login_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [user.id])
        .catch(() => {});
    }
  }
  return user;
}

export async function findOrCreateUserByFirebase({ firebaseUid, email, displayName, avatarUrl }) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    'SELECT id, firebase_uid, email, display_name, avatar_url, timezone, status, created_at, updated_at, last_login_at FROM users WHERE firebase_uid = ? LIMIT 1',
    [firebaseUid]
  );

  if (rows.length > 0) {
    const user = rows[0];
    await pool.query('UPDATE users SET last_login_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [
      user.id,
    ]);
    return user;
  }

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO users (id, firebase_uid, email, display_name, avatar_url, timezone, status, created_at, updated_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, 'UTC', 'active', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, firebaseUid, email, displayName || '', avatarUrl || null]
  );

  const [created] = await pool.query(
    'SELECT id, firebase_uid, email, display_name, avatar_url, timezone, status, created_at, updated_at, last_login_at FROM users WHERE id = ?',
    [id]
  );
  return created[0];
}

export async function updateUserProfile(userId, { displayName, timezone, avatarUrl }) {
  const pool = getTidbPool();
  const fields = [];
  const params = [];

  if (displayName !== undefined) {
    fields.push('display_name = ?');
    params.push(displayName);
  }
  if (timezone !== undefined) {
    fields.push('timezone = ?');
    params.push(timezone);
  }
  if (avatarUrl !== undefined) {
    fields.push('avatar_url = ?');
    params.push(avatarUrl);
  }

  if (fields.length > 0) {
    fields.push('updated_at = UTC_TIMESTAMP(3)');
    params.push(userId);
    await pool.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
  }

  const [rows] = await pool.query(
    'SELECT id, firebase_uid, email, display_name, avatar_url, timezone, status, created_at, updated_at, last_login_at FROM users WHERE id = ?',
    [userId]
  );
  return rows[0] || null;
}
