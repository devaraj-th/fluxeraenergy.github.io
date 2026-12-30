CREATE TABLE IF NOT EXISTS membership_annual_offers (
 order_id TEXT PRIMARY KEY REFERENCES membership_order_accounts(order_id),
 plan TEXT NOT NULL CHECK(plan IN ('gold','platinum','diamond')),
 base_paise INTEGER NOT NULL CHECK(base_paise>0),
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS solar_protection_enrollments (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id),
 details TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','cancelled')),
 base_paise INTEGER NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 activated_at TEXT,
 expires_on TEXT,
 approved_by TEXT REFERENCES users(id),
 receipt_ref TEXT UNIQUE,
 tax_paise INTEGER,
 service_provider TEXT,
 service_contact TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS solar_protection_owner ON solar_protection_enrollments(owner_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS solar_protection_status ON solar_protection_enrollments(status,created_at DESC);
