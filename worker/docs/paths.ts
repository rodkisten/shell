// Public URLs are independent from internal document IDs.
export const docsOrigin = 'https://shell.migos.club';
export const docPath = (publicId: string) => '/docs/' + publicId.split('/').map(encodeURIComponent).join('/');
export const docIdPattern = /^(zsh|bash|posix)\/[a-z0-9-]{1,80}$/;

export type PublicDoc = { id: string; public_id: string; title: string; summary: string; source_url: string };
export function docMetadata(doc?: PublicDoc | null) {
  const canonical = docsOrigin + (doc ? docPath(doc.public_id) : '/docs');
  const title = doc ? doc.title.replace(/^\d+(?:\.\d+)*\s+/, '') + ' | Shell Docs' : 'Shell Docs';
  const raw = doc?.summary?.replace(/^.*?\n+/, '').replace(/^\s*\d+(?:\.\d+)*\s+Description\s*/i, '').replace(/\s+/g, ' ').trim() || 'Official Zsh, Bash and POSIX shell documentation.';
  const description = raw.length <= 160 ? raw : (raw.slice(0, 157).replace(/\s+\S*$/, '') || raw.slice(0, 157)) + '…';
  const structured = doc ? {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'TechArticle', headline: doc.title, description, url: canonical, isBasedOn: doc.source_url },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Shell Docs', item: docsOrigin + '/docs' },
        { '@type': 'ListItem', position: 2, name: doc.title, item: canonical },
      ] },
    ],
  } : null;
  return { canonical, title, description, structured };
}
