import zlib from 'node:zlib';
import { AppError, ERROR_CODES, getNodeDefinition, isNodeAllowedByPermissions } from '@flowpilot/contracts';
import { getMongoDb, getTidbPool, decryptCredentialDoc, encryptCredentialDoc, workerConfig, logger } from '../config.js';
import { interpolateTemplates, evaluateCondition, resolvePath } from '../engine/expression.js';
import { assertSafeOutboundUrl } from '../engine/ssrfGuard.js';
import { PROVIDER_EXECUTORS } from './providers/index.js';
import { providerFetch } from './providers/shared.js';
import {
  httpNodeFailuresTotal,
  integrationRequestsTotal,
  integrationDurationSeconds,
  integrationErrorsTotal,
  playwrightDurationSeconds,
  playwrightFailuresTotal,
  classifyErrorCategory,
} from '../observability/metrics.js';
import { injectWorkerTraceHeaders } from '../observability/tracing.js';

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

/**
 * Extracts and deduplicates valid email addresses from strings, arrays, nested Sheet rows, or objects.
 */
export function normalizeEmailRecipients(input, context = null) {
  const results = [];
  const seen = new Set();
  const pushEmail = (raw) => {
    const matches = String(raw || '').match(EMAIL_REGEX) || [];
    for (const m of matches) {
      const lower = m.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        results.push(m);
      }
    }
  };
  const visit = (val) => {
    if (val == null) return;
    if (typeof val === 'string') {
      pushEmail(val);
    } else if (Array.isArray(val)) {
      for (const item of val) visit(item);
    } else if (typeof val === 'object') {
      if (val.email) visit(val.email);
      else if (val.address) visit(val.address);
      else if (val.emails) visit(val.emails);
      else if (val.text) visit(val.text);
      else if (val.values) visit(val.values);
      else {
        for (const v of Object.values(val)) visit(v);
      }
    }
  };
  const resolved = typeof input === 'string' && context && !input.includes('@') && !input.includes(' ')
    ? resolvePath(context, input) ?? input
    : input;
  visit(resolved);
  return results;
}

/**
 * Extracts plain text from a .docx (OOXML ZIP) buffer by parsing word/document.xml
 * via Node's built-in zlib without third-party ZIP dependencies.
 */
export function extractTextFromDocxZip(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Invalid DOCX archive (missing ZIP directory)');

  const cdCount = buf.readUInt16LE(eocdOffset + 10);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);
  let xmlBuf = null;

  for (let i = 0; i < cdCount && cdOffset + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const method = buf.readUInt16LE(cdOffset + 10);
    const compSize = buf.readUInt32LE(cdOffset + 20);
    const nameLen = buf.readUInt16LE(cdOffset + 28);
    const extraLen = buf.readUInt16LE(cdOffset + 30);
    const commentLen = buf.readUInt16LE(cdOffset + 32);
    const localOffset = buf.readUInt32LE(cdOffset + 42);
    const fileName = buf.toString('utf8', cdOffset + 46, cdOffset + 46 + nameLen);

    if (fileName === 'word/document.xml') {
      const lfhNameLen = buf.readUInt16LE(localOffset + 26);
      const lfhExtraLen = buf.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + lfhNameLen + lfhExtraLen;
      const slice = buf.subarray(dataStart, dataStart + compSize);
      xmlBuf = method === 0 ? slice : zlib.inflateRawSync(slice);
      break;
    }
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  if (!xmlBuf) throw new Error('DOCX archive missing word/document.xml');

  const xml = xmlBuf.toString('utf8');
  return xml
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Resolves a Google Doc or Drive file descriptor ({ id, name, mimeType })
 * from a raw ID, Docs/Drive URL, or file title (including .docx uploads).
 */
export async function resolveGoogleDocFile(docRef, accessToken) {
  const raw = String(docRef || '').trim();
  if (!raw) throw new Error('Google Doc documentId is required');
  const urlMatch = raw.match(/\/(?:document|file)\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) return { id: urlMatch[1], name: raw, mimeType: 'application/vnd.google-apps.document' };
  if (/^[a-zA-Z0-9_-]{25,}$/.test(raw) && !raw.includes(' ')) {
    return { id: raw, name: raw, mimeType: 'application/vnd.google-apps.document' };
  }

  const stripped = raw.replace(/\.(docx?|txt)$/i, '');
  const escapedRaw = raw.replace(/'/g, "\\'");
  const escapedStripped = stripped.replace(/'/g, "\\'");
  const nameClause =
    stripped && stripped !== raw
      ? `(name='${escapedRaw}' or name='${escapedStripped}' or name contains '${escapedStripped}')`
      : `(name='${escapedRaw}' or name contains '${escapedRaw}')`;
  const q = encodeURIComponent(
    `${nameClause} and (mimeType='application/vnd.google-apps.document' or mimeType='application/vnd.openxmlformats-officedocument.wordprocessingml.document' or mimeType='text/plain' or mimeType='text/csv') and trashed=false`
  );
  const found = await callGoogleApi(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType)&pageSize=10`,
    accessToken
  );
  const files = found.files || [];
  if (files.length === 0) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      `Google Doc or Drive file "${raw}" was not found. Paste the Google Doc URL/ID, or reconnect Google in Integrations to refresh Drive read access.`,
      404
    );
  }
  const exact =
    files.find((f) => f.name?.toLowerCase() === raw.toLowerCase()) ||
    files.find((f) => f.name?.toLowerCase() === stripped.toLowerCase()) ||
    files.find((f) => f.mimeType === 'application/vnd.google-apps.document') ||
    files[0];
  return exact;
}

/**
 * Resolves a Google Doc ID from a raw ID, Docs URL, or document title via Drive search.
 */
export async function resolveGoogleDocId(docRef, accessToken) {
  const file = await resolveGoogleDocFile(docRef, accessToken);
  return file.id;
}

/**
 * Builds an RFC 2822 raw email payload (plain text or MIME multipart/mixed with attachments).
 */
export function buildGmailRawMessage({ to, cc, bcc, subject, body, attachments }) {
  const formatAddrList = (val) => (Array.isArray(val) ? val.join(', ') : String(val || '').trim());
  const toHeader = formatAddrList(to);
  const ccHeader = formatAddrList(cc);
  const bccHeader = formatAddrList(bcc);
  const baseHeaders = [`To: ${toHeader}`];
  if (ccHeader) baseHeaders.push(`Cc: ${ccHeader}`);
  if (bccHeader) baseHeaders.push(`Bcc: ${bccHeader}`);
  baseHeaders.push(`Subject: ${subject}`);

  const bodyText =
    typeof body === 'string' ? body : body?.content || body?.summary || JSON.stringify(body || '', null, 2);
  const validAttachments = Array.isArray(attachments)
    ? attachments.filter((a) => a && (a.content !== undefined || a.name || a.filename))
    : [];

  if (validAttachments.length === 0) {
    return [...baseHeaders, 'Content-Type: text/plain; charset="UTF-8"', '', bodyText].join('\r\n');
  }

  const boundary = `fp_mail_${Date.now()}`;
  const parts = [
    ...baseHeaders,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
  ];
  for (const att of validAttachments) {
    const filename = String(att.name || att.filename || 'attachment.txt').replace(/[\r\n"]/g, '');
    const mimeType = String(att.mimeType || 'text/plain').replace(/[\r\n]/g, '');
    const attContent =
      typeof att.content === 'string' ? att.content : JSON.stringify(att.content ?? '', null, 2);
    const b64 = Buffer.from(attContent, 'utf8').toString('base64');
    parts.push(
      `--${boundary}`,
      `Content-Type: ${mimeType}; charset="UTF-8"; name="${filename}"`,
      `Content-Disposition: attachment; filename="${filename}"`,
      'Content-Transfer-Encoding: base64',
      '',
      b64
    );
  }
  parts.push(`--${boundary}--`);
  return parts.join('\r\n');
}

/**
 * Fetches a file (or default README) from GitHub REST API and decodes Base64 content to UTF-8.
 * Automatically resolves `owner` from `/user` when `repository` omits the owner prefix.
 */
export async function fetchGitHubFileContent({ accessToken, repository, path = 'README.md', ref }) {
  const ghHeaders = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'FlowPilot-AI',
  };
  let repoSlug = String(repository || '').trim().replace(/^\/+|\/+$/g, '');
  if (repoSlug && !repoSlug.includes('/')) {
    const userRes = await fetch('https://api.github.com/user', {
      headers: ghHeaders,
      signal: AbortSignal.timeout(10000),
    });
    const userData = await userRes.json().catch(() => ({}));
    if (userRes.ok && userData.login) {
      repoSlug = `${userData.login}/${repoSlug}`;
    }
  }
  const rawPath = String(path || 'README.md').trim().replace(/^\/+/, '');
  const isReadme = /^readme(\.[a-z0-9]+)?$/i.test(rawPath);
  const refQs = ref ? `?ref=${encodeURIComponent(String(ref))}` : '';
  const endpoint = isReadme
    ? `https://api.github.com/repos/${repoSlug}/readme${refQs}`
    : `https://api.github.com/repos/${repoSlug}/contents/${rawPath.split('/').map(encodeURIComponent).join('/')}${refQs}`;
  const res = await fetch(endpoint, { headers: ghHeaders, signal: AbortSignal.timeout(15000) });
  const fileData = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(fileData.message || `GitHub API error (${res.status}) for ${repoSlug}/${rawPath}`);
  }
  const decodedContent =
    fileData.encoding === 'base64' && fileData.content
      ? Buffer.from(String(fileData.content).replace(/\n/g, ''), 'base64').toString('utf8')
      : fileData.content || '';
  return {
    repository: repoSlug,
    path: fileData.path || rawPath,
    name: fileData.name || rawPath,
    sha: fileData.sha || null,
    size: fileData.size ?? decodedContent.length,
    html_url: fileData.html_url || null,
    content: decodedContent,
  };
}

export function getWorkerRefreshConfig(provider) {
  const o = workerConfig.oauth || {};
  const map = {
    google: {
      url: 'https://oauth2.googleapis.com/token',
      clientId: workerConfig.google.clientId,
      clientSecret: workerConfig.google.clientSecret,
    },
    github: {
      url: 'https://github.com/login/oauth/access_token',
      clientId: o.github?.clientId,
      clientSecret: o.github?.clientSecret,
    },
    notion: {
      url: 'https://api.notion.com/v1/oauth/token',
      clientId: o.notion?.clientId,
      clientSecret: o.notion?.clientSecret,
      basic: true,
    },
    zoom: { url: 'https://zoom.us/oauth/token', clientId: o.zoom?.clientId, clientSecret: o.zoom?.clientSecret, basic: true },
    zoho_crm: {
      url: `${(o.zoho?.accountsUrl || 'https://accounts.zoho.in').replace(/\/$/, '')}/oauth/v2/token`,
      clientId: o.zoho?.clientId,
      clientSecret: o.zoho?.clientSecret,
    },
    zoho_books: {
      url: `${(o.zoho?.accountsUrl || 'https://accounts.zoho.in').replace(/\/$/, '')}/oauth/v2/token`,
      clientId: o.zoho?.clientId,
      clientSecret: o.zoho?.clientSecret,
    },
    box: { url: 'https://api.box.com/oauth2/token', clientId: o.box?.clientId, clientSecret: o.box?.clientSecret },
    gitlab: {
      url: `${(o.gitlab?.baseUrl || 'https://gitlab.com').replace(/\/$/, '')}/oauth/token`,
      clientId: o.gitlab?.clientId,
      clientSecret: o.gitlab?.clientSecret,
    },
    asana: { url: 'https://app.asana.com/-/oauth_token', clientId: o.asana?.clientId, clientSecret: o.asana?.clientSecret },
    bitbucket: {
      url: 'https://bitbucket.org/site/oauth2/access_token',
      clientId: o.bitbucket?.clientId,
      clientSecret: o.bitbucket?.clientSecret,
      basic: true,
    },
    netlify: {
      url: 'https://api.netlify.com/oauth/token',
      clientId: o.netlify?.clientId,
      clientSecret: o.netlify?.clientSecret,
    },
    hubspot: {
      url: 'https://api.hubapi.com/oauth/v1/token',
      clientId: o.hubspot?.clientId,
      clientSecret: o.hubspot?.clientSecret,
    },
    miro: {
      url: 'https://api.miro.com/v1/oauth/token',
      clientId: o.miro?.clientId,
      clientSecret: o.miro?.clientSecret,
    },
    vercel: {
      url: 'https://api.vercel.com/v2/oauth/access_token',
      clientId: o.vercel?.clientId,
      clientSecret: o.vercel?.clientSecret,
      basic: true,
    },
  };
  return map[provider] || null;
}

async function refreshProviderAccessToken(workspaceId, integrationId, provider, creds) {
  const cfg = getWorkerRefreshConfig(provider);
  const isVercelClientCreds = provider === 'vercel' && creds?.installationId && !creds?.refreshToken;
  if (!cfg || (!creds?.refreshToken && !isVercelClientCreds) || !cfg.clientId || !cfg.clientSecret) {
    return null;
  }
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  const form = isVercelClientCreds
    ? new URLSearchParams({
        grant_type: 'client_credentials',
        installation_id: String(creds.installationId),
      })
    : new URLSearchParams({ refresh_token: creds.refreshToken, grant_type: 'refresh_token' });
  if (cfg.basic) {
    headers.Authorization = `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}`;
  } else {
    form.set('client_id', cfg.clientId);
    form.set('client_secret', cfg.clientSecret);
  }
  const res = await fetch(cfg.url, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    logger.warn({ provider, integrationId, status: res.status, error: data.error || data.error_description || 'refresh_failed' }, 'Worker OAuth token refresh failed');
    return null;
  }

  const updatedCreds = {
    ...creds,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || creds.refreshToken || null,
  };
  const encrypted = encryptCredentialDoc(updatedCreds);
  const db = await getMongoDb();
  await db.collection('credential_vault').updateOne(
    { integrationId, workspaceId },
    { $set: { ...encrypted, updatedAt: new Date() } }
  );
  const expiresAt = data.expires_in
    ? new Date(Date.now() + Number(data.expires_in) * 1000)
    : isVercelClientCreds
      ? new Date(Date.now() + 3600 * 1000)
      : null;
  const pool = getTidbPool();
  await pool.query(
    'UPDATE integrations SET token_expires_at = ?, last_synced_at = UTC_TIMESTAMP(3), last_error = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
    [expiresAt, integrationId]
  );
  return updatedCreds;
}

export async function findConnectedIntegration({ pool, workspaceId, provider, preferredId }) {
  const baseSql =
    'SELECT id, connection_status, access_mode, allowed_permissions_json, token_expires_at FROM integrations WHERE workspace_id = ? AND connection_status = "connected"';

  if (preferredId) {
    const [byId] = await pool.query(`${baseSql} AND id = ? LIMIT 1`, [workspaceId, preferredId]);
    if (byId.length > 0) return byId[0];
  }

  if (provider) {
    const [byProvider] = await pool.query(`${baseSql} AND provider = ? ORDER BY updated_at DESC LIMIT 1`, [
      workspaceId,
      provider,
    ]);
    if (byProvider.length > 0) return byProvider[0];
  }

  return null;
}

export async function resolveIntegrationContext(workspaceId, provider, integrationId, nodeType, config = {}) {
  const pool = getTidbPool();
  const preferredId = config?.integrationId || integrationId;
  const integration = await findConnectedIntegration({ pool, workspaceId, provider, preferredId });

  if (!integration) {
    throw new AppError(
      ERROR_CODES.INTEGRATION_NOT_CONFIGURED,
      `No connected "${provider}" integration found for this workspace`,
      400
    );
  }

  const nodeDef = nodeType ? getNodeDefinition(nodeType) : null;
  const permCheck = isNodeAllowedByPermissions({
    nodeType,
    nodeDef,
    config,
    accessMode: integration.access_mode,
    allowedPermissions: integration.allowed_permissions_json,
  });
  if (!permCheck.allowed) {
    throw new AppError(ERROR_CODES.FORBIDDEN, permCheck.reason, 403);
  }

  const db = await getMongoDb();
  const doc = await db.collection('credential_vault').findOne({
    integrationId: integration.id,
    workspaceId,
  });
  if (!doc) {
    throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, 'Stored credentials missing for integration', 400);
  }
  let creds = decryptCredentialDoc(doc);

  if (creds.refreshToken || (provider === 'vercel' && creds.installationId)) {
    const exp = integration.token_expires_at ? new Date(integration.token_expires_at).getTime() : 0;
    if (!exp || exp - Date.now() < 120000) {
      const refreshed = await refreshProviderAccessToken(workspaceId, integration.id, provider, creds);
      if (refreshed) creds = refreshed;
    }
  }
  return { creds, integration };
}

async function resolveIntegrationToken(workspaceId, provider, integrationId, nodeType, config = {}) {
  const { creds } = await resolveIntegrationContext(workspaceId, provider, integrationId, nodeType, config);
  return creds;
}

async function callGoogleApi(url, accessToken, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const supportsRetry = options.supportsRetry ?? (method === 'GET');
  return providerFetch(
    url,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    },
    {
      provider: 'Google',
      operation: url.split('?')[0].split('/').slice(-2).join('/'),
      supportsRetry,
      timeoutMs: options.timeoutMs || 20000,
    }
  );
}

export async function executeNodeAction({ node, context, workspaceId, runId }) {
  const config = interpolateTemplates(node.config || {}, context);

  // 1. Triggers
  if (node.type.startsWith('trigger.')) {
    return { output: context.input || {}, selectedPort: 'output' };
  }

  // 2. Logic nodes
  if (node.type === 'logic.if_else') {
    const passed = evaluateCondition(config.condition, context);
    return { output: { passed }, selectedPort: passed ? 'true' : 'false' };
  }
  if (node.type === 'logic.filter') {
    const passed = evaluateCondition(config.condition, context);
    return { output: { passed }, selectedPort: passed ? 'output' : null };
  }
  if (node.type === 'logic.switch') {
    const val = resolvePath(context, config.expression);
    const matched = (config.cases || []).find((c) => {
      if (c.condition && typeof c.condition === 'object') {
        return evaluateCondition(c.condition, context);
      }
      return c.value === val || (c.value !== undefined && val !== undefined && String(c.value) === String(val));
    });
    return { output: { value: val }, selectedPort: matched ? matched.port : 'default' };
  }

  // 3. Data nodes
  if (node.type === 'data.transform') {
    return { output: config.mapping || {}, selectedPort: 'output' };
  }
  if (node.type === 'data.format') {
    return { output: { text: config.template }, selectedPort: 'output' };
  }
  if (node.type === 'data.set_variable') {
    context.variables[config.name] = config.value;
    return { output: { [config.name]: config.value }, selectedPort: 'output' };
  }
  if (node.type === 'data.merge') {
    const mode = config.mode || 'snapshot';
    if (mode === 'append') {
      const a = Array.isArray(config.inputA) ? config.inputA : resolvePath(context, config.inputAPath) || [];
      const b = Array.isArray(config.inputB) ? config.inputB : resolvePath(context, config.inputBPath) || [];
      const merged = [...(Array.isArray(a) ? a : [a]), ...(Array.isArray(b) ? b : [b])];
      return { output: { items: merged, count: merged.length }, selectedPort: 'output' };
    }
    if (mode === 'combine_by_position') {
      const a = Array.isArray(config.inputA) ? config.inputA : resolvePath(context, config.inputAPath) || [];
      const b = Array.isArray(config.inputB) ? config.inputB : resolvePath(context, config.inputBPath) || [];
      const len = Math.max(Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0);
      const merged = [];
      for (let i = 0; i < len; i++) {
        merged.push({ ...(typeof a[i] === 'object' ? a[i] : { a: a[i] }), ...(typeof b[i] === 'object' ? b[i] : { b: b[i] }) });
      }
      return { output: { items: merged, count: merged.length }, selectedPort: 'output' };
    }
    if (mode === 'combine_by_field' && config.matchField) {
      const a = Array.isArray(config.inputA) ? config.inputA : resolvePath(context, config.inputAPath) || [];
      const b = Array.isArray(config.inputB) ? config.inputB : resolvePath(context, config.inputBPath) || [];
      const bMap = new Map((Array.isArray(b) ? b : []).map((row) => [row?.[config.matchField], row]));
      const merged = (Array.isArray(a) ? a : []).map((row) => ({ ...row, ...(bMap.get(row?.[config.matchField]) || {}) }));
      return { output: { items: merged, count: merged.length }, selectedPort: 'output' };
    }
    return { output: { ...context.nodes }, selectedPort: 'output' };
  }
  if (node.type === 'data.split') {
    const raw = resolvePath(context, config.path);
    const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(config.delimiter || '\n') : [];
    return { output: { items }, selectedPort: 'output' };
  }
  if (node.type === 'data.filter') {
    const items = resolvePath(context, config.itemsPath);
    const filtered = Array.isArray(items)
      ? items.filter((item) => evaluateCondition(config.condition, { ...context, item }))
      : [];
    return { output: { items: filtered }, selectedPort: 'output' };
  }
  if (node.type === 'data.map') {
    const items = resolvePath(context, config.itemsPath);
    const mapped = Array.isArray(items)
      ? items.map((item) => interpolateTemplates(config.itemMapping, { ...context, item }))
      : [];
    return { output: { items: mapped }, selectedPort: 'output' };
  }

  // 4. HTTP Request (with SSRF guard)
  if (node.type === 'http.request') {
    const safeUrl = await assertSafeOutboundUrl(config.url);
    try {
      const res = await fetch(safeUrl, {
        method: config.method || 'GET',
        headers: config.headers || {},
        body: ['POST', 'PUT', 'PATCH'].includes(config.method) && config.body ? JSON.stringify(config.body) : undefined,
        signal: AbortSignal.timeout(config.timeoutMs || 15000),
      });
      if (!res.ok) {
        httpNodeFailuresTotal.inc({ error_type: res.status >= 500 ? 'http_5xx' : 'http_4xx' });
      }
      const text = await res.text();
      let parsedBody = text;
      try {
        parsedBody = JSON.parse(text);
      } catch {
        // keep text
      }
      return {
        output: { status: res.status, ok: res.ok, body: parsedBody },
        selectedPort: 'output',
      };
    } catch (err) {
      const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      httpNodeFailuresTotal.inc({ error_type: isTimeout ? 'timeout' : 'network_error' });
      throw err;
    }
  }

  // 5. AI nodes (delegated to internal AI service, optionally using workspace Gemini/Groq key)
  if (node.type.startsWith('ai.')) {
    let providerOverride;
    let apiKeyOverride;
    let modelOverride = config.model || undefined;
    if (config.aiProvider === 'google_gemini' || config.aiProvider === 'groq') {
      const { creds } = await resolveIntegrationContext(
        workspaceId,
        config.aiProvider,
        config.integrationId || node.integrationId,
        null
      );
      providerOverride = config.aiProvider;
      apiKeyOverride = creds.apiKey || creds.accessToken;
      if (!modelOverride && creds.defaultModel) modelOverride = creds.defaultModel;
    }

    const res = await fetch(`${workerConfig.aiServiceUrl}/internal/v1/nodes/execute`, {
      method: 'POST',
      headers: injectWorkerTraceHeaders({
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': workerConfig.internalServiceToken,
      }),
      body: JSON.stringify({
        nodeType: node.type,
        config,
        input: context.lastOutput || context.input,
        workspaceId,
        runId,
        providerOverride,
        modelOverride,
        apiKeyOverride,
      }),
      signal: AbortSignal.timeout(45000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || `AI node execution failed (${res.status})`);
    }
    return { output: data.output, selectedPort: 'output' };
  }

  // 6. Browser automation nodes (delegated to isolated browser-worker)
  if (node.type.startsWith('browser.')) {
    const pwStart = process.hrtime.bigint();
    try {
      const res = await fetch(`${workerConfig.browserWorkerUrl}/internal/v1/browser/execute`, {
        method: 'POST',
        headers: injectWorkerTraceHeaders({
          'Content-Type': 'application/json',
          'X-Internal-Service-Token': workerConfig.internalServiceToken,
        }),
        body: JSON.stringify({ runId, workspaceId, nodeId: node.id, nodeType: node.type, config }),
        signal: AbortSignal.timeout(35000),
      });
      const data = await res.json().catch(() => ({}));
      const dur = Number(process.hrtime.bigint() - pwStart) / 1e9;
      if (!res.ok) {
        playwrightDurationSeconds.observe({ action: node.type, result: 'error' }, dur);
        playwrightFailuresTotal.inc({ action: node.type, error_type: `http_${res.status}` });
        throw new Error(data.error || `Browser node failed (${res.status})`);
      }
      playwrightDurationSeconds.observe({ action: node.type, result: 'success' }, dur);
      return { output: data.output, selectedPort: 'output' };
    } catch (err) {
      if (!String(err.message || '').startsWith('Browser node failed')) {
        const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
        playwrightDurationSeconds.observe({ action: node.type, result: 'error' }, Number(process.hrtime.bigint() - pwStart) / 1e9);
        playwrightFailuresTotal.inc({ action: node.type, error_type: isTimeout ? 'timeout' : 'network_error' });
      }
      throw err;
    }
  }

  // 7. Integration nodes (uniformly metered across all native & catalog providers)
  const nodeDef = getNodeDefinition(node.type);
  const providerName =
    nodeDef?.provider ||
    (/^(gmail|sheets|calendar|drive|docs|forms)\./.test(node.type)
      ? 'google'
      : node.type.includes('.')
        ? node.type.split('.')[0]
        : 'unknown');
  const intStartNs = process.hrtime.bigint();
  try {
    const res = await executeIntegrationNodeAction({ node, config, context, workspaceId, nodeDef });
    integrationRequestsTotal.inc({ provider: providerName, operation: node.type, result: 'success' });
    integrationDurationSeconds.observe(
      { provider: providerName, operation: node.type },
      Number(process.hrtime.bigint() - intStartNs) / 1e9
    );
    return res;
  } catch (err) {
    integrationRequestsTotal.inc({ provider: providerName, operation: node.type, result: 'error' });
    integrationDurationSeconds.observe(
      { provider: providerName, operation: node.type },
      Number(process.hrtime.bigint() - intStartNs) / 1e9
    );
    integrationErrorsTotal.inc({ provider: providerName, error_type: classifyErrorCategory(err) });
    throw err;
  }
}

export async function enrichGmailListMessages(rawMessages, accessToken, googleApiFn = callGoogleApi) {
  const detailed = await Promise.all(
    rawMessages.slice(0, 15).map(async (msg) => {
      try {
        const meta = await googleApiFn(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msg.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
          accessToken
        );
        const hdrs = Object.fromEntries(
          (meta.payload?.headers || []).map((h) => [String(h.name || '').toLowerCase(), h.value || ''])
        );
        return {
          id: msg.id,
          threadId: msg.threadId,
          subject: hdrs.subject || '(no subject)',
          from: hdrs.from || '',
          date: hdrs.date || '',
          snippet: meta.snippet || '',
        };
      } catch {
        return msg;
      }
    })
  );
  const summaryText = detailed
    .map((m, idx) => `${idx + 1}. ${m.subject || '(no subject)'} | From: ${m.from || 'unknown'} | ${m.snippet || ''}`)
    .join('\n');
  return { messages: detailed, count: detailed.length, summaryText };
}

async function executeIntegrationNodeAction({ node, config, context, workspaceId, nodeDef }) {
  if (node.type === 'gmail.list_messages') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const params = new URLSearchParams({ maxResults: String(config.maxResults || 10) });
    const labelIds = Array.isArray(config.labelIds) ? config.labelIds.filter(Boolean) : [];
    const hasSpamOrTrashLabel = labelIds.includes('SPAM') || labelIds.includes('TRASH');
    const rawQuery = config.query ? String(config.query).trim() : '';
    // Avoid contradictory default in:inbox when labelIds targets SPAM or TRASH
    const effectiveQuery =
      rawQuery && !(hasSpamOrTrashLabel && rawQuery === 'in:inbox')
        ? rawQuery
        : hasSpamOrTrashLabel
          ? ''
          : 'in:inbox';
    if (effectiveQuery) params.set('q', effectiveQuery);
    for (const lbl of labelIds) {
      params.append('labelIds', lbl);
    }
    if (
      config.includeSpamTrash ||
      hasSpamOrTrashLabel ||
      /\bin:(spam|trash|anywhere)\b/i.test(effectiveQuery)
    ) {
      params.set('includeSpamTrash', 'true');
    }
    const maxPages = config.fetchAll ? Math.min(Math.max(Number(config.maxPages || 3), 1), 10) : 1;
    let pageToken = null;
    let pagesFetched = 0;
    let lastPageData = {};
    const allMessages = [];
    do {
      const pageParams = new URLSearchParams(params);
      if (pageToken) pageParams.set('pageToken', pageToken);
      lastPageData = await callGoogleApi(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${pageParams.toString()}`,
        creds.accessToken
      );
      if (Array.isArray(lastPageData.messages)) allMessages.push(...lastPageData.messages);
      pageToken = lastPageData.nextPageToken || null;
      pagesFetched += 1;
    } while (pageToken && pagesFetched < maxPages);

    if (config.includeDetails !== false && allMessages.length > 0) {
      const enriched = await enrichGmailListMessages(allMessages, creds.accessToken);
      return { output: { ...lastPageData, ...enriched, pagesFetched }, selectedPort: 'output' };
    }
    return { output: { ...lastPageData, messages: allMessages, count: allMessages.length, pagesFetched }, selectedPort: 'output' };
  }

  if (node.type === 'gmail.delete_messages') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    let ids = [];

    if (Array.isArray(config.messageIds) && config.messageIds.length > 0) {
      ids = config.messageIds.map((m) => (typeof m === 'string' ? m : m?.id)).filter(Boolean);
    } else if (config.messageIdsPath) {
      const resolved = resolvePath(context, config.messageIdsPath);
      if (Array.isArray(resolved)) {
        ids = resolved.map((m) => (typeof m === 'string' ? m : m?.id)).filter(Boolean);
      }
    } else if (config.query) {
      const listParams = new URLSearchParams({
        q: String(config.query),
        maxResults: String(config.maxResults || 50),
        includeSpamTrash: 'true',
      });
      const listed = await callGoogleApi(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${listParams.toString()}`,
        creds.accessToken
      );
      ids = (listed.messages || []).map((m) => m.id).filter(Boolean);
    }

    if (ids.length === 0) {
      return { output: { deletedCount: 0, messageIds: [], mode: 'noop' }, selectedPort: 'output' };
    }

    try {
      if (config.permanent) {
        await callGoogleApi(
          'https://gmail.googleapis.com/gmail/v1/users/me/messages/batchDelete',
          creds.accessToken,
          { method: 'POST', body: JSON.stringify({ ids }) }
        );
        return { output: { deletedCount: ids.length, messageIds: ids, mode: 'permanent_delete' }, selectedPort: 'output' };
      }

      await callGoogleApi(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify',
        creds.accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ ids, addLabelIds: ['TRASH'], removeLabelIds: ['SPAM', 'INBOX'] }),
        }
      );
      return { output: { deletedCount: ids.length, messageIds: ids, mode: 'moved_to_trash' }, selectedPort: 'output' };
    } catch (err) {
      const msg = String(err.message || '');
      if (/insufficient|permission|scope/i.test(msg)) {
        throw new Error(
          `${msg} — Please disconnect and reconnect Google Workspace on the Integrations page to grant Gmail modify permission.`
        );
      }
      throw err;
    }
  }

  if (node.type === 'gmail.read_message') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const data = await callGoogleApi(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(config.messageId)}?format=${encodeURIComponent(config.format || 'full')}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'gmail.send_email') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const toList = normalizeEmailRecipients(config.recipientsPath ? resolvePath(context, config.recipientsPath) : config.to, context);
    const ccList = normalizeEmailRecipients(config.cc, context);
    const bccList = normalizeEmailRecipients(config.bcc, context);
    if (toList.length === 0) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'gmail.send_email requires at least one valid recipient email address', 400);
    }

    const sendIndividual = config.sendMode === 'individual' && toList.length > 1;
    if (sendIndividual) {
      const capped = toList.slice(0, 100);
      const results = [];
      for (let i = 0; i < capped.length; i += 5) {
        const chunk = capped.slice(i, i + 5);
        const batchRes = await Promise.all(
          chunk.map(async (recipient) => {
            try {
              const itemCtx = { ...context, recipient, item: recipient };
              const subj = String(interpolateTemplates(node.config?.subject ?? config.subject, itemCtx));
              const bodyVal = interpolateTemplates(node.config?.body ?? config.body, itemCtx);
              const rawEmail = buildGmailRawMessage({
                to: recipient,
                cc: ccList,
                bcc: bccList,
                subject: subj,
                body: bodyVal,
                attachments: config.attachments,
              });
              const encoded = Buffer.from(rawEmail).toString('base64url');
              const sent = await callGoogleApi(
                'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
                creds.accessToken,
                { method: 'POST', body: JSON.stringify({ raw: encoded }) }
              );
              return { recipient, status: 'sent', id: sent.id, threadId: sent.threadId };
            } catch (err) {
              return { recipient, status: 'failed', error: err.message };
            }
          })
        );
        results.push(...batchRes);
      }
      const sentCount = results.filter((r) => r.status === 'sent').length;
      const failedCount = results.length - sentCount;
      if (sentCount === 0 && failedCount > 0) {
        throw new Error(results[0].error || 'Failed to send emails to all recipients');
      }
      return {
        output: { mode: 'individual', sentCount, failedCount, recipients: capped, results },
        selectedPort: 'output',
      };
    }

    const rawEmail = buildGmailRawMessage({
      to: toList,
      cc: ccList,
      bcc: bccList,
      subject: config.subject,
      body: config.body,
      attachments: config.attachments,
    });
    const encoded = Buffer.from(rawEmail).toString('base64url');
    const data = await callGoogleApi(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      creds.accessToken,
      { method: 'POST', body: JSON.stringify({ raw: encoded }) }
    );
    return { output: { ...data, mode: 'batch', recipientCount: toList.length, recipients: toList }, selectedPort: 'output' };
  }

  if (node.type === 'gmail.create_draft') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const toList = normalizeEmailRecipients(config.to, context);
    const rawEmail = buildGmailRawMessage({
      to: toList.length > 0 ? toList : config.to,
      cc: normalizeEmailRecipients(config.cc, context),
      bcc: normalizeEmailRecipients(config.bcc, context),
      subject: config.subject,
      body: config.body || '',
      attachments: config.attachments,
    });
    const encoded = Buffer.from(rawEmail).toString('base64url');
    const data = await callGoogleApi(
      'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
      creds.accessToken,
      { method: 'POST', body: JSON.stringify({ message: { raw: encoded } }) }
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'sheets.read_values') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const data = await callGoogleApi(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(config.range)}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'sheets.append_rows') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const data = await callGoogleApi(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(config.range)}:append?valueInputOption=USER_ENTERED`,
      creds.accessToken,
      { method: 'POST', body: JSON.stringify({ values: config.values || [] }) }
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'sheets.update_cells') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const data = await callGoogleApi(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(config.range)}?valueInputOption=USER_ENTERED`,
      creds.accessToken,
      { method: 'PUT', body: JSON.stringify({ values: config.values || [] }) }
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'calendar.list_events') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const calId = encodeURIComponent(config.calendarId || 'primary');
    const data = await callGoogleApi(
      `https://www.googleapis.com/calendar/v3/calendars/${calId}/events?maxResults=${config.maxResults || 10}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'calendar.create_event') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const calId = encodeURIComponent(config.calendarId || 'primary');
    const data = await callGoogleApi(
      `https://www.googleapis.com/calendar/v3/calendars/${calId}/events`,
      creds.accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          summary: config.summary,
          description: config.description || '',
          start: { dateTime: config.startTime },
          end: { dateTime: config.endTime },
        }),
      }
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'github.list_repositories') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const res = await fetch('https://api.github.com/user/repos?per_page=100&sort=updated', {
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'FlowPilot-AI',
      },
      signal: AbortSignal.timeout(15000),
    });
    const repos = await res.json();
    if (!res.ok) throw new Error(repos.message || `GitHub API error (${res.status})`);
    const summaryRepos = Array.isArray(repos)
      ? repos.map((r) => ({
          name: r.name,
          full_name: r.full_name,
          description: r.description,
          language: r.language,
          private: r.private,
          stars: r.stargazers_count,
          forks: r.forks_count,
          open_issues: r.open_issues_count,
          url: r.html_url,
          updated_at: r.updated_at,
        }))
      : repos;
    return { output: { count: summaryRepos.length, repositories: summaryRepos }, selectedPort: 'output' };
  }

  if (node.type === 'drive.upload_file') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const metadata = { name: config.name || 'FlowPilot-Report', mimeType: config.mimeType || 'text/plain' };
    const folderRef = config.folderId || config.folderName;
    if (folderRef && typeof folderRef === 'string') {
      if (/^[a-zA-Z0-9_-]{20,}$/.test(folderRef) && !folderRef.includes(' ')) {
        metadata.parents = [folderRef];
      } else {
        const q = encodeURIComponent(`name='${folderRef.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
        const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
          headers: { Authorization: `Bearer ${creds.accessToken}` },
          signal: AbortSignal.timeout(10000),
        });
        const searchData = await searchRes.json().catch(() => ({}));
        if (searchData.files?.length > 0) {
          metadata.parents = [searchData.files[0].id];
        } else {
          const createFolderRes = await fetch('https://www.googleapis.com/drive/v3/files', {
            method: 'POST',
            headers: { Authorization: `Bearer ${creds.accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: folderRef, mimeType: 'application/vnd.google-apps.folder' }),
            signal: AbortSignal.timeout(10000),
          });
          const folderData = await createFolderRes.json().catch(() => ({}));
          if (createFolderRes.ok && folderData.id) {
            metadata.parents = [folderData.id];
          }
        }
      }
    }
    const rawContent =
      typeof config.content === 'string'
        ? config.content
        : config.content?.summary || config.content?.text || JSON.stringify(config.content || '', null, 2);
    const boundary = `flowpilot_${Date.now()}`;
    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(metadata),
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      '',
      rawContent,
      `--${boundary}--`,
    ].join('\r\n');
    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message || `Google Drive API error (${res.status})`);
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'drive.list_files') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const params = new URLSearchParams({
      pageSize: String(Math.min(Number(config.pageSize || 20), 100)),
      fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink)',
    });
    if (config.query) params.set('q', String(config.query));
    const maxPages = config.fetchAll ? Math.min(Math.max(Number(config.maxPages || 3), 1), 10) : 1;
    let pageToken = null;
    let pagesFetched = 0;
    const files = [];
    do {
      const p = new URLSearchParams(params);
      if (pageToken) p.set('pageToken', pageToken);
      const data = await callGoogleApi(`https://www.googleapis.com/drive/v3/files?${p.toString()}`, creds.accessToken);
      if (Array.isArray(data.files)) files.push(...data.files);
      pageToken = data.nextPageToken || null;
      pagesFetched += 1;
    } while (pageToken && pagesFetched < maxPages);
    return { output: { files, count: files.length, pagesFetched }, selectedPort: 'output' };
  }

  if (node.type === 'docs.create_document') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const doc = await callGoogleApi('https://docs.googleapis.com/v1/documents', creds.accessToken, {
      method: 'POST',
      body: JSON.stringify({ title: config.title || 'Untitled FlowPilot Document' }),
    });
    if (config.content && doc.documentId) {
      const text = typeof config.content === 'string' ? config.content : JSON.stringify(config.content, null, 2);
      await callGoogleApi(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(doc.documentId)}:batchUpdate`,
        creds.accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [{ insertText: { location: { index: 1 }, text } }],
          }),
        }
      );
    }
    return {
      output: {
        documentId: doc.documentId,
        title: doc.title,
        url: `https://docs.google.com/document/d/${doc.documentId}/edit`,
      },
      selectedPort: 'output',
    };
  }

  if (node.type === 'docs.get_document') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const file = await resolveGoogleDocFile(config.documentId, creds.accessToken);
    const docId = file.id;

    if (
      file.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      file.mimeType === 'text/plain' ||
      file.mimeType === 'text/csv'
    ) {
      const dlRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${creds.accessToken}` },
          signal: AbortSignal.timeout(25000),
        }
      );
      if (!dlRes.ok) {
        const errTxt = await dlRes.text().catch(() => '');
        throw new Error(`Google Drive download failed (${dlRes.status}): ${errTxt.slice(0, 200)}`);
      }
      const buf = Buffer.from(await dlRes.arrayBuffer());
      const text =
        file.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          ? extractTextFromDocxZip(buf)
          : buf.toString('utf8');
      const emails = normalizeEmailRecipients(text);
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      return {
        output: {
          documentId: docId,
          title: file.name || config.documentId,
          mimeType: file.mimeType,
          text,
          content: text,
          emails,
          lines,
        },
        selectedPort: 'output',
      };
    }

    const doc = await callGoogleApi(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`,
      creds.accessToken
    );
    const textParts = [];
    const extractStructural = (elements = []) => {
      for (const elem of elements) {
        if (elem.paragraph) {
          for (const pElem of elem.paragraph.elements || []) {
            if (pElem.textRun?.content) textParts.push(pElem.textRun.content);
          }
        } else if (elem.table) {
          for (const row of elem.table.tableRows || []) {
            for (const cell of row.tableCells || []) {
              extractStructural(cell.content || []);
            }
          }
        }
      }
    };
    extractStructural(doc.body?.content || []);
    const text = textParts.join('');
    const emails = normalizeEmailRecipients(text);
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return {
      output: {
        documentId: doc.documentId,
        title: doc.title,
        revisionId: doc.revisionId,
        text,
        content: text,
        emails,
        lines,
      },
      selectedPort: 'output',
    };
  }

  if (node.type === 'docs.append_text') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const doc = await callGoogleApi(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(config.documentId)}`,
      creds.accessToken
    );
    const content = doc.body?.content || [];
    const lastEndIndex = content.length > 0 ? Math.max(1, (content[content.length - 1].endIndex || 2) - 1) : 1;
    const text = typeof config.text === 'string' ? config.text : JSON.stringify(config.text, null, 2);
    const updated = await callGoogleApi(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(config.documentId)}:batchUpdate`,
      creds.accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [{ insertText: { location: { index: lastEndIndex }, text } }],
        }),
      }
    );
    return { output: { documentId: doc.documentId, replies: updated.replies || [] }, selectedPort: 'output' };
  }

  if (node.type === 'forms.create_form') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const info = { title: config.title || 'Untitled Form' };
    if (config.documentTitle) info.documentTitle = config.documentTitle;
    const data = await callGoogleApi('https://forms.googleapis.com/v1/forms', creds.accessToken, {
      method: 'POST',
      body: JSON.stringify({ info }),
    });
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'forms.get_form') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const data = await callGoogleApi(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(config.formId)}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'forms.list_responses') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type, config);
    const pageSize = Math.min(Number(config.pageSize || 50), 200);
    const data = await callGoogleApi(
      `https://forms.googleapis.com/v1/forms/${encodeURIComponent(config.formId)}/responses?pageSize=${pageSize}`,
      creds.accessToken
    );
    return { output: { responses: data.responses || [], count: (data.responses || []).length }, selectedPort: 'output' };
  }

  if (node.type === 'github.get_file') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const output = await fetchGitHubFileContent({
      accessToken: creds.accessToken,
      repository: config.repository,
      path: config.path,
      ref: config.ref,
    });
    return { output, selectedPort: 'output' };
  }

  if (node.type === 'github.list_issues') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const perPage = Math.min(Math.max(Number(config.perPage || 30), 1), 100);
    const maxPages = config.fetchAll ? Math.min(Math.max(Number(config.maxPages || 5), 1), 10) : 1;
    const allIssues = [];
    let pagesFetched = 0;
    for (let page = 1; page <= maxPages; page++) {
      const batch = await providerFetch(
        `https://api.github.com/repos/${config.repository}/issues?state=${encodeURIComponent(config.state || 'open')}&per_page=${perPage}&page=${page}`,
        {
          headers: {
            Authorization: `Bearer ${creds.accessToken}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'FlowPilot-AI',
          },
        },
        { provider: 'GitHub', operation: 'github.list_issues' }
      );
      pagesFetched += 1;
      if (!Array.isArray(batch) || batch.length === 0) break;
      allIssues.push(...batch);
      if (batch.length < perPage) break;
    }
    return { output: { issues: allIssues, count: allIssues.length, pagesFetched }, selectedPort: 'output' };
  }

  if (node.type === 'github.create_issue') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const res = await fetch(`https://api.github.com/repos/${config.repository}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'FlowPilot-AI',
      },
      body: JSON.stringify({ title: config.title, body: config.body || '' }),
      signal: AbortSignal.timeout(15000),
    });
    const issue = await res.json();
    if (!res.ok) throw new Error(issue.message || `GitHub API error (${res.status})`);
    return { output: issue, selectedPort: 'output' };
  }

  if (node.type === 'github.update_issue') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const patch = {};
    if (config.state !== undefined) patch.state = config.state;
    if (config.title !== undefined) patch.title = config.title;
    if (config.body !== undefined) patch.body = config.body;
    const res = await fetch(
      `https://api.github.com/repos/${config.repository}/issues/${encodeURIComponent(config.issueNumber)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'FlowPilot-AI',
        },
        body: JSON.stringify(patch),
        signal: AbortSignal.timeout(15000),
      }
    );
    const issue = await res.json();
    if (!res.ok) throw new Error(issue.message || `GitHub API error (${res.status})`);
    return { output: issue, selectedPort: 'output' };
  }

  if (node.type === 'github.list_pull_requests') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const perPage = Math.min(Math.max(Number(config.perPage || 30), 1), 100);
    const maxPages = config.fetchAll ? Math.min(Math.max(Number(config.maxPages || 5), 1), 10) : 1;
    const allPulls = [];
    let pagesFetched = 0;
    for (let page = 1; page <= maxPages; page++) {
      const batch = await providerFetch(
        `https://api.github.com/repos/${config.repository}/pulls?state=${encodeURIComponent(config.state || 'open')}&per_page=${perPage}&page=${page}`,
        {
          headers: {
            Authorization: `Bearer ${creds.accessToken}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'FlowPilot-AI',
          },
        },
        { provider: 'GitHub', operation: 'github.list_pull_requests' }
      );
      pagesFetched += 1;
      if (!Array.isArray(batch) || batch.length === 0) break;
      allPulls.push(...batch);
      if (batch.length < perPage) break;
    }
    return { output: { pullRequests: allPulls, count: allPulls.length, pagesFetched }, selectedPort: 'output' };
  }

  if (node.type === 'github.create_comment') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type, config);
    const res = await fetch(
      `https://api.github.com/repos/${config.repository}/issues/${encodeURIComponent(config.issueNumber)}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'FlowPilot-AI',
        },
        body: JSON.stringify({ body: String(config.body || '') }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const comment = await res.json();
    if (!res.ok) throw new Error(comment.message || `GitHub API error (${res.status})`);
    return { output: comment, selectedPort: 'output' };
  }

  if (node.type === 'slack.send_message') {
    const creds = await resolveIntegrationToken(workspaceId, 'slack', node.integrationId, node.type, config);
    const res = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ channel: config.channel, text: config.text }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Slack API error');
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'slack.list_channels') {
    const creds = await resolveIntegrationToken(workspaceId, 'slack', node.integrationId, node.type, config);
    const fetchChannels = async (types) => {
      const res = await fetch(
        `https://slack.com/api/conversations.list?types=${types}&exclude_archived=true&limit=200`,
        {
          headers: { Authorization: `Bearer ${creds.accessToken}` },
          signal: AbortSignal.timeout(15000),
        }
      );
      return res.json();
    };
    let data = await fetchChannels('public_channel,private_channel');
    if (!data.ok && data.error === 'missing_scope') {
      data = await fetchChannels('public_channel');
    }
    if (!data.ok) throw new Error(data.error || 'Slack API error');
    return { output: { channels: data.channels || [] }, selectedPort: 'output' };
  }

  if (node.type === 'notion.search_pages') {
    const creds = await resolveIntegrationToken(workspaceId, 'notion', node.integrationId, node.type, config);
    const res = await fetch('https://api.notion.com/v1/search', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: config.query || '' }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Notion API error');
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'notion.create_page') {
    const creds = await resolveIntegrationToken(workspaceId, 'notion', node.integrationId, node.type, config);
    const headers = {
      Authorization: `Bearer ${creds.accessToken}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    };
    const parentId = String(config.parentId || '').trim();
    let parent = { page_id: parentId };
    let titleProp = 'title';
    const dbProbe = await fetch(`https://api.notion.com/v1/databases/${encodeURIComponent(parentId)}`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (dbProbe.ok) {
      const dbMeta = await dbProbe.json().catch(() => ({}));
      const foundTitle = Object.entries(dbMeta.properties || {}).find(([, v]) => v?.type === 'title')?.[0];
      parent = { database_id: parentId };
      titleProp = foundTitle || 'Name';
    }
    const children = config.content
      ? [
          {
            object: 'block',
            type: 'paragraph',
            paragraph: { rich_text: [{ type: 'text', text: { content: String(config.content).slice(0, 2000) } }] },
          },
        ]
      : [];
    const res = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        parent,
        properties: { [titleProp]: { title: [{ text: { content: String(config.title || 'Untitled') } }] } },
        ...(children.length ? { children } : {}),
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Notion API error');
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'notion.query_database') {
    const creds = await resolveIntegrationToken(workspaceId, 'notion', node.integrationId, node.type, config);
    const res = await fetch(
      `https://api.notion.com/v1/databases/${encodeURIComponent(config.databaseId)}/query`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ page_size: 100 }),
        signal: AbortSignal.timeout(15000),
      }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Notion API error');
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'discord.send_message') {
    const integrationId = config.integrationId || node.integrationId;
    let token = process.env.DISCORD_BOT_TOKEN || '';
    if (!token || integrationId) {
      const creds = await resolveIntegrationToken(workspaceId, 'discord', integrationId, node.type, config);
      token = creds.botToken || creds.accessToken;
    }
    if (!token) {
      throw new AppError(ERROR_CODES.INTEGRATION_NOT_CONFIGURED, 'Discord bot token is not configured', 400);
    }
    const res = await fetch(`https://discord.com/api/v10/channels/${config.channelId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: config.content }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Discord API error');
    return { output: data, selectedPort: 'output' };
  }

  const providerHandler = nodeDef?.provider ? PROVIDER_EXECUTORS[nodeDef.provider] : null;
  if (providerHandler) {
    const { creds, integration } = await resolveIntegrationContext(
      workspaceId,
      nodeDef.provider,
      config.integrationId || node.integrationId,
      node.type,
      config
    );
    const output = await providerHandler(node.type, config, creds, integration, context.lastOutput ?? context.input ?? {});
    return { output, selectedPort: 'output' };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `No executor implemented for node type "${node.type}"`, 400);
}
