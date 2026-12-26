CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('buyer','supplier','editor','admin','company_admin')),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('tenders','news','research','marketplace','recycling','companies')),title TEXT NOT NULL,category TEXT NOT NULL,location TEXT NOT NULL,organisation TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL,meta TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','published','rejected','draft')),demo INTEGER NOT NULL DEFAULT 0,owner_id TEXT REFERENCES users(id),verified INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS records_kind_status ON records(kind,status,category,location);
CREATE TABLE IF NOT EXISTS saved(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,PRIMARY KEY(user_id,record_id));
CREATE TABLE IF NOT EXISTS alerts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,category TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,category));
CREATE TABLE IF NOT EXISTS enquiries(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),record_id TEXT REFERENCES records(id),subject TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS newsletter(email TEXT PRIMARY KEY,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,actor_id TEXT REFERENCES users(id),action TEXT NOT NULL,target_id TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visitor_surveys (
 id TEXT PRIMARY KEY, role TEXT NOT NULL, sector TEXT NOT NULL, interest TEXT NOT NULL,
 challenge TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'home',
 consent INTEGER NOT NULL CHECK(consent IN (0,1)), name TEXT NOT NULL DEFAULT '',
 company TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
 CHECK(consent=1 OR (name='' AND company='' AND email=''))
);
CREATE INDEX IF NOT EXISTS visitor_surveys_created ON visitor_surveys(created_at);
CREATE TABLE IF NOT EXISTS marketplace_intakes (
 id TEXT PRIMARY KEY,
 intent TEXT NOT NULL CHECK(intent IN ('buy','sell')),
 name TEXT NOT NULL,
 company TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL,
 product TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 email TEXT NOT NULL DEFAULT '',
 phone TEXT NOT NULL DEFAULT '',
 consent INTEGER NOT NULL CHECK(consent=1),
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_review','contacted','closed')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 CHECK(email<>'' OR phone<>'')
);
CREATE INDEX IF NOT EXISTS marketplace_intakes_status_created ON marketplace_intakes(status,created_at);
CREATE TABLE IF NOT EXISTS marketplace_publications (
 intake_id TEXT PRIMARY KEY REFERENCES marketplace_intakes(id),
 record_id TEXT NOT NULL UNIQUE REFERENCES records(id),
 approved_by TEXT NOT NULL REFERENCES users(id),
 publish_consent INTEGER NOT NULL CHECK(publish_consent=1),
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS marketplace_request_targets (
 intake_id TEXT PRIMARY KEY REFERENCES marketplace_intakes(id),
 record_id TEXT NOT NULL REFERENCES records(id),
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS marketplace_matches (
 id TEXT PRIMARY KEY,
 intake_id TEXT NOT NULL REFERENCES marketplace_intakes(id),
 record_id TEXT NOT NULL REFERENCES records(id),
 status TEXT NOT NULL DEFAULT 'shortlisted' CHECK(status IN ('shortlisted','contacted','quote_received','converted','declined')),
 notes TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(intake_id,record_id)
);
CREATE INDEX IF NOT EXISTS marketplace_matches_intake ON marketplace_matches(intake_id,status);
CREATE TABLE IF NOT EXISTS listing_claims (
 id TEXT PRIMARY KEY,
 record_id TEXT NOT NULL REFERENCES records(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','revoked')),
 review_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(record_id,user_id)
);
CREATE INDEX IF NOT EXISTS listing_claims_status ON listing_claims(status,created_at);
CREATE TABLE IF NOT EXISTS listing_managers (
 record_id TEXT PRIMARY KEY REFERENCES records(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 claim_id TEXT NOT NULL UNIQUE REFERENCES listing_claims(id),
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS commercial_rfqs (
 id TEXT PRIMARY KEY,
 record_id TEXT NOT NULL REFERENCES records(id),
 buyer_id TEXT NOT NULL REFERENCES users(id),
 supplier_id TEXT REFERENCES users(id),
 subject TEXT NOT NULL,
 requirements TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('open','interested','declined','cancelled')),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS commercial_rfqs_buyer ON commercial_rfqs(buyer_id,created_at);
CREATE INDEX IF NOT EXISTS commercial_rfqs_supplier ON commercial_rfqs(supplier_id,created_at);
CREATE TABLE IF NOT EXISTS commercial_quotes (
 rfq_id TEXT PRIMARY KEY REFERENCES commercial_rfqs(id),
 supplier_id TEXT NOT NULL REFERENCES users(id),
 total_inr INTEGER NOT NULL CHECK(total_inr BETWEEN 1 AND 10000000000),
 taxes TEXT NOT NULL CHECK(taxes IN ('included','excluded','not_applicable')),
 delivery_days INTEGER NOT NULL CHECK(delivery_days BETWEEN 0 AND 3650),
 valid_until TEXT NOT NULL,
 warranty TEXT NOT NULL,
 terms TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS listing_update_requests (
 id TEXT PRIMARY KEY,
 record_id TEXT NOT NULL REFERENCES records(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 summary TEXT NOT NULL,
 body TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','applied','rejected')),
 review_note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS listing_updates_pending ON listing_update_requests(record_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS commercial_service_requests (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 service TEXT NOT NULL CHECK(service IN ('tender_intelligence','research_report','prebid_bid_evaluation','supplier_membership','recycling_connection')),
 scope TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('open','quoted','interested','declined','cancelled','fulfilled')),
 total_inr INTEGER CHECK(total_inr BETWEEN 1 AND 10000000000),
 offer_terms TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS commercial_service_requests_user ON commercial_service_requests(user_id,created_at);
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
CREATE TABLE IF NOT EXISTS gateway_payment_links (
 order_id TEXT PRIMARY KEY REFERENCES premium_orders(id),
 provider_link_id TEXT NOT NULL UNIQUE,
 reference_id TEXT NOT NULL UNIQUE,
 amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
 bound_by TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tender_source_reviews (
 id TEXT PRIMARY KEY,
 record_id TEXT NOT NULL REFERENCES records(id),
 review_key TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 reviewed_on TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('active','closed','cancelled')),
 official_source TEXT NOT NULL,
 previous_meta TEXT NOT NULL,
 current_meta TEXT NOT NULL,
 previous_status TEXT NOT NULL,
 current_status TEXT NOT NULL,
 note TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL,
 UNIQUE(record_id,review_key)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS tender_reviews_record_date ON tender_source_reviews(record_id,reviewed_on DESC);
CREATE TABLE IF NOT EXISTS recovery_checkpoints (
 id TEXT PRIMARY KEY,
 object_key TEXT NOT NULL UNIQUE,
 checksum TEXT NOT NULL,
 bytes INTEGER NOT NULL CHECK(bytes>0),
 counts TEXT NOT NULL,
 schema_version TEXT NOT NULL,
 created_at TEXT NOT NULL,
 verified_at TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES users(id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS recovery_checkpoints_date ON recovery_checkpoints(created_at DESC);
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
