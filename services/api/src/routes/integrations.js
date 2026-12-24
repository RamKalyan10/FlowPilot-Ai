import { Router } from 'express';
import { z } from 'zod';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import { getCatalogWithStatus } from '../integrations/catalog.js';
import { createOAuthAuthorizationUrl, consumeOAuthState, exchangeOAuthCode } from '../integrations/oauthService.js';
import {
  listWorkspaceIntegrations,
  getIntegrationById,
  upsertIntegrationWithCredentials,
  updateIntegrationStatus,
  updateIntegrationRestrictions,
  revokeAndDeleteIntegration,
  getDecryptedCredentials,
} from '../repositories/integrationRepo.js';
import { config } from '../config/env.js';

const router = Router();

router.get('/catalog', requireAuth, (_req, res) => {
  res.json({ providers: getCatalogWithStatus() });
});

router.get('/', requireAuth, requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const integrations = await listWorkspaceIntegrations(req.workspaceId);
    res.json({ integrations });
  } catch (err) {
    next(err);
  }
});

router.post('/:provider/connect', requireAuth, requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    if (req.params.provider === 'notion' && config.oauth.notion.apiToken && !config.oauth.notion.clientId) {
      const meRes = await fetch('https://api.notion.com/v1/users/me', {
        headers: {
          Authorization: `Bearer ${config.oauth.notion.apiToken}`,
          'Notion-Version': '2022-06-28',
        },
      });
      const meData = await meRes.json().catch(() => ({}));
      if (!meRes.ok) {
        throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, meData.message || 'Invalid NOTION_API_TOKEN', 400);
      }
      const integration = await upsertIntegrationWithCredentials({
        workspaceId: req.workspaceId,
        provider: 'notion',
        providerAccountId: meData.id || 'notion-internal',
        accountLabel: meData.name || 'Notion Workspace',
        scopes: ['read_content', 'insert_content'],
        credentials: { accessToken: config.oauth.notion.apiToken },
        connectedBy: req.user.id,
      });
      return res.json({ connected: true, integration });
    }

    const authUrl = await createOAuthAuthorizationUrl({
      provider: req.params.provider,
      workspaceId: req.workspaceId,
      userId: req.user.id,
      requestedScopes: req.body?.scopes,
    });
    res.json({ authUrl });
  } catch (err) {
    next(err);
  }
});

// Public OAuth callback route (verified via cryptographic Redis-backed state)
router.get('/:provider/callback', async (req, res, next) => {
  try {
    const { code, state, error } = req.query;
    if (error) {
      return res.redirect(`${config.appUrl}/integrations?error=${encodeURIComponent(String(error))}`);
    }
    if (!code || !state) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Missing OAuth code or state', 400);
    }

    const stateData = await consumeOAuthState(String(state));
    const tokenData = await exchangeOAuthCode({
      provider: stateData.provider,
      code: String(code),
      codeVerifier: stateData.codeVerifier,
    });

    await upsertIntegrationWithCredentials({
      workspaceId: stateData.workspaceId,
      provider: stateData.provider,
      providerAccountId: tokenData.providerAccountId,
      accountLabel: tokenData.accountLabel,
      scopes: tokenData.scopes,
      credentials: {
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken || null,
      },
      connectedBy: stateData.userId,
      tokenExpiresAt: tokenData.expiresAt || null,
    });

    return res.redirect(`${config.appUrl}/integrations?connected=${encodeURIComponent(stateData.provider)}`);
  } catch (err) {
    next(err);
  }
});

async function verifyProviderHealth(provider, accessToken) {
  if (provider === 'google') {
    const r = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.email || 'Google account verified' } : { ok: false, error: d.error?.message || `Google HTTP ${r.status}` };
  }
  if (provider === 'github') {
    const r = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${accessToken}`, 'User-Agent': 'FlowPilot-AI' },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: `@${d.login}` } : { ok: false, error: d.message || `GitHub HTTP ${r.status}` };
  }
  if (provider === 'slack') {
    const r = await fetch('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return d.ok ? { ok: true, detail: `${d.team} (@${d.user})` } : { ok: false, error: d.error || 'Slack auth.test failed' };
  }
  if (provider === 'notion') {
    const r = await fetch('https://api.notion.com/v1/users/me', {
      headers: { Authorization: `Bearer ${accessToken}`, 'Notion-Version': '2022-06-28' },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, detail: d.name || 'Notion verified' } : { ok: false, error: d.message || `Notion HTTP ${r.status}` };
  }
  return { ok: true, detail: 'Credentials present' };
}

router.post('/:integrationId/test', requireAuth, requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const integration = await getIntegrationById(req.workspaceId, req.params.integrationId);
    if (!integration) throw new AppError(ERROR_CODES.NOT_FOUND, 'Integration not found', 404);
    const creds = await getDecryptedCredentials(req.workspaceId, integration.id);
    if (!creds?.accessToken) {
      const updated = await updateIntegrationStatus(req.workspaceId, integration.id, {
        status: 'error',
        lastError: 'No stored access token found',
      });
      return res.json({ healthy: false, message: 'No stored access token found', integration: updated });
    }

    let accessToken = creds.accessToken;
    if (integration.provider === 'google' && creds.refreshToken) {
      const exp = integration.token_expires_at ? new Date(integration.token_expires_at).getTime() : 0;
      if (!exp || exp - Date.now() < 120000) {
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: config.oauth.google.clientId,
            client_secret: config.oauth.google.clientSecret,
            refresh_token: creds.refreshToken,
            grant_type: 'refresh_token',
          }),
        });
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (tokenRes.ok && tokenData.access_token) {
          accessToken = tokenData.access_token;
          await upsertIntegrationWithCredentials({
            workspaceId: req.workspaceId,
            provider: 'google',
            providerAccountId: integration.provider_account_id,
            accountLabel: integration.account_label,
            scopes: integration.scopes_json,
            credentials: { ...creds, accessToken },
            connectedBy: integration.connected_by,
            tokenExpiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
          });
        }
      }
    }

    const check = await verifyProviderHealth(integration.provider, accessToken);
    if (!check.ok) {
      const updated = await updateIntegrationStatus(req.workspaceId, integration.id, {
        status: 'error',
        lastError: check.error,
      });
      return res.json({ healthy: false, message: check.error, integration: updated });
    }

    const updated = await updateIntegrationStatus(req.workspaceId, integration.id, {
      status: 'connected',
      lastError: null,
    });
    res.json({ healthy: true, message: check.detail, integration: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/:integrationId/restrictions', requireAuth, requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    const { accessMode } = z
      .object({ accessMode: z.enum(['read_only', 'read_write', 'disabled']) })
      .parse(req.body);
    const updated = await updateIntegrationRestrictions(req.workspaceId, req.params.integrationId, accessMode);
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Integration not found', 404);
    res.json({ integration: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:integrationId', requireAuth, requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    await revokeAndDeleteIntegration(req.workspaceId, req.params.integrationId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
