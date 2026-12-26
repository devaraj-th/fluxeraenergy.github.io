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
