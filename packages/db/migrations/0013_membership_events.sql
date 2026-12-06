CREATE TABLE IF NOT EXISTS membership_events (
  id TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  action TEXT NOT NULL CHECK(action IN ('deadline_change', 'cancel')),
  reason TEXT NOT NULL CHECK(length(trim(reason)) > 0),
  payment_deadline TEXT,
  created_at INTEGER NOT NULL,
  CHECK((action = 'deadline_change') = (payment_deadline IS NOT NULL))
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (13, unixepoch());
