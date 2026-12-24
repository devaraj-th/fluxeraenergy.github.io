CREATE TABLE IF NOT EXISTS visitor_surveys (
 id TEXT PRIMARY KEY, role TEXT NOT NULL, sector TEXT NOT NULL, interest TEXT NOT NULL,
 challenge TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'home',
 consent INTEGER NOT NULL CHECK(consent IN (0,1)), name TEXT NOT NULL DEFAULT '',
 company TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
 CHECK(consent=1 OR (name='' AND company='' AND email=''))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS visitor_surveys_created ON visitor_surveys(created_at);
