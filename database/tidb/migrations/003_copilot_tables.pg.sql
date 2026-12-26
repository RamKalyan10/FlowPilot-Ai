-- FlowPilot Copilot relational tables (Postgres-compatible TiDB dialect)

CREATE TABLE IF NOT EXISTS copilot_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(255) DEFAULT 'New Copilot Session',
  current_mode VARCHAR(32) NOT NULL DEFAULT 'auto',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  last_message_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL,
  updated_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_copilot_sessions_ws_user ON copilot_sessions (workspace_id, user_id, last_message_at);

CREATE TABLE IF NOT EXISTS copilot_action_proposals (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  session_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  action_type VARCHAR(100) NOT NULL,
  action_payload_ref VARCHAR(255) DEFAULT NULL,
  risk_level VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  expires_at TIMESTAMPTZ(3) DEFAULT NULL,
  confirmed_at TIMESTAMPTZ(3) DEFAULT NULL,
  executed_at TIMESTAMPTZ(3) DEFAULT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_copilot_proposals_session ON copilot_action_proposals (session_id, status);
CREATE INDEX IF NOT EXISTS idx_copilot_proposals_ws_user ON copilot_action_proposals (workspace_id, user_id, created_at);

CREATE TABLE IF NOT EXISTS copilot_user_preferences (
  id CHAR(36) NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  voice_enabled SMALLINT NOT NULL DEFAULT 1,
  auto_speak SMALLINT NOT NULL DEFAULT 0,
  preferred_voice VARCHAR(128) DEFAULT '',
  speech_rate NUMERIC(3, 2) NOT NULL DEFAULT 1.00,
  language VARCHAR(32) NOT NULL DEFAULT 'en-IN',
  preferred_mode VARCHAR(32) NOT NULL DEFAULT 'auto',
  verbosity VARCHAR(32) NOT NULL DEFAULT 'balanced',
  retention_days INT NOT NULL DEFAULT 90,
  updated_at TIMESTAMPTZ(3) NOT NULL,
  UNIQUE (workspace_id, user_id)
);
