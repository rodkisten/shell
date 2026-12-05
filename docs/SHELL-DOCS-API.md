# Shell Docs · API e pipeline de importação

A busca é **server-side** via D1 FTS5. O frontend não embute manuais nem procura por eles localmente.

## Migração inicial

Provisionar um banco D1 separado para documentos. Configurar binding `DOCS_DB` no Worker e apontar o ID real no wrangler.jsonc, sem substituir o R2 existente.

Aplicar `migrations/0001_shell_docs.sql` usando o comando Wrangler D1 execute do banco criado.

Provisionar `DOCS_SYNC_TOKEN` como segredo Worker. Nunca colocar o token no frontend, no GitHub ou na query string.

## API

- `GET /api/docs/sources`: manifesto de origens permitidas (mesmo sem D1)
- `GET /api/docs/versions`: versões declaradas no manifesto
- `GET /api/docs/status`: documentos indexados e último sync
- `GET /api/docs/search?q=arrays&dialect=bash`: resultados com score BM25
- `GET /api/docs/suggest?q=arr`: primeiros oito resultados
- `GET /api/docs/tree`: organização por shell
- `GET /api/docs/document/bash/arrays`: seções, corpo e fontes
- `POST /api/docs/sync`: requer `Authorization: Bearer <DOCS_SYNC_TOKEN>`

A API devolve HTTP 503 enquanto `DOCS_DB` não estiver provisionado, evitando falsos resultados vazios.

## Coleta

Lista de URLs fixas e confiáveis, não há parâmetro URL público. Importação suporta HTML, Markdown e texto plano via adapters. O HTML é estruturado com HTMLRewriter, sem renderizar HTML remoto no cliente. ETag + SHA-256 evitam reindexação sem alterações. Redirecionamentos para outros hosts são recusados; limite de payload 1,5 MB; tempo máximo 10 segundos por fonte; falhas são individuais.

## Descoberta incremental

Aplicar também `migrations/0002_docs_frontier.sql`. Cada sync seleciona até oito páginas da fila persistente, priorizando as nunca visitadas. Links HTML são canonicalizados, deduplicados e restritos ao diretório oficial de cada dialeto. Redirecionamentos são recusados antes de seguir a URL. A fila sobrevive entre chamadas. O limite inicial de 500 links por página e oito páginas por chamada é deliberado; ajustar após medir consumo do Worker. Ainda não há agendamento automático.

## Próximo bloco

Provisionar D1 e secret via ambiente autorizado, executar migração e sync, conferir resultados reais e adicionar cron / workflow agendado. Para Texinfo e Roff, converter no runner com makeinfo/mandoc antes do mesmo normalizador. Validar granularidade de seções HTML em documentos reais e aprimorar autocomplete/âncoras.
