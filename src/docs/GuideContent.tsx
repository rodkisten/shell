import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, Play, Terminal } from 'lucide-react';
import type { ShellGuide, GuideExample } from '../../worker/docs/guide-schema';
import { HighlightedSnippet } from './HighlightedSnippet';

function Example({example,source,onInsert}:{example:GuideExample;source:string;onInsert?:(code:string)=>void}){
 const [copy,setCopy]=useState<'idle'|'copied'|'error'>('idle');
 async function copyCode(){try{await navigator.clipboard.writeText(example.code);setCopy('copied');}catch{setCopy('error');}}
 useEffect(()=>{if(copy==='idle')return;const t=setTimeout(()=>setCopy('idle'),3000);return()=>clearTimeout(t);},[copy]);
 return <div className="docs-ai-example">
  <h4>{example.title}</h4><p>{example.explanation}</p>
  <div className="docs-guide-code-head"><span><Terminal size={14}/> Shell</span><button type="button" onClick={()=>void copyCode()}>{copy==='copied'?<Check size={14}/>:<Copy size={14}/>} {copy==='copied'?'Copiado':'Copiar'}</button></div>
  <HighlightedSnippet text={example.code} source={source}/>
  <span className="docs-guide-copy-status" role="status">{copy==='error'?'Não foi possível copiar o código.':copy==='copied'?'Código copiado.':''}</span>
  <details className="docs-guide-output"><summary><Terminal size={14}/> Saída esperada · simulação</summary><pre><code>{example.expectedOutput||'(Nenhuma saída esperada)'}</code></pre><small>Exemplo ilustrativo. Não foi executado nem verificado.</small></details>
  {onInsert&&<button type="button" onClick={()=>onInsert(example.code)}><Play size={14}/> Abrir no playground</button>}
 </div>;
}
export function GuideContent({guide,source='',anchorMap={},onInsert,prefix='guide'}:{guide:ShellGuide;source?:string;anchorMap?:Record<string,string>;onInsert?:(code:string)=>void;prefix?:string}){
 const fragment=(id:string)=>prefix+'-'+id;
 const [active,setActive]=useState('');
 useEffect(()=>{
  let frame=0;
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const offset=(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--docs-anchor-offset'))||120)+2;
   let current=guide.sections[0]?.id??'';
   for(const section of guide.sections){const node=document.getElementById(prefix+'-'+section.id);if(node&&node.getBoundingClientRect().top<=offset)current=section.id;}
   setActive(current);
  });};
  window.addEventListener('scroll',update,{passive:true,capture:true});window.addEventListener('resize',update);update();
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);};
 },[guide,prefix]);
 useEffect(()=>{
  function scroll(){try{const hash=decodeURIComponent(location.hash.slice(1));if(hash.startsWith(prefix+'-'))requestAnimationFrame(()=>document.getElementById(hash)?.scrollIntoView({block:'start'}));}catch{/* Invalid fragment. */}}
  scroll();window.addEventListener('hashchange',scroll);return()=>window.removeEventListener('hashchange',scroll);
 },[guide,prefix]);
 return <div className="docs-guide">
  <header className="docs-guide-header" id={prefix+'--top'}><span className="docs-guide-badge">{guide.dialect.toUpperCase()}</span><h3>{guide.command}</h3><p>{guide.summary}</p></header>
  <nav className="docs-guide-outline" aria-label="Seções do guia"><strong>Neste guia</strong><ol>{guide.sections.map(s=><li key={s.id}><a href={'#'+fragment(s.id)} aria-current={active===s.id?'location':undefined}>{active===s.id?<strong>{s.title}</strong>:s.title}</a></li>)}</ol></nav>
  {guide.sections.map(s=><section className="docs-ai-lesson docs-guide-section" id={fragment(s.id)} key={s.id}>
   <div className="docs-guide-section-heading"><h3>{s.title}</h3><a href={'#'+fragment(s.id)} aria-label={'Link para '+s.title}>#</a><a href={'#'+prefix+'--top'} aria-label="Voltar ao início do guia">↑</a></div>
   <p>{s.overview}</p>
   {s.examples.map((e,i)=><Example key={i} example={e} source={source} onInsert={onInsert}/>)}
   <aside className="docs-guide-pitfalls"><h4><AlertTriangle size={16}/> Erros comuns</h4><ul>{s.pitfalls.map((p,i)=><li key={i}>{p}</li>)}</ul></aside>
   {anchorMap[s.sourceAnchor]?<a className="docs-guide-source" href={'#'+encodeURIComponent(anchorMap[s.sourceAnchor])}><ExternalLink size={14}/> Seção original: {s.sourceAnchor}</a>:<small>Seção original: {s.sourceAnchor}</small>}
  </section>)}
  <small>Guia gerado por IA com base no manual oficial. Consulte a fonte para confirmar detalhes.</small>
 </div>;
}
