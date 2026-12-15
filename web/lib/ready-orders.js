// Pedidos listos sin recoger: días desde que se marcaron preparados y aviso «tu pedido está listo» por WhatsApp.
import {formatBs} from './domain.js';
import {normalizedWhatsApp} from './customer-duplicates.js';

const DAY=86400000;
export function daysSince(iso,now=Date.now()){
 const t=new Date(iso).getTime();
 if(!iso||Number.isNaN(t))return null;
 return Math.max(0,Math.floor((now-t)/DAY));
}
export function readyLabel(days){
 if(days===null||days===undefined)return '';
 return days===0?'Listo hoy':days===1?'Listo hace 1 día':'Listo hace '+days+' días';
}
// A partir de 3 días sin recoger se resalta.
export const READY_WARNING_DAYS=3;

const plain=v=>String(v??'').replace(/[\r\n\t]+/g,' ').replace(/[*_~`]/g,'').replace(/\s+/g,' ').trim();
// balanceCents: saldo por cobrar en centavos (BigInt o número). No incluye enlaces ni datos internos.
export function readyMessage({customer,order,balanceCents=0n}){
 const first=plain(customer?.name).split(' ')[0];
 const balance=BigInt(balanceCents??0);
 const shipping=order?.fulfillment_method==='shipping';
 const lines=['Hola'+(first?' '+first:'')+', tu pedido de EVALIA está listo'+(shipping?' para enviar'+(plain(order?.shipping_destination)?' a '+plain(order.shipping_destination):'')+'.':' para retirar.')];
 if(balance>0n)lines.push((shipping?'Para despacharlo, el saldo pendiente es ':'Saldo pendiente: ')+formatBs(balance)+'.');
 else lines.push('Ya está pagado.');
 lines.push(shipping?'Te avisamos apenas salga.':'¡Te esperamos!');
 return lines.join('\n');
}
// Enlace de WhatsApp al número del cliente: los celulares bolivianos de 8 dígitos llevan 591.
export function whatsappLink(phone,text){
 const key=normalizedWhatsApp(phone);
 const number=/^[67]\d{7}$/.test(key)?'591'+key:key;
 return 'https://wa.me/'+(number.length>=8?number:'')+'?text='+encodeURIComponent(text);
}
