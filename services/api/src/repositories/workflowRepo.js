import crypto from 'node:crypto';
import { getTidbPool, getMongoDb, logger } from '../config/databases.js';
import { sha256Hex } from '../auth/crypto.js';

export async function listWorkflows(workspaceId, { status, search, folder, favorite } = {}) {
  const pool = getTidbPool();
  let sql = `SELECT id, workspace_id, name, description, status, current_version, published_version, folder, is_favorite, tags_json, trigger_type, definition_hash, created_by, created_at, updated_at, last_run_at
             FROM workflows WHERE workspace_id = ? AND status != 'archived'`;
  const params = [workspaceId];

  if (status) {
    sql += ' AND status = ?';
    params.push(status);
  }
  if (folder) {
    sql += ' AND folder = ?';
    params.push(folder);
  }
  if (favorite === 'true' || favorite === true) {
    sql += ' AND is_favorite = 1';
  }
  if (search) {
    sql += ' AND (name LIKE ? OR description LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }
  sql += ' ORDER BY is_favorite DESC, updated_at DESC';

  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function getWorkflowById(workspaceId, workflowId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT id, workspace_id, name, description, status, current_version, published_version, folder, is_favorite, tags_json, trigger_type, definition_hash, created_by, created_at, updated_at, last_run_at
     FROM workflows WHERE id = ? AND workspace_id = ? LIMIT 1`,
    [workflowId, workspaceId]
  );
  if (rows.length === 0) return null;
  const wf = rows[0];

  const db = await getMongoDb();
  const defDoc = await db.collection('workflow_definitions').findOne({
    workflowId: wf.id,
    version: wf.current_version,
  });

  return {
    ...wf,
    definition: defDoc ? defDoc.definition : null,
  };
}

export async function createWorkflow({ workspaceId, userId, definition, status = 'draft', changeSummary = 'Initial version' }) {
  const workflowId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const version = 1;
  const definitionHash = sha256Hex(definition);
  const triggerNode = definition.nodes?.find((n) => n.id === definition.trigger?.nodeId);
  const triggerType = triggerNode?.type || 'trigger.manual';

  const db = await getMongoDb();
  const insertRes = await db.collection('workflow_definitions').insertOne({
    workflowId,
    workspaceId,
    version,
    schemaVersion: definition.schemaVersion || '1.0',
    definitionHash,
    definition,
    createdBy: userId,
    createdAt: new Date(),
    immutable: true,
  });

  const definitionDocId = insertRes.insertedId.toString();

  // Verify stored document
  const verified = await db.collection('workflow_definitions').findOne({ _id: insertRes.insertedId });
  if (!verified || verified.definitionHash !== definitionHash) {
    throw new Error('Failed to verify persisted workflow definition in MongoDB');
  }

  const pool = getTidbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO workflows (id, workspace_id, name, description, status, current_version, folder, tags_json, trigger_type, definition_hash, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        workflowId,
        workspaceId,
        definition.name,
        definition.description || '',
        status,
        version,
        definition.folder || '',
        JSON.stringify(definition.tags || []),
        triggerType,
        definitionHash,
        userId,
      ]
    );
    await conn.query(
      `INSERT INTO workflow_versions (id, workflow_id, version, definition_doc_id, definition_hash, schema_version, created_by, change_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [versionId, workflowId, version, definitionDocId, definitionHash, definition.schemaVersion || '1.0', userId, changeSummary]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    // Cleanup orphaned MongoDB document
    try {
      await db.collection('workflow_definitions').deleteOne({ _id: insertRes.insertedId });
    } catch (cleanupErr) {
      logger.error({ cleanupErr, definitionDocId }, 'Failed to clean up orphaned workflow definition');
    }
    throw err;
  } finally {
    conn.release();
  }

  return getWorkflowById(workspaceId, workflowId);
}

export async function createWorkflowNewVersion({ workspaceId, workflowId, userId, definition, status, changeSummary = 'Updated workflow' }) {
  const pool = getTidbPool();
  const [existing] = await pool.query(
    'SELECT id, current_version, status FROM workflows WHERE id = ? AND workspace_id = ? LIMIT 1',
    [workflowId, workspaceId]
  );
  if (existing.length === 0) return null;

  const nextVersion = existing[0].current_version + 1;
  const versionId = crypto.randomUUID();
  const definitionHash = sha256Hex(definition);
  const triggerNode = definition.nodes?.find((n) => n.id === definition.trigger?.nodeId);
  const triggerType = triggerNode?.type || 'trigger.manual';
  const nextStatus = status || existing[0].status;

  const db = await getMongoDb();
  const insertRes = await db.collection('workflow_definitions').insertOne({
    workflowId,
    workspaceId,
    version: nextVersion,
    schemaVersion: definition.schemaVersion || '1.0',
    definitionHash,
    definition,
    createdBy: userId,
    createdAt: new Date(),
    immutable: true,
  });
  const definitionDocId = insertRes.insertedId.toString();

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE workflows
       SET name = ?, description = ?, status = ?, current_version = ?, folder = ?, tags_json = ?, trigger_type = ?, definition_hash = ?, updated_at = UTC_TIMESTAMP(3)
       WHERE id = ? AND workspace_id = ?`,
      [
        definition.name,
        definition.description || '',
        nextStatus,
        nextVersion,
        definition.folder || '',
        JSON.stringify(definition.tags || []),
        triggerType,
        definitionHash,
        workflowId,
        workspaceId,
      ]
    );
    await conn.query(
      `INSERT INTO workflow_versions (id, workflow_id, version, definition_doc_id, definition_hash, schema_version, created_by, change_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [versionId, workflowId, nextVersion, definitionDocId, definitionHash, definition.schemaVersion || '1.0', userId, changeSummary]
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    try {
      await db.collection('workflow_definitions').deleteOne({ _id: insertRes.insertedId });
    } catch (cleanupErr) {
      logger.error({ cleanupErr, definitionDocId }, 'Failed to clean up orphaned workflow version');
    }
    throw err;
  } finally {
    conn.release();
  }

  return getWorkflowById(workspaceId, workflowId);
}

export async function updateWorkflowStatus(workspaceId, workflowId, status) {
  const pool = getTidbPool();
  const extra = status === 'archived' ? ', archived_at = UTC_TIMESTAMP(3)' : '';
  await pool.query(
    `UPDATE workflows SET status = ?, updated_at = UTC_TIMESTAMP(3)${extra} WHERE id = ? AND workspace_id = ?`,
    [status, workflowId, workspaceId]
  );
  return getWorkflowById(workspaceId, workflowId);
}

export async function listWorkflowVersions(workspaceId, workflowId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT wv.id, wv.workflow_id, wv.version, wv.definition_doc_id, wv.definition_hash, wv.schema_version, wv.created_by, wv.change_summary, wv.created_at
     FROM workflow_versions wv
     INNER JOIN workflows w ON w.id = wv.workflow_id
     WHERE wv.workflow_id = ? AND w.workspace_id = ?
     ORDER BY wv.version DESC`,
    [workflowId, workspaceId]
  );
  return rows;
}

export async function publishWorkflowVersion(workspaceId, workflowId, version = null) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    'SELECT current_version FROM workflows WHERE id = ? AND workspace_id = ? LIMIT 1',
    [workflowId, workspaceId]
  );
  if (rows.length === 0) return null;
  const targetVer = version ? Number(version) : Number(rows[0].current_version);
  await pool.query(
    `UPDATE workflows SET published_version = ?, status = 'active', updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ?`,
    [targetVer, workflowId, workspaceId]
  );
  return getWorkflowById(workspaceId, workflowId);
}

export async function updateWorkflowFavorite(workspaceId, workflowId, isFavorite) {
  const pool = getTidbPool();
  await pool.query(
    `UPDATE workflows SET is_favorite = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND workspace_id = ?`,
    [isFavorite ? 1 : 0, workflowId, workspaceId]
  );
  return getWorkflowById(workspaceId, workflowId);
}

export async function getWorkflowVersion(workspaceId, workflowId, version) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT wv.* FROM workflow_versions wv
     INNER JOIN workflows w ON w.id = wv.workflow_id
     WHERE wv.workflow_id = ? AND w.workspace_id = ? AND wv.version = ? LIMIT 1`,
    [workflowId, workspaceId, Number(version)]
  );
  if (rows.length === 0) return null;
  const db = await getMongoDb();
  const defDoc = await db.collection('workflow_definitions').findOne({
    workflowId,
    version: Number(version),
  });
  return {
    ...rows[0],
    definition: defDoc ? defDoc.definition : null,
  };
}
