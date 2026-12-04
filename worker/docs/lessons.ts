import type { DocsEnv, DocsDatabase } from './service';
import { parseLesson, DEFAULT_SYSTEM_PROMPT, PROMPT_VERSION, SCHEMA_VERSION } from './enrichment';
export interface AiBinding { run(model:string,input:unknown):Promise<unknown> }
export const MODEL='@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const LOCALE='pt-BR';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export type LessonDoc={id:string;dialect:string;hash:string;parser_revision:number;sections_json:string};
export type PromptVersion={version:number;system_prompt:string;created_at:string};
export async function activePrompt(db:DocsDatabase):Promise<PromptVersion>{
 return await db.prepare('SELECT v.* FROM docs_prompt_versions v JOIN docs_prompt_settings s ON s.active_version=v.version WHERE s.singleton=1').bind().first<PromptVersion>()??{version:PROMPT_VERSION,system_prompt:DEFAULT_SYSTEM_PROMPT,created_at:''};
}
export async function findLessonDoc(db:DocsDatabase,id:string){
 return db.prepare('SELECT id,dialect,hash,parser_revision,sections_json FROM docs_documents WHERE id=?').bind(id).first<LessonDoc>();
}
export async function handleLessons(request:Request,env:DocsEnv):Promise<Response>{
 const db=env.DOCS_DB;if(!db)return json({error:'Database unavailable'},503);
 const url=new URL(request.url);
 if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
 if(request.method==='POST')return json({error:'Section generation retired; use POST /api/docs/guide',code:'GUIDE_REQUIRED'},410);
 const id=url.searchParams.get('id')||'';
 if(!id||id.length>250)return json({error:'Invalid document'},400);
 try{
 const doc=await findLessonDoc(db,id);if(!doc)return json({error:'Document not found'},404);
 const common=[doc.id,LOCALE,doc.hash,doc.parser_revision,SCHEMA_VERSION,MODEL];
  const rows=await db.prepare('SELECT section_anchor,lesson_json FROM docs_lessons WHERE document_id=? AND locale=? AND source_hash=? AND parser_revision=? AND schema_version=? AND model=? ORDER BY created_at DESC,prompt_version DESC').bind(...common).all<{section_anchor:string;lesson_json:string}>();
 const seen=new Set<string>();const lessons=rows.results.filter(r=>{if(seen.has(r.section_anchor))return false;seen.add(r.section_anchor);return true;}).map(r=>parseLesson(r.lesson_json,r.section_anchor));
 return json({model:MODEL,lessons});
 }catch(error){console.error('docs lessons',error instanceof Error?error.message:'unknown');return json({error:'Lesson processing unavailable'},503);}
}
