CREATE TABLE entry_visits (
  attendance_id TEXT PRIMARY KEY NOT NULL REFERENCES attendance(id),
  closes_at INTEGER,
  exited_at INTEGER
);
CREATE INDEX entry_visits_pending ON entry_visits (closes_at) WHERE exited_at IS NULL;
INSERT INTO identity_migrations (version, applied_at) VALUES (23, unixepoch());
