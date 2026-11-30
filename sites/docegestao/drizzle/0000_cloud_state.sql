CREATE TABLE cloud_state (owner TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL DEFAULT 1, payload TEXT NOT NULL, updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE cloud_limits (owner TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(owner,bucket));
