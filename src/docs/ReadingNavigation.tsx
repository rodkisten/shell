import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUp, List } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '../components/ui/dialog';
import { sectionAnchors } from '../../worker/docs/anchors';
import { docPath } from '../../worker/docs/paths';
import type { ParsedSection } from '../../worker/docs/normalize';

export function ReadingOutline({sections}: {sections: ParsedSection[]}) {
  const anchors=useMemo(()=>sectionAnchors(sections),[sections]);
  const [active,setActive]=useState('');
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const root=document.documentElement;
    const header=document.querySelector<HTMLElement>('.shell-docs__heading');
    const bar=document.querySelector<HTMLElement>('.docs-reading-bar');
    const measure=()=>{
      const height=header?.getBoundingClientRect().height ?? 0;
      root.style.setProperty('--docs-header-height',height+'px');
      root.style.setProperty('--docs-anchor-offset',(height+(bar?.getBoundingClientRect().height??0)+16)+'px');
    };
    const observer=new ResizeObserver(measure);
    if(header)observer.observe(header);
    if(bar)observer.observe(bar);
    measure();
    return ()=>{observer.disconnect();root.style.removeProperty('--docs-header-height');root.style.removeProperty('--docs-anchor-offset');};
  },[]);
  useEffect(()=>{
    let frame=0;
    const update=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        let current=anchors[0] ?? '';
        for(const anchor of anchors){
          const element=document.getElementById(anchor);
          if(element && element.getBoundingClientRect().top <= (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--docs-anchor-offset')) || 120)+2) current=anchor;
        }
        setActive(current);
      });
    };
    window.addEventListener('scroll',update,{passive:true,capture:true});
    window.addEventListener('resize',update);
    update();
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);};
  },[anchors]);
  return <div className="docs-reading-bar"><span className="docs-current-heading">{sections[anchors.indexOf(active)]?.heading ?? 'Nesta página'}</span><button type="button" aria-label="Abrir sumário" onClick={()=>setOpen(true)}><List size={19}/></button><button type="button" aria-label="Voltar ao topo" onClick={()=>{history.replaceState(history.state,'',location.pathname+location.search);document.getElementById('docs-main')?.scrollIntoView({block:'start'});}}><ArrowUp size={19}/></button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="docs-mobile-sheet docs-outline-dialog"><DialogTitle>Nesta página</DialogTitle><DialogDescription>{sections.length} seções</DialogDescription><nav aria-label="Sumário" className="docs-outline">{sections.map((section,index)=><a key={anchors[index]} href={'#'+anchors[index]} aria-current={active===anchors[index]?'location':undefined} style={{display:'block',paddingInlineStart:Math.min(3,Math.max(0,(section.level??2)-2))*12}} onClick={event=>{event.preventDefault();const id=anchors[index];history.pushState(history.state,'','#'+encodeURIComponent(id));setOpen(false);requestAnimationFrame(()=>requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'start'})));}}>{section.heading}</a>)}</nav><DialogClose>Fechar</DialogClose></DialogContent></Dialog></div>;
}

type Topic={public_id:string;title:string};
export function ReadingNeighbors({topics,current}: {topics:Topic[];current:string}) {
  const index=topics.findIndex(topic=>topic.public_id===current);
  if(index<0)return null;
  const previous=topics[index-1],next=topics[index+1];
  return <nav className="docs-neighbors" aria-label="Navegação entre documentos">{previous?<Link to={docPath(previous.public_id)}><small>← Anterior</small><strong>{previous.title}</strong></Link>:<span/>}{next?<Link to={docPath(next.public_id)}><small>Próximo →</small><strong>{next.title}</strong></Link>:null}</nav>;
}
