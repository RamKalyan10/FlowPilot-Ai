import crypto from 'node:crypto';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { config } from '../config/env.js';
import { getRedis } from '../config/databases.js';
import { getProviderSpec } from './catalog.js';

const STATE_TTL_SECONDS = 600;

function getApiBase() {
  return (config.apiBaseUrl || 'http://localhost:4000').replace(/\/$/, '');
}

function getOAuthProviderConfig(provider) {
  const apiBase = getApiBase();
  const callback = `${apiBase}/api/v1/integrations/${provider}/callback`;

  const registry = {
    google: {
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      clientId: config.oauth.google.clientId,
      clientSecret: config.oauth.google.clientSecret,
      redirectUri: config.oauth.google.redirectUri || callback,
      pkce: true,
      extraAuthParams: { access_type: 'offline', prompt: 'consent' },
      defaultLabel: 'Google Account',
      defaultAccountId: 'google-user',
    },
    github: {
      authUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      clientId: config.oauth.github.clientId,
      clientSecret: config.oauth.github.clientSecret,
      redirectUri: callback,
      pkce: false,
      defaultLabel: 'GitHub Account',
      defaultAccountId: 'github-user',
    },
    slack: {
      authUrl: 'https://slack.com/oauth/v2/authorize',
      tokenUrl: 'https://slack.com/api/oauth.v2.access',
      clientId: config.oauth.slack.clientId,
      clientSecret: config.oauth.slack.clientSecret,
      redirectUri: callback,
      scopeSeparator: ',',
      pkce: false,
      defaultLabel: 'Slack Workspace',
      defaultAccountId: 'slack-team',
    },
    notion: {
      authUrl: 'https://api.notion.com/v1/oauth/authorize',
      tokenUrl: 'https://api.notion.com/v1/oauth/token',
      clientId: config.oauth.notion.clientId,
      clientSecret: config.oauth.notion.clientSecret,
      redirectUri: config.oauth.notion.redirectUri || callback,
      pkce: false,
      extraAuthParams: { owner: 'user' },
      basicAuthTokenExchange: true,
      jsonTokenExchange: true,
      defaultLabel: 'Notion Workspace',
      defaultAccountId: 'notion-ws',
    },
    microsoft_outlook: {
      authUrl: `https://login.microsoftonline.com/${config.oauth.microsoft.tenantId}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${config.oauth.microsoft.tenantId}/oauth2/v2.0/token`,
      clientId: config.oauth.microsoft.clientId,
      clientSecret: config.oauth.microsoft.clientSecret,
      redirectUri: callback,
      pkce: true,
      extraAuthParams: { response_mode: 'query' },
      defaultLabel: 'Microsoft Outlook',
      defaultAccountId: 'outlook-user',
    },
    microsoft_onedrive: {
      authUrl: `https://login.microsoftonline.com/${config.oauth.microsoft.tenantId}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${config.oauth.microsoft.tenantId}/oauth2/v2.0/token`,
      clientId: config.oauth.microsoft.clientId,
      clientSecret: config.oauth.microsoft.clientSecret,
      redirectUri: callback,
      pkce: true,
      extraAuthParams: { response_mode: 'query' },
      defaultLabel: 'Microsoft OneDrive',
      defaultAccountId: 'onedrive-user',
    },
    zoom: {
      authUrl: 'https://zoom.us/oauth/authorize',
      tokenUrl: 'https://zoom.us/oauth/token',
      clientId: config.oauth.zoom.clientId,
      clientSecret: config.oauth.zoom.clientSecret,
      redirectUri: callback,
      pkce: true,
      basicAuthTokenExchange: true,
      defaultLabel: 'Zoom Account',
      defaultAccountId: 'zoom-user',
    },
    todoist: {
      authUrl: 'https://todoist.com/oauth/authorize',
      tokenUrl: 'https://todoist.com/oauth/access_token',
      clientId: config.oauth.todoist.clientId,
      clientSecret: config.oauth.todoist.clientSecret,
      redirectUri: callback,
      scopeSeparator: ',',
      pkce: false,
      defaultLabel: 'Todoist Account',
      defaultAccountId: 'todoist-user',
    },
    asana: {
      authUrl: 'https://app.asana.com/-/oauth_authorize',
      tokenUrl: 'https://app.asana.com/-/oauth_token',
      clientId: config.oauth.asana.clientId,
      clientSecret: config.oauth.asana.clientSecret,
      redirectUri: callback,
      pkce: true,
      defaultLabel: 'Asana Workspace',
      defaultAccountId: 'asana-user',
    },
    gitlab: {
      authUrl: `${config.oauth.gitlab.baseUrl.replace(/\/$/, '')}/oauth/authorize`,
      tokenUrl: `${config.oauth.gitlab.baseUrl.replace(/\/$/, '')}/oauth/token`,
      clientId: config.oauth.gitlab.clientId,
      clientSecret: config.oauth.gitlab.clientSecret,
      redirectUri: callback,
      pkce: true,
      defaultLabel: 'GitLab Account',
      defaultAccountId: 'gitlab-user',
    },
    bitbucket: {
      authUrl: 'https://bitbucket.org/site/oauth2/authorize',
      tokenUrl: 'https://bitbucket.org/site/oauth2/access_token',
      clientId: config.oauth.bitbucket.clientId,
      clientSecret: config.oauth.bitbucket.clientSecret,
      redirectUri: callback,
      pkce: false,
      basicAuthTokenExchange: true,
      defaultLabel: 'Bitbucket Account',
      defaultAccountId: 'bitbucket-user',
    },
    netlify: {
      authUrl: 'https://app.netlify.com/authorize',
      tokenUrl: 'https://api.netlify.com/oauth/token',
      clientId: config.oauth.netlify.clientId,
      clientSecret: config.oauth.netlify.clientSecret,
      redirectUri: callback,
      pkce: false,
      defaultLabel: 'Netlify Account',
      defaultAccountId: 'netlify-user',
    },
    hubspot: {
      authUrl: 'https://app.hubspot.com/oauth/authorize',
      tokenUrl: 'https://api.hubapi.com/oauth/v1/token',
      clientId: config.oauth.hubspot.clientId,
      clientSecret: config.oauth.hubspot.clientSecret,
      redirectUri: callback,
      pkce: false,
      defaultLabel: 'HubSpot CRM',
      defaultAccountId: 'hubspot-portal',
    },
    zoho_crm: {
      authUrl: `${config.oauth.zoho.accountsUrl.replace(/\/$/, '')}/oauth/v2/auth`,
      tokenUrl: `${config.oauth.zoho.accountsUrl.replace(/\/$/, '')}/oauth/v2/token`,
      clientId: config.oauth.zoho.clientId,
      clientSecret: config.oauth.zoho.clientSecret,
      redirectUri: callback,
      scopeSeparator: ',',
      pkce: false,
      extraAuthParams: { access_type: 'offline', prompt: 'consent' },
      defaultLabel: 'Zoho CRM',
      defaultAccountId: 'zoho-crm-user',
    },
    zoho_books: {
      authUrl: `${config.oauth.zoho.accountsUrl.replace(/\/$/, '')}/oauth/v2/auth`,
      tokenUrl: `${config.oauth.zoho.accountsUrl.replace(/\/$/, '')}/oauth/v2/token`,
      clientId: config.oauth.zoho.clientId,
      clientSecret: config.oauth.zoho.clientSecret,
      redirectUri: callback,
      scopeSeparator: ',',
      pkce: false,
      extraAuthParams: { access_type: 'offline', prompt: 'consent' },
      defaultLabel: 'Zoho Books',
      defaultAccountId: 'zoho-books-org',
    },
    dropbox: {
      authUrl: 'https://www.dropbox.com/oauth2/authorize',
      tokenUrl: 'https://api.dropboxapi.com/oauth2/token',
      clientId: config.oauth.dropbox.clientId,
      clientSecret: config.oauth.dropbox.clientSecret,
      redirectUri: callback,
      pkce: true,
      extraAuthParams: { token_access_type: 'offline' },
      defaultLabel: 'Dropbox Account',
      defaultAccountId: 'dropbox-user',
    },
    box: {
      authUrl: 'https://account.box.com/api/oauth2/authorize',
      tokenUrl: 'https://api.box.com/oauth2/token',
      clientId: config.oauth.box.clientId,
      clientSecret: config.oauth.box.clientSecret,
      redirectUri: callback,
      pkce: true,
      defaultLabel: 'Box Account',
      defaultAccountId: 'box-user',
    },
    miro: {
      authUrl: 'https://miro.com/oauth/authorize',
      tokenUrl: 'https://api.miro.com/v1/oauth/token',
      clientId: config.oauth.miro.clientId,
      clientSecret: config.oauth.miro.clientSecret,
      redirectUri: callback,
      pkce: false,
      defaultLabel: 'Miro Team',
      defaultAccountId: 'miro-user',
    },
  };

  return registry[provider] || null;
}

export async function createOAuthAuthorizationUrl({ provider, workspaceId, userId, requestedScopes, extraConfig = {} }) {
  const spec = getProviderSpec(provider);
  if (!spec) {
    throw new AppError(ERROR_CODES.NOT_FOUND, `Unknown integration provider "${provider}"`, 404);
  }
  const oauthCfg = getOAuthProviderConfig(provider);
  if (!oauthCfg) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `OAuth flow is not used by provider "${provider}"`, 400);
  }
  if (!spec.isOAuthConfigured() || !oauthCfg.clientId || !oauthCfg.clientSecret) {
    throw new AppError(
      ERROR_CODES.INTEGRATION_NOT_CONFIGURED,
      `OAuth credentials for "${provider}" are not configured on the server. ${spec.setupInstructions}`,
      400
    );
  }

  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

  const redis = getRedis();
  await redis.set(
    `oauth:state:${state}`,
    JSON.stringify({ provider, workspaceId, userId, codeVerifier, extraConfig, createdAt: Date.now() }),
    'EX',
    STATE_TTL_SECONDS
  );

  const scopes = requestedScopes?.length ? requestedScopes : spec.scopes;
  const params = new URLSearchParams({
    client_id: oauthCfg.clientId,
    redirect_uri: oauthCfg.redirectUri,
    response_type: 'code',
    scope: scopes.join(oauthCfg.scopeSeparator || ' '),
    state,
    ...(oauthCfg.extraAuthParams || {}),
  });

  if (oauthCfg.pkce) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }

  return `${oauthCfg.authUrl}?${params.toString()}`;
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
  const oauthCfg = getOAuthProviderConfig(provider);
  if (!oauthCfg) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `OAuth flow not applicable for "${provider}"`, 400);
  }

  const headers = { Accept: 'application/json' };
  let body;

  if (oauthCfg.basicAuthTokenExchange) {
    const basic = Buffer.from(`${oauthCfg.clientId}:${oauthCfg.clientSecret}`).toString('base64');
    headers.Authorization = `Basic ${basic}`;
  }

  if (oauthCfg.jsonTokenExchange) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({
      grant_type: 'authorization_code',
      code,
      redirect_uri: oauthCfg.redirectUri,
      ...(oauthCfg.pkce ? { code_verifier: codeVerifier } : {}),
    });
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: oauthCfg.redirectUri,
    });
    if (!oauthCfg.basicAuthTokenExchange) {
      form.set('client_id', oauthCfg.clientId);
      form.set('client_secret', oauthCfg.clientSecret);
    }
    if (oauthCfg.pkce && codeVerifier) {
      form.set('code_verifier', codeVerifier);
    }
    body = form;
  }

  const res = await fetch(oauthCfg.tokenUrl, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));

  if (provider === 'slack') {
    if (!data.ok) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, data.error || 'Slack OAuth failed', 400);
    return {
      accessToken: data.access_token,
      scopes: (data.scope || '').split(',').filter(Boolean),
      providerAccountId: data.team?.id || oauthCfg.defaultAccountId,
      accountLabel: data.team?.name || oauthCfg.defaultLabel,
    };
  }

  if (!res.ok || data.error) {
    throw new AppError(
      ERROR_CODES.INTEGRATION_AUTH_ERROR,
      data.error_description || data.message || data.error || `${provider} OAuth exchange failed`,
      400
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000) : null,
    scopes: typeof data.scope === 'string' ? data.scope.split(/[\s,]+/).filter(Boolean) : [],
    providerAccountId: data.workspace_id || data.account_id || data.user_id || oauthCfg.defaultAccountId,
    accountLabel: data.workspace_name || data.team_name || oauthCfg.defaultLabel,
  };
}

export async function refreshOAuthAccessToken(provider, refreshToken) {
  const oauthCfg = getOAuthProviderConfig(provider);
  if (!oauthCfg || !refreshToken || !oauthCfg.clientId || !oauthCfg.clientSecret) {
    return null;
  }

  const headers = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  if (oauthCfg.basicAuthTokenExchange) {
    const basic = Buffer.from(`${oauthCfg.clientId}:${oauthCfg.clientSecret}`).toString('base64');
    headers.Authorization = `Basic ${basic}`;
  } else {
    form.set('client_id', oauthCfg.clientId);
    form.set('client_secret', oauthCfg.clientSecret);
  }

  const res = await fetch(oauthCfg.tokenUrl, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const errMsg = data.error_description || data.error || `Token refresh HTTP ${res.status}`;
    throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, errMsg, 401);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000) : null,
  };
}
