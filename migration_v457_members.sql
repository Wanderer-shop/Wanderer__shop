CREATE TABLE IF NOT EXISTS member_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  registered_at TEXT,
  last_login_at TEXT,
  suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1))
);

CREATE TRIGGER IF NOT EXISTS member_registration_timestamp
AFTER INSERT ON users WHEN NEW.role = 'customer'
BEGIN
  INSERT INTO member_profiles(user_id, registered_at) VALUES(NEW.id, CURRENT_TIMESTAMP);
END;

CREATE TABLE IF NOT EXISTS member_audit (
  id INTEGER PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES users(id),
  admin_id TEXT NOT NULL REFERENCES users(id),
  changes TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS member_audit_member ON member_audit(member_id, id DESC);
CREATE INDEX IF NOT EXISTS member_orders_date ON orders(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS member_recovery (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  code_hash TEXT NOT NULL UNIQUE
);
