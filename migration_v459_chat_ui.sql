CREATE TABLE IF NOT EXISTS chat_guest_profiles (
  room_id TEXT PRIMARY KEY REFERENCES chat_rooms(id),
  display_name TEXT NOT NULL
);

ALTER TABLE chat_messages ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS chat_messages_request
  ON chat_messages(room_id, sender, request_id) WHERE request_id IS NOT NULL;
