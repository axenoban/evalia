// «Stock ahora» del Resumen (decisión del propietario, 15-12-2026).
// Lo que llegó HOY (hora de Bolivia) se puede alistar al instante; lo anterior está en tienda. La marca
// «Nuevo / Stock nuevo» sigue durando 3 días. Solo presenta: la disponibilidad viene de SQL (stock.available) y
// las prendas de hoy de stock.arrived_today (lote del personal).
import {boliviaDay} from './record-date-filters.js';
import {freshnessTime,hasAvailableStock,recentLabel} from './dashboard-presentation.js';
import {sizeGroup} from './order-preparation.js';
import {groupLabel} from './stock-batch.js';

const GROUP_ORDER=['M','XL'];
const groupRank=g=>{const i=GROUP_ORDER.indexOf(g);return i<0?9:i;};
const dayNumber=day=>day?Date.parse(day+'T00:00:00Z')/86400000:NaN;
const units=rows=>rows.reduce((n,r)=>n+(r.blocked?0:r.available),0);

// Días de calendario (Bolivia) entre la última llegada y hoy; null si no hay fecha.
export function daysSinceArrival(model,stock,now=Date.now()){
 const t=freshnessTime(model,stock);
 if(!t)return null;
 const diff=dayNumber(boliviaDay(now))-dayNumber(boliviaDay(t));
 return Number.isFinite(diff)?Math.max(0,diff):null;
}
export function arrivalLabel(days){
 if(days===null||days===undefined)return '';
 return days===0?'Llegó hoy':days===1?'Llegó ayer':'Llegó hace '+days+' días';
}
// Prendas que llegaron hoy. Con el dato de la base se usa tal cual; sin él (base anterior) solo se sabe que hubo
// una llegada hoy, sin cantidad (null).
export function arrivedToday(model,stock,now=Date.now()){
 const n=Number(stock?.arrived_today);
 if(stock&&stock.arrived_today!==undefined&&stock.arrived_today!==null&&Number.isSafeInteger(n))return Math.max(0,n);
 return daysSinceArrival(model,stock,now)===0?null:0;
}

export function stockNow(models,stocks,now=Date.now()){
 const rows=[];
 for(const model of models??[]){
  const stock=stocks?.[model.id];
  if(!hasAvailableStock(model,stock))continue;
  const today=arrivedToday(model,stock,now);
  const days=daysSinceArrival(model,stock,now);
  rows.push({model,stock,available:Number(stock.available),blocked:Boolean(stock.blocked),
   group:sizeGroup(model.size_label),today,isToday:today===null||today>0,days,
   badge:recentLabel(model,now,stock),fresh:freshnessTime(model,stock)});
 }
 const byFresh=(a,b)=>b.fresh-a.fresh||a.model.name.localeCompare(b.model.name,'es');
 const todayRows=rows.filter(r=>r.isToday).sort((a,b)=>groupRank(a.group)-groupRank(b.group)||byFresh(a,b));
 const storeRows=rows.filter(r=>!r.isToday);
 const groups=[...new Set(storeRows.map(r=>r.group))].sort((a,b)=>groupRank(a)-groupRank(b)||a.localeCompare(b,'es'))
  .map(g=>{const list=storeRows.filter(r=>r.group===g).sort(byFresh);
   return {key:g,label:groupLabel(g),rows:list,units:units(list)};});
 // Los totales cuentan como el indicador «Modelos con stock»: sin los modelos en revisión (se listan, pero no suman).
 const sellable=rows.filter(r=>!r.blocked);
 const totals=[...new Set(sellable.map(r=>r.group))].sort((a,b)=>groupRank(a)-groupRank(b)||a.localeCompare(b,'es'))
  .map(g=>({key:g,label:groupLabel(g),models:sellable.filter(r=>r.group===g).length}));
 return {rows,today:todayRows,groups,totals,models:sellable.length,units:units(sellable),
  todayUnits:todayRows.reduce((n,r)=>n+(r.blocked?0:r.today??0),0),todayUnknown:todayRows.some(r=>r.today===null)};
}
// Orden de las tarjetas con foto: hoy primero, después lo más reciente.
export function photoOrder(view){
 return [...view.today,...view.groups.flatMap(g=>g.rows)];
}
