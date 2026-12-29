import { Router } from 'express';
import { z } from 'zod';
import {
  AppError,
  ERROR_CODES,
  validateWorkflowDefinition,
  listNodeDefinitions,
  analyzeNodeReplacement,
  analyzeNodeDisable,
  computeWorkflowDiff,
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
  publishWorkflowVersion,
  updateWorkflowFavorite,
  listWorkflowVersions,
  getWorkflowVersion,
} from '../repositories/workflowRepo.js';
import { config } from '../config/env.js';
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
      folder: req.query.folder,
      favorite: req.query.favorite,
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

router.get('/:workflowId/versions/:version/diff', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const verDoc = await getWorkflowVersion(req.workspaceId, req.params.workflowId, req.params.version);
    if (!verDoc?.definition) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow version not found', 404);
    const compareVer = req.query.compareTo
      ? await getWorkflowVersion(req.workspaceId, req.params.workflowId, req.query.compareTo)
      : null;
    const baseDef = compareVer?.definition || wf.definition;
    const diff = computeWorkflowDiff(verDoc.definition, baseDef);
    res.json({ version: Number(req.params.version), compareTo: compareVer ? Number(req.query.compareTo) : wf.current_version, diff });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/versions/:version/restore', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const verDoc = await getWorkflowVersion(req.workspaceId, req.params.workflowId, req.params.version);
    if (!verDoc?.definition) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow version not found', 404);
    const validation = validateWorkflowDefinition(verDoc.definition);
    const workflow = await createWorkflowNewVersion({
      workspaceId: req.workspaceId,
      workflowId: req.params.workflowId,
      userId: req.user.id,
      definition: verDoc.definition,
      status: validation.valid ? 'validated' : 'draft',
      changeSummary: `Restored from v${req.params.version}`,
    });
    res.json({ workflow, validation });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/duplicate', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!wf?.definition) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const copyDef = {
      ...wf.definition,
      name: `${wf.definition.name || wf.name} (Copy)`,
    };
    const validation = validateWorkflowDefinition(copyDef);
    const created = await createWorkflow({
      workspaceId: req.workspaceId,
      userId: req.user.id,
      definition: copyDef,
      status: validation.valid ? 'validated' : 'draft',
      changeSummary: `Duplicated from "${wf.name}"`,
    });
    res.status(201).json({ workflow: created, validation });
  } catch (err) {
    next(err);
  }
});

router.patch('/:workflowId/favorite', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const { isFavorite } = z.object({ isFavorite: z.boolean() }).parse(req.body || {});
    const workflow = await updateWorkflowFavorite(req.workspaceId, req.params.workflowId, isFavorite);
    if (!workflow) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    res.json({ workflow });
  } catch (err) {
    next(err);
  }
});

router.patch('/:workflowId/settings', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!wf?.definition) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const body = z
      .object({
        name: z.string().min(1).max(160).optional(),
        description: z.string().max(2000).optional(),
        folder: z.string().max(120).optional(),
        tags: z.array(z.string().max(40)).max(20).optional(),
        settings: z.record(z.any()).optional(),
        schedule: z
          .object({
            cron: z.string().min(3).max(128),
            timezone: z.string().min(1).max(64).default('Asia/Kolkata'),
            enabled: z.boolean().optional(),
          })
          .optional(),
      })
      .parse(req.body || {});

    const nextDef = {
      ...wf.definition,
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.folder !== undefined ? { folder: body.folder } : {}),
      ...(body.tags !== undefined ? { tags: body.tags } : {}),
      settings: { ...(wf.definition.settings || {}), ...(body.settings || {}) },
    };

    if (body.schedule) {
      const trigId = nextDef.trigger?.nodeId;
      nextDef.nodes = (nextDef.nodes || []).map((n) =>
        n.id === trigId
          ? {
              ...n,
              type: 'trigger.schedule',
              config: { ...(n.config || {}), cron: body.schedule.cron, timezone: body.schedule.timezone },
            }
          : n
      );
    }

    const validation = validateWorkflowDefinition(nextDef);
    const workflow = await createWorkflowNewVersion({
      workspaceId: req.workspaceId,
      workflowId: req.params.workflowId,
      userId: req.user.id,
      definition: nextDef,
      status: wf.status === 'active' ? 'active' : validation.valid ? 'validated' : 'draft',
      changeSummary: body.schedule ? 'Updated workflow settings & schedule' : 'Updated workflow settings',
    });

    if (body.schedule || wf.status === 'active') {
      await syncScheduleForWorkflow({
        workspaceId: req.workspaceId,
        workflowId: req.params.workflowId,
        definition: nextDef,
        enabled: body.schedule?.enabled ?? wf.status === 'active',
      });
    }

    res.json({ workflow, validation });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/nodes/compatibility', requireWorkspaceRole('viewer'), async (req, res, next) => {
  try {
    const body = z
      .object({
        definition: z.record(z.any()),
        nodeId: z.string().min(1),
        mode: z.enum(['replace', 'disable']).default('replace'),
        newType: z.string().optional(),
      })
      .parse(req.body || {});
    if (body.mode === 'disable') {
      return res.json(analyzeNodeDisable({ definition: body.definition, nodeId: body.nodeId }));
    }
    if (!body.newType) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'newType is required for compatibility check', 400);
    }
    res.json(analyzeNodeReplacement({ definition: body.definition, nodeId: body.nodeId, newType: body.newType }));
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/nodes/:nodeId/test', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const body = z
      .object({
        node: z.record(z.any()).optional(),
        context: z.record(z.any()).optional(),
      })
      .parse(req.body || {});
    let targetNode = body.node;
    if (!targetNode && req.params.workflowId !== 'new') {
      const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
      targetNode = wf?.definition?.nodes?.find((n) => n.id === req.params.nodeId);
    }
    if (!targetNode) throw new AppError(ERROR_CODES.NOT_FOUND, `Node "${req.params.nodeId}" not found`, 404);

    const workerRes = await fetch(`${config.workerUrl}/internal/v1/nodes/test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': config.internalServiceToken,
      },
      body: JSON.stringify({
        workspaceId: req.workspaceId,
        node: targetNode,
        context: body.context || { input: {}, variables: {}, nodes: {}, lastOutput: null },
      }),
      signal: AbortSignal.timeout(45000),
    });
    const data = await workerRes.json().catch(() => ({ ok: false, error: 'Invalid response from worker test runner' }));
    if (!workerRes.ok) {
      throw new AppError(ERROR_CODES.INTERNAL_ERROR, data.error || `Node test failed (${workerRes.status})`, workerRes.status);
    }
    res.json(data);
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
      const runVersion =
        executionMode === EXECUTION_MODES.LIVE
          ? Number(workflow.published_version || workflow.current_version)
          : Number(workflow.current_version);
      const run = await createWorkflowRunWithOutbox({
        workspaceId: req.workspaceId,
        workflowId: workflow.id,
        workflowVersion: runVersion,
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

router.post('/:workflowId/publish', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const validation = validateWorkflowDefinition(wf.definition);
    if (!validation.valid) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Cannot publish invalid workflow', 400, validation.errors);
    }
    const updated = await publishWorkflowVersion(req.workspaceId, req.params.workflowId, req.body?.version);
    await syncScheduleForWorkflow({
      workspaceId: req.workspaceId,
      workflowId: req.params.workflowId,
      definition: wf.definition,
      enabled: true,
    });
    res.json({ workflow: updated, validation });
  } catch (err) {
    next(err);
  }
});

router.post('/:workflowId/activate', requireWorkspaceRole('editor'), async (req, res, next) => {
  try {
    const wf = await getWorkflowById(req.workspaceId, req.params.workflowId);
    if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
    const validation = validateWorkflowDefinition(wf.definition);
    if (!validation.valid) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Cannot activate invalid workflow', 400, validation.errors);
    }
    const updated = await publishWorkflowVersion(req.workspaceId, req.params.workflowId);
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
