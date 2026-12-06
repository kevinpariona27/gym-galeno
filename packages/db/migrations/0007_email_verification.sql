CREATE TABLE IF NOT EXISTS staff_email_verification (
  staff_id TEXT PRIMARY KEY REFERENCES staff(id),
  email TEXT NOT NULL,
  verified_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS identity_email_tokens (
  token_hash TEXT PRIMARY KEY,
  account_kind TEXT NOT NULL CHECK(account_kind IN ('member', 'staff')),
  account_id TEXT NOT NULL,
  email TEXT NOT NULL,
  generation INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS identity_email_token_owner
  ON identity_email_tokens (account_kind, account_id);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (7, unixepoch());
