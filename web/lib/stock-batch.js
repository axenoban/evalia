// «Cargar llegada» y «Conteo de feria» (15-12-2026): varios modelos en una sola operación de stock.
// Solo calcula y valida; la escritura es adjust_evalia_inventory_batch (todo o nada, idempotente por solicitud).
import {centsFromBs} from './domain.js';
import {sizeGroup} from './order-preparation.js';

export const BATCH_LIMIT=200;
const INT=/^(0|[1-9]\d{0,5})$/;
// Valor a precio de lista de N prendas (precio por docena), redondeado al centavo.
export function unitsValueCents(priceDozenBs,units){
 const n=Number(units)||0;
 if(n<=0)return 0n;
 let price;try{price=centsFromBs(priceDozenBs);}catch{return 0n;}
 return (price*BigInt(n)*2n+12n)/24n;
}
export const groupLabel=g=>g==='XL'?'XL · 2XL':g==='SIN TALLA'?'Sin talla':g;
const GROUP_ORDER=['M','XL'];
const byGroup=(a,b)=>{const ia=GROUP_ORDER.indexOf(a),ib=GROUP_ORDER.indexOf(b);return (ia<0?9:ia)-(ib<0?9:ib)||a.localeCompare(b,'es');};

// Llegada: rows {modelId:{dozens,units}} → líneas válidas, errores y totales por grupo de tallas.
export function arrivalPlan(models,stock,rows){
 const byId=new Map(models.map(m=>[m.id,m])),lines=[],errors=[];
 for(const [modelId,row] of Object.entries(rows??{})){
  const model=byId.get(modelId);
  if(!model)continue;
  const d=String(row?.dozens??'').trim(),u=String(row?.units??'').trim();
  if(!d&&!u)continue;
  if((d&&!INT.test(d))||(u&&!INT.test(u))){errors.push(model.name+' '+model.size_label+': escribe números enteros.');continue;}
  const units=Number(d||0)*12+Number(u||0);
  if(units<=0)continue;
  const s=stock?.[modelId];
  if(!s||!Number.isSafeInteger(Number(s.version))){errors.push(model.name+': stock no disponible, pulsa Actualizar.');continue;}
  if(s.blocked){errors.push(model.name+': inventario en revisión.');continue;}
  lines.push({model,units,group:sizeGroup(model.size_label),value:unitsValueCents(model.price_dozen_bs,units),version:Number(s.version)});
 }
 if(lines.length>BATCH_LIMIT)errors.push('Máximo '+BATCH_LIMIT+' modelos por llegada.');
 return {lines,errors,...totalsOf(lines)};
}
function totalsOf(lines){
 const groups=new Map();
 for(const l of lines){
  const g=groups.get(l.group)||{group:l.group,label:groupLabel(l.group),units:0,models:0,value:0n};
  g.units+=l.units;g.models++;g.value+=l.value;groups.set(l.group,g);
 }
 return {
  groups:[...groups.values()].sort((a,b)=>byGroup(a.group,b.group)),
  units:lines.reduce((n,l)=>n+l.units,0),
  value:lines.reduce((n,l)=>n+l.value,0n)
 };
}

// Conteo: counts {modelId:'quedan en prendas'} → baja = venta física, alza = reposición (set_available).
export function countPlan(models,stock,counts){
 const byId=new Map(models.map(m=>[m.id,m])),lines=[],errors=[];
 for(const [modelId,raw] of Object.entries(counts??{})){
  const model=byId.get(modelId),text=String(raw??'').trim();
  if(!model||!text)continue;
  if(!INT.test(text)){errors.push(model.name+' '+model.size_label+': escribe cuántas prendas quedan (número entero).');continue;}
  const s=stock?.[modelId];
  if(!s||!Number.isSafeInteger(Number(s.version))){errors.push(model.name+': stock no disponible, pulsa Actualizar.');continue;}
  if(s.blocked){errors.push(model.name+': inventario en revisión.');continue;}
  const before=Number(s.available)||0,after=Number(text),diff=before-after;
  if(diff===0)continue;
  lines.push({model,before,after,sold:Math.max(diff,0),restocked:Math.max(-diff,0),group:sizeGroup(model.size_label),
   value:unitsValueCents(model.price_dozen_bs,Math.max(diff,0)),version:Number(s.version)});
 }
 if(lines.length>BATCH_LIMIT)errors.push('Máximo '+BATCH_LIMIT+' modelos por conteo.');
 return {lines,errors,sold:lines.reduce((n,l)=>n+l.sold,0),restocked:lines.reduce((n,l)=>n+l.restocked,0),value:lines.reduce((n,l)=>n+l.value,0n)};
}

// Solicitudes estables por intento: un reintento tras un corte repite los mismos ids (la base no duplica).
export function batchItems(lines,operation,requestIds,newId){
 return lines.map(l=>{
  const key=l.model.id+':'+operation+':'+(operation==='add'?l.units:l.after);
  if(!requestIds.has(key))requestIds.set(key,newId());
  return {modelId:l.model.id,operation,units:operation==='add'?l.units:l.after,version:l.version,requestId:requestIds.get(key)};
 });
}

// Texto para cotejar con la nota del proveedor o enviar por WhatsApp.
export function arrivalText(plan,today=''){
 const out=['*Llegada de mercadería*'+(today?' ('+today+')':''),plan.units+' prendas ('+dozensText(plan.units)+')'];
 for(const g of plan.groups)out.push('• '+g.label+': '+dozensText(g.units)+' · '+g.models+(g.models===1?' modelo':' modelos'));
 out.push('');
 for(const l of [...plan.lines].sort((a,b)=>byGroup(a.group,b.group)||a.model.name.localeCompare(b.model.name,'es')))out.push('- '+l.model.name+' · '+l.model.size_label+': '+dozensText(l.units));
 return out.join('\n');
}
export function dozensText(units){
 const n=Number(units)||0,d=Math.floor(n/12),r=n%12;
 return [d?d+(d===1?' docena':' docenas'):'',r?r+(r===1?' prenda':' prendas'):''].filter(Boolean).join(' + ')||'0';
}
