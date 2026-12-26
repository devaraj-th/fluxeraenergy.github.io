CREATE TABLE IF NOT EXISTS membership_order_accounts (
 order_id TEXT PRIMARY KEY REFERENCES premium_orders(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 plan TEXT NOT NULL CHECK(plan IN ('silver','gold','diamond')),
 billing TEXT NOT NULL CHECK(billing IN ('monthly','annual')),
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS membership_order_user ON membership_order_accounts(user_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS membership_seller_intakes (
 intake_id TEXT PRIMARY KEY REFERENCES marketplace_intakes(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS membership_seller_user ON membership_seller_intakes(user_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS membership_report_claims (
 order_id TEXT NOT NULL REFERENCES membership_order_accounts(order_id),
 sku TEXT NOT NULL,
 period INTEGER NOT NULL CHECK(period>=0 AND period<=11),
 created_at TEXT NOT NULL,
 PRIMARY KEY(order_id,sku)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS membership_report_period ON membership_report_claims(order_id,period);
