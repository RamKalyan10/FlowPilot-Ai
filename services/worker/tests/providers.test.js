import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PROVIDER_EXECUTORS } from '../src/nodes/providers/index.js';
import { findConnectedIntegration } from '../src/nodes/executors.js';

function withMockFetch(handler, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => handler(String(url), init);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = original;
    });
}

function jsonResp(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

test('HTTP/REST/AI provider executors execute actions cleanly with mocked provider responses', async () => {
  const integrationRW = { id: 'int-1', access_mode: 'read_write' };
  const integrationRO = { id: 'int-2', access_mode: 'read_only' };
  const creds = {
    accessToken: 'tok-123',
    apiKey: 'key-123',
    botToken: 'bot-123',
    baseUrl: 'https://gitlab.example.com',
    organization: 'myorg',
    username: 'ciuser',
    domain: 'org.myfreshworks.com',
    projectUrl: 'https://1.1.1.1',
  };

  const cases = [
    ['telegram', 'telegram.send_message', { chatId: '100', text: 'hi' }, () => jsonResp({ ok: true, result: { message_id: 99, chat: { id: 100 } } })],
    ['zoom', 'zoom.list_meetings', { type: 'upcoming' }, () => jsonResp({ meetings: [{ id: 111, topic: 'Standup' }] })],
    ['todoist', 'todoist.create_task', { content: 'Ship feature' }, () => jsonResp({ id: 't1', content: 'Ship feature' })],
    ['asana', 'asana.create_task', { name: 'Audit integrations' }, () => jsonResp({ data: { gid: 'a1', name: 'Audit integrations' } })],
    ['gitlab', 'gitlab.list_projects', {}, () => jsonResp([{ id: 1, name: 'flowpilot' }])],
    ['bitbucket', 'bitbucket.list_repositories', { workspace: 'ws1' }, () => jsonResp({ values: [{ slug: 'repo1' }] })],
    ['azure_devops', 'azure_devops.list_projects', {}, () => jsonResp({ count: 1, value: [{ name: 'App' }] })],
    ['jenkins', 'jenkins.list_jobs', {}, () => jsonResp({ jobs: [{ name: 'build-main' }] })],
    ['vercel', 'vercel.list_projects', {}, () => jsonResp({ projects: [{ id: 'prj_1', name: 'web' }] })],
    ['netlify', 'netlify.list_sites', {}, () => jsonResp([{ id: 'site_1', name: 'site' }])],
    ['docker_hub', 'docker_hub.list_tags', { namespace: 'lib', repository: 'node' }, (u) => u.includes('login') ? jsonResp({ token: 'jwt' }) : jsonResp({ results: [{ name: '22-alpine' }] })],
    ['hubspot', 'hubspot.search_objects', { objectType: 'contacts', query: 'a@b.com' }, () => jsonResp({ total: 1, results: [{ id: 'c1' }] })],
    ['zoho_crm', 'zoho_crm.list_records', { moduleName: 'Leads' }, () => jsonResp({ data: [{ id: 'z1' }] })],
    ['freshsales', 'freshsales.search_records', { query: 'acme' }, () => jsonResp([{ id: 'f1' }])],
    ['box', 'box.list_folder', { folderId: '0' }, () => jsonResp({ entries: [{ id: 'b1' }] })],
    ['miro', 'miro.list_boards', {}, () => jsonResp({ data: [{ id: 'm1', name: 'Roadmap' }] })],
    ['supabase', 'supabase.select_rows', { table: 'leads' }, () => jsonResp([{ id: 1 }])],
    ['tally', 'tally.list_forms', {}, () => jsonResp({ items: [{ id: 'tf1' }] })],
    ['zoho_books', 'zoho_books.list_organizations', {}, () => jsonResp({ organizations: [{ organization_id: 'org1' }] })],
    ['google_gemini', 'google_gemini.generate_text', { prompt: 'Hello' }, () => jsonResp({ candidates: [{ content: { parts: [{ text: 'Hi!' }] } }] })],
    ['groq', 'groq.generate_text', { prompt: 'Hello' }, () => jsonResp({ choices: [{ message: { content: 'Fast hi!' } }] })],
  ];

  for (const [provider, action, config, responder] of cases) {
    await withMockFetch(responder, async () => {
      const exec = PROVIDER_EXECUTORS[provider];
      assert.ok(exec, `Executor missing for ${provider}`);
      const out = await exec(action, config, creds, integrationRW, {});
      assert.ok(out !== undefined && out !== null, `No output returned from ${action}`);
    });
  }

  // Enforce read_only restriction on Supabase writes
  await assert.rejects(
    () => PROVIDER_EXECUTORS.supabase('supabase.insert_rows', { table: 'leads', rows: { name: 'X' } }, creds, integrationRO, {}),
    /Read-Only mode/
  );
});

test('providerFetch retries 429 rate-limit for read operations but throws cleanly on 401', async () => {
  let calls = 0;
  await withMockFetch(
    () => {
      calls += 1;
      if (calls === 1) return jsonResp({ message: 'Rate limited' }, 429, { 'retry-after': '0' });
      return jsonResp({ projects: [{ id: 'p1' }] }, 200);
    },
    async () => {
      const out = await PROVIDER_EXECUTORS.vercel('vercel.list_projects', {}, { accessToken: 'v' }, { access_mode: 'read_write' });
      assert.equal(calls, 2);
      assert.equal(out.projects[0].id, 'p1');
    }
  );

  await withMockFetch(
    () => jsonResp({ error: { message: 'Invalid token' } }, 401),
    async () => {
      await assert.rejects(
        () => PROVIDER_EXECUTORS.hubspot('hubspot.list_objects', { objectType: 'contacts' }, { accessToken: 'bad' }, { access_mode: 'read_only' }),
        /Invalid token/
      );
    }
  );
});

test('database executors enforce SSRF checks before attempting driver sockets', async () => {
  const integrationRW = { id: 'db-1', access_mode: 'read_write' };
  await assert.rejects(
    () => PROVIDER_EXECUTORS.postgresql('postgresql.execute_query', { sql: 'SELECT 1' }, { connectionUri: 'postgresql://u:p@127.0.0.1:5432/db' }, integrationRW),
    /Blocked (internal hostname|private\/metadata IP)/
  );
  await assert.rejects(
    () => PROVIDER_EXECUTORS.mysql('mysql.execute_query', { sql: 'SELECT 1' }, { connectionUri: 'mysql://u:p@169.254.169.254:3306/db' }, integrationRW),
    /Blocked private\/metadata IP/
  );
  await assert.rejects(
    () => PROVIDER_EXECUTORS.mongodb_atlas('mongodb_atlas.find_documents', { collection: 'users' }, { connectionUri: 'mongodb://localhost:27017/db' }, integrationRW),
    /Blocked internal hostname/
  );
  await assert.rejects(
    () => PROVIDER_EXECUTORS.redis('redis.get_key', { key: 'k' }, { redisUrl: 'redis://10.0.0.8:6379' }, integrationRW),
    /Blocked private\/metadata IP/
  );
});

test('findConnectedIntegration falls back to active provider connection when workflow has stale integrationId', async () => {
  const queries = [];
  const mockPool = {
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (sql.includes('AND id = ?')) return [[]]; // stale deleted integrationId
      if (sql.includes('AND provider = ?')) return [[{ id: 'new-google-id', connection_status: 'connected' }]];
      return [[]];
    },
  };

  const found = await findConnectedIntegration({
    pool: mockPool,
    workspaceId: 'ws-1',
    provider: 'google',
    preferredId: 'old-deleted-google-id',
  });

  assert.equal(found?.id, 'new-google-id');
  assert.equal(queries.length, 2);
});

test('google_cloud_storage executor lists buckets and uploads objects with valid GCP SA creds', async () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const creds = {
    projectId: 'flowpilot-test',
    serviceAccountJson: { client_email: 'sa@flowpilot-test.iam.gserviceaccount.com', private_key: pem },
  };
  const integrationRW = { id: 'gcs-1', access_mode: 'read_write' };
  const integrationRO = { id: 'gcs-1', access_mode: 'read_only' };

  await withMockFetch(
    (url) => {
      if (url.includes('oauth2.googleapis.com/token')) return jsonResp({ access_token: 'gcp-tok', expires_in: 3600 });
      if (url.includes('/storage/v1/b?')) return jsonResp({ items: [{ name: 'flowpilot-bucket' }] });
      if (url.includes('/upload/storage/v1/b/')) return jsonResp({ name: 'report.txt', bucket: 'flowpilot-bucket' });
      return jsonResp({ name: 'report.txt' });
    },
    async () => {
      const buckets = await PROVIDER_EXECUTORS.google_cloud_storage(
        'google_cloud_storage.list_buckets',
        {},
        creds,
        integrationRW
      );
      assert.equal(buckets.items[0].name, 'flowpilot-bucket');

      const uploaded = await PROVIDER_EXECUTORS.google_cloud_storage(
        'google_cloud_storage.upload_object',
        { bucket: 'flowpilot-bucket', objectName: 'report.txt', content: 'ok' },
        creds,
        integrationRW
      );
      assert.equal(uploaded.name, 'report.txt');

      await assert.rejects(
        () =>
          PROVIDER_EXECUTORS.google_cloud_storage(
            'google_cloud_storage.upload_object',
            { bucket: 'flowpilot-bucket', objectName: 'report.txt', content: 'ok' },
            creds,
            integrationRO
          ),
        /read-only mode/i
      );
    }
  );
});

test('every non-trigger provider action in NODE_DEFINITIONS maps to a worker handler and capability', async () => {
  const fs = await import('node:fs');
  const { NODE_DEFINITIONS, getNodeRequiredCapability, getProviderAccessOptions } = await import('@flowpilot/contracts');
  const workerSrc = [
    fs.readFileSync(new URL('../src/nodes/executors.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../src/nodes/providers/communicationAndPm.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../src/nodes/providers/devToolsAndCrm.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../src/nodes/providers/storageFormsFinanceAi.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../src/nodes/providers/databases.js', import.meta.url), 'utf8'),
  ].join('\n');

  for (const nodeDef of NODE_DEFINITIONS) {
    if (!nodeDef.provider || nodeDef.type.startsWith('trigger.')) continue;
    if (nodeDef.type !== 'google_gemini.generate_text' && nodeDef.type !== 'groq.generate_text') {
      assert.ok(
        workerSrc.includes(`'${nodeDef.type}'`) || workerSrc.includes(`"${nodeDef.type}"`),
        `Missing worker handler for ${nodeDef.type}`
      );
    }
    const cap = getNodeRequiredCapability(nodeDef.type, {});
    const allowedIds = new Set(getProviderAccessOptions(nodeDef.provider).map((o) => o.id));
    assert.ok(cap && allowedIds.has(cap), `Missing/invalid access capability mapping for ${nodeDef.type}: ${cap}`);
  }
});

test('github.get_file auto-resolves repo owner and decodes base64 README content', async () => {
  const originalFetch = globalThis.fetch;
  try {
    const readmeText = '# AI Business Analytics Assistant\nFull README content here.';
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u === 'https://api.github.com/user') {
        return jsonResp({ login: 'RamKalyan10' });
      }
      if (u === 'https://api.github.com/repos/RamKalyan10/ai-business-analytics-assistant/readme') {
        return jsonResp({
          name: 'README.md',
          path: 'README.md',
          sha: 'abc123',
          size: readmeText.length,
          encoding: 'base64',
          content: Buffer.from(readmeText, 'utf8').toString('base64'),
        });
      }
      return jsonResp({ message: `Unexpected ${u}` }, 404);
    };

    const { fetchGitHubFileContent, buildGmailRawMessage } = await import('../src/nodes/executors.js');
    const result = await fetchGitHubFileContent({
      accessToken: 'ghp_test',
      repository: 'ai-business-analytics-assistant',
      path: 'README.md',
    });
    assert.equal(result.repository, 'RamKalyan10/ai-business-analytics-assistant');
    assert.equal(result.name, 'README.md');
    assert.equal(result.content, readmeText);

    const rawMime = buildGmailRawMessage({
      to: 'dev@example.com',
      subject: 'Repo README',
      body: 'See attached README.',
      attachments: [{ name: 'README.md', content: result.content, mimeType: 'text/markdown' }],
    });
    assert.match(rawMime, /Content-Type: multipart\/mixed/);
    assert.match(rawMime, /Content-Disposition: attachment; filename="README\.md"/);
    assert.ok(rawMime.includes(Buffer.from(readmeText, 'utf8').toString('base64')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getWorkerRefreshConfig exposes token refresh endpoints for github and oauth providers', async () => {
  const { getWorkerRefreshConfig } = await import('../src/nodes/executors.js');
  assert.equal(getWorkerRefreshConfig('github')?.url, 'https://github.com/login/oauth/access_token');
  assert.equal(getWorkerRefreshConfig('hubspot')?.url, 'https://api.hubapi.com/oauth/v1/token');
  assert.equal(getWorkerRefreshConfig('netlify')?.url, 'https://api.netlify.com/oauth/token');
  assert.equal(getWorkerRefreshConfig('miro')?.url, 'https://api.miro.com/v1/oauth/token');
  assert.equal(getWorkerRefreshConfig('notion')?.url, 'https://api.notion.com/v1/oauth/token');
});

test('enrichGmailListMessages fetches subject, sender, and builds summaryText', async () => {
  const { enrichGmailListMessages } = await import('../src/nodes/executors.js');
  const out = await enrichGmailListMessages(
    [{ id: 'm1', threadId: 't1' }, { id: 'm2', threadId: 't2' }],
    'tok-123',
    async (url) => ({
      snippet: url.includes('m1') ? 'Invoice attached' : 'Standup notes',
      payload: {
        headers: [
          { name: 'Subject', value: url.includes('m1') ? 'Invoice #42' : 'Daily Standup' },
          { name: 'From', value: 'billing@acme.test' },
          { name: 'Date', value: 'Tue, 29 Dec 2026' },
        ],
      },
    })
  );
  assert.equal(out.count, 2);
  assert.equal(out.messages[0].subject, 'Invoice #42');
  assert.equal(out.messages[0].from, 'billing@acme.test');
  assert.match(out.summaryText, /Invoice #42/);
  assert.match(out.summaryText, /Daily Standup/);
});

test('normalizeEmailRecipients, resolvePath brackets, buildGmailRawMessage Cc/Bcc, and resolveLoopItems work for group mailing', async () => {
  const { normalizeEmailRecipients, buildGmailRawMessage } = await import('../src/nodes/executors.js');
  const { resolvePath } = await import('../src/engine/expression.js');
  const { resolveLoopItems } = await import('../src/engine/workflowEngine.js');

  const docText = 'Recipients:\nAlice <alice@acme.io>, bob@acme.io\nALICE@acme.io;\ncarol.smith@example.org';
  assert.deepEqual(normalizeEmailRecipients(docText), ['alice@acme.io', 'bob@acme.io', 'carol.smith@example.org']);

  const sheetRows = [['Name', 'Email'], ['Dan', 'dan@acme.io'], ['Eve', 'eve@acme.io']];
  assert.deepEqual(normalizeEmailRecipients(sheetRows), ['dan@acme.io', 'eve@acme.io']);

  const mime = buildGmailRawMessage({
    to: ['alice@acme.io', 'bob@acme.io'],
    cc: ['lead@acme.io'],
    bcc: 'audit@acme.io',
    subject: 'Update',
    body: 'Hello team',
  });
  assert.match(mime, /To: alice@acme\.io, bob@acme\.io/);
  assert.match(mime, /Cc: lead@acme\.io/);
  assert.match(mime, /Bcc: audit@acme\.io/);

  const ctx = { nodes: { doc1: { output: { emails: ['alice@acme.io', 'bob@acme.io'] } } } };
  assert.equal(resolvePath(ctx, 'nodes.doc1.output.emails[1]'), 'bob@acme.io');
  assert.deepEqual(resolveLoopItems(ctx, 'nodes.doc1.output'), ['alice@acme.io', 'bob@acme.io']);
});

test('extractTextFromDocxZip extracts emails from compressed DOCX XML and resolveGoogleDocFile matches stripped names', async () => {
  const zlib = await import('node:zlib');
  const { extractTextFromDocxZip, resolveGoogleDocFile } = await import('../src/nodes/executors.js');

  const xml = Buffer.from(
    '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>pavankumarsiga088@gmail.com</w:t></w:r></w:p><w:p><w:r><w:t>tramsai09@gmail.com</w:t></w:r></w:p></w:body></w:document>',
    'utf8'
  );
  const compressed = zlib.deflateRawSync(xml);
  const nameBuf = Buffer.from('word/document.xml', 'utf8');

  const lfh = Buffer.alloc(30 + nameBuf.length);
  lfh.writeUInt32LE(0x04034b50, 0);
  lfh.writeUInt16LE(20, 4);
  lfh.writeUInt16LE(8, 8);
  lfh.writeUInt32LE(compressed.length, 18);
  lfh.writeUInt32LE(xml.length, 22);
  lfh.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(lfh, 30);

  const cdOffset = lfh.length + compressed.length;
  const cdh = Buffer.alloc(46 + nameBuf.length);
  cdh.writeUInt32LE(0x02014b50, 0);
  cdh.writeUInt16LE(20, 4);
  cdh.writeUInt16LE(20, 6);
  cdh.writeUInt16LE(8, 10);
  cdh.writeUInt32LE(compressed.length, 20);
  cdh.writeUInt32LE(xml.length, 24);
  cdh.writeUInt16LE(nameBuf.length, 28);
  cdh.writeUInt32LE(0, 42);
  nameBuf.copy(cdh, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdh.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  const zipBuf = Buffer.concat([lfh, compressed, cdh, eocd]);
  const text = extractTextFromDocxZip(zipBuf);
  assert.match(text, /pavankumarsiga088@gmail\.com/);
  assert.match(text, /tramsai09@gmail\.com/);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        files: [{ id: 'file-123', name: 'named-emails.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  try {
    const resolved = await resolveGoogleDocFile('named-emails.docx', 'tok-abc');
    assert.equal(resolved.id, 'file-123');
    assert.match(resolved.mimeType, /wordprocessingml/);
  } finally {
    globalThis.fetch = origFetch;
  }
});
