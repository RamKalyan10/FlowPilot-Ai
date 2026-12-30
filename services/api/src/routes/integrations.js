import { Router } from 'express';
import { z } from 'zod';
import {
  AppError,
  ERROR_CODES,
  getProviderAccessOptions,
  deriveAccessModeFromPermissions,
  computePermissionsForAccessMode,
} from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import { getCatalogWithStatus, getCategories, getProviderSpec } from '../integrations/catalog.js';
import { createOAuthAuthorizationUrl, consumeOAuthState, exchangeOAuthCode } from '../integrations/oauthService.js';
import { validateAndNormalizeDirectCredentials } from '../integrations/credentialValidator.js';
import { runIntegrationHealthCheck } from '../integrations/healthService.js';
import {
  listWorkspaceIntegrations,
  getIntegrationById,
  getDecryptedCredentials,
  upsertIntegrationWithCredentials,
  updateIntegrationRestrictions,
  revokeAndDeleteIntegration,
} from '../repositories/integrationRepo.js';
import {
  listWorkspaceTriggerSubscriptions,
  createTriggerSubscription,
  updateTriggerSubscriptionStatus,
  deleteTriggerSubscription,
} from '../repositories/triggerRepo.js';
import { config } from '../config/env.js';
import {
  integrationOperationsTotal,
  integrationDurationSeconds,
  integrationErrorsTotal,
} from '../observability/metrics.js';

const router = Router();

router.get('/catalog', requireAuth, (_req, res) => {
  res.json({
    providers: getCatalogWithStatus(),
    categories: getCategories(),
  });
});

router.get('/providers/:provider', requireAuth, (req, res, next) => {
  try {
    const spec = getProviderSpec(req.params.provider);
    if (!spec) throw new AppError(ERROR_CODES.NOT_FOUND, 'Unknown integration provider', 404);
    res.json({
      provider: {
        ...spec,
        configured: spec.isConfigured(),
        oauthConfigured: spec.isOAuthConfigured(),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const integrations = await listWorkspaceIntegrations(req.workspaceId);
    res.json({ integrations });
  } catch (err) {
    next(err);
  }
});

// Trigger subscriptions management
router.get('/triggers', requireAuth, requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const triggers = await listWorkspaceTriggerSubscriptions(req.workspaceId, req.query.workflowId || null);
    res.json({ triggers });
  } catch (err) {
    next(err);
  }
});

router.post('/triggers', requireAuth, requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const parsed = z
      .object({
        workflowId: z.string().min(1),
        integrationId: z.string().min(1),
        eventType: z.string().min(1),
        externalSubscriptionId: z.string().optional(),
      })
      .parse(req.body);

    const integration = await getIntegrationById(req.workspaceId, parsed.integrationId);
    if (!integration) throw new AppError(ERROR_CODES.NOT_FOUND, 'Integration not found in workspace', 404);

    const spec = getProviderSpec(integration.provider);
    const allowedTrigger = (spec?.triggers || []).find((t) => t.event === parsed.eventType || t.type === parsed.eventType);
    if (!allowedTrigger) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        `Provider "${integration.provider}" does not support trigger "${parsed.eventType}"`,
        400
      );
    }

    const trigger = await createTriggerSubscription({
      workspaceId: req.workspaceId,
      workflowId: parsed.workflowId,
      integrationId: integration.id,
      provider: integration.provider,
      eventType: allowedTrigger.event,
      externalSubscriptionId: parsed.externalSubscriptionId || null,
    });
    res.status(201).json({ trigger });
  } catch (err) {
    next(err);
  }
});

router.patch('/triggers/:triggerId', requireAuth, requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { status } = z.object({ status: z.enum(['active', 'paused']) }).parse(req.body);
    const trigger = await updateTriggerSubscriptionStatus(req.workspaceId, req.params.triggerId, status);
    if (!trigger) throw new AppError(ERROR_CODES.NOT_FOUND, 'Trigger subscription not found', 404);
    res.json({ trigger });
  } catch (err) {
    next(err);
  }
});

router.delete('/triggers/:triggerId', requireAuth, requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    await deleteTriggerSubscription(req.workspaceId, req.params.triggerId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// Direct credential / API Key / Bot Token / PAT / Database URI / Service Account connection
router.post('/:provider/credentials', requireAuth, requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    const normalized = await validateAndNormalizeDirectCredentials(req.params.provider, req.body || {});
    const integration = await upsertIntegrationWithCredentials({
      workspaceId: req.workspaceId,
      provider: req.params.provider,
      providerAccountId: normalized.providerAccountId,
      accountLabel: normalized.accountLabel,
      scopes: normalized.scopes,
      credentials: normalized.credentials,
      connectedBy: req.user.id,
      accessMode: normalized.accessMode,
    });
    res.status(201).json({ connected: true, integration });
  } catch (err) {
    next(err);
  }
});

router.post('/:provider/connect', requireAuth, requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    // Allow direct credentials payload seamlessly through /connect if submitted
    if (req.body?.credentials && typeof req.body.credentials === 'object') {
      const normalized = await validateAndNormalizeDirectCredentials(req.params.provider, req.body.credentials);
      const integration = await upsertIntegrationWithCredentials({
        workspaceId: req.workspaceId,
        provider: req.params.provider,
        providerAccountId: normalized.providerAccountId,
        accountLabel: normalized.accountLabel,
        scopes: normalized.scopes,
        credentials: normalized.credentials,
        connectedBy: req.user.id,
        accessMode: normalized.accessMode,
      });
      return res.status(201).json({ connected: true, integration });
    }

    if (req.params.provider === 'notion' && config.oauth.notion.apiToken && !config.oauth.notion.clientId) {
      const normalized = await validateAndNormalizeDirectCredentials('notion', {
        accessToken: config.oauth.notion.apiToken,
      });
      const integration = await upsertIntegrationWithCredentials({
        workspaceId: req.workspaceId,
        provider: 'notion',
        providerAccountId: normalized.providerAccountId,
        accountLabel: normalized.accountLabel,
        scopes: normalized.scopes,
        credentials: normalized.credentials,
        connectedBy: req.user.id,
      });
      return res.json({ connected: true, integration });
    }

    const authUrl = await createOAuthAuthorizationUrl({
      provider: req.params.provider,
      workspaceId: req.workspaceId,
      userId: req.user.id,
      requestedScopes: req.body?.scopes,
      extraConfig: req.body?.extraConfig || {},
    });
    res.json({ authUrl });
  } catch (err) {
    next(err);
  }
});

function getPrimaryAppUrl() {
  return (config.appUrl || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');
}

// Public OAuth callback route (verified via cryptographic Redis-backed state)
router.get('/:provider/callback', async (req, res) => {
  const appUrl = getPrimaryAppUrl();
  try {
    const { code, state, error, configurationId, teamId } = req.query;
    if (error) {
      return res.redirect(`${appUrl}/integrations?error=${encodeURIComponent(String(error))}`);
    }
    if (!code || !state) {
      return res.redirect(`${appUrl}/integrations?error=${encodeURIComponent('Missing OAuth code or state')}`);
    }

    const stateData = await consumeOAuthState(String(state));
    const tokenData = await exchangeOAuthCode({
      provider: stateData.provider,
      code: String(code),
      codeVerifier: stateData.codeVerifier,
    });

    const installationId = tokenData.installationId || (configurationId ? String(configurationId) : null);
    const resolvedTeamId = tokenData.teamId || (teamId ? String(teamId) : null);

    await upsertIntegrationWithCredentials({
      workspaceId: stateData.workspaceId,
      provider: stateData.provider,
      providerAccountId: tokenData.providerAccountId,
      accountLabel: tokenData.accountLabel,
      scopes: tokenData.scopes,
      credentials: {
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken || null,
        ...(installationId ? { installationId } : {}),
        ...(resolvedTeamId ? { teamId: resolvedTeamId } : {}),
        ...(stateData.extraConfig || {}),
      },
      connectedBy: stateData.userId,
      tokenExpiresAt: tokenData.expiresAt || null,
      syncPermissionsOnReconnect: true,
    });

    return res.redirect(`${appUrl}/integrations?connected=${encodeURIComponent(stateData.provider)}`);
  } catch (err) {
    return res.redirect(`${appUrl}/integrations?error=${encodeURIComponent(err.message || 'OAuth callback failed')}`);
  }
});

router.post('/:integrationId/test', requireAuth, requireWorkspaceRole('editor'), async (req, res, next) => {
  const startNs = process.hrtime.bigint();
  let providerName = 'unknown';
  try {
    const existing = await getIntegrationById(req.workspaceId, req.params.integrationId);
    if (existing?.provider) providerName = existing.provider;
    const result = await runIntegrationHealthCheck({
      workspaceId: req.workspaceId,
      integrationId: req.params.integrationId,
    });
    integrationOperationsTotal.inc({ provider: providerName, operation: 'health_check', result: result?.ok ? 'success' : 'error' });
    integrationDurationSeconds.observe({ provider: providerName, operation: 'health_check' }, Number(process.hrtime.bigint() - startNs) / 1e9);
    if (!result?.ok) {
      integrationErrorsTotal.inc({ provider: providerName, error_type: 'health_check_failed' });
    }
    res.json(result);
  } catch (err) {
    integrationOperationsTotal.inc({ provider: providerName, operation: 'health_check', result: 'error' });
    integrationErrorsTotal.inc({ provider: providerName, error_type: err.code || 'exception' });
    next(err);
  }
});

// Live model discovery for AI providers (Google Gemini & Groq)
router.get('/:integrationId/models', requireAuth, requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const integration = await getIntegrationById(req.workspaceId, req.params.integrationId);
    if (!integration) throw new AppError(ERROR_CODES.NOT_FOUND, 'Integration not found', 404);
    if (integration.provider !== 'google_gemini' && integration.provider !== 'groq') {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Model listing is only supported for AI providers', 400);
    }
    const creds = await getDecryptedCredentials(req.workspaceId, integration.id);
    if (!creds?.apiKey && !creds?.accessToken) {
      throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, 'Missing AI provider API key', 400);
    }
    const apiKey = creds.apiKey || creds.accessToken;
    if (integration.provider === 'google_gemini') {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
        signal: AbortSignal.timeout(10000),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, d.error?.message || 'Gemini API error', 400);
      const models = (d.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => ({ id: m.name.replace(/^models\//, ''), displayName: m.displayName || m.name }));
      return res.json({ models });
    }
    const r = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, d.error?.message || 'Groq API error', 400);
    const models = (d.data || []).map((m) => ({ id: m.id, displayName: m.id }));
    res.json({ models });
  } catch (err) {
    next(err);
  }
});

router.patch('/:integrationId/restrictions', requireAuth, requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    const existing = await getIntegrationById(req.workspaceId, req.params.integrationId);
    if (!existing) throw new AppError(ERROR_CODES.NOT_FOUND, 'Integration not found', 404);

    const body = z
      .object({
        accessMode: z.enum(['read_only', 'read_write', 'disabled']).optional(),
        allowedPermissions: z.array(z.string()).optional(),
      })
      .parse(req.body || {});

    const validIds = new Set(getProviderAccessOptions(existing.provider).map((o) => o.id));
    let nextPermissions;
    let nextMode;

    if (Array.isArray(body.allowedPermissions)) {
      const invalid = body.allowedPermissions.filter((id) => !validIds.has(id));
      if (invalid.length > 0) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          `Unsupported permissions for ${existing.provider}: ${invalid.join(', ')}`,
          400
        );
      }
      nextPermissions = [...new Set(body.allowedPermissions)];
      nextMode = deriveAccessModeFromPermissions(existing.provider, nextPermissions);
    } else if (body.accessMode) {
      nextMode = body.accessMode;
      nextPermissions = computePermissionsForAccessMode(existing.provider, body.accessMode);
    } else {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Provide either allowedPermissions or accessMode', 400);
    }

    const updated = await updateIntegrationRestrictions(req.workspaceId, req.params.integrationId, {
      accessMode: nextMode,
      allowedPermissions: nextPermissions,
    });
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
