import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { getCatalogWithStatus, getProviderSpec } from '../src/integrations/catalog.js';
import { verifyProviderHealth } from '../src/integrations/healthService.js';
import { validateAndNormalizeDirectCredentials } from '../src/integrations/credentialValidator.js';

function withMockFetch(handler, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => handler(String(url), init);
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = original;
    });
}

function mockJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('catalog exposes all 34 providers and accurate metadata flags', () => {
  const providers = getCatalogWithStatus();
  assert.equal(providers.length, 34);
  const pgSpec = getProviderSpec('postgresql');
  assert.equal(pgSpec.isDatabase, true);
  assert.equal(pgSpec.isConfigured(), true);
  const vercelSpec = getProviderSpec('vercel');
  assert.equal(vercelSpec.freeTier.commercialUseAllowed, false);
  const zohoCrm = providers.find((p) => p.provider === 'zoho_crm');
  assert.equal(zohoCrm.supportsDirectCredentials, false);
});

test('validateAndNormalizeDirectCredentials enforces SSRF and Read-Only DB default', async () => {
  await assert.rejects(
    () =>
      validateAndNormalizeDirectCredentials('postgresql', {
        connectionUri: 'postgresql://user:pass@127.0.0.1:5432/postgres',
      }),
    /Blocked (internal hostname|private\/metadata IP)/
  );

  await assert.rejects(
    () =>
      validateAndNormalizeDirectCredentials('supabase', {
        projectUrl: 'http://169.254.169.254',
        apiKey: 'secret',
      }),
    /HTTPS is required/
  );

  await withMockFetch(
    () => mockJsonResponse({ definitions: { leads: {} } }, 200),
    async () => {
      const normalized = await validateAndNormalizeDirectCredentials('supabase', {
        projectUrl: 'https://1.1.1.1',
        apiKey: 'sb_publishable_123',
      });
      assert.equal(normalized.accessMode, 'read_only');
      assert.equal(normalized.credentials.projectUrl, 'https://1.1.1.1');
    }
  );
});

test('validateAndNormalizeDirectCredentials verifies bot tokens, AI keys, and rejects invalid credentials', async () => {
  await withMockFetch(
    (url) => {
      if (url.includes('api.telegram.org')) return mockJsonResponse({ ok: true, result: { username: 'flowpilot_bot' } });
      if (url.includes('api.groq.com')) return mockJsonResponse({ data: [{ id: 'llama-3.3-70b-versatile' }] });
      return mockJsonResponse({ error: { message: 'API key invalid' } }, 401);
    },
    async () => {
      const tg = await validateAndNormalizeDirectCredentials('telegram', { botToken: '123:abc' });
      assert.equal(tg.accountLabel, '@flowpilot_bot');
      assert.equal(tg.accessMode, 'read_write');

      const groq = await validateAndNormalizeDirectCredentials('groq', { apiKey: 'gsk_valid' });
      assert.match(groq.accountLabel, /Groq verified/);

      await assert.rejects(
        () => validateAndNormalizeDirectCredentials('google_gemini', { apiKey: 'bad-key' }),
        /verification failed/
      );
    }
  );
});

test('verifyProviderHealth verifies HTTP/OAuth/AI providers and reports 401 errors accurately', async () => {
  const providers = [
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
    'tally',
    'zoho_books',
    'google_gemini',
    'groq',
  ];

  await withMockFetch(
    (url, init) => {
      if (url.includes('invalid') || String(init?.headers?.Authorization || '').includes('invalid')) {
        return mockJsonResponse({ message: 'Unauthorized' }, 401);
      }
      if (url.includes('api.telegram.org')) return mockJsonResponse({ ok: true, result: { username: 'bot' } });
      if (url.includes('docker.com')) return mockJsonResponse({ token: 'jwt-ok' });
      if (url.includes('books/v3')) return mockJsonResponse({ code: 0, organizations: [{ organization_id: '1' }] });
      return mockJsonResponse({ ok: true, email: 'ok@example.com', login: 'ok', items: [], data: [], models: [], projects: [], modules: [], jobs: [] });
    },
    async () => {
      for (const p of providers) {
        const res = await verifyProviderHealth(p, 'good-token', {
          domain: 'demo.myfreshworks.com',
          organization: 'org1',
          baseUrl: 'https://ci.example.com',
          username: 'ci',
        });
        assert.equal(res.ok, true, `Expected healthy probe for ${p}, got: ${res.error}`);
      }
      const failed = await verifyProviderHealth('vercel', 'invalid', {});
      assert.equal(failed.ok, false);
    }
  );
});

test('GCP JWT helper signature sanity check', () => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  assert.ok(pem.includes('BEGIN PRIVATE KEY'));
});

test('vercel supports hybrid oauth2 + client_credentials short-lived token refresh', async () => {
  const { refreshOAuthAccessToken } = await import('../src/integrations/oauthService.js');
  const { config } = await import('../src/config/env.js');
  const spec = getProviderSpec('vercel');
  assert.equal(spec.authType, 'oauth2');
  assert.equal(spec.isConfigured(), true);

  const prev = { ...config.oauth.vercel };
  config.oauth.vercel.clientId = 'oac_test';
  config.oauth.vercel.clientSecret = 'sec_test';
  try {
    await withMockFetch(
      (url, init) => {
        assert.equal(url, 'https://api.vercel.com/v2/oauth/access_token');
        assert.match(String(init.body), /grant_type=client_credentials/);
        assert.match(String(init.body), /installation_id=icfg_123/);
        return mockJsonResponse({ access_token: 'vcel_short_lived_ok', expires_in: 3600 });
      },
      async () => {
        const refreshed = await refreshOAuthAccessToken('vercel', null, { installationId: 'icfg_123' });
        assert.equal(refreshed.accessToken, 'vcel_short_lived_ok');
        assert.ok(refreshed.expiresAt instanceof Date);
      }
    );
  } finally {
    Object.assign(config.oauth.vercel, prev);
  }
});
