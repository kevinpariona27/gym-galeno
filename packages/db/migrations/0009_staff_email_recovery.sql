CREATE TABLE IF NOT EXISTS staff_recovery_email (
  selector TEXT PRIMARY KEY REFERENCES staff_recovery(selector) ON DELETE CASCADE,
  email TEXT NOT NULL
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (9, unixepoch());
