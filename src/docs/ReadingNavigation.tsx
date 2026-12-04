import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { sectionAnchors } from '../../worker/docs/anchors';
import { docPath } from '../../worker/docs/paths';
import type { ParsedSection } from '../../worker/docs/normalize';

export function ReadingOutline({sections}: {sections: ParsedSection[]}) {
  const anchors=useMemo(()=>sectionAnchors(sections),[sections]);
  const [active,setActive]=useState('');
  useEffect(()=>{
    let frame=0;
    const update=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        let current=anchors[0] ?? '';
        for(const anchor of anchors){
          const element=document.getElementById(anchor);
          if(element && element.getBoundingClientRect().top<=120) current=anchor;
        }
        setActive(current);
      });
    };
    window.addEventListener('scroll',update,{passive:true,capture:true});
    window.addEventListener('resize',update);
    update();
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',update,true);window.removeEventListener('resize',update);};
  },[anchors]);
  return <details className="docs-outline"><summary>Nesta página · {sections.length} seções</summary><nav aria-label="Sumário">{sections.map((section,index)=><a key={anchors[index]} href={'#'+anchors[index]} aria-current={active===anchors[index]?'location':undefined} style={{paddingInlineStart:Math.min(3,Math.max(0,(section.level??2)-2))*12}}>{section.heading}</a>)}</nav></details>;
}

type Topic={public_id:string;title:string};
export function ReadingNeighbors({topics,current}: {topics:Topic[];current:string}) {
  const index=topics.findIndex(topic=>topic.public_id===current);
  if(index<0)return null;
  const previous=topics[index-1],next=topics[index+1];
  return <nav className="docs-neighbors" aria-label="Navegação entre documentos">{previous?<Link to={docPath(previous.public_id)}><small>← Anterior</small><strong>{previous.title}</strong></Link>:<span/>}{next?<Link to={docPath(next.public_id)}><small>Próximo →</small><strong>{next.title}</strong></Link>:null}</nav>;
}
