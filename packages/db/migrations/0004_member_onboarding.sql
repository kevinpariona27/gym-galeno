CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  dni TEXT NOT NULL UNIQUE CHECK(length(dni) = 8 AND dni NOT GLOB '*[^0-9]*'),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  emergency_name TEXT NOT NULL,
  emergency_phone TEXT NOT NULL,
  emergency_relationship TEXT,
  email TEXT,
  birth_date TEXT,
  photo TEXT,
  registration_consent_at INTEGER NOT NULL,
  password_salt TEXT,
  password_hash TEXT,
  CHECK((password_salt IS NULL) = (password_hash IS NULL))
);
CREATE TABLE IF NOT EXISTS member_activation (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  generation TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0 CHECK(failures BETWEEN 0 AND 5),
  consumed INTEGER NOT NULL DEFAULT 0 CHECK(consumed IN (0, 1))
);
CREATE TABLE IF NOT EXISTS member_identity_audit (
  id TEXT PRIMARY KEY,
  actor_staff_id TEXT REFERENCES staff(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  action TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS member_sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS member_login_attempts (
  selector_hash TEXT PRIMARY KEY,
  failures INTEGER NOT NULL CHECK(failures BETWEEN 1 AND 5),
  locked_until INTEGER NOT NULL
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (4, unixepoch());
