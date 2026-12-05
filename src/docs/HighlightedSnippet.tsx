import { useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import awk from 'highlight.js/lib/languages/awk';
import 'highlight.js/styles/github-dark.css';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('awk', awk);

export function HighlightedSnippet({ text, source }: { text: string; source: string }) {
  const language = /\/awk\.html$/i.test(source) ? 'awk' : /\/sed\.html$/i.test(source) ? 'plaintext' : 'bash';
  const html = useMemo(() => language === 'plaintext' || text.length > 20000 ? null : hljs.highlight(text, { language, ignoreIllegals: true }).value, [text, language]);
  return <pre><code className={'hljs language-' + language}>{html === null ? text : <span dangerouslySetInnerHTML={{ __html: html }}/>}</code></pre>;
}
