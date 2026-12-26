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
