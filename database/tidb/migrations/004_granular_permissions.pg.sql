ALTER TABLE integrations
  ADD COLUMN IF NOT EXISTS allowed_permissions_json TEXT DEFAULT NULL;
