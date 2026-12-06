CREATE TABLE IF NOT EXISTS entry_qr_tokens (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE TABLE IF NOT EXISTS entry_checks (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  method TEXT NOT NULL CHECK(method IN ('qr', 'dni')),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  photo_ref TEXT,
  photo_etag TEXT,
  photo_viewed_at INTEGER,
  command_marker TEXT,
  decision_reason TEXT
);
CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  check_id TEXT NOT NULL UNIQUE REFERENCES entry_checks(id),
  method TEXT NOT NULL CHECK(method IN ('qr', 'dni')),
  local_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(member_id, local_date)
);
CREATE TABLE IF NOT EXISTS entry_rejections (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  method TEXT NOT NULL CHECK(method IN ('qr', 'dni')),
  reason TEXT NOT NULL CHECK(reason IN
    ('ineligible', 'overdue', 'daily_limit', 'traveler_limit', 'photo_unavailable', 'identity_failed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attendance_member_date ON attendance (member_id, local_date);
CREATE INDEX IF NOT EXISTS entry_rejections_date ON entry_rejections (created_at);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (15, unixepoch());
