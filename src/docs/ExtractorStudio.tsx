import { useEffect, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { oneDark } from '@codemirror/theme-one-dark';
import { Link } from 'react-router';
import './extractor-studio.css';
import { extractorSources } from './extractor-sources';
import { HighlightedSnippet } from './HighlightedSnippet';
import { DefinitionCatalog } from './DefinitionCatalog';
import { IngestionDashboard } from './IngestionDashboard';

type Result = { references?: import('../../worker/docs/reference').ReferenceEntry[]; raw: string; document: { title: string; example: string; sections: { heading: string; anchor?: string; level?: number; body: string; blocks?: { kind: string; text: string; cells?: string[]; marks?: { kind: string; text: string; href?: string }[]; definitionRole?: string }[] }[] }; links: string[]; stats: { bytes: number; durationMs: number; sections: number; links: number } };
function InlineText({ text, marks = [] }: { text: string; marks?: { kind: string; text: string; href?: string }[] }) {
  const nodes = [];
  let cursor = 0;
  for (const mark of marks) {
    if (!mark.text) continue;
    const start = text.indexOf(mark.text, cursor);
    if (start < 0) continue;
    nodes.push(text.slice(cursor, start));
    const key = start + ':' + mark.kind;
    nodes.push(mark.kind === 'code' ? <code key={key}>{mark.text}</code> : mark.kind === 'strong' ? <strong key={key}>{mark.text}</strong> : mark.kind === 'var' ? <var key={key}>{mark.text}</var> : mark.kind === 'link' && mark.href && /^https?:\/\//i.test(mark.href) ? <a key={key} href={mark.href} target="_blank" rel="noreferrer">{mark.text}</a> : <em key={key}>{mark.text}</em>);
    cursor = start + mark.text.length;
  }
  nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}
function CodeViewer({ value }: { value: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({ parent: host.current, state: EditorState.create({ doc: value, extensions: [basicSetup, oneDark, EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.lineWrapping] }) });
    return () => view.destroy();
  }, [value]);
  return <div className="extractor-code" ref={host}/>;
}
export function ExtractorStudio() {
  const [url, setUrl] = useState('https://www.gnu.org/software/bash/manual/html_node/Arrays.html');
  const [discovered, setDiscovered] = useState<string[]>([]);
  const [tab, setTab] = useState('preview');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('');
  async function extract(index = false) {
    setBusy(true); setError(''); setNotice('');
    if (!index) setResult(null);
    try {
      const response = await fetch('/api/docs/' + (index ? 'index' : 'extract') + '?' + new URLSearchParams({ url }), index ? { method: 'POST', headers: { Authorization: 'Bearer ' + token } } : {});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Falha na API');
      if (index) { setNotice(JSON.stringify(data)); setToken(''); }
      else { setResult(data as Result); setDiscovered(previous => [...new Set([...previous, ...(data.links as string[])])].slice(0, 500)); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Erro inesperado'); }
    finally { setBusy(false); }
  }
  async function refreshStatus() {
    try { const response = await fetch('/api/docs/status'); setStatus(JSON.stringify(await response.json(), null, 2)); }
    catch { setStatus('Status indisponível'); }
  }
  return <section className="extractor-studio">
    <Link to="/docs">← Documentação</Link>
    <h1>Extractor Studio</h1><p>Inspecione a extração real antes de indexar.</p>
    <details><summary>Central de ingestão</summary><IngestionDashboard/></details>
    <form onSubmit={event => { event.preventDefault(); void extract(); }}>
      <label htmlFor="source-preset">Escolher documentação</label>
      <select id="source-preset" disabled={busy} value={extractorSources.some(group => group.items.some(item => item.url === url)) || discovered.includes(url) ? url : ''} onChange={event => { setUrl(event.target.value); setResult(null); setError(''); setNotice(''); setTab('preview'); }}>
        <option value="">URL personalizada</option>
        {extractorSources.map(group => <optgroup key={group.label} label={group.label}>{group.items.map(item => <option key={item.url} value={item.url}>{item.label}</option>)}</optgroup>)}
        {discovered.length > 0 && <optgroup label="Descobertas nesta sessão">{discovered.filter(link => !extractorSources.some(group => group.items.some(item => item.url === link))).map(link => <option key={link} value={link}>{new URL(link).pathname.split('/').pop()?.replace(/\.html?$/, '')}</option>)}</optgroup>}
      </select>
      <label htmlFor="source-url">URL do manual oficial</label>
      <input id="source-url" type="url" required value={url} onChange={event => { setUrl(event.target.value); setResult(null); setError(''); setNotice(''); }} disabled={busy}/>
      <button disabled={busy}>{busy ? 'Processando…' : 'Extrair documento'}</button>
    </form>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {result && <>
      <div className="extractor-stats">{Object.entries(result.stats).map(([key,value]) => <div key={key}><small>{key}</small><strong>{value.toLocaleString('pt-BR')}</strong></div>)}</div>
      <nav aria-label="Painéis">{['preview','reference','html','json','sections','examples','links'].map((name,i) => <button key={name} aria-pressed={tab===name} onClick={() => setTab(name)}>{['Leitura','Referência','HTML','JSON','Seções','Exemplos','Links'][i]}</button>)}</nav>
      {tab==='reference' && <DefinitionCatalog entries={result.references ?? []}/>}
      {tab==='html' && <CodeViewer value={result.raw}/>}
      {tab==='json' && <CodeViewer value={JSON.stringify(result.document,null,2)}/>}
      {tab==='sections' && <ul>{result.document.sections.map((section,i) => <li key={i} style={{paddingLeft: Math.max(0,(section.level || 1)-1)*12}}>{section.heading} <small>{section.anchor}</small></li>)}</ul>}
      {tab==='examples' && <CodeViewer value={result.document.sections.flatMap(s => s.blocks || []).filter(b => b.kind==='code').map(b=>b.text).join('\n\n') || result.document.example || 'Nenhum exemplo detectado'}/>}
      {tab==='links' && <ul>{result.links.map(link => <li key={link}><button onClick={() => { setUrl(link); setResult(null); }}>{link}</button></li>)}</ul>}
      {tab==='preview' && <article><h2>{result.document.title}</h2><details className="extractor-outline"><summary>Sumário · {result.document.sections.length} seções</summary>{result.document.sections.map((section,i)=><button key={i} onClick={()=>document.getElementById('extractor-section-'+i)?.scrollIntoView({block:'start'})}>{section.heading}</button>)}</details>{result.document.sections.map((section,i) => <section key={i} id={'extractor-section-'+i}>{section.heading !== result.document.title && <h3>{section.heading}</h3>}{section.blocks?.length ? section.blocks.map((block,j) => block.kind==='code' ? <div className="extractor-snippet" key={j}><div><small>{url.endsWith('/awk.html') ? 'AWK · trecho' : url.endsWith('/sed.html') ? 'sed · trecho' : 'Shell · trecho'}</small><button onClick={() => void navigator.clipboard.writeText(block.text)}>Copiar</button></div><HighlightedSnippet text={block.text} source={url}/></div> : block.kind === 'table-row' ? <div className="extractor-table-row" key={j}>{(block.cells || [block.text]).map((cell,k)=><span key={k}>{cell}</span>)}</div> : <p key={j} className={block.definitionRole ? 'extractor-definition-' + block.definitionRole : block.kind === 'list-item' ? 'extractor-list-item' : undefined}><InlineText text={block.text} marks={block.marks}/></p>) : <p>{section.body}</p>}</section>)}</article>}
      <label htmlFor="index-token">Token de sincronização (não armazenado)</label><input id="index-token" type="password" value={token} onChange={event=>setToken(event.target.value)} autoComplete="off"/>
      <button disabled={busy || !token} onClick={()=>void extract(true)}>Indexar fonte</button>
    </>}
    <button onClick={()=>void refreshStatus()}>Consultar status do índice</button>{status && <pre>{status}</pre>}
  </section>;
}
