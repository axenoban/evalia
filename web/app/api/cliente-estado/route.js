import {NextResponse} from 'next/server';
import {customerFromCookie,ServiceUnavailable} from '../../../lib/server-private.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
// Paquete 3: el catálogo público se sirve cacheado para todos; esta ruta solo responde si el enlace personal
// guardado en ESTE teléfono sigue activo, para mostrar «Hacer mi pedido». No devuelve datos del cliente.
export async function GET(){
 try{return reply({active:Boolean(await customerFromCookie())});}
 catch(e){return reply({active:null},e instanceof ServiceUnavailable?503:500);}
}
