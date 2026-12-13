-- Additive migration; no existing data is changed.
CREATE TABLE IF NOT EXISTS ws429_analytics (
  bucket TEXT NOT NULL,
  category_id TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY(bucket, category_id)
);
