import { useEffect, useState } from 'react';
import type { Lesson } from '../../worker/docs/enrichment';
import type { ShellGuide } from '../../worker/docs/guide-schema';
import type { ParsedSection } from '../../worker/docs/normalize';
import { sectionAnchors } from '../../worker/docs/anchors';
import { Sparkles, BookOpen, Terminal } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { GuideContent } from './GuideContent';
import './ai-learning.css';
type LearningData={guide:ShellGuide|null;lessons:Lesson[]};
const pending=new Map<string,Promise<LearningData>>();
const cache=new Map<string,{data:LearningData;expires:number}>();
function load(id:string){
 const hit=cache.get(id);if(hit&&Date.now()<hit.expires)return Promise.resolve(hit.data);
 const inflight=pending.get(id);if(inflight)return inflight;
 const query=new URLSearchParams({id});
 const request=fetch('/api/docs/guide?'+query).then(async r=>{
  if(!r.ok)throw Error('Guide unavailable');
  const {guide}=await r.json() as {guide:ShellGuide|null};
  if(guide)return {guide,lessons:[]};
  const legacy=await fetch('/api/docs/lessons?'+query);
  if(!legacy.ok)return {guide:null,lessons:[]};
  const {lessons}=await legacy.json() as {lessons:Lesson[]};
  return {guide:null,lessons};
 }).then(data=>{cache.set(id,{data,expires:Date.now()+60000});while(cache.size>80){const first=cache.keys().next().value;if(first===undefined)break;cache.delete(first);}return data;}).finally(()=>pending.delete(id));
 pending.set(id,request);return request;
}
export function AiLearningPanel({id,onInsert,source,sections}:{id:string;onInsert:(code:string)=>void;source:string;sections:ParsedSection[]}){
 const [data,setData]=useState<{id:string;value:LearningData|null;error:boolean}|null>(null);
 const [params,setParams]=useSearchParams();
 const mode=params.get('view')==='reference'?'reference':params.get('view')==='original'?'original':'learn';
 useEffect(()=>{if(mode!=='learn')return;let alive=true;load(id).then(value=>{if(alive)setData({id,value,error:false});}).catch(()=>{if(alive)setData({id,value:null,error:true});});return()=>{alive=false;};},[id,mode]);
 const current=data?.id===id?data:null;
 const anchors=sectionAnchors(sections);
 const anchorMap=Object.fromEntries(sections.map((s,i)=>[s.anchor||anchors[i],anchors[i]]));
 return <section className="docs-ai-panel" aria-label="Modos de leitura">
  <div className="docs-ai-kicker"><Sparkles size={16}/> Shell Intelligence</div>
  <h2>Entenda. Experimente. Domine.</h2>
  <p>Uma camada didática sobre os manuais oficiais, com exemplos e explicações contextualizadas.</p>
  <div className="docs-ai-modes" role="group" aria-label="Modo de leitura">
   {([{id:'learn',label:'Aprender',Icon:Sparkles},{id:'reference',label:'Consultar',Icon:Terminal},{id:'original',label:'Original',Icon:BookOpen}] as const).map(({id,label,Icon})=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('view',id);return next;},{replace:true})}><Icon size={15}/>{label}</button>)}
  </div>
  {mode==='learn'&&!current&&<div className="docs-guide-skeleton" role="status" aria-label="Carregando guia"><i/><i/><i/></div>}
  {mode==='learn'&&current?.value?.guide&&<GuideContent guide={current.value.guide} source={source} anchorMap={anchorMap} onInsert={onInsert}/>}
  {mode==='learn'&&current?.value?.lessons.map(lesson=><article className="docs-ai-lesson" key={lesson.sourceAnchor}><p>{lesson.overview}</p>{lesson.examples.map((e,i)=><div className="docs-ai-example" key={i}><h3>{e.title}</h3><p>{e.explanation}</p><pre><code>{e.code}</code></pre><details><summary>Saída esperada (não executada)</summary><pre>{e.expectedOutput}</pre></details><button type="button" onClick={()=>onInsert(e.code)}>Abrir no playground</button></div>)}{lesson.pitfalls.length>0&&<aside className="docs-guide-pitfalls"><h4>Erros comuns</h4><ul>{lesson.pitfalls.map((p,i)=><li key={i}>{p}</li>)}</ul></aside>}<small>Seção original: {lesson.sourceAnchor}</small></article>)}
  {mode==='learn'&&current?.error&&<small role="status">Guia indisponível. O manual oficial permanece disponível abaixo.</small>}
  {mode==='learn'&&current&&!current.error&&!current.value?.guide&&!current.value?.lessons.length&&<small>Guia didático ainda não publicado. O manual oficial permanece disponível abaixo.</small>}
  {mode==='learn'&&!!current?.value?.lessons.length&&<small>Aulas anteriores geradas por IA. Consulte a fonte oficial.</small>}
  {mode!=='learn'&&<small>{mode==='reference'?'Referência oficial disponível abaixo.':'Texto extraído da fonte oficial, sem reescrita por IA.'}</small>}
 </section>;
}
