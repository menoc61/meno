CREATE TABLE IF NOT EXISTS launch_interest (
 email TEXT PRIMARY KEY,
 consent_version TEXT NOT NULL,
 joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS launch_feedback (
 email TEXT NOT NULL REFERENCES launch_interest(email) ON DELETE CASCADE,
 feedback TEXT NOT NULL,
 submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(email,feedback)
);
