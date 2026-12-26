# FlowPilot Copilot Tool Registry & Action Policy

Defined in `services/api/src/services/copilot/toolRegistry.js`, `toolExecutor.js`, and `actionPolicy.js`. Every tool validates inputs with Zod and enforces workspace RBAC roles (`viewer`, `editor`, `admin`, `owner`).

## Tool Groups

- **Navigation**: `navigate_to_page`, `open_integrations`, `open_pending_approvals`, `open_settings`, `open_workflow`, `open_latest_workflow`, `search_execution_history`, `open_execution`
- **Workflows**: `search_workflows`, `get_workflow`, `generate_workflow`, `create_workflow_draft`, `update_workflow_draft` *(confirm)*, `apply_workflow_change` *(confirm)*, `propose_workflow_changes`, `validate_workflow`, `simulate_workflow`, `test_workflow`, `explain_workflow`, `activate_workflow` *(confirm)*, `delete_workflow` *(confirm)*
- **Integrations**: `list_integrations`, `get_integration_status`, `check_integration_health`, `start_integration_connection`, `disconnect_integration` *(confirm)*, `explain_integration`
- **Executions**: `search_runs`, `get_run_details`, `get_node_run_details`, `diagnose_failed_run`, `propose_execution_recovery`, `retry_run` *(confirm)*, `cancel_run` *(confirm)*
- **Approvals**: `list_pending_approvals`, `get_approval_details`, `approve_workflow_action` *(confirm)*, `reject_workflow_action` *(confirm)*
- **Help**: `explain_current_page`, `explain_feature`, `explain_node_type`, `explain_execution_status`, `search_documentation`

## Action Policy Enforcement

Tools marked *(confirm)* persist a pending `copilot_action_proposals` record in TiDB with a 15-minute TTL and a protected payload in MongoDB `copilot_action_payloads`. Execution is blocked until the authenticated owner confirms via `POST /api/v1/copilot/sessions/:sessionId/actions/:actionId/confirm`.
