CREATE TABLE IF NOT EXISTS promotions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plan TEXT NOT NULL CHECK(plan IN ('daily', 'traveler', 'monthly', 'quarterly', 'annual')),
  price_centimos INTEGER NOT NULL CHECK(price_centimos BETWEEN 1 AND 9007199254740991),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL CHECK(end_date >= start_date),
  condition TEXT,
  created_by TEXT NOT NULL REFERENCES staff(id),
  created_at INTEGER NOT NULL,
  ended_by TEXT REFERENCES staff(id),
  ended_at INTEGER,
  CHECK((ended_at IS NULL) = (ended_by IS NULL))
);
CREATE TABLE IF NOT EXISTS membership_promotions (
  membership_id TEXT PRIMARY KEY REFERENCES memberships(id),
  promotion_id TEXT NOT NULL REFERENCES promotions(id)
);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (18, unixepoch());
