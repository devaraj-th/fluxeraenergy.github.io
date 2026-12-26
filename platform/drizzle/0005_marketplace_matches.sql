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
