CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  plan TEXT NOT NULL CHECK(plan IN ('daily', 'traveler', 'monthly', 'quarterly', 'annual')),
  start_date TEXT NOT NULL,
  end_date_exclusive TEXT NOT NULL CHECK(end_date_exclusive > start_date),
  payment_deadline TEXT NOT NULL,
  list_price_centimos INTEGER NOT NULL CHECK(list_price_centimos BETWEEN 1 AND 9007199254740991),
  fixed_discount_percent INTEGER NOT NULL CHECK(fixed_discount_percent IN (0, 10, 20)),
  applied_discount_percent INTEGER NOT NULL CHECK(applied_discount_percent BETWEEN 0 AND 20),
  manual_discount_percent INTEGER CHECK(manual_discount_percent BETWEEN 1 AND 15),
  manual_discount_reason TEXT,
  total_centimos INTEGER NOT NULL CHECK(total_centimos BETWEEN 0 AND list_price_centimos),
  paid_centimos INTEGER NOT NULL DEFAULT 0 CHECK(paid_centimos BETWEEN 0 AND total_centimos),
  voided_centimos INTEGER NOT NULL DEFAULT 0 CHECK(voided_centimos BETWEEN 0 AND total_centimos - paid_centimos),
  created_by TEXT NOT NULL REFERENCES staff(id),
  created_at INTEGER NOT NULL,
  cancelled_by TEXT REFERENCES staff(id),
  cancelled_at INTEGER,
  cancellation_reason TEXT,
  CHECK((manual_discount_percent IS NULL) = (manual_discount_reason IS NULL)),
  CHECK((cancelled_at IS NULL) = (cancelled_by IS NULL)),
  CHECK((cancelled_at IS NULL) = (cancellation_reason IS NULL))
);
CREATE INDEX IF NOT EXISTS memberships_member_period ON memberships (member_id, start_date, end_date_exclusive);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (12, unixepoch());
