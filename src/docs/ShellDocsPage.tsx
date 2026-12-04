import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '../components/ui/dialog';
import { DocumentReader } from './DocumentReader';
import { sectionAnchors } from '../../worker/docs/anchors';
import type { ParsedSection } from '../../worker/docs/normalize';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
const docPath=(id:string)=>'/docs/'+id.split('/').map(encodeURIComponent).join('/');
import { BookOpen, ExternalLink, Play, Search } from 'lucide-react';
import './shell-docs.css';

type ShellDialect = 'zsh' | 'bash' | 'posix';
type Source = { label: string; url: string; kind: 'official' | 'community' };
type Summary = { id: string; title: string; summary: string; category: string; dialects: ShellDialect[]; sources: Source[] };
type Detail = Summary & { body: string; sections: ParsedSection[]; example: string; source_version: string };
type Props = { onInsert(example: string): void };
const DIALECTS: readonly ShellDialect[] = ['zsh', 'bash', 'posix'];

export function ShellDocsPage({ onInsert }: Props) {
  const [params,setParams]=useSearchParams();
  const {pathname,hash}=useLocation();
  const navigate=useNavigate();
  const query=params.get('q') ?? '';
  const setQuery=(value:string)=>setParams(p=>{const next=new URLSearchParams(p);if(value)next.set('q',value);else next.delete('q');return next;},{replace:true});
  const [searchOpen,setSearchOpen] = useState(false);
  const [navOpen,setNavOpen] = useState(false);
  useEffect(() => { const handler = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(open => !open); } }; window.addEventListener('keydown',handler); return () => window.removeEventListener('keydown',handler); }, []);
  const dialect=DIALECTS.find(value=>value===params.get('dialect')) ?? 'all';
  const setDialect=(value:ShellDialect|'all')=>setParams(p=>{const next=new URLSearchParams(p);next.set('dialect',value);return next;});
  const [results, setResults] = useState<Summary[]>([]);
  const selectedId=pathname.startsWith('/docs/') ? pathname.slice(6).replace(/\/$/,'').split('/').map(part=>{try{return decodeURIComponent(part);}catch{return part;}}).join('/') : null;
  const setSelectedId=(id:string)=>navigate({pathname:docPath(id),search:params.toString()});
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

  const selected = results.find(doc => doc.id === selectedId) ?? (!selectedId ? results[0] : undefined);
  const documentId=selectedId ?? selected?.id;
  useEffect(() => {
    if (!documentId) { setDetail(null); return; }
    const controller = new AbortController();
    setDetail(null);
    fetch('/api/docs/document/' + documentId.split('/').map(encodeURIComponent).join('/'), { signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Documento indisponível'); return response.json() as Promise<Detail>; })
      .then(doc => { if (!controller.signal.aborted) setDetail(doc); })
      .catch(() => { if (!controller.signal.aborted) setDetail(null); });
    return () => controller.abort();
  }, [documentId]);
  useEffect(()=>{if(detail && hash) document.getElementById(hash.slice(1))?.scrollIntoView();},[detail,hash]);
  useEffect(()=>{
    const title=detail && selectedId===detail.id ? detail.title.replace(/^\d+(?:\.\d+)*\s+/,'')+' | Shell Docs' : 'Shell Docs';
    const description=detail && selectedId===detail.id ? detail.summary.replace(/\s+/g,' ').slice(0,160) : 'Official Zsh, Bash and POSIX shell documentation.';
    const canonical='https://shell.migos.club'+(selectedId?docPath(selectedId):'/docs');
    document.title=title;
    for(const [attribute,key,value] of [['name','description',description],['property','og:title',title],['property','og:description',description],['property','og:url',canonical],['property','og:type',selectedId?'article':'website']]){
      let element=document.head.querySelector<HTMLMetaElement>('meta['+attribute+'="'+key+'"]');
      if(!element){element=document.createElement('meta');element.setAttribute(attribute,key);document.head.append(element);}
      element.content=value;
    }
    const link=document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if(link)link.href=canonical;
  },[detail,selectedId]);
  return (
    <section className="shell-docs">
      <header className="shell-docs__heading">
        <div className="docs-brand"><BookOpen size={22}/><h1>Shell <strong>Docs</strong></h1></div><Link to="/docs/extractor">Studio</Link><Link to="/">Playground</Link>
      </header>
      <div className="shell-docs__toolbar">
        <button className="docs-search-trigger" onClick={()=>setSearchOpen(true)}><Search size={17}/> Buscar documentação <kbd>⌘ K</kbd></button>
        <button className="docs-nav-toggle" onClick={()=>setNavOpen(v=>!v)} aria-expanded={navOpen}>Navegar</button>
        <Dialog open={searchOpen} onOpenChange={setSearchOpen}><DialogContent className="docs-search-dialog"><DialogTitle>Pesquisar documentação</DialogTitle><DialogDescription>Busca nos manuais oficiais</DialogDescription><label className="shell-docs__search"><Search size={18}/><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Arrays, expansion, grep…" onKeyDown={e=>{if(e.key==='Enter' && results[0]) {setSelectedId(results[0].id);setSearchOpen(false);}}}/></label><div className="docs-search-results" aria-live="polite">{loading?'Buscando…':error ?? results.map(doc=><button key={doc.id} onClick={()=>{setSelectedId(doc.id);setSearchOpen(false);setNavOpen(false);}}><strong>{doc.title}</strong><small>{doc.dialects.join(' · ')}</small><span>{doc.summary}</span></button>)}</div><DialogClose>Fechar</DialogClose></DialogContent></Dialog>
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
        <nav className={'shell-docs__results '+(navOpen?'docs-nav-open':'')} aria-label="Resultados da documentação">
          <p aria-live="polite">{loading ? 'Consultando a API…' : error ? error : results.length + ' tópico(s) encontrados'}</p>
          {results.map(doc => (
            <Link to={{pathname:docPath(doc.id),search:params.toString()}} key={doc.id} aria-current={selected?.id === doc.id ? 'page' : undefined}
              className={selected?.id === doc.id ? 'is-active' : ''} onClick={() => setNavOpen(false)}>
              <BookOpen size={16} aria-hidden="true"/>
              <span><strong>{doc.title}</strong><small>{doc.category} · {doc.dialects.join(', ')}</small></span>
            </Link>
          ))}
          {!loading && !error && results.length === 0 && <div className="shell-docs__empty">Nenhum documento indexado para esta busca.</div>}
        </nav>
        <article className="shell-docs__detail">
          {detail && documentId === detail.id ? <>
            <span className="eyebrow">{detail.dialects.join(' / ').toUpperCase()} · {detail.source_version}</span>
            <nav aria-label="Breadcrumb" className="docs-breadcrumb"><Link to="/docs">Docs</Link> / <Link to={'/docs?dialect='+detail.dialects[0]}>{detail.dialects[0]?.toUpperCase()}</Link> / <span aria-current="page">{detail.title}</span></nav>
            <h2>{detail.title}</h2>
            <details className="docs-outline"><summary>Nesta página · {detail.sections.length} seções</summary><nav>{detail.sections.map((section,index)=><a key={index} href={'#'+sectionAnchors(detail.sections)[index]} style={{paddingInlineStart: Math.min(3,Math.max(0,(section.level ?? 2)-2))*12}}>{section.heading}</a>)}</nav></details>
            <DocumentReader sections={detail.sections} source={detail.sources[0]?.url ?? ''}/>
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
          </> : <div className="shell-docs__empty">{error || (documentId ? 'Carregando documento…' : 'Selecione um tópico para começar.')}</div>}
        </article>
      </div>
    </section>
  );
}
