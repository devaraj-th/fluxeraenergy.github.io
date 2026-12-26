CREATE TABLE IF NOT EXISTS premium_orders (
 id TEXT PRIMARY KEY, sku TEXT NOT NULL CHECK(sku IN ('FE-TI-2026-001','FE-TI-2026-002','FE-TM-30D')),
 buyer_email TEXT NOT NULL, buyer_name TEXT NOT NULL, company TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','quoted','accepted','paid','cancelled','refunded')),
 amount_paise INTEGER CHECK(amount_paise BETWEEN 1 AND 10000000000),
 terms TEXT NOT NULL DEFAULT '', valid_until TEXT, payment_link TEXT NOT NULL DEFAULT '', payment_ref TEXT UNIQUE,
 paid_at TEXT, entitlement_until TEXT, verified_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS premium_orders_email ON premium_orders(buyer_email,created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_lead_state (
 lead_key TEXT PRIMARY KEY, stage TEXT NOT NULL CHECK(stage IN ('new','qualified','contacted','proposal','won','lost')),
 note TEXT NOT NULL DEFAULT '', follow_up_on TEXT, updated_by TEXT NOT NULL, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS supplier_verification (
 intake_id TEXT PRIMARY KEY REFERENCES marketplace_intakes(id), status TEXT NOT NULL CHECK(status IN ('in_review','verified','rejected')),
 evidence_note TEXT NOT NULL, checked_by TEXT NOT NULL, updated_at TEXT NOT NULL
);
