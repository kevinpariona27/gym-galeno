ALTER TABLE members ADD COLUMN registration_consent_version TEXT;

INSERT INTO identity_migrations (version, applied_at) VALUES (22, unixepoch());
