import { AppError, ERROR_CODES, ROLE_HIERARCHY } from '@flowpilot/contracts';
import { getCopilotTool } from './toolRegistry.js';
import { createActionProposal, recordCopilotAudit } from '../../repositories/copilotRepo.js';

/**
 * Validates permissions, arguments, and action policy before running any Copilot tool.
 * High-risk tools are queued as persistent confirmation proposals rather than executed immediately.
 */
export async function executeOrProposeTool({
  toolName,
  argumentsObj,
  workspaceId,
  workspaceRole,
  userId,
  sessionId,
  correlationId,
  ipAddress,
  bypassConfirmation = false,
}) {
  const tool = getCopilotTool(toolName);
  if (!tool) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Tool "${toolName}" is not allowlisted`, 400);
  }

  const userLevel = ROLE_HIERARCHY[workspaceRole] || 0;
  const requiredLevel = ROLE_HIERARCHY[tool.requiredPermissions[0]] || 0;
  if (userLevel < requiredLevel) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      `Tool "${toolName}" requires workspace role "${tool.requiredPermissions[0]}"`,
      403
    );
  }

  const parsedArgs = tool.inputSchema.parse(argumentsObj || {});

  if (tool.requiresConfirmation && !bypassConfirmation) {
    const proposal = await createActionProposal({
      workspaceId,
      sessionId,
      userId,
      actionType: tool.name,
      riskLevel: tool.riskLevel,
      payload: {
        toolName: tool.name,
        arguments: parsedArgs,
        description: tool.description,
        consequences: tool.consequences,
      },
    });
    await recordCopilotAudit({
      workspaceId,
      userId,
      action: `copilot.proposal_created.${tool.name}`,
      resourceType: 'copilot_action_proposal',
      resourceId: proposal.id,
      metadata: { sessionId, riskLevel: tool.riskLevel },
      ipAddress,
    });
    return { status: 'confirmation_required', proposal };
  }

  const result = await tool.handler(parsedArgs, {
    workspaceId,
    workspaceRole,
    userId,
    sessionId,
    correlationId,
    currentPage: parsedArgs.page,
  });

  await recordCopilotAudit({
    workspaceId,
    userId,
    action: `copilot.tool.${tool.name}`,
    resourceType: 'copilot_tool',
    resourceId: sessionId,
    metadata: { toolName: tool.name, riskLevel: tool.riskLevel },
    ipAddress,
  });

  return { status: 'executed', toolName: tool.name, result };
}
