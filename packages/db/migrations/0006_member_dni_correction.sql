CREATE TABLE IF NOT EXISTS member_dni_corrections (
  id TEXT PRIMARY KEY,
  actor_staff_id TEXT NOT NULL REFERENCES staff(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  reason TEXT NOT NULL CHECK(length(trim(reason)) > 0),
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (6, unixepoch());
