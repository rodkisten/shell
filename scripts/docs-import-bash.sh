#!/usr/bin/env bash
# Baixa uma página oficial do Bash fora do Worker e envia ao índice autenticado.
set -euo pipefail
# Restringe a origem e o destino para evitar envio acidental do segredo.
source_url=${1:?Informe a URL oficial do manual Bash}
case "$source_url" in https://www.gnu.org/software/bash/manual/html_node/*.html) ;; *) echo 'URL fora do manual oficial' >&2; exit 2;; esac
api='https://pr-30.preview.shell.migos.club/api/docs/import-html'
token_file="$HOME/.config/shell/secrets/docs-sync-token"
# Mantém o HTML temporário privado e remove ao sair.
umask 077
raw=$(mktemp)
trap 'rm -f "$raw"' EXIT
curl -fsS --max-time 45 --retry 2 --retry-delay 2 --max-filesize 1500000 "$source_url" -o "$raw"
# O token é lido pelo curl a partir de um cabeçalho em stdin, sem aparecer nos argumentos.
printf 'Authorization: Bearer %s\n' "$(cat "$token_file")" | curl -fsS --max-time 90 -H @- -H 'Content-Type: text/html' --data-binary "@$raw" --url-query "url=$source_url" "$api"
