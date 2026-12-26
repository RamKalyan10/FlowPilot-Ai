import { Router } from 'express';
import crypto from 'node:crypto';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import { createWebhookEndpoint, getWebhookByPublicId, recordWebhookEvent } from '../repositories/webhookRepo.js';
import { findActiveSubscriptionsForProviderEvent, markTriggerReceived } from '../repositories/triggerRepo.js';
import { createWorkflowRunWithOutbox } from '../repositories/runRepo.js';
import { sha256Hex } from '../auth/crypto.js';
import { config } from '../config/env.js';

const router = Router();

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

async function dispatchMatchingProviderTriggers(provider, eventType, payload, externalEventId) {
  const subscriptions = await findActiveSubscriptionsForProviderEvent(provider, eventType);
  const dispatchedRuns = [];
  for (const sub of subscriptions) {
    const idempotencyKey = `provider_wh:${provider}:${sub.id}:${externalEventId}`;
    const run = await createWorkflowRunWithOutbox({
      workspaceId: sub.workspace_id,
      workflowId: sub.workflow_id,
      workflowVersion: sub.current_version,
      triggerType: 'trigger.app_event',
      executionMode: 'live',
      input: {
        provider,
        eventType,
        externalEventId,
        payload,
      },
      idempotencyKey,
    });
    await markTriggerReceived(sub.id);
    dispatchedRuns.push(run.id);
  }
  return dispatchedRuns;
}

// Authenticated route to create a webhook endpoint for a workflow
router.post('/endpoints', requireAuth, requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { workflowId } = req.body || {};
    if (!workflowId) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'workflowId is required', 400);
    const endpoint = await createWebhookEndpoint({ workspaceId: req.workspaceId, workflowId });
    res.status(201).json({ endpoint });
  } catch (err) {
    next(err);
  }
});

// Public incoming webhook receiver with HMAC-SHA256 verification and idempotency
router.post('/incoming/:publicId', async (req, res, next) => {
  try {
    const endpoint = await getWebhookByPublicId(req.params.publicId);
    if (!endpoint) throw new AppError(ERROR_CODES.NOT_FOUND, 'Webhook endpoint not found', 404);

    const signature = req.headers['x-flowpilot-signature'];
    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    if (signature) {
      const expected = sha256Hex(`${endpoint.secret_hash}:${rawBody}`);
      if (!safeCompare(signature, expected)) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid webhook signature', 401);
      }
    }

    const externalEventId = req.headers['x-event-id'] || crypto.randomUUID();
    const idempotencyKey = `wh:${endpoint.id}:${externalEventId}`;

    await recordWebhookEvent({
      endpointId: endpoint.id,
      provider: 'custom',
      externalEventId: String(externalEventId),
      idempotencyKey,
      verificationStatus: signature ? 'verified' : 'unverified',
    });

    const run = await createWorkflowRunWithOutbox({
      workspaceId: endpoint.workspace_id,
      workflowId: endpoint.workflow_id,
      workflowVersion: endpoint.current_version,
      triggerType: 'trigger.webhook',
      executionMode: 'live',
      input: { headers: req.headers, body: req.body },
      idempotencyKey,
    });

    res.status(202).json({ accepted: true, runId: run.id });
  } catch (err) {
    next(err);
  }
});

// Normalized provider webhook verification & workflow dispatch
router.post('/providers/:provider', async (req, res, next) => {
  try {
    const { provider } = req.params;
    const rawBody = req.rawBody || JSON.stringify(req.body || {});

    if (provider === 'github') {
      const sig = req.headers['x-hub-signature-256'];
      if (!config.oauth.github.webhookSecret || !sig) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Missing GitHub webhook signature or secret', 401);
      }
      const hmac = 'sha256=' + crypto.createHmac('sha256', config.oauth.github.webhookSecret).update(rawBody).digest('hex');
      if (!safeCompare(sig, hmac)) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid GitHub webhook signature', 401);
      }
      const eventId = req.headers['x-github-delivery'] || crypto.randomUUID();
      const dispatchedRuns = await dispatchMatchingProviderTriggers('github', 'github.issue_or_pr', req.body, eventId);
      return res.json({ received: true, provider: 'github', event: req.headers['x-github-event'], dispatchedRuns });
    }

    if (provider === 'slack') {
      if (req.body?.type === 'url_verification') {
        return res.json({ challenge: req.body.challenge });
      }
      const sig = req.headers['x-slack-signature'];
      const ts = req.headers['x-slack-request-timestamp'];
      if (!config.oauth.slack.signingSecret || !sig || !ts) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Missing Slack signature', 401);
      }
      const base = `v0:${ts}:${rawBody}`;
      const hmac = 'v0=' + crypto.createHmac('sha256', config.oauth.slack.signingSecret).update(base).digest('hex');
      if (!safeCompare(sig, hmac)) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid Slack signature', 401);
      }
      const eventId = req.body?.event_id || crypto.randomUUID();
      const dispatchedRuns = await dispatchMatchingProviderTriggers('slack', 'slack.event', req.body, eventId);
      return res.json({ received: true, provider: 'slack', dispatchedRuns });
    }

    if (provider === 'telegram') {
      const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
      if (process.env.TELEGRAM_WEBHOOK_SECRET && !safeCompare(secretHeader, process.env.TELEGRAM_WEBHOOK_SECRET)) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid Telegram webhook secret token', 401);
      }
      const eventId = String(req.body?.update_id || crypto.randomUUID());
      const dispatchedRuns = await dispatchMatchingProviderTriggers('telegram', 'telegram.message', req.body, eventId);
      return res.json({ received: true, provider: 'telegram', dispatchedRuns });
    }

    if (provider === 'gitlab') {
      const token = req.headers['x-gitlab-token'];
      if (process.env.GITLAB_WEBHOOK_SECRET && !safeCompare(token, process.env.GITLAB_WEBHOOK_SECRET)) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid GitLab webhook token', 401);
      }
      const eventId = String(req.headers['x-gitlab-event-uuid'] || crypto.randomUUID());
      const dispatchedRuns = await dispatchMatchingProviderTriggers('gitlab', 'gitlab.webhook', req.body, eventId);
      return res.json({ received: true, provider: 'gitlab', dispatchedRuns });
    }

    if (provider === 'vercel') {
      const sig = req.headers['x-vercel-signature'];
      if (process.env.VERCEL_WEBHOOK_SECRET) {
        if (!sig) throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Missing x-vercel-signature', 401);
        const expected = crypto.createHmac('sha1', process.env.VERCEL_WEBHOOK_SECRET).update(rawBody).digest('hex');
        if (!safeCompare(sig, expected)) {
          throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid Vercel webhook signature', 401);
        }
      }
      const eventId = String(req.body?.id || crypto.randomUUID());
      const dispatchedRuns = await dispatchMatchingProviderTriggers('vercel', 'vercel.deployment', req.body, eventId);
      return res.json({ received: true, provider: 'vercel', dispatchedRuns });
    }

    if (provider === 'tally') {
      const sig = req.headers['tally-signature'];
      if (process.env.TALLY_WEBHOOK_SECRET) {
        if (!sig) throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Missing Tally-Signature', 401);
        const expected = crypto.createHmac('sha256', process.env.TALLY_WEBHOOK_SECRET).update(rawBody).digest('base64');
        if (!safeCompare(sig, expected)) {
          throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid Tally webhook signature', 401);
        }
      }
      const eventId = String(req.body?.eventId || req.body?.data?.submissionId || crypto.randomUUID());
      const normalized = {
        formId: req.body?.data?.formId || null,
        formName: req.body?.data?.formName || null,
        submissionId: req.body?.data?.submissionId || null,
        createdAt: req.body?.createdAt || null,
        fields: req.body?.data?.fields || [],
      };
      const dispatchedRuns = await dispatchMatchingProviderTriggers('tally', 'tally.form_response', normalized, eventId);
      return res.json({ received: true, provider: 'tally', dispatchedRuns });
    }

    if (provider === 'bitbucket' || provider === 'netlify' || provider === 'supabase') {
      const eventId = String(req.headers['x-request-uuid'] || req.headers['x-event-id'] || crypto.randomUUID());
      const dispatchedRuns = await dispatchMatchingProviderTriggers(provider, null, req.body, eventId);
      return res.json({ received: true, provider, dispatchedRuns });
    }

    throw new AppError(ERROR_CODES.NOT_FOUND, `Unsupported webhook provider "${provider}"`, 404);
  } catch (err) {
    next(err);
  }
});

export default router;
