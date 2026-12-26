import { AppError, ERROR_CODES, assertSafeOutboundUrl, assertSafeDatabaseUri } from '@flowpilot/contracts';
import { getProviderSpec } from './catalog.js';
import { verifyProviderHealth } from './healthService.js';

function assertRequiredFields(spec, input) {
  for (const field of spec.credentialFields || []) {
    if (field.required && !String(input[field.name] ?? '').trim()) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Field "${field.label}" is required for ${spec.name}`, 400);
    }
  }
}

function parseServiceAccountJson(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Service Account JSON must be valid JSON', 400);
    }
  }
  if (!obj || typeof obj !== 'object' || !obj.client_email || !obj.private_key) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Service Account JSON must include "client_email" and "private_key"',
      400
    );
  }
  return obj;
}

/**
 * Validates, SSRF-checks, verifies, and normalizes credentials before encrypted storage.
 */
export async function validateAndNormalizeDirectCredentials(provider, rawInput = {}) {
  const spec = getProviderSpec(provider);
  if (!spec) {
    throw new AppError(ERROR_CODES.NOT_FOUND, `Unknown integration provider "${provider}"`, 404);
  }

  assertRequiredFields(spec, rawInput);

  // Access mode safeguard: Database integrations default to read_only unless admin changes later.
  const defaultAccessMode = spec.isDatabase ? 'read_only' : 'read_write';

  let credentials = {};
  let providerAccountId = `${provider}-default`;
  let accountLabel = rawInput.accountLabel ? String(rawInput.accountLabel).trim() : spec.shortName || spec.name;

  if (provider === 'telegram') {
    const botToken = String(rawInput.botToken || '').trim();
    credentials = {
      accessToken: botToken,
      botToken,
      webhookSecret: String(rawInput.webhookSecret || '').trim() || null,
    };
  } else if (provider === 'discord') {
    const botToken = String(rawInput.botToken || '').trim();
    credentials = { accessToken: botToken, botToken };
  } else if (provider === 'notion') {
    const accessToken = String(rawInput.accessToken || '').trim();
    credentials = { accessToken };
  } else if (provider === 'todoist' || provider === 'tally' || provider === 'google_gemini' || provider === 'groq') {
    const key = String(rawInput.apiToken || rawInput.apiKey || '').trim();
    credentials = {
      accessToken: key,
      apiKey: key,
      signingSecret: rawInput.signingSecret ? String(rawInput.signingSecret).trim() : null,
      defaultModel: rawInput.defaultModel ? String(rawInput.defaultModel).trim() : undefined,
    };
  } else if (provider === 'asana' || provider === 'netlify' || provider === 'hubspot' || provider === 'bitbucket' || provider === 'miro' || provider === 'box') {
    const token = String(rawInput.accessToken || rawInput.developerToken || '').trim();
    if (!token) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Access token is required', 400);
    credentials = { accessToken: token };
  } else if (provider === 'gitlab') {
    const baseUrl = String(rawInput.baseUrl || 'https://gitlab.com').trim().replace(/\/$/, '');
    await assertSafeOutboundUrl(baseUrl, { requireHttps: !baseUrl.startsWith('https://gitlab.com') });
    const accessToken = String(rawInput.accessToken || '').trim();
    credentials = { accessToken, baseUrl };
  } else if (provider === 'azure_devops') {
    const org = String(rawInput.organization || '').trim();
    const pat = String(rawInput.personalAccessToken || '').trim();
    if (!/^[a-zA-Z0-9-]+$/.test(org)) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid Azure DevOps organization slug', 400);
    }
    credentials = { accessToken: pat, organization: org };
    accountLabel = `${org} (Azure DevOps)`;
    providerAccountId = `ado-${org}`;
  } else if (provider === 'jenkins') {
    const baseUrl = String(rawInput.baseUrl || '').trim().replace(/\/$/, '');
    await assertSafeOutboundUrl(baseUrl, { requireHttps: true });
    const username = String(rawInput.username || '').trim();
    const apiToken = String(rawInput.apiToken || '').trim();
    credentials = { accessToken: apiToken, baseUrl, username, apiToken };
    accountLabel = `${username}@${new URL(baseUrl).hostname}`;
    providerAccountId = `jenkins-${new URL(baseUrl).hostname}`;
  } else if (provider === 'vercel') {
    const apiToken = String(rawInput.apiToken || '').trim();
    const teamId = String(rawInput.teamId || '').trim() || null;
    credentials = { accessToken: apiToken, teamId };
  } else if (provider === 'docker_hub') {
    const username = String(rawInput.username || '').trim();
    const accessToken = String(rawInput.accessToken || '').trim();
    credentials = { accessToken, username };
    accountLabel = `@${username} (Docker Hub)`;
    providerAccountId = `docker-${username}`;
  } else if (provider === 'freshsales') {
    const domain = String(rawInput.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
    await assertSafeOutboundUrl(`https://${domain}`);
    const apiKey = String(rawInput.apiKey || '').trim();
    credentials = { accessToken: apiKey, domain, apiKey };
    accountLabel = domain;
    providerAccountId = `freshsales-${domain}`;
  } else if (provider === 'supabase') {
    const projectUrl = String(rawInput.projectUrl || '').trim().replace(/\/$/, '');
    await assertSafeOutboundUrl(projectUrl, { requireHttps: true });
    const apiKey = String(rawInput.apiKey || '').trim();
    credentials = { accessToken: apiKey, projectUrl, apiKey };
    accountLabel = new URL(projectUrl).hostname;
    providerAccountId = `supabase-${accountLabel}`;
  } else if (provider === 'postgresql') {
    const uri = String(rawInput.connectionUri || '').trim();
    const parsed = await assertSafeDatabaseUri(uri, ['postgres:', 'postgresql:']);
    credentials = { accessToken: 'db-uri-stored', connectionUri: uri };
    accountLabel = `${parsed.hostname}/${parsed.pathname.replace(/^\//, '')}`;
    providerAccountId = `pg-${parsed.hostname}`;
  } else if (provider === 'mysql') {
    const uri = String(rawInput.connectionUri || '').trim();
    const parsed = await assertSafeDatabaseUri(uri, ['mysql:', 'mysql2:']);
    credentials = { accessToken: 'db-uri-stored', connectionUri: uri };
    accountLabel = `${parsed.hostname}/${parsed.pathname.replace(/^\//, '')}`;
    providerAccountId = `mysql-${parsed.hostname}`;
  } else if (provider === 'mongodb_atlas') {
    const uri = String(rawInput.connectionUri || '').trim();
    const parsed = await assertSafeDatabaseUri(uri, ['mongodb:', 'mongodb+srv:'], {
      skipDnsLookup: uri.startsWith('mongodb+srv://'),
    });
    const database = String(rawInput.database || parsed.pathname.replace(/^\//, '') || 'admin').trim();
    credentials = { accessToken: 'db-uri-stored', connectionUri: uri, database };
    accountLabel = `${parsed.hostname}/${database}`;
    providerAccountId = `mongo-${parsed.hostname}`;
  } else if (provider === 'redis') {
    const uri = String(rawInput.redisUrl || '').trim();
    const parsed = await assertSafeDatabaseUri(uri, ['redis:', 'rediss:']);
    credentials = { accessToken: 'db-uri-stored', redisUrl: uri };
    accountLabel = parsed.hostname;
    providerAccountId = `redis-${parsed.hostname}`;
  } else if (provider === 'firebase' || provider === 'google_bigquery' || provider === 'google_cloud_storage') {
    const projectId = String(rawInput.projectId || '').trim();
    const sa = parseServiceAccountJson(rawInput.serviceAccountJson);
    const resolvedProject = projectId || sa.project_id;
    if (!resolvedProject) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Project ID is required', 400);
    }
    credentials = {
      accessToken: 'service-account-stored',
      projectId: resolvedProject,
      serviceAccountJson: sa,
    };
    accountLabel = `${resolvedProject} (${sa.client_email})`;
    providerAccountId = `${provider}-${resolvedProject}`;
  } else {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Direct credential connection is not supported for "${provider}"`,
      400
    );
  }

  // Verify credentials live against provider API / endpoint
  const health = await verifyProviderHealth(provider, credentials.accessToken, credentials);
  if (!health.ok) {
    throw new AppError(
      ERROR_CODES.INTEGRATION_AUTH_ERROR,
      `${spec.shortName || spec.name} verification failed: ${health.error}`,
      400
    );
  }

  if (health.detail && !rawInput.accountLabel) {
    accountLabel = health.detail;
  }

  return {
    providerAccountId,
    accountLabel,
    scopes: spec.scopes || [],
    credentials,
    accessMode: defaultAccessMode,
  };
}
