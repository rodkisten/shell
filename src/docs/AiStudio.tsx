import { useEffect,useState } from 'react';
import { Link,useSearchParams } from 'react-router';
import { Sparkles, RefreshCw, ShieldCheck, GitCompare, Save } from 'lucide-react';
import type { Lesson } from '../../worker/docs/enrichment';
import { PromptEditor } from './PromptEditor';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './ai-learning.css';
import './ai-studio.css';
type Topic={id:string;title:string;dialect:string};
type Section={heading:string;anchor?:string;body:string};
type Version={version:number;system_prompt:string;created_at:string};
type Draft={id:string;section_anchor:string;prompt_version:number;model:string;latency_ms:number;tokens:number|null;created_at:string;published_at:string|null;lesson:Lesson};
async function api<T>(path:string,body?:unknown):Promise<T>{
 const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const isJson=response.headers.get('content-type')?.includes('application/json');
 if(!response.ok||!isJson){
 const payload=isJson?await response.json().catch(()=>null) as {error?:unknown;code?:unknown}|null:null;
 const message=typeof payload?.error==='string'?payload.error:response.status===401?'Sessão Access necessária':'Não foi possível concluir a operação';
 throw Error('HTTP '+response.status+' · '+message+(typeof payload?.code==='string'?' ('+payload.code+')':''));
 }
 return response.json() as Promise<T>;
}
function LessonPreview({lesson}:{lesson:Lesson}){
 return <><p>{lesson.overview}</p>{lesson.examples.map((e,i)=><div key={i}><h3>{e.title}</h3><pre>{e.code}</pre><p>{e.explanation}</p><small>Saída esperada (não executada)</small><pre>{e.expectedOutput}</pre></div>)}<ul>{lesson.pitfalls.map((p,i)=><li key={i}>{p}</li>)}</ul></>;
}
export function AiStudio(){
 const [params,setParams]=useSearchParams();
 const id=params.get('id')||'';
 const [topics,setTopics]=useState<Topic[]>([]);
 const [detail,setDetail]=useState<{id:string;sections:Section[];lessons:Lesson[];model:string}|null>(null);
 const [versions,setVersions]=useState<Version[]>([]);
 const [active,setActive]=useState(1);
 const [selected,setSelected]=useState(1);
 const [prompt,setPrompt]=useState('');
 const [baseline,setBaseline]=useState(1);
 const [admin,setAdmin]=useState<'checking'|'ready'|'signed-out'>('checking');
 const [drafts,setDrafts]=useState<Draft[]>([]);
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const [revision,refresh]=useState(0);
 const [compare,setCompare]=useState<Record<string,string>>({});
 const [notice,setNotice]=useState('');
 const selectedVersion=versions.find(v=>v.version===selected);
 const dirty=!!selectedVersion&&prompt!==selectedVersion.system_prompt;
 useEffect(()=>{let alive=true;api<{groups:{dialect:string;documents:Topic[]}[]}>('/api/docs/tree').then(r=>{if(alive)setTopics(r.groups.flatMap(g=>g.documents.map(d=>({...d,dialect:g.dialect}))));}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[]);
 useEffect(()=>{let alive=true;api<{active:number;versions:Version[]}>('/api/docs/admin/prompts').then(r=>{if(!alive)return;setVersions(r.versions);setActive(r.active);setSelected(r.active);setPrompt(r.versions.find(v=>v.version===r.active)?.system_prompt||'');setAdmin('ready');}).catch(()=>{if(alive)setAdmin('signed-out');});return()=>{alive=false;};},[]);
 useEffect(()=>{if(!id)return;let alive=true;Promise.all([api<{sections:Section[]}>('/api/docs/document/'+id.split('/').map(encodeURIComponent).join('/')),api<{lessons:Lesson[];model:string}>('/api/docs/lessons?'+new URLSearchParams({id}))]).then(([doc,lessons])=>{if(alive)setDetail({id,sections:doc.sections,...lessons});}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[id,revision]);
 useEffect(()=>{if(!id||admin!=='ready')return;let alive=true;api<{drafts:Draft[]}>('/api/docs/admin/drafts?'+new URLSearchParams({id})).then(r=>{if(alive)setDrafts(r.drafts);}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[id,admin,revision]);
 const current=detail?.id===id?detail:null;
 const sections=current?.sections.filter(s=>s.anchor&&s.body.trim())||[];
 function selectVersion(version:number){const v=versions.find(item=>item.version===version);if(v){setSelected(version);setPrompt(v.system_prompt);}}
 async function perform(key:string,action:()=>Promise<void>){if(busy||admin!=='ready')return;setBusy(key);setError('');setNotice('');try{await action();}catch(e){setError(String(e));}finally{setBusy('');}}
 function save(){void perform('save',async()=>{const {version}=await api<{version:Version}>('/api/docs/admin/prompts',{action:'save',prompt});setVersions(v=>[version,...v]);setSelected(version.version);setPrompt(version.system_prompt);setNotice('Versão '+version.version+' salva como rascunho.');});}
 function activate(){void perform('activate',async()=>{await api('/api/docs/admin/prompts',{action:'activate',version:selected});setActive(selected);setNotice('Prompt v'+selected+' ativo para as automações. Aulas já publicadas continuam disponíveis.');});}
 function generate(anchor:string){void perform(anchor,async()=>{const {draft}=await api<{draft:Draft}>('/api/docs/admin/preview',{id,anchor,version:selected});setDrafts(rows=>[draft,...rows]);setNotice('Prévia criada. Revise antes de publicar.');});}
 function publish(draft:Draft){void perform('publish:'+draft.id,async()=>{await api('/api/docs/admin/publish',{id:draft.id});refresh(n=>n+1);setNotice('Aula publicada no manual.');});}
 const login='/api/docs/admin/session?'+new URLSearchParams({id});
 return <main className="ai-studio"><nav><Link to="/docs">Shell Docs</Link><Link to="/docs/extractor">Extractor Studio</Link></nav>
 <header className="docs-ai-panel"><div className="docs-ai-kicker"><Sparkles size={16}/> Shell Intelligence</div><h1>AI Studio</h1><p>Edite o prompt, teste uma seção e publique somente depois de revisar.</p></header>
 <div className="ai-studio-auth">{admin==='ready'?<><ShieldCheck size={16}/> Sessão administrativa autenticada</>:admin==='checking'?<span role="status">Verificando sessão Access…</span>:<><span>Entre com Cloudflare Access para editar e gerar aulas.</span><a href={login}>Entrar no Studio</a></>}</div>
 {admin==='ready'&&<section className="ai-studio-section ai-prompt-section"><div className="ai-studio-section-head"><h2>System Prompt</h2><span>Ativo · v{active}</span></div>
 <p>O original é a v1. Cada alteração salva uma nova versão; as anteriores permanecem no histórico.</p>
 <div className="ai-studio-controls"><label>Versão<select disabled={!!busy||dirty} value={selected} onChange={e=>selectVersion(Number(e.target.value))}>{versions.map(v=><option key={v.version} value={v.version}>v{v.version}{v.version===active?' · ativo':''}{v.version===1?' · original':''}</option>)}</select></label><label>Comparar com<select value={baseline} onChange={e=>setBaseline(Number(e.target.value))}>{versions.map(v=><option key={v.version} value={v.version}>v{v.version}</option>)}</select></label></div>
 <PromptEditor value={prompt} onChange={setPrompt}/>
 <div className="ai-studio-actions"><button disabled={!!busy||!dirty||!prompt.trim()||prompt.length>12000} onClick={save}><Save size={16}/> Salvar nova versão</button><button disabled={!dirty||!!busy} onClick={()=>selectVersion(selected)}>Descartar edição</button><button disabled={!!busy||dirty||selected===active} onClick={activate}>Ativar v{selected}</button><span>{prompt.length}/12000</span></div>
 <details><summary><GitCompare size={15}/> Comparar versões (v{baseline} × v{selected})</summary><div className="ai-compare"><div><small>v{baseline}</small><pre>{versions.find(v=>v.version===baseline)?.system_prompt}</pre></div><div><small>v{selected}{dirty?' · edição':''}</small><pre>{prompt}</pre></div></div></details></section>}
 <div className="ai-studio-controls"><label>Manual<select value={id} disabled={!!busy} onChange={e=>{setDrafts([]);setCompare({});setParams({id:e.target.value});}}><option value="">Selecione um documento</option>{topics.map(t=><option key={t.id} value={t.id}>{t.dialect.toUpperCase()} · {t.title}</option>)}</select></label><button type="button" disabled={!!busy||!id} onClick={()=>refresh(n=>n+1)}><RefreshCw size={16}/> Atualizar</button></div>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{id&&!current&&!error&&<p role="status">Carregando seções…</p>}
 {current&&<><div className="ai-studio-metrics"><div><strong>{sections.length}</strong>Seções</div><div><strong>{current.lessons.length}</strong>Publicadas</div><div><strong>{drafts.filter(d=>!d.published_at).length}</strong>Prévias</div></div><p className="ai-studio-model">{current.model}</p>{sections.map(s=>{const anchor=s.anchor!;const lesson=current.lessons.find(l=>l.sourceAnchor===anchor);const previews=drafts.filter(d=>d.section_anchor===anchor);const selectedDraft=previews.find(d=>d.id===compare[anchor])||previews[0];return <section className="ai-studio-section" key={anchor}><div className="ai-studio-section-head"><h2>{s.heading}</h2><span>{lesson?'Publicada':s.body.length>18000?'Excede limite':'Pendente'}</span><button disabled={!!busy||admin!=='ready'||dirty||s.body.length>18000} onClick={()=>generate(anchor)}>{busy===anchor?'Gerando…':'Gerar prévia · v'+selected}</button></div><details><summary>Fonte oficial</summary><pre>{s.body}</pre></details>
 {selectedDraft&&<div className="ai-preview"><label>Histórico de prévias<select value={selectedDraft.id} onChange={e=>setCompare(p=>({...p,[anchor]:e.target.value}))}>{previews.map(d=><option value={d.id} key={d.id}>v{d.prompt_version} · {new Date(d.created_at).toLocaleString('pt-BR')} {d.published_at?'· publicada':''}</option>)}</select></label><p className="ai-studio-model">v{selectedDraft.prompt_version} · {selectedDraft.latency_ms} ms · {selectedDraft.tokens??'—'} tokens</p><div className="ai-compare"><div><h3>Prévia</h3><LessonPreview lesson={selectedDraft.lesson}/></div>{lesson&&<div><h3>Publicada</h3><LessonPreview lesson={lesson}/></div>}</div><button disabled={!!busy||!!selectedDraft.published_at} onClick={()=>publish(selectedDraft)}>{selectedDraft.published_at?'Publicada':'Publicar esta aula'}</button></div>}
 {!selectedDraft&&lesson&&<details><summary>Aula publicada</summary><LessonPreview lesson={lesson}/></details>}</section>;})}</>}
 <p className="ai-studio-model">As prévias não são públicas. A geração pode consumir créditos de IA; os exemplos não são executados automaticamente.</p></main>;
}
