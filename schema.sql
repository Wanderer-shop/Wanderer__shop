-- Schema for a new TEST database. Apply the numbered migrations afterwards.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, salt TEXT NOT NULL, role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS orders_date ON orders(created_at DESC);
CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sheet_jobs (id TEXT PRIMARY KEY, payload TEXT NOT NULL, error TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS shop_purchase_interest (
  visitor_id TEXT NOT NULL, channel TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(visitor_id, channel)
);
CREATE TABLE IF NOT EXISTS shop_feature_config (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS shop_reviews (
  id TEXT PRIMARY KEY, author TEXT, rating INTEGER, text TEXT, hidden INTEGER NOT NULL DEFAULT 0,
  image_key TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS shop_media (
  media_key TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL, order_id TEXT,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shop_media_expires ON shop_media(expires_at);
CREATE TABLE IF NOT EXISTS point_events (
  event_key TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), order_id TEXT,
  delta INTEGER NOT NULL, kind TEXT NOT NULL, description TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS point_redemptions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), reward_name TEXT NOT NULL,
  cost INTEGER NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS points_v2_guests (
  id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS points_v2_links (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, order_id TEXT NOT NULL REFERENCES orders(id),
  guest_id TEXT NOT NULL, type TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT
);
CREATE INDEX IF NOT EXISTS points_v2_links_order ON points_v2_links(order_id, expires_at DESC);
CREATE TABLE IF NOT EXISTS points_v2_link_points (
  link_id TEXT PRIMARY KEY REFERENCES points_v2_links(id), points INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS points_v2_stamps (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
  type TEXT NOT NULL, points INTEGER NOT NULL, remaining_points INTEGER NOT NULL,
  ticket_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS points_v2_stamps_owner ON points_v2_stamps(owner_id, type, created_at);
CREATE TABLE IF NOT EXISTS points_v2_tickets (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, type TEXT NOT NULL, earned_at TEXT NOT NULL,
  expires_at TEXT NOT NULL, status TEXT NOT NULL, reward_name TEXT
);
CREATE INDEX IF NOT EXISTS points_v2_tickets_owner ON points_v2_tickets(owner_id, earned_at DESC);
