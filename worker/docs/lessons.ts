import type { DocsEnv } from './service';
import type { ParsedSection } from './normalize';
import { lessonPrompt, parseLesson, PROMPT_VERSION, SCHEMA_VERSION } from './enrichment';
export interface AiBinding { run(model:string,input:unknown):Promise<unknown> }
const MODEL='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const locale='pt-BR';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
type Doc={id:string;dialect:string;hash:string;parser_revision:number;sections_json:string};
export async function handleLessons(request:Request,env:DocsEnv):Promise<Response>{
 const db=env.DOCS_DB;
 if(!db)return json({error:'Database unavailable'},503);
 const url=new URL(request.url);
 if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
 if(request.method==='POST'&&(!env.DOCS_SYNC_TOKEN||request.headers.get('authorization')!=='Bearer '+env.DOCS_SYNC_TOKEN))return json({error:'Unauthorized'},401);
 const id=url.searchParams.get('id')||'';
 if(!id||id.length>250)return json({error:'Invalid document'},400);
 try{
 const doc=await db.prepare('SELECT id,dialect,hash,parser_revision,sections_json FROM docs_documents WHERE id=?').bind(id).first<Doc>();
 if(!doc)return json({error:'Document not found'},404);
 const key=[doc.id,locale,doc.hash,doc.parser_revision,PROMPT_VERSION,SCHEMA_VERSION,MODEL];
 const filter='document_id=? AND locale=? AND source_hash=? AND parser_revision=? AND prompt_version=? AND schema_version=? AND model=?';
 const rows=await db.prepare('SELECT section_anchor,lesson_json FROM docs_lessons WHERE '+filter).bind(...key).all<{section_anchor:string;lesson_json:string}>();
 if(request.method==='GET')return json({model:MODEL,lessons:rows.results.map(r=>parseLesson(r.lesson_json,r.section_anchor))});
 const anchor=url.searchParams.get('anchor');
 const section=(JSON.parse(doc.sections_json) as ParsedSection[]).find(s=>s.anchor===anchor);
 if(!anchor||!section||!section.body.trim()||section.body.length>18000)return json({error:'Section missing or exceeds generation budget'},400);
 const existing=rows.results.find(r=>r.section_anchor===anchor);
 if(existing)return json({state:'cached',lesson:parseLesson(existing.lesson_json,anchor)});
 if(!env.AI)return json({error:'AI binding unavailable'},503);
 const result=await env.AI.run(MODEL,{messages:lessonPrompt({dialect:doc.dialect,heading:section.heading,anchor,body:section.body,locale}),max_tokens:3000,temperature:0.2,response_format:{type:'json_object'}}) as {response?:unknown};
 const lesson=parseLesson(result.response,anchor);
 await db.prepare('INSERT OR IGNORE INTO docs_lessons(document_id,locale,source_hash,parser_revision,prompt_version,schema_version,model,section_anchor,lesson_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(...key,anchor,JSON.stringify(lesson),new Date().toISOString()).run();
 return json({state:'generated',lesson});
 }catch(error){console.error('docs lessons',error instanceof Error?error.message:'unknown');return json({error:'Lesson processing unavailable'},503);}
}
