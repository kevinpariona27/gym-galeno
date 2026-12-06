CREATE TABLE IF NOT EXISTS cash_sessions (
  local_date TEXT PRIMARY KEY,
  opening_id TEXT NOT NULL UNIQUE,
  opened_by TEXT NOT NULL REFERENCES staff(id),
  opened_at INTEGER NOT NULL,
  opening_float_centimos INTEGER NOT NULL CHECK(opening_float_centimos BETWEEN 0 AND 9007199254740991),
  expected_centimos INTEGER NOT NULL CHECK(expected_centimos BETWEEN -9007199254740991 AND 9007199254740991),
  yape_centimos INTEGER NOT NULL CHECK(yape_centimos BETWEEN -9007199254740991 AND 9007199254740991),
  plin_centimos INTEGER NOT NULL CHECK(plin_centimos BETWEEN -9007199254740991 AND 9007199254740991),
  counted_centimos INTEGER CHECK(counted_centimos BETWEEN 0 AND 9007199254740991),
  counted_by TEXT REFERENCES staff(id),
  counted_at INTEGER,
  closed_by TEXT REFERENCES staff(id),
  closed_at INTEGER,
  difference_centimos INTEGER CHECK(difference_centimos BETWEEN -9007199254740991 AND 9007199254740991),
  justification TEXT,
  CHECK((counted_centimos IS NULL) = (counted_by IS NULL)),
  CHECK((counted_centimos IS NULL) = (counted_at IS NULL)),
  CHECK((closed_at IS NULL) = (closed_by IS NULL)),
  CHECK((closed_at IS NULL) = (difference_centimos IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS cash_single_unfinished ON cash_sessions ((1)) WHERE closed_at IS NULL;
CREATE TABLE IF NOT EXISTS membership_payments (
  id TEXT PRIMARY KEY,
  command_id TEXT NOT NULL UNIQUE,
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  session_date TEXT NOT NULL REFERENCES cash_sessions(local_date),
  method TEXT NOT NULL CHECK(method IN ('cash', 'yape', 'plin')),
  amount_centimos INTEGER NOT NULL CHECK(amount_centimos BETWEEN 1 AND 9007199254740991),
  reference TEXT,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  recorded_at INTEGER NOT NULL,
  CHECK((method = 'cash') = (reference IS NULL)),
  UNIQUE(method, reference)
);
CREATE TABLE IF NOT EXISTS payment_reversals (
  payment_id TEXT PRIMARY KEY REFERENCES membership_payments(id),
  command_id TEXT NOT NULL UNIQUE,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  reversed_at INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason)) > 0),
  adjustment_session_date TEXT REFERENCES cash_sessions(local_date)
);
CREATE INDEX IF NOT EXISTS pending_payment_reversals ON payment_reversals (adjustment_session_date)
  WHERE adjustment_session_date IS NULL;
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (14, unixepoch());
