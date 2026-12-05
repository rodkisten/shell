export const roots = {
  zsh: 'https://zsh.sourceforge.io/Doc/Release/',
  bash: 'https://www.gnu.org/software/bash/manual/html_node/',
  posix: 'https://pubs.opengroup.org/onlinepubs/9799919799/utilities/',
} as const;
export type Dialect = keyof typeof roots;

export function canonicalPage(href: string, base: string, dialect: Dialect): string | null {
  try {
    const url = new URL(href, base);
    const root = new URL(roots[dialect]);
    if (url.origin !== root.origin || url.username || url.password || !url.pathname.startsWith(root.pathname)) return null;
    if (!/^[A-Za-z0-9._/-]+\.html?$/.test(url.pathname) || /%|\/\.\.?\//.test(url.pathname)) return null;
    url.hash = ''; url.search = '';
    return url.href;
  } catch { return null; }
}

export async function pageId(url: string, dialect: Dialect): Promise<string> {
  const slug = new URL(url).pathname.split('/').pop()!.replace(/\.html?$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 55);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url)));
  return dialect + '/' + slug + '-' + Array.from(digest.slice(0, 6), b => b.toString(16).padStart(2, '0')).join('');
}

declare class HTMLRewriter {
  on(selector: string, handler: { element(element: { getAttribute(name: string): string | null }): void }): HTMLRewriter;
  transform(response: Response): Response;
}

export async function discoverPages(html: string, base: string, dialect: Dialect): Promise<string[]> {
  const urls = new Set<string>();
  const rewriter = new HTMLRewriter().on('a[href]', { element(element) {
    const href = element.getAttribute('href');
    const url = href && canonicalPage(href, base, dialect);
    if (url && url !== base && urls.size < 500) urls.add(url);
  } });
  await rewriter.transform(new Response(html, { headers: { 'Content-Type': 'text/html' } })).text();
  return [...urls].sort();
}
