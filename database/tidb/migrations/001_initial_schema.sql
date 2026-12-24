-- FlowPilot AI — TiDB Initial Schema Migration (001)
-- Compatible with TiDB Cloud Starter / Essential (MySQL 8.0 protocol)

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL PRIMARY KEY,
  firebase_uid VARCHAR(128) NOT NULL,
  email VARCHAR(255) NOT NULL,
  display_name VARCHAR(120) NOT NULL DEFAULT '',
  avatar_url VARCHAR(512) DEFAULT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  last_login_at DATETIME(3) DEFAULT NULL,
  UNIQUE KEY uq_users_firebase_uid (firebase_uid),
  UNIQUE KEY uq_users_email (email)
);

CREATE TABLE IF NOT EXISTS workspaces (
  id CHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  owner_user_id CHAR(36) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  settings_json JSON DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_workspaces_slug (slug),
  KEY idx_workspaces_owner (owner_user_id)
);

CREATE TABLE IF NOT EXISTS workspace_members (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'viewer',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  invited_by CHAR(36) DEFAULT NULL,
  joined_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_workspace_member (workspace_id, user_id),
  KEY idx_wm_user (user_id)
);

CREATE TABLE IF NOT EXISTS workflows (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  current_version INT NOT NULL DEFAULT 1,
  trigger_type VARCHAR(64) NOT NULL DEFAULT 'trigger.manual',
  definition_hash CHAR(64) DEFAULT NULL,
  created_by CHAR(36) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  last_run_at DATETIME(3) DEFAULT NULL,
  archived_at DATETIME(3) DEFAULT NULL,
  KEY idx_workflows_workspace_status (workspace_id, status),
  KEY idx_workflows_updated (workspace_id, updated_at)
);

CREATE TABLE IF NOT EXISTS workflow_versions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workflow_id CHAR(36) NOT NULL,
  version INT NOT NULL,
  definition_doc_id VARCHAR(64) NOT NULL,
  definition_hash CHAR(64) NOT NULL,
  schema_version VARCHAR(16) NOT NULL DEFAULT '1.0',
  created_by CHAR(36) NOT NULL,
  change_summary VARCHAR(500) DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_workflow_version (workflow_id, version)
);

CREATE TABLE IF NOT EXISTS integrations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  provider VARCHAR(64) NOT NULL,
  provider_account_id VARCHAR(255) DEFAULT NULL,
  account_label VARCHAR(255) DEFAULT '',
  connection_status VARCHAR(32) NOT NULL DEFAULT 'not_configured',
  scopes_json JSON DEFAULT NULL,
  credential_doc_id VARCHAR(64) DEFAULT NULL,
  connected_by CHAR(36) DEFAULT NULL,
  token_expires_at DATETIME(3) DEFAULT NULL,
  last_synced_at DATETIME(3) DEFAULT NULL,
  last_error VARCHAR(500) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_integrations_workspace_provider (workspace_id, provider)
);

CREATE TABLE IF NOT EXISTS schedules (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workflow_id CHAR(36) NOT NULL,
  workspace_id CHAR(36) NOT NULL,
  cron_expression VARCHAR(128) NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  next_fire_at DATETIME(3) NOT NULL,
  last_fire_at DATETIME(3) DEFAULT NULL,
  schedule_version INT NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_schedules_due (enabled, next_fire_at),
  KEY idx_schedules_workspace (workspace_id, workflow_id)
);

CREATE TABLE IF NOT EXISTS trigger_subscriptions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workflow_id CHAR(36) NOT NULL,
  workspace_id CHAR(36) NOT NULL,
  integration_id CHAR(36) NOT NULL,
  provider VARCHAR(64) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  external_subscription_id VARCHAR(255) DEFAULT NULL,
  subscription_status VARCHAR(32) NOT NULL DEFAULT 'active',
  cursor_or_history_id VARCHAR(255) DEFAULT NULL,
  expires_at DATETIME(3) DEFAULT NULL,
  last_received_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_ts_workspace_provider (workspace_id, provider),
  KEY idx_ts_expires (subscription_status, expires_at)
);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workflow_id CHAR(36) NOT NULL,
  workspace_id CHAR(36) NOT NULL,
  workflow_version INT NOT NULL,
  trigger_type VARCHAR(64) NOT NULL,
  execution_mode VARCHAR(32) NOT NULL DEFAULT 'live',
  status VARCHAR(32) NOT NULL DEFAULT 'queued',
  idempotency_key VARCHAR(128) NOT NULL,
  input_document_id VARCHAR(64) DEFAULT NULL,
  started_at DATETIME(3) DEFAULT NULL,
  ended_at DATETIME(3) DEFAULT NULL,
  duration_ms INT DEFAULT NULL,
  error_code VARCHAR(64) DEFAULT NULL,
  error_summary TEXT,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_run_idempotency (workspace_id, idempotency_key),
  KEY idx_runs_workspace_created (workspace_id, created_at),
  KEY idx_runs_workflow_status (workflow_id, status)
);

CREATE TABLE IF NOT EXISTS node_runs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  run_id CHAR(36) NOT NULL,
  node_id VARCHAR(64) NOT NULL,
  node_type VARCHAR(64) NOT NULL,
  attempt INT NOT NULL DEFAULT 1,
  status VARCHAR(32) NOT NULL,
  started_at DATETIME(3) DEFAULT NULL,
  ended_at DATETIME(3) DEFAULT NULL,
  duration_ms INT DEFAULT NULL,
  output_document_id VARCHAR(64) DEFAULT NULL,
  error_code VARCHAR(64) DEFAULT NULL,
  error_summary TEXT,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_node_runs_run (run_id, node_id, status)
);

CREATE TABLE IF NOT EXISTS approvals (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  workflow_id CHAR(36) NOT NULL,
  run_id CHAR(36) NOT NULL,
  node_id VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  risk_category VARCHAR(64) NOT NULL,
  requested_action_document_id VARCHAR(64) DEFAULT NULL,
  requested_by CHAR(36) DEFAULT NULL,
  reviewed_by CHAR(36) DEFAULT NULL,
  review_comment TEXT,
  reviewed_at DATETIME(3) DEFAULT NULL,
  expires_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY idx_approvals_workspace_status (workspace_id, status),
  KEY idx_approvals_run (run_id)
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  workflow_id CHAR(36) NOT NULL,
  public_id VARCHAR(64) NOT NULL,
  secret_hash CHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  last_received_at DATETIME(3) DEFAULT NULL,
  UNIQUE KEY uq_webhook_public_id (public_id),
  KEY idx_webhook_workspace (workspace_id, workflow_id)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  endpoint_id CHAR(36) NOT NULL,
  provider VARCHAR(64) NOT NULL DEFAULT 'custom',
  external_event_id VARCHAR(255) DEFAULT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  payload_document_id VARCHAR(64) DEFAULT NULL,
  verification_status VARCHAR(32) NOT NULL,
  processing_status VARCHAR(32) NOT NULL DEFAULT 'received',
  received_at DATETIME(3) NOT NULL,
  processed_at DATETIME(3) DEFAULT NULL,
  UNIQUE KEY uq_webhook_event_idem (endpoint_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  type VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  resource_type VARCHAR(64) DEFAULT NULL,
  resource_id CHAR(36) DEFAULT NULL,
  read_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_notifications_user_read (workspace_id, user_id, read_at)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) DEFAULT NULL,
  action VARCHAR(128) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id CHAR(36) DEFAULT NULL,
  metadata_json JSON DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_audit_workspace_created (workspace_id, created_at)
);

CREATE TABLE IF NOT EXISTS usage_records (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) DEFAULT NULL,
  usage_type VARCHAR(64) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  reference_id VARCHAR(64) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_usage_workspace_created (workspace_id, created_at)
);

CREATE TABLE IF NOT EXISTS outbox_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  event_type VARCHAR(128) NOT NULL,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id CHAR(36) NOT NULL,
  payload_json JSON NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  available_at DATETIME(3) NOT NULL,
  processed_at DATETIME(3) DEFAULT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY idx_outbox_pending (status, available_at)
);
