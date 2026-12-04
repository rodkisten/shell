// Preview-only Access application; the audience is a public identifier, not a secret.
export const ACCESS_HOST = 'pr-30.preview.shell.migos.club';
const ISSUER = 'https://photointel.cloudflareaccess.com';
const AUDIENCE = '060721d0ba91142f0ee0961641fe003e01eb83384b788708d828ea501ef7cca0';
type Claims = {iss?:string;aud?:string[];exp?:number;nbf?:number;sub?:string;email?:string};
type SigningKey = JsonWebKey & {kid?:string};
let cachedKeys:{until:number;keys:SigningKey[]}|undefined;
function bytes(input:string){return Uint8Array.from(atob(input.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(input.length/4)*4,'=')),c=>c.charCodeAt(0));}
function decode<T>(part:string):T{return JSON.parse(new TextDecoder().decode(bytes(part))) as T;}
export function validAccessClaims(claims:Claims,now=Math.floor(Date.now()/1000)){
 return claims.iss===ISSUER&&Array.isArray(claims.aud)&&claims.aud.includes(AUDIENCE)&&typeof claims.exp==='number'&&claims.exp>now&&(claims.nbf===undefined||typeof claims.nbf==='number'&&claims.nbf<=now)&&typeof claims.sub==='string'&&!!claims.sub&&typeof claims.email==='string'&&!!claims.email;
}
export async function accessAdmin(request:Request):Promise<boolean>{
 if(new URL(request.url).hostname!==ACCESS_HOST)return false;
 const token=request.headers.get('Cf-Access-Jwt-Assertion');
 if(!token||token.length>16000)return false;
 try{
 const parts=token.split('.'); if(parts.length!==3)return false;
 const header=decode<{alg:string;kid:string}>(parts[0]);
 if(header.alg!=='RS256'||!header.kid)return false;
 const claims=decode<Claims>(parts[1]);if(!validAccessClaims(claims))return false;
 if(!cachedKeys||cachedKeys.until<Date.now()||!cachedKeys.keys.some(k=>k.kid===header.kid)){
 const response=await fetch(ISSUER+'/cdn-cgi/access/certs',{signal:AbortSignal.timeout(5000),redirect:'error'});
 if(!response.ok)return false;
 const data=await response.json() as {keys:SigningKey[]};
 if(!Array.isArray(data.keys))return false;
 cachedKeys={keys:data.keys,until:Date.now()+300000};
 }
 const jwk=cachedKeys.keys.find(k=>k.kid===header.kid&&k.kty==='RSA');if(!jwk)return false;
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1]));
 }catch{return false;}
}
