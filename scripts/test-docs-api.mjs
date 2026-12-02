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

test('suporta manuais de texto e cabeçalhos', () => {
  const doc = normalizePlainDocument('NAME\ncat - concatenate files\nSYNOPSIS\ncat file', 'text', 'cat');
  assert.equal(doc.sections.length, 2);
  assert.equal(doc.sections[1].heading, 'SYNOPSIS');
});

test('gera query FTS segura para pontuação, acentos e múltiplos termos', () => {
  assert.equal(safeFtsQuery('Expansão de arrays'), '"expansao"* AND "de"* AND "arrays"*');
  assert.equal(safeFtsQuery('"; DROP TABLE docs_search; --'), '"drop"* AND "table"* AND "docs_search"*');
});
