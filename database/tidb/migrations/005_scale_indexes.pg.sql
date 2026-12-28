-- High-scale concurrency and recent-user metrics indexes (PostgreSQL / Supabase)
CREATE INDEX IF NOT EXISTS idx_users_last_login ON users (last_login_at);
CREATE INDEX IF NOT EXISTS idx_outbox_claim ON outbox_events (status, available_at, created_at);
CREATE INDEX IF NOT EXISTS idx_trigger_poll ON trigger_subscriptions (subscription_status, last_received_at);
