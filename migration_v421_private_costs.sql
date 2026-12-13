-- v4.21 private costing. Does not alter existing orders, catalog, reviews, or points.
CREATE TABLE IF NOT EXISTS shop_package_costs (
  package_id TEXT PRIMARY KEY,
  cost REAL NOT NULL CHECK (cost>=0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
