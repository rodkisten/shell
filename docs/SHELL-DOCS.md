# Shell Docs · contrato da documentação

## Escopo inicial

A rota `/docs` oferece busca local, filtros Zsh/Bash/POSIX, catálogo de comandos já existente e guias de linguagem com referências oficiais. O exemplo abre no CodeMirror do playground sem executar código automaticamente. É uma primeira fatia funcional, não um espelho integral dos manuais.

## Fontes

- Zsh: https://zsh.sourceforge.io/Doc/Release/
- Bash: https://www.gnu.org/software/bash/manual/bash.html
- POSIX: https://pubs.opengroup.org/onlinepubs/9799919799/utilities/contents.html
- Comandos externos do catálogo: https://www.mankier.com/

Links são referências, não cópias de textos de terceiros. Cada importação futura precisa gravar `sourceUrl`, versão/revisão, licença, data de sincronização, hash de conteúdo e navegação por seção. Verificar licenças e versões antes de distribuir conteúdo integral.

## Próximos blocos

1. Pipeline de importação versionado com parser de seções, cache e verificações de licença.
2. Índice Orama gerado no build, lazy-loaded e acessível por Command+K, preservando busca offline.
3. URL profunda por tópico, histórico, favoritos e sumário lateral.
4. Exemplos executáveis com rótulo de compatibilidade e confirmação explícita para qualquer execução.
5. Testes unitários Vitest, CI e preview isolado.

## Segurança

Não executar conteúdo importado nem transmitir scripts do editor às fontes externas. O sandbox WebAssembly existente permanece como ambiente de execução isolado. Links externos usam `noopener noreferrer`.
