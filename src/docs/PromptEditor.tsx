import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { oneDark } from '@codemirror/theme-one-dark';
export function PromptEditor({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const host=useRef<HTMLDivElement>(null),view=useRef<EditorView|null>(null),callback=useRef(onChange);
 useEffect(()=>{callback.current=onChange;},[onChange]);
 useEffect(()=>{
 if(!host.current)return;
 const instance=new EditorView({parent:host.current,state:EditorState.create({doc:'',extensions:[oneDark,lineNumbers(),history(),keymap.of([...defaultKeymap,...historyKeymap]),EditorView.lineWrapping,EditorView.contentAttributes.of({'aria-label':'System Prompt'}),EditorView.updateListener.of(update=>{if(update.docChanged)callback.current(update.state.doc.toString());})]})});
 view.current=instance;return()=>{instance.destroy();view.current=null;};
 },[]);
 useEffect(()=>{const instance=view.current;if(instance&&instance.state.doc.toString()!==value)instance.dispatch({changes:{from:0,to:instance.state.doc.length,insert:value}});},[value]);
 return <div className="ai-prompt-editor" ref={host}/>;
}
