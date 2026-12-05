CREATE TABLE IF NOT EXISTS member_email_verification (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  generation INTEGER NOT NULL DEFAULT 0 CHECK(generation >= 0),
  verified_at INTEGER
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (5, unixepoch());
