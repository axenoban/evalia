import {NextResponse} from 'next/server';
import {getServiceDb} from '../../../lib/server-private.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
// Solicitud de enlace por número: no da acceso ni revela si el número es cliente (respuesta siempre igual).
export async function POST(request){
 try{
  const origin=request.headers.get('origin');
  if(!origin||origin!==new URL(request.url).origin)return reply({error:'Solicitud de origen no permitido.'},403);
  const raw=await request.text();
  if(raw.length>512)return reply({error:'Solicitud inválida.'},413);
  let body;try{body=JSON.parse(raw);}catch{return reply({error:'Solicitud inválida.'},400);}
  if(body?.website)return reply({ok:true});// campo trampa para robots: se ignora en silencio
  const digits=String(body?.whatsapp??'').replace(/\D/g,'');
  if(digits.length<8||digits.length>15)return reply({error:'Escribe tu número de WhatsApp completo.'},400);
  const {error}=await getServiceDb().rpc('request_evalia_customer_link',{p_whatsapp:digits});
  if(error)return reply({error:'No pudimos registrar tu solicitud. Intenta en unos minutos o escribe por WhatsApp.'},503);
  return reply({ok:true});
 }catch{return reply({error:'No pudimos registrar tu solicitud. Intenta en unos minutos.'},503);}
}
