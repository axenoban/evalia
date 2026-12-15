// E3: periodos de estadísticas en días de Bolivia y hora de Bolivia para el libro Excel.
// Las cifras las calcula el servidor (get_evalia_owner_stats); aquí solo se arman rangos y archivos.
import {boliviaDay,validDay} from './record-date-filters.js';
import {dateBounds} from './order-page.js';

export const STATS_PRESETS=Object.freeze([['today','Hoy'],['week','Últimos 7 días'],['month','Este mes'],['year','Este año'],['custom','Rango']]);
export const MAX_STATS_DAYS=1830;
const shift=(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};

export function statsRange(preset='month',from='',to='',now=new Date()){
 const today=boliviaDay(now);
 let range;
 if(preset==='today')range={from:today,to:today};
 else if(preset==='week')range={from:shift(today,-6),to:today};
 else if(preset==='month')range={from:today.slice(0,7)+'-01',to:today};
 else if(preset==='year')range={from:today.slice(0,4)+'-01-01',to:today};
 else if(preset==='custom')range={from,to};
 else return {from:'',to:'',valid:false,error:'Periodo no reconocido.'};
 if(!validDay(range.from)||!validDay(range.to))return {...range,valid:false,error:'Elige la fecha inicial y la final.'};
 if(range.from>range.to)return {...range,valid:false,error:'La fecha inicial no puede ser posterior a la final.'};
 const days=(Date.parse(range.to)-Date.parse(range.from))/86400000+1;
 if(days>MAX_STATS_DAYS)return {...range,valid:false,error:'El periodo máximo es de 5 años.'};
 const {lower,upper}=dateBounds({from:range.from,to:range.to,valid:true});
 return {...range,valid:true,lower,upper,days};
}

const stamp=new Intl.DateTimeFormat('en-CA',{timeZone:'America/La_Paz',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
export function boliviaStamp(value){
 const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';
 const p=Object.fromEntries(stamp.formatToParts(d).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+' '+(p.hour==='24'?'00':p.hour)+':'+p.minute;
}
export function barScale(values){const max=Math.max(0,...values.map(v=>Number(v)||0));return v=>max>0?Math.max(0,(Number(v)||0)/max):0;}

// Filtro por talla (14-12-2026). XL, 2XL y XXL forman un grupo (los prepara la misma persona); el servidor
// normaliza el grupo con evalia_security.size_group. '' = todas las tallas.
export const STATS_SIZE_GROUPS=Object.freeze([['','Todas'],['M','M'],['XL','XL · 2XL']]);
export const sizeGroupLabel=group=>group==='XL'?'XL · 2XL':group==='SIN TALLA'?'Sin talla':group;

const MONTHS=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const lastDayOf=(year,month)=>new Date(Date.UTC(year,month,0)).getUTCDate();
const shortDay=day=>Number(day.slice(8,10))+' '+MONTHS[Number(day.slice(5,7))-1];
// Periodo con el que se compara: el mismo tramo del mes o del año anterior para «Este mes» y «Este año»
// (1–14 dic contra 1–14 nov), el día anterior para «Hoy» y el mismo número de días inmediatamente antes en el resto.
export function previousRange(preset,range){
 if(!range?.valid)return null;
 let from,to,label;
 if(preset==='month'||preset==='year'){
  const [y,m,d]=range.to.split('-').map(Number);
  const py=preset==='year'||m===1?y-1:y,pm=preset==='year'?m:(m===1?12:m-1);
  const day=Math.min(d,lastDayOf(py,pm));
  from=preset==='year'?py+'-01-01':py+'-'+String(pm).padStart(2,'0')+'-01';
  to=py+'-'+String(pm).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  label=preset==='year'?'mismo tramo de '+py:'1–'+day+' '+MONTHS[pm-1];
 }else{
  to=shift(range.from,-1);from=shift(range.from,-range.days);
  label=preset==='today'?'ayer':range.days===7&&preset==='week'?'los 7 días anteriores':from===to?shortDay(from):shortDay(from)+' – '+shortDay(to);
 }
 const {lower,upper}=dateBounds({from,to,valid:true});
 return {from,to,lower,upper,label,valid:true};
}
// Variación porcentual para mostrar junto a una cifra. Sin base anterior no hay porcentaje.
export function changeLabel(current,previous){
 const c=Number(current)||0,p=Number(previous)||0;
 if(p===0)return c===0?{text:'sin cambios',trend:'flat'}:{text:'sin ventas antes',trend:'up'};
 const pct=Math.round((c-p)/p*100);
 if(pct===0)return {text:'igual',trend:'flat'};
 return {text:(pct>0?'+':'−')+Math.abs(pct)+' %',trend:pct>0?'up':'down'};
}
// Totales por grupo de tallas (M y XL·2XL) a partir de las filas por talla del servidor, con su participación.
export function sizeGroupTotals(sizes=[]){
 const groups=new Map();
 for(const s of sizes){
  const key=s.group||'SIN TALLA';
  const g=groups.get(key)||{group:key,label:sizeGroupLabel(key),sizes:[],order_units:0,physical_units:0,units:0,order_amount:0,physical_amount:0,amount:0};
  g.sizes.push(s.size);
  for(const field of ['order_units','physical_units','units','order_amount','physical_amount','amount'])g[field]+=Number(s[field])||0;
  groups.set(key,g);
 }
 const list=[...groups.values()].sort((a,b)=>b.units-a.units||a.group.localeCompare(b.group));
 const total=list.reduce((n,g)=>n+g.units,0);
 return list.map(g=>({...g,amount:Math.round(g.amount*100)/100,order_amount:Math.round(g.order_amount*100)/100,
  physical_amount:Math.round(g.physical_amount*100)/100,share:total?Math.round(g.units/total*1000)/10:0}));
}
// Prendas vendidas por día o mes apiladas por grupo (pedidos + ventas físicas). Tallas que no son M ni XL·2XL
// se suman en «Otras» para no inventar colores nuevos por cada talla rara.
export const STACK_GROUPS=Object.freeze([['M','M'],['XL','XL · 2XL'],['OTRAS','Otras tallas']]);
export function seriesBySizeGroup(series=[]){
 return series.map(s=>{
  const row={bucket:s.bucket,M:0,XL:0,OTRAS:0,total:0};
  for(const [grp,v] of Object.entries(s.groups||{})){
   const units=(Number(v?.order_units)||0)+(Number(v?.physical_units)||0);
   row[grp==='M'||grp==='XL'?grp:'OTRAS']+=units;row.total+=units;
  }
  return row;
 });
}
// Filas de las hojas «Por talla» y «Por día/mes» del Excel: cada talla y al final el subtotal de cada grupo.
export function excelSizeRows(stats){
 const sizes=(stats.sizes||[]).map(s=>[sizeGroupLabel(s.group),s.size||'Sin talla',Number(s.orders),Number(s.order_units),Number(s.order_amount),
  Number(s.physical_units),Number(s.physical_amount),Number(s.units),Number(s.amount)]);
 return [...sizes,...sizeGroupTotals(stats.sizes||[]).map(g=>['Subtotal '+g.label,String(g.share).replace('.',',')+' % de las prendas','',g.order_units,g.order_amount,g.physical_units,g.physical_amount,g.units,g.amount])];
}
export function excelSeriesRows(stats){
 const stacks=seriesBySizeGroup(stats.series||[]);
 return (stats.series||[]).map((s,i)=>[s.bucket,Number(s.orders),Number(s.orders_amount),Number(s.payments_amount),stacks[i].M,stacks[i].XL,stacks[i].OTRAS,Number(s.physical_units)]);
}
export const dozensLabel=units=>{const n=Number(units)||0;const d=Math.floor(n/12),r=n%12;return d+(r?' doc. + '+r:' doc.');};
// Ganancia estimada (15-12-2026): ingresos de modelos con costo por docena cargado menos ese costo.
// Los modelos sin costo se informan aparte y no entran en el margen.
export function profitSummary(profit){
 if(!profit)return null;
 const revenue=Number(profit.revenue)||0,cost=Number(profit.cost)||0,gain=Math.round((revenue-cost)*100)/100;
 return {revenue,cost,gain,margin:revenue>0?Math.round(gain/revenue*1000)/10:null,units:Number(profit.units)||0,
  missingUnits:Number(profit.units_without_cost)||0,missingAmount:Number(profit.amount_without_cost)||0,
  missingModels:Number(profit.models_without_cost)||0,models:Array.isArray(profit.models)?profit.models:[]};
}
// Ritmo de venta: prendas por día desde que el modelo está a la venta en el periodo, y días estimados para agotar lo libre.
export function daysLeftLabel(row){
 if(Number(row?.available)<=0)return 'Agotado';
 const d=row?.days_left;
 if(d===null||d===undefined)return '—';
 return d<=1?'≈ 1 día':'≈ '+d+' días';
}
export const perDayLabel=v=>{const n=Number(v)||0;return (n>=10?Math.round(n):n.toFixed(1).replace('.',','))+' / día';};
