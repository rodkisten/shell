import type { ParsedDocument, ParsedSection, InlineMark } from './normalize';

type Element = { tagName: string; getAttribute(name: string): string | null; onEndTag(callback: () => void): void };
type Frame = { tag: string; text: string; anchor?: string; href?: string; cells: string[]; cellLayout: { header: boolean; colSpan: number; rowSpan: number }[]; colSpan: number; rowSpan: number; marks: InlineMark[]; links: { label: string; href: string }[] };
declare class HTMLRewriter {
  on(selector: string, handler: { element?(element: Element): void; text?(chunk: { text: string }): void }): HTMLRewriter;
  transform(response: Response): Response;
}
const blocks = /^(h[1-6]|p|pre|li|dt|dd|tr|blockquote)$/;
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', para: '¶', ndash: '–', mdash: '—', hellip: '…', copy: '©', minus: '−', times: '×', bull: '•', laquo: '«', raquo: '»' };
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (original, key: string) => {
    if (key.startsWith('#')) {
      const number = /^#x/i.test(key) ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : '�';
    }
    return entities[key] ?? original;
  });
}
const clean = (value: string) => decodeEntities(value).replace(/\s+/g, ' ').trim();

export class DocumentExtractor {
  private frames: Frame[] = [];
  private sections: ParsedSection[] = [];
  private title: string;
  private example = '';
  private pendingAnchor: string | undefined;
  private used = new Set<string>();
  constructor(private fallback: string, private sourceUrl: string) { this.title = fallback; }

  open(tag: string, anchor?: string, href?: string, colSpan = 1, rowSpan = 1) {
    const frame: Frame = { tag, text: '', anchor, href, cells: [], cellLayout: [], colSpan, rowSpan, marks: [], links: [] };
    // Emit direct text before a nested block, rather than after its children.
    const parent = this.frames.at(-1);
    if (parent && /^(dd|li)$/.test(parent.tag) && blocks.test(tag) && parent.text.trim()) {
      const prefix = {...parent};
      this.frames.push(prefix);
      this.close(prefix);
      parent.text = '';
      parent.marks = [];
      parent.links = [];
    }
    this.frames.push(frame);
    if (anchor && tag === 'a') this.pendingAnchor = anchor;
    return frame;
  }
  text(value: string) {
    const owner = [...this.frames].reverse().find(frame => blocks.test(frame.tag));
    for (const frame of this.frames) if (!blocks.test(frame.tag) || frame === owner) frame.text += value;
  }
  close(frame: Frame) {
    const index = this.frames.lastIndexOf(frame);
    if (index < 0) return;
    this.frames.splice(index, 1);
    const { tag } = frame;
    // Nested blocks own their text instead of duplicating it in ancestors.
    if (tag === 'td' || tag === 'th') {
      const row = [...this.frames].reverse().find(item => item.tag === 'tr');
      row?.cells.push(clean(frame.text));
      row?.cellLayout.push({header:tag==='th',colSpan:frame.colSpan,rowSpan:frame.rowSpan});
      return;
    }
    if (/^(code|kbd|samp|strong|b|em|i|var)$/.test(tag)) {
      const kind: InlineMark['kind'] = /^(code|kbd|samp)$/.test(tag) ? 'code' : /^(strong|b)$/.test(tag) ? 'strong' : tag === 'var' ? 'var' : 'em';
      const text = clean(frame.text);
      if (text) for (const item of this.frames) if (blocks.test(item.tag)) item.marks.push({ kind, text });
      return;
    }
    if (tag === 'a' && frame.href) {
      try {
        const url = new URL(frame.href, this.sourceUrl);
        if (['https:', 'http:'].includes(url.protocol)) {
          const link = { label: clean(frame.text) || url.hash, href: url.href };
          if (link.label === '¶') { for (const item of this.frames) if (blocks.test(item.tag)) item.text = item.text.replace(/(?:&para;|¶)\s*$/, ''); return; }
          for (const item of this.frames) if (blocks.test(item.tag)) { item.links.push(link); item.marks.push({ kind: 'link', text: link.label, href: link.href }); }
        }
      } catch { /* Ignore malformed links. */ }
      return;
    }
    if (!blocks.test(tag)) return;
    // Table cells already retain descendant text; emit only the enclosing row.
    if (tag !== 'tr' && this.frames.some(item => item.tag === 'td' || item.tag === 'th')) return;
    const container = [...this.frames].reverse().find(item => /^(dd|li)$/.test(item.tag));
    if (tag === 'p' && container) { frame.tag = container.tag; }
    const effectiveTag = frame.tag;
    const value = tag === 'pre' ? decodeEntities(frame.text).replace(/\r\n?/g, '\n').replace(/^\n|\n$/g, '') : tag === 'tr' ? frame.cells.join(' | ') : clean(frame.text).replace(/^\[UP\]\s*/i, '');
    if (!value.trim()) return;
    if (tag === 'tr' && /previous/i.test(value) && /home/i.test(value) && /next/i.test(value)) return;
    if (tag === 'tr' && /^\s*\d+(?:\.\d+)+\s/.test(value) && frame.cells.filter(Boolean).length === 1) return;
    if (tag !== 'pre' && /^(?:Next|Previous|Up):/.test(value) && /\[(?:Contents|Index)\]/.test(value)) return;
    if (tag !== 'pre' && /\[\s*(?:Top|Contents|Index)\s*\]/i.test(value) && /\[\s*(?:Up|<<|>>)\s*\]/i.test(value)) return;
    if (/^h[1-6]$/.test(tag)) {
      const heading = value.replace(/\s*¶\s*$/, '').trim();
      const previous = this.sections.at(-1);
      if (previous?.heading === heading && !previous.body) { this.pendingAnchor = undefined; return; }
      if (tag === 'h1' || this.title === this.fallback) this.title = heading;
      const base = frame.anchor || this.pendingAnchor || value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
      let anchor = base;
      for (let n = 2; this.used.has(anchor); n++) anchor = base + '-' + n;
      this.used.add(anchor);
      this.pendingAnchor = undefined;
      this.sections.push({ heading, body: '', anchor, level: Number(tag[1]), blocks: [] });
      return;
    }
    if (!this.sections.length) this.sections.push({ heading: 'Introdução', body: '', anchor: 'intro', level: 1, blocks: [] });
    const section = this.sections[this.sections.length - 1];
    const kind = tag === 'pre' ? 'code' : tag === 'tr' ? 'table-row' : effectiveTag === 'li' ? 'list-item' : effectiveTag === 'dt' || effectiveTag === 'dd' ? 'definition' : 'paragraph';
    section.blocks?.push({ kind, text: value, links: frame.links, marks: frame.marks, ...(effectiveTag === 'dt' || effectiveTag === 'dd' ? { definitionRole: effectiveTag === 'dt' ? 'term' as const : 'description' as const } : {}), ...(tag === 'tr' ? { cells: frame.cells, cellLayout: frame.cellLayout } : {}) });
    section.body += (section.body ? '\n\n' : '') + value;
    if (tag === 'pre' && !this.example && !/^(?:SYNOPSIS|GRAMMAR|SYNTAX)$/i.test(section.heading) && !/\b(?:while|if|for)\s*\(|::=|^\s*#include\b/m.test(value) && /(?:^|\n)\s*(?:\$ |echo\b|printf\b|if\b|for\b|export\b|set\b|cd\b|[a-z_][a-z0-9_]*=)/i.test(value)) this.example = value.slice(0, 12000);
  }
  finish(): ParsedDocument {
    const sections = this.sections.filter(s => s.body || s.blocks?.length || s.anchor);
    if (this.title === 'NAME') {
      const name = sections.find(s => s.heading === 'NAME')?.body.trim().split('\n')[0];
      if (name) this.title = name;
    }
    const body = sections.map(s => s.heading + '\n' + s.body).join('\n\n');
    if (body.length > 180000 || JSON.stringify(sections).length > 600000) throw new Error('Extracted document exceeds storage budget; split source into chapters');
    return { title: this.title, summary: body.slice(0, 320), body, sections, example: this.example };
  }
}

export async function parseHtml(html: string, fallback: string, sourceUrl: string): Promise<ParsedDocument> {
  const extractor = new DocumentExtractor(fallback, sourceUrl);
  const rewrite = new HTMLRewriter()
    .on('script, style, nav, footer, header, .navigation, .nav-panel, .header, .node, .nav-panel, .shortcontents, a.copiable-link, a.anchor, .headerlink', { element(element) { (element as Element & { remove(): void }).remove(); } })
    .on('h1,h2,h3,h4,h5,h6,p,pre,li,dt,dd,tr,td,th,blockquote,a,code,kbd,samp,strong,b,em,i,var', {
      element(element) {
        const frame = extractor.open(element.tagName, element.getAttribute('id') || element.getAttribute('name') || undefined, element.getAttribute('href') || undefined, Math.max(1,Math.min(100,Number(element.getAttribute('colspan'))||1)), Math.max(1,Math.min(100,Number(element.getAttribute('rowspan'))||1)));
        element.onEndTag(() => extractor.close(frame));
      },
    })
    .on('body', { text(chunk) { extractor.text(chunk.text); } });
  await rewrite.transform(new Response(html, { headers: { 'Content-Type': 'text/html' } })).text();
  return extractor.finish();
}
