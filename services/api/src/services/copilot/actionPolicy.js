/**
 * Central server-side Copilot Action Policy.
 * All risk classification and confirmation enforcement happens in backend code.
 */

export const ACTION_POLICIES = {
  // Immediate navigation & read-only tools
  navigate_to_page: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  search_workflows: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  open_workflow: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  open_latest_workflow: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  search_execution_history: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  open_execution: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  open_integrations: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  open_pending_approvals: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  open_settings: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  get_workflow: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  explain_workflow: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  validate_workflow: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  simulate_workflow: { riskLevel: 'low', requiredRole: 'editor', requiresConfirmation: false },
  list_integrations: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  get_integration_status: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  check_integration_health: { riskLevel: 'low', requiredRole: 'editor', requiresConfirmation: false },
  explain_integration: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  search_runs: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  get_run_details: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  get_node_run_details: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  diagnose_failed_run: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  propose_execution_recovery: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  list_pending_approvals: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  get_approval_details: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  explain_current_page: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  explain_feature: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  explain_node_type: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  explain_execution_status: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },
  search_documentation: { riskLevel: 'low', requiredRole: 'viewer', requiresConfirmation: false },

  // Controlled workflow draft creation & testing
  generate_workflow: { riskLevel: 'low', requiredRole: 'editor', requiresConfirmation: false },
  create_workflow_draft: { riskLevel: 'low', requiredRole: 'editor', requiresConfirmation: false },
  propose_workflow_changes: { riskLevel: 'low', requiredRole: 'editor', requiresConfirmation: false },
  start_integration_connection: { riskLevel: 'low', requiredRole: 'admin', requiresConfirmation: false },
  test_workflow: { riskLevel: 'medium', requiredRole: 'editor', requiresConfirmation: false },

  // High-risk actions requiring explicit user confirmation persisted server-side
  apply_workflow_change: {
    riskLevel: 'medium',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Creates a new immutable workflow version in TiDB and MongoDB.',
  },
  update_workflow_draft: {
    riskLevel: 'medium',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Creates a new workflow version with the proposed definition.',
  },
  activate_workflow: {
    riskLevel: 'high',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Activates the workflow and enables automatic scheduled/webhook execution.',
  },
  delete_workflow: {
    riskLevel: 'high',
    requiredRole: 'admin',
    requiresConfirmation: true,
    consequences: 'Archives the workflow and disables its active schedules.',
  },
  disconnect_integration: {
    riskLevel: 'high',
    requiredRole: 'admin',
    requiresConfirmation: true,
    consequences: 'Revokes stored OAuth credentials and deletes the integration from this workspace.',
  },
  retry_run: {
    riskLevel: 'medium',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Enqueues a new workflow run in BullMQ using the workflow configuration.',
  },
  cancel_run: {
    riskLevel: 'medium',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Requests cancellation of the in-progress workflow execution.',
  },
  approve_workflow_action: {
    riskLevel: 'high',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Approves the pending sensitive action and resumes live execution.',
  },
  reject_workflow_action: {
    riskLevel: 'medium',
    requiredRole: 'editor',
    requiresConfirmation: true,
    consequences: 'Rejects the pending approval and stops the waiting workflow run.',
  },
};

export function evaluateActionPolicy(actionType) {
  return (
    ACTION_POLICIES[actionType] || {
      riskLevel: 'high',
      requiredRole: 'admin',
      requiresConfirmation: true,
      consequences: 'Unclassified operation requires explicit confirmation.',
    }
  );
}
