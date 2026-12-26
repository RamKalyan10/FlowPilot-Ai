import { listWorkflows, getWorkflowById } from '../../repositories/workflowRepo.js';
import { listRuns, getRunById, listRunNodes } from '../../repositories/runRepo.js';
import { listWorkspaceIntegrations } from '../../repositories/integrationRepo.js';
import { listApprovals } from '../../repositories/approvalRepo.js';
import { getCatalogWithStatus } from '../../integrations/catalog.js';

/**
 * Validates and enriches client-supplied page context against real database records.
 * Never exposes decrypted secrets and never trusts client permission claims.
 */
export async function buildVerifiedCopilotContext({ workspaceId, workspaceRole, clientContext = {} }) {
  const [workflows, rawIntegrations, recentRuns, pendingApprovals] = await Promise.all([
    listWorkflows(workspaceId),
    listWorkspaceIntegrations(workspaceId),
    listRuns(workspaceId, { limit: 15 }),
    listApprovals(workspaceId, { status: 'pending' }),
  ]);

  const catalog = getCatalogWithStatus();
  const connectedByProvider = new Map(rawIntegrations.map((i) => [i.provider, i]));
  const integrations = catalog.map((spec) => {
    const conn = connectedByProvider.get(spec.provider);
    return {
      id: conn?.id || null,
      provider: spec.provider,
      name: spec.name,
      configured: spec.configured,
      connection_status: conn?.connection_status || (spec.configured ? 'disconnected' : 'not_configured'),
      access_mode: conn?.access_mode || 'read_write',
      account_label: conn?.account_label || '',
      scopes_json: conn?.scopes_json || [],
      last_error: conn?.last_error || null,
      actions: spec.actions,
      triggers: spec.triggers,
    };
  });

  let currentWorkflow = null;
  let validWorkflowId = null;
  if (clientContext.workflowId && clientContext.workflowId !== 'new') {
    const wf = await getWorkflowById(workspaceId, clientContext.workflowId);
    if (wf) {
      validWorkflowId = wf.id;
      currentWorkflow = wf.definition;
    }
  }

  let currentRun = null;
  let validRunId = null;
  if (clientContext.currentRunId) {
    const run = await getRunById(workspaceId, clientContext.currentRunId);
    if (run) {
      validRunId = run.id;
      const nodes = await listRunNodes(workspaceId, run.id);
      currentRun = {
        id: run.id,
        workflowId: run.workflow_id,
        workflowName: run.workflow_name,
        status: run.status,
        executionMode: run.execution_mode,
        errorCode: run.error_code,
        errorSummary: run.error_summary,
        durationMs: run.duration_ms,
        nodes: nodes.map((n) => ({
          id: n.id,
          nodeId: n.node_id,
          nodeType: n.node_type,
          status: n.status,
          durationMs: n.duration_ms,
          errorCode: n.error_code,
          errorSummary: n.error_summary,
        })),
      };
    }
  }

  const context = {
    currentPage: String(clientContext.currentPage || 'dashboard').slice(0, 64),
    currentRoute: String(clientContext.currentRoute || '/dashboard').slice(0, 200),
    workspaceId,
    workspaceRole,
    workflowId: validWorkflowId,
    selectedNodeId: validWorkflowId && clientContext.selectedNodeId ? String(clientContext.selectedNodeId).slice(0, 64) : null,
    currentRunId: validRunId,
    selectedIntegration: clientContext.selectedIntegration ? String(clientContext.selectedIntegration).slice(0, 64) : null,
    currentWorkflow,
    currentRun,
  };

  const workspaceSnapshot = {
    integrations,
    workflows: workflows.slice(0, 20).map((w) => ({
      id: w.id,
      name: w.name,
      description: w.description,
      status: w.status,
      current_version: w.current_version,
      trigger_type: w.trigger_type,
      updated_at: w.updated_at,
      last_run_at: w.last_run_at,
    })),
    recentRuns: recentRuns.slice(0, 15).map((r) => ({
      id: r.id,
      workflow_id: r.workflow_id,
      workflow_name: r.workflow_name,
      status: r.status,
      execution_mode: r.execution_mode,
      trigger_type: r.trigger_type,
      duration_ms: r.duration_ms,
      error_code: r.error_code,
      error_summary: r.error_summary,
      created_at: r.created_at,
    })),
    pendingApprovals: pendingApprovals.slice(0, 10).map((a) => ({
      id: a.id,
      workflow_id: a.workflow_id,
      workflow_name: a.workflow_name,
      run_id: a.run_id,
      node_id: a.node_id,
      status: a.status,
      risk_category: a.risk_category,
    })),
  };

  return { context, workspaceSnapshot };
}
