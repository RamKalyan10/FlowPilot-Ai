import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROVIDER_CATALOG,
  NODE_DEFINITIONS,
  PROVIDER_NODE_DEFINITIONS,
  validateWorkflowDefinition,
  listProviderNodeTypes,
  assertSafeHost,
  assertSafeDatabaseUri,
  assertSafeSqlStatement,
  assertSafeMongoPipeline,
  ALLOWED_REDIS_READ_COMMANDS,
  ALLOWED_REDIS_WRITE_COMMANDS,
  getProviderAccessOptions,
  getProviderSetupGuide,
  isNodeAllowedByPermissions,
  deriveAccessModeFromPermissions,
} from '../index.js';

const EXPECTED_30_NEW = [
  'telegram',
  'zoom',
  'todoist',
  'asana',
  'gitlab',
  'bitbucket',
  'azure_devops',
  'jenkins',
  'vercel',
  'netlify',
  'docker_hub',
  'hubspot',
  'zoho_crm',
  'freshsales',
  'box',
  'miro',
  'supabase',
  'postgresql',
  'mysql',
  'firebase',
  'mongodb_atlas',
  'redis',
  'google_bigquery',
  'google_cloud_storage',
  'tally',
  'zoho_books',
  'google_gemini',
  'groq',
];

test('catalog registers all 6 existing + 28 new providers with valid metadata and actions', () => {
  const providerIds = new Set(PROVIDER_CATALOG.map((p) => p.provider));
  assert.equal(PROVIDER_CATALOG.length, 34);
  for (const id of EXPECTED_30_NEW) {
    assert.ok(providerIds.has(id), `Missing provider ${id}`);
    const actions = listProviderNodeTypes(id);
    assert.ok(actions.length >= 2, `Expected at least 2 actions for ${id}, got ${actions.length}`);
  }
  const googleActions = new Set(listProviderNodeTypes('google'));
  assert.ok(googleActions.has('docs.create_document'));
  assert.ok(googleActions.has('forms.list_responses'));
  const vercel = PROVIDER_CATALOG.find((p) => p.provider === 'vercel');
  assert.equal(vercel.freeTier.commercialUseAllowed, false);
});

test('every provider node passes workflow validation', () => {
  assert.ok(PROVIDER_NODE_DEFINITIONS.length >= 120);
  for (const nodeDef of PROVIDER_NODE_DEFINITIONS) {
    const sampleConfig = {};
    for (const reqField of nodeDef.configSchema?.required || []) {
      const prop = nodeDef.configSchema.properties[reqField];
      if (prop.type === 'integer') sampleConfig[reqField] = 1;
      else if (prop.type === 'number') sampleConfig[reqField] = 0.2;
      else if (prop.type === 'boolean') sampleConfig[reqField] = true;
      else if (prop.type === 'array') sampleConfig[reqField] = [{}];
      else if (prop.type === 'object') sampleConfig[reqField] = { ok: true };
      else sampleConfig[reqField] = prop.enum ? prop.enum[0] : 'test-value';
    }
    const wf = {
      schemaVersion: '1.0',
      name: `Test ${nodeDef.type}`,
      trigger: { nodeId: 't1' },
      nodes: [
        { id: 't1', type: 'trigger.manual', version: 1, config: {} },
        { id: 'n1', type: nodeDef.type, version: 1, config: sampleConfig },
      ],
      edges: [{ id: 'e1', source: 't1', sourcePort: 'output', target: 'n1', targetPort: 'input' }],
      settings: { executionTimeoutSeconds: 900, errorPolicy: 'stop', maxRetries: 1, approvalPolicy: 'workspace_default' },
    };
    const res = validateWorkflowDefinition(wf);
    assert.equal(res.valid, true, `Validation failed for ${nodeDef.type}: ${JSON.stringify(res.errors)}`);
  }
});

test('catalogSnapshot.json matches live JS contracts', () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const snap = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../integrations/catalogSnapshot.json'), 'utf8')
  );
  assert.equal(snap.providers.length, PROVIDER_CATALOG.length);
  assert.equal(snap.nodes.length, NODE_DEFINITIONS.length);
});

test('SSRF & database security guards block internal hosts, DDL, and unsafe Redis/Mongo ops', async () => {
  await assert.rejects(() => assertSafeHost('localhost', { skipDnsLookup: true }), /Blocked internal hostname/);
  await assert.rejects(() => assertSafeHost('169.254.169.254', { skipDnsLookup: true }), /Blocked private\/metadata IP/);
  await assert.rejects(() => assertSafeHost('10.0.0.5', { skipDnsLookup: true }), /Blocked private\/metadata IP/);
  await assert.rejects(() => assertSafeDatabaseUri('postgresql://user:pass@127.0.0.1:5432/db', ['postgresql:'], { skipDnsLookup: true }));

  assert.throws(() => assertSafeSqlStatement('DROP TABLE users', { allowWrite: true }), /Dangerous DDL/);
  assert.throws(() => assertSafeSqlStatement('SELECT 1; DELETE FROM users', { allowWrite: true }), /Multiple SQL/);
  assert.throws(() => assertSafeSqlStatement('INSERT INTO logs VALUES ($1)', { allowWrite: false }), /allowWrite=true/);
  assert.equal(assertSafeSqlStatement('SELECT id, email FROM users WHERE id = $1').isWrite, false);

  assert.throws(() => assertSafeMongoPipeline([{ $out: 'stolen' }]), /blocked/);
  assert.equal(ALLOWED_REDIS_READ_COMMANDS.has('flushall'), false);
  assert.equal(ALLOWED_REDIS_WRITE_COMMANDS.has('set'), true);
});

test('per-integration granular multi-select permissions tailor options and enforce node execution', () => {
  const googleOpts = getProviderAccessOptions('google').map((o) => o.id);
  assert.ok(googleOpts.includes('mail:read'));
  assert.ok(googleOpts.includes('mail:write'));
  assert.ok(googleOpts.includes('mail:delete'));
  assert.ok(googleOpts.includes('drive:write'));

  const pgOpts = getProviderAccessOptions('postgresql').map((o) => o.id);
  assert.deepEqual(pgOpts, ['db:read', 'db:write', 'db:delete']);

  // User allows Reading and Sending mail, but blocks Deleting mail
  const selected = ['mail:read', 'mail:write'];
  assert.equal(deriveAccessModeFromPermissions('google', selected), 'read_write');
  assert.equal(
    isNodeAllowedByPermissions({ nodeType: 'gmail.list_messages', accessMode: 'read_write', allowedPermissions: selected }).allowed,
    true
  );
  assert.equal(
    isNodeAllowedByPermissions({ nodeType: 'gmail.send_email', accessMode: 'read_write', allowedPermissions: selected }).allowed,
    true
  );
  assert.equal(
    isNodeAllowedByPermissions({ nodeType: 'gmail.delete_messages', accessMode: 'read_write', allowedPermissions: selected }).allowed,
    false
  );
  assert.equal(
    isNodeAllowedByPermissions({ nodeType: 'drive.upload_file', accessMode: 'read_write', allowedPermissions: selected }).allowed,
    false
  );
});

test('every provider in catalog has a step-by-step setup guide', () => {
  for (const p of PROVIDER_CATALOG) {
    const guide = getProviderSetupGuide(p.provider);
    assert.ok(guide, `Missing setup guide for ${p.provider}`);
    assert.ok(guide.portalName && guide.portalUrl, `Missing portal info for ${p.provider}`);
    assert.ok(Array.isArray(guide.steps) && guide.steps.length >= 3, `Expected >= 3 steps for ${p.provider}`);
    assert.ok(Array.isArray(guide.navigationPath) && guide.navigationPath.length >= 2, `Missing navigationPath for ${p.provider}`);
    assert.ok(guide.uiMock && guide.uiMock.addressBar, `Missing uiMock for ${p.provider}`);
    assert.ok(guide.tokenPreview, `Missing tokenPreview for ${p.provider}`);
  }
});
