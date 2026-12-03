import { useState } from 'react';
import type { ReferenceEntry } from '../../worker/docs/reference';

const labels = { flag: 'Flags', widget: 'Widgets', keymap: 'Keymaps', modifier: 'Modificadores', parameter: 'Parâmetros', definition: 'Definições' };
export function DefinitionCatalog({ entries }: { entries: ReferenceEntry[] }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const filtered = entries.filter(entry => (kind === 'all' || entry.kind === kind) && (entry.terms.join(' ') + ' ' + entry.description + ' ' + entry.section).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="extractor-reference"><label htmlFor="reference-query">Filtrar termos e descrições</label><input id="reference-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ex.: bindkey, emacs, -F"/><label htmlFor="reference-kind">Categoria</label><select id="reference-kind" value={kind} onChange={event => setKind(event.target.value)}><option value="all">Todas</option>{Object.entries(labels).map(([key,label]) => <option key={key} value={key}>{label} ({entries.filter(entry => entry.kind === key).length})</option>)}</select><p role="status">{filtered.length} de {entries.length} definições</p>{filtered.map((entry, index) => <details key={index + ':' + entry.terms.join(':')}><summary><code>{entry.terms.join('\n')}</code><small>{labels[entry.kind]} · {entry.section}</small></summary><p>{entry.description || 'Sem descrição associada na extração.'}</p></details>)}{!filtered.length && <p>Nenhuma definição encontrada.</p>}</div>;
}
