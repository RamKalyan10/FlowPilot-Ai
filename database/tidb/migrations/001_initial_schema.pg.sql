-- FlowPilot AI — TiDB Cloud Postgres Schema Migration (001)

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) NOT NULL PRIMARY KEY,
  firebase_uid VARCHAR(128) NOT NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  display_name VARCHAR(120) NOT NULL DEFAULT '',
  avatar_url VARCHAR(512) DEFAULT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  last_login_at TIMESTAMPTZ(3) DEFAULT NULL
);

CREATE TABLE IF NOT EXISTS workspaces (
  id CHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  owner_user_id CHAR(36) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  settings_json JSONB DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces (owner_user_id);

CREATE TABLE IF NOT EXISTS workspace_members (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'viewer',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  invited_by CHAR(36) DEFAULT NULL,
  joined_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  UNIQUE (workspace_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_wm_user ON workspace_members (user_id);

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
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  last_run_at TIMESTAMPTZ(3) DEFAULT NULL,
  archived_at TIMESTAMPTZ(3) DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_workflows_workspace_status ON workflows (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_workflows_updated ON workflows (workspace_id, updated_at);

CREATE TABLE IF NOT EXISTS workflow_versions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workflow_id CHAR(36) NOT NULL,
  version INT NOT NULL,
  definition_doc_id VARCHAR(64) NOT NULL,
  definition_hash CHAR(64) NOT NULL,
  schema_version VARCHAR(16) NOT NULL DEFAULT '1.0',
  created_by CHAR(36) NOT NULL,
  change_summary VARCHAR(500) DEFAULT '',
  created_at TIMESTAMPTZ(3) NOT NULL,
  UNIQUE (workflow_id, version)
);

CREATE TABLE IF NOT EXISTS integrations (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  provider VARCHAR(64) NOT NULL,
  provider_account_id VARCHAR(255) DEFAULT NULL,
  account_label VARCHAR(255) DEFAULT '',
  connection_status VARCHAR(32) NOT NULL DEFAULT 'not_configured',
  scopes_json JSONB DEFAULT NULL,
  credential_doc_id VARCHAR(64) DEFAULT NULL,
  connected_by CHAR(36) DEFAULT NULL,
  token_expires_at TIMESTAMPTZ(3) DEFAULT NULL,
  last_synced_at TIMESTAMPTZ(3) DEFAULT NULL,
  last_error VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_integrations_workspace_provider ON integrations (workspace_id, provider);

CREATE TABLE IF NOT EXISTS schedules (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workflow_id CHAR(36) NOT NULL,
  workspace_id CHAR(36) NOT NULL,
  cron_expression VARCHAR(128) NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  enabled SMALLINT NOT NULL DEFAULT 1,
  next_fire_at TIMESTAMPTZ(3) NOT NULL,
  last_fire_at TIMESTAMPTZ(3) DEFAULT NULL,
  schedule_version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_schedules_due ON schedules (enabled, next_fire_at);
CREATE INDEX IF NOT EXISTS idx_schedules_workspace ON schedules (workspace_id, workflow_id);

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
  expires_at TIMESTAMPTZ(3) DEFAULT NULL,
  last_received_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ts_workspace_provider ON trigger_subscriptions (workspace_id, provider);
CREATE INDEX IF NOT EXISTS idx_ts_expires ON trigger_subscriptions (subscription_status, expires_at);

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
  started_at TIMESTAMPTZ(3) DEFAULT NULL,
  ended_at TIMESTAMPTZ(3) DEFAULT NULL,
  duration_ms INT DEFAULT NULL,
  error_code VARCHAR(64) DEFAULT NULL,
  error_summary TEXT,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  UNIQUE (workspace_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_runs_workspace_created ON workflow_runs (workspace_id, created_at);
CREATE INDEX IF NOT EXISTS idx_runs_workflow_status ON workflow_runs (workflow_id, status);

CREATE TABLE IF NOT EXISTS node_runs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  run_id CHAR(36) NOT NULL,
  node_id VARCHAR(64) NOT NULL,
  node_type VARCHAR(64) NOT NULL,
  attempt INT NOT NULL DEFAULT 1,
  status VARCHAR(32) NOT NULL,
  started_at TIMESTAMPTZ(3) DEFAULT NULL,
  ended_at TIMESTAMPTZ(3) DEFAULT NULL,
  duration_ms INT DEFAULT NULL,
  output_document_id VARCHAR(64) DEFAULT NULL,
  error_code VARCHAR(64) DEFAULT NULL,
  error_summary TEXT,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_node_runs_run ON node_runs (run_id, node_id, status);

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
  reviewed_at TIMESTAMPTZ(3) DEFAULT NULL,
  expires_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_approvals_workspace_status ON approvals (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_approvals_run ON approvals (run_id);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  workflow_id CHAR(36) NOT NULL,
  public_id VARCHAR(64) NOT NULL UNIQUE,
  secret_hash CHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  last_received_at TIMESTAMPTZ(3) DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_webhook_workspace ON webhook_endpoints (workspace_id, workflow_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  endpoint_id CHAR(36) NOT NULL,
  provider VARCHAR(64) NOT NULL DEFAULT 'custom',
  external_event_id VARCHAR(255) DEFAULT NULL,
  idempotency_key VARCHAR(128) NOT NULL,
  payload_document_id VARCHAR(64) DEFAULT NULL,
  verification_status VARCHAR(32) NOT NULL,
  processing_status VARCHAR(32) NOT NULL DEFAULT 'received',
  received_at TIMESTAMPTZ(3) NOT NULL,
  processed_at TIMESTAMPTZ(3) DEFAULT NULL,
  UNIQUE (endpoint_id, idempotency_key)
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
  read_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications (workspace_id, user_id, read_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  actor_user_id CHAR(36) DEFAULT NULL,
  action VARCHAR(128) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id CHAR(36) DEFAULT NULL,
  metadata_json JSONB DEFAULT NULL,
  ip_address VARCHAR(64) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_workspace_created ON audit_logs (workspace_id, created_at);

CREATE TABLE IF NOT EXISTS usage_records (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) DEFAULT NULL,
  usage_type VARCHAR(64) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  reference_id VARCHAR(64) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_workspace_created ON usage_records (workspace_id, created_at);

CREATE TABLE IF NOT EXISTS outbox_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  event_type VARCHAR(128) NOT NULL,
  aggregate_type VARCHAR(64) NOT NULL,
  aggregate_id CHAR(36) NOT NULL,
  payload_json JSONB NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  available_at TIMESTAMPTZ(3) NOT NULL,
  processed_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_events (status, available_at);
