-- High-scale concurrency and recent-user metrics indexes (MySQL/TiDB)
CREATE INDEX idx_users_last_login ON users (last_login_at);
CREATE INDEX idx_outbox_claim ON outbox_events (status, available_at, created_at);
CREATE INDEX idx_trigger_poll ON trigger_subscriptions (subscription_status, last_received_at);
