import { z } from 'zod';
import {
  AppError,
  ERROR_CODES,
  EXECUTION_MODES,
  validateWorkflowDefinition,
  getNodeDefinition,
  listNodeDefinitions,
} from '@flowpilot/contracts';
import {
  listWorkflows,
  getWorkflowById,
  createWorkflow,
  createWorkflowNewVersion,
  updateWorkflowStatus,
} from '../../repositories/workflowRepo.js';
import {
  listRuns,
  getRunById,
  listRunNodes,
  getNodeRunDetail,
  requestRunCancel,
  createWorkflowRunWithOutbox,
} from '../../repositories/runRepo.js';
import {
  listWorkspaceIntegrations,
  revokeAndDeleteIntegration,
  upsertIntegrationWithCredentials,
} from '../../repositories/integrationRepo.js';
import { listApprovals, getApprovalById, resolveApproval } from '../../repositories/approvalRepo.js';
import { syncScheduleForWorkflow } from '../../repositories/scheduleRepo.js';
import { getCatalogWithStatus, getProviderSpec } from '../../integrations/catalog.js';
import { createOAuthAuthorizationUrl } from '../../integrations/oauthService.js';
import { runIntegrationHealthCheck } from '../../integrations/healthService.js';
import { simulateWorkflow } from '../simulationService.js';
import { generateWorkflowWithAi, diagnoseRunWithAi } from '../aiClient.js';
import { config } from '../../config/env.js';
import { evaluateActionPolicy } from './actionPolicy.js';

const ALLOWED_ROUTE_KEYS = new Set([
  'dashboard',
  'generator',
  'workflows',
  'editor',
  'integrations',
  'executions',
  'approvals',
  'templates',
  'analytics',
  'notifications',
  'settings',
]);

function makeNav(routeKey, params = {}, query = {}, reason = '') {
  if (!ALLOWED_ROUTE_KEYS.has(routeKey)) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Route "${routeKey}" is not in navigation allowlist`, 400);
  }
  return { type: 'navigate', routeKey, params, query, reason };
}

function defineTool(name, description, inputSchema, handler, executionLocation = 'backend') {
  const policy = evaluateActionPolicy(name);
  return {
    name,
    description,
    inputSchema,
    riskLevel: policy.riskLevel,
    requiredPermissions: [policy.requiredRole],
    requiresConfirmation: policy.requiresConfirmation,
    consequences: policy.consequences || '',
    executionLocation,
    handler,
  };
}

export const COPILOT_TOOLS = {
  // === Navigation tools ===
  navigate_to_page: defineTool(
    'navigate_to_page',
    'Navigate user to an allowlisted FlowPilot page.',
    z.object({
      routeKey: z.string(),
      params: z.record(z.any()).optional(),
      query: z.record(z.any()).optional(),
      reason: z.string().optional(),
    }),
    async (args) => ({
      navigationAction: makeNav(args.routeKey, args.params || {}, args.query || {}, args.reason || ''),
    }),
    'frontend'
  ),

  open_integrations: defineTool(
    'open_integrations',
    'Open the workspace Integrations page.',
    z.object({ provider: z.string().optional() }),
    async (args) => ({
      navigationAction: makeNav(
        'integrations',
        {},
        args.provider ? { provider: args.provider } : {},
        'Opening Integrations Hub.'
      ),
    }),
    'frontend'
  ),

  open_pending_approvals: defineTool(
    'open_pending_approvals',
    'Open the pending Approvals queue.',
    z.object({}),
    async () => ({
      navigationAction: makeNav('approvals', {}, {}, 'Opening pending approvals.'),
    }),
    'frontend'
  ),

  open_settings: defineTool(
    'open_settings',
    'Open workspace Settings.',
    z.object({}),
    async () => ({
      navigationAction: makeNav('settings', {}, {}, 'Opening workspace settings.'),
    }),
    'frontend'
  ),

  open_workflow: defineTool(
    'open_workflow',
    'Open a workflow in the visual editor.',
    z.object({ workflowId: z.string() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return {
        workflow: { id: wf.id, name: wf.name, status: wf.status, currentVersion: wf.current_version },
        navigationAction: makeNav('editor', { workflowId: wf.id }, {}, `Opening "${wf.name}" in visual editor.`),
      };
    }
  ),

  open_latest_workflow: defineTool(
    'open_latest_workflow',
    'Find and open the most recently updated workflow in the visual editor.',
    z.object({}),
    async (_args, ctx) => {
      const workflows = await listWorkflows(ctx.workspaceId);
      if (!workflows.length) {
        return { workflows: [], message: 'No workflows found in this workspace yet.' };
      }
      const latest = workflows[0];
      return {
        workflow: { id: latest.id, name: latest.name, status: latest.status, currentVersion: latest.current_version },
        navigationAction: makeNav('editor', { workflowId: latest.id }, {}, `Opening latest workflow "${latest.name}".`),
      };
    }
  ),

  search_execution_history: defineTool(
    'search_execution_history',
    'Search execution history and optionally navigate with status filter.',
    z.object({
      status: z.string().optional(),
      workflowId: z.string().optional(),
      navigate: z.boolean().optional(),
    }),
    async (args, ctx) => {
      const runs = await listRuns(ctx.workspaceId, {
        status: args.status,
        workflowId: args.workflowId,
        limit: 20,
      });
      return {
        runs,
        ...(args.navigate !== false
          ? {
              navigationAction: makeNav(
                'executions',
                {},
                args.status ? { status: args.status } : {},
                'Opening execution history.'
              ),
            }
          : {}),
      };
    }
  ),

  open_execution: defineTool(
    'open_execution',
    'Open a specific run in Execution History.',
    z.object({ runId: z.string() }),
    async (args, ctx) => {
      const run = await getRunById(ctx.workspaceId, args.runId);
      if (!run) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
      return {
        run,
        navigationAction: makeNav('executions', {}, { runId: run.id }, `Opening run ${run.id}.`),
      };
    }
  ),

  // === Workflow tools ===
  search_workflows: defineTool(
    'search_workflows',
    'Search workspace workflows by name, description, or status.',
    z.object({ search: z.string().optional(), status: z.string().optional() }),
    async (args, ctx) => {
      const workflows = await listWorkflows(ctx.workspaceId, {
        search: args.search || undefined,
        status: args.status || undefined,
      });
      return { workflows };
    }
  ),

  get_workflow: defineTool(
    'get_workflow',
    'Retrieve workflow metadata and definition.',
    z.object({ workflowId: z.string() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return { workflow: wf };
    }
  ),

  generate_workflow: defineTool(
    'generate_workflow',
    'Generate a validated workflow using the existing LangGraph pipeline.',
    z.object({ prompt: z.string().min(3), clarifications: z.record(z.any()).optional() }),
    async (args, ctx) => {
      const integrations = await listWorkspaceIntegrations(ctx.workspaceId);
      const connectedProviders = integrations
        .filter((i) => i.connection_status === 'connected')
        .map((i) => ({ id: i.id, provider: i.provider, accountLabel: i.account_label, scopes: i.scopes_json }));
      const aiResult = await generateWorkflowWithAi(
        {
          workspaceId: ctx.workspaceId,
          userId: ctx.userId,
          prompt: args.prompt,
          clarifications: args.clarifications || {},
          connectedIntegrations: connectedProviders,
        },
        ctx.correlationId
      );
      const validation = aiResult.workflow ? validateWorkflowDefinition(aiResult.workflow) : null;
      return { ...aiResult, validation };
    }
  ),

  create_workflow_draft: defineTool(
    'create_workflow_draft',
    'Persist a validated workflow definition as a new workflow draft.',
    z.object({ definition: z.record(z.any()), changeSummary: z.string().optional() }),
    async (args, ctx) => {
      const validation = validateWorkflowDefinition(args.definition);
      if (!validation.valid) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Workflow definition failed deterministic validation', 400, validation.errors);
      }
      const workflow = await createWorkflow({
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        definition: args.definition,
        status: 'validated',
        changeSummary: args.changeSummary || 'Created via FlowPilot Copilot',
      });
      return {
        workflow,
        validation,
        navigationAction: makeNav('editor', { workflowId: workflow.id }, {}, `Saved draft "${workflow.name}".`),
      };
    }
  ),

  update_workflow_draft: defineTool(
    'update_workflow_draft',
    'Persist a new immutable version for an existing workflow.',
    z.object({ workflowId: z.string(), definition: z.record(z.any()), changeSummary: z.string().optional() }),
    async (args, ctx) => {
      const validation = validateWorkflowDefinition(args.definition);
      if (!validation.valid) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Updated workflow failed validation', 400, validation.errors);
      }
      const updated = await createWorkflowNewVersion({
        workspaceId: ctx.workspaceId,
        workflowId: args.workflowId,
        userId: ctx.userId,
        definition: args.definition,
        status: 'validated',
        changeSummary: args.changeSummary || 'Updated via FlowPilot Copilot',
      });
      if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return {
        workflow: updated,
        validation,
        navigationAction: makeNav('editor', { workflowId: updated.id }, {}, `Saved v${updated.current_version} of "${updated.name}".`),
      };
    }
  ),

  apply_workflow_change: defineTool(
    'apply_workflow_change',
    'Apply a confirmed workflow modification proposal as a new immutable version.',
    z.object({ workflowId: z.string(), definition: z.record(z.any()), changeSummary: z.string().optional() }),
    async (args, ctx) => {
      const validation = validateWorkflowDefinition(args.definition);
      if (!validation.valid) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Proposed workflow change failed validation', 400, validation.errors);
      }
      const updated = await createWorkflowNewVersion({
        workspaceId: ctx.workspaceId,
        workflowId: args.workflowId,
        userId: ctx.userId,
        definition: args.definition,
        status: 'validated',
        changeSummary: args.changeSummary || 'Applied Copilot workflow proposal',
      });
      if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return {
        workflow: updated,
        validation,
        navigationAction: makeNav('editor', { workflowId: updated.id }, {}, `Saved v${updated.current_version} of "${updated.name}".`),
      };
    }
  ),

  propose_workflow_changes: defineTool(
    'propose_workflow_changes',
    'Validate a proposed workflow definition without persisting it yet.',
    z.object({ workflowId: z.string(), definition: z.record(z.any()), changeSummary: z.string().optional() }),
    async (args, ctx) => {
      const current = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!current) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      const validation = validateWorkflowDefinition(args.definition);
      return {
        workflowId: current.id,
        workflowName: current.name,
        changeSummary: args.changeSummary || 'Proposed workflow modification',
        validation,
      };
    }
  ),

  validate_workflow: defineTool(
    'validate_workflow',
    'Run deterministic schema, node, edge, and reachability validation on a workflow.',
    z.object({ workflowId: z.string() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return { workflowId: wf.id, workflowName: wf.name, validation: validateWorkflowDefinition(wf.definition) };
    }
  ),

  simulate_workflow: defineTool(
    'simulate_workflow',
    'Simulate workflow execution using safe fixtures without side effects.',
    z.object({ workflowId: z.string(), fixtures: z.record(z.any()).optional() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return { workflowId: wf.id, workflowName: wf.name, simulation: simulateWorkflow(wf.definition, args.fixtures || {}) };
    }
  ),

  test_workflow: defineTool(
    'test_workflow',
    'Enqueue a test-mode workflow run via BullMQ.',
    z.object({ workflowId: z.string(), input: z.record(z.any()).optional() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      const validation = validateWorkflowDefinition(wf.definition);
      if (!validation.valid) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Workflow must pass validation before test run', 400, validation.errors);
      }
      const run = await createWorkflowRunWithOutbox({
        workspaceId: ctx.workspaceId,
        workflowId: wf.id,
        workflowVersion: wf.current_version,
        triggerType: wf.trigger_type,
        executionMode: EXECUTION_MODES.TEST,
        input: args.input || {},
        triggeredByUserId: ctx.userId,
      });
      return {
        run,
        navigationAction: makeNav('executions', {}, { runId: run.id }, `Started test run for "${wf.name}".`),
      };
    }
  ),

  explain_workflow: defineTool(
    'explain_workflow',
    'Inspect workflow nodes and edges for explanation.',
    z.object({ workflowId: z.string() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      return {
        id: wf.id,
        name: wf.name,
        status: wf.status,
        version: wf.current_version,
        trigger: wf.definition?.trigger,
        nodes: wf.definition?.nodes || [],
        edges: wf.definition?.edges || [],
      };
    }
  ),

  activate_workflow: defineTool(
    'activate_workflow',
    'Activate a validated workflow and enable its schedule.',
    z.object({ workflowId: z.string() }),
    async (args, ctx) => {
      const wf = await getWorkflowById(ctx.workspaceId, args.workflowId);
      if (!wf) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      const validation = validateWorkflowDefinition(wf.definition);
      if (!validation.valid) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Cannot activate invalid workflow', 400, validation.errors);
      }
      const updated = await updateWorkflowStatus(ctx.workspaceId, wf.id, 'active');
      await syncScheduleForWorkflow({
        workspaceId: ctx.workspaceId,
        workflowId: wf.id,
        definition: wf.definition,
        enabled: true,
      });
      return { workflow: updated };
    }
  ),

  delete_workflow: defineTool(
    'delete_workflow',
    'Archive/delete a workflow and disable its schedule.',
    z.object({ workflowId: z.string() }),
    async (args, ctx) => {
      const updated = await updateWorkflowStatus(ctx.workspaceId, args.workflowId, 'archived');
      if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Workflow not found', 404);
      await syncScheduleForWorkflow({
        workspaceId: ctx.workspaceId,
        workflowId: args.workflowId,
        definition: updated.definition,
        enabled: false,
      });
      return { deleted: true, workflowId: args.workflowId };
    }
  ),

  // === Integration tools ===
  list_integrations: defineTool(
    'list_integrations',
    'List available providers and real connection status.',
    z.object({}),
    async (_args, ctx) => {
      const [catalog, connected] = await Promise.all([
        Promise.resolve(getCatalogWithStatus()),
        listWorkspaceIntegrations(ctx.workspaceId),
      ]);
      const byProvider = new Map(connected.map((c) => [c.provider, c]));
      return {
        integrations: catalog.map((p) => {
          const c = byProvider.get(p.provider);
          return {
            provider: p.provider,
            name: p.name,
            configured: p.configured,
            status: c?.connection_status || (p.configured ? 'disconnected' : 'not_configured'),
            accessMode: c?.access_mode || 'read_write',
            lastError: c?.last_error || null,
            setupInstructions: p.setupInstructions,
          };
        }),
      };
    }
  ),

  get_integration_status: defineTool(
    'get_integration_status',
    'Check real configuration and connection status for a specific provider.',
    z.object({ provider: z.string() }),
    async (args, ctx) => {
      const spec = getProviderSpec(args.provider);
      if (!spec) throw new AppError(ERROR_CODES.NOT_FOUND, `Unknown provider "${args.provider}"`, 404);
      const connected = await listWorkspaceIntegrations(ctx.workspaceId);
      const conn = connected.find((c) => c.provider === args.provider);
      return {
        provider: spec.provider,
        name: spec.name,
        configured: spec.configured,
        status: conn?.connection_status || (spec.configured ? 'disconnected' : 'not_configured'),
        accessMode: conn?.access_mode || 'read_write',
        lastError: conn?.last_error || null,
        setupInstructions: spec.setupInstructions,
      };
    }
  ),

  check_integration_health: defineTool(
    'check_integration_health',
    'Run a real live provider health check using stored encrypted tokens.',
    z.object({ provider: z.string().optional(), integrationId: z.string().optional() }),
    async (args, ctx) => {
      const connected = await listWorkspaceIntegrations(ctx.workspaceId);
      const target = args.integrationId
        ? connected.find((c) => c.id === args.integrationId)
        : connected.find((c) => c.provider === args.provider);
      if (!target) {
        return { healthy: false, message: `No connected integration found for "${args.provider || args.integrationId}".` };
      }
      return runIntegrationHealthCheck({ workspaceId: ctx.workspaceId, integrationId: target.id });
    }
  ),

  start_integration_connection: defineTool(
    'start_integration_connection',
    'Start OAuth or token connection for an integration provider.',
    z.object({ provider: z.string() }),
    async (args, ctx) => {
      const provider = args.provider.toLowerCase();
      if (provider === 'notion' && config.oauth.notion.apiToken && !config.oauth.notion.clientId) {
        const meRes = await fetch('https://api.notion.com/v1/users/me', {
          headers: { Authorization: `Bearer ${config.oauth.notion.apiToken}`, 'Notion-Version': '2022-06-28' },
          signal: AbortSignal.timeout(10000),
        });
        const meData = await meRes.json().catch(() => ({}));
        if (!meRes.ok) {
          throw new AppError(ERROR_CODES.INTEGRATION_AUTH_ERROR, meData.message || 'Invalid NOTION_API_TOKEN', 400);
        }
        const integration = await upsertIntegrationWithCredentials({
          workspaceId: ctx.workspaceId,
          provider: 'notion',
          providerAccountId: meData.id || 'notion-internal',
          accountLabel: meData.name || 'Notion Workspace',
          scopes: ['read_content', 'insert_content'],
          credentials: { accessToken: config.oauth.notion.apiToken },
          connectedBy: ctx.userId,
        });
        return { connected: true, integration: { id: integration.id, provider: 'notion', status: integration.connection_status } };
      }
      const authUrl = await createOAuthAuthorizationUrl({
        provider,
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
      });
      return {
        authUrl,
        navigationAction: makeNav('integrations', {}, { connect: provider }, `Ready to connect ${provider}.`),
      };
    }
  ),

  disconnect_integration: defineTool(
    'disconnect_integration',
    'Revoke and delete a connected integration from the workspace.',
    z.object({ integrationId: z.string(), provider: z.string().optional() }),
    async (args, ctx) => {
      await revokeAndDeleteIntegration(ctx.workspaceId, args.integrationId);
      return { disconnected: true, integrationId: args.integrationId };
    }
  ),

  explain_integration: defineTool(
    'explain_integration',
    'Describe supported actions, triggers, and setup for an integration provider.',
    z.object({ provider: z.string() }),
    async (args) => {
      const spec = getProviderSpec(args.provider);
      if (!spec) throw new AppError(ERROR_CODES.NOT_FOUND, `Unknown provider "${args.provider}"`, 404);
      return {
        provider: spec.provider,
        name: spec.name,
        description: spec.description,
        actions: spec.actions,
        triggers: spec.triggers,
        configured: spec.configured,
        setupInstructions: spec.setupInstructions,
      };
    }
  ),

  // === Execution tools ===
  search_runs: defineTool(
    'search_runs',
    'List or filter workspace execution runs.',
    z.object({ status: z.string().optional(), workflowId: z.string().optional(), limit: z.number().optional() }),
    async (args, ctx) => {
      const runs = await listRuns(ctx.workspaceId, {
        status: args.status,
        workflowId: args.workflowId,
        limit: Math.min(Number(args.limit || 20), 50),
      });
      return { runs };
    }
  ),

  get_run_details: defineTool(
    'get_run_details',
    'Fetch full run details and node-level statuses.',
    z.object({ runId: z.string() }),
    async (args, ctx) => {
      const run = await getRunById(ctx.workspaceId, args.runId);
      if (!run) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
      const nodes = await listRunNodes(ctx.workspaceId, run.id);
      return { run, nodes };
    }
  ),

  get_node_run_details: defineTool(
    'get_node_run_details',
    'Fetch node execution record details.',
    z.object({ runId: z.string(), nodeRunId: z.string() }),
    async (args, ctx) => {
      const node = await getNodeRunDetail(ctx.workspaceId, args.runId, args.nodeRunId);
      if (!node) throw new AppError(ERROR_CODES.NOT_FOUND, 'Node run not found', 404);
      return { node };
    }
  ),

  diagnose_failed_run: defineTool(
    'diagnose_failed_run',
    'Run AI failure diagnosis on a failed workflow run using real node errors.',
    z.object({ runId: z.string() }),
    async (args, ctx) => {
      const run = await getRunById(ctx.workspaceId, args.runId);
      if (!run) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
      const nodes = await listRunNodes(ctx.workspaceId, run.id);
      const diagnosis = await diagnoseRunWithAi(
        {
          runId: run.id,
          workflowId: run.workflow_id,
          workspaceId: ctx.workspaceId,
          status: run.status,
          errorCode: run.error_code,
          errorSummary: run.error_summary,
          nodeRuns: nodes.map((n) => ({
            nodeId: n.node_id,
            nodeType: n.node_type,
            status: n.status,
            errorCode: n.error_code,
            errorSummary: n.error_summary,
          })),
        },
        ctx.correlationId
      );
      return { run: { id: run.id, status: run.status, errorSummary: run.error_summary }, diagnosis };
    }
  ),

  propose_execution_recovery: defineTool(
    'propose_execution_recovery',
    'Inspect failed run and suggest recovery actions.',
    z.object({ runId: z.string() }),
    async (args, ctx) => {
      const run = await getRunById(ctx.workspaceId, args.runId);
      if (!run) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
      const nodes = await listRunNodes(ctx.workspaceId, run.id);
      const failedNode = nodes.find((n) => n.status === 'failed');
      return {
        runId: run.id,
        status: run.status,
        failedNode: failedNode ? { nodeId: failedNode.node_id, nodeType: failedNode.node_type, error: failedNode.error_summary } : null,
        canRetry: ['failed', 'cancelled', 'expired'].includes(run.status),
      };
    }
  ),

  retry_run: defineTool(
    'retry_run',
    'Retry a failed, cancelled, or expired workflow run.',
    z.object({ runId: z.string() }),
    async (args, ctx) => {
      const orig = await getRunById(ctx.workspaceId, args.runId);
      if (!orig) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
      if (!['failed', 'cancelled', 'expired'].includes(orig.status)) {
        throw new AppError(ERROR_CODES.CONFLICT, `Run in status "${orig.status}" cannot be retried`, 409);
      }
      const retried = await createWorkflowRunWithOutbox({
        workspaceId: ctx.workspaceId,
        workflowId: orig.workflow_id,
        workflowVersion: orig.workflow_version,
        triggerType: orig.trigger_type,
        executionMode: orig.execution_mode,
        input: orig.context?.input || {},
        triggeredByUserId: ctx.userId,
      });
      return { run: retried };
    }
  ),

  cancel_run: defineTool(
    'cancel_run',
    'Cancel an active or waiting workflow run.',
    z.object({ runId: z.string() }),
    async (args, ctx) => {
      const updated = await requestRunCancel(ctx.workspaceId, args.runId);
      if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Run not found', 404);
      return { run: updated };
    }
  ),

  // === Approval tools ===
  list_pending_approvals: defineTool(
    'list_pending_approvals',
    'List pending approvals in the active workspace.',
    z.object({ status: z.string().optional() }),
    async (args, ctx) => {
      const approvals = await listApprovals(ctx.workspaceId, { status: args.status || 'pending' });
      return { approvals };
    }
  ),

  get_approval_details: defineTool(
    'get_approval_details',
    'Get details for an approval request.',
    z.object({ approvalId: z.string() }),
    async (args, ctx) => {
      const approval = await getApprovalById(ctx.workspaceId, args.approvalId);
      if (!approval) throw new AppError(ERROR_CODES.NOT_FOUND, 'Approval not found', 404);
      return { approval };
    }
  ),

  approve_workflow_action: defineTool(
    'approve_workflow_action',
    'Approve a pending workflow approval and resume execution.',
    z.object({ approvalId: z.string(), comment: z.string().max(1000).optional() }),
    async (args, ctx) => {
      const approval = await resolveApproval({
        workspaceId: ctx.workspaceId,
        approvalId: args.approvalId,
        decision: 'approved',
        reviewedBy: ctx.userId,
        comment: args.comment || 'Approved via FlowPilot Copilot',
      });
      if (!approval) throw new AppError(ERROR_CODES.CONFLICT, 'Approval is not pending or not found', 409);
      return { approval };
    }
  ),

  reject_workflow_action: defineTool(
    'reject_workflow_action',
    'Reject a pending workflow approval.',
    z.object({ approvalId: z.string(), comment: z.string().max(1000).optional() }),
    async (args, ctx) => {
      const approval = await resolveApproval({
        workspaceId: ctx.workspaceId,
        approvalId: args.approvalId,
        decision: 'rejected',
        reviewedBy: ctx.userId,
        comment: args.comment || 'Rejected via FlowPilot Copilot',
      });
      if (!approval) throw new AppError(ERROR_CODES.CONFLICT, 'Approval is not pending or not found', 409);
      return { approval };
    }
  ),

  // === Application Help tools ===
  explain_current_page: defineTool(
    'explain_current_page',
    'Return capabilities for the current FlowPilot page.',
    z.object({ page: z.string().optional() }),
    async (args, ctx) => ({
      page: args.page || ctx.currentPage || 'dashboard',
      routes: Array.from(ALLOWED_ROUTE_KEYS),
    })
  ),

  explain_feature: defineTool(
    'explain_feature',
    'Explain a FlowPilot platform feature.',
    z.object({ topic: z.string() }),
    async (args) => ({ topic: args.topic, nodesCount: listNodeDefinitions().length })
  ),

  explain_node_type: defineTool(
    'explain_node_type',
    'Inspect metadata and config schema for a workflow node type.',
    z.object({ nodeType: z.string() }),
    async (args) => {
      const def = getNodeDefinition(args.nodeType);
      if (!def) throw new AppError(ERROR_CODES.NOT_FOUND, `Unknown node type "${args.nodeType}"`, 404);
      return { nodeDefinition: def };
    }
  ),

  explain_execution_status: defineTool(
    'explain_execution_status',
    'Explain an execution lifecycle status.',
    z.object({ status: z.string() }),
    async (args) => ({ status: args.status })
  ),

  search_documentation: defineTool(
    'search_documentation',
    'Search FlowPilot node registry and integration catalog.',
    z.object({ query: z.string() }),
    async (args) => {
      const q = args.query.toLowerCase();
      const matchingNodes = listNodeDefinitions()
        .filter((n) => n.type.toLowerCase().includes(q) || n.displayName.toLowerCase().includes(q) || n.description.toLowerCase().includes(q))
        .slice(0, 8)
        .map((n) => ({ type: n.type, displayName: n.displayName, description: n.description }));
      const matchingProviders = getCatalogWithStatus()
        .filter((p) => p.provider.toLowerCase().includes(q) || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
        .map((p) => ({ provider: p.provider, name: p.name, configured: p.configured }));
      return { matchingNodes, matchingProviders };
    }
  ),
};

export function getCopilotTool(name) {
  return COPILOT_TOOLS[name] || null;
}
