CREATE TABLE IF NOT EXISTS member_recovery (
  selector TEXT PRIMARY KEY,
  member_id TEXT NOT NULL UNIQUE REFERENCES members(id),
  secret_hash TEXT NOT NULL,
  dni TEXT NOT NULL,
  email TEXT,
  email_generation INTEGER,
  expires_at INTEGER NOT NULL,
  CHECK((email IS NULL) = (email_generation IS NULL))
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (8, unixepoch());
