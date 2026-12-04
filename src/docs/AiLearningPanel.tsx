import { Sparkles, BookOpen, Terminal } from 'lucide-react';
import { useSearchParams } from 'react-router';
import './ai-learning.css';
export function AiLearningPanel(){
  const [params,setParams]=useSearchParams();
  const mode=params.get('view')==='reference'?'reference':params.get('view')==='original'?'original':'learn';
  return <section className="docs-ai-panel" aria-label="Modos de leitura">
    <div className="docs-ai-kicker"><Sparkles size={16}/> Shell Intelligence</div>
    <h2>Entenda. Experimente. Domine.</h2>
    <p>Uma camada didática sobre os manuais oficiais, com exemplos e explicações contextualizadas.</p>
    <div className="docs-ai-modes" role="group" aria-label="Modo de leitura">
      {([{id:'learn',label:'Aprender',Icon:Sparkles},{id:'reference',label:'Consultar',Icon:Terminal},{id:'original',label:'Original',Icon:BookOpen}] as const).map(({id,label,Icon})=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>setParams(previous=>{const next=new URLSearchParams(previous);next.set('view',id);return next;},{replace:true})}><Icon size={15}/>{label}</button>)}
    </div>
    <small>{mode==='learn'?'Conteúdo didático ainda não gerado. O manual oficial permanece disponível abaixo.':mode==='reference'?'Referência oficial disponível abaixo. A visão resumida está em preparação.':'Texto extraído da fonte oficial, sem reescrita por IA.'}</small>
  </section>;
}
