CREATE TABLE IF NOT EXISTS training_exercises (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  measurement_type TEXT NOT NULL,
  revision INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS training_templates (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES staff(id),
  name TEXT NOT NULL,
  revision INTEGER NOT NULL,
  days_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS training_assignment_revisions (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  revision INTEGER NOT NULL,
  command_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS member_training_routines (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  template_id TEXT REFERENCES training_templates(id),
  name TEXT NOT NULL,
  days_json TEXT NOT NULL,
  archived_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS member_training_routines_one_active
  ON member_training_routines(member_id) WHERE archived_at IS NULL;

INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (16, unixepoch());
