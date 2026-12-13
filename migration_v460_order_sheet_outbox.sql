CREATE TABLE IF NOT EXISTS order_sheet_outbox (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  queued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS order_sheet_outbox_pending
ON order_sheet_outbox(attempts, queued_at, order_id);

CREATE TRIGGER IF NOT EXISTS order_sheet_outbox_enqueue
AFTER INSERT ON orders
BEGIN
  INSERT INTO order_sheet_outbox(order_id) VALUES (NEW.id);
END;
