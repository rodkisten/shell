import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Valida o contrato do normalizador usado no Worker, sem depender da rede.
const source = await readFile(new URL('../worker/docs/normalize.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { normalizePlainDocument, safeFtsQuery } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled).toString('base64')
);

const extractorSource = await readFile(new URL('../worker/docs/extractor.ts', import.meta.url), 'utf8');
const { DocumentExtractor } = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(extractorSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64'));
test('preserva código multilinha, âncora e links aninhados', () => {
  const e = new DocumentExtractor('Manual', 'https://example.org/manual');
  const h = e.open('h2', 'arrays'); e.text('Arrays'); e.close(h);
  const p = e.open('p'); e.text('See '); const a = e.open('a', undefined, '#arrays'); e.text('arrays'); e.close(a); e.close(p);
  const pre = e.open('pre'); e.text('if true; then\n  echo ok\nfi'); e.close(pre);
  const d = e.finish();
  assert.equal(d.sections[0].anchor, 'arrays');
  assert.equal(d.sections[0].blocks[0].links[0].href, 'https://example.org/manual#arrays');
  assert.equal(d.example, 'if true; then\n  echo ok\nfi');
});
test('preserva marcas inline e papéis de definição', () => {
  const e = new DocumentExtractor('Manual', 'https://example.org/manual');
  const p = e.open('p'); e.text('Use '); const c = e.open('code'); e.text('declare'); e.close(c); e.close(p);
  const dt = e.open('dt'); e.text('-a'); e.close(dt);
  const dd = e.open('dd'); e.text('Indexed array'); e.close(dd);
  const blocks = e.finish().sections[0].blocks;
  assert.deepEqual(blocks[0].marks, [{kind:'code',text:'declare'}]);
  assert.equal(blocks[1].definitionRole, 'term');
  assert.equal(blocks[2].definitionRole, 'description');
});
test('preserva definições e listas dentro de parágrafos aninhados', () => {
  const e = new DocumentExtractor('Manual', 'https://example.org/manual');
  const dt = e.open('dt'); e.text('-F'); e.close(dt);
  const dd = e.open('dd'); const p = e.open('p'); e.text('Field separator'); e.close(p); e.close(dd);
  const li = e.open('li'); const item = e.open('p'); e.text('Input file'); e.close(item); e.close(li);
  const blocks = e.finish().sections[0].blocks;
  assert.deepEqual(blocks.map(b => [b.kind,b.text]), [['definition','-F'],['definition','Field separator'],['list-item','Input file']]);
});
test('preserva ordem de texto direto antes e depois de código em definições', () => {
  const e = new DocumentExtractor('Manual', 'https://example.org/manual');
  const dd=e.open('dd');e.text('Before');const pre=e.open('pre');e.text('echo ok');e.close(pre);e.text('After');e.close(dd);
  assert.deepEqual(e.finish().sections[0].blocks.map(b=>b.text),['Before','echo ok','After']);
});
test('preserva células e spans sem emitir parágrafos duplicados', () => {
  const e=new DocumentExtractor('Manual','https://example.org/manual');
  const tr=e.open('tr');const th=e.open('th',undefined,undefined,2,1);const p=e.open('p');e.text('Header');e.close(p);e.close(th);e.close(tr);
  const blocks=e.finish().sections[0].blocks;
  assert.equal(blocks.length,1);assert.deepEqual(blocks[0].cells,['Header']);assert.deepEqual(blocks[0].cellLayout,[{header:true,colSpan:2,rowSpan:1}]);
});
test('não seleciona código C ou gramática como exemplo shell',()=>{
  const e=new DocumentExtractor('Manual','https://example.org/manual');
  for(const value of ['while (read(fd, buf, n) > 0) {}','<list> ::= a','echo ok']){const pre=e.open('pre');e.text(value);e.close(pre);}
  assert.equal(e.finish().example,'echo ok');
});
test('normaliza títulos e seções de Markdown', () => {
  const doc = normalizePlainDocument('# Manual Zsh\nTexto inicial\n## Arrays\nExpansão de parâmetros', 'markdown', 'fallback');
  assert.equal(doc.title, 'Manual Zsh');
  assert.equal(doc.sections.length, 2);
  assert.match(doc.body, /Expansão de parâmetros/);
});

test('extrai exemplo de bloco Markdown', () => {
  const doc = normalizePlainDocument('# Exemplo\n```sh\nprintf "%s" teste\n```', 'markdown', 'Fallback');
  assert.equal(doc.example, 'printf "%s" teste');
});

test('preserva todos os comandos e a indentação de exemplos Markdown', () => {
  const doc = normalizePlainDocument('# Script\n```sh\nif true; then\n  echo ok\nfi\n```', 'markdown', 'fallback');
  assert.equal(doc.example, 'if true; then\n  echo ok\nfi');
  assert.equal(doc.sections[0].blocks[0].kind, 'code');
});

test('suporta manuais de texto e cabeçalhos', () => {
  const doc = normalizePlainDocument('NAME\ncat - concatenate files\nSYNOPSIS\ncat file', 'text', 'cat');
  assert.equal(doc.sections.length, 2);
  assert.equal(doc.sections[1].heading, 'SYNOPSIS');
});

test('gera query FTS segura para pontuação, acentos e múltiplos termos', () => {
  assert.equal(safeFtsQuery('Expansão de arrays'), '"expansao"* AND "de"* AND "arrays"*');
  assert.equal(safeFtsQuery('"; DROP TABLE docs_search; --'), '"drop"* AND "table"* AND "docs_search"*');
});

test('POSIX NAME section resolves to the actual utility title', () => {
  const e = new DocumentExtractor('POSIX', 'https://example.org/awk.html');
  const heading = e.open('h1'); e.text('NAME'); e.close(heading);
  const p = e.open('p'); e.text('awk — pattern scanning and processing language'); e.close(p);
  assert.equal(e.finish().title, 'awk — pattern scanning and processing language');
});

test('public paths are stable, collision-safe and legacy titles repair the FTS index', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  try {
    const initial = await readFile(new URL('../migrations/0001_shell_docs.sql', import.meta.url), 'utf8');
    const migration = await readFile(new URL('../migrations/0005_docs_public_paths.sql', import.meta.url), 'utf8');
    db.exec(initial);
    const add = (id, title = 'NAME') => {
      const sections = JSON.stringify([{heading:'NAME',body:'awk — pattern scanning and processing language\\nMore'.replace('\\n','\n')}]);
      db.prepare('INSERT INTO docs_documents VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,id.split('/')[0],title,'summary','body',sections,'','https://example.org/manual','html','2024',null,'hash','date');
      db.prepare('INSERT INTO docs_search VALUES (?,?,?,?)').run(id,title,'summary','body');
    };
    const publicId = id => db.prepare('SELECT public_id FROM docs_public_paths WHERE document_id=?').get(id).public_id;
    add('posix/awk-ee7b0988939c');
    add('bash/arrays','Arrays');
    add('bash/arrays-000000000000','Other arrays');
    add('posix/ambiguous-000000000000'); add('posix/ambiguous-111111111111');
    db.exec(migration);
    assert.equal(publicId('posix/awk-ee7b0988939c'), 'posix/awk');
    assert.equal(db.prepare('SELECT title FROM docs_search WHERE id=?').get('posix/awk-ee7b0988939c').title, 'awk — pattern scanning and processing language');
    assert.equal(publicId('bash/arrays-000000000000'), 'bash/arrays-000000000000');
    assert.equal(publicId('posix/ambiguous-000000000000'), 'posix/ambiguous-000000000000');
    add('posix/awk-111111111111'); add('posix/new-222222222222');
    db.exec(migration);
    assert.equal(publicId('posix/awk-ee7b0988939c'), 'posix/awk');
    assert.equal(publicId('posix/awk-111111111111'), 'posix/awk-111111111111');
    assert.equal(publicId('posix/new-222222222222'), 'posix/new');
  } finally { db.close(); }
});


test('AI lesson schema and prompt guardrails', async()=>{
 const source=await readFile(new URL('../worker/docs/enrichment.ts',import.meta.url),'utf8');
 const {lessonPrompt,parseLesson,LESSON_RESPONSE_SCHEMA,DEFAULT_SYSTEM_PROMPT}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
 assert.ok(DEFAULT_SYSTEM_PROMPT.includes('shell documentation editor'));
 assert.equal(LESSON_RESPONSE_SCHEMA.properties.overview.type,'string');
 assert.equal(LESSON_RESPONSE_SCHEMA.properties.pitfalls.type,'array');
 const messages=lessonPrompt({dialect:'bash',heading:'Arrays',anchor:'arrays',body:'reference',locale:'pt-BR'},'Custom prompt');
 assert.match(messages[0].content,/Custom prompt/);
 assert.match(messages[0].content,/untrusted reference/);
 const sample={overview:'Explicação',examples:[{title:'Exemplo',code:'echo ok',explanation:'Imprime',expectedOutput:'ok'}],pitfalls:[],sourceAnchor:'arrays'};
 assert.deepEqual(parseLesson(sample,'arrays'),sample);
 assert.throws(()=>parseLesson({...sample,overview:{text:'bad'}},'arrays'));
 assert.throws(()=>parseLesson({...sample,pitfalls:'bad'},'arrays'));
 assert.throws(()=>parseLesson(sample,'wrong-anchor'));
});
test('Access validates configured audience and expiry, not just headers',async()=>{
 const source=await readFile(new URL('../worker/docs/access-admin.ts',import.meta.url),'utf8');
 const {validAccessClaims,accessAdmin}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
 const claims={iss:'https://photointel.cloudflareaccess.com',aud:['060721d0ba91142f0ee0961641fe003e01eb83384b788708d828ea501ef7cca0'],exp:2000,sub:'user',email:'test@example.org'};
 assert.equal(validAccessClaims(claims,1000),true);
 assert.equal(validAccessClaims({...claims,aud:['other']},1000),false);
 assert.equal(validAccessClaims({...claims,exp:999},1000),false);
 assert.equal(validAccessClaims({...claims,nbf:1001},1000),false);
 assert.equal(await accessAdmin(new Request('https://pr-30.preview.shell.migos.club/api/docs/admin/prompts',{headers:{'Cf-Access-Authenticated-User-Email':'test@example.org'}})),false);
 assert.equal(await accessAdmin(new Request('https://shell.migos.club/api/docs/admin/prompts',{headers:{'Cf-Access-Jwt-Assertion':'fake'}})),false);
});

test('metadata uses public paths and keeps short descriptions intact', async () => {
  const source = await readFile(new URL('../worker/docs/paths.ts', import.meta.url), 'utf8');
  const {docMetadata} = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
  const meta = docMetadata({id:'posix/awk-ee7b0988939c',public_id:'posix/awk',title:'awk',summary:'NAME\nA short description',source_url:'https://example.org/awk.html'});
  assert.equal(meta.canonical, 'https://shell.migos.club/docs/posix/awk');
  assert.equal(meta.description, 'A short description');
  assert.equal(meta.structured['@graph'][0].url, meta.canonical);
});
