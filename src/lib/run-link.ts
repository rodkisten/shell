import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
const LIMIT=32768;
export function runLink(code:string){
  if(!code.trim()||code.length>LIMIT)throw new Error('Exemplo vazio ou muito grande');
  return '/run?source=docs#'+compressToEncodedURIComponent(code);
}
export function readRunLink(hash:string):string|null{
  try{
    const payload=hash.replace(/^#/,'');
    if(!payload||payload.length>65536||!/^[A-Za-z0-9+$-]+$/.test(payload))return null;
    const code=decompressFromEncodedURIComponent(payload);
    return code&&code.trim()&&code.length<=LIMIT?code:null;
  }catch{return null;}
}
