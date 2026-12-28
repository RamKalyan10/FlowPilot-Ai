import { Router } from 'express';
import { z } from 'zod';
import {
  AppError,
  ERROR_CODES,
  validateWorkflowDefinition,
  listNodeDefinitions,
  EXECUTION_MODES,
} from '@flowpilot/contracts';
import { requireAuth } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import {
  listWorkflows,
  getWorkflowById,
  createWorkflow,
  createWorkflowNewVersion,
  updateWorkflowStatus,
  listWorkflowVersions,
  getWorkflowVersion,
} from '../repositories/workflowRepo.js';
import { createWorkflowRunWithOutbox } from '../repositories/runRepo.js';
import { listWorkspaceIntegrations } from '../repositories/integrationRepo.js';
import { syncScheduleForWorkflow } from '../repositories/scheduleRepo.js';
import { generateWorkflowWithAi } from '../services/aiClient.js';
import { simulateWorkflow } from '../services/simulationService.js';
import {
  workflowCreationsTotal,
  workflowExecutionRequestsTotal,
} from '../observability/metrics.js';

const router = Router();
router.use(requireAuth);

router.get('/nodes/registry', (_req, res) => {
  res.json({ nodes: listNodeDefinitions() });
});

router.post('/generate', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const body = z
      .object({
        prompt: z.string().min(5).max(4000),
        sessionId: z.string().optional(),
        clarifications: z.record(z.any()).optional(),
      })
      .parse(req.body);

    const integrations = await listWorkspaceIntegrations(req.workspaceId);
    const connectedProviders = integrations
      .filter((i) => i.connection_status === 'connected')
      .map((i) => ({ id: i.id, provider: i.provider, accountLabel: i.account_label, scopes: i.scopes_json }));

    const aiResult = await generateWorkflowWithAi(
      {
        workspaceId: req.workspaceId,
        userId: req.user.id,
        prompt: body.prompt,
        sessionId: body.sessionId,
        clarifications: body.clarifications || {},
        connectedIntegrations: connectedProviders,
      },
      req.correlationId
    );

    let validation = null;
    if (aiResult.workflow) {
      validation = validateWorkflowDefinition(aiResult.workflow);
    }

    res.json({
      ...aiResult,
      validation,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const workflows = await listWorkflows(req.workspaceId, {
      status: req.query.status,
      search: req.query.search,
    });
    res.json({ workflows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { definition, changeSummary } = z
      .object({
        definition: z.record(z.any()),
        changeSummary: z.string().max(500).optional(),
      })
      .parse(req.body);

    const validation = validateWorkflowDefinition(definition);
    const status = validation.valid ? 'validated' : 'draft';
    const workflow = await createWorkflow({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      definition,
      status,
      changeSummary,
    });
    workflowCreationsTotal.inc({ status });

    res.status(201).json({ workflow, validation });
  } catch (err) {
    next(err);
  }
});

router.get('/:workflowId', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const workflow = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!workflow) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    res.json({ workflow });
  } catch (err) {
    next(err);
  }
});

router.patch('/:workflowId', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { definition, changeSummary } = z
      .object({
        definition: z.record(z.any()),
        changeSummary: z.string().max(500).optional(),
      })
      .parse(req.body);

    const validation = validateWorkflowDefinition(definition);
    const workflow = await createWorkflowNewVersion({
      workspaceId: req.workspaceId,
      workflowId: req.params.workflowId,
      userId: req.user.id,
      definition,
      status: validation.valid ? 'validated' : 'draft',
      changeSummary,
    });

    if (!workflow) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    res.json({ workflow, validation });
  } catch (err) {
    next(err);
  }
});

router.delete('/:workflowId', requireWorkspaceRole('admin'), async (req, res, next) => {
  try {
    await updateWorkflowStatus(req.workspaceId, req.params.workflowId, 'archived');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

router.get('/:workflowId/versions', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const versions = await listWorkflowVersions(req.workspaceId, req.params.workflowId);
    res.json({ versions });
  } catch (err) {
    next(err);
  }
});

router.get('/:workflowId/versions/:version', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const version = await getWorkflowVersion(req.workspaceId, req.params.workflowId, req.params.version);
    if (!version) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow version not found', 404);
    res.json({ version });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/validate', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const workflow = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!workflow) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const validation = validateWorkflowDefinition(req.body?.definition || workflow.definition);
    res.json({ validation });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/simulate', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const workflow = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!workflow) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const { fixtures } = z.object({ fixtures: z.record(z.any()).optional() }).parse(req.body || {});
    const result = simulateWorkflow(workflow.definition, fixtures);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

async function enqueueRunHandler(executionMode) {
  return async (req, res, next) => {
    try {
      const workflow = await getWorkflowById(req.workspaceId, req.params.workflowId);
      if (!workflow) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);

      const validation = validateWorkflowDefinition(workflow.definition);
      if (!validation.valid) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Workflow must pass validation before execution', 400, validation.errors);
      }

      const idempotencyKey = req.headers['idempotency-key'] || undefined;
      const run = await createWorkflowRunWithOutbox({
        workspaceId: req.workspaceId,
        workflowId: workflow.id,
        workflowVersion: workflow.current_version,
        triggerType: workflow.trigger_type,
        executionMode,
        input: req.body?.input || {},
        idempotencyKey,
        triggeredByUserId: req.user.id,
      });
      workflowExecutionRequestsTotal.inc({
        mode: executionMode || 'live',
        trigger_type: workflow.trigger_type || 'manual',
      });

      res.status(202).json({ run });
    } catch (err) {
      next(err);
    }
  };
}

router.post('/:workflowId/test', requireWorkspaceRole('editor'), await enqueueRunHandler(EXECUTION_MODES.TEST));
router.post('/:workflowId/execute', requireWorkspaceRole('editor'), await enqueueRunHandler(EXECUTION_MODES.LIVE));

router.post('/:workflowId/activate', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const validation = validateWorkflowDefinition(wf.definition);
    if (!validation.valid) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Cannot activate invalid workflow', 400, validation.errors);
    }
    const updated = await updateWorkflowStatus(req.workspaceId, req.params.workflowId, 'active');
    await syncScheduleForWorkflow({
      workspaceId: req.workspaceId,
      workflowId: req.params.workflowId,
      definition: wf.definition,
      enabled: true,
    });
    res.json({ workflow: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/pause', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const updated = await updateWorkflowStatus(req.workspaceId, req.params.workflowId, 'paused');
    if (updated) {
      await syncScheduleForWorkflow({
        workspaceId: req.workspaceId,
        workflowId: req.params.workflowId,
        definition: updated.definition,
        enabled: false,
      });
    }
    res.json({ workflow: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/resume', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const updated = await updateWorkflowStatus(req.workspaceId, req.params.workflowId, 'active');
    if (updated) {
      await syncScheduleForWorkflow({
        workspaceId: req.workspaceId,
        workflowId: req.params.workflowId,
        definition: updated.definition,
        enabled: true,
      });
    }
    res.json({ workflow: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
