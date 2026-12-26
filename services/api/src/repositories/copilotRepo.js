import crypto from 'node:crypto';
import { getTidbPool, getMongoDb } from '../config/databases.js';

export async function createCopilotSession({ workspaceId, userId, title = 'New Kernel Session', mode = 'auto' }) {
  const pool = getTidbPool();
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO copilot_sessions (id, workspace_id, user_id, title, current_mode, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, workspaceId, userId, String(title).slice(0, 255), mode]
  );
  return getCopilotSession({ workspaceId, userId, sessionId: id });
}

export async function listCopilotSessions({ workspaceId, userId, limit = 30 }) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT * FROM copilot_sessions
     WHERE workspace_id = ? AND user_id = ? AND status != 'deleted'
     ORDER BY COALESCE(last_message_at, created_at) DESC
     LIMIT ?`,
    [workspaceId, userId, Number(limit)]
  );
  return rows;
}

export async function getCopilotSession({ workspaceId, userId, sessionId }) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT * FROM copilot_sessions
     WHERE id = ? AND workspace_id = ? AND user_id = ? AND status != 'deleted'
     LIMIT 1`,
    [sessionId, workspaceId, userId]
  );
  return rows[0] || null;
}

export async function updateCopilotSessionMeta({ workspaceId, userId, sessionId, title, currentMode }) {
  const pool = getTidbPool();
  const sets = ['last_message_at = UTC_TIMESTAMP(3)', 'updated_at = UTC_TIMESTAMP(3)'];
  const params = [];
  if (title) {
    sets.push('title = ?');
    params.push(String(title).slice(0, 255));
  }
  if (currentMode) {
    sets.push('current_mode = ?');
    params.push(currentMode);
  }
  params.push(sessionId, workspaceId, userId);
  await pool.query(
    `UPDATE copilot_sessions SET ${sets.join(', ')} WHERE id = ? AND workspace_id = ? AND user_id = ?`,
    params
  );
  return getCopilotSession({ workspaceId, userId, sessionId });
}

export async function deleteCopilotSession({ workspaceId, userId, sessionId }) {
  const pool = getTidbPool();
  const existing = await getCopilotSession({ workspaceId, userId, sessionId });
  if (!existing) return false;

  await pool.query(
    `UPDATE copilot_sessions SET status = 'deleted', updated_at = UTC_TIMESTAMP(3)
     WHERE id = ? AND workspace_id = ? AND user_id = ?`,
    [sessionId, workspaceId, userId]
  );
  await pool.query(
    `UPDATE copilot_action_proposals SET status = 'cancelled'
     WHERE session_id = ? AND workspace_id = ? AND user_id = ? AND status = 'pending'`,
    [sessionId, workspaceId, userId]
  );

  const db = await getMongoDb();
  await Promise.all([
    db.collection('copilot_messages').deleteMany({ sessionId, workspaceId, userId }),
    db.collection('copilot_task_states').deleteMany({ sessionId, workspaceId, userId }),
    db.collection('copilot_context_snapshots').deleteMany({ sessionId, workspaceId, userId }),
    db.collection('copilot_action_payloads').deleteMany({ sessionId, workspaceId, userId }),
  ]);
  return true;
}

export async function appendCopilotMessage({
  sessionId,
  workspaceId,
  userId,
  role,
  content,
  inputMode = 'text',
  messageType = 'text',
  metadata = {},
}) {
  const db = await getMongoDb();
  const doc = {
    id: crypto.randomUUID(),
    sessionId,
    workspaceId,
    userId,
    role,
    content,
    inputMode,
    messageType,
    metadata,
    createdAt: new Date(),
  };
  await db.collection('copilot_messages').insertOne(doc);
  return doc;
}

export async function listCopilotMessages({ sessionId, workspaceId, userId, limit = 60 }) {
  const db = await getMongoDb();
  return db
    .collection('copilot_messages')
    .find({ sessionId, workspaceId, userId })
    .sort({ createdAt: 1 })
    .limit(Number(limit))
    .toArray();
}

export async function getTaskState({ sessionId, workspaceId, userId }) {
  const db = await getMongoDb();
  const doc = await db.collection('copilot_task_states').findOne({ sessionId, workspaceId, userId });
  return doc?.state || null;
}

export async function upsertTaskState({ sessionId, workspaceId, userId, taskType = 'workflow_creation', state }) {
  const db = await getMongoDb();
  await db.collection('copilot_task_states').updateOne(
    { sessionId, workspaceId, userId },
    {
      $set: {
        sessionId,
        workspaceId,
        userId,
        taskType,
        state,
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
  return state;
}

export async function saveContextSnapshot({ sessionId, workspaceId, userId, context }) {
  const db = await getMongoDb();
  await db.collection('copilot_context_snapshots').insertOne({
    sessionId,
    workspaceId,
    userId,
    context,
    createdAt: new Date(),
  });
}

export async function createActionProposal({
  workspaceId,
  sessionId,
  userId,
  actionType,
  riskLevel,
  payload,
  ttlSeconds = 900,
}) {
  const proposalId = crypto.randomUUID();
  const db = await getMongoDb();
  const payloadRes = await db.collection('copilot_action_payloads').insertOne({
    proposalId,
    sessionId,
    workspaceId,
    userId,
    actionType,
    payload,
    createdAt: new Date(),
  });
  const payloadRef = payloadRes.insertedId.toString();

  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  const pool = getTidbPool();
  await pool.query(
    `INSERT INTO copilot_action_proposals (id, workspace_id, session_id, user_id, action_type, action_payload_ref, risk_level, status, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, UTC_TIMESTAMP(3))`,
    [proposalId, workspaceId, sessionId, userId, actionType, payloadRef, riskLevel, expiresAt]
  );

  return getActionProposal({ workspaceId, userId, sessionId, actionId: proposalId });
}

export async function getActionProposal({ workspaceId, userId, sessionId, actionId }) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT * FROM copilot_action_proposals
     WHERE id = ? AND workspace_id = ? AND user_id = ? AND session_id = ?
     LIMIT 1`,
    [actionId, workspaceId, userId, sessionId]
  );
  const proposal = rows[0];
  if (!proposal) return null;

  const db = await getMongoDb();
  const payloadDoc = await db.collection('copilot_action_payloads').findOne({
    proposalId: proposal.id,
    workspaceId,
    userId,
  });
  return {
    ...proposal,
    payload: payloadDoc?.payload || {},
  };
}

export async function listSessionProposals({ workspaceId, userId, sessionId }) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT * FROM copilot_action_proposals
     WHERE workspace_id = ? AND user_id = ? AND session_id = ?
     ORDER BY created_at DESC LIMIT 25`,
    [workspaceId, userId, sessionId]
  );
  return rows;
}

export async function markProposalStatus({ workspaceId, userId, sessionId, actionId, expectedStatus, nextStatus }) {
  const pool = getTidbPool();
  const sets = ['status = ?'];
  if (nextStatus === 'confirmed') sets.push('confirmed_at = UTC_TIMESTAMP(3)');
  if (nextStatus === 'executed') sets.push('executed_at = UTC_TIMESTAMP(3)');

  const [res] = await pool.query(
    `UPDATE copilot_action_proposals
     SET ${sets.join(', ')}
     WHERE id = ? AND workspace_id = ? AND user_id = ? AND session_id = ? AND status = ?`,
    [nextStatus, actionId, workspaceId, userId, sessionId, expectedStatus]
  );
  return res.affectedRows > 0;
}

export async function getCopilotPreferences({ workspaceId, userId }) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT * FROM copilot_user_preferences WHERE workspace_id = ? AND user_id = ? LIMIT 1`,
    [workspaceId, userId]
  );
  if (rows[0]) {
    return {
      voiceEnabled: Boolean(rows[0].voice_enabled),
      autoSpeak: Boolean(rows[0].auto_speak),
      preferredVoice: rows[0].preferred_voice || '',
      speechRate: Number(rows[0].speech_rate || 1.0),
      language: rows[0].language || 'en-IN',
      preferredMode: rows[0].preferred_mode || 'auto',
      verbosity: rows[0].verbosity || 'balanced',
      retentionDays: Number(rows[0].retention_days || 90),
    };
  }
  return {
    voiceEnabled: true,
    autoSpeak: false,
    preferredVoice: '',
    speechRate: 1.0,
    language: 'en-IN',
    preferredMode: 'auto',
    verbosity: 'balanced',
    retentionDays: 90,
  };
}

export async function upsertCopilotPreferences({ workspaceId, userId, prefs }) {
  const pool = getTidbPool();
  const current = await getCopilotPreferences({ workspaceId, userId });
  const merged = { ...current, ...prefs };
  const [existing] = await pool.query(
    `SELECT id FROM copilot_user_preferences WHERE workspace_id = ? AND user_id = ? LIMIT 1`,
    [workspaceId, userId]
  );
  if (existing.length > 0) {
    await pool.query(
      `UPDATE copilot_user_preferences
       SET voice_enabled = ?, auto_speak = ?, preferred_voice = ?, speech_rate = ?, language = ?, preferred_mode = ?, verbosity = ?, retention_days = ?, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ?`,
      [
        merged.voiceEnabled ? 1 : 0,
        merged.autoSpeak ? 1 : 0,
        merged.preferredVoice || '',
        Number(merged.speechRate || 1.0),
        merged.language || 'en-IN',
        merged.preferredMode || 'auto',
        merged.verbosity || 'balanced',
        Number(merged.retentionDays || 90),
        existing[0].id,
      ]
    );
  } else {
    await pool.query(
      `INSERT INTO copilot_user_preferences (id, workspace_id, user_id, voice_enabled, auto_speak, preferred_voice, speech_rate, language, preferred_mode, verbosity, retention_days, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [
        crypto.randomUUID(),
        workspaceId,
        userId,
        merged.voiceEnabled ? 1 : 0,
        merged.autoSpeak ? 1 : 0,
        merged.preferredVoice || '',
        Number(merged.speechRate || 1.0),
        merged.language || 'en-IN',
        merged.preferredMode || 'auto',
        merged.verbosity || 'balanced',
        Number(merged.retentionDays || 90),
      ]
    );
  }
  return getCopilotPreferences({ workspaceId, userId });
}

export async function clearCopilotMemory({ workspaceId, userId }) {
  const db = await getMongoDb();
  await Promise.all([
    db.collection('workflow_memory').deleteMany({ workspaceId, userId }),
    db.collection('copilot_task_states').deleteMany({ workspaceId, userId }),
  ]);
}

export async function recordCopilotAudit({ workspaceId, userId, action, resourceType, resourceId = null, metadata = {}, ipAddress = null }) {
  const pool = getTidbPool();
  await pool.query(
    `INSERT INTO audit_logs (id, workspace_id, actor_user_id, action, resource_type, resource_id, metadata_json, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      crypto.randomUUID(),
      workspaceId,
      userId,
      action,
      resourceType,
      resourceId,
      JSON.stringify(metadata),
      ipAddress,
    ]
  );
}
