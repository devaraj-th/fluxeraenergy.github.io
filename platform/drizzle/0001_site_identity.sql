CREATE TABLE IF NOT EXISTS site_identities(subject TEXT PRIMARY KEY,user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS rate_limits(bucket TEXT PRIMARY KEY,window INTEGER NOT NULL,count INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS release_state(key TEXT PRIMARY KEY,value TEXT NOT NULL);
