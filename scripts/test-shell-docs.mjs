import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Transpile the pure search module without adding runtime dependencies.
const source = await readFile(new URL('../src/docs/search.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { searchDocs, normalizeSearch } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const docs = [
  { id: 'zsh/expansion', title: 'Expansão', summary: 'Parâmetros', category: 'Sintaxe', keywords: ['flags'], dialects: ['zsh'] },
  { id: 'bash/arrays', title: 'Arrays', summary: 'Variáveis', category: 'Sintaxe', keywords: ['expansão'], dialects: ['bash'] },
];
test('normalizes accents and case', () => assert.equal(normalizeSearch(' EXPANSÃO '), 'expansao'));
test('ranks title before keywords', () => assert.equal(searchDocs(docs, 'expansao')[0].id, 'zsh/expansion'));
test('filters dialect', () => assert.deepEqual(searchDocs(docs, 'expansao', 'bash').map(d => d.id), ['bash/arrays']));
test('requires all query terms', () => assert.equal(searchDocs(docs, 'expansao nonexistent').length, 0));
test('empty query returns all entries', () => assert.equal(searchDocs(docs, '').length, 2));
