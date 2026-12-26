# FlowPilot Copilot Database Design

## TiDB Tables (`database/tidb/migrations/003_copilot_tables*.sql`)

- **`copilot_sessions`**: Session ID, `workspace_id`, `user_id`, `title`, `current_mode`, `status`, `last_message_at`, `created_at`, `updated_at`.
- **`copilot_action_proposals`**: Proposal ID, `workspace_id`, `session_id`, `user_id`, `action_type`, `action_payload_ref`, `risk_level`, `status` (`pending` | `confirmed` | `executed` | `cancelled` | `expired`), `expires_at`, `confirmed_at`, `executed_at`, `created_at`.
- **`copilot_user_preferences`**: Per `(workspace_id, user_id)` voice, auto-speak, preferred voice, speech rate, language, preferred mode, verbosity, and retention settings.

## MongoDB Collections (`database/mongodb/setup.js`)

- **`copilot_messages`**: Per-message chat records (`sessionId`, `workspaceId`, `userId`, `role`, `content`, `inputMode`, `messageType`, `metadata`, `createdAt`) with 90-day TTL index.
- **`copilot_task_states`**: Active workflow creation/clarification task specifications scoped by `sessionId` (unique) and `(workspaceId, userId)`.
- **`copilot_context_snapshots`**: Minimized route/resource snapshots with 30-day TTL index.
- **`copilot_action_payloads`**: Protected action arguments and change-proposal diffs referenced by `copilot_action_proposals.action_payload_ref`.
