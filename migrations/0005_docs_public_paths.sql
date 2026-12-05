-- Public paths are allocated once, independently of immutable source IDs.
CREATE TABLE IF NOT EXISTS docs_public_paths (
  document_id TEXT PRIMARY KEY REFERENCES docs_documents(id) ON DELETE CASCADE,
  public_id TEXT NOT NULL UNIQUE
);

-- Reserve manifest IDs and never use a hash-shaped alias: these namespaces
-- must remain available for future immutable document IDs.
CREATE VIEW IF NOT EXISTS docs_path_candidates AS
SELECT id,
  CASE WHEN length(id) > 13 AND substr(id,-13,1)='-'
    AND substr(id,-12) NOT GLOB '*[^0-9a-f]*'
    AND NOT (substr(id,-26,1)='-' AND substr(id,-25,12) NOT GLOB '*[^0-9a-f]*')
    AND substr(id,1,length(id)-13) NOT IN ('zsh/expansion','zsh/parameters','bash/expansions','bash/arrays','posix/shell-language')
  THEN substr(id,1,length(id)-13) ELSE id END AS candidate
FROM docs_documents;

INSERT OR IGNORE INTO docs_public_paths(document_id,public_id)
SELECT c.id,
  CASE WHEN (SELECT count(*) FROM docs_path_candidates x WHERE x.candidate=c.candidate)=1
    AND NOT EXISTS (SELECT 1 FROM docs_documents d WHERE d.id=c.candidate AND d.id<>c.id)
    AND NOT EXISTS (SELECT 1 FROM docs_public_paths p WHERE p.public_id=c.candidate AND p.document_id<>c.id)
  THEN c.candidate ELSE c.id END
FROM docs_path_candidates c;

CREATE TRIGGER IF NOT EXISTS docs_public_path_insert AFTER INSERT ON docs_documents
BEGIN
  INSERT INTO docs_public_paths(document_id,public_id)
  SELECT c.id,
    CASE WHEN NOT EXISTS (SELECT 1 FROM docs_public_paths p WHERE p.public_id=c.candidate)
      AND NOT EXISTS (SELECT 1 FROM docs_documents d WHERE d.id=c.candidate AND d.id<>c.id)
      AND NOT EXISTS (SELECT 1 FROM docs_path_candidates x WHERE x.candidate=c.candidate AND x.id<>c.id)
    THEN c.candidate ELSE c.id END
  FROM docs_path_candidates c WHERE c.id=new.id;
END;

-- Repair the older POSIX parser's generic title from the retained NAME section,
-- without fetching upstream or modifying article bodies/anchors.
WITH names AS (
  SELECT d.id, trim(json_extract(s.value,'$.body')) AS name
  FROM docs_documents d, json_each(d.sections_json) s
  WHERE d.dialect='posix' AND d.title='NAME' AND json_extract(s.value,'$.heading')='NAME'
), titles AS (
  SELECT id, trim(substr(name,1,instr(name||char(10),char(10))-1)) AS title FROM names
)
UPDATE docs_documents SET title=(SELECT title FROM titles WHERE titles.id=docs_documents.id)
WHERE id IN (SELECT id FROM titles WHERE length(title) BETWEEN 1 AND 240);

UPDATE docs_search SET title=(SELECT d.title FROM docs_documents d WHERE d.id=docs_search.id)
WHERE title='NAME' AND id IN (SELECT id FROM docs_documents WHERE dialect='posix' AND title<>'NAME');
