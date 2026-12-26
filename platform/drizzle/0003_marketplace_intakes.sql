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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS marketplace_intakes_status_created ON marketplace_intakes(status,created_at);
