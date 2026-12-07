CREATE TABLE IF NOT EXISTS staff_deactivations (
  staff_id TEXT PRIMARY KEY REFERENCES staff(id),
  deactivated_by TEXT NOT NULL REFERENCES staff(id),
  deactivated_at INTEGER NOT NULL,
  command_id TEXT NOT NULL UNIQUE,
  CHECK(deactivated_by <> staff_id)
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (19, unixepoch());
