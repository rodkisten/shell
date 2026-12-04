import { normalizePlainDocument, safeFtsQuery, type ParsedSection, type DocsFormat } from './normalize';
import { parseHtml } from './extractor';
import { extractReferences } from './reference';
import { canonicalPage, discoverPages, pageId } from './discovery';
import { docIdPattern } from './paths';
import { handleLessons, type AiBinding } from './lessons';
import { handleGuide, handleGuideSmoke } from './guides';
import { handleDocsAdmin } from './admin';
const PARSER_REVISION = 5;

export interface DocsDatabase {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results: T[] }>;
      run(): Promise<unknown>;
    };
  };
  batch(statements: Array<ReturnType<DocsDatabase['prepare']>['bind'] extends (...args: never[]) => infer R ? R : never>): Promise<unknown>;
}
export type DocsEnv = { DOCS_DB?: DocsDatabase; DOCS_SYNC_TOKEN?: string; AI?: AiBinding };
type ManifestEntry = { id: string; title: string; dialect: 'zsh' | 'bash' | 'posix'; version: string; url: string; format: DocsFormat };
const SOURCES: readonly ManifestEntry[] = [
  { id: 'zsh/expansion', title: 'Zsh: Expansion', dialect: 'zsh', version: 'release', url: 'https://zsh.sourceforge.io/Doc/Release/Expansion.html', format: 'html' },
  { id: 'zsh/parameters', title: 'Zsh: Parameters', dialect: 'zsh', version: 'release', url: 'https://zsh.sourceforge.io/Doc/Release/Parameters.html', format: 'html' },
  { id: 'bash/expansions', title: 'Bash: Shell Expansions', dialect: 'bash', version: 'current', url: 'https://www.gnu.org/software/bash/manual/html_node/Shell-Expansions.html', format: 'html' },
  { id: 'bash/arrays', title: 'Bash: Arrays', dialect: 'bash', version: 'current', url: 'https://www.gnu.org/software/bash/manual/html_node/Arrays.html', format: 'html' },
  { id: 'posix/shell-language', title: 'POSIX: Shell Command Language', dialect: 'posix', version: '2024', url: 'https://pubs.opengroup.org/onlinepubs/9799919799/utilities/V3_chap02.html', format: 'html' },
];
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
function unavailable() { return json({ error: 'Índice de documentação não provisionado', code: 'DOCS_DB_NOT_CONFIGURED' }, 503); }
async function importSource(env: DocsEnv, entry: ManifestEntry, suppliedHtml?: string) {
  const db = env.DOCS_DB!;
  const previous = await db.prepare('SELECT etag, hash, parser_revision FROM docs_documents WHERE id = ?').bind(entry.id).first<{ etag: string | null; hash: string; parser_revision: number }>();
  const headers: Record<string, string> = { Accept: 'text/html, text/markdown, text/plain', 'User-Agent': 'ShellDocsImporter/1.0' };
  if (previous?.etag && previous.parser_revision === PARSER_REVISION) headers['If-None-Match'] = previous.etag;
  const response = suppliedHtml === undefined ? await fetch(entry.url, { headers, signal: AbortSignal.timeout(15000), redirect: 'error' }) : new Response(suppliedHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (response.status === 304) {
    await db.prepare('UPDATE docs_documents SET checked_at = ? WHERE id = ?').bind(new Date().toISOString(), entry.id).run();
    return { id: entry.id, state: 'unchanged' };
  }
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (suppliedHtml === undefined && new URL(response.url).hostname !== new URL(entry.url).hostname) throw new Error('Redirect fora da origem permitida');
  const contentType = response.headers.get('content-type') || '';
  if (!/text\/(html|plain|markdown)|application\/xhtml\+xml/i.test(contentType)) throw new Error('Formato inesperado: ' + contentType);
  if (Number(response.headers.get('content-length')) > 1500000) throw new Error('Documento maior que 1.5MB');
  const raw = await response.text();
  if (raw.length > 1500000) throw new Error('Documento maior que 1.5MB');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))).map(n => n.toString(16).padStart(2, '0')).join('');
  if (hash === previous?.hash && previous.parser_revision === PARSER_REVISION) {
    await db.prepare('UPDATE docs_documents SET checked_at = ?, etag = ? WHERE id = ?').bind(new Date().toISOString(), response.headers.get('etag'), entry.id).run();
    return { id: entry.id, state: 'unchanged' };
  }
  const format: DocsFormat = contentType.includes('html') ? 'html' : contentType.includes('markdown') ? 'markdown' : 'text';
  if (format === 'html') {
    const urls = await discoverPages(raw, entry.url, entry.dialect);
    for (let offset = 0; offset < urls.length; offset += 25) {
      const statements = await Promise.all(urls.slice(offset, offset + 25).map(async url => db.prepare('INSERT OR IGNORE INTO docs_frontier(url,id,dialect,version) VALUES (?,?,?,?)').bind(url, await pageId(url, entry.dialect), entry.dialect, entry.version)));
      await db.batch(statements);
    }
  }
  if (/\/(?:contents|index)\.html$/i.test(new URL(entry.url).pathname)) return { id: entry.id, state: 'discovered-only' };
  const parsed = format === 'html' ? await parseHtml(raw, entry.title, entry.url) : normalizePlainDocument(raw, format, entry.title);
  if (!parsed.body.trim()) throw new Error('Parser não encontrou conteúdo útil');
  const checkedAt = new Date().toISOString();
  const references = extractReferences(parsed.sections);
  const rows = await Promise.all(references.map(async (ref, index) => {
    const key = JSON.stringify([entry.id, ref.anchor, ref.terms, index]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
    const id = Array.from(new Uint8Array(digest)).map(n => n.toString(16).padStart(2, '0')).join('');
    return { id, document_id: entry.id, kind: ref.kind, terms_json: JSON.stringify(ref.terms), description: ref.description, section: ref.section, anchor: ref.anchor ?? null };
  }));
  await db.batch([
    db.prepare(`INSERT INTO docs_documents(id, dialect, title, summary, body, sections_json, example, source_url, source_format, source_version, etag, hash, checked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, summary=excluded.summary, body=excluded.body,
        sections_json=excluded.sections_json, example=excluded.example, etag=excluded.etag, hash=excluded.hash,
        checked_at=excluded.checked_at, source_format=excluded.source_format, source_version=excluded.source_version`)
      .bind(entry.id, entry.dialect, parsed.title, parsed.summary, parsed.body, JSON.stringify(parsed.sections), parsed.example,
        entry.url, format, entry.version, response.headers.get('etag'), hash, checkedAt),
    db.prepare('UPDATE docs_documents SET parser_revision = ? WHERE id = ?').bind(PARSER_REVISION, entry.id),
    db.prepare('DELETE FROM docs_references WHERE document_id = ?').bind(entry.id),
    db.prepare(`INSERT INTO docs_references(id,document_id,kind,terms_json,description,section,anchor) SELECT json_extract(value,'$.id'),json_extract(value,'$.document_id'),json_extract(value,'$.kind'),json_extract(value,'$.terms_json'),json_extract(value,'$.description'),json_extract(value,'$.section'),json_extract(value,'$.anchor') FROM json_each(?)`).bind(JSON.stringify(rows)),
    db.prepare('DELETE FROM docs_search WHERE id = ?').bind(entry.id),
    db.prepare('INSERT INTO docs_search(id,title,summary,body) VALUES (?,?,?,?)').bind(entry.id, parsed.title, parsed.summary, parsed.body),
  ]);
  return { id: entry.id, state: 'updated', sections: parsed.sections.length };
}
type ListedDoc = { id: string; public_id: string; dialect: string; title: string; summary: string; source_url: string; source_version: string; checked_at: string };
export async function handleDocs(request: Request, env: DocsEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;
  if (pathname.startsWith('/api/docs/admin/')) return handleDocsAdmin(request, env);
  if (pathname === '/api/docs/ai-smoke') return handleGuideSmoke(request, env);
  if (pathname === '/api/docs/guide') return handleGuide(request, env);
  if (pathname === '/api/docs/lessons') return handleLessons(request, env);
  if (pathname === '/api/docs/sources' && method === 'GET') return json({ sources: SOURCES });
  if (pathname === '/api/docs/versions' && method === 'GET')
    return json({ versions: SOURCES.map(({ id, dialect, version }) => ({ id, dialect, version })) });
  if (pathname === '/api/docs/extract' || pathname === '/api/docs/index') {
    const indexing = pathname.endsWith('/index');
    if (method !== (indexing ? 'POST' : 'GET')) return json({ error: 'Método inválido' }, 405);
    if (indexing && (!env.DOCS_SYNC_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.DOCS_SYNC_TOKEN)) return json({ error: 'Não autorizado' }, 401);
    if (indexing && !env.DOCS_DB) return unavailable();
    const source = url.searchParams.get('url') || '';
    const dialect = (['zsh', 'bash', 'posix'] as const).find(d => canonicalPage(source, source, d) === source);
    if (!dialect) return json({ error: 'URL fora dos manuais oficiais permitidos' }, 400);
    try {
      const started = performance.now();
      const response = await fetch(source, { headers: { Accept: 'text/html, application/xhtml+xml', 'User-Agent': 'ShellDocsImporter/1.0' }, redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (!response.ok || !/html/i.test(response.headers.get('content-type') || '')) return json({ error: 'Fonte HTML indisponível' }, 422);
      const reader = response.body?.getReader();
      if (!reader) return json({ error: 'Resposta vazia' }, 422);
      const decoder = new TextDecoder();
      let bytes = 0;
      let raw = '';
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > 1500000) { await reader.cancel(); return json({ error: 'Documento excede 1.5 MB' }, 413); }
          raw += decoder.decode(chunk.value, { stream: true });
        }
        raw += decoder.decode();
      } finally { reader.releaseLock(); }
      const document = await parseHtml(raw, source, source);
      const links = await discoverPages(raw, source, dialect);
      if (indexing) {
        const existing = SOURCES.find(item => item.url === source);
        const id = existing?.id || await pageId(source, dialect);
        const result = await importSource(env, { id, url: source, dialect, title: document.title, version: existing?.version || (dialect === 'posix' ? '2024' : dialect === 'zsh' ? 'release' : 'current'), format: 'html' }, raw);
        return json(result);
      }
      return json({ raw, document, references: extractReferences(document.sections), links, stats: { bytes, durationMs: Math.round(performance.now() - started), sections: document.sections.length, links: links.length } });
    } catch (error) {
      if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) return json({ error: 'O servidor do manual não respondeu em 30 segundos. Tente outra fonte oficial.', code: 'DOCS_UPSTREAM_TIMEOUT', source }, 504);
      return json({ error: error instanceof Error ? error.message : 'Falha na extração', code: 'DOCS_EXTRACTION_FAILED', source }, 422);
    }
  }
  if (!env.DOCS_DB) return unavailable();
  const db = env.DOCS_DB;
  try {
    if (pathname === '/api/docs/import-html') {
      if (method !== 'POST') return json({error:'Use POST'},405);
      if (!env.DOCS_SYNC_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.DOCS_SYNC_TOKEN) return json({error:'Não autorizado'},401);
      const source = url.searchParams.get('url') || '';
      const entry = await db.prepare('SELECT id,url,dialect,version FROM docs_frontier WHERE url = ?').bind(source).first<Pick<ManifestEntry,'id'|'url'|'dialect'|'version'>>();
      if (!entry || canonicalPage(source,source,entry.dialect) !== source) return json({error:'Fonte não cadastrada'},400);
      if (Number(request.headers.get('content-length')) > 1500000 || !request.body) return json({error:'HTML inválido ou muito grande'},413);
      const reader = request.body.getReader();
      const decoder = new TextDecoder();
      let raw = '', size = 0;
      try { while (true) { const {done,value} = await reader.read(); if (done) break; size += value.byteLength; if (size > 1500000) { await reader.cancel(); return json({error:'HTML maior que 1.5MB'},413); } raw += decoder.decode(value,{stream:true}); } raw += decoder.decode(); } finally { reader.releaseLock(); }
      if (!/<(?:html|body)\b/i.test(raw)) return json({error:'HTML esperado'},400);
      const started = Date.now();
      const result = await importSource(env,{...entry,title:entry.id,format:'html'},raw);
      const finished = new Date().toISOString();
      await db.batch([db.prepare('UPDATE docs_frontier SET checked_at=? WHERE url=?').bind(finished,source),db.prepare('INSERT INTO docs_attempts(id,url,dialect,state,error,duration_ms,finished_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),source,entry.dialect,result.state,null,Date.now()-started,finished)]);
      return json(result);
    }
    if (pathname === '/api/docs/sync') {
      if (method !== 'POST') return json({ error: 'Use POST' }, 405);
      if (!env.DOCS_SYNC_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.DOCS_SYNC_TOKEN)
        return json({ error: 'Não autorizado' }, 401);
      for (const source of SOURCES) await db.prepare('INSERT OR IGNORE INTO docs_frontier(url,id,dialect,version) VALUES (?,?,?,?)').bind(source.url, source.id, source.dialect, source.version).run();
      const dialect = url.searchParams.get('dialect') || 'all';
      if (!['all','zsh','bash','posix'].includes(dialect)) return json({error:'Filtro inválido'},400);
      const { results: pending } = await db.prepare(`SELECT url,id,dialect,version FROM (SELECT f.*,ROW_NUMBER() OVER (PARTITION BY dialect ORDER BY CASE WHEN EXISTS (SELECT 1 FROM docs_documents d WHERE d.id=f.id AND d.parser_revision < ${PARSER_REVISION}) THEN 0 ELSE 1 END, checked_at IS NOT NULL, checked_at, url) AS lane_rank FROM docs_frontier f WHERE (? = 'all' OR dialect = ?) AND NOT EXISTS (SELECT 1 FROM docs_attempts a WHERE a.url=f.url AND a.state='failed' AND a.finished_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-5 minutes'))) ORDER BY lane_rank, dialect LIMIT 3`).bind(dialect,dialect).all<Pick<ManifestEntry, 'url' | 'id' | 'dialect' | 'version'>>();
      const entries: ManifestEntry[] = pending.filter(entry => canonicalPage(entry.url, entry.url, entry.dialect) === entry.url).map(entry => ({ ...entry, title: entry.id, format: 'html' }));
      const lanes = ['zsh','bash','posix'] as const;
      const results = (await Promise.all(lanes.map(async lane => {
        const output = [];
        for (const entry of entries.filter(item => item.dialect === lane)) {
          const started = Date.now();
          let result: {id:string;state:string;error?:string;sections?:number};
          try { result = await importSource(env, entry); }
          catch (error) { result = {id:entry.id,state:'failed',error:error instanceof Error ? error.message : 'Unknown error'}; }
          const finished = new Date().toISOString();
          await db.batch([
            db.prepare('INSERT INTO docs_attempts(id,url,dialect,state,error,duration_ms,finished_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),entry.url,lane,result.state,result.error ?? null,Date.now()-started,finished),
            db.prepare('UPDATE docs_frontier SET checked_at = ? WHERE url = ?').bind(finished,entry.url),
          ]);
          output.push(result);
        }
        return output;
      }))).flat();
      return json({ results, total: results.length, failed: results.filter(r => r.state === 'failed').length });
    }
    if (method !== 'GET') return json({ error: 'Método não permitido' }, 405);
    if (pathname === '/api/docs/status') {
      const row = await db.prepare('SELECT COUNT(*) AS indexed, MAX(checked_at) AS lastSync FROM docs_documents').bind().first<{ indexed: number; lastSync: string | null }>();
      const counts = await db.prepare('SELECT (SELECT COUNT(*) FROM docs_references) AS references_count, (SELECT COUNT(*) FROM docs_frontier) AS discovered, (SELECT COUNT(*) FROM docs_frontier WHERE checked_at IS NULL) AS pending').bind().first<{references_count:number;discovered:number;pending:number}>();
      const revisions=await db.prepare('SELECT parser_revision,COUNT(*) AS total FROM docs_documents GROUP BY parser_revision ORDER BY parser_revision').bind().all<{parser_revision:number;total:number}>();
      return json({ ...row, ...counts, parserRevision:PARSER_REVISION, revisions:revisions.results, staleDocuments:revisions.results.filter(r=>r.parser_revision<PARSER_REVISION).reduce((n,r)=>n+r.total,0), availableSources: SOURCES.length });
    }
    if (pathname === '/api/docs/ingestion') {
      const {results: lanes} = await db.prepare('SELECT dialect,COUNT(*) AS discovered,SUM(checked_at IS NULL) AS pending FROM docs_frontier GROUP BY dialect').bind().all();
      const {results: attempts} = await db.prepare('SELECT * FROM docs_attempts ORDER BY finished_at DESC LIMIT 50').bind().all();
      return json({lanes,attempts});
    }
    if (pathname === '/api/docs/references') {
      const query = (url.searchParams.get('q') || '').slice(0,120).trim();
      const dialect = url.searchParams.get('dialect') || 'all';
      const kind = url.searchParams.get('kind') || 'all';
      if (!['all','zsh','bash','posix'].includes(dialect) || !['all','flag','widget','keymap','modifier','parameter','definition'].includes(kind)) return json({error:'Filtro inválido'},400);
      const expr = safeFtsQuery(query);
      const conditions: string[] = [];
      const params: unknown[] = [];
      if (query) { conditions.push(expr ? '(r.terms_json LIKE ? OR r.id IN (SELECT id FROM docs_reference_search WHERE docs_reference_search MATCH ?))' : 'r.terms_json LIKE ?'); params.push('%'+query+'%'); if (expr) params.push(expr); }
      if (dialect !== 'all') { conditions.push('d.dialect = ?'); params.push(dialect); }
      if (kind !== 'all') { conditions.push('r.kind = ?'); params.push(kind); }
      const limit = Math.max(1,Math.min(50,Math.floor(Number(url.searchParams.get('limit')) || 30)));
      const { results } = await db.prepare(`SELECT r.*,d.dialect,d.source_url,p.public_id FROM docs_references r JOIN docs_documents d ON d.id=r.document_id JOIN docs_public_paths p ON p.document_id=d.id ${conditions.length ? 'WHERE '+conditions.join(' AND ') : ''} ORDER BY r.terms_json,r.id LIMIT ?`).bind(...params,limit).all<{terms_json:string;id:string}>();
      return json({results:results.map(({terms_json,...row})=>({...row,terms:JSON.parse(terms_json)})),query,total:results.length});
    }
    if (pathname === '/api/docs/tree') {
      const { results } = await db.prepare('SELECT d.id,p.public_id,d.dialect,d.title,d.summary,d.source_url,d.source_version,d.checked_at FROM docs_documents d JOIN docs_public_paths p ON p.document_id=d.id ORDER BY d.dialect,d.title,d.id').bind().all<ListedDoc>();
      return json({ groups: ['zsh', 'bash', 'posix'].map(dialect => ({ dialect, documents: results.filter(doc => doc.dialect === dialect) })) });
    }
    if (pathname === '/api/docs/search' || pathname === '/api/docs/suggest') {
      const query = (url.searchParams.get('q') || '').slice(0, 120);
      const dialect = url.searchParams.get('dialect') || 'all';
      if (!['all', 'zsh', 'bash', 'posix'].includes(dialect)) return json({ error: 'Dialeto inválido' }, 400);
      const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 30));
      const expr = safeFtsQuery(query);
      const params: unknown[] = [];
      const conditions: string[] = [];
      if (expr) { conditions.push('docs_search MATCH ?'); params.push(expr); }
      if (dialect !== 'all') { conditions.push('d.dialect = ?'); params.push(dialect); }
      const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
      const score = expr ? 'bm25(docs_search)' : '0';
      const sql = `SELECT d.id,p.public_id,d.dialect,d.title,d.summary,d.source_url,d.source_version,d.checked_at, ${score} AS rank
        FROM docs_documents d JOIN docs_public_paths p ON p.document_id=d.id ${expr ? 'JOIN docs_search ON docs_search.id = d.id' : ''} ${where}
        ORDER BY rank, d.title LIMIT ?`;
      const { results } = await db.prepare(sql).bind(...params, pathname.endsWith('suggest') ? Math.min(limit, 8) : limit).all<ListedDoc>();
      return json({ results: results.map(r => ({ ...r, dialects: [r.dialect], category: r.dialect.toUpperCase(),
        sources: [{ label: 'Documentação original', url: r.source_url, kind: 'official' }] })), query, total: results.length });
    }
    if (pathname.startsWith('/api/docs/document/')) {
      let id: string;
      try { id = decodeURIComponent(pathname.slice('/api/docs/document/'.length)); } catch { return json({ error: 'Identificador inválido' }, 400); }
      if (!docIdPattern.test(id)) return json({ error: 'Identificador inválido' }, 400);
      const doc = await db.prepare("SELECT d.*,p.public_id FROM docs_documents d JOIN docs_public_paths p ON p.document_id=d.id WHERE d.id=? OR p.public_id=? ORDER BY d.id=? DESC LIMIT 1").bind(id,id,id).first<{
        id: string; public_id: string; dialect: string; title: string; summary: string; body: string; sections_json: string;
        example: string; source_url: string; source_version: string; checked_at: string;
      }>();
      if (!doc) return json({ error: 'Documento não encontrado' }, 404);
      return json({ ...doc, sections: JSON.parse(doc.sections_json) as ParsedSection[], dialects: [doc.dialect],
        sources: [{ label: 'Documentação original', url: doc.source_url, kind: 'official' }] });
    }
    return json({ error: 'Rota de documentação não encontrada' }, 404);
  } catch (error) {
    console.error('Docs API failure', error);
    return json({ error: 'Erro na API de documentação. Verifique migrações D1 e logs do Worker.' }, 503);
  }
}
