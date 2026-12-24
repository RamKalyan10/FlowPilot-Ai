# FlowPilot AI — Database Design

FlowPilot AI uses a dual-database architecture with strict ownership boundaries:
- **TiDB Cloud (MySQL-compatible)**: Relational source of truth for identity, tenancy, RBAC, metadata, lifecycle state, approvals, schedules, audit logs, and transactional outbox.
- **MongoDB Atlas**: Document store for immutable workflow definitions, large execution payloads, node traces, encrypted credentials, workflow memory, LangGraph checkpoints, simulation scenarios, and templates.

---

## 1. TiDB Schema (Relational Source of Truth)

All primary keys are application-generated UUIDv4 strings (`CHAR(36)`). All timestamps are stored in UTC (`DATETIME(3)`). Timezone identifiers (e.g., `Asia/Kolkata`, `UTC`) are stored in dedicated `VARCHAR(64)` columns.

### Tables
1. `users`: `id`, `firebase_uid` (unique), `email` (unique), `display_name`, `avatar_url`, `timezone`, `status`, `created_at`, `updated_at`, `last_login_at`.
2. `workspaces`: `id`, `name`, `slug` (unique), `owner_user_id`, `status`, `settings_json` (JSON: approval policies, retention), `created_at`, `updated_at`.
3. `workspace_members`: `id`, `workspace_id`, `user_id`, `role` (`owner|admin|editor|viewer`), `status`, `invited_by`, `joined_at`, `created_at`, `updated_at`. Unique `(workspace_id, user_id)`.
4. `workflows`: `id`, `workspace_id`, `name`, `description`, `status` (`draft|validated|active|paused|archived`), `current_version`, `trigger_type`, `definition_hash`, `created_by`, `created_at`, `updated_at`, `last_run_at`, `archived_at`.
5. `workflow_versions`: `id`, `workflow_id`, `version`, `definition_doc_id`, `definition_hash`, `schema_version`, `created_by`, `change_summary`, `created_at`. Unique `(workflow_id, version)`. Immutable.
6. `integrations`: `id`, `workspace_id`, `provider`, `provider_account_id`, `account_label`, `connection_status` (`not_configured|pending|connected|error|expired|revoked`), `scopes_json`, `credential_doc_id`, `connected_by`, `token_expires_at`, `last_synced_at`, `created_at`, `updated_at`.
7. `schedules`: `id`, `workflow_id`, `workspace_id`, `cron_expression`, `timezone`, `enabled`, `next_fire_at`, `last_fire_at`, `schedule_version`, `created_at`, `updated_at`. Indexed on `(enabled, next_fire_at)`.
8. `trigger_subscriptions`: `id`, `workflow_id`, `workspace_id`, `integration_id`, `provider`, `event_type`, `external_subscription_id`, `subscription_status`, `cursor_or_history_id`, `expires_at`, `last_received_at`, `created_at`, `updated_at`.
9. `workflow_runs`: `id`, `workflow_id`, `workspace_id`, `workflow_version`, `trigger_type`, `execution_mode` (`simulation|test|live`), `status` (`queued|validating|running|waiting_approval|waiting|retrying|completed|failed|cancelled|expired`), `idempotency_key`, `input_document_id`, `started_at`, `ended_at`, `duration_ms`, `error_code`, `error_summary`, `created_at`, `updated_at`. Unique `(workspace_id, idempotency_key)`.
10. `node_runs`: `id`, `run_id`, `node_id`, `node_type`, `attempt`, `status`, `started_at`, `ended_at`, `duration_ms`, `output_document_id`, `error_code`, `error_summary`, `created_at`, `updated_at`. Indexed on `(run_id, node_id, status)`.
11. `approvals`: `id`, `workspace_id`, `workflow_id`, `run_id`, `node_id`, `status` (`pending|approved|rejected|expired`), `risk_category`, `requested_action_document_id`, `requested_by`, `reviewed_by`, `review_comment`, `reviewed_at`, `expires_at`, `created_at`, `updated_at`.
12. `webhook_endpoints`: `id`, `workspace_id`, `workflow_id`, `public_id` (unique), `secret_hash`, `status`, `created_at`, `updated_at`, `last_received_at`.
13. `webhook_events`: `id`, `endpoint_id`, `provider`, `external_event_id`, `idempotency_key`, `payload_document_id`, `verification_status`, `processing_status`, `received_at`, `processed_at`.
14. `notifications`: `id`, `workspace_id`, `user_id`, `type`, `title`, `message`, `resource_type`, `resource_id`, `read_at`, `created_at`.
15. `audit_logs`: `id`, `workspace_id`, `actor_user_id`, `action`, `resource_type`, `resource_id`, `metadata_json`, `ip_address`, `created_at`.
16. `usage_records`: `id`, `workspace_id`, `user_id`, `usage_type`, `quantity`, `reference_id`, `created_at`.
17. `outbox_events`: `id`, `event_type`, `aggregate_type`, `aggregate_id`, `payload_json`, `status` (`pending|processing|processed|failed`), `attempts`, `available_at`, `processed_at`, `created_at`.

---

## 2. MongoDB Collections

1. `workflow_definitions`: Immutable versioned workflow JSONs. Unique `{ workflowId: 1, version: 1 }`.
2. `workflow_run_contexts`: Run inputs, variables, current checkpoint, redacted sensitive fields. Unique `{ runId: 1 }`.
3. `node_execution_records`: Detailed node inputs, outputs, errors, trace IDs. Indexed `{ runId: 1, nodeId: 1, attempt: 1 }`.
4. `execution_events`: Ordered event stream per run. Unique `{ runId: 1, sequence: 1 }`.
5. `workflow_memory`: Workspace- and workflow-scoped AI memory. Indexed `{ workspaceId: 1, workflowId: 1, memoryType: 1 }`.
6. `agent_checkpoints`: LangGraph thread-scoped checkpoints for resume/recovery.
7. `credential_vault`: AES-256-GCM encrypted OAuth tokens and secrets (`encryptedPayload`, `iv`, `authTag`, `keyVersion`). Unique `{ integrationId: 1 }`.
8. `simulation_scenarios`: Saved test fixtures and expected outputs.
9. `workflow_templates`: Reusable workflow templates by category.

---

## 3. Cross-Database Consistency Strategy

Because TiDB and MongoDB do not share distributed ACID transactions:
1. **Write-First-Verify Pattern (Definitions & Credentials)**:
   - Write immutable document to MongoDB first.
   - Verify document exists and SHA-256 hash matches.
   - Commit relational pointer (`definition_doc_id`, `credential_doc_id`) in TiDB.
   - If TiDB commit fails, immediately attempt delete of the orphaned MongoDB document; if cleanup fails, a periodic reconciliation job sweeps unreferenced MongoDB documents older than 1 hour.
2. **Transactional Outbox (Queue Dispatch)**:
   - When creating a `workflow_run` or `approval` resolution in TiDB, insert an `outbox_events` row in the **same** TiDB transaction.
   - The outbox relay worker polls/processes `pending` outbox events and enqueues BullMQ jobs idempotently using `jobId = runId` (or `runId:attempt`).
3. **Never Publish Broken Pointers**:
   - Workflows cannot be marked `validated` or `active` unless the referenced `definition_doc_id` exists in MongoDB and its hash matches `workflow_versions.definition_hash`.
