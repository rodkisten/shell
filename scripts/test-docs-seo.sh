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
# The preview database has a known legacy POSIX fixture.
awk_doc=$(curl -fsS "$base/api/docs/document/posix/awk")
legacy=$(jq -er '.id' <<< "$awk_doc")
jq -e '.public_id=="posix/awk" and (.title | startswith("awk"))' <<< "$awk_doc" >/dev/null
test "$(curl -sS -o /dev/null -w '%{http_code}' "$base/docs/$legacy")" = 308
test "$(curl -sS -o /dev/null -w '%{redirect_url}' "$base/docs/$legacy?test=1")" = "$base/docs/posix/awk?test=1"
awk_html=$(curl -fsS "$base/docs/posix/awk")
grep -Fq 'href="https://shell.migos.club/docs/posix/awk"' <<< "$awk_html"
grep -Fq '<h1>awk' <<< "$awk_html"
grep -Fq 'name="twitter:title"' <<< "$awk_html"
sitemap=$(curl -fsS "$base/sitemap.xml")
grep -Fq '<loc>https://shell.migos.club/docs/posix/awk</loc>' <<< "$sitemap"
if grep -Fq "<loc>https://shell.migos.club/docs/$legacy</loc>" <<< "$sitemap"; then exit 1; fi
tree=$(curl -fsS "$base/api/docs/tree")
jq -e '.groups[].documents[] | select(.public_id=="posix/awk") | .title | startswith("awk")' <<< "$tree" >/dev/null
# Studio deep links must not redirect through /index.html to the Shell.
for route in '/docs/studio/ai' '/docs/studio/ai/?id=zsh%2Fparameters' '/docs/extractor' '/docs/extractor/'; do
  studio_status=$(curl -sS -o /dev/null -w '%{http_code}' "$base$route")
  test "$studio_status" = 200 || { echo "Studio GET $route returned $studio_status" >&2; exit 1; }
  test "$(curl -sS -I -o /dev/null -w '%{http_code}' "$base$route")" = 200
  studio_html=$(curl -fsS "$base$route")
  case "$route" in
    /docs/studio/ai*) title='AI Studio';;
    *) title='Extractor Studio';;
  esac
  grep -Fq "<h1>$title</h1>" <<< "$studio_html"
  grep -Fq "<title>$title | Shell Docs</title>" <<< "$studio_html"
  grep -Fq 'name="robots" content="noindex,nofollow"' <<< "$studio_html"
  grep -Fq 'type="module"' <<< "$studio_html"
done
echo 'Studio deep-link HTTP checks passed'
echo 'SEO HTTP checks passed'
