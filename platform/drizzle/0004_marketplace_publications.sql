CREATE TABLE IF NOT EXISTS marketplace_publications (
 intake_id TEXT PRIMARY KEY REFERENCES marketplace_intakes(id),
 record_id TEXT NOT NULL UNIQUE REFERENCES records(id),
 approved_by TEXT NOT NULL REFERENCES users(id),
 publish_consent INTEGER NOT NULL CHECK(publish_consent=1),
 created_at TEXT NOT NULL
);
