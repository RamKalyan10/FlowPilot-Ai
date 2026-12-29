import { AppError, ERROR_CODES, validateWorkflowDefinition, computeWorkflowDiff, ROLE_HIERARCHY } from '@flowpilot/contracts';
import { config } from '../../config/env.js';
import {
  createCopilotSession,
  listCopilotSessions,
  getCopilotSession,
  updateCopilotSessionMeta,
  deleteCopilotSession,
  appendCopilotMessage,
  listCopilotMessages,
  getTaskState,
  upsertTaskState,
  saveContextSnapshot,
  createActionProposal,
  getActionProposal,
  markProposalStatus,
  getCopilotPreferences,
  upsertCopilotPreferences,
  clearCopilotMemory,
  recordCopilotAudit,
} from '../../repositories/copilotRepo.js';
import { createWorkflow, getWorkflowById } from '../../repositories/workflowRepo.js';
import { copilotRespondWithAi } from '../aiClient.js';
import { buildVerifiedCopilotContext } from './contextBuilder.js';
import { executeOrProposeTool } from './toolExecutor.js';

const READ_TOOLS_FOR_SYNTHESIS = new Set([
  'search_workflows',
  'get_workflow',
  'explain_workflow',
  'validate_workflow',
  'simulate_workflow',
  'list_integrations',
  'get_integration_status',
  'check_integration_health',
  'explain_integration',
  'search_runs',
  'get_run_details',
  'get_node_run_details',
  'diagnose_failed_run',
  'propose_execution_recovery',
  'list_pending_approvals',
  'get_approval_details',
  'search_documentation',
  'explain_node_type',
]);

export async function handleCopilotMessage({
  workspaceId,
  workspaceRole,
  userId,
  sessionId,
  message,
  inputMode = 'text',
  mode = 'auto',
  clientContext = {},
  correlationId,
  ipAddress,
  onProgress = () => {},
}) {
  if (!config.copilot.enabled) {
    throw new AppError(ERROR_CODES.SERVICE_UNAVAILABLE || ERROR_CODES.INTERNAL_ERROR, 'FlowPilot Copilot is disabled', 503);
  }
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Message cannot be empty', 400);
  }
  if (trimmed.length > config.copilot.maxMessageLength) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Message exceeds maximum length of ${config.copilot.maxMessageLength} characters`,
      400
    );
  }

  let session = await getCopilotSession({ workspaceId, userId, sessionId });
  if (!session) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Copilot session not found', 404);
  }

  onProgress({ status: 'understanding_request', message: 'Understanding your request...' });

  const [history, taskState, preferences] = await Promise.all([
    listCopilotMessages({ sessionId, workspaceId, userId, limit: 30 }),
    getTaskState({ sessionId, workspaceId, userId }),
    getCopilotPreferences({ workspaceId, userId }),
  ]);

  const userMsg = await appendCopilotMessage({
    sessionId,
    workspaceId,
    userId,
    role: 'user',
    content: trimmed,
    inputMode,
    messageType: inputMode === 'voice' ? 'voice_transcript' : 'text',
    metadata: { mode, page: clientContext?.currentPage || null },
  });

  // Auto-title session from first user message
  const nextTitle =
    !session.last_message_at && (!session.title || session.title === 'New Copilot Session' || session.title === 'New Kernel Session')
      ? trimmed.slice(0, 80)
      : undefined;
  session = await updateCopilotSessionMeta({
    workspaceId,
    userId,
    sessionId,
    title: nextTitle,
    currentMode: mode,
  });

  onProgress({ status: 'checking_context', message: 'Checking workspace context and integrations...' });
  const { context, workspaceSnapshot } = await buildVerifiedCopilotContext({
    workspaceId,
    workspaceRole,
    clientContext,
  });
  await saveContextSnapshot({
    sessionId,
    workspaceId,
    userId,
    context: {
      currentPage: context.currentPage,
      currentRoute: context.currentRoute,
      workflowId: context.workflowId,
      selectedNodeId: context.selectedNodeId,
      currentRunId: context.currentRunId,
    },
  });

  onProgress({ status: 'analyzing_requirements', message: 'Planning response with Kernel...' });

  let aiRes = await copilotRespondWithAi(
    {
      workspaceId,
      userId,
      sessionId,
      message: trimmed,
      inputMode,
      mode,
      history: history.map((m) => ({ role: m.role, content: m.content, messageType: m.messageType })),
      taskState: taskState || {},
      context,
      workspaceSnapshot,
      toolResults: [],
      preferences,
    },
    correlationId
  );

  if (aiRes.taskState) {
    await upsertTaskState({
      sessionId,
      workspaceId,
      userId,
      taskType: aiRes.taskState.taskType || 'workflow_creation',
      state: aiRes.taskState,
    });
  }

  // Execute tool requests (bounded by COPILOT_MAX_TOOL_CALLS)
  const executedTools = [];
  const pendingProposals = [];
  let navigationAction = aiRes.navigationAction || null;
  let oauthRedirectUrl = null;

  const requestedTools = (aiRes.toolRequests || []).slice(0, config.copilot.maxToolCalls);
  if (requestedTools.length > 0) {
    onProgress({ status: 'executing_tool', message: 'Running authorized workspace lookup...' });
    for (const reqTool of requestedTools) {
      try {
        const outcome = await executeOrProposeTool({
          toolName: reqTool.name,
          argumentsObj: reqTool.arguments,
          workspaceId,
          workspaceRole,
          userId,
          sessionId,
          correlationId,
          ipAddress,
        });
        if (outcome.status === 'confirmation_required') {
          pendingProposals.push(outcome.proposal);
        } else {
          executedTools.push({ toolName: outcome.toolName, result: outcome.result });
          if (outcome.result?.navigationAction) {
            navigationAction = outcome.result.navigationAction;
          }
          if (outcome.result?.authUrl) {
            oauthRedirectUrl = outcome.result.authUrl;
          }
        }
      } catch (toolErr) {
        executedTools.push({
          toolName: reqTool.name,
          error: toolErr.message || 'Tool execution failed',
        });
      }
    }

    // Perform bounded 1-step synthesis if read tools returned fresh diagnostic/data payloads
    const hasSynthesisData = executedTools.some((t) => READ_TOOLS_FOR_SYNTHESIS.has(t.toolName) && !t.error);
    if (hasSynthesisData && !aiRes.workflow && !aiRes.workflowChangeProposal) {
      const synthRes = await copilotRespondWithAi(
        {
          workspaceId,
          userId,
          sessionId,
          message: trimmed,
          inputMode,
          mode: aiRes.mode || mode,
          history: history.map((m) => ({ role: m.role, content: m.content })),
          taskState: aiRes.taskState || taskState || {},
          context,
          workspaceSnapshot,
          toolResults: executedTools,
          preferences,
        },
        correlationId
      );
      if (synthRes.reply) {
        aiRes.reply = synthRes.reply;
        aiRes.messageType = synthRes.messageType || 'tool_result';
      }
    }
  }

  // Handle automatic workflow draft persistence when valid & ready
  let savedWorkflow = null;
  let workflowValidation = aiRes.validation || null;
  if (aiRes.workflow) {
    onProgress({ status: 'validating_workflow', message: 'Validating generated workflow schema...' });
    workflowValidation = validateWorkflowDefinition(aiRes.workflow);
    if (workflowValidation.valid && (ROLE_HIERARCHY[workspaceRole] || 0) >= ROLE_HIERARCHY.editor) {
      onProgress({ status: 'saving_workflow', message: 'Saving workflow draft...' });
      savedWorkflow = await createWorkflow({
        workspaceId,
        userId,
        definition: aiRes.workflow,
        status: 'validated',
        changeSummary: 'Created via Kernel',
      });
      await recordCopilotAudit({
        workspaceId,
        userId,
        action: 'copilot.workflow_draft_created',
        resourceType: 'workflow',
        resourceId: savedWorkflow.id,
        metadata: { sessionId, name: savedWorkflow.name },
        ipAddress,
      });
      navigationAction = {
        type: 'navigate',
        routeKey: 'editor',
        params: { workflowId: savedWorkflow.id },
        query: {},
        reason: `Opening newly created workflow "${savedWorkflow.name}" in the visual editor.`,
      };
      aiRes.reply = `${aiRes.reply}\n\nSaved draft **${savedWorkflow.name}** (\`${savedWorkflow.id}\`) and opening it in the Visual Editor.`;
      aiRes.messageType = 'workflow_created';
    }
  }

  // Handle workflow change proposal (from workflow.modify)
  let workflowChangeProposalRecord = null;
  if (aiRes.workflowChangeProposal?.proposedDefinition) {
    const modProp = aiRes.workflowChangeProposal;
    const modValidation = validateWorkflowDefinition(modProp.proposedDefinition);
    if (modValidation.valid) {
      const existingWf = modProp.workflowId
        ? await getWorkflowById(workspaceId, modProp.workflowId).catch(() => null)
        : null;
      const diff = existingWf ? computeWorkflowDiff(existingWf.definition || {}, modProp.proposedDefinition) : null;
      const proposal = await createActionProposal({
        workspaceId,
        sessionId,
        userId,
        actionType: 'apply_workflow_change',
        riskLevel: modProp.riskLevel || 'medium',
        payload: {
          toolName: 'apply_workflow_change',
          arguments: {
            workflowId: modProp.workflowId,
            definition: modProp.proposedDefinition,
            changeSummary: modProp.changeSummary,
          },
          beforeSummary: modProp.beforeSummary,
          afterSummary: modProp.afterSummary,
          workflowName: modProp.workflowName,
          diff,
          previousVersion: existingWf?.current_version || null,
          consequences: 'Creates a new draft workflow version in TiDB and MongoDB without altering the published live version.',
        },
      });
      workflowChangeProposalRecord = proposal;
      pendingProposals.push(proposal);
    }
  }

  const assistantMsg = await appendCopilotMessage({
    sessionId,
    workspaceId,
    userId,
    role: 'assistant',
    content: aiRes.reply || 'Done.',
    inputMode: 'text',
    messageType: aiRes.messageType || 'text',
    metadata: {
      intent: aiRes.intent,
      mode: aiRes.mode,
      clarificationQuestions: aiRes.clarificationQuestions || [],
      workflow: aiRes.workflow || null,
      validation: workflowValidation,
      savedWorkflow: savedWorkflow
        ? {
            id: savedWorkflow.id,
            name: savedWorkflow.name,
            status: savedWorkflow.status,
            currentVersion: savedWorkflow.current_version,
            nodeCount: savedWorkflow.definition?.nodes?.length || 0,
          }
        : null,
      workflowChangeProposal: workflowChangeProposalRecord,
      actionProposals: pendingProposals,
      toolResults: executedTools,
      navigationAction,
      oauthRedirectUrl,
      suggestedActions: aiRes.suggestedActions || [],
      securityNotes: aiRes.securityNotes || [],
    },
  });

  await updateCopilotSessionMeta({ workspaceId, userId, sessionId, currentMode: aiRes.mode || mode });
  onProgress({ status: 'completed', message: 'Completed' });

  return {
    session,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    taskState: aiRes.taskState || taskState || null,
    navigationAction,
    oauthRedirectUrl,
    savedWorkflow,
    actionProposals: pendingProposals,
  };
}

export async function confirmCopilotAction({ workspaceId, workspaceRole, userId, sessionId, actionId, ipAddress, correlationId }) {
  const proposal = await getActionProposal({ workspaceId, userId, sessionId, actionId });
  if (!proposal) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Action proposal not found', 404);
  }
  if (proposal.status !== 'pending') {
    throw new AppError(ERROR_CODES.CONFLICT, `Action proposal is already "${proposal.status}"`, 409);
  }
  if (proposal.expires_at && new Date(proposal.expires_at).getTime() < Date.now()) {
    await markProposalStatus({ workspaceId, userId, sessionId, actionId, expectedStatus: 'pending', nextStatus: 'expired' });
    throw new AppError(ERROR_CODES.CONFLICT, 'Action proposal has expired. Ask Copilot to propose it again.', 409);
  }

  const locked = await markProposalStatus({
    workspaceId,
    userId,
    sessionId,
    actionId,
    expectedStatus: 'pending',
    nextStatus: 'confirmed',
  });
  if (!locked) {
    throw new AppError(ERROR_CODES.CONFLICT, 'Action proposal could not be locked for execution', 409);
  }

  const outcome = await executeOrProposeTool({
    toolName: proposal.payload.toolName || proposal.action_type,
    argumentsObj: proposal.payload.arguments || {},
    workspaceId,
    workspaceRole,
    userId,
    sessionId,
    correlationId,
    ipAddress,
    bypassConfirmation: true,
  });

  await markProposalStatus({
    workspaceId,
    userId,
    sessionId,
    actionId,
    expectedStatus: 'confirmed',
    nextStatus: 'executed',
  });

  await recordCopilotAudit({
    workspaceId,
    userId,
    action: `copilot.proposal_confirmed.${proposal.action_type}`,
    resourceType: 'copilot_action_proposal',
    resourceId: proposal.id,
    metadata: { sessionId },
    ipAddress,
  });

  const summaryMsg = await appendCopilotMessage({
    sessionId,
    workspaceId,
    userId,
    role: 'assistant',
    content: `Confirmed and executed **${proposal.action_type.replace(/_/g, ' ')}**.`,
    inputMode: 'text',
    messageType: 'tool_result',
    metadata: {
      confirmedProposalId: proposal.id,
      toolResults: [{ toolName: outcome.toolName, result: outcome.result }],
      navigationAction: outcome.result?.navigationAction || null,
    },
  });

  return {
    proposal: { ...proposal, status: 'executed' },
    result: outcome.result,
    navigationAction: outcome.result?.navigationAction || null,
    assistantMessage: summaryMsg,
  };
}

export async function cancelCopilotAction({ workspaceId, userId, sessionId, actionId, ipAddress }) {
  const proposal = await getActionProposal({ workspaceId, userId, sessionId, actionId });
  if (!proposal) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Action proposal not found', 404);
  }
  const cancelled = await markProposalStatus({
    workspaceId,
    userId,
    sessionId,
    actionId,
    expectedStatus: 'pending',
    nextStatus: 'cancelled',
  });
  if (!cancelled) {
    throw new AppError(ERROR_CODES.CONFLICT, `Action proposal is already "${proposal.status}"`, 409);
  }
  await recordCopilotAudit({
    workspaceId,
    userId,
    action: `copilot.proposal_cancelled.${proposal.action_type}`,
    resourceType: 'copilot_action_proposal',
    resourceId: proposal.id,
    metadata: { sessionId },
    ipAddress,
  });
  return { proposal: { ...proposal, status: 'cancelled' } };
}

export {
  createCopilotSession,
  listCopilotSessions,
  getCopilotSession,
  deleteCopilotSession,
  listCopilotMessages,
  getCopilotPreferences,
  upsertCopilotPreferences,
  clearCopilotMemory,
};
