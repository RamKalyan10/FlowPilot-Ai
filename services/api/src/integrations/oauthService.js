import crypto from 'node:crypto';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { config } from '../config/env.js';
import { getRedis } from '../config/databases.js';
import { getProviderSpec } from './catalog.js';

const STATE_TTL_SECONDS = 600;

export async function createOAuthAuthorizationUrl({ provider, workspaceId, userId, requestedScopes }) {
  const spec = getProviderSpec(provider);
  if (!spec) {
    throw new AppError(ERROR_CODES.NOT_FOUND, `Unknown integration provider "${provider}"`, 404);
  }
  if (!spec.isConfigured()) {
    throw new AppError(
      ERROR_CODES.INTEGRATION_NOT_CONFIGURED,
      `Provider "${provider}" is not configured on this server. ${spec.setupInstructions}`,
      400
    );
  }

  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  const redis = getRedis();
  await redis.set(
    `oauth:state:${state}`,
    JSON.stringify({ provider, workspaceId, userId, codeVerifier, createdAt: Date.now() }),
    'EX',
    STATE_TTL_SECONDS
  );

  const scopes = requestedScopes?.length ? requestedScopes : spec.scopes;
  const apiBase = config.apiBaseUrl.replace(/\/$/, '');

  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: config.oauth.google.clientId,
      redirect_uri: config.oauth.google.redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (provider === 'github') {
    const params = new URLSearchParams({
      client_id: config.oauth.github.clientId,
      redirect_uri: `${apiBase}/api/v1/integrations/github/callback`,
      scope: scopes.join(' '),
      state,
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  if (provider === 'slack') {
    const params = new URLSearchParams({
      client_id: config.oauth.slack.clientId,
      redirect_uri: `${apiBase}/api/v1/integrations/slack/callback`,
      scope: scopes.join(','),
      state,
    });
    return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
  }

  if (provider === 'notion') {
    const params = new URLSearchParams({
      client_id: config.oauth.notion.clientId,
      redirect_uri: config.oauth.notion.redirectUri,
      response_type: 'code',
      owner: 'user',
      state,
    });
    return `https://api.notion.com/v1/oauth/authorize?${params.toString()}`;
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `OAuth flow not applicable for provider "${provider}"`, 400);
}

export async function consumeOAuthState(state) {
  const redis = getRedis();
  const key = `oauth:state:${state}`;
  const raw = await redis.get(key);
  if (!raw) {
    throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid or expired OAuth state parameter', 400);
  }
  await redis.del(key);
  return JSON.parse(raw);
}

export async function exchangeOAuthCode({ provider, code, codeVerifier }) {
  if (provider === 'google') {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.oauth.google.clientId,
        client_secret: config.oauth.google.clientSecret,
        redirect_uri: config.oauth.google.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, data.error_description || 'Google OAuth exchange failed', 400);
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000) : null,
      scopes: (data.scope || '').split(' ').filter(Boolean),
      providerAccountId: 'google-user',
      accountLabel: 'Google Account',
    };
  }

  if (provider === 'github') {
    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: config.oauth.github.clientId,
        client_secret: config.oauth.github.clientSecret,
        code,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, data.error_description || 'GitHub OAuth failed', 400);
    return {
      accessToken: data.access_token,
      scopes: (data.scope || '').split(',').filter(Boolean),
      providerAccountId: 'github-user',
      accountLabel: 'GitHub Account',
    };
  }

  if (provider === 'slack') {
    const apiBase = config.apiBaseUrl.replace(/\/$/, '');
    const res = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.oauth.slack.clientId,
        client_secret: config.oauth.slack.clientSecret,
        code,
        redirect_uri: `${apiBase}/api/v1/integrations/slack/callback`,
      }),
    });
    const data = await res.json();
    if (!data.ok) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, data.error || 'Slack OAuth failed', 400);
    return {
      accessToken: data.access_token,
      scopes: (data.scope || '').split(',').filter(Boolean),
      providerAccountId: data.team?.id || 'slack-team',
      accountLabel: data.team?.name || 'Slack Workspace',
    };
  }

  if (provider === 'notion') {
    const basic = Buffer.from(`${config.oauth.notion.clientId}:${config.oauth.notion.clientSecret}`).toString('base64');
    const res = await fetch('https://api.notion.com/v1/oauth/token', {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.oauth.notion.redirectUri,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, data.error_description || 'Notion OAuth failed', 400);
    return {
      accessToken: data.access_token,
      scopes: ['read_content', 'insert_content'],
      providerAccountId: data.workspace_id || 'notion-ws',
      accountLabel: data.workspace_name || 'Notion Workspace',
    };
  }

  throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unsupported OAuth provider "${provider}"`, 400);
}
