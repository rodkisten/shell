import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, ExternalLink, Play, Search } from 'lucide-react';
import './shell-docs.css';

type ShellDialect = 'zsh' | 'bash' | 'posix';
type Source = { label: string; url: string; kind: 'official' | 'community' };
type Summary = { id: string; title: string; summary: string; category: string; dialects: ShellDialect[]; sources: Source[] };
type Detail = Summary & { body: string; sections: { heading: string; body: string }[]; example: string; source_version: string };
type Props = { onInsert(example: string): void };
const DIALECTS: readonly ShellDialect[] = ['zsh', 'bash', 'posix'];

export function ShellDocsPage({ onInsert }: Props) {
  const [query, setQuery] = useState('');
  const [dialect, setDialect] = useState<ShellDialect | 'all'>('all');
  const [results, setResults] = useState<Summary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const params = new URLSearchParams({ q: query, dialect });
        const response = await fetch('/api/docs/search?' + params, { signal: controller.signal });
        const payload = await response.json() as { results?: Summary[]; error?: string };
        if (!response.ok) throw new Error(payload.error || 'Busca indisponível');
        setResults(payload.results || []);
        setError(null);
      } catch (cause) {
        if (!controller.signal.aborted) { setResults([]); setError(cause instanceof Error ? cause.message : 'Erro na pesquisa'); }
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 240);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, dialect]);

  const selected = results.find(doc => doc.id === selectedId) ?? results[0];
  useEffect(() => {
    if (!selected) { setDetail(null); return; }
    const controller = new AbortController();
    setDetail(null);
    fetch('/api/docs/document/' + selected.id.split('/').map(encodeURIComponent).join('/'), { signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Documento indisponível'); return response.json() as Promise<Detail>; })
      .then(doc => { if (!controller.signal.aborted) setDetail(doc); })
      .catch(() => { if (!controller.signal.aborted) setDetail(null); });
    return () => controller.abort();
  }, [selected?.id]);
  return (
    <section className="shell-docs">
      <header className="shell-docs__heading">
        <span className="eyebrow">SHELL DOCS / DOCUMENTAÇÃO INDEXADA NA API</span>
        <h1>Conheça o shell por dentro.</h1>
        <Link to="/docs/extractor">Abrir Extractor Studio</Link>
        <p>Busca server-side nos manuais de Zsh, Bash e POSIX, preservando referências oficiais.</p>
      </header>
      <div className="shell-docs__toolbar">
        <label className="shell-docs__search"><Search size={17} aria-hidden="true"/>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar expansão, arrays, grep…" aria-label="Pesquisar documentação" autoComplete="off"/>
        </label>
        <div className="shell-docs__filters" aria-label="Filtrar shell">
          {(['all', ...DIALECTS] as const).map(value => (
            <button key={value} type="button" className={dialect === value ? 'is-active' : ''}
              aria-pressed={dialect === value} onClick={() => setDialect(value)}>
              {value === 'all' ? 'Todos' : value.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div className="shell-docs__layout">
        <nav className="shell-docs__results" aria-label="Resultados da documentação">
          <p aria-live="polite">{loading ? 'Consultando a API…' : error ? error : results.length + ' tópico(s) encontrados'}</p>
          {results.map(doc => (
            <button type="button" key={doc.id} aria-current={selected?.id === doc.id ? 'page' : undefined}
              className={selected?.id === doc.id ? 'is-active' : ''} onClick={() => setSelectedId(doc.id)}>
              <BookOpen size={16} aria-hidden="true"/>
              <span><strong>{doc.title}</strong><small>{doc.category} · {doc.dialects.join(', ')}</small></span>
            </button>
          ))}
          {!loading && !error && results.length === 0 && <div className="shell-docs__empty">Nenhum documento indexado para esta busca.</div>}
        </nav>
        <article className="shell-docs__detail">
          {detail && selected?.id === detail.id ? <>
            <span className="eyebrow">{detail.dialects.join(' / ').toUpperCase()} · {detail.source_version}</span>
            <h2>{detail.title}</h2>
            <p>{detail.summary}</p>
            {detail.sections.map((section, index) => (
              <section key={index}><h3>{section.heading}</h3><p className="shell-docs__body">{section.body}</p></section>
            ))}
            {detail.example && <><h3>Experimente no playground</h3><pre><code>{detail.example}</code></pre>
              <button className="shell-docs__try" type="button" onClick={() => onInsert(detail.example)}>
                <Play size={15}/> Abrir exemplo no editor
              </button></>}
            <h3>Referências e atribuição</h3>
            <div className="shell-docs__sources">{detail.sources.map(source => (
              <a href={source.url} key={source.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14}/>{source.label}<small>Fonte original</small>
              </a>
            ))}</div>
          </> : <div className="shell-docs__empty">{error || (selected ? 'Carregando documento…' : 'Selecione um tópico para começar.')}</div>}
        </article>
      </div>
    </section>
  );
}
