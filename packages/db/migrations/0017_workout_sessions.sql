CREATE TABLE IF NOT EXISTS workout_sessions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  routine_id TEXT NOT NULL REFERENCES member_training_routines(id),
  day INTEGER NOT NULL,
  exercises_json TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  local_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('candidate', 'running', 'completed', 'timed_out', 'cancelled')),
  revision INTEGER NOT NULL DEFAULT 1,
  sets_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  completed_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS workout_sessions_one_running
  ON workout_sessions(member_id) WHERE status = 'running';
CREATE TABLE IF NOT EXISTS workout_changes (
  id TEXT PRIMARY KEY,
  workout_id TEXT NOT NULL REFERENCES workout_sessions(id),
  revision INTEGER NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  changed_fields_json TEXT NOT NULL,
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL,
  UNIQUE(workout_id, revision)
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (17, unixepoch());
