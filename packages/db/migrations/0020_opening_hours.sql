CREATE TABLE IF NOT EXISTS opening_hours (id INTEGER PRIMARY KEY CHECK (id = 1), schedule TEXT NOT NULL);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (20, unixepoch());
