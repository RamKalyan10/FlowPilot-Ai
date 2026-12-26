ALTER TABLE integrations
  ADD COLUMN allowed_permissions_json JSON DEFAULT NULL;
