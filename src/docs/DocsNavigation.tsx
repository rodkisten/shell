import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { docPath } from '../../worker/docs/paths';
type Topic={id:string;public_id:string;title:string;dialects:string[]};
export function TopicGroups({topics,current,onSelect,compact=false}:{topics:Topic[];current:string|null;onSelect?:()=>void;compact?:boolean}){
 return <div className={compact?'docs-directory':'docs-chapters'}>{['zsh','bash','posix'].map(dialect=>{
 const entries=topics.filter(topic=>topic.dialects.includes(dialect)).sort((a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true}));
 if(!entries.length)return null;
 return <details key={dialect} open={compact||current?.startsWith(dialect+'/')||undefined}><summary><ChevronRight size={16}/><strong>{dialect.toUpperCase()}</strong><small>{entries.length} tópicos</small></summary><div>{entries.map(topic=>{
 const match=topic.title.match(/^(\d+(?:\.\d+)*)\s+(.+)$/);
 return <Link key={topic.id} to={docPath(topic.public_id)} onClick={onSelect} aria-current={current===topic.public_id?'page':undefined} style={{paddingInlineStart:12+Math.min(3,(match?.[1].split('.').length??1)-1)*12}}>{match&&<small className="docs-chapter-number">{match[1]}</small>}<span>{match?.[2]??topic.title}</span><ChevronRight size={14}/></Link>;
 })}</div></details>;
 })}</div>;
}
