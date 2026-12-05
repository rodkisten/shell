import type { ShellDialect, ShellDoc } from './catalog';

export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
}

export function searchDocs(
  docs: readonly ShellDoc[],
  query: string,
  dialect: ShellDialect | 'all' = 'all',
): ShellDoc[] {
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return docs
    .filter((doc) => dialect === 'all' || doc.dialects.includes(dialect))
    .map((doc) => {
      const title = normalizeSearch(doc.title);
      const words = normalizeSearch([doc.summary, doc.category, ...doc.keywords].join(' '));
      const id = normalizeSearch(doc.id);
      let score = 0;
      for (const term of terms) {
        if (title === term || id.endsWith('/' + term)) score += 12;
        else if (title.includes(term)) score += 6;
        else if (id.includes(term)) score += 4;
        else if (words.includes(term)) score += 2;
        else return null;
      }
      return { doc, score };
    })
    .filter((entry): entry is { doc: ShellDoc; score: number } => entry !== null)
    .sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title, 'pt-BR'))
    .map(({ doc }) => doc);
}
