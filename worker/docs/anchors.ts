import type { ParsedSection } from './normalize';
export function sectionAnchors(sections: ParsedSection[]): string[] {
  const used = new Set<string>();
  return sections.map((section,index) => {
    const base=(section.anchor || section.heading).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'') || 'topic-'+index;
    const prefix=/^section-\d+$/.test(base)?'topic-'+base:base;
    let id=prefix;
    let suffix=2;
    while(used.has(id)) id=prefix+'-'+suffix++;
    used.add(id);
    return id;
  });
}
