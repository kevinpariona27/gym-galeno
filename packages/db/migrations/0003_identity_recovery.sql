CREATE TABLE IF NOT EXISTS staff_recovery (selector TEXT PRIMARY KEY, staff_id TEXT NOT NULL REFERENCES staff(id), secret_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, consumed INTEGER NOT NULL DEFAULT 0 CHECK(consumed IN (0, 1)));
CREATE INDEX IF NOT EXISTS staff_recovery_target ON staff_recovery(staff_id);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (3, unixepoch());
