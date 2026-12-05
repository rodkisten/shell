-- Documentos estruturados e metadados da fonte.
CREATE TABLE IF NOT EXISTS docs_documents (
  id TEXT PRIMARY KEY,
  dialect TEXT NOT NULL CHECK (dialect IN ('zsh','bash','posix')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  example TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL,
  source_format TEXT NOT NULL,
  source_version TEXT NOT NULL,
  etag TEXT,
  hash TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS docs_documents_dialect_title ON docs_documents(dialect, title);
-- Índice independente: atualizado na mesma transação D1 que os documentos.
CREATE VIRTUAL TABLE IF NOT EXISTS docs_search USING fts5(
  id UNINDEXED, title, summary, body, tokenize='unicode61 remove_diacritics 2'
);
