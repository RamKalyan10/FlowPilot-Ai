import crypto from 'node:crypto';
import pg from 'pg';
import mysql from 'mysql2/promise';
import { MongoClient } from 'mongodb';
import Redis from 'ioredis';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import {
  getIntegrationById,
  getDecryptedCredentials,
  updateIntegrationStatus,
  upsertIntegrationWithCredentials,
} from '../repositories/integrationRepo.js';
import { refreshOAuthAccessToken } from './oauthService.js';

function createGcpJwt(sa, scope) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(unsigned);
  const signature = sign.sign(sa.private_key, 'base64url');
  return `${unsigned}.${signature}`;
}

export async function mintGcpServiceAccountToken(sa, scope) {
  const assertion = createGcpJwt(sa, scope);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `GCP OAuth HTTP ${res.status}`);
  }
  return data.access_token;
}

const HEALTH_VERIFIERS = {
  google: async (token) => {
    const gmailRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (gmailRes.ok) {
      const d = await gmailRes.json().catch(() => ({}));
      return { ok: true, detail: d.emailAddress || 'Google Workspace verified' };
    }
    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`, {
      signal: AbortSignal.timeout(10000),
    });
    const info = await infoRes.json().catch(() => ({}));
    return infoRes.ok && !info.error
      ? { ok: true, detail: info.email || 'Google verified' }
      : { ok: false, error: info.error_description || `Google HTTP ${gmailRes.status}` };
  },
  github: async (token) => {
    const r = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'FlowPilot-AI' },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `@${d.login}` } : { ok: false, error: d.message || `GitHub HTTP ${r.status}` };
  },
  slack: async (token) => {
    const r = await fetch('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return d.ok ? { ok: true, detail: `${d.team} (@${d.user})` } : { ok: false, error: d.error || 'Slack auth failed' };
  },
  notion: async (token) => {
    const r = await fetch('https://api.notion.com/v1/users/me', {
      headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.name || 'Notion verified' } : { ok: false, error: d.message || `Notion HTTP ${r.status}` };
  },
  discord: async (token) => {
    const r = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `@${d.username}` } : { ok: false, error: d.message || `Discord HTTP ${r.status}` };
  },
  telegram: async (token) => {
    const r = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`, {
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return d.ok ? { ok: true, detail: `@${d.result?.username || d.result?.first_name}` } : { ok: false, error: d.description || 'Invalid Telegram bot token' };
  },
  microsoft_outlook: async (token) => {
    const r = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.userPrincipalName || d.mail || d.displayName } : { ok: false, error: d.error?.message || `Microsoft Graph HTTP ${r.status}` };
  },
  microsoft_onedrive: async (token) => {
    const r = await fetch('https://graph.microsoft.com/v1.0/me/drive', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `${d.driveType || 'personal'} drive (${d.owner?.user?.displayName || 'OneDrive'})` } : { ok: false, error: d.error?.message || `OneDrive HTTP ${r.status}` };
  },
  zoom: async (token) => {
    const r = await fetch('https://api.zoom.us/v2/users/me', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `${d.email || d.first_name} (type ${d.type})` } : { ok: false, error: d.message || `Zoom HTTP ${r.status}` };
  },
  todoist: async (token) => {
    const r = await fetch('https://api.todoist.com/rest/v2/projects', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => []);
    return r.ok ? { ok: true, detail: `Todoist verified (${Array.isArray(d) ? d.length : 0} projects)` } : { ok: false, error: d.error || `Todoist HTTP ${r.status}` };
  },
  asana: async (token) => {
    const r = await fetch('https://app.asana.com/api/1.0/users/me', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.data?.email || d.data?.name || 'Asana verified' } : { ok: false, error: d.errors?.[0]?.message || `Asana HTTP ${r.status}` };
  },
  gitlab: async (token, creds) => {
    const base = (creds?.baseUrl || 'https://gitlab.com').replace(/\/$/, '');
    const r = await fetch(`${base}/api/v4/user`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `@${d.username} (${base})` } : { ok: false, error: d.message || `GitLab HTTP ${r.status}` };
  },
  bitbucket: async (token) => {
    const r = await fetch('https://api.bitbucket.org/2.0/user', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.username || d.display_name || 'Bitbucket verified' } : { ok: false, error: d.error?.message || `Bitbucket HTTP ${r.status}` };
  },
  azure_devops: async (token, creds) => {
    const auth = Buffer.from(`:${token}`).toString('base64');
    const org = encodeURIComponent(creds?.organization || '');
    const r = await fetch(`https://dev.azure.com/${org}/_apis/projects?api-version=7.1`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `${creds?.organization} (${d.count ?? 0} projects)` } : { ok: false, error: d.message || `Azure DevOps HTTP ${r.status}` };
  },
  jenkins: async (token, creds) => {
    const auth = Buffer.from(`${creds?.username || ''}:${token}`).toString('base64');
    const base = (creds?.baseUrl || '').replace(/\/$/, '');
    const r = await fetch(`${base}/api/json?tree=jobs[name]`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `Jenkins (${d.jobs?.length ?? 0} jobs)` } : { ok: false, error: `Jenkins HTTP ${r.status}` };
  },
  vercel: async (token, creds) => {
    const q = creds?.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : '';
    const r = await fetch(`https://api.vercel.com/v2/user${q}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.user?.username || d.user?.email || 'Vercel verified' } : { ok: false, error: d.error?.message || `Vercel HTTP ${r.status}` };
  },
  netlify: async (token) => {
    const r = await fetch('https://api.netlify.com/api/v1/user', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.email || d.full_name || 'Netlify verified' } : { ok: false, error: d.message || `Netlify HTTP ${r.status}` };
  },
  docker_hub: async (token, creds) => {
    const r = await fetch('https://hub.docker.com/v2/users/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: creds?.username, password: token }),
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok && d.token ? { ok: true, detail: `@${creds?.username} (Docker Hub)` } : { ok: false, error: d.detail || d.message || `Docker Hub HTTP ${r.status}` };
  },
  hubspot: async (token) => {
    const r = await fetch('https://api.hubapi.com/crm/v3/objects/contacts?limit=1', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: 'HubSpot CRM verified' } : { ok: false, error: d.message || `HubSpot HTTP ${r.status}` };
  },
  zoho_crm: async (token, creds) => {
    const base = (creds?.regionDomain || 'https://www.zohoapis.in').replace(/\/$/, '');
    const r = await fetch(`${base}/crm/v6/settings/modules`, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `Zoho CRM (${d.modules?.length ?? 0} modules)` } : { ok: false, error: d.message || `Zoho CRM HTTP ${r.status}` };
  },
  freshsales: async (token, creds) => {
    const domain = creds?.domain || '';
    const r = await fetch(`https://${domain}/api/selector/owners`, {
      headers: { Authorization: `Token token=${token}` },
      signal: AbortSignal.timeout(10000),
    });
    return r.ok ? { ok: true, detail: domain } : { ok: false, error: `Freshsales HTTP ${r.status}` };
  },
  dropbox: async (token) => {
    const r = await fetch('https://api.dropboxapi.com/2/users/get_current_account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.email || d.name?.display_name } : { ok: false, error: d.error_summary || `Dropbox HTTP ${r.status}` };
  },
  box: async (token) => {
    const r = await fetch('https://api.box.com/2.0/users/me', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.login || d.name } : { ok: false, error: d.message || `Box HTTP ${r.status}` };
  },
  miro: async (token) => {
    const r = await fetch('https://api.miro.com/v2/boards?limit=1', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: 'Miro Boards verified' } : { ok: false, error: d.message || `Miro HTTP ${r.status}` };
  },
  supabase: async (token, creds) => {
    const r = await fetch(`${creds?.projectUrl}/rest/v1/`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    return r.ok ? { ok: true, detail: new URL(creds.projectUrl).hostname } : { ok: false, error: `Supabase HTTP ${r.status}` };
  },
  postgresql: async (_token, creds) => {
    const client = new pg.Client({ connectionString: creds.connectionUri, connectionTimeoutMillis: 8000 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      return { ok: true, detail: 'PostgreSQL connection healthy' };
    } finally {
      await client.end().catch(() => {});
    }
  },
  mysql: async (_token, creds) => {
    const conn = await mysql.createConnection({ uri: creds.connectionUri, connectTimeout: 8000 });
    try {
      await conn.query('SELECT 1');
      return { ok: true, detail: 'MySQL connection healthy' };
    } finally {
      await conn.end().catch(() => {});
    }
  },
  mongodb_atlas: async (_token, creds) => {
    const client = new MongoClient(creds.connectionUri, { serverSelectionTimeoutMS: 8000 });
    try {
      await client.connect();
      await client.db(creds.database || 'admin').command({ ping: 1 });
      return { ok: true, detail: `MongoDB Atlas (${creds.database || 'admin'})` };
    } finally {
      await client.close().catch(() => {});
    }
  },
  redis: async (_token, creds) => {
    const client = new Redis(creds.redisUrl, {
      connectTimeout: 8000,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
    try {
      await client.connect();
      const pong = await client.ping();
      return pong === 'PONG' ? { ok: true, detail: 'Redis PING OK' } : { ok: false, error: `Unexpected PING response: ${pong}` };
    } finally {
      await client.quit().catch(() => {});
    }
  },
  firebase: async (_token, creds) => {
    const gcpToken = await mintGcpServiceAccountToken(creds.serviceAccountJson, 'https://www.googleapis.com/auth/datastore');
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(creds.projectId)}/databases/(default)/documents?pageSize=1`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${gcpToken}` }, signal: AbortSignal.timeout(10000) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `Firestore (${creds.projectId})` } : { ok: false, error: d.error?.message || `Firestore HTTP ${r.status}` };
  },
  google_bigquery: async (_token, creds) => {
    const gcpToken = await mintGcpServiceAccountToken(creds.serviceAccountJson, 'https://www.googleapis.com/auth/bigquery.readonly');
    const url = `https://bigquery.googleapis.com/bigquery/v2/projects/${encodeURIComponent(creds.projectId)}/datasets?maxResults=1`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${gcpToken}` }, signal: AbortSignal.timeout(10000) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `BigQuery (${creds.projectId})` } : { ok: false, error: d.error?.message || `BigQuery HTTP ${r.status}` };
  },
  tally: async (token) => {
    const r = await fetch('https://api.tally.so/forms', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `Tally verified (${d.items?.length ?? 0} forms)` } : { ok: false, error: d.message || `Tally HTTP ${r.status}` };
  },
  zoho_books: async (token, creds) => {
    const base = (creds?.regionDomain || 'https://www.zohoapis.in').replace(/\/$/, '');
    const r = await fetch(`${base}/books/v3/organizations`, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok && d.code === 0
      ? { ok: true, detail: `Zoho Books (${d.organizations?.length ?? 0} orgs)` }
      : { ok: false, error: d.message || `Zoho Books HTTP ${r.status}` };
  },
  google_gemini: async (token) => {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(token)}`, {
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok
      ? { ok: true, detail: `Gemini verified (${d.models?.length ?? 0} models)` }
      : { ok: false, error: d.error?.message || `Gemini HTTP ${r.status}` };
  },
  groq: async (token) => {
    const r = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok
      ? { ok: true, detail: `Groq verified (${d.data?.length ?? 0} models)` }
      : { ok: false, error: d.error?.message || `Groq HTTP ${r.status}` };
  },
};

export async function verifyProviderHealth(provider, accessToken, credentials = {}) {
  try {
    const verifier = HEALTH_VERIFIERS[provider];
    if (!verifier) return { ok: true, detail: 'Credentials present' };
    return await verifier(accessToken, credentials);
  } catch (err) {
    return { ok: false, error: err.message || `${provider} health check request failed` };
  }
}

export async function runIntegrationHealthCheck({ workspaceId, integrationId }) {
  const integration = await getIntegrationById(workspaceId, integrationId);
  if (!integration) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Integration not found', 404);
  }

  let creds;
  try {
    creds = await getDecryptedCredentials(workspaceId, integration.id);
  } catch {
    const updated = await updateIntegrationStatus(workspaceId, integration.id, {
      status: 'error',
      lastError: 'Stored credentials could not be decrypted — please reconnect',
    });
    return {
      healthy: false,
      message: 'Stored credentials could not be decrypted — please disconnect and reconnect',
      integration: updated,
    };
  }

  if (!creds?.accessToken) {
    const updated = await updateIntegrationStatus(workspaceId, integration.id, {
      status: 'error',
      lastError: 'No stored credential found',
    });
    return { healthy: false, message: 'No stored credential found', integration: updated };
  }

  let accessToken = creds.accessToken;
  if (creds.refreshToken) {
    const exp = integration.token_expires_at ? new Date(integration.token_expires_at).getTime() : 0;
    if (!exp || exp - Date.now() < 120000) {
      try {
        const refreshed = await refreshOAuthAccessToken(integration.provider, creds.refreshToken);
        if (refreshed?.accessToken) {
          accessToken = refreshed.accessToken;
          await upsertIntegrationWithCredentials({
            workspaceId,
            provider: integration.provider,
            providerAccountId: integration.provider_account_id,
            accountLabel: integration.account_label,
            scopes: integration.scopes_json,
            credentials: {
              ...creds,
              accessToken: refreshed.accessToken,
              refreshToken: refreshed.refreshToken || creds.refreshToken,
            },
            connectedBy: integration.connected_by,
            tokenExpiresAt: refreshed.expiresAt || null,
          });
        }
      } catch (refreshErr) {
        const updated = await updateIntegrationStatus(workspaceId, integration.id, {
          status: 'error',
          lastError: refreshErr.message,
        });
        return {
          healthy: false,
          message: `${integration.provider} token refresh failed: ${refreshErr.message}`,
          integration: updated,
        };
      }
    }
  }

  const probe = await verifyProviderHealth(integration.provider, accessToken, creds);
  if (!probe.ok) {
    const updated = await updateIntegrationStatus(workspaceId, integration.id, {
      status: 'error',
      lastError: probe.error,
    });
    return {
      healthy: false,
      message: `${integration.provider} health check failed: ${probe.error}`,
      integration: updated,
    };
  }

  const updated = await updateIntegrationStatus(workspaceId, integration.id, { status: 'connected', lastError: null });
  return { healthy: true, message: `${integration.provider}: ${probe.detail}`, integration: updated };
}
