CREATE TABLE IF NOT EXISTS session_policy (
	token TEXT PRIMARY KEY,
	idle_expires_at TEXT NOT NULL,
	absolute_expires_at TEXT NOT NULL
);

ALTER TABLE launcher_runtime_grants ADD COLUMN idle_expires_at TEXT;
ALTER TABLE launcher_runtime_grants ADD COLUMN absolute_expires_at TEXT;
