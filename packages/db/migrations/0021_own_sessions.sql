-- Existing sessions retain their original credentials and expiration. Their start times are unknown.
CREATE TABLE staff_sessions_with_inventory (
  token_hash TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  expires_at INTEGER NOT NULL,
  started_at INTEGER,
  public_id TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16))))
);
INSERT INTO staff_sessions_with_inventory (token_hash, staff_id, expires_at)
  SELECT token_hash, staff_id, expires_at FROM staff_sessions;
DROP TABLE staff_sessions;
ALTER TABLE staff_sessions_with_inventory RENAME TO staff_sessions;
CREATE INDEX staff_sessions_owner_expiration ON staff_sessions(staff_id, expires_at);

CREATE TABLE member_sessions_with_inventory (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  expires_at INTEGER NOT NULL,
  started_at INTEGER,
  public_id TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16))))
);
INSERT INTO member_sessions_with_inventory (token_hash, member_id, expires_at)
  SELECT token_hash, member_id, expires_at FROM member_sessions;
DROP TABLE member_sessions;
ALTER TABLE member_sessions_with_inventory RENAME TO member_sessions;
CREATE INDEX member_sessions_owner_expiration ON member_sessions(member_id, expires_at);

INSERT INTO identity_migrations (version, applied_at) VALUES (21, unixepoch());
