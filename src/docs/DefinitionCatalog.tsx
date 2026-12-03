import { useMemo, useState } from 'react';

type Section = { heading: string; blocks?: { text: string; definitionRole?: string }[] };
export function DefinitionCatalog({ sections }: { sections: Section[] }) {
  const [query, setQuery] = useState('');
  const entries = useMemo(() => sections.flatMap((section, sectionIndex) => {
    const result: { term: string; description: string; section: string; sectionIndex: number }[] = [];
    let terms: string[] = [];
    let descriptions: string[] = [];
    const flush = () => {
      if (terms.length) result.push({ term: terms.join('\n'), description: descriptions.join('\n\n'), section: section.heading, sectionIndex });
      terms = []; descriptions = [];
    };
    for (const block of section.blocks ?? []) {
      if (block.definitionRole === 'term') {
        if (descriptions.length) flush();
        terms.push(block.text);
      } else if (block.definitionRole === 'description' && terms.length) descriptions.push(block.text);
      else flush();
    }
    flush();
    return result;
  }), [sections]);
  const filtered = entries.filter(entry => (entry.term + ' ' + entry.description + ' ' + entry.section).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="extractor-reference"><label htmlFor="reference-query">Filtrar termos e descrições</label><input id="reference-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Ex.: bindkey, emacs, -F"/><p role="status">{filtered.length} de {entries.length} definições</p>{filtered.map((entry, index) => <details key={entry.sectionIndex + ':' + index + ':' + entry.term}><summary><code>{entry.term}</code><small>{entry.section}</small></summary><p>{entry.description || 'Sem descrição associada na extração.'}</p></details>)}{!filtered.length && <p>Nenhuma definição encontrada.</p>}</div>;
}
