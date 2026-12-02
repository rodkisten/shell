#!/usr/bin/env bash
set -euo pipefail

# Converte arquivos locais confiáveis para HTML, sem publicar nem executar exemplos.
# Uso: bash scripts/docs-convert.sh formato entrada saída
if [[ $# -ne 3 ]]; then
  printf 'Uso: %s texinfo|roff|docbook entrada saída\n' "$0" >&2
  exit 2
fi
format=$1
input=$2
output=$3

# Resolve caminhos absolutos para impedir interpretação como flags.
input=$(realpath -- "$input")
output=$(realpath -m -- "$output")
[[ -f "$input" && "$input" != "$output" ]] || exit 2
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# Limita o tempo de conversão e desabilita acesso à rede quando suportado.
case "$format" in
  texinfo)
    timeout 60 makeinfo --html --no-split --output="$tmp/document.html" "$input"
    ;;
  roff)
    timeout 60 mandoc -Thtml "$input" > "$tmp/document.html"
    ;;
  docbook)
    # Usa stylesheet local; não baixa DTDs ou estilos externos.
    stylesheet=${DOCBOOK_XSL:-/usr/share/xml/docbook/stylesheet/docbook-xsl/html/docbook.xsl}
    timeout 60 xsltproc --nonet --novalid --output "$tmp/document.html" "$stylesheet" "$input"
    ;;
  *)
    printf 'Formato desconhecido: %s\n' "$format" >&2
    exit 2
    ;;
esac

# Só publica o arquivo local após conversão bem-sucedida.
test -s "$tmp/document.html"
mkdir -p -- "$(dirname -- "$output")"
cp -- "$tmp/document.html" "$output"
