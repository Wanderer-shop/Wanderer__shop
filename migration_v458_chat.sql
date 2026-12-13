CREATE TABLE IF NOT EXISTS chat_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  welcome TEXT NOT NULL DEFAULT 'สวัสดีค่ะ ต้องการให้ร้านช่วยเรื่องอะไรคะ',
  offline TEXT NOT NULL DEFAULT 'ฝากข้อความไว้ได้ ร้านจะตอบเมื่อกลับมาออนไลน์',
  sound INTEGER NOT NULL DEFAULT 0,
  online_until INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO chat_settings(id) VALUES(1);

CREATE TABLE IF NOT EXISTS chat_rooms (
  id TEXT PRIMARY KEY,
  member_id TEXT UNIQUE REFERENCES users(id),
  guest_hash TEXT UNIQUE,
  order_id TEXT REFERENCES orders(id),
  closed INTEGER NOT NULL DEFAULT 0,
  customer_read INTEGER NOT NULL DEFAULT 0,
  admin_read INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((member_id IS NULL) <> (guest_hash IS NULL))
);
CREATE INDEX IF NOT EXISTS chat_rooms_recent ON chat_rooms(updated_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES chat_rooms(id),
  sender TEXT NOT NULL CHECK(sender IN ('customer', 'admin')),
  body TEXT NOT NULL,
  image TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS chat_messages_room ON chat_messages(room_id, id);
CREATE INDEX IF NOT EXISTS chat_messages_unread ON chat_messages(room_id, sender, id);
