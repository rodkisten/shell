ALTER TABLE docs_documents ADD COLUMN parser_revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE docs_references (id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES docs_documents(id) ON DELETE CASCADE, kind TEXT NOT NULL, terms_json TEXT NOT NULL, description TEXT NOT NULL, section TEXT NOT NULL, anchor TEXT);
CREATE INDEX docs_references_document ON docs_references(document_id);
CREATE VIRTUAL TABLE docs_reference_search USING fts5(id UNINDEXED, terms, description, section, tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER docs_reference_delete AFTER DELETE ON docs_references BEGIN DELETE FROM docs_reference_search WHERE id=old.id; END;
CREATE TRIGGER docs_reference_insert AFTER INSERT ON docs_references BEGIN INSERT INTO docs_reference_search(id,terms,description,section) VALUES(new.id,new.terms_json,new.description,new.section); END;
