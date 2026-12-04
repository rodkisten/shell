#!/usr/bin/env bash
# Valida a resposta HTTP sem executar JavaScript.
set -euo pipefail
base=${1:?Informe a URL do preview}
page=${2:-/docs/zsh/parameters}
html=$(curl -fsS "$base$page")
for marker in '<h1>' 'rel="canonical"' 'property="og:title"' 'application/ld+json' 'BreadcrumbList' 'TechArticle'; do
  grep -Fq "$marker" <<< "$html" || { echo "Ausente: $marker" >&2; exit 1; }
done
test "$(grep -o 'name="description"' <<< "$html" | wc -l | tr -d ' ')" = 1
curl -fsS "$base/sitemap.xml" | grep -F '<urlset' >/dev/null
status=$(curl -sS -o /dev/null -w '%{http_code}' "$base/docs/zsh/nonexistent-seo-test")
test "$status" = 404
echo 'SEO HTTP checks passed'
