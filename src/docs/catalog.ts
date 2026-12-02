import { COMMANDS } from '../lib/commands';

export type ShellDialect = 'zsh' | 'bash' | 'posix';
export type DocumentationSource = {
  label: string;
  url: string;
  kind: 'official' | 'community';
};
export type ShellDoc = {
  id: string;
  title: string;
  summary: string;
  category: string;
  dialects: ShellDialect[];
  keywords: string[];
  example: string;
  sources: DocumentationSource[];
};

const sources: Record<ShellDialect, DocumentationSource> = {
  zsh: { label: 'Zsh manual', url: 'https://zsh.sourceforge.io/Doc/Release/', kind: 'official' },
  bash: { label: 'GNU Bash manual', url: 'https://www.gnu.org/software/bash/manual/bash.html', kind: 'official' },
  posix: { label: 'POSIX Shell & Utilities', url: 'https://pubs.opengroup.org/onlinepubs/9799919799/utilities/contents.html', kind: 'official' },
};

const guides: ShellDoc[] = [
  {
    id: 'zsh/parameter-expansion',
    title: 'Expansão de parâmetros no Zsh',
    summary: 'Modifiers, flags, arrays e operadores para manipular variáveis sem processos externos.',
    category: 'Expansões',
    dialects: ['zsh'],
    keywords: ['parameter', 'expansion', 'modifiers', 'flags', 'array', 'variáveis'],
    example: 'nomes=(ana bia carla)\nprint -l ${(U)nomes[@]}',
    sources: [{ ...sources.zsh, url: 'https://zsh.sourceforge.io/Doc/Release/Expansion.html' }],
  },
  {
    id: 'zsh/globbing',
    title: 'Globbing e qualificadores do Zsh',
    summary: 'Padrões de arquivos, glob qualifiers e opções de expansão.',
    category: 'Expansões',
    dialects: ['zsh'],
    keywords: ['glob', 'qualifiers', 'pattern', 'recursive'],
    example: 'print -l -- **/*.zsh(N)',
    sources: [{ ...sources.zsh, url: 'https://zsh.sourceforge.io/Doc/Release/Expansion.html' }],
  },
  {
    id: 'bash/arrays',
    title: 'Arrays no Bash',
    summary: 'Arrays indexados, associativos, expansão de elementos e comprimento.',
    category: 'Variáveis',
    dialects: ['bash'],
    keywords: ['arrays', 'associative', 'indexed', 'declare'],
    example: 'nomes=(ana bia carla)\nprintf "%s\\n" "${nomes[@]}"',
    sources: [{ ...sources.bash, url: 'https://www.gnu.org/software/bash/manual/html_node/Arrays.html' }],
  },
  {
    id: 'posix/quoting',
    title: 'Quoting e expansões POSIX',
    summary: 'Aspas simples e duplas, substituição de comandos e proteção de argumentos.',
    category: 'Sintaxe',
    dialects: ['posix', 'bash', 'zsh'],
    keywords: ['quote', 'double quotes', 'single quotes', 'expansão'],
    example: 'nome="ana bia"\nprintf "%s\\n" "$nome"',
    sources: [{ ...sources.posix, url: 'https://pubs.opengroup.org/onlinepubs/9799919799/utilities/V3_chap02.html' }],
  },
];

const utilityDocs: ShellDoc[] = COMMANDS.map((item) => ({
  id: 'command/' + item.name,
  title: item.name + ' · ' + item.title,
  summary: item.description,
  category: item.group,
  dialects: ['posix', 'bash', 'zsh'],
  keywords: [item.name, item.title, ...(item.flags?.map((flag) => flag.flag) ?? [])],
  example: item.example,
  // The existing catalog contains examples for tools with platform-specific
  // flags. The man page is a reference, not proof of POSIX compatibility.
  sources: [{ label: 'ManKier (referência externa)', url: 'https://www.mankier.com/?q=' + encodeURIComponent(item.name), kind: 'community' }],
}));

export const SHELL_DOCS: readonly ShellDoc[] = [...guides, ...utilityDocs];
export const DOC_DIALECTS: readonly ShellDialect[] = ['zsh', 'bash', 'posix'];
