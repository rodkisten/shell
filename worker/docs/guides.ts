import type { DocsDatabase, DocsEnv } from './service';
import type { AiBinding, PromptVersion } from './lessons';
import { MODEL, LOCALE, activePrompt } from './lessons';
import { GUIDE_SYSTEM_PROMPT, GUIDE_RESPONSE_SCHEMA, guideMessages, guideCommand, guideCacheKey, isGuideDialect, parseGuide, type GuideDialect, type GuideSource, type ShellGuide } from './guide-schema';
import { sectionAnchors } from './anchors';
import type { ParsedSection } from './normalize';

type GuideDoc={id:string;title:string;dialect:string;hash:string;parser_revision:number;sections_json:string};
type CacheRow={guide_json:string|null;lease:string;retry_after:number;tokens:number|null;latency_ms:number|null};
type DraftRow={id:string;document_id:string;locale:string;source_hash:string;parser_revision:number;prompt_version:number;cache_key:string;created_at:string;published_at:string|null;guide_json:string;tokens:number|null;latency_ms:number|null};
export type GuideDraft=Omit<DraftRow,'guide_json'> & {guide:ShellGuide;current:boolean;published:boolean};
export const DAILY_GUIDE_LIMIT=6;
export const GUIDE_MAX_INPUT_BYTES=18500;
const json=(data:unknown,status=200,cache='no-store')=>Response.json(data,{status,headers:{'Cache-Control':cache,'X-Content-Type-Options':'nosniff'}});
class GuideError extends Error { constructor(message:string,readonly code:string,readonly status:number){super(message);} }
function failure(error:unknown):Response{
 if(error instanceof GuideError)return json({error:error.message,code:error.code},error.status);
 console.error('Docs guide',error instanceof Error?error.message:'unknown');
 return json({error:'Não foi possível processar o guia. Verifique as migrações D1.',code:'GUIDE_STORAGE_FAILED'},503);
}
function validLocale(value:unknown):value is string{return typeof value==='string'&&['pt-BR','en-US','es-ES'].includes(value);}
async function findDoc(db:DocsDatabase,id:string){return db.prepare('SELECT id,title,dialect,hash,parser_revision,sections_json FROM docs_documents WHERE id=?').bind(id).first<GuideDoc>();}
function sourceOf(doc:GuideDoc):{source:GuideSource;dialect:GuideDialect;anchors:string[]}{
 if(!isGuideDialect(doc.dialect))throw new GuideError('Dialeto não suportado','GUIDE_DIALECT',400);
 const sections=JSON.parse(doc.sections_json) as ParsedSection[];
 const derived=sectionAnchors(sections);
 // Keep the complete extracted manual, including heading-only groups, in the input.
 const source={title:doc.title,sections:sections.map((s,i)=>({heading:s.heading,anchor:s.anchor||derived[i],body:s.body}))};
 const anchors=source.sections.filter(s=>s.body.trim()).map(s=>s.anchor);
 if(!anchors.length)throw new GuideError('Manual sem conteúdo extraído','GUIDE_SOURCE_EMPTY',422);
 return {source,dialect:doc.dialect,anchors};
}
function decode(row:CacheRow, dialect:GuideDialect, anchors:string[]):ShellGuide{
 return parseGuide(row.guide_json,dialect,anchors);
}
function safeUsage(raw:unknown):number|null{
 if(typeof raw!=='object'||raw===null||!('usage' in raw)||typeof raw.usage!=='object'||raw.usage===null||!('total_tokens' in raw.usage))return null;
 const n=raw.usage.total_tokens;return typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null;
}
function tokenBreakdown(raw:unknown){
 const read=(key:string):number|null=>{
  if(typeof raw!=='object'||raw===null||!('usage' in raw)||typeof raw.usage!=='object'||raw.usage===null)return null;
  const value=(raw.usage as Record<string,unknown>)[key];
  return typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
 };
 return {inputTokens:read('prompt_tokens'),outputTokens:read('completion_tokens')};
}
function content(raw:unknown):unknown{
 if(typeof raw!=='object'||raw===null)throw Error('Invalid model response');
 if('response' in raw&&raw.response!=null)return raw.response;
 if('choices' in raw&&Array.isArray(raw.choices)){
  const first:unknown=raw.choices[0];
  if(typeof first==='object'&&first!==null&&'message' in first&&typeof first.message==='object'&&first.message!==null&&'content' in first.message)return first.message.content;
 }
 throw Error('Model returned no content');
}
export async function inferGuide(ai:AiBinding,source:GuideSource,dialect:GuideDialect,locale:string,anchors:string[],prompt=GUIDE_SYSTEM_PROMPT){
 const messages=guideMessages(source,dialect,locale,prompt);
 if(new TextEncoder().encode(JSON.stringify(messages)).length>GUIDE_MAX_INPUT_BYTES)throw new GuideError('O manual inteiro excede o orçamento seguro de entrada. Use um capítulo oficial menor; nada foi truncado.','GUIDE_INPUT_TOO_LARGE',422);
 const started=Date.now();
 const sectionSchema=GUIDE_RESPONSE_SCHEMA.properties.sections;
 const schema={...GUIDE_RESPONSE_SCHEMA,properties:{...GUIDE_RESPONSE_SCHEMA.properties,command:{type:'string',enum:[guideCommand(source.title)]},sections:{...sectionSchema,items:{...sectionSchema.items,properties:{...sectionSchema.items.properties,sourceAnchor:{...sectionSchema.items.properties.sourceAnchor,enum:[...new Set(anchors)]}}}}}};
 const raw=await ai.run(MODEL,{messages,temperature:0.2,max_tokens:4096,response_format:{type:'json_schema',json_schema:schema}});
 return {guide:parseGuide(content(raw),dialect,anchors),tokens:safeUsage(raw),...tokenBreakdown(raw),latency_ms:Date.now()-started};
}
async function cachedUnit(db:DocsDatabase,ai:AiBinding|undefined,doc:GuideDoc,locale:string,prompt:string){
 const {source,dialect,anchors}=sourceOf(doc);
 const key=await guideCacheKey(source,dialect,locale,prompt,MODEL);
 const existing=await db.prepare('SELECT * FROM docs_guide_cache WHERE cache_key=?').bind(key).first<CacheRow>();
 if(existing?.guide_json)return {key,guide:decode(existing,dialect,anchors),tokens:existing.tokens,latency_ms:existing.latency_ms,state:'cached' as const,inputTokens:null,outputTokens:null};
 if(!ai)throw new GuideError('Workers AI binding indisponível','AI_BINDING_MISSING',503);
 // Check the full input before claiming a quota slot. Never silently slice the manual.
 if(new TextEncoder().encode(JSON.stringify(guideMessages(source,dialect,locale,prompt))).length>GUIDE_MAX_INPUT_BYTES)throw new GuideError('O manual inteiro excede o orçamento seguro de entrada. Use um capítulo oficial menor; nada foi truncado.','GUIDE_INPUT_TOO_LARGE',422);
 const now=Date.now(),lease=crypto.randomUUID();
 const claim=await db.prepare('INSERT INTO docs_guide_cache(cache_key,lease,retry_after,created_at) VALUES(?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET lease=excluded.lease,retry_after=excluded.retry_after WHERE docs_guide_cache.guide_json IS NULL AND docs_guide_cache.retry_after<=? RETURNING lease').bind(key,lease,now+600000,new Date(now).toISOString(),now).first<{lease:string}>();
 if(!claim){
  const latest=await db.prepare('SELECT * FROM docs_guide_cache WHERE cache_key=?').bind(key).first<CacheRow>();
  if(latest?.guide_json)return {key,guide:decode(latest,dialect,anchors),tokens:latest.tokens,latency_ms:latest.latency_ms,state:'cached' as const,inputTokens:null,outputTokens:null};
  throw new GuideError('Já existe uma geração em andamento ou em pausa após falha. Aguarde alguns minutos.','GUIDE_BUSY',429);
 }
 const day=new Date(now).toISOString().slice(0,10);
 // D1 serializes the single write statement, so parallel manuals cannot overspend the local quota.
 const slot=await db.prepare('INSERT INTO docs_guide_attempts(id,day) SELECT ?,? WHERE (SELECT COUNT(*) FROM docs_guide_attempts WHERE day=?)<? RETURNING id').bind(lease,day,day,DAILY_GUIDE_LIMIT).first<{id:string}>();
 if(!slot){
  await db.prepare('UPDATE docs_guide_cache SET retry_after=0 WHERE cache_key=? AND lease=?').bind(key,lease).run();
  throw new GuideError('Limite diário de novas gerações atingido (UTC). Guias em cache continuam disponíveis.','GUIDE_DAILY_LIMIT',429);
 }
 try{
  const result=await inferGuide(ai,source,dialect,locale,anchors,prompt);
  const saved=await db.prepare('UPDATE docs_guide_cache SET guide_json=?,tokens=?,latency_ms=?,retry_after=0 WHERE cache_key=? AND lease=? RETURNING cache_key').bind(JSON.stringify(result.guide),result.tokens,result.latency_ms,key,lease).first<{cache_key:string}>();
  if(!saved)throw Error('Generation lease expired');
  return {key,...result,state:'generated' as const};
 }catch(error){
  await db.prepare('UPDATE docs_guide_cache SET retry_after=? WHERE cache_key=? AND lease=?').bind(Date.now()+300000,key,lease).run();
  console.error('Docs guide inference',error instanceof Error?error.message:'unknown');
  if(error instanceof GuideError)throw error;
  throw new GuideError('A IA não devolveu um guia completo e válido. Nenhum conteúdo parcial foi salvo; aguarde antes de tentar novamente.','GUIDE_GENERATION_FAILED',502);
 }
}
async function cachedGuide(db:DocsDatabase,ai:AiBinding|undefined,doc:GuideDoc,locale:string,prompt:string){
 const {source,dialect,anchors}=sourceOf(doc);
 const key=await guideCacheKey(source,dialect,locale,prompt,MODEL);
 const existing=await db.prepare('SELECT * FROM docs_guide_cache WHERE cache_key=?').bind(key).first<CacheRow>();
 if(existing?.guide_json)return {key,guide:decode(existing,dialect,anchors),tokens:existing.tokens,latency_ms:existing.latency_ms,state:'cached' as const,usage:{calls:0,cacheHits:source.sections.filter(s=>s.body.trim()).length,totalTokens:0,inputTokens:0,outputTokens:0,latencyMs:0}};
 const units=source.sections.filter(s=>s.body.trim());
 const parts:ShellGuide[]=[];
 let tokens:number|null=0,latency=0,generated=false;
 const usage:{calls:number;cacheHits:number;totalTokens:number|null;inputTokens:number|null;outputTokens:number|null;latencyMs:number}={calls:0,cacheHits:0,totalTokens:0,inputTokens:0,outputTokens:0,latencyMs:0};
 for(const unit of units){
  const unitDoc={...doc,sections_json:JSON.stringify([unit])};
  const result=await cachedUnit(db,ai,unitDoc,locale,prompt+'\nProcess only the supplied source section. Do not invent other sections.');
  parts.push(result.guide);
  if(result.state==='generated'){
   usage.calls++;
   usage.inputTokens=usage.inputTokens===null||result.inputTokens===null?null:usage.inputTokens+result.inputTokens;
   usage.outputTokens=usage.outputTokens===null||result.outputTokens===null?null:usage.outputTokens+result.outputTokens;
   usage.totalTokens=usage.totalTokens===null||result.tokens===null?null:usage.totalTokens+result.tokens;
   usage.latencyMs+=result.latency_ms??0;
  }else usage.cacheHits++;
  tokens=tokens===null||result.tokens===null?null:tokens+result.tokens;
  latency+=result.latency_ms??0;
  generated ||= result.state==='generated';
 }
 const guide=parseGuide({command:guideCommand(source.title),dialect,summary:parts[0].summary,sections:parts.flatMap((part,i)=>part.sections.map((section,j)=>({...section,id:'section-'+(i+1)+'-'+(j+1)})))},dialect,anchors);
 await db.prepare('INSERT OR IGNORE INTO docs_guide_cache(cache_key,guide_json,lease,retry_after,tokens,latency_ms,created_at) VALUES(?,?,?,?,?,?,?)').bind(key,JSON.stringify(guide),crypto.randomUUID(),0,tokens,latency,new Date().toISOString()).run();
 return {key,guide,tokens,latency_ms:latency,state:generated?'generated' as const:'cached' as const,usage};
}
const selectDraft='SELECT d.*,c.guide_json,c.tokens,c.latency_ms FROM docs_guide_drafts d JOIN docs_guide_cache c ON c.cache_key=d.cache_key';
function serialize(row:DraftRow,doc:GuideDoc,publishedId:string|null):GuideDraft{
 const {guide_json,...meta}=row;
 const current=row.source_hash===doc.hash&&row.parser_revision===doc.parser_revision;
 const {dialect,anchors}=sourceOf(doc);
 // Historical drafts remain inspectable; only current drafts can be published.
 const raw:unknown=JSON.parse(guide_json);
 const guide=current?parseGuide(raw,dialect,anchors):parseGuide(raw,dialect,typeof raw==='object'&&raw!==null&&'sections' in raw&&Array.isArray(raw.sections)?raw.sections.map((s:unknown)=>typeof s==='object'&&s!==null&&'sourceAnchor' in s&&typeof s.sourceAnchor==='string'?s.sourceAnchor:''):[]);
 return {...meta,guide,current,published:row.id===publishedId};
}
async function getPublishedId(db:DocsDatabase,id:string,locale:string){return (await db.prepare('SELECT draft_id FROM docs_guide_publications WHERE document_id=? AND locale=?').bind(id,locale).first<{draft_id:string}>())?.draft_id??null;}
async function preview(db:DocsDatabase,ai:AiBinding|undefined,doc:GuideDoc,locale:string,prompt:PromptVersion){
 const r=await cachedGuide(db,ai,doc,locale,prompt.system_prompt);
 const key=[doc.id,locale,doc.hash,doc.parser_revision,prompt.version,r.key];
 await db.prepare('INSERT OR IGNORE INTO docs_guide_drafts(id,document_id,locale,source_hash,parser_revision,prompt_version,cache_key,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),...key,new Date().toISOString()).run();
 const row=await db.prepare(selectDraft+' WHERE d.document_id=? AND d.locale=? AND d.source_hash=? AND d.parser_revision=? AND d.prompt_version=? AND d.cache_key=?').bind(...key).first<DraftRow>();
 if(!row)throw Error('Missing guide draft');
 return {draft:serialize(row,doc,await getPublishedId(db,doc.id,locale)),state:r.state,usage:r.usage};
}
export async function handleGuide(request:Request,env:DocsEnv):Promise<Response>{
 const db=env.DOCS_DB;if(!db)return json({error:'Database unavailable'},503);
 const url=new URL(request.url),id=url.searchParams.get('id')||'',locale=url.searchParams.get('locale')||LOCALE;
 if(!id||id.length>250||!validLocale(locale))return json({error:'Invalid document or locale'},400);
 if(request.method!=='GET'&&request.method!=='POST')return json({error:'Method not allowed'},405);
 if(request.method==='POST'&&(!env.DOCS_SYNC_TOKEN||request.headers.get('authorization')!=='Bearer '+env.DOCS_SYNC_TOKEN))return json({error:'Unauthorized'},401);
 try{
  const doc=await findDoc(db,id);if(!doc)return json({error:'Document not found'},404);
  if(request.method==='POST')return json(await preview(db,env.AI,doc,locale,await activePrompt(db)));
  const published=await getPublishedId(db,id,locale);
  const row=published?await db.prepare(selectDraft+' WHERE d.id=? AND d.source_hash=? AND d.parser_revision=?').bind(published,doc.hash,doc.parser_revision).first<DraftRow>():null;
  return json({model:MODEL,guide:row?serialize(row,doc,published).guide:null},200,'public, max-age=60, stale-while-revalidate=120');
 }catch(error){return failure(error);}
}
export async function handleGuideAdmin(route:string,env:DocsEnv,body:Record<string,unknown>|null,url:URL):Promise<Response>{
 const db=env.DOCS_DB;if(!db)return json({error:'Database unavailable'},503);
 try{
 if(route==='guides'&&body===null){
  const id=url.searchParams.get('id')||'',locale=url.searchParams.get('locale')||LOCALE;
  if(!id||id.length>250||!validLocale(locale))return json({error:'Invalid document or locale'},400);
  const doc=await findDoc(db,id);if(!doc)return json({error:'Document not found'},404);
  const published=await getPublishedId(db,id,locale);
  const {results}=await db.prepare(selectDraft+' WHERE d.document_id=? AND d.locale=? ORDER BY d.created_at DESC LIMIT 30').bind(id,locale).all<DraftRow>();
  const version=Number(url.searchParams.get('version'));
  const prompt=Number.isInteger(version)&&version>0?await db.prepare('SELECT * FROM docs_prompt_versions WHERE version=?').bind(version).first<PromptVersion>():await activePrompt(db);
  const {source,dialect}=sourceOf(doc);
  const units=source.sections.filter(s=>s.body.trim());
  let completed=0;
  if(prompt){
   const fullKey=await guideCacheKey(source,dialect,locale,prompt.system_prompt,MODEL);
   const full=await db.prepare('SELECT guide_json FROM docs_guide_cache WHERE cache_key=?').bind(fullKey).first<CacheRow>();
   if(full?.guide_json)completed=units.length;
   else for(const unit of units){
    const key=await guideCacheKey({title:source.title,sections:[unit]},dialect,locale,prompt.system_prompt+'\nProcess only the supplied source section. Do not invent other sections.',MODEL);
    const row=await db.prepare('SELECT guide_json FROM docs_guide_cache WHERE cache_key=?').bind(key).first<CacheRow>();
    if(row?.guide_json)completed++;
   }
  }
  const quota=await db.prepare('SELECT COUNT(*) AS n FROM docs_guide_attempts WHERE day=?').bind(new Date().toISOString().slice(0,10)).first<{n:number}>();
  return json({drafts:results.map(r=>serialize(r,doc,published)),progress:{completed,total:units.length,dailyCalls:quota?.n??0,dailyLimit:DAILY_GUIDE_LIMIT}});
 }
 if(route==='guide-preview'&&body){
  const id=body.id,locale=body.locale??LOCALE,version=body.version;
  if(typeof id!=='string'||!id||id.length>250||!validLocale(locale)||typeof version!=='number'||!Number.isInteger(version))return json({error:'Invalid guide request'},400);
  const doc=await findDoc(db,id);if(!doc)return json({error:'Document not found'},404);
  const prompt=await db.prepare('SELECT * FROM docs_prompt_versions WHERE version=? AND version>=(SELECT version FROM docs_guide_prompt_baseline WHERE singleton=1)').bind(version).first<PromptVersion>();if(!prompt)return json({error:'Prompt version not found'},404);
  return json(await preview(db,env.AI,doc,locale,prompt));
 }
 if(route==='guide-publish'&&body){
  if(typeof body.id!=='string'||body.id.length>100)return json({error:'Invalid guide draft'},400);
  const row=await db.prepare(selectDraft+' WHERE d.id=?').bind(body.id).first<DraftRow>();if(!row)return json({error:'Draft not found'},404);
  const doc=await findDoc(db,row.document_id);if(!doc||doc.hash!==row.source_hash||doc.parser_revision!==row.parser_revision)return json({error:'A fonte mudou. Gere uma nova prévia.'},409);
  serialize(row,doc,null);
  const now=new Date().toISOString();
  await db.batch([
   db.prepare('INSERT INTO docs_guide_publications(document_id,locale,draft_id) SELECT d.document_id,d.locale,d.id FROM docs_guide_drafts d JOIN docs_documents s ON s.id=d.document_id AND s.hash=d.source_hash AND s.parser_revision=d.parser_revision WHERE d.id=? ON CONFLICT(document_id,locale) DO UPDATE SET draft_id=excluded.draft_id').bind(row.id),
   db.prepare('UPDATE docs_guide_drafts SET published_at=? WHERE id=? AND EXISTS(SELECT 1 FROM docs_documents s WHERE s.id=docs_guide_drafts.document_id AND s.hash=docs_guide_drafts.source_hash AND s.parser_revision=docs_guide_drafts.parser_revision)').bind(now,row.id)
  ]);
  if(await getPublishedId(db,doc.id,row.locale)!==row.id)return json({error:'Source changed; generate another preview'},409);
  return json({published:true,id:row.id});
 }
 return json({error:'Not found'},404);
 }catch(error){return failure(error);}
}
export async function handleGuideSmoke(request:Request,env:DocsEnv):Promise<Response>{
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 if(!env.DOCS_SYNC_TOKEN||request.headers.get('authorization')!=='Bearer '+env.DOCS_SYNC_TOKEN)return json({error:'Unauthorized'},401);
 if(!env.DOCS_DB||!env.AI)return json({error:'Missing deployed binding',code:'AI_BINDING_MISSING'},503);
 try{
  const doc=await findDoc(env.DOCS_DB,'bash/arrays');if(!doc)throw new GuideError('Missing smoke fixture','GUIDE_SMOKE_FIXTURE_MISSING',503);
  const result=await cachedGuide(env.DOCS_DB,env.AI,doc,LOCALE,GUIDE_SYSTEM_PROMPT);
  // Second request must hit the persistent cache and never call inference.
  const again=await cachedGuide(env.DOCS_DB,undefined,doc,LOCALE,GUIDE_SYSTEM_PROMPT);
  return json({ok:true,model:MODEL,sections:result.guide.sections.length,examples:result.guide.sections.reduce((n,s)=>n+s.examples.length,0),tokens:result.tokens,latency_ms:result.latency_ms,state:result.state,cache_verified:again.state==='cached',cache_persisted:true,published:false});
 }catch(error){return failure(error);}
}
