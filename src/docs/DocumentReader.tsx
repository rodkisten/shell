import type { ParsedSection, ParsedBlock } from '../../worker/docs/normalize';
import { HighlightedSnippet } from './HighlightedSnippet';
import { sectionAnchors } from '../../worker/docs/anchors';
import { Link } from 'react-router';
import { docPath } from '../../worker/docs/paths';
type ResolveLink = (href:string)=>string|null;
function Inline({block,resolve}: {block: ParsedBlock;resolve:ResolveLink}) {
  let cursor = 0;
  const nodes = [];
  const marks = [...(block.marks ?? [])].sort((a,b)=>block.text.indexOf(a.text)-block.text.indexOf(b.text) || Number(b.kind==='link')-Number(a.kind==='link'));
  for (const mark of marks) {
    const start = block.text.indexOf(mark.text, cursor);
    if (!mark.text || start < 0) continue;
    nodes.push(block.text.slice(cursor,start));
    const key = start + ':' + mark.kind;
    nodes.push(mark.kind === 'code' ? <code key={key}>{mark.text}</code> : mark.kind === 'strong' ? <strong key={key}>{mark.text}</strong> : mark.kind === 'link' && /^https?:\/\//i.test(mark.href ?? '') ? (resolve(mark.href!) ? <Link key={key} to={resolve(mark.href!)!}>{mark.text}</Link> : <a key={key} href={mark.href}>{mark.text}</a>) : <em key={key}>{mark.text}</em>);
    cursor = start + mark.text.length;
  }
  nodes.push(block.text.slice(cursor));
  return <>{nodes}</>;
}
export function DocumentReader({sections,source,topics=[]}: {sections: ParsedSection[];source:string;topics?:{source_url:string;public_id:string}[]}) {
  const anchors=sectionAnchors(sections);
  const resolve:ResolveLink=href=>{
    try {
      const target=new URL(href,source);
      const fragment=decodeURIComponent(target.hash.slice(1));
      target.hash='';target.search='';
      const original=new URL(source);original.hash='';original.search='';
      if(target.href===original.href){
        const index=sections.findIndex(s=>s.anchor===fragment);
        return index>=0?'#'+anchors[index]:fragment?'#'+encodeURIComponent(fragment):null;
      }
      const topic=topics.find(t=>t.source_url===target.href);
      return topic?docPath(topic.public_id)+(fragment?'#'+encodeURIComponent(fragment):''):null;
    }catch{return null;}
  };
  return <div className="docs-reader">{sections.map((section,index) => {
    const blocks = section.blocks ?? [];
    const rendered = [];
    for(let i=0;i<blocks.length;i++) {
      const block=blocks[i];
      if(block.kind==='table-row') {
        const rows=[block];
        while(blocks[i+1]?.kind==='table-row') rows.push(blocks[++i]);
        rendered.push(<div className="docs-table-scroll" key={i}><table><tbody>{rows.map((row,j)=><tr key={j}>{(row.cells ?? row.text.split(' | ')).map((cell,k)=>row.cellLayout?.[k]?.header ? <th key={k} colSpan={row.cellLayout[k].colSpan} rowSpan={row.cellLayout[k].rowSpan}>{cell}</th> : <td key={k} colSpan={row.cellLayout?.[k]?.colSpan} rowSpan={row.cellLayout?.[k]?.rowSpan}>{cell}</td>)}</tr>)}</tbody></table></div>);
      } else if(block.kind==='code') rendered.push(<HighlightedSnippet key={i} text={block.text} source={source}/>);
      else if(block.kind==='list-item') rendered.push(<div className="docs-list-item" key={i}><Inline block={block} resolve={resolve}/></div>);
      else if(block.kind==='definition') rendered.push(<div key={i} className={'docs-definition '+(block.definitionRole==='term'?'docs-term':'')}><Inline block={block} resolve={resolve}/></div>);
      else rendered.push(<p key={i}><Inline block={block} resolve={resolve}/></p>);
    }
    return <section id={anchors[index]} key={anchors[index]}><span id={'section-'+index} aria-hidden="true"/><h3 className={'docs-level-'+(section.level ?? 2)}>{section.heading}<a href={'#'+anchors[index]} aria-label="Link para seção">#</a></h3>{blocks.length ? rendered : <p className="shell-docs__body">{section.body}</p>}</section>;
  })}</div>;
}
