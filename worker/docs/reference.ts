import type { ParsedSection } from './normalize';

export type ReferenceKind = 'flag' | 'widget' | 'keymap' | 'modifier' | 'parameter' | 'definition';
export type ReferenceEntry = { terms: string[]; description: string; section: string; anchor?: string; kind: ReferenceKind };
export function classifyReference(term: string, section: string): ReferenceKind {
  if (/^\s*--?[\p{L}\p{N}]/u.test(term)) return 'flag';
  if (/keymaps?/i.test(section)) return 'keymap';
  if (/widgets?/i.test(section)) return 'widget';
  if (/modifiers?/i.test(section)) return 'modifier';
  if (/parameters?/i.test(section)) return 'parameter';
  return 'definition';
}
export function extractReferences(sections: ParsedSection[]): ReferenceEntry[] {
  return sections.flatMap(section => {
    const entries: ReferenceEntry[] = [];
    let terms: string[] = [];
    let descriptions: string[] = [];
    const flush = () => {
      if (terms.length) entries.push({ terms: [...new Set(terms)], description: descriptions.join('\n\n'), section: section.heading, anchor: section.anchor, kind: classifyReference(terms[0], section.heading) });
      terms = []; descriptions = [];
    };
    for (const block of section.blocks ?? []) {
      if (block.definitionRole === 'term') { if (descriptions.length) flush(); terms.push(block.text); }
      else if (block.definitionRole === 'description' && terms.length) descriptions.push(block.text);
      else flush();
    }
    flush();
    return entries;
  });
}
