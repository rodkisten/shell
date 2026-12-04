import type { DocsEnv } from './service';
import { accessAdmin } from './access-admin';
import { activePrompt, findLessonDoc, findLessonSection, generateLesson, LOCALE, MODEL, type PromptVersion } from './lessons';
import { parseLesson, SCHEMA_VERSION } from './enrichment';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
type Draft={id:string;document_id:string;section_anchor:string;source_hash:string;parser_revision:number;prompt_version:number;schema_version:number;model:string;lesson_json:string;latency_ms:number;tokens:number|null;created_at:string;published_at:string|null};
function serializeDraft({lesson_json,...row}:Draft){return {...row,lesson:parseLesson(lesson_json,row.section_anchor)};}
export async function handleDocsAdmin(request:Request,env:DocsEnv):Promise<Response>{
 if(!await accessAdmin(request))return json({error:'Access authentication required'},401);
 const url=new URL(request.url),route=url.pathname.slice('/api/docs/admin/'.length);
 if(request.method==='GET'&&route==='session'){const target=new URL('/docs/studio/ai',url);const id=url.searchParams.get('id');if(id&&id.length<=250)target.searchParams.set('id',id);return Response.redirect(target,303);}
 const db=env.DOCS_DB;if(!db)return json({error:'Database unavailable'},503);
 if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
 if(request.method==='POST'&&(request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json')))return json({error:'Invalid origin or content type'},403);
 try{
 if(route==='prompts'&&request.method==='GET'){
 const active=await activePrompt(db); const {results}=await db.prepare('SELECT * FROM docs_prompt_versions ORDER BY version DESC LIMIT 100').bind().all<PromptVersion>();
 return json({active:active.version,versions:results});
 }
 if(route==='drafts'&&request.method==='GET'){
 const id=url.searchParams.get('id')||''; if(!id||id.length>250)return json({error:'Invalid document'},400);
 const {results}=await db.prepare('SELECT * FROM docs_lesson_drafts WHERE document_id=? ORDER BY created_at DESC LIMIT 30').bind(id).all<Draft>();
 return json({drafts:results.map(serializeDraft)});
 }
 if(request.method!=='POST')return json({error:'Not found'},404);
 if(Number(request.headers.get('content-length'))>50000)return json({error:'Request too large'},413);
 const raw=await request.text();if(raw.length>50000)return json({error:'Request too large'},413);
 let body:Record<string,unknown>;try{body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return json({error:'Invalid JSON'},400);}
 if(route==='prompts'){
 if(body.action==='save'){
 const prompt=typeof body.prompt==='string'?body.prompt.trim():'';
 if(!prompt||prompt.length>12000)return json({error:'Prompt must contain 1–12000 characters'},400);
 const row=await db.prepare('INSERT INTO docs_prompt_versions(system_prompt,created_at) VALUES(?,?) RETURNING *').bind(prompt,new Date().toISOString()).first<PromptVersion>();
 return json({version:row});
 }
 if(body.action==='activate'&&Number.isInteger(body.version)){
 const found=await db.prepare('SELECT version FROM docs_prompt_versions WHERE version=?').bind(body.version).first();
 if(!found)return json({error:'Version not found'},404);
 await db.prepare('UPDATE docs_prompt_settings SET active_version=? WHERE singleton=1').bind(body.version).run();return json({active:body.version});
 }
 return json({error:'Invalid prompt action'},400);
 }
 if(route==='preview'){
 const id=typeof body.id==='string'?body.id:'',anchor=typeof body.anchor==='string'?body.anchor:'';
 if(!id||id.length>250||!anchor||anchor.length>500||!Number.isInteger(body.version))return json({error:'Invalid preview request'},400);
 const doc=await findLessonDoc(db,id);if(!doc)return json({error:'Document not found'},404);
 const section=findLessonSection(doc,anchor);if(!section)return json({error:'Section missing or exceeds limit'},400);
 const prompt=await db.prepare('SELECT * FROM docs_prompt_versions WHERE version=?').bind(body.version).first<PromptVersion>();if(!prompt)return json({error:'Prompt version not found'},404);
 if(!env.AI)return json({error:'Workers AI binding is missing from this deployment',code:'AI_BINDING_MISSING'},503);
 let result:Awaited<ReturnType<typeof generateLesson>>;
 try{result=await generateLesson(env.AI,doc,section,anchor,prompt.system_prompt);}catch(error){
 console.error('Docs AI generation',error instanceof Error?error.message:'unknown');
 return json({error:'A geração falhou ou o modelo retornou dados fora do esquema. Revise o prompt e tente novamente.',code:'AI_GENERATION_FAILED'},502);
 }
 const draft:Draft={id:crypto.randomUUID(),document_id:doc.id,section_anchor:anchor,source_hash:doc.hash,parser_revision:doc.parser_revision,prompt_version:prompt.version,schema_version:SCHEMA_VERSION,model:MODEL,lesson_json:JSON.stringify(result.lesson),latency_ms:result.latency_ms,tokens:result.tokens,created_at:new Date().toISOString(),published_at:null};
 await db.prepare('INSERT INTO docs_lesson_drafts(id,document_id,section_anchor,source_hash,parser_revision,prompt_version,schema_version,model,lesson_json,latency_ms,tokens,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(draft.id,draft.document_id,draft.section_anchor,draft.source_hash,draft.parser_revision,draft.prompt_version,draft.schema_version,draft.model,draft.lesson_json,draft.latency_ms,draft.tokens,draft.created_at).run();
 return json({draft:serializeDraft(draft)});
 }
 if(route==='publish'){
 if(typeof body.id!=='string'||body.id.length>100)return json({error:'Invalid draft'},400);
 const draft=await db.prepare('SELECT * FROM docs_lesson_drafts WHERE id=?').bind(body.id).first<Draft>();if(!draft)return json({error:'Draft not found'},404);
 const doc=await findLessonDoc(db,draft.document_id);
 if(!doc||doc.hash!==draft.source_hash||doc.parser_revision!==draft.parser_revision||draft.schema_version!==SCHEMA_VERSION)return json({error:'Source or schema changed; generate another preview'},409);
 parseLesson(draft.lesson_json,draft.section_anchor);
 const now=new Date().toISOString();
 await db.batch([
 db.prepare('INSERT OR REPLACE INTO docs_lessons(document_id,locale,source_hash,parser_revision,prompt_version,schema_version,model,section_anchor,lesson_json,created_at) SELECT d.document_id,?,d.source_hash,d.parser_revision,d.prompt_version,d.schema_version,d.model,d.section_anchor,d.lesson_json,? FROM docs_lesson_drafts d JOIN docs_documents s ON s.id=d.document_id AND s.hash=d.source_hash AND s.parser_revision=d.parser_revision WHERE d.id=?').bind(LOCALE,now,draft.id),
 db.prepare('UPDATE docs_lesson_drafts SET published_at=? WHERE id=? AND EXISTS(SELECT 1 FROM docs_documents s WHERE s.id=docs_lesson_drafts.document_id AND s.hash=docs_lesson_drafts.source_hash AND s.parser_revision=docs_lesson_drafts.parser_revision)').bind(now,draft.id)
 ]);
 const updated=await db.prepare('SELECT published_at FROM docs_lesson_drafts WHERE id=?').bind(draft.id).first<{published_at:string|null}>();
 if(updated?.published_at!==now)return json({error:'Source changed; generate another preview'},409);
 return json({published:true,id:draft.id});
 }
 return json({error:'Not found'},404);
 }catch(error){console.error('Docs admin',error instanceof Error?error.message:'unknown');return json({error:'Studio processing unavailable; check prompt/schema and Worker logs'},503);}
}
