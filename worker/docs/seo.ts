import type { DocsEnv } from './service';
import type { ParsedSection } from './normalize';
import { sectionAnchors } from './anchors';
import { docPath as path, docsOrigin as origin, docIdPattern, docMetadata, type PublicDoc } from './paths';
type Env = DocsEnv & { ASSETS: { fetch(request: Request): Promise<Response> } };
type Doc = PublicDoc & {source_version:string;dialect:string;sections_json:string;checked_at:string};
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
const safeUrl=(value:string)=>/^https?:\/\//i.test(value)?esc(value):'#';
function renderBlocks(section:ParsedSection):string {
  if(!section.blocks?.length)return '<p>'+esc(section.body)+'</p>';
  let html='',table=false;
  for(const block of section.blocks){
    if(block.kind==='table-row'){
      if(!table){html+='<table><tbody>';table=true;}
      html+='<tr>'+(block.cells??[block.text]).map((cell,i)=>{
        const layout=block.cellLayout?.[i];
        const tag=layout?.header?'th':'td';
        const span=(value:number|undefined)=>Math.max(1,Math.min(100,Math.floor(value||1)));
        return '<'+tag+' colspan="'+span(layout?.colSpan)+'" rowspan="'+span(layout?.rowSpan)+'">'+esc(cell)+'</'+tag+'>';
      }).join('')+'</tr>';
      continue;
    }
    if(table){html+='</tbody></table>';table=false;}
    html+=block.kind==='code'?'<pre><code>'+esc(block.text)+'</code></pre>':'<p>'+esc(block.text)+'</p>';
  }
  return html+(table?'</tbody></table>':'');
}
function article(doc:Doc) {
  const sections=JSON.parse(doc.sections_json) as ParsedSection[];
  const anchors=sectionAnchors(sections);
  return '<main><nav aria-label="Breadcrumb"><a href="/docs">Shell Docs</a> / <a href="/docs?dialect='+esc(doc.dialect)+'">'+esc(doc.dialect.toUpperCase())+'</a> / <span aria-current="page">'+esc(doc.title)+'</span></nav><article><h1>'+esc(doc.title)+'</h1><nav aria-label="On this page"><ul>'+sections.map((s,i)=>'<li><a href="#'+esc(anchors[i])+'">'+esc(s.heading)+'</a></li>').join('')+'</ul></nav>'+sections.map((s,i)=>{
    const level=Math.max(2,Math.min(6,s.level??2));
    return '<section id="'+esc(anchors[i])+'"><span id="section-'+i+'"></span><h'+level+'>'+esc(s.heading)+'</h'+level+'>'+renderBlocks(s)+'</section>';
  }).join('')+'<p><a href="'+safeUrl(doc.source_url)+'">Original documentation</a></p></article></main>';
}
export async function renderDocsRoute(request:Request,env:Env):Promise<Response>{
  const url=new URL(request.url);
  const preview=url.hostname!=='shell.migos.club';
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
  const headers=new Headers({'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  if(preview)headers.set('X-Robots-Tag','noindex, nofollow');
  const respond=(body:string,status=200)=>new Response(request.method==='HEAD'?null:body,{status,headers});
  if(url.pathname==='/robots.txt'){
    headers.set('Content-Type','text/plain; charset=utf-8');
    return respond(preview?'User-agent: *\nDisallow: /\n':'User-agent: *\nAllow: /docs\nSitemap: '+origin+'/sitemap.xml\n');
  }
  const studioPath=url.pathname.replace(/\/$/,'');
  if(studioPath==='/docs/extractor'||studioPath==='/docs/studio/ai'){
    // Fetch the canonical asset internally, not /index.html (which redirects to /).
    // Never expose an asset redirect to the browser: the client router needs the original URL.
    const asset=await env.ASSETS.fetch(new Request(new URL('/',url),{method:'GET'}));
    headers.set('X-Robots-Tag','noindex, nofollow');
    if(!asset.ok)return respond('Studio unavailable',503);
    const title=studioPath==='/docs/studio/ai'?'AI Studio':'Extractor Studio';
    let html=await asset.text();
    html=html.replace(/<style>\s*\*\s*\{[\s\S]*?<\/style>/i,'').replace(/<script>\s*(?:if\s*\([^\n]*\)\s*\{\s*)?const isGraphGesture[\s\S]*?<\/script>/i,'');
    html=html.replace(/<title[^>]*>[\s\S]*?<\/title>/gi,'').replace(/<meta\b[^>]*name=["'](?:viewport|robots|description)["'][^>]*>/gi,'');
    html=html.replace(/<\/head>/i,()=>'<title>'+title+' | Shell Docs</title><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex,nofollow"></head>');
    html=html.replace(/<div id="root"\s*>\s*<\/div>/i,()=>'<div id="root"><main><h1>'+title+'</h1><p role="status">Carregando…</p></main></div>');
    return respond(html);
  }
  if(!env.DOCS_DB)return respond('Documentation index unavailable',503);
  const db=env.DOCS_DB;
  if(url.pathname==='/sitemap.xml'){
    headers.set('Content-Type','application/xml; charset=utf-8');
    const {results}=await db.prepare('SELECT public_id FROM docs_public_paths ORDER BY public_id').bind().all<Pick<Doc,'public_id'>>();
    return respond('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+origin+'/docs</loc></url>'+results.map(d=>'<url><loc>'+esc(origin+path(d.public_id))+'</loc></url>').join('')+'</urlset>');
  }
  const index=url.pathname.replace(/\/$/,'')==='/docs';
  let id='';
  try { id=decodeURIComponent(url.pathname.slice(6).replace(/\/$/,'')); } catch { /* Invalid URL: return 404 below. */ }
  const doc=index||!docIdPattern.test(id)?null:await db.prepare("SELECT d.id,p.public_id,d.title,d.summary,d.source_url,d.source_version,d.dialect,d.sections_json,d.checked_at FROM docs_documents d JOIN docs_public_paths p ON p.document_id=d.id WHERE d.id=? OR p.public_id=? ORDER BY d.id=? DESC LIMIT 1").bind(id,id,id).first<Doc>();
  if(doc && url.pathname!==path(doc.public_id)) {
    headers.set('Location',path(doc.public_id)+url.search);
    return respond('',308);
  }
  if(!index&&!doc)return respond('<!doctype html><html><head><title>Document not found</title><meta name="robots" content="noindex"></head><body><h1>Document not found</h1><a href="/docs">Shell Docs</a></body></html>',404);
  const {canonical,title,description,structured: graph}=docMetadata(doc);
  const structured=graph?'<script id="docs-jsonld" type="application/ld+json">'+JSON.stringify(graph).replace(/</g,'\\u003c')+'</script>':'';
  const meta='<title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:type" content="'+(doc?'article':'website')+'"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(description)+'">'+structured+(preview?'<meta name="robots" content="noindex,nofollow">':'');
  const asset=await env.ASSETS.fetch(new Request(new URL('/index.html',url),{method:'GET'}));
  if(!asset.ok)return respond('Application unavailable',503);
  let html=await asset.text();
  html=html.replace(/<style>\s*\*\s*\{[\s\S]*?<\/style>/i,'').replace(/<script>\s*(?:if\s*\([^\n]*\)\s*\{\s*)?const isGraphGesture[\s\S]*?<\/script>/i,'');
  html=html.replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+|viewport)["'][^>]*>/gi,'').replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi,'');
  html=html.replace(/<\/head>/i,'<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head>');
  html=html.replace(/<title[^>]*>[\s\S]*?<\/title>/gi,'').replace(/<\/head>/i,()=>meta+'</head>');
  let content: string;
  if(doc) content=article(doc);
  else {
    const {results}=await db.prepare('SELECT p.public_id,d.title,d.dialect FROM docs_documents d JOIN docs_public_paths p ON p.document_id=d.id ORDER BY d.dialect,d.title').bind().all<Pick<Doc,'public_id'|'title'|'dialect'>>();
    content='<main><h1>Shell Docs</h1><p>'+esc(description)+'</p><nav aria-label="Documentation">'+['zsh','bash','posix'].map(dialect=>'<section><h2>'+dialect.toUpperCase()+'</h2><ul>'+results.filter(d=>d.dialect===dialect).map(d=>'<li><a href="'+esc(path(d.public_id))+'">'+esc(d.title)+'</a></li>').join('')+'</ul></section>').join('')+'</nav></main>';
  }
  html=html.replace(/<div id="root"\s*>\s*<\/div>/i,()=>'<div id="root">'+content+'</div>');
  return respond(html);
}
