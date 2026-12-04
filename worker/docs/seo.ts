import type { DocsEnv } from './service';
import type { ParsedSection } from './normalize';
import { sectionAnchors } from './anchors';
type Env = DocsEnv & { ASSETS: { fetch(request: Request): Promise<Response> } };
type Doc = {id:string;title:string;summary:string;source_url:string;source_version:string;dialect:string;sections_json:string;checked_at:string};
const origin='https://shell.migos.club';
const esc=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));
const path=(id:string)=>'/docs/'+id.split('/').map(encodeURIComponent).join('/');
const safeUrl=(value:string)=>/^https?:\/\//i.test(value)?esc(value):'#';
function article(doc:Doc) {
  const sections=JSON.parse(doc.sections_json) as ParsedSection[];
  const anchors=sectionAnchors(sections);
  return '<main><nav><a href="/docs">Shell Docs</a> / '+esc(doc.dialect)+'</nav><article><h1>'+esc(doc.title)+'</h1>'+sections.map((s,i)=>{
    const level=Math.max(2,Math.min(6,s.level??2));
    return '<section id="'+esc(anchors[i])+'"><span id="section-'+i+'"></span><h'+level+'>'+esc(s.heading)+'</h'+level+'>'+((s.blocks?.length?s.blocks.map(b=>b.kind==='code'?'<pre><code>'+esc(b.text)+'</code></pre>':b.kind==='table-row'?'<table><tbody><tr>'+(b.cells??[b.text]).map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr></tbody></table>':'<p>'+esc(b.text)+'</p>').join(''):'<p>'+esc(s.body)+'</p>'))+'</section>';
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
  if(url.pathname.replace(/\/$/,'')==='/docs/extractor')return env.ASSETS.fetch(new Request(new URL('/index.html',url),request));
  if(!env.DOCS_DB)return respond('Documentation index unavailable',503);
  const db=env.DOCS_DB;
  if(url.pathname==='/sitemap.xml'){
    headers.set('Content-Type','application/xml; charset=utf-8');
    const {results}=await db.prepare('SELECT id,checked_at FROM docs_documents ORDER BY id').bind().all<Pick<Doc,'id'|'checked_at'>>();
    return respond('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+origin+'/docs</loc></url>'+results.map(d=>'<url><loc>'+esc(origin+path(d.id))+'</loc></url>').join('')+'</urlset>');
  }
  const index=url.pathname.replace(/\/$/,'')==='/docs';
  const id=url.pathname.slice(6).replace(/\/$/,'');
  const doc=index?null:await db.prepare("SELECT id,title,summary,source_url,source_version,dialect,sections_json,checked_at FROM docs_documents WHERE id=? OR (substr(id,1,length(id)-13)=? AND substr(id,-13,1)='-' AND length(substr(id,-12))=12 AND substr(id,-12) NOT GLOB '*[^0-9a-f]*' AND (SELECT count(*) FROM docs_documents x WHERE x.id=? OR substr(x.id,1,length(x.id)-13)=?)=1) ORDER BY id=? DESC LIMIT 1").bind(id,id,id,id,id).first<Doc>();
  if(doc && url.pathname!==path(doc.id)) return new Response(null,{status:308,headers:{Location:path(doc.id)+url.search,'Cache-Control':'no-store'}});
  if(!index&&!doc)return respond('<!doctype html><html><head><title>Document not found</title><meta name="robots" content="noindex"></head><body><h1>Document not found</h1><a href="/docs">Shell Docs</a></body></html>',404);
  const canonical=origin+(doc?path(doc.id):'/docs');
  const title=(doc?doc.title.replace(/^\d+(?:\.\d+)*\s+/,'')+' | ':'')+'Shell Docs';
  const description=(doc?.summary?.replace(/^.*?\n+/, '').replace(/^\s*\d+(?:\.\d+)*\s+Description\s*/i,'').replace(/\s+/g,' ').trim() || 'Official Zsh, Bash and POSIX shell documentation.').slice(0,160).replace(/\s+\S*$/,'');
  const structured=doc?'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':[{'@type':'TechArticle',headline:doc.title,description,url:canonical,isBasedOn:doc.source_url},{'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Shell Docs',item:origin+'/docs'},{'@type':'ListItem',position:2,name:doc.title,item:canonical}]}]}).replace(/</g,'\\u003c')+'</script>':'';
  const meta='<title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:type" content="'+(doc?'article':'website')+'"><meta name="twitter:card" content="summary">'+structured+(preview?'<meta name="robots" content="noindex,nofollow">':'');
  const asset=await env.ASSETS.fetch(new Request(new URL('/index.html',url),{method:'GET'}));
  if(!asset.ok)return respond('Application unavailable',503);
  let html=await asset.text();
  html=html.replace(/<style>\s*\*\s*\{[\s\S]*?<\/style>/i,'').replace(/<script>\s*(?:if\s*\([^\n]*\)\s*\{\s*)?const isGraphGesture[\s\S]*?<\/script>/i,'');
  html=html.replace(/<meta\b[^>]*(?:name|property)=["'](?:description|robots|og:[^"']+|twitter:[^"']+|viewport)["'][^>]*>/gi,'').replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi,'');
  html=html.replace(/<\/head>/i,'<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head>');
  html=html.replace(/<title[^>]*>[\s\S]*?<\/title>/gi,'').replace(/<\/head>/i,()=>meta+'</head>');
  const content=doc?article(doc):'<main><h1>Shell Docs</h1><p>'+esc(description)+'</p><nav>'+ (await db.prepare('SELECT id,title FROM docs_documents ORDER BY title').bind().all<Pick<Doc,'id'|'title'>>()).results.map(d=>'<p><a href="'+esc(path(d.id))+'">'+esc(d.title)+'</a></p>').join('')+'</nav></main>';
  html=html.replace(/<div id="root"\s*>\s*<\/div>/i,()=>'<div id="root">'+content+'</div>');
  return respond(html);
}
