import { Router } from 'express';
import { AppError, ERROR_CODES } from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import {
  listRuns,
  getRunById,
  listRunNodes,
  getNodeRunDetail,
  listRunEvents,
  requestRunCancel,
  createWorkflowRunWithOutbox,
} from '../repositories/runRepo.js';
import { getRedis } from '../config/databases.js';
import { diagnoseRunWithAi } from '../services/aiClient.js';
import { triggerWorkerWake } from '../services/workerWake.js';

const router = Router();
router.use(requireAuth);

router.get('/', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const runs = await listRuns(req.workspaceId, {
      workflowId: req.query.workflowId,
      status: req.query.status,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    if (runs.some((r) => r.status === 'queued')) {
      void triggerWorkerWake({ reason: 'queued_run_polled' });
    }
    res.json({ runs });
  } catch (err) {
    next(err);
  }
});

router.get('/:runId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const run = await getRunById(req.workspaceId, req.params.runId);
    if (!run) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
    if (run.status === 'queued') {
      void triggerWorkerWake({ reason: 'queued_run_inspected' });
    }
    res.json({ run });
  } catch (err) {
    next(err);
  }
});

router.get('/:runId/nodes', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const nodes = await listRunNodes(req.workspaceId, req.params.runId);
    res.json({ nodes });
  } catch (err) {
    next(err);
  }
});

router.get('/:runId/nodes/:nodeRunId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const node = await getNodeRunDetail(req.workspaceId, req.params.runId, req.params.nodeRunId);
    if (!node) throw new AppError(ERROR_CODES.NOT_FOUND, 'Node run not found', 404);
    res.json({ node });
  } catch (err) {
    next(err);
  }
});

router.get('/:runId/events', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const wantsSse = req.headers.accept?.includes('text/event-stream');
    const afterSeq = Number(req.headers['last-event-id'] || req.query.after || 0);
    const existing = await listRunEvents(req.workspaceId, req.params.runId, afterSeq);

    if (!wantsSse) {
      return res.json({ events: existing });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    for (const evt of existing) {
      res.write(`id: ${evt.sequence}\nevent: ${evt.eventType}\ndata: ${JSON.stringify(evt)}\n\n`);
    }

    const sub = getRedis().duplicate();
    await sub.subscribe(`run:events:${req.params.runId}`);
    sub.on('message', (_channel, message) => {
      try {
        const evt = JSON.parse(message);
        res.write(`id: ${evt.sequence}\nevent: ${evt.eventType}\ndata: ${message}\n\n`);
      } catch {
        // ignore malformed event
      }
    });

    req.on('close', () => {
      sub.unsubscribe().catch(() => {});
      sub.quit().catch(() => {});
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:runId/cancel', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const cancelled = await requestRunCancel(req.workspaceId, req.params.runId);
    if (!cancelled) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Run is already in a terminal state or not found', 409);
    }
    res.json({ cancelled: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:runId/retry', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const orig = await getRunById(req.workspaceId, req.params.runId);
    if (!orig) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
    const run = await createWorkflowRunWithOutbox({
      workspaceId: req.workspaceId,
      workflowId: orig.workflow_id,
      workflowVersion: orig.workflow_version,
      triggerType: orig.trigger_type,
      executionMode: orig.execution_mode,
      input: orig.context?.input || {},
      triggeredByUserId: req.user.id,
    });
    res.status(202).json({ run });
  } catch (err) {
    next(err);
  }
});

router.post('/:runId/diagnose', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const run = await getRunById(req.workspaceId, req.params.runId);
    if (!run) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
    const nodes = await listRunNodes(req.workspaceId, req.params.runId);
    const rawDiagnosis = await diagnoseRunWithAi(
      {
        runId: run.id,
        workflowId: run.workflow_id,
        workspaceId: req.workspaceId,
        status: run.status,
        errorCode: run.error_code,
        errorSummary: run.error_summary,
        nodeRuns: nodes,
      },
      req.correlationId
    );
    const diagnosis =
      rawDiagnosis?.diagnosis && typeof rawDiagnosis.diagnosis === 'object'
        ? rawDiagnosis.diagnosis
        : rawDiagnosis;
    res.json({ diagnosis, usage: rawDiagnosis?.usage || null });
  } catch (err) {
    next(err);
  }
});

export default router;
