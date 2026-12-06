CREATE TABLE IF NOT EXISTS member_trainer_assignments (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  staff_id TEXT NOT NULL REFERENCES staff(id)
);
CREATE TABLE IF NOT EXISTS member_medical (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  encrypted_information TEXT NOT NULL,
  nonce TEXT NOT NULL,
  consent_policy TEXT NOT NULL,
  consent_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS member_medical_audit (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  actor_id TEXT NOT NULL,
  actor_kind TEXT NOT NULL CHECK(actor_kind IN ('staff', 'member')),
  changed_fields TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (10, unixepoch());
