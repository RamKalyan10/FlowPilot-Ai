ALTER TABLE integrations
  ADD COLUMN access_mode VARCHAR(32) NOT NULL DEFAULT 'read_write';
