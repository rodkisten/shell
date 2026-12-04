import { useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '../components/ui/dialog';
type Prefs={theme:'system'|'light'|'dark';size:number;contrast:boolean;spacing:boolean;motion:boolean};
const defaults:Prefs={theme:'system',size:100,contrast:false,spacing:false,motion:false};
const key='shell-docs-reading-v1';
function load():Prefs {
 try {const p=JSON.parse(localStorage.getItem(key)||'{}');return {theme:['system','light','dark'].includes(p.theme)?p.theme:'system',size:[90,100,112,125,150].includes(p.size)?p.size:100,contrast:p.contrast===true,spacing:p.spacing===true,motion:p.motion===true};}catch{return defaults;}
}
export function ReadingPreferences(){
 const [prefs,setPrefs]=useState(load),[open,setOpen]=useState(false);
 useEffect(()=>{const root=document.documentElement;root.dataset.docsTheme=prefs.theme;root.dataset.docsContrast=String(prefs.contrast);root.dataset.docsSpacing=String(prefs.spacing);root.dataset.docsMotion=String(prefs.motion);root.style.setProperty('--docs-scale',String(prefs.size/100));try{localStorage.setItem(key,JSON.stringify(prefs));}catch{/* Storage unavailable. */}return()=>{delete root.dataset.docsTheme;delete root.dataset.docsContrast;delete root.dataset.docsSpacing;delete root.dataset.docsMotion;root.style.removeProperty('--docs-scale');};},[prefs]);
 return <><button type="button" className="docs-settings-trigger" aria-label="Preferências de leitura" onClick={()=>setOpen(true)}><Settings2 size={20} aria-hidden="true"/></button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="docs-preferences"><DialogTitle>Preferências de leitura</DialogTitle><DialogDescription>Personalize a documentação neste dispositivo.</DialogDescription>
 <fieldset><legend>Aparência</legend><div className="docs-pref-options">{(['system','light','dark'] as const).map(theme=><label key={theme}><input type="radio" name="docs-theme" checked={prefs.theme===theme} onChange={()=>setPrefs(p=>({...p,theme}))}/>{{system:'Sistema',light:'Claro',dark:'Escuro'}[theme]}</label>)}</div></fieldset>
 <fieldset><legend>Tamanho do texto</legend><div className="docs-pref-options">{[90,100,112,125,150].map(size=><label key={size}><input type="radio" name="docs-size" checked={prefs.size===size} onChange={()=>setPrefs(p=>({...p,size}))}/>{size}%</label>)}</div></fieldset>
 <fieldset><legend>Acessibilidade</legend>{(['contrast','spacing','motion'] as const).map(k=><label key={k}><input type="checkbox" checked={prefs[k]} onChange={e=>setPrefs(p=>({...p,[k]:e.target.checked}))}/>{{contrast:'Alto contraste',spacing:'Espaçamento ampliado',motion:'Reduzir animações'}[k]}</label>)}</fieldset>
 <p className="docs-pref-sample">Exemplo: <code>echo "$HOME"</code></p><div className="docs-pref-options"><button type="button" onClick={()=>setPrefs(defaults)}>Restaurar padrão</button><DialogClose>Concluir</DialogClose></div></DialogContent></Dialog></>;
}
