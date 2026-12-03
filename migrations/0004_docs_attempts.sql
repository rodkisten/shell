CREATE TABLE IF NOT EXISTS docs_attempts (id TEXT PRIMARY KEY, url TEXT NOT NULL, dialect TEXT NOT NULL, state TEXT NOT NULL, error TEXT, duration_ms INTEGER NOT NULL, finished_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS docs_attempts_url ON docs_attempts(url, finished_at DESC);
CREATE INDEX IF NOT EXISTS docs_attempts_recent ON docs_attempts(finished_at DESC);
