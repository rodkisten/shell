import { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Play, Search } from 'lucide-react';
import { DOC_DIALECTS, SHELL_DOCS, type ShellDialect } from './catalog';
import { searchDocs } from './search';
import './shell-docs.css';

type Props = { onInsert(example: string): void };

export function ShellDocsPage({ onInsert }: Props) {
  const [query, setQuery] = useState('');
  const [dialect, setDialect] = useState<ShellDialect | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const results = useMemo(() => searchDocs(SHELL_DOCS, query, dialect), [query, dialect]);
  const selected = results.find((doc) => doc.id === selectedId) ?? results[0];

  return (
    <section className="shell-docs">
      <header className="shell-docs__heading">
        <span className="eyebrow">SHELL DOCS / REFERÊNCIA INTERATIVA</span>
        <h1>Conheça o shell por dentro.</h1>
        <p>Explore comandos e conceitos de Zsh, Bash e POSIX. Exemplos vão direto para o editor isolado.</p>
      </header>
      <div className="shell-docs__toolbar">
        <label className="shell-docs__search">
          <Search size={17} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar expansão, arrays, grep…" aria-label="Pesquisar documentação"
            autoComplete="off" />
        </label>
        <div className="shell-docs__filters" aria-label="Filtrar shell">
          {(['all', ...DOC_DIALECTS] as const).map((value) => (
            <button key={value} type="button" className={dialect === value ? 'is-active' : ''}
              aria-pressed={dialect === value} onClick={() => setDialect(value)}>
              {value === 'all' ? 'Todos' : value.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div className="shell-docs__layout">
        <nav className="shell-docs__results" aria-label="Resultados da documentação">
          <p>{results.length} tópico(s) encontrados</p>
          {results.map((doc) => (
            <button type="button" key={doc.id}
              aria-current={selected?.id === doc.id ? 'page' : undefined}
              className={selected?.id === doc.id ? 'is-active' : ''}
              onClick={() => setSelectedId(doc.id)}>
              <BookOpen size={16} aria-hidden="true" />
              <span><strong>{doc.title}</strong><small>{doc.category} · {doc.dialects.join(', ')}</small></span>
            </button>
          ))}
          {results.length === 0 && <div className="shell-docs__empty">Nenhum resultado. Tente outro termo ou shell.</div>}
        </nav>
        <article className="shell-docs__detail">
          {selected ? <>
            <span className="eyebrow">{selected.category} · {selected.dialects.join(' / ').toUpperCase()}</span>
            <h2>{selected.title}</h2>
            <p>{selected.summary}</p>
            <h3>Experimente no playground</h3>
            <pre><code>{selected.example}</code></pre>
            <button className="shell-docs__try" onClick={() => onInsert(selected.example)} type="button">
              <Play size={15} /> Abrir exemplo no editor
            </button>
            <h3>Referências e atribuição</h3>
            <div className="shell-docs__sources">
              {selected.sources.map((source) => (
                <a href={source.url} key={source.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={14} /> {source.label}
                  <small>{source.kind === 'official' ? 'Fonte oficial' : 'Fonte complementar'}</small>
                </a>
              ))}
            </div>
            <p className="shell-docs__disclaimer">Exemplos catalogados não garantem compatibilidade POSIX nem execução idêntica entre plataformas. Consulte a documentação da versão instalada.</p>
          </> : <div className="shell-docs__empty">Selecione um tópico para começar.</div>}
        </article>
      </div>
    </section>
  );
}
