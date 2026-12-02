# Conversão de manuais

Dependências Debian: `texinfo mandoc xsltproc docbook-xsl coreutils`.

Execute em runner isolado, sem rede e sem segredos, apenas com arquivos confiáveis. O script não é uma sandbox: Texinfo pode incluir arquivos locais e XML pode referenciar entidades locais. Não exponha o conversor a uploads públicos.

```sh
bash scripts/docs-convert.sh texinfo scripts/docs-fixtures/sample.texi /tmp/texinfo.html
bash scripts/docs-convert.sh roff scripts/docs-fixtures/sample.1 /tmp/roff.html
bash scripts/docs-convert.sh docbook scripts/docs-fixtures/sample.xml /tmp/docbook.html
```

O HTML produzido deve alimentar o mesmo extrator estruturado do Worker. A transferência autenticada dos artefatos e a indexação automática ainda precisam ser implementadas. As fixtures são sintéticas.
