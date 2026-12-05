CREATE TABLE IF NOT EXISTS staff_sessions (token_hash TEXT PRIMARY KEY, staff_id TEXT NOT NULL REFERENCES staff(id), expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts (selector_hash TEXT PRIMARY KEY, failures INTEGER NOT NULL, locked_until INTEGER NOT NULL);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (2, unixepoch());
