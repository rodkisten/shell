CREATE TABLE IF NOT EXISTS docs_frontier (url TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, dialect TEXT NOT NULL, version TEXT NOT NULL, checked_at TEXT);
CREATE INDEX IF NOT EXISTS docs_frontier_pending ON docs_frontier(checked_at, dialect);
