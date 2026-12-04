CREATE TABLE IF NOT EXISTS docs_lessons (
 document_id TEXT NOT NULL REFERENCES docs_documents(id) ON DELETE CASCADE,
 section_anchor TEXT NOT NULL,
 locale TEXT NOT NULL,
 source_hash TEXT NOT NULL,
 parser_revision INTEGER NOT NULL,
 prompt_version INTEGER NOT NULL,
 schema_version INTEGER NOT NULL,
 model TEXT NOT NULL,
 lesson_json TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY(document_id,section_anchor,locale,source_hash,parser_revision,prompt_version,schema_version,model)
);
