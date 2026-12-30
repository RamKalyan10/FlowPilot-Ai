import crypto from 'node:crypto';
import { computePermissionsForAccessMode } from '@flowpilot/contracts';
import { getTidbPool, getMongoDb } from '../config/databases.js';
import { encryptCredential, decryptCredential } from '../auth/crypto.js';

export async function listWorkspaceIntegrations(workspaceId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT id, workspace_id, provider, provider_account_id, account_label, connection_status, access_mode, allowed_permissions_json, scopes_json, connected_by, token_expires_at, last_synced_at, last_error, created_at, updated_at
     FROM integrations WHERE workspace_id = ? ORDER BY created_at DESC`,
    [workspaceId]
  );
  return rows;
}

export async function getIntegrationById(workspaceId, integrationId) {
  const pool = getTidbPool();
  const [rows] = await pool.query(
    `SELECT id, workspace_id, provider, provider_account_id, account_label, connection_status, access_mode, allowed_permissions_json, scopes_json, credential_doc_id, connected_by, token_expires_at, last_synced_at, last_error, created_at, updated_at
     FROM integrations WHERE id = ? AND workspace_id = ? LIMIT 1`,
    [integrationId, workspaceId]
  );
  return rows[0] || null;
}

export async function upsertIntegrationWithCredentials({
  workspaceId,
  provider,
  providerAccountId,
  accountLabel,
  scopes,
  credentials,
  connectedBy,
  tokenExpiresAt = null,
  accessMode = null,
  syncPermissionsOnReconnect = false,
}) {
  const pool = getTidbPool();
  const db = await getMongoDb();

  const [existing] = await pool.query(
    'SELECT id, credential_doc_id, access_mode, allowed_permissions_json FROM integrations WHERE workspace_id = ? AND provider = ? AND provider_account_id = ? LIMIT 1',
    [workspaceId, provider, providerAccountId || 'default']
  );

  const integrationId = existing.length > 0 ? existing[0].id : crypto.randomUUID();
  const encrypted = encryptCredential(credentials);

  const vaultRes = await db.collection('credential_vault').findOneAndUpdate(
    { integrationId },
    {
      $set: {
        workspaceId,
        integrationId,
        provider,
        ...encrypted,
        updatedAt: new Date(),
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true, returnDocument: 'after' }
  );

  const credentialDocId = vaultRes._id.toString();

  if (existing.length > 0) {
    const effectiveAccessMode = accessMode || existing[0].access_mode || 'read_write';
    const shouldSyncPerms = syncPermissionsOnReconnect && effectiveAccessMode !== 'disabled';
    const syncedPermissions = shouldSyncPerms
      ? JSON.stringify(computePermissionsForAccessMode(provider, effectiveAccessMode))
      : null;

    if (accessMode && syncedPermissions) {
      await pool.query(
        `UPDATE integrations
         SET account_label = ?, connection_status = 'connected', access_mode = ?, allowed_permissions_json = ?, scopes_json = ?, credential_doc_id = ?, connected_by = ?, token_expires_at = ?, last_synced_at = UTC_TIMESTAMP(3), last_error = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [accountLabel || '', accessMode, syncedPermissions, JSON.stringify(scopes || []), credentialDocId, connectedBy, tokenExpiresAt, integrationId]
      );
    } else if (accessMode) {
      await pool.query(
        `UPDATE integrations
         SET account_label = ?, connection_status = 'connected', access_mode = ?, scopes_json = ?, credential_doc_id = ?, connected_by = ?, token_expires_at = ?, last_synced_at = UTC_TIMESTAMP(3), last_error = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [accountLabel || '', accessMode, JSON.stringify(scopes || []), credentialDocId, connectedBy, tokenExpiresAt, integrationId]
      );
    } else if (syncedPermissions) {
      await pool.query(
        `UPDATE integrations
         SET account_label = ?, connection_status = 'connected', allowed_permissions_json = ?, scopes_json = ?, credential_doc_id = ?, connected_by = ?, token_expires_at = ?, last_synced_at = UTC_TIMESTAMP(3), last_error = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [accountLabel || '', syncedPermissions, JSON.stringify(scopes || []), credentialDocId, connectedBy, tokenExpiresAt, integrationId]
      );
    } else {
      await pool.query(
        `UPDATE integrations
         SET account_label = ?, connection_status = 'connected', scopes_json = ?, credential_doc_id = ?, connected_by = ?, token_expires_at = ?, last_synced_at = UTC_TIMESTAMP(3), last_error = NULL, updated_at = UTC_TIMESTAMP(3)
         WHERE id = ?`,
        [accountLabel || '', JSON.stringify(scopes || []), credentialDocId, connectedBy, tokenExpiresAt, integrationId]
      );
    }
  } else {
    const resolvedAccessMode = accessMode || 'read_write';
    const initialPermissions = JSON.stringify(computePermissionsForAccessMode(provider, resolvedAccessMode));
    await pool.query(
      `INSERT INTO integrations (id, workspace_id, provider, provider_account_id, account_label, connection_status, access_mode, allowed_permissions_json, scopes_json, credential_doc_id, connected_by, token_expires_at, last_synced_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
      [
        integrationId,
        workspaceId,
        provider,
        providerAccountId || 'default',
        accountLabel || '',
        resolvedAccessMode,
        initialPermissions,
        JSON.stringify(scopes || []),
        credentialDocId,
        connectedBy,
        tokenExpiresAt,
      ]
    );
  }

  return getIntegrationById(workspaceId, integrationId);
}

export async function getDecryptedCredentials(workspaceId, integrationId) {
  const db = await getMongoDb();
  const doc = await db.collection('credential_vault').findOne({ integrationId, workspaceId });
  if (!doc) return null;
  return decryptCredential(doc);
}

export async function updateIntegrationStatus(workspaceId, integrationId, { status, lastError = null }) {
  const pool = getTidbPool();
  await pool.query(
    `UPDATE integrations SET connection_status = ?, last_error = ?, last_synced_at = UTC_TIMESTAMP(3), updated_at = UTC_TIMESTAMP(3)
     WHERE id = ? AND workspace_id = ?`,
    [status, lastError, integrationId, workspaceId]
  );
  return getIntegrationById(workspaceId, integrationId);
}

export async function updateIntegrationRestrictions(workspaceId, integrationId, { accessMode, allowedPermissions }) {
  const pool = getTidbPool();
  await pool.query(
    `UPDATE integrations SET access_mode = ?, allowed_permissions_json = ?, updated_at = UTC_TIMESTAMP(3)
     WHERE id = ? AND workspace_id = ?`,
    [accessMode, allowedPermissions ? JSON.stringify(allowedPermissions) : null, integrationId, workspaceId]
  );
  return getIntegrationById(workspaceId, integrationId);
}

export async function revokeAndDeleteIntegration(workspaceId, integrationId) {
  const pool = getTidbPool();
  const db = await getMongoDb();
  await db.collection('credential_vault').deleteOne({ integrationId, workspaceId });
  await pool.query('DELETE FROM integrations WHERE id = ? AND workspace_id = ?', [integrationId, workspaceId]);
}
