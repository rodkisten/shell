export type DocsFormat = 'html' | 'markdown' | 'text';
export type ParsedBlock = { kind: 'code' | 'table-row' | 'list-item' | 'definition' | 'paragraph'; text: string; links: { label: string; href: string }[]; cells?: string[] };
export type ParsedSection = { heading: string; body: string; anchor?: string; level?: number; blocks?: ParsedBlock[] };
export type ParsedDocument = { title: string; summary: string; body: string; sections: ParsedSection[]; example: string };

export function normalizePlainDocument(input: string, format: Exclude<DocsFormat, 'html'>, fallbackTitle: string): ParsedDocument {
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const sections: ParsedSection[] = [];
  let heading = fallbackTitle;
  let buffer: string[] = [];
  let example = '';
  let fenced = false;
  const flush = () => {
    const body = buffer.join('\n').trim().slice(0, 30000);
    if (body) sections.push({ heading, body });
    buffer = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (format === 'markdown' && /^\s*```/.test(line)) {
      fenced = !fenced;
      continue;
    }
    const nextHeading = !fenced && (format === 'markdown'
      ? /^#{1,6}\s+(.+)$/.exec(line)?.[1]
      : /^[A-Z][A-Z\s-]{3,}$/.test(line.trim()) ? line.trim() : undefined);
    if (nextHeading) {
      flush();
      heading = nextHeading.trim();
      continue;
    }
    if (fenced && !example) example = line;
    if (!/^\s*<!--/.test(line)) buffer.push(line);
  }
  flush();
  const body = sections.map(s => s.heading + '\n' + s.body).join('\n\n').slice(0, 180000);
  const title = sections[0]?.heading || fallbackTitle;
  return { title, summary: body.slice(0, 320), body, sections, example };
}

export function safeFtsQuery(query: string): string {
  const terms = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .match(/[\p{L}\p{N}_+-]+/gu)?.filter(term => /[\p{L}\p{N}_]/u.test(term)).slice(0, 8) ?? [];
  return terms.map(term => '"' + term.replace(/"/g, '') + '"*').join(' AND ');
}
