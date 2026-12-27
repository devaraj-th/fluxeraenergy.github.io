CREATE TABLE IF NOT EXISTS project_workspaces (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),
 data_json TEXT NOT NULL,
 decision TEXT NOT NULL DEFAULT 'undecided' CHECK(decision IN ('undecided','hold','request_review','no_go')),
 decision_note TEXT NOT NULL DEFAULT '', decided_at TEXT,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS project_workspace_owner ON project_workspaces(user_id,updated_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS project_order_accounts (
 order_id TEXT PRIMARY KEY REFERENCES premium_orders(id),
 project_id TEXT NOT NULL REFERENCES project_workspaces(id),
 user_id TEXT NOT NULL REFERENCES users(id),
 project_revision INTEGER NOT NULL CHECK(project_revision>=1),
 delivered_text TEXT NOT NULL DEFAULT '', reviewer TEXT NOT NULL DEFAULT '',
 evidence_ref TEXT NOT NULL DEFAULT '', delivered_at TEXT,
 created_at TEXT NOT NULL,
 UNIQUE(project_id,project_revision)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS project_orders_owner ON project_order_accounts(user_id,created_at DESC);
