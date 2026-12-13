-- V4.17 additive D1 migration: preserve every existing review and photo.
-- Apply exactly once (IF NOT EXISTS makes this repeat-safe).
CREATE TABLE IF NOT EXISTS shop_review_images (
  review_id TEXT NOT NULL,
  image_key TEXT NOT NULL,
  position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 3),
  PRIMARY KEY (review_id, position),
  UNIQUE (image_key)
);
CREATE INDEX IF NOT EXISTS idx_shop_review_images_review ON shop_review_images(review_id);
