// Pedidos (paquete 14-12-2026): filtros por estado de preparación y lista «Qué preparar» por talla.
// Una sola consulta trae los pedidos activos con sus líneas y colores sueltos (RLS de personal); los conteos,
// la lista agregada y los IDs de «Falta M / Falta XL» se calculan aquí, sin escribir nada.
import {readAllPages} from './workspace-pagination.js';
import {isGroupPrepared,preparationGroups,sizeGroup} from './order-preparation.js';

export const ORDER_FILTERS=Object.freeze([['all','Todos'],['prep','Por preparar'],['missing-M','Falta M'],['missing-XL','Falta XL · 2XL'],['ready','Listos para entregar'],['completed','Completados']]);
// Archivo: completados y anulados nunca juntos; los registros de prueba aparte (decisión del propietario, 14-12-2026).
export const ARCHIVE_FILTERS=Object.freeze([['completed','Completados'],['voided','Anulados'],['tests','Pruebas o errores']]);
export const FILTERS_BY_VIEW=Object.freeze({active:ORDER_FILTERS.map(([id])=>id),archived:ARCHIVE_FILTERS.map(([id])=>id)});
// Mismo criterio que evalia_security.is_test_archive (motivo predefinido del diálogo de archivo).
export const TEST_ARCHIVE_PATTERN='registro de prueba%';
export const isTestArchive=reason=>String(reason??'').trim().toLowerCase().startsWith('registro de prueba');
// Límite de IDs en la URL de la API para «Falta M / XL» (los pedidos por preparar son el trabajo del día).
export const BOARD_ID_LIMIT=150;
export const PREP_GROUPS=Object.freeze([['M','Talla M'],['XL','XL · 2XL']]);

const BOARD_SELECT='id,customer_id,confirmed_at,prepared_at,prepared_groups,fulfillment_method,shipping_destination,recipient_name,recipient_phone,order_lines(id,model_id,dozen_count,extra_units,quantity,model_name_snapshot,size_label_snapshot,order_extra_colors(color_id,position,color_name_snapshot,color_hex_snapshot))';
export async function loadOrderBoard(db,signal){
 const active=readAllPages(()=>{
  let q=db.from('orders').select(BOARD_SELECT,{count:'exact'}).eq('status','active').is('archived_at',null)
   .order('confirmed_at',{ascending:true}).order('id',{ascending:true});
  return signal?q.abortSignal(signal):q;
 },['id'],'Preparación de pedidos');
 let completedQuery=db.from('orders').select('id',{count:'exact',head:true}).eq('status','completed').is('archived_at',null);
 if(signal)completedQuery=completedQuery.abortSignal(signal);
 const [orders,completed]=await Promise.all([active,completedQuery]);
 if(completed.error)throw Error('Pedidos completados: '+completed.error.message);
 return {orders:orders.data.map(o=>({...o,lines:o.order_lines??[]})),completed:completed.count??0};
}

// Conteos de cada filtro e IDs de los pedidos a los que les falta un grupo de tallas.
export function boardSummary(board){
 const missing={M:[],XL:[]};let prep=0,ready=0;
 for(const o of board?.orders??[]){
  const groups=preparationGroups(o),pending=groups.filter(g=>!isGroupPrepared(o,g.group));
  if(!o.prepared_at)prep++;else ready++;
  for(const g of pending)if(missing[g.group])missing[g.group].push(o.id);
 }
 return {counts:{prep,ready,'missing-M':missing.M.length,'missing-XL':missing.XL.length,completed:board?.completed??0},ids:{'missing-M':missing.M,'missing-XL':missing.XL}};
}

function colorOf(c,colors){
 const known=colors?.find(x=>x.id===c.color_id);
 return {name:c.color_name_snapshot||known?.name||'Color',hex:c.color_hex_snapshot||known?.hex_code||''};
}
// Composición de una línea: docenas surtidas + sueltas con color. Líneas antiguas (sin desglose) se muestran
// en prendas con las docenas completas que contienen y el resto como sueltas sin color.
export function lineParts(line,colors=[]){
 const qty=Number(line.quantity)||0;
 if(line.dozen_count===null||line.dozen_count===undefined){const d=Math.floor(qty/12);return {dozens:d,extras:qty-d*12,colors:[],legacy:true,units:qty};}
 const extras=[...(line.order_extra_colors??[])].sort((a,b)=>(a.position??0)-(b.position??0)).map(c=>colorOf(c,colors));
 return {dozens:Number(line.dozen_count)||0,extras:Number(line.extra_units)||0,colors:extras,legacy:false,units:qty};
}
// «Qué preparar»: por grupo de tallas, solo lo pendiente (grupos no marcados como preparados), agrupado por
// modelo y talla con docenas, sueltas por color y el detalle de cada pedido (cliente y fecha).
export function preparationList(board,group,{colors=[],customers=[]}={}){
 const items=new Map();let orders=0;
 for(const o of board?.orders??[]){
  if(isGroupPrepared(o,group))continue;
  const lines=(o.lines??[]).filter(l=>sizeGroup(l.size_label_snapshot)===group);
  if(!lines.length)continue;
  orders++;
  const customer=customers.find(c=>c.id===o.customer_id)?.name||'Cliente';
  for(const l of lines){
   const size=String(l.size_label_snapshot??'').trim().toUpperCase()||'Sin talla',name=l.model_name_snapshot||'Modelo';
   const key=name+'\u0000'+size;
   const item=items.get(key)||{key,name,size,dozens:0,extras:0,units:0,colorCounts:new Map(),orders:[]};
   const parts=lineParts(l,colors);
   item.dozens+=parts.dozens;item.extras+=parts.extras;item.units+=parts.units;
   for(const c of parts.colors){const prev=item.colorCounts.get(c.name);item.colorCounts.set(c.name,{name:c.name,hex:prev?.hex||c.hex,count:(prev?.count??0)+1});}
   item.orders.push({orderId:o.id,customer,confirmed_at:o.confirmed_at,...parts});
   items.set(key,item);
  }
 }
 const list=[...items.values()].map(({colorCounts,...item})=>({...item,
  colors:[...colorCounts.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'es')),
  untinted:item.extras-[...colorCounts.values()].reduce((n,v)=>n+v.count,0)}))
  .sort((a,b)=>a.name.localeCompare(b.name,'es')||a.size.localeCompare(b.size,'es'));
 const totals=list.reduce((t,i)=>({dozens:t.dozens+i.dozens,extras:t.extras+i.extras,units:t.units+i.units}),{dozens:0,extras:0,units:0});
 return {group,orders,items:list,totals};
}
export const piecesLabel=({dozens,extras})=>[dozens?dozens+(dozens===1?' docena':' docenas'):'',extras?extras+(extras===1?' suelta':' sueltas'):''].filter(Boolean).join(' + ')||'0';
// Texto para copiar y enviar por WhatsApp a quien prepara esa talla.
export function preparationText(list,label,today=''){
 if(!list.items.length)return label+': nada pendiente.';
 const lines=['*Qué preparar · '+label+'*'+(today?' ('+today+')':''),list.orders+(list.orders===1?' pedido':' pedidos')+' · '+piecesLabel(list.totals)+' ('+list.totals.units+' prendas)',''];
 for(const i of list.items){
  lines.push('• '+i.name+' · '+i.size+': '+piecesLabel(i));
  if(i.colors.length)lines.push('   Sueltas: '+i.colors.map(c=>c.name+(c.count>1?' ×'+c.count:'')).join(', '));
  for(const o of i.orders)lines.push('   - '+o.customer+': '+piecesLabel(o)+(o.colors.length?' ('+o.colors.map(c=>c.name).join(', ')+')':''));
 }
 return lines.join('\n');
}
