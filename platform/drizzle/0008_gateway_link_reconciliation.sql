CREATE TABLE IF NOT EXISTS gateway_payment_links (
 order_id TEXT PRIMARY KEY REFERENCES premium_orders(id),
 provider_link_id TEXT NOT NULL UNIQUE,
 reference_id TEXT NOT NULL UNIQUE,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 bound_by TEXT NOT NULL,
 created_at TEXT NOT NULL
);
