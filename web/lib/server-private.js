import {createClient} from '@supabase/supabase-js';
import {tokenDigest} from './portal-token.js';
import {thumbPathFor} from './photo-optimize.js';
import {cookies} from 'next/headers';

export const ORDER_COOKIE='evalia_order_access';

// Rendimiento (guía, punto 12): ninguna consulta del servidor espera más de 8 s. Si Supabase no responde,
// la página muestra «no disponible, reintentar» en lugar de quedarse cargando hasta el límite de Vercel.
export const DB_TIMEOUT_MS=8000;
export function timedFetch(input,init={}){
  const timeout=AbortSignal.timeout(DB_TIMEOUT_MS);
  return fetch(input,{...init,signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
}
// Falla temporal (tiempo agotado o red): no significa que el enlace del cliente sea inválido.
export class ServiceUnavailable extends Error{constructor(){super('EVALIA no responde en este momento.');this.name='ServiceUnavailable';}}
export const isTransient=error=>Boolean(error)&&(!error.code||/abort|timeout|fetch failed|network/i.test(String(error.message||'')));

export function getServiceDb() {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('No se ha configurado el backend seguro de EVALIA.');
  // IMPORTANTE: esta función solo se importa desde archivos del servidor.
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:timedFetch}});
}
export async function orderFromToken(token,db=getServiceDb()){
  const hash=tokenDigest(token);
  if(!hash)return null;
  const {data,error}=await db.rpc('client_evalia_order',{p_token_hash:hash});
  if(error||!data||data.status!=='active')return null;
  return {db,hash,order:data};
}
export async function orderFromCookie(db=getServiceDb()){
  const jar=await cookies();
  return orderFromToken(jar.get(ORDER_COOKIE)?.value,db);
}

// R2: enlace personal del cliente (cookie httpOnly; el servidor solo conoce el hash).
export const CUSTOMER_COOKIE='evalia_customer_access';
export async function customerFromToken(token,db=getServiceDb()){
  const hash=tokenDigest(token);
  if(!hash)return null;
  const {data,error}=await db.rpc('client_evalia_customer_session',{p_token_hash:hash});
  if(isTransient(error))throw new ServiceUnavailable();
  if(error||!data?.customer)return null;
  return {db,hash,session:data};
}
export async function customerFromCookie(db=getServiceDb()){
  const jar=await cookies();
  return customerFromToken(jar.get(CUSTOMER_COOKIE)?.value,db);
}
// Firma por lote las fotos privadas de productos activos (1 h). Sin foto: null.
// Paquete 2: el catálogo y el portal usan la miniatura (≤ 600 px); sin miniatura, la foto completa.
export async function signCatalogPhotos(db,items){
  const originals=[...new Set((items||[]).map(i=>i.image_path).filter(Boolean))];
  const paths=[...originals,...originals.map(thumbPathFor).filter(Boolean)];
  const urls=new Map();
  for(let i=0;i<paths.length;i+=100){
    const {data,error}=await db.storage.from('evalia-models').createSignedUrls(paths.slice(i,i+100),3600);
    if(!error)for(const row of data??[])if(row.path&&row.signedUrl&&!row.error)urls.set(row.path,row.signedUrl);
  }
  return (items||[]).map(({image_path,...item})=>({...item,imageUrl:image_path?urls.get(thumbPathFor(image_path))??urls.get(image_path)??null:null}));
}
