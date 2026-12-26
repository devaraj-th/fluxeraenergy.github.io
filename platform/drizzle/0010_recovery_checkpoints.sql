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
