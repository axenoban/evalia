// Resumen del día (cierre de caja): solo lectura sobre get_evalia_day_summary. Texto para WhatsApp e impresión.
import {amountCents,formatBs} from './domain.js';
import {paymentMethodLabel} from './payment-method.js';
import {dozensText,groupLabel} from './stock-batch.js';

const bs=value=>{try{return formatBs(amountCents(value??0));}catch{return '0,00 Bs';}};
const n=value=>Number(value)||0;
export function dayLabel(day){
 const [y,m,d]=String(day??'').split('-').map(Number);
 if(!y||!m||!d)return String(day??'');
 return new Intl.DateTimeFormat('es-BO',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(new Date(Date.UTC(y,m-1,d)));
}
// Filas listas para mostrar; el mismo contenido se copia o imprime.
export function daySummaryRows(s){
 if(!s)return [];
 const methods=(s.payments?.by_method??[]).map(x=>({label:paymentMethodLabel(x.method),count:n(x.count),amount:bs(x.amount)}));
 const arrivals=Object.entries(s.arrivals?.groups??{}).map(([g,u])=>groupLabel(g)+': '+dozensText(u));
 return [
  {key:'payments',title:'Cobrado (aprobado hoy)',value:bs(s.payments?.amount),detail:n(s.payments?.count)+(n(s.payments?.count)===1?' cobro':' cobros'),list:methods.map(x=>x.label+': '+x.amount+' ('+x.count+')')},
  {key:'orders',title:'Pedidos nuevos',value:String(n(s.orders?.count)),detail:n(s.orders?.units)+' prendas · '+bs(s.orders?.amount)},
  {key:'physical',title:'Venta física',value:n(s.physical?.units)+' prendas',detail:bs(s.physical?.amount)+' estimado a precio de lista',list:(s.physical?.models??[]).slice(0,8).map(m=>m.name+' · '+m.size+': '+n(m.units))},
  {key:'deliveries',title:'Entregados',value:n(s.deliveries?.orders)+(n(s.deliveries?.orders)===1?' pedido':' pedidos'),detail:n(s.deliveries?.units)+' prendas · '+n(s.completed)+' completados'},
  {key:'arrivals',title:'Llegadas',value:n(s.arrivals?.units)+' prendas',detail:arrivals.join(' · ')||'Sin llegadas'},
  {key:'pending',title:'Saldo por cobrar (todos los pedidos)',value:bs(s.pending?.amount),detail:n(s.pending?.orders)+' pedidos con saldo'},
  {key:'ready',title:'Listos sin recoger',value:String(n(s.ready?.orders)),detail:n(s.ready?.orders)?'El más antiguo: '+n(s.ready?.oldest_days)+' días':'Ninguno'},
  {key:'review',title:'Pagos por verificar',value:String(n(s.payments_to_review)),detail:n(s.payments_to_review)?'Revisa en Pagos':'Al día'}
 ];
}
export function daySummaryText(s){
 const lines=['*EVALIA · Resumen del día*',dayLabel(s?.day),''];
 for(const r of daySummaryRows(s)){
  lines.push('• '+r.title+': *'+r.value+'* — '+r.detail);
  for(const x of r.list??[])lines.push('   - '+x);
 }
 return lines.join('\n');
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function daySummaryHtml(s){
 const rows=daySummaryRows(s).map(r=>'<tr><th>'+esc(r.title)+'</th><td><strong>'+esc(r.value)+'</strong><br><small>'+esc(r.detail)+'</small>'+
  ((r.list??[]).length?'<ul>'+r.list.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'')+'</td></tr>').join('');
 return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Resumen del día</title><style>'+
  'body{font-family:Arial,Helvetica,sans-serif;color:#222;margin:16px}h1{font-size:16pt;margin:0;color:#451E3B}p{margin:2px 0 12px;color:#555}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:6px;border-bottom:1px solid #ccc;font-size:10pt}th{width:38%;color:#4D3443}ul{margin:4px 0 0;padding-left:16px}small{color:#555}'+
  '@page{size:A4;margin:12mm}</style></head><body><h1>EVALIA · Resumen del día</h1><p>'+esc(dayLabel(s?.day))+'</p><table>'+rows+'</table></body></html>';
}
