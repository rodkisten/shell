import { useEffect, useState } from 'react';
import type { Lesson } from '../../worker/docs/enrichment';
import { Sparkles, BookOpen, Terminal } from 'lucide-react';
import { useSearchParams } from 'react-router';
import './ai-learning.css';
export function AiLearningPanel({id,onInsert}:{id:string;onInsert:(code:string)=>void}){
  const [data,setData]=useState<{id:string;lessons:Lesson[];error:boolean}|null>(null);
  useEffect(()=>{const controller=new AbortController();fetch('/api/docs/lessons?'+new URLSearchParams({id}),{signal:controller.signal}).then(r=>{if(!r.ok)throw new Error('Unavailable');return r.json() as Promise<{lessons:Lesson[]}>;}).then(r=>{if(!controller.signal.aborted)setData({id,lessons:r.lessons,error:false});}).catch(()=>{if(!controller.signal.aborted)setData({id,lessons:[],error:true});});return()=>controller.abort();},[id]);
  const current=data?.id===id?data:null;
  const [params,setParams]=useSearchParams();
  const mode=params.get('view')==='reference'?'reference':params.get('view')==='original'?'original':'learn';
  return <section className="docs-ai-panel" aria-label="Modos de leitura">
    <div className="docs-ai-kicker"><Sparkles size={16}/> Shell Intelligence</div>
    <h2>Entenda. Experimente. Domine.</h2>
    <p>Uma camada didática sobre os manuais oficiais, com exemplos e explicações contextualizadas.</p>
    <div className="docs-ai-modes" role="group" aria-label="Modo de leitura">
      {([{id:'learn',label:'Aprender',Icon:Sparkles},{id:'reference',label:'Consultar',Icon:Terminal},{id:'original',label:'Original',Icon:BookOpen}] as const).map(({id,label,Icon})=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('view',id);return next;},{replace:true})}><Icon size={15}/>{label}</button>)}
    </div>
    {mode==='learn'&&current?.lessons.map(lesson=><article className="docs-ai-lesson" key={lesson.sourceAnchor}><p>{lesson.overview}</p>{lesson.examples.map((example,index)=><div className="docs-ai-example" key={index}><h3>{example.title}</h3><p>{example.explanation}</p><pre><code>{example.code}</code></pre><small>Saída esperada (não validada)</small><pre>{example.expectedOutput}</pre><button type="button" onClick={()=>onInsert(example.code)}>Experimentar no Shell</button></div>)}{lesson.pitfalls.length>0&&<><h3>Erros comuns</h3><ul>{lesson.pitfalls.map((pitfall,index)=><li key={index}>{pitfall}</li>)}</ul></>}<small>Seção original: {lesson.sourceAnchor}</small></article>)}
    {mode==='learn'&&current?.lessons.length?<small>Conteúdo gerado por IA. Consulte a fonte oficial para confirmar.</small>:<small>{mode==='learn'?'Conteúdo didático ainda não gerado. O manual oficial permanece disponível abaixo.':mode==='reference'?'Referência oficial disponível abaixo. A visão resumida está em preparação.':'Texto extraído da fonte oficial, sem reescrita por IA.'}</small>}
  </section>;
}
