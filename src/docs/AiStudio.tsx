import { useEffect,useState } from 'react';
import { Link,useSearchParams } from 'react-router';
import { Sparkles, RefreshCw } from 'lucide-react';
import type { Lesson } from '../../worker/docs/enrichment';
import './ai-learning.css';
import './ai-studio.css';
type Topic={id:string;title:string;dialect:string};
type Section={heading:string;anchor?:string;body:string};
export function AiStudio(){
 const [params,setParams]=useSearchParams();
 const id=params.get('id')||'';
 const [topics,setTopics]=useState<Topic[]>([]);
 const [detail,setDetail]=useState<{id:string;sections:Section[];lessons:Lesson[];model:string}|null>(null);
 const [token,setToken]=useState('');
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const [revision,refresh]=useState(0);
 useEffect(()=>{const c=new AbortController();fetch('/api/docs/tree',{signal:c.signal}).then(r=>{if(!r.ok)throw Error('Índice indisponível');return r.json() as Promise<{groups:{dialect:string;documents:Topic[]}[]}>;}).then(r=>setTopics(r.groups.flatMap(g=>g.documents.map(d=>({...d,dialect:g.dialect}))))).catch(e=>{if(!c.signal.aborted)setError(String(e));});return()=>c.abort();},[]);
 useEffect(()=>{if(!id)return;const c=new AbortController();setError('');Promise.all([fetch('/api/docs/document/'+id.split('/').map(encodeURIComponent).join('/'),{signal:c.signal}),fetch('/api/docs/lessons?'+new URLSearchParams({id}),{signal:c.signal})]).then(async ([d,l])=>{if(!d.ok)throw Error('Documento indisponível');if(!l.ok)throw Error('API de aulas indisponível: '+l.status);const doc=await d.json() as {sections:Section[]};const lessons=await l.json() as {lessons:Lesson[];model:string};if(!c.signal.aborted)setDetail({id,sections:doc.sections,...lessons});}).catch(e=>{if(!c.signal.aborted)setError(String(e));});return()=>c.abort();},[id,revision]);
 const current=detail?.id===id?detail:null;
 const sections=current?.sections.filter(s=>s.anchor&&s.body.trim())||[];
 async function generate(anchor:string){
 if(busy||!token.trim())return;
 setBusy(anchor);setError('');
 try{const r=await fetch('/api/docs/lessons?'+new URLSearchParams({id,anchor}),{method:'POST',headers:{Authorization:'Bearer '+token.trim()}});if(!r.ok)throw Error('Geração falhou: HTTP '+r.status);refresh(n=>n+1);}catch(e){setError(String(e));}finally{setBusy('');}
 }
 return <main className="ai-studio"><nav><Link to="/docs">Shell Docs</Link><Link to="/docs/extractor">Extractor Studio</Link></nav><header className="docs-ai-panel"><div className="docs-ai-kicker"><Sparkles size={16}/> Shell Intelligence</div><h1>AI Studio</h1><p>Gere e inspecione aulas por seção, com a fonte oficial ao lado.</p></header>
 <div className="ai-studio-controls"><label>Manual<select value={id} disabled={!!busy} onChange={e=>setParams({id:e.target.value})}><option value="">Selecione um documento</option>{topics.map(t=><option key={t.id} value={t.id}>{t.dialect.toUpperCase()} · {t.title}</option>)}</select></label><label>Token administrativo<input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)} placeholder="DOCS_SYNC_TOKEN"/></label><button type="button" disabled={!!busy||!id} onClick={()=>refresh(n=>n+1)}><RefreshCw size={16}/> Atualizar</button></div>
 {error&&<p role="alert">{error}</p>}{id&&!current&&!error&&<p role="status">Carregando seções…</p>}
 {current&&<><div className="ai-studio-metrics"><div><strong>{sections.length}</strong>Seções</div><div><strong>{current.lessons.length}</strong>Geradas</div><div><strong>{sections.filter(s=>!current.lessons.some(l=>l.sourceAnchor===s.anchor)).length}</strong>Pendentes</div></div><p className="ai-studio-model">{current.model}</p>{sections.map(s=>{const lesson=current.lessons.find(l=>l.sourceAnchor===s.anchor);return <section className="ai-studio-section" key={s.anchor}><div className="ai-studio-section-head"><h2>{s.heading}</h2><span>{lesson?'Gerada':s.body.length>18000?'Excede limite':'Pendente'}</span><button disabled={!!busy||!token.trim()||!!lesson||s.body.length>18000} onClick={()=>void generate(s.anchor!)}>{busy===s.anchor?'Gerando…':'Gerar aula'}</button></div><details><summary>Fonte oficial</summary><pre>{s.body}</pre></details>{lesson&&<details><summary>Resultado didático</summary><p>{lesson.overview}</p>{lesson.examples.map((e,i)=><div key={i}><h3>{e.title}</h3><pre>{e.code}</pre><p>{e.explanation}</p><small>Saída esperada, não validada</small><pre>{e.expectedOutput}</pre></div>)}<ul>{lesson.pitfalls.map((p,i)=><li key={i}>{p}</li>)}</ul></details>}</section>;})}</>}
 <p className="ai-studio-model">O token permanece apenas na memória desta página. A geração pode consumir créditos de IA.</p></main>;
}
