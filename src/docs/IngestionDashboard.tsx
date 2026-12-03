import { useEffect, useState } from 'react';
type Lane = {dialect:string;discovered:number;pending:number};
type Attempt = {id:string;url:string;dialect:string;state:string;error:string|null;duration_ms:number;finished_at:string};
export function IngestionDashboard() {
  const [data,setData]=useState<{lanes:Lane[];attempts:Attempt[]}>({lanes:[],attempts:[]});
  const [token,setToken]=useState('');
  const [dialect,setDialect]=useState('all');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function refresh(){try {const r=await fetch('/api/docs/ingestion');if(!r.ok)throw new Error('Histórico indisponível: '+r.status);setData(await r.json());setError('');}catch(e){setError(String(e));}}
  useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),15000);return()=>clearInterval(timer);},[]);
  async function sync(){setBusy(true);setError('');try{const r=await fetch('/api/docs/sync?'+new URLSearchParams({dialect}),{method:'POST',headers:{Authorization:'Bearer '+token}});if(!r.ok)throw new Error('Sincronização: '+r.status);await refresh();}catch(e){setError(String(e));}finally{setBusy(false);}}
  return <section className="ingestion-dashboard"><h2>Central de ingestão</h2><div className="extractor-stats">{data.lanes.map(l=><div key={l.dialect}><small>{l.dialect}</small><strong>{l.pending} / {l.discovered}</strong><small>pendentes / descobertos</small></div>)}</div><label>Fila<select value={dialect} onChange={e=>setDialect(e.target.value)}>{['all','zsh','bash','posix'].map(d=><option key={d}>{d}</option>)}</select></label><label>Token (somente nesta sessão)<input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)}/></label><button disabled={busy||!token} onClick={()=>void sync()}>{busy?'Coletando…':'Importar lote'}</button><button onClick={()=>void refresh()}>Atualizar</button>{error&&<p role="alert">{error}</p>}<h3>Últimas tentativas</h3>{data.attempts.map(a=><details key={a.id}><summary>{a.state} · {a.dialect} · {a.url.split('/').pop()} · {(a.duration_ms/1000).toFixed(1)}s</summary><p>{a.url}</p><p>{a.finished_at}</p>{a.error&&<p role="alert">{a.error}</p>}</details>)}</section>;
}
