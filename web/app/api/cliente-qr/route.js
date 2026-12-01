import {orderFromCookie,customerFromCookie} from '../../../lib/server-private.js';

export const runtime='nodejs';
export async function GET(request){
  let session=null,qrPath=null;
  try{
   session=await orderFromCookie();
   qrPath=session?.order?.qr_path??null;
   // R2b: con el enlace personal del cliente también se muestra el QR oficial vigente.
   if(!session){
    session=await customerFromCookie();
    if(session){const {data}=await session.db.from('payment_qr').select('image_path').eq('id',true).eq('reusable_verified',true).maybeSingle();qrPath=data?.image_path??null;}
   }
  }catch{return new Response(null,{status:503});}
  if(!session||!qrPath)return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  const {data,error}=await session.db.storage.from('evalia-qr').download(qrPath);
  if(error||!data)return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  const pathname=qrPath;
  const type=pathname.endsWith('.png')?'image/png':pathname.endsWith('.webp')?'image/webp':'image/jpeg';
  const downloadable=new URL(request.url).searchParams.get('download')==='1';
  return new Response(data,{headers:{
   'Content-Type':type,'Cache-Control':'private, no-store, max-age=0',
   'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
   'Content-Disposition':downloadable?'attachment; filename="evalia-qr.'+(type==='image/png'?'png':type==='image/webp'?'webp':'jpg')+'"':'inline'
  }});
}
