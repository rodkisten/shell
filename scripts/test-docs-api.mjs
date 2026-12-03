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
