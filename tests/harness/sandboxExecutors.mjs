import {
  assertSafeDatabaseUri,
  assertSafeSqlStatement,
  assertSafeIdentifier,
  assertSafeMongoPipeline,
  assertSafeOutboundUrl,
} from '../../packages/contracts/index.js';
import {
  PROVIDER_EXECUTORS,
  normalizeEmailRecipients,
  buildGmailRawMessage,
  fetchGitHubFileContent,
  enrichGmailListMessages,
  withSandboxFetch,
  jsonResponse,
} from './testRunner.mjs';
import {
  SYNTHETIC_SALES_RECORDS,
  SYNTHETIC_TRANSACTION_RECORDS_B,
  SYNTHETIC_EMAILS_LIST,
  SYNTHETIC_DOC_RECIPIENTS,
  SYNTHETIC_GITHUB_REPOS,
  SYNTHETIC_GITHUB_ISSUES,
  SYNTHETIC_GITHUB_PRS,
  SYNTHETIC_TALLY_SUBMISSIONS,
} from '../fixtures/syntheticData.mjs';

const SANDBOX_CREDS = {
  accessToken: 'sandbox-oauth-token',
  apiKey: 'sandbox-api-key',
  botToken: 'sandbox-bot-token',
  projectUrl: 'https://1.1.1.1',
  projectId: 'sandbox-gcp-proj',
  regionDomain: 'https://www.zohoapis.in',
  organizationId: 'org-sandbox-1',
  connectionUri: 'postgresql://sandbox:pass@db.sandbox.test:5432/flowpilot',
  redisUrl: 'rediss://cache.sandbox.test:6379',
};

const SANDBOX_INTEG = {
  id: 'int-sandbox-1',
  access_mode: 'read_write',
  allowed_permissions_json: null,
};

/**
 * Shared sandbox fetch router emulating upstream REST APIs deterministically for all 34 providers.
 */
export function sandboxFetchHandler(req) {
  const { url, method, body } = req;
  const parsedBody = typeof body === 'string' && body.startsWith('{') ? JSON.parse(body) : {};

  // Telegram
  if (url.includes('api.telegram.org')) {
    if (url.includes('/getUpdates')) {
      return jsonResponse({ ok: true, result: [{ update_id: 1, message: { text: '/status', chat: { id: 9001 } } }] });
    }
    return jsonResponse({ ok: true, result: { message_id: 777, chat: { id: parsedBody.chat_id || 9001 }, date: 1798500000 } });
  }

  // Todoist
  if (url.includes('api.todoist.com')) {
    if (url.endsWith('/projects')) return jsonResponse([{ id: 'p-1', name: 'Operations' }]);
    if (url.includes('/tasks') && method === 'GET') {
      return jsonResponse([{ id: 'td-1', content: 'Review Q4 metrics', priority: 4, due: { date: '2026-12-25' } }]);
    }
    if (url.endsWith('/close') || url.endsWith('/reopen') || method === 'DELETE') return jsonResponse({});
    return jsonResponse({ id: 'td-created-1', content: parsedBody.content || 'Task', priority: parsedBody.priority || 1 });
  }

  // Asana
  if (url.includes('app.asana.com')) {
    if (url.includes('/workspaces')) return jsonResponse({ data: [{ gid: 'ws-a1', name: 'Engineering' }] });
    if (url.includes('/projects')) return jsonResponse({ data: [{ gid: 'pr-a1', name: 'Onboarding' }] });
    if (url.includes('/tasks') && method === 'GET') {
      return jsonResponse({ data: [{ gid: 'tk-1', name: 'Provision workspace', completed: false }] });
    }
    return jsonResponse({ data: { gid: 'tk-new-1', name: parsedBody?.data?.name || 'Task', completed: false } });
  }

  // GitLab / Bitbucket / Vercel / Netlify / Jenkins
  if (url.includes('gitlab.com')) {
    if (url.includes('/issues')) return jsonResponse([{ id: 1, iid: 11, title: 'Pipeline latency', state: 'opened' }]);
    if (url.includes('/merge_requests')) return jsonResponse([{ id: 2, iid: 22, title: 'Fix worker timeout' }]);
    if (url.includes('/pipelines')) return jsonResponse([{ id: 3, status: 'success', ref: 'main' }]);
    return jsonResponse([{ id: 10, name: 'flowpilot-service' }]);
  }
  if (url.includes('api.bitbucket.org')) return jsonResponse({ values: [{ slug: 'core-api', state: 'OPEN' }] });
  if (url.includes('api.vercel.com')) {
    if (url.includes('/deployments')) return jsonResponse({ deployments: [{ uid: 'dpl_1', state: 'READY', url: 'flowpilot.vercel.app' }], id: 'dpl_1', readyState: 'READY' });
    return jsonResponse({ projects: [{ id: 'prj_1', name: 'flowpilot-web' }] });
  }
  if (url.includes('api.netlify.com')) {
    if (url.includes('/deploys') || url.includes('/builds')) return jsonResponse([{ id: 'nd_1', state: 'ready' }]);
    return jsonResponse([{ id: 'ns_1', name: 'flowpilot-docs' }]);
  }

  // HubSpot & Zoho Books
  if (url.includes('api.hubapi.com')) {
    if (url.includes('/search') || url.includes('crm/v3/objects')) {
      return jsonResponse({
        results: [
          { id: 'hs-1', properties: { email: 'lead1@sandbox.test', firstname: 'Asha', dealstage: 'qualifiedtobuy', amount: '15000' } },
        ],
      });
    }
  }
  if (url.includes('zohoapis.in/books')) {
    if (url.includes('/organizations')) return jsonResponse({ organizations: [{ organization_id: 'org-1', name: 'FlowPilot Finance' }] });
    if (url.includes('/invoices')) return jsonResponse({ invoices: [{ invoice_id: 'inv-1', total: 12500, status: 'paid' }], invoice: { invoice_id: 'inv-new', status: 'draft' } });
    if (url.includes('/expenses')) return jsonResponse({ expenses: [{ expense_id: 'exp-1', total: 3200 }] });
  }

  // Box
  if (url.includes('box.com')) {
    if (url.includes('/content') && method === 'GET') return new Response('Invoice #INV-1001 Total: 12500', { status: 200 });
    if (url.includes('/items') || url.includes('/search')) {
      return jsonResponse({ entries: [{ id: 'bf-1', type: 'file', name: 'invoice-q4.txt', modified_at: '2026-12-20T00:00:00Z' }] });
    }
    return jsonResponse({ id: 'bf-new', name: parsedBody.name || 'folder', shared_link: { url: 'https://app.box.com/s/sandbox' } });
  }

  // Tally
  if (url.includes('api.tally.so')) {
    if (url.includes('/submissions')) return jsonResponse({ page: 1, questions: [], submissions: SYNTHETIC_TALLY_SUBMISSIONS });
    return jsonResponse({ items: [{ id: 'frm-1', name: 'Partner Registration' }] });
  }

  // Supabase REST
  if (url.includes('1.1.1.1') || url.includes('sandbox.supabase.co')) {
    if (url.endsWith('/rest/v1/')) return jsonResponse({ definitions: { users: {}, onboarding: {} } });
    return jsonResponse([{ id: 'sb-row-1', email: 'newuser@sandbox.test', active: true }]);
  }

  // GitHub
  if (url.includes('api.github.com')) {
    if (url.endsWith('/user')) return jsonResponse({ login: 'sandbox-org' });
    if (url.includes('/readme')) {
      return jsonResponse({
        name: 'README.md',
        path: 'README.md',
        sha: 'abc123',
        encoding: 'base64',
        content: Buffer.from('# FlowPilot Sandbox Repo\nDeterministic automation.', 'utf8').toString('base64'),
      });
    }
    if (url.includes('/issues')) return jsonResponse(method === 'POST' ? { id: 99, number: 99, title: parsedBody.title } : SYNTHETIC_GITHUB_ISSUES);
    if (url.includes('/pulls')) return jsonResponse(SYNTHETIC_GITHUB_PRS);
    if (url.includes('/repos')) return jsonResponse(SYNTHETIC_GITHUB_REPOS);
  }

  // Gemini & Groq
  if (url.includes('generativelanguage.googleapis.com')) {
    return jsonResponse({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Gemini structured analysis complete', score: 92, category: 'high_priority' }) }] } }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45, totalTokenCount: 165 },
    });
  }
  if (url.includes('api.groq.com')) {
    return jsonResponse({
      choices: [{ message: { content: JSON.stringify({ summary: 'Groq fallback analysis complete', confidence: 0.94 }) } }],
      usage: { prompt_tokens: 90, completion_tokens: 30, total_tokens: 120 },
    });
  }

  return jsonResponse({ ok: true });
}

/**
 * Executes an integration or AI node in isolated sandbox mode, invoking real contracts/helpers.
 */
export async function executeSandboxIntegrationNode(node, config, context, stateStore = { sentEmails: [], slackMessages: [], notionPages: [] }) {
  const provider = node.type.split('.')[0];

  // Modular 28 provider executors run directly with mocked HTTP transport or DB guard verification
  if (PROVIDER_EXECUTORS[provider]) {
    if (provider === 'postgresql' || provider === 'mysql') {
      const proto = provider === 'postgresql' ? ['postgres:', 'postgresql:'] : ['mysql:', 'mysql2:'];
      await assertSafeDatabaseUri(SANDBOX_CREDS.connectionUri.replace('postgresql:', proto[0]), proto, { skipDnsLookup: true });
      if (node.type.endsWith('.execute_query')) {
        const { normalizedSql, isWrite } = assertSafeSqlStatement(config.sql, { allowWrite: Boolean(config.allowWrite) });
        return {
          output: {
            sql: normalizedSql,
            isWrite,
            rows: SYNTHETIC_SALES_RECORDS.map((r) => ({ ...r, source: provider })),
            rowCount: SYNTHETIC_SALES_RECORDS.length,
          },
          selectedPort: 'output',
        };
      }
      if (node.type.endsWith('.list_tables')) {
        return { output: { tables: ['customers', 'orders', 'transactions', 'payments'] }, selectedPort: 'output' };
      }
      assertSafeIdentifier(config.table, 'table');
      return { output: { rowCount: 1, affectedRows: 1, table: config.table }, selectedPort: 'output' };
    }

    if (provider === 'mongodb_atlas') {
      await assertSafeDatabaseUri('mongodb+srv://user:pass@cluster.sandbox.test/app', ['mongodb:', 'mongodb+srv:'], { skipDnsLookup: true });
      if (node.type === 'mongodb_atlas.aggregate') assertSafeMongoPipeline(config.pipeline);
      if (config.collection) assertSafeIdentifier(config.collection, 'collection');
      return { output: { documents: SYNTHETIC_SALES_RECORDS, count: SYNTHETIC_SALES_RECORDS.length, insertedId: '6590abcd1234' }, selectedPort: 'output' };
    }

    if (provider === 'redis') {
      await assertSafeDatabaseUri(SANDBOX_CREDS.redisUrl, ['redis:', 'rediss:'], { skipDnsLookup: true });
      return { output: { ok: true, key: config.key || 'checkpoint', value: config.value || 'ok' }, selectedPort: 'output' };
    }

    if (provider === 'firebase') {
      return { output: { id: config.documentId || 'fb-doc-1', documents: [{ id: 'u-1', status: 'active' }], count: 1 }, selectedPort: 'output' };
    }

    if (provider === 'google_cloud_storage') {
      return { output: { items: [{ name: 'research-1.txt' }], content: 'GCS synthetic document', uploaded: true }, selectedPort: 'output' };
    }

    const { result } = await withSandboxFetch(sandboxFetchHandler, () =>
      PROVIDER_EXECUTORS[provider](node.type, config, SANDBOX_CREDS, SANDBOX_INTEG)
    );
    return { output: result, selectedPort: 'output' };
  }

  // AI nodes
  if (node.type.startsWith('ai.')) {
    return {
      output: {
        summary: `AI summary (${node.type}): processed ${JSON.stringify(context.lastOutput || context.input).slice(0, 120)}`,
        text: 'Generated report body with metrics, insights, and recommendations.',
        category: 'high_priority',
        confidence: 0.91,
        fields: { severity: 'high', owner: 'ops-team', score: 88 },
      },
      selectedPort: 'output',
    };
  }

  // Google Workspace native actions (using actual FlowPilot recipient/MIME/pagination logic)
  if (node.type === 'sheets.read_values') {
    const isB = String(config.spreadsheetId || '').includes('sheet-b');
    return {
      output: {
        range: config.range || 'A1:F50',
        values: isB ? SYNTHETIC_TRANSACTION_RECORDS_B : SYNTHETIC_SALES_RECORDS,
      },
      selectedPort: 'output',
    };
  }
  if (node.type === 'sheets.append_rows' || node.type === 'sheets.update_cells') {
    return { output: { updatedRows: Array.isArray(config.values) ? config.values.length : 1, spreadsheetId: config.spreadsheetId }, selectedPort: 'output' };
  }
  if (node.type === 'drive.list_files') {
    return {
      output: {
        files: [
          { id: 'drv-1', name: 'Q4 Project Brief.gdoc', mimeType: 'application/vnd.google-apps.document', webViewLink: 'https://docs.google.com/document/d/drv-1' },
          { id: 'drv-2', name: 'Vendor Invoice Policy.txt', mimeType: 'text/plain', webViewLink: 'https://drive.google.com/file/d/drv-2' },
        ],
        count: 2,
      },
      selectedPort: 'output',
    };
  }
  if (node.type === 'drive.upload_file') {
    return { output: { id: 'drv-up-1', name: config.name, webViewLink: 'https://drive.google.com/file/d/drv-up-1' }, selectedPort: 'output' };
  }
  if (node.type === 'docs.create_document' || node.type === 'docs.append_text') {
    return {
      output: {
        documentId: 'doc-created-1',
        title: config.title || 'Report',
        url: 'https://docs.google.com/document/d/doc-created-1/edit',
      },
      selectedPort: 'output',
    };
  }
  if (node.type === 'docs.get_document') {
    return { output: SYNTHETIC_DOC_RECIPIENTS, selectedPort: 'output' };
  }
  if (node.type === 'calendar.list_events') {
    return {
      output: { items: [{ id: 'evt-1', summary: 'Sprint Planning', start: { dateTime: '2026-12-30T10:00:00+05:30' } }] },
      selectedPort: 'output',
    };
  }
  if (node.type === 'calendar.create_event') {
    return { output: { id: 'evt-new-1', summary: config.summary, htmlLink: 'https://calendar.google.com/event?eid=sandbox' }, selectedPort: 'output' };
  }
  if (node.type === 'forms.create_form' || node.type === 'forms.get_form') {
    return { output: { formId: config.formId || 'form-1', responderUri: 'https://docs.google.com/forms/d/form-1/viewform' }, selectedPort: 'output' };
  }
  if (node.type === 'forms.list_responses') {
    return { output: { responses: [{ responseId: 'r-1', answers: {} }], count: 1 }, selectedPort: 'output' };
  }
  if (node.type === 'gmail.list_messages') {
    const { result } = await withSandboxFetch(
      async (r) => jsonResponse({ snippet: 'Sandbox snippet', payload: { headers: [{ name: 'Subject', value: r.url }] } }),
      () => enrichGmailListMessages(SYNTHETIC_EMAILS_LIST, SANDBOX_CREDS.accessToken, async () => ({
        snippet: 'Automated summary snippet',
        payload: { headers: [{ name: 'Subject', value: 'Digest' }, { name: 'From', value: 'ops@sandbox.test' }] },
      }))
    );
    return { output: result, selectedPort: 'output' };
  }
  if (node.type === 'gmail.read_message') {
    return { output: { id: config.messageId, snippet: 'Full sandbox email body' }, selectedPort: 'output' };
  }
  if (node.type === 'gmail.send_email' || node.type === 'gmail.create_draft') {
    const recipients = normalizeEmailRecipients(config.recipientsPath ? context : config.to, context);
    const mime = buildGmailRawMessage({ to: recipients, cc: config.cc, bcc: config.bcc, subject: config.subject, body: config.body });
    stateStore.sentEmails.push({ recipients, subject: config.subject, mode: config.sendMode || 'batch', mimeLength: mime.length });
    return { output: { id: 'gmail-msg-1', mode: config.sendMode || 'batch', sentCount: recipients.length || 1, recipients }, selectedPort: 'output' };
  }
  if (node.type === 'gmail.delete_messages') {
    return { output: { deletedCount: 2, mode: config.permanent ? 'permanent_delete' : 'moved_to_trash' }, selectedPort: 'output' };
  }

  // GitHub
  if (node.type === 'github.get_file') {
    const { result } = await withSandboxFetch(sandboxFetchHandler, () =>
      fetchGitHubFileContent({ accessToken: SANDBOX_CREDS.accessToken, repository: config.repository, path: config.path || 'README.md' })
    );
    return { output: result, selectedPort: 'output' };
  }
  if (node.type.startsWith('github.')) {
    if (node.type === 'github.list_repositories') return { output: { count: 2, repositories: SYNTHETIC_GITHUB_REPOS }, selectedPort: 'output' };
    if (node.type === 'github.list_issues') return { output: { issues: SYNTHETIC_GITHUB_ISSUES, count: SYNTHETIC_GITHUB_ISSUES.length }, selectedPort: 'output' };
    if (node.type === 'github.list_pull_requests') return { output: { pullRequests: SYNTHETIC_GITHUB_PRS, count: 1 }, selectedPort: 'output' };
    return { output: { id: 99, number: 99, title: config.title || 'Created', state: 'open' }, selectedPort: 'output' };
  }

  // Slack, Notion, Discord, HTTP
  if (node.type === 'slack.send_message') {
    stateStore.slackMessages.push({ channel: config.channel, text: config.text });
    return { output: { ok: true, ts: '1798500000.000100', channel: config.channel }, selectedPort: 'output' };
  }
  if (node.type === 'slack.list_channels') {
    return { output: { channels: [{ id: 'C01', name: 'incidents' }, { id: 'C02', name: 'engineering' }] }, selectedPort: 'output' };
  }
  if (node.type.startsWith('notion.')) {
    const page = { id: 'ntn-pg-1', title: config.title || 'Knowledge Page', results: [{ id: 'ntn-1', title: 'Architecture Spec' }] };
    stateStore.notionPages.push(page);
    return { output: page, selectedPort: 'output' };
  }
  if (node.type === 'discord.send_message') {
    return { output: { id: 'disc-1', channel_id: config.channelId, content: config.content }, selectedPort: 'output' };
  }
  if (node.type === 'http.request') {
    await assertSafeOutboundUrl(config.url, { skipDnsLookup: true });
    return { output: { status: 200, body: { ok: true, received: config.body || null } }, selectedPort: 'output' };
  }

  throw new Error(`Unrecognized sandbox node type: ${node.type}`);
}
