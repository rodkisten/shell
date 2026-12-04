import type { DocsEnv, DocsDatabase } from './service';
import type { ParsedSection } from './normalize';
import { lessonPrompt, parseLesson, DEFAULT_SYSTEM_PROMPT, PROMPT_VERSION, SCHEMA_VERSION, LESSON_RESPONSE_SCHEMA } from './enrichment';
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
export function findLessonSection(doc:LessonDoc,anchor:string){
 const section=(JSON.parse(doc.sections_json) as ParsedSection[]).find(s=>s.anchor===anchor);
 return section&&section.body.trim()&&section.body.length<=18000?section:null;
}
export async function generateLesson(ai:AiBinding,doc:LessonDoc,section:ParsedSection,anchor:string,prompt:string){
 const started=Date.now();
 const result=await ai.run(MODEL,{messages:lessonPrompt({dialect:doc.dialect,heading:section.heading,anchor,body:section.body,locale:LOCALE},prompt),max_tokens:3000,temperature:0.2,response_format:{type:'json_schema',json_schema:LESSON_RESPONSE_SCHEMA}}) as {response?:unknown;choices?:{message?:{content?:unknown}}[];usage?:{total_tokens?:number}};
 const lesson=parseLesson(result.response??result.choices?.[0]?.message?.content,anchor);
 return {lesson,latency_ms:Date.now()-started,tokens:typeof result.usage?.total_tokens==='number'?result.usage.total_tokens:null};
}
// Authenticated, non-persisting smoke test of the actual deployed Workers AI binding.
export async function handleAiSmoke(request:Request,env:DocsEnv):Promise<Response>{
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 if(!env.DOCS_SYNC_TOKEN||request.headers.get('authorization')!=='Bearer '+env.DOCS_SYNC_TOKEN)return json({error:'Unauthorized'},401);
 if(!env.AI)return json({error:'Workers AI binding is missing',code:'AI_BINDING_MISSING'},503);
 if(!env.DOCS_DB)return json({error:'Database unavailable',code:'DOCS_DB_MISSING'},503);
 try {
 const db=env.DOCS_DB,doc=await findLessonDoc(db,'bash/arrays');
 if(!doc)return json({error:'Bash arrays smoke fixture missing',code:'AI_SMOKE_FIXTURE_MISSING'},503);
 const section=(JSON.parse(doc.sections_json) as ParsedSection[]).find(s=>s.anchor&&s.body.length>100&&s.body.length<=18000);
 if(!section?.anchor)return json({error:'Smoke fixture section missing',code:'AI_SMOKE_SECTION_MISSING'},503);
 const prompt=await db.prepare('SELECT system_prompt FROM docs_prompt_versions WHERE version=1').bind().first<{system_prompt:string}>();
 if(!prompt)return json({error:'Original prompt migration missing',code:'AI_SMOKE_PROMPT_MISSING'},503);
 const result=await generateLesson(env.AI,doc,section,section.anchor,prompt.system_prompt);
 return json({ok:true,model:MODEL,examples:result.lesson.examples.length,tokens:result.tokens,latency_ms:result.latency_ms,persisted:false});
 }catch(error){console.error('Docs AI smoke',error instanceof Error?error.message:'unknown');return json({error:'Workers AI inference or response validation failed',code:'AI_SMOKE_FAILED'},502);}
}
export async function handleLessons(request:Request,env:DocsEnv):Promise<Response>{
 const db=env.DOCS_DB;if(!db)return json({error:'Database unavailable'},503);
 const url=new URL(request.url);
 if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
 if(request.method==='POST'&&(!env.DOCS_SYNC_TOKEN||request.headers.get('authorization')!=='Bearer '+env.DOCS_SYNC_TOKEN))return json({error:'Unauthorized'},401);
 const id=url.searchParams.get('id')||'';
 if(!id||id.length>250)return json({error:'Invalid document'},400);
 try{
 const doc=await findLessonDoc(db,id);if(!doc)return json({error:'Document not found'},404);
 const common=[doc.id,LOCALE,doc.hash,doc.parser_revision,SCHEMA_VERSION,MODEL];
 if(request.method==='GET'){
 const rows=await db.prepare('SELECT section_anchor,lesson_json FROM docs_lessons WHERE document_id=? AND locale=? AND source_hash=? AND parser_revision=? AND schema_version=? AND model=? ORDER BY created_at DESC,prompt_version DESC').bind(...common).all<{section_anchor:string;lesson_json:string}>();
 const seen=new Set<string>();const lessons=rows.results.filter(r=>{if(seen.has(r.section_anchor))return false;seen.add(r.section_anchor);return true;}).map(r=>parseLesson(r.lesson_json,r.section_anchor));
 return json({model:MODEL,lessons});
 }
 const anchor=url.searchParams.get('anchor')||'';const section=findLessonSection(doc,anchor);
 if(!anchor||!section)return json({error:'Section missing or exceeds generation budget'},400);
 const prompt=await activePrompt(db);
 const key=[doc.id,LOCALE,doc.hash,doc.parser_revision,prompt.version,SCHEMA_VERSION,MODEL,anchor];
 const existing=await db.prepare('SELECT lesson_json FROM docs_lessons WHERE document_id=? AND locale=? AND source_hash=? AND parser_revision=? AND prompt_version=? AND schema_version=? AND model=? AND section_anchor=?').bind(...key).first<{lesson_json:string}>();
 if(existing)return json({state:'cached',lesson:parseLesson(existing.lesson_json,anchor)});
 if(!env.AI)return json({error:'AI binding unavailable'},503);
 const {lesson}=await generateLesson(env.AI,doc,section,anchor,prompt.system_prompt);
 await db.prepare('INSERT OR IGNORE INTO docs_lessons(document_id,locale,source_hash,parser_revision,prompt_version,schema_version,model,section_anchor,lesson_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(...key,JSON.stringify(lesson),new Date().toISOString()).run();
 return json({state:'generated',lesson});
 }catch(error){console.error('docs lessons',error instanceof Error?error.message:'unknown');return json({error:'Lesson processing unavailable'},503);}
}
