import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '../components/ui/dialog';
import { DocumentReader } from './DocumentReader';
import { AiLearningPanel } from './AiLearningPanel';
import { ReadingOutline, ReadingNeighbors } from './ReadingNavigation';
import { TopicGroups } from './DocsNavigation';
import type { ParsedSection } from '../../worker/docs/normalize';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { sectionAnchors } from '../../worker/docs/anchors';
import { docPath, docMetadata } from '../../worker/docs/paths';
import { BookOpen, ExternalLink, Play, Search } from 'lucide-react';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './shell-docs.css';
import './reading-preferences.css';
import { ReadingPreferences } from './ReadingPreferences';
import { readCachedDocument, saveCachedDocument } from './document-cache';

type ShellDialect = 'zsh' | 'bash' | 'posix';
type Source = { label: string; url: string; kind: 'official' | 'community' };
type Summary = { id: string; public_id: string; source_url: string; title: string; summary: string; category: string; dialects: ShellDialect[]; sources: Source[] };
type Detail = Summary & { body: string; sections: ParsedSection[]; example: string; source_version: string };
type Props = { onInsert(example: string): void };
const documentCache = new Map<string, Detail>();
const cacheTimes = new Map<string, number>();
function cachedDocument(id:string){
  if(Date.now()-(cacheTimes.get(id)??0)>=300000){documentCache.delete(id);cacheTimes.delete(id);return undefined;}
  return documentCache.get(id);
}
const pendingDocuments = new Map<string, Promise<Detail>>();
function loadDocument(id:string):Promise<Detail>{
  const cached=cachedDocument(id);
  if(cached)return Promise.resolve(cached);
  const pending=pendingDocuments.get(id);
  if(pending)return pending;
  const request=readCachedDocument<Detail>(id).then(async stored=>{
    if(stored)return stored;
    const response=await fetch('/api/docs/document/'+id.split('/').map(encodeURIComponent).join('/'));
    if(!response.ok)throw new Error('Documento indisponível');
    const doc=await response.json() as Detail;
    void saveCachedDocument([doc.id,doc.public_id],doc);
    return doc;
  }).then(doc=>{
    documentCache.set(doc.id,doc);documentCache.set(doc.public_id,doc);
    cacheTimes.set(doc.id,Date.now());cacheTimes.set(doc.public_id,Date.now());
    while(documentCache.size>80){const oldest=documentCache.keys().next().value;if(oldest===undefined)break;documentCache.delete(oldest);cacheTimes.delete(oldest);}
    return doc;
  }).finally(()=>pendingDocuments.delete(id));
  pendingDocuments.set(id,request);return request;
}
function ArticleSkeleton(){return <div className="docs-skeleton" role="status" aria-label="Carregando documento"><i/><i/><i/>{Array.from({length:3},(_,i)=><div key={i}><b/><span/><span/><span/></div>)}</div>;}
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
  const setSelectedId=(id:string)=>navigate(docPath(id));
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tree, setTree] = useState<Summary[]>([]);
  const [treeError, setTreeError] = useState(false);
  const [documentError, setDocumentError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/docs/tree', {signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error('Navigation unavailable');
      return response.json() as Promise<{groups:{dialect:ShellDialect;documents:Summary[]}[]}>;
    }).then(({groups})=>{
      if (!controller.signal.aborted) setTree(groups.flatMap(group=>group.documents.map(doc=>({...doc,dialects:[group.dialect],category:group.dialect.toUpperCase()}))));
    }).catch(()=>{if(!controller.signal.aborted)setTreeError(true);});
    return ()=>controller.abort();
  }, []);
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

  const navigation = query ? results : tree.filter(doc=>dialect==='all'||doc.dialects.includes(dialect));
  const documentId=selectedId;
  const currentDetail=detail && (detail.id===documentId || detail.public_id===documentId) ? detail : documentId ? cachedDocument(documentId) ?? null : null;
  useEffect(() => {
    if (!documentId) { setDetail(null); return; }
    const controller = new AbortController();
    setDetail(cachedDocument(documentId) ?? null);
    setDocumentError(false);
    loadDocument(documentId)
      .then(doc => { if (!controller.signal.aborted) setDetail(doc); })
      .catch(() => { if (!controller.signal.aborted) { setDetail(null); setDocumentError(true); } });
    return () => controller.abort();
  }, [documentId]);
  useEffect(()=>{
    if(!currentDetail)return;
    const topics=tree.filter(topic=>topic.dialects.includes(currentDetail.dialects[0]));
    const index=topics.findIndex(topic=>topic.public_id===currentDetail.public_id);
    if(index<0)return;
    for(const topic of [topics[index-1],topics[index+1]])if(topic)void loadDocument(topic.public_id).catch(()=>{});
  },[currentDetail,tree]);
  useEffect(()=>{if(currentDetail && !hash)window.scrollTo(0,0);},[currentDetail,hash]);
  useEffect(()=>{if(currentDetail && hash) { try { const fragment=decodeURIComponent(hash.slice(1));const index=currentDetail.sections.findIndex(s=>s.anchor===fragment);const id=index>=0?sectionAnchors(currentDetail.sections)[index]:fragment;requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'})); } catch { /* Invalid fragment. */ } }},[currentDetail,hash]);
  useEffect(()=>{
    if (currentDetail && selectedId!==currentDetail.public_id) {
      navigate({pathname:docPath(currentDetail.public_id),search:params.toString(),hash},{replace:true});
    }
  },[currentDetail,selectedId,navigate,params,hash]);
  useEffect(()=>{
    if (selectedId && !currentDetail) return;
    const {title,description,canonical,structured}=docMetadata(currentDetail);
    document.title=title;
    const entries = [['name','description',description],['property','og:title',title],['property','og:description',description],['property','og:url',canonical],['property','og:type',currentDetail?'article':'website'],['name','twitter:card','summary'],['name','twitter:title',title],['name','twitter:description',description]];
    for(const [attribute,key,value] of entries){
      let element=document.head.querySelector<HTMLMetaElement>('meta['+attribute+'="'+key+'"]');
      if(!element){element=document.createElement('meta');element.setAttribute(attribute,key);document.head.append(element);}
      element.content=value;
    }
    let link=document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if(!link){link=document.createElement('link');link.rel='canonical';document.head.append(link);}
    link.href=canonical;
    document.getElementById('docs-jsonld')?.remove();
    if(structured){const script=document.createElement('script');script.id='docs-jsonld';script.type='application/ld+json';script.textContent=JSON.stringify(structured);document.head.append(script);}
  },[currentDetail,selectedId]);
  return (
    <section className="shell-docs">
      <a className="docs-skip-link" href="#docs-main">Pular para o conteúdo</a>
      <header className="shell-docs__heading">
        <Link to="/docs" className="docs-brand"><BookOpen size={22}/><span>Shell <strong>Docs</strong></span></Link><Link to="/docs/extractor">Studio</Link><Link to="/docs/studio/ai">AI Studio</Link><Link to="/">Playground</Link><ReadingPreferences/>
      </header>
      <div className="shell-docs__toolbar">
        <button className="docs-search-trigger" onClick={()=>setSearchOpen(true)}><Search size={17}/> Buscar documentação <kbd>⌘ K</kbd></button>
        <button className="docs-nav-toggle" onClick={()=>setNavOpen(v=>!v)} aria-expanded={navOpen}>Navegar</button>
        <Dialog open={searchOpen} onOpenChange={setSearchOpen}><DialogContent className="docs-search-dialog"><DialogTitle>Pesquisar documentação</DialogTitle><DialogDescription>Busca nos manuais oficiais</DialogDescription><label className="shell-docs__search"><Search size={18}/><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Arrays, expansion, grep…" onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();document.querySelector<HTMLAnchorElement>('.docs-search-results a')?.focus();}else if(e.key==='Enter' && results[0] && !loading){setSelectedId(results[0].public_id);setSearchOpen(false);}}}/></label><div className="docs-search-results" aria-live="polite">{loading?'Buscando…':error ?? results.map(doc=><Link key={doc.id} to={docPath(doc.public_id)} onClick={()=>{setSearchOpen(false);setNavOpen(false);}} onKeyDown={event=>{if(event.key==='ArrowDown' || event.key==='ArrowUp'){event.preventDefault();const next=event.key==='ArrowDown'?event.currentTarget.nextElementSibling:event.currentTarget.previousElementSibling;if(next instanceof HTMLElement)next.focus();else if(event.key==='ArrowUp')document.querySelector<HTMLInputElement>('.docs-search-dialog input')?.focus();}}}><strong>{doc.title}</strong><small>{doc.dialects.join(' · ')}</small><span>{doc.summary}</span></Link>)}</div><DialogClose>Fechar</DialogClose></DialogContent></Dialog>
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
          <p aria-live="polite">{query && loading ? 'Consultando a API…' : query && error ? error : treeError && !query ? 'Navegação indisponível' : navigation.length + ' tópico(s)'}</p>
          <TopicGroups topics={navigation} current={selectedId}/>
          {!loading && !error && navigation.length === 0 && <div className="shell-docs__empty">Nenhum documento indexado para esta busca.</div>}
        </nav>
        <Dialog open={navOpen} onOpenChange={setNavOpen}><DialogContent className="docs-mobile-sheet"><DialogTitle>Navegação</DialogTitle><DialogDescription>Manuais e capítulos</DialogDescription><TopicGroups topics={navigation} current={selectedId} onSelect={()=>setNavOpen(false)}/><DialogClose>Fechar</DialogClose></DialogContent></Dialog>
        <article id="docs-main" tabIndex={-1} className="shell-docs__detail">
          {currentDetail ? (()=>{const detail=currentDetail;return <>
            <span className="eyebrow">{detail.dialects.join(' / ').toUpperCase()} · {detail.source_version}</span>
            <nav aria-label="Breadcrumb" className="docs-breadcrumb"><Link to="/docs">Docs</Link> / <Link to={'/docs?dialect='+detail.dialects[0]}>{detail.dialects[0]?.toUpperCase()}</Link> / <span aria-current="page">{detail.title}</span></nav>
            <h1>{detail.title}</h1>
            <AiLearningPanel id={detail.id} onInsert={onInsert} source={detail.source_url} sections={detail.sections}/>
            <ReadingOutline key={detail.public_id} sections={detail.sections}/>
            <DocumentReader sections={detail.sections} source={detail.source_url || detail.sources[0]?.url || ''} topics={tree}/>
            {detail.example && /^(?:\$ |# |echo\b|printf\b|for\b|export\b|set\b|cd\b)/.test(detail.example.trim()) && <><h3>Experimente no playground</h3><pre><code>{detail.example}</code></pre>
              <button className="shell-docs__try" type="button" onClick={() => onInsert(detail.example)}>
                <Play size={15}/> Abrir exemplo no editor
              </button></>}
            <h3>Referências e atribuição</h3>
            <div className="shell-docs__sources">{detail.sources.map(source => (
              <a href={source.url} key={source.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14}/>{source.label}<small>Fonte original</small>
              </a>
            ))}</div>
            <ReadingNeighbors current={detail.public_id} topics={tree.filter(topic=>topic.dialects.includes(detail.dialects[0]))}/>
          </>;})() : documentId ? documentError ? <div className="shell-docs__empty">Documento indisponível.</div> : <ArticleSkeleton/> : <><h1>Shell Docs</h1><p>Explore os manuais oficiais de Zsh, Bash e POSIX.</p><TopicGroups topics={navigation} current={null} compact/></>}
        </article>
      </div>
    </section>
  );
}
