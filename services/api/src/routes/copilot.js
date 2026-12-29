import { Router } from 'express';
import { z } from 'zod';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import {
  createCopilotSession,
  listCopilotSessions,
  getCopilotSession,
  deleteCopilotSession,
  listCopilotMessages,
  handleCopilotMessage,
  confirmCopilotAction,
  cancelCopilotAction,
  getCopilotPreferences,
  upsertCopilotPreferences,
  clearCopilotMemory,
} from '../services/copilot/copilotService.js';
import { getTaskState, listSessionProposals } from '../repositories/copilotRepo.js';
import { config } from '../config/env.js';

const router = Router();
router.use(requireAuth);

router.post('/sessions', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const body = z
      .object({
        title: z.string().max(255).optional(),
        mode: z.enum(['auto', 'build', 'navigate', 'help']).optional(),
      })
      .parse(req.body || {});
    const session = await createCopilotSession({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      title: body.title || 'New Kernel Session',
      mode: body.mode || 'auto',
    });
    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const sessions = await listCopilotSessions({
      workspaceId: req.workspaceId,
      userId: req.user.id,
    });
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions/:sessionId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const session = await getCopilotSession({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      sessionId: req.params.sessionId,
    });
    if (!session) throw new AppError(ERROR_CODES.NOT_FOUND, 'Copilot session not found', 404);
    const [messages, taskState, proposals] = await Promise.all([
      listCopilotMessages({ sessionId: session.id, workspaceId: req.workspaceId, userId: req.user.id }),
      getTaskState({ sessionId: session.id, workspaceId: req.workspaceId, userId: req.user.id }),
      listSessionProposals({ sessionId: session.id, workspaceId: req.workspaceId, userId: req.user.id }),
    ]);
    res.json({ session, messages, taskState, proposals });
  } catch (err) {
    next(err);
  }
});

router.delete('/sessions/:sessionId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const deleted = await deleteCopilotSession({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      sessionId: req.params.sessionId,
    });
    if (!deleted) throw new AppError(ERROR_CODES.NOT_FOUND, 'Copilot session not found', 404);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:sessionId/messages', requireWorkspaceRole('viewer'), async (req, res, next) => {
  const wantsStream =
    config.copilot.streamingEnabled && req.headers.accept?.includes('text/event-stream');

  try {
    const body = z
      .object({
        message: z.string().min(1).max(config.copilot.maxMessageLength),
        inputMode: z.enum(['text', 'voice']).optional(),
        mode: z.enum(['auto', 'build', 'navigate', 'help']).optional(),
        context: z.record(z.any()).optional(),
      })
      .parse(req.body || {});

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const writeEvent = (eventName, payload) => {
        if (!res.writableEnded) {
          res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
        }
      };

      try {
        const result = await handleCopilotMessage({
          workspaceId: req.workspaceId,
          workspaceRole: req.workspaceRole,
          userId: req.user.id,
          sessionId: req.params.sessionId,
          message: body.message,
          inputMode: body.inputMode || 'text',
          mode: body.mode || 'auto',
          clientContext: body.context || {},
          correlationId: req.correlationId,
          ipAddress: req.ip,
          onProgress: (evt) => writeEvent('status', evt),
        });
        writeEvent('result', result);
        res.end();
      } catch (streamErr) {
        writeEvent('error', {
          error: {
            code: streamErr.code || ERROR_CODES.INTERNAL_ERROR,
            message: streamErr.message || 'Copilot request failed',
          },
          correlationId: req.correlationId,
        });
        res.end();
      }
      return;
    }

    const result = await handleCopilotMessage({
      workspaceId: req.workspaceId,
      workspaceRole: req.workspaceRole,
      userId: req.user.id,
      sessionId: req.params.sessionId,
      message: body.message,
      inputMode: body.inputMode || 'text',
      mode: body.mode || 'auto',
      clientContext: body.context || {},
      correlationId: req.correlationId,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:sessionId/actions/:actionId/confirm', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const result = await confirmCopilotAction({
      workspaceId: req.workspaceId,
      workspaceRole: req.workspaceRole,
      userId: req.user.id,
      sessionId: req.params.sessionId,
      actionId: req.params.actionId,
      ipAddress: req.ip,
      correlationId: req.correlationId,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:sessionId/actions/:actionId/cancel', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const result = await cancelCopilotAction({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      sessionId: req.params.sessionId,
      actionId: req.params.actionId,
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/preferences', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const preferences = await getCopilotPreferences({
      workspaceId: req.workspaceId,
      userId: req.user.id,
    });
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

router.patch('/preferences', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const body = z
      .object({
        voiceEnabled: z.boolean().optional(),
        autoSpeak: z.boolean().optional(),
        preferredVoice: z.string().max(128).optional(),
        speechRate: z.number().min(0.5).max(2.0).optional(),
        language: z.string().max(32).optional(),
        preferredMode: z.enum(['auto', 'build', 'navigate', 'help']).optional(),
        verbosity: z.enum(['concise', 'balanced', 'detailed']).optional(),
        retentionDays: z.number().int().min(1).max(365).optional(),
      })
      .parse(req.body || {});
    const preferences = await upsertCopilotPreferences({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      prefs: body,
    });
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

router.delete('/memory', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    await clearCopilotMemory({ workspaceId: req.workspaceId, userId: req.user.id });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.post('/transcribe', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const body = z
      .object({
        audioBase64: z.string().min(1).max(2_000_000),
        mimeType: z.string().max(64).default('audio/webm'),
        language: z.string().max(32).default('en-IN'),
      })
      .parse(req.body || {});

    const aiRes = await fetch(`${config.aiServiceUrl}/internal/v1/audio/transcribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.internalServiceToken,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(35000),
    });
    const data = await aiRes.json().catch(() => ({}));
    if (!aiRes.ok) {
      throw new AppError(ERROR_CODES.EXTERNAL_API_ERROR, data.detail || `Audio transcription failed (${aiRes.status})`, aiRes.status >= 500 ? 502 : aiRes.status);
    }
    res.json({ text: data.text || '', provider: data.provider || 'whisper' });
  } catch (err) {
    next(err);
  }
});

export default router;
