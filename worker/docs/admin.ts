import type { DocsEnv } from './service';
import { accessAdmin } from './access-admin';
import { activePrompt, type PromptVersion } from './lessons';
import { parseLesson } from './enrichment';
import { handleGuideAdmin } from './guides';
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
 const baseline=await db.prepare('SELECT version FROM docs_guide_prompt_baseline WHERE singleton=1').bind().first<{version:number}>();
 return json({active:active.version,versions:results,guideBaseline:baseline?.version??active.version});
 }
 if(route==='guides'&&request.method==='GET')return handleGuideAdmin(route,env,null,url);
 if(route==='drafts'&&request.method==='GET'){
 const id=url.searchParams.get('id')||''; if(!id||id.length>250)return json({error:'Invalid document'},400);
 const {results}=await db.prepare('SELECT * FROM docs_lesson_drafts WHERE document_id=? ORDER BY created_at DESC LIMIT 30').bind(id).all<Draft>();
 return json({drafts:results.map(serializeDraft)});
 }
 if(request.method!=='POST')return json({error:'Not found'},404);
 if(Number(request.headers.get('content-length'))>50000)return json({error:'Request too large'},413);
 const raw=await request.text();if(raw.length>50000)return json({error:'Request too large'},413);
 let body:Record<string,unknown>;try{body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return json({error:'Invalid JSON'},400);}
 if(route==='guide-preview'||route==='guide-publish')return handleGuideAdmin(route,env,body,url);
 if(route==='prompts'){
 if(body.action==='save'){
 const prompt=typeof body.prompt==='string'?body.prompt.trim():'';
 if(!prompt||prompt.length>12000)return json({error:'Prompt must contain 1–12000 characters'},400);
 const row=await db.prepare('INSERT INTO docs_prompt_versions(system_prompt,created_at) VALUES(?,?) RETURNING *').bind(prompt,new Date().toISOString()).first<PromptVersion>();
 return json({version:row});
 }
 if(body.action==='activate'&&Number.isInteger(body.version)){
 const found=await db.prepare('SELECT version FROM docs_prompt_versions WHERE version=? AND version>=(SELECT version FROM docs_guide_prompt_baseline WHERE singleton=1)').bind(body.version).first();
 if(!found)return json({error:'Version not found'},404);
 await db.prepare('UPDATE docs_prompt_settings SET active_version=? WHERE singleton=1').bind(body.version).run();return json({active:body.version});
 }
 return json({error:'Invalid prompt action'},400);
 }
 if(route==='preview'||route==='publish')return json({error:'Section generation retired; use the full guide endpoints',code:'GUIDE_REQUIRED'},410);
 return json({error:'Not found'},404);
 }catch(error){console.error('Docs admin',error instanceof Error?error.message:'unknown');return json({error:'Studio processing unavailable; check prompt/schema and Worker logs'},503);}
}
