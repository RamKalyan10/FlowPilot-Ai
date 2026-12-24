import { AppError, ERROR_CODES, getNodeDefinition } from '@flowpilot/contracts';
import { getMongoDb, getTidbPool, decryptCredentialDoc, encryptCredentialDoc, workerConfig } from '../config.js';
import { interpolateTemplates, evaluateCondition, resolvePath } from '../engine/expression.js';
import { assertSafeOutboundUrl } from '../engine/ssrfGuard.js';

async function refreshGoogleAccessToken(workspaceId, integrationId, creds) {
  if (!creds?.refreshToken || !workerConfig.google.clientId || !workerConfig.google.clientSecret) {
    return null;
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: workerConfig.google.clientId,
      client_secret: workerConfig.google.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    return null;
  }

  const updatedCreds = { ...creds, accessToken: data.access_token };
  const encrypted = encryptCredentialDoc(updatedCreds);
  const db = await getMongoDb();
  await db.collection('credential_vault').updateOne(
    { integrationId, workspaceId },
    { $set: { ...encrypted, updatedAt: new Date() } }
  );
  const expiresAt = data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null;
  const pool = getTidbPool();
  await pool.query(
    'UPDATE integrations SET token_expires_at = ?, last_synced_at = UTC_TIMESTAMP(3), last_error = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
    [expiresAt, integrationId]
  );
  return updatedCreds;
}

async function resolveIntegrationToken(workspaceId, provider, integrationId, nodeType) {
  const pool = getTidbPool();
  let query = 'SELECT id, connection_status, access_mode, token_expires_at FROM integrations WHERE workspace_id = ? AND connection_status = "connected"';
  const params = [workspaceId];

  if (integrationId) {
    query += ' AND id = ?';
    params.push(integrationId);
  } else {
    query += ' AND provider = ?';
    params.push(provider);
  }
  query += ' LIMIT 1';

  const [rows] = await pool.query(query, params);
  if (rows.length === 0) {
    throw new AppError(
      ERROR_CODES.INTEGRATION_NOT_CONFIGURED,
      `No connected "${provider}" integration found for this workspace`,
      400
    );
  }

  const integration = rows[0];
  if (integration.access_mode === 'disabled') {
    throw new AppError(ERROR_CODES.FORBIDDEN, `Integration "${provider}" is disabled by workspace restrictions`, 403);
  }
  const nodeDef = nodeType ? getNodeDefinition(nodeType) : null;
  if (integration.access_mode === 'read_only' && nodeDef && nodeDef.riskCategory !== 'read_only') {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      `Integration "${provider}" is restricted to read-only mode; "${nodeType}" is blocked`,
      403
    );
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

  if (provider === 'google' && creds.refreshToken) {
    const exp = integration.token_expires_at ? new Date(integration.token_expires_at).getTime() : 0;
    if (!exp || exp - Date.now() < 120000) {
      const refreshed = await refreshGoogleAccessToken(workspaceId, integration.id, creds);
      if (refreshed) creds = refreshed;
    }
  }
  return creds;
}

async function callGoogleApi(url, accessToken, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `Google API error (${res.status})`);
  }
  return data;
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
    const matched = (config.cases || []).find((c) => c.value === val);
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
    const res = await fetch(safeUrl, {
      method: config.method || 'GET',
      headers: config.headers || {},
      body: ['POST', 'PUT', 'PATCH'].includes(config.method) && config.body ? JSON.stringify(config.body) : undefined,
      signal: AbortSignal.timeout(config.timeoutMs || 15000),
    });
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
  }

  // 5. AI nodes (delegated to internal AI service)
  if (node.type.startsWith('ai.')) {
    const res = await fetch(`${workerConfig.aiServiceUrl}/internal/v1/nodes/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': workerConfig.internalServiceToken,
      },
      body: JSON.stringify({
        nodeType: node.type,
        config,
        input: context.lastOutput || context.input,
        workspaceId,
        runId,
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
    const res = await fetch(`${workerConfig.browserWorkerUrl}/internal/v1/browser/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': workerConfig.internalServiceToken,
      },
      body: JSON.stringify({ runId, workspaceId, nodeId: node.id, nodeType: node.type, config }),
      signal: AbortSignal.timeout(35000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Browser node failed (${res.status})`);
    }
    return { output: data.output, selectedPort: 'output' };
  }

  // 7. Integration nodes
  if (node.type === 'gmail.list_messages') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type);
    const q = encodeURIComponent(config.query || 'in:inbox');
    const data = await callGoogleApi(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=${config.maxResults || 10}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'gmail.send_email') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type);
    const rawEmail = [
      `To: ${config.to}`,
      `Subject: ${config.subject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      config.body || '',
    ].join('\r\n');
    const encoded = Buffer.from(rawEmail).toString('base64url');
    const data = await callGoogleApi(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      creds.accessToken,
      { method: 'POST', body: JSON.stringify({ raw: encoded }) }
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'sheets.read_values') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type);
    const data = await callGoogleApi(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(config.range)}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'sheets.append_rows') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type);
    const data = await callGoogleApi(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(config.range)}:append?valueInputOption=USER_ENTERED`,
      creds.accessToken,
      { method: 'POST', body: JSON.stringify({ values: config.values || [] }) }
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'calendar.list_events') {
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type);
    const calId = encodeURIComponent(config.calendarId || 'primary');
    const data = await callGoogleApi(
      `https://www.googleapis.com/calendar/v3/calendars/${calId}/events?maxResults=${config.maxResults || 10}`,
      creds.accessToken
    );
    return { output: data, selectedPort: 'output' };
  }

  if (node.type === 'github.list_repositories') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type);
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
    const creds = await resolveIntegrationToken(workspaceId, 'google', node.integrationId, node.type);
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

  if (node.type === 'github.list_issues') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type);
    const res = await fetch(
      `https://api.github.com/repos/${config.repository}/issues?state=${config.state || 'open'}`,
      {
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'FlowPilot-AI',
        },
        signal: AbortSignal.timeout(15000),
      }
    );
    const issues = await res.json();
    if (!res.ok) throw new Error(issues.message || `GitHub API error (${res.status})`);
    return { output: { issues }, selectedPort: 'output' };
  }

  if (node.type === 'github.create_issue') {
    const creds = await resolveIntegrationToken(workspaceId, 'github', node.integrationId, node.type);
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

  if (node.type === 'slack.send_message') {
    const creds = await resolveIntegrationToken(workspaceId, 'slack', node.integrationId, node.type);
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

  if (node.type === 'notion.search_pages') {
    const creds = await resolveIntegrationToken(workspaceId, 'notion', node.integrationId, node.type);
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

  if (node.type === 'discord.send_message') {
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token) {
      throw new AppError(ERROR_CODES.INTEGRATION_NOT_CONFIGURED, 'DISCORD_BOT_TOKEN is not configured', 400);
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

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `No executor implemented for node type "${node.type}"`, 400);
}
