import {NextResponse} from 'next/server';
import {customerFromCookie,isTransient} from '../../../lib/server-private.js';
import {inspectMime,validPaymentAmount,validRequestId} from '../../../lib/portal-media.js';

export const runtime='nodejs';
const maximum=2*1024*1024;
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// R2b: aviso de pago desde el enlace personal. El pedido debe ser del cliente y estar activo (la base lo vuelve a validar).
export async function POST(request){
 try{
  const origin=request.headers.get('origin');
  if(!origin||origin!==new URL(request.url).origin)return reply({error:'Solicitud de origen no permitido.'},403);
  if(Number(request.headers.get('content-length')||0)>maximum+65536)return reply({error:'Imagen o formulario demasiado grande.'},413);
  const access=await customerFromCookie();
  if(!access)return reply({error:'Tu enlace ya no es válido. Pide uno nuevo a EVALIA por WhatsApp.'},403);
  const fields=await request.formData();
  const orderId=String(fields.get('orderId')??''),amount=String(fields.get('amount')??'').trim(),requestId=String(fields.get('requestId')??'');
  const receipt=fields.get('receipt');
  const order=(access.session.orders||[]).find(o=>o.id===orderId&&o.status==='active');
  if(!UUID.test(orderId)||!order)return reply({error:'Ese pedido no admite pagos.'},400);
  if(!validPaymentAmount(amount)||!validRequestId(requestId)||!receipt||typeof receipt.arrayBuffer!=='function'||receipt.size<16||receipt.size>maximum)
   return reply({error:'Monto o comprobante inválido. Envía una foto JPG, PNG o WebP de hasta 2 MB.'},400);
  const bytes=Buffer.from(await receipt.arrayBuffer()),inspected=inspectMime(bytes);
  if(!inspected||receipt.type!==inspected.mime)return reply({error:'El archivo no es una imagen admitida.'},400);
  const path='receipts/'+orderId+'/'+requestId.toLowerCase()+'.'+inspected.ext;
  const {error:uploadError}=await access.db.storage.from('evalia-receipts').upload(path,bytes,{contentType:inspected.mime,upsert:false});
  if(uploadError&&!/already exists/i.test(String(uploadError.message||'')))return reply({error:'No fue posible guardar el comprobante. Intenta nuevamente.'},503);
  const {error}=await access.db.rpc('client_evalia_customer_payment',{p_token_hash:access.hash,p_order_id:orderId,p_amount:amount,p_receipt_path:path,p_request_id:requestId});
  if(error){
   // Tras un corte la base pudo haber registrado el aviso: el comprobante se conserva para el reintento idempotente.
   if(isTransient(error))return reply({error:'La conexión tardó demasiado. Vuelve a enviar: no se duplicará.'},504);
   if(!uploadError)await access.db.storage.from('evalia-receipts').remove([path]);
   const limited=error.code==='54000',denied=error.code==='42501';
   return reply({error:limited?'Ya enviaste varios avisos en la última hora. Espera o escribe a EVALIA por WhatsApp.':denied?'Ese pedido ya no admite pagos.':'No se pudo registrar el aviso. Revisa los datos.'},limited?429:denied?403:400);
  }
  return reply({ok:true},201);
 }catch{return reply({error:'No se pudo registrar el aviso. Comprueba tu conexión.'},503);}
}
