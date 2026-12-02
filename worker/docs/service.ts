import { normalizePlainDocument, safeFtsQuery, type ParsedDocument, type ParsedSection, type DocsFormat } from './normalize';

// Cloudflare runtime global; the project TS config does not include Workers ambient types.
declare class HTMLRewriter {
  on(selector: string, handler: {
    element(element: { tagName: string; onEndTag(callback: () => void): void }): void;
    text(chunk: { text: string }): void;
  }): HTMLRewriter;
  transform(response: Response): Response;
}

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
export type DocsEnv = { DOCS_DB?: DocsDatabase; DOCS_SYNC_TOKEN?: string };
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
function parseHtml(html: string, fallbackTitle: string): Promise<ParsedDocument> {
  const sections: ParsedSection[] = [];
  let title = fallbackTitle;
  let example = '';
  return new Promise(async (resolve, reject) => {
    try {
      let active: { heading: string; text: string; tag: string } | undefined;
      const handle = {
        element(element: { tagName: string; onEndTag(callback: () => void): void }) {
          const tag = element.tagName;
          const item = { heading: tag.startsWith('h') ? '' : (sections.at(-1)?.heading || fallbackTitle), text: '', tag };
          active = item;
          element.onEndTag(() => {
            const value = item.text.replace(/\s+/g, ' ').trim();
            if (!value) return;
            if (/^h[1-6]$/.test(tag)) {
              if (tag === 'h1') title = value;
              sections.push({ heading: value, body: '' });
            } else if (tag === 'pre') {
              if (!example) example = value.slice(0, 12000);
              if (!sections.length) sections.push({ heading: fallbackTitle, body: '' });
              sections[sections.length - 1].body += '\n' + value;
            } else {
              if (!sections.length) sections.push({ heading: fallbackTitle, body: '' });
              sections[sections.length - 1].body += '\n' + value;
            }
            if (active === item) active = undefined;
          });
        },
        text(chunk: { text: string }) {
          if (active) active.text += chunk.text;
        },
      };
      const transformed = new HTMLRewriter().on('h1, h2, h3, h4, p, pre, li', handle)
        .transform(new Response(html, { headers: { 'Content-Type': 'text/html' } }));
      await transformed.text();
      const trimmed = sections.map(s => ({ heading: s.heading, body: s.body.trim().slice(0, 30000) })).filter(s => s.body);
      const body = trimmed.map(s => s.heading + '\n' + s.body).join('\n\n').slice(0, 180000);
      resolve({ title, summary: body.slice(0, 320), body, sections: trimmed, example });
    } catch (error) { reject(error); }
  });
}
async function importSource(env: DocsEnv, entry: ManifestEntry) {
  const db = env.DOCS_DB!;
  const previous = await db.prepare('SELECT etag, hash FROM docs_documents WHERE id = ?').bind(entry.id).first<{ etag: string | null; hash: string }>();
  const headers: Record<string, string> = { Accept: 'text/html, text/markdown, text/plain', 'User-Agent': 'ShellDocsImporter/1.0' };
  if (previous?.etag) headers['If-None-Match'] = previous.etag;
  const response = await fetch(entry.url, { headers, signal: AbortSignal.timeout(10000), redirect: 'follow' });
  if (response.status === 304) {
    await db.prepare('UPDATE docs_documents SET checked_at = ? WHERE id = ?').bind(new Date().toISOString(), entry.id).run();
    return { id: entry.id, state: 'unchanged' };
  }
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (new URL(response.url).hostname !== new URL(entry.url).hostname) throw new Error('Redirect fora da origem permitida');
  const contentType = response.headers.get('content-type') || '';
  if (!/text\/(html|plain|markdown)|application\/xhtml\+xml/i.test(contentType)) throw new Error('Formato inesperado: ' + contentType);
  if (Number(response.headers.get('content-length')) > 1500000) throw new Error('Documento maior que 1.5MB');
  const raw = await response.text();
  if (raw.length > 1500000) throw new Error('Documento maior que 1.5MB');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))).map(n => n.toString(16).padStart(2, '0')).join('');
  if (hash === previous?.hash) {
    await db.prepare('UPDATE docs_documents SET checked_at = ?, etag = ? WHERE id = ?').bind(new Date().toISOString(), response.headers.get('etag'), entry.id).run();
    return { id: entry.id, state: 'unchanged' };
  }
  const format: DocsFormat = contentType.includes('html') ? 'html' : contentType.includes('markdown') ? 'markdown' : 'text';
  const parsed = format === 'html' ? await parseHtml(raw, entry.title) : normalizePlainDocument(raw, format, entry.title);
  if (!parsed.body.trim()) throw new Error('Parser não encontrou conteúdo útil');
  const checkedAt = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO docs_documents(id, dialect, title, summary, body, sections_json, example, source_url, source_format, source_version, etag, hash, checked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, summary=excluded.summary, body=excluded.body,
        sections_json=excluded.sections_json, example=excluded.example, etag=excluded.etag, hash=excluded.hash,
        checked_at=excluded.checked_at, source_format=excluded.source_format, source_version=excluded.source_version`)
      .bind(entry.id, entry.dialect, parsed.title, parsed.summary, parsed.body, JSON.stringify(parsed.sections), parsed.example,
        entry.url, format, entry.version, response.headers.get('etag'), hash, checkedAt),
    db.prepare('DELETE FROM docs_search WHERE id = ?').bind(entry.id),
    db.prepare('INSERT INTO docs_search(id,title,summary,body) VALUES (?,?,?,?)').bind(entry.id, parsed.title, parsed.summary, parsed.body),
  ]);
  return { id: entry.id, state: 'updated', sections: parsed.sections.length };
}
type ListedDoc = { id: string; dialect: string; title: string; summary: string; source_url: string; source_version: string; checked_at: string };
export async function handleDocs(request: Request, env: DocsEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;
  if (pathname === '/api/docs/sources' && method === 'GET') return json({ sources: SOURCES });
  if (pathname === '/api/docs/versions' && method === 'GET')
    return json({ versions: SOURCES.map(({ id, dialect, version }) => ({ id, dialect, version })) });
  if (!env.DOCS_DB) return unavailable();
  const db = env.DOCS_DB;
  try {
    if (pathname === '/api/docs/sync') {
      if (method !== 'POST') return json({ error: 'Use POST' }, 405);
      if (!env.DOCS_SYNC_TOKEN || request.headers.get('authorization') !== 'Bearer ' + env.DOCS_SYNC_TOKEN)
        return json({ error: 'Não autorizado' }, 401);
      const results = await Promise.all(SOURCES.map(async entry => {
        try { return await importSource(env, entry); }
        catch (error) { return { id: entry.id, state: 'failed', error: error instanceof Error ? error.message : 'Unknown error' }; }
      }));
      return json({ results, total: results.length, failed: results.filter(r => r.state === 'failed').length });
    }
    if (method !== 'GET') return json({ error: 'Método não permitido' }, 405);
    if (pathname === '/api/docs/status') {
      const row = await db.prepare('SELECT COUNT(*) AS indexed, MAX(checked_at) AS lastSync FROM docs_documents').bind().first<{ indexed: number; lastSync: string | null }>();
      return json({ ...row, availableSources: SOURCES.length });
    }
    if (pathname === '/api/docs/tree') {
      const { results } = await db.prepare('SELECT id,dialect,title,summary,source_url,source_version,checked_at FROM docs_documents ORDER BY dialect,title').bind().all<ListedDoc>();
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
      const sql = `SELECT d.id,d.dialect,d.title,d.summary,d.source_url,d.source_version,d.checked_at, ${score} AS rank
        FROM docs_documents d ${expr ? 'JOIN docs_search ON docs_search.id = d.id' : ''} ${where}
        ORDER BY rank, d.title LIMIT ?`;
      const { results } = await db.prepare(sql).bind(...params, pathname.endsWith('suggest') ? Math.min(limit, 8) : limit).all<ListedDoc>();
      return json({ results: results.map(r => ({ ...r, dialects: [r.dialect], category: r.dialect.toUpperCase(),
        sources: [{ label: 'Documentação original', url: r.source_url, kind: 'official' }] })), query, total: results.length });
    }
    if (pathname.startsWith('/api/docs/document/')) {
      const id = decodeURIComponent(pathname.slice('/api/docs/document/'.length));
      if (!/^(zsh|bash|posix)\/[a-z0-9-]{1,80}$/.test(id)) return json({ error: 'Identificador inválido' }, 400);
      const doc = await db.prepare('SELECT * FROM docs_documents WHERE id = ?').bind(id).first<{
        id: string; dialect: string; title: string; summary: string; body: string; sections_json: string;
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
