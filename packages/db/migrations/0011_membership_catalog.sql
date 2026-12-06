CREATE TABLE IF NOT EXISTS membership_catalog_prices (
  code TEXT PRIMARY KEY CHECK(code IN ('daily', 'traveler', 'monthly')),
  base_price_centimos INTEGER NOT NULL CHECK(base_price_centimos BETWEEN 1 AND 750599937895082)
);
INSERT OR IGNORE INTO membership_catalog_prices (code, base_price_centimos)
VALUES ('daily', 700), ('traveler', 3000), ('monthly', 7000);
INSERT OR IGNORE INTO identity_migrations (version, applied_at) VALUES (11, unixepoch());
