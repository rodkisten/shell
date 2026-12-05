import { useEffect,useState } from 'react';
import { Link,useSearchParams } from 'react-router';
import { Sparkles, RefreshCw, ShieldCheck, GitCompare, Save } from 'lucide-react';
import type { ShellGuide } from '../../worker/docs/guide-schema';
import type { GuideDraft as Draft } from '../../worker/docs/guides';
import { GuideContent } from './GuideContent';
import { PromptEditor } from './PromptEditor';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './ai-learning.css';
import './ai-studio.css';
type GuideProgress={completed:number;total:number;dailyCalls:number;dailyLimit:number};
type GuideUsage={calls:number;cacheHits:number;totalTokens:number|null;inputTokens:number|null;outputTokens:number|null;latencyMs:number};
// Published model token rates; gross estimate before account-wide free allocation.
const GUIDE_PRICING={inputUsdPerMillion:0.293,outputUsdPerMillion:2.253,usdPerThousandNeurons:0.011,dailyFreeNeurons:10000};
function estimateUsage(usage:GuideUsage){
 if(usage.inputTokens==null||usage.outputTokens==null)return null;
 const usd=(usage.inputTokens*GUIDE_PRICING.inputUsdPerMillion+usage.outputTokens*GUIDE_PRICING.outputUsdPerMillion)/1e6;
 return {usd,neurons:usd/GUIDE_PRICING.usdPerThousandNeurons*1000};
}
type Topic={id:string;title:string;dialect:string};
type Section={heading:string;anchor?:string;body:string};
type Version={version:number;system_prompt:string;created_at:string};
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
export function AiStudio(){
 const [params,setParams]=useSearchParams();
 const id=params.get('id')||'';
 const [topics,setTopics]=useState<Topic[]>([]);
 const [detail,setDetail]=useState<{id:string;sections:Section[];guide:ShellGuide|null;model:string}|null>(null);
 const [versions,setVersions]=useState<Version[]>([]);
 const [active,setActive]=useState(1);
 const [selected,setSelected]=useState(1);
 const [prompt,setPrompt]=useState('');
 const [baseline,setBaseline]=useState(1);
 const [guideBaseline,setGuideBaseline]=useState(1);
 const [admin,setAdmin]=useState<'checking'|'ready'|'signed-out'>('checking');
 const [drafts,setDrafts]=useState<Draft[]>([]);
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const [revision,refresh]=useState(0);
 const [selectedDraftId,setSelectedDraftId]=useState('');
 const [notice,setNotice]=useState('');
 const [progress,setProgress]=useState<GuideProgress|null>(null);
 const [usage,setUsage]=useState<GuideUsage|null>(null);
 const estimate=usage?estimateUsage(usage):null;
 const selectedVersion=versions.find(v=>v.version===selected);
 const dirty=!!selectedVersion&&prompt!==selectedVersion.system_prompt;
 useEffect(()=>{let alive=true;api<{groups:{dialect:string;documents:Topic[]}[]}>('/api/docs/tree').then(r=>{if(alive)setTopics(r.groups.flatMap(g=>g.documents.map(d=>({...d,dialect:g.dialect}))));}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[]);
 useEffect(()=>{let alive=true;api<{active:number;versions:Version[];guideBaseline:number}>('/api/docs/admin/prompts').then(r=>{if(!alive)return;setVersions(r.versions);setGuideBaseline(r.guideBaseline);setBaseline(r.guideBaseline);setActive(r.active);setSelected(r.active);setPrompt(r.versions.find(v=>v.version===r.active)?.system_prompt||'');setAdmin('ready');}).catch(()=>{if(alive)setAdmin('signed-out');});return()=>{alive=false;};},[]);
 useEffect(()=>{if(!id)return;let alive=true;Promise.all([api<{sections:Section[]}>('/api/docs/document/'+id.split('/').map(encodeURIComponent).join('/')),api<{guide:ShellGuide|null;model:string}>('/api/docs/guide?'+new URLSearchParams({id}))]).then(([doc,guide])=>{if(alive)setDetail({id,sections:doc.sections,...guide});}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;};},[id,revision]);
 useEffect(()=>{if(!id||admin!=='ready')return;let alive=true;let pending=false;const load=()=>{if(pending)return;pending=true;void api<{drafts:Draft[];progress:GuideProgress}>('/api/docs/admin/guides?'+new URLSearchParams({id,version:String(selected)})).then(r=>{if(alive){setDrafts(r.drafts);setProgress(r.progress);}}).catch(e=>{if(alive)setError(String(e));}).finally(()=>{pending=false;});};load();const timer=busy==='generate'?window.setInterval(load,2500):undefined;return()=>{alive=false;if(timer!==undefined)window.clearInterval(timer);};},[id,admin,revision,selected,busy]);
 const current=detail?.id===id?detail:null;
 const sections=current?.sections.filter(s=>s.body.trim())||[];
 const selectedDraft=drafts.find(d=>d.id===selectedDraftId)||drafts[0];
 function selectVersion(version:number){const v=versions.find(item=>item.version===version);if(v){setProgress(null);setUsage(null);setSelected(version);setPrompt(v.system_prompt);}}
 async function perform(key:string,action:()=>Promise<void>){if(busy||admin!=='ready')return;setBusy(key);setError('');setNotice('');try{await action();}catch(e){setError(String(e));}finally{setBusy('');}}
 function save(){void perform('save',async()=>{const {version}=await api<{version:Version}>('/api/docs/admin/prompts',{action:'save',prompt});setVersions(v=>[version,...v]);setSelected(version.version);setPrompt(version.system_prompt);setNotice('Versão '+version.version+' salva como rascunho.');});}
 function activate(){void perform('activate',async()=>{await api('/api/docs/admin/prompts',{action:'activate',version:selected});setActive(selected);setNotice('Prompt v'+selected+' ativo para as automações. Guias já publicados continuam disponíveis.');});}
 function generate(){void perform('generate',async()=>{setUsage(null);const {draft,state,usage}=await api<{draft:Draft;state:'cached'|'generated';usage:GuideUsage}>('/api/docs/admin/guide-preview',{id,version:selected});setUsage(usage);setDrafts(rows=>[draft,...rows.filter(row=>row.id!==draft.id)]);setSelectedDraftId(draft.id);setNotice(state==='cached'?'Guia recuperado do cache. Nenhuma nova chamada à IA.':'Guia completo gerado. Revise antes de publicar.');});}
 function publish(draft:Draft){void perform('publish:'+draft.id,async()=>{await api('/api/docs/admin/guide-publish',{id:draft.id});refresh(n=>n+1);setNotice('Guia completo publicado no manual.');});}
 const login='/api/docs/admin/session?'+new URLSearchParams({id});
 return <main className="ai-studio"><nav><Link to="/docs">Shell Docs</Link><Link to="/docs/extractor">Extractor Studio</Link></nav>
 <header className="docs-ai-panel"><div className="docs-ai-kicker"><Sparkles size={16}/> Shell Intelligence</div><h1>AI Studio</h1><p>Edite o prompt, gere o manual seção por seção e publique somente depois de revisar.</p></header>
 <div className="ai-studio-auth">{admin==='ready'?<><ShieldCheck size={16}/> Sessão administrativa autenticada</>:admin==='checking'?<span role="status">Verificando sessão Access…</span>:<><span>Entre com Cloudflare Access para editar e gerar guias.</span><a href={login}>Entrar no Studio</a></>}</div>
 {admin==='ready'&&<section className="ai-studio-section ai-prompt-section"><div className="ai-studio-section-head"><h2>System Prompt</h2><span>Ativo · v{active}</span></div>
 <p>O prompt para guias completos é a v{guideBaseline}. Alterações criam novas versões; os prompts antigos continuam disponíveis para comparação.</p>
 <div className="ai-studio-controls"><label>Versão<select disabled={!!busy||dirty} value={selected} onChange={e=>selectVersion(Number(e.target.value))}>{versions.filter(v=>v.version>=guideBaseline).map(v=><option key={v.version} value={v.version}>v{v.version}{v.version===active?' · ativo':''}{v.version===guideBaseline?' · original do guia':''}</option>)}</select></label><label>Comparar com<select value={baseline} onChange={e=>setBaseline(Number(e.target.value))}>{versions.map(v=><option key={v.version} value={v.version}>v{v.version}</option>)}</select></label></div>
 <PromptEditor value={prompt} onChange={setPrompt}/>
 <div className="ai-studio-actions"><button disabled={!!busy||!dirty||!prompt.trim()||prompt.length>12000} onClick={save}><Save size={16}/> Salvar nova versão</button><button disabled={!dirty||!!busy} onClick={()=>selectVersion(selected)}>Descartar edição</button><button disabled={!!busy||dirty||selected===active} onClick={activate}>Ativar v{selected}</button><span>{prompt.length}/12000</span></div>
 <details><summary><GitCompare size={15}/> Comparar versões (v{baseline} × v{selected})</summary><div className="ai-compare"><div><small>v{baseline}</small><pre>{versions.find(v=>v.version===baseline)?.system_prompt}</pre></div><div><small>v{selected}{dirty?' · edição':''}</small><pre>{prompt}</pre></div></div></details></section>}
 <div className="ai-studio-controls"><label>Manual<select value={id} disabled={!!busy} onChange={e=>{setDrafts([]);setProgress(null);setUsage(null);setSelectedDraftId('');setParams({id:e.target.value});}}><option value="">Selecione um documento</option>{topics.map(t=><option key={t.id} value={t.id}>{t.dialect.toUpperCase()} · {t.title}</option>)}</select></label><button type="button" disabled={!!busy||!id} onClick={()=>refresh(n=>n+1)}><RefreshCw size={16}/> Atualizar</button></div>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{id&&!current&&!error&&<p role="status">Carregando manual…</p>}
 {current&&<><div className="ai-studio-metrics"><div><strong>{sections.length}</strong>Seções da fonte</div><div><strong>{current.guide?.sections.length??0}</strong>Seções publicadas</div><div><strong>{drafts.filter(d=>!d.published_at).length}</strong>Prévias</div></div>
 <p className="ai-studio-model">{current.model} · geração sequencial por seção · cache persistente</p>
 <section className="ai-studio-section"><div className="ai-studio-section-head"><h2>Guia completo</h2><button disabled={!!busy||admin!=='ready'||dirty||!sections.length} onClick={generate}>{busy==='generate'?'Gerando seções…':progress&&progress.completed>0&&progress.completed<progress.total?'Retomar geração · v'+selected:progress&&progress.total>0&&progress.completed===progress.total?'Recuperar guia do cache · v'+selected:'Gerar guia completo · v'+selected}</button></div>
 <p>As seções são processadas automaticamente em sequência. Se houver falha ou limite diário, as seções concluídas permanecem em cache. Gere novamente para retomar. Apenas guias completos podem ser publicados.</p>
 {progress&&<section aria-label="Progresso da geração"><h3>Progresso</h3><progress max={Math.max(1,progress.total)} value={progress.completed}/><p>{progress.completed} de {progress.total} seções concluídas · {progress.dailyCalls}/{progress.dailyLimit} chamadas diárias utilizadas (UTC)</p></section>}
 {usage&&<section aria-label="Consumo desta execução"><h3>Consumo desta execução</h3><div className="ai-studio-metrics"><div><strong>{usage.calls}</strong>Chamadas à IA</div><div><strong>{usage.cacheHits}</strong>Seções em cache</div><div><strong>{usage.inputTokens?.toLocaleString('pt-BR')??'Não informado'}</strong>Tokens de entrada</div><div><strong>{usage.outputTokens?.toLocaleString('pt-BR')??'Não informado'}</strong>Tokens de saída</div><div><strong>{usage.totalTokens?.toLocaleString('pt-BR')??'Não informado'}</strong>Novos tokens</div><div><strong>{(usage.latencyMs/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})} s</strong>Tempo de inferência</div><div><strong>{estimate?estimate.neurons.toLocaleString('pt-BR',{maximumFractionDigits:1}):'Não informado'}</strong>Neurons estimados</div><div><strong>{estimate?estimate.usd.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:4,maximumFractionDigits:6}):'Não informado'}</strong>Custo bruto estimado</div></div><p>Franquia da conta: {GUIDE_PRICING.dailyFreeNeurons.toLocaleString('pt-BR')} neurons/dia. O custo efetivo depende do consumo total da conta. <a href="https://developers.cloudflare.com/workers-ai/platform/pricing/">Tarifas Cloudflare</a>.</p></section>}
 {busy==='generate'&&<div className="docs-guide-skeleton" role="status" aria-label="Gerando guia"><i/><i/><i/></div>}
 <details><summary>Fonte oficial · {sections.length} seções</summary>{sections.map((s,i)=><details key={s.anchor||i}><summary>{s.heading}</summary><pre>{s.body}</pre></details>)}</details>
 {selectedDraft&&<div className="ai-preview"><label>Histórico de prévias<select value={selectedDraft.id} onChange={e=>setSelectedDraftId(e.target.value)}>{drafts.map(d=><option value={d.id} key={d.id}>v{d.prompt_version} · {new Date(d.created_at).toLocaleString('pt-BR')} {d.published?'· publicada':!d.current?'· fonte antiga':''}</option>)}</select></label><p className="ai-studio-model">v{selectedDraft.prompt_version} · {selectedDraft.guide.sections.length} seções · {selectedDraft.latency_ms??'—'} ms · {selectedDraft.tokens??'—'} tokens</p><div className="ai-compare"><div><h3>Prévia completa</h3><GuideContent guide={selectedDraft.guide} prefix="preview"/></div>{current.guide&&<div><h3>Publicada</h3><GuideContent guide={current.guide} prefix="published"/></div>}</div><button disabled={!!busy||selectedDraft.published||!selectedDraft.current} onClick={()=>publish(selectedDraft)}>{selectedDraft.published?'Guia publicado':!selectedDraft.current?'Fonte desatualizada':'Publicar guia completo'}</button></div>}
 {!selectedDraft&&current.guide&&<details><summary>Guia publicado</summary><GuideContent guide={current.guide} prefix="published"/></details>}</section></>}
 <p className="ai-studio-model">As prévias não são públicas. Até seis novas chamadas de inferência por dia (UTC) neste ambiente; acertos de cache não consomem inferência. Os exemplos não são executados automaticamente.</p></main>;
}
