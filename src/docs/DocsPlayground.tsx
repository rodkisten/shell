import { useState } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '../components/ui/dialog';
import { runLink } from '../lib/run-link';
import { ShellDocsPage } from './ShellDocsPage';
import './docs-playground.css';
export function DocsPlayground(){
  const [url,setUrl]=useState('');
  const [error,setError]=useState('');
  return <><ShellDocsPage onInsert={code=>{try{setUrl(runLink(code));setError('');}catch{setError('Exemplo muito grande para abrir no playground.');}}}/>
    {error&&<p role="alert">{error}</p>}
    <Dialog open={!!url} onOpenChange={open=>{if(!open)setUrl('');}}>
      <DialogContent className="docs-run-dialog">
        <div className="docs-run-header"><DialogTitle>Playground</DialogTitle><a href={url||undefined} target="_blank" rel="noopener noreferrer">Abrir em nova aba</a><DialogClose>Fechar</DialogClose></div>
        <DialogDescription>Exemplo editável no Shell original. Execute manualmente.</DialogDescription>
        {url&&<iframe title="Shell playground" src={url} className="docs-run-frame"/>}
      </DialogContent>
    </Dialog></>;
}
