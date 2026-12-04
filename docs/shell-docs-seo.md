# Shell Docs — SEO architecture

## Acceptance criteria

- Stable crawlable paths `/docs/:dialect/:slug`, canonical URLs independent of search state, real anchor links and redirects for legacy IDs.
- Server-rendered semantic article HTML with title, description, canonical, Open Graph and Twitter card metadata; hydration must preserve the same content.
- JSON-LD TechArticle and BreadcrumbList with official source attribution; one h1, hierarchical headings, semantic tables and code.
- Dynamic PNG Open Graph cards (Satori/resvg or equivalent Worker-compatible renderer), cached by document revision; no dependency on client JavaScript for social previews.
- XML sitemap with indexed canonical documents and meaningful lastmod; production robots policy, preview noindex; correct 404 status for missing documents.
- Accessible Radix search palette, keyboard navigation, URL-first navigation, mobile outline, internal links and breadcrumbs.
- Validate raw HTTP HTML, metadata, canonical, OG image content type, sitemap and missing-document status in CI. Do not treat SPA fallback as SSR.

## Delivery order

1. URL state and parser correctness.
2. Stable path resolver and server HTML rendering.
3. Metadata, JSON-LD, sitemap and robots.
4. Dynamic OG images and HTTP integration tests.

## Public URL contract

Migration `0005_docs_public_paths.sql` allocates stable `public_id` values and repairs legacy POSIX NAME titles and FTS entries. Apply it to the documentation D1 database before deploying. Source IDs (`id`) remain immutable; API document/tree/search/references expose `public_id`. Legacy hashed URLs redirect with HTTP 308 to the public path, preserving query strings. The sitemap, browser and SSR use public IDs; ambiguous collisions retain hashed IDs. New imports allocate paths in a database trigger. Existing aliases are never reassigned during subsequent imports.

Dynamic PNG previews and full hydration remain separate acceptance criteria. Validate deployed behavior using `scripts/test-docs-seo.sh`.
