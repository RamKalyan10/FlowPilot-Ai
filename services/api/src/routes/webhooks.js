import { Router } from 'express';
import crypto from 'node:crypto';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import { createWebhookEndpoint, getWebhookByPublicId, recordWebhookEvent } from '../repositories/webhookRepo.js';
import { createWorkflowRunWithOutbox } from '../repositories/runRepo.js';
import { sha256Hex } from '../auth/crypto.js';
import { config } from '../config/env.js';

const router = Router();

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
      const sigBuf = Buffer.from(String(signature));
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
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

// Provider webhooks (GitHub / Slack)
router.post('/providers/:provider', async (req, res, next) => {
  try {
    const { provider } = req.params;
    if (provider === 'github') {
      const sig = req.headers['x-hub-signature-256'];
      if (!config.oauth.github.webhookSecret || !sig) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Missing GitHub webhook signature or secret', 401);
      }
      const hmac = 'sha256=' + crypto.createHmac('sha256', config.oauth.github.webhookSecret).update(req.rawBody || '').digest('hex');
      if (!crypto.timingSafeEqual(Buffer.from(String(sig)), Buffer.from(hmac))) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid GitHub webhook signature', 401);
      }
      return res.json({ received: true, provider: 'github', event: req.headers['x-github-event'] });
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
      const base = `v0:${ts}:${req.rawBody || ''}`;
      const hmac = 'v0=' + crypto.createHmac('sha256', config.oauth.slack.signingSecret).update(base).digest('hex');
      if (!crypto.timingSafeEqual(Buffer.from(String(sig)), Buffer.from(hmac))) {
        throw new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid Slack signature', 401);
      }
      return res.json({ received: true, provider: 'slack' });
    }

    throw new AppError(ERROR_CODES.NOT_FOUND, `Unsupported webhook provider "${provider}"`, 404);
  } catch (err) {
    next(err);
  }
});

export default router;
