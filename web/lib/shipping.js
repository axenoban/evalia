// Envíos: destinos sin duplicados por mayúsculas, tildes o espacios, y pedidos «Por enviar» agrupados por destino.
import {normalizeDestination} from './delivery.js';

// Clave de comparación: «Santa Cruz », «santa  cruz» y «Sánta Cruz» son el mismo destino.
export function destinationKey(value){
 return normalizeDestination(value).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()
  .replace(/[.,;:]+$/,'').trim();
}

// Destinos conocidos (clientes y pedidos): una sola escritura por destino, la más usada (a igualdad, la primera).
export function destinationOptions(values,limit=300){
 const groups=new Map();
 for(const raw of values){
  const text=normalizeDestination(raw),key=destinationKey(text);
  if(text.length<2||!key)continue;
  const group=groups.get(key)||{key,count:0,spellings:new Map()};
  group.count++;group.spellings.set(text,(group.spellings.get(text)??0)+1);
  groups.set(key,group);
 }
 return [...groups.values()]
  .map(g=>({key:g.key,count:g.count,label:[...g.spellings.entries()].sort((a,b)=>b[1]-a[1])[0][0]}))
  .sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'es'))
  .slice(0,limit);
}
export function workspaceDestinations(data){
 return destinationOptions([
  ...(data?.customers??[]).map(c=>c.shipping_destination),
  ...(data?.orders??[]).filter(o=>o.fulfillment_method==='shipping').map(o=>o.shipping_destination)
 ].filter(Boolean));
}
// Si lo escrito coincide con un destino conocido (sin mirar mayúsculas ni tildes), se usa la escritura existente.
export function snapDestination(value,options){
 const key=destinationKey(value);
 if(!key)return normalizeDestination(value);
 return options.find(o=>o.key===key)?.label??normalizeDestination(value);
}

// Pedidos activos con envío, agrupados por destino (para despachar e imprimir etiquetas juntas).
export function shippingGroups(orders,customers=[]){
 const byId=new Map(customers.map(c=>[c.id,c])),groups=new Map();
 for(const o of orders??[]){
  if(o.fulfillment_method!=='shipping')continue;
  const label=normalizeDestination(o.shipping_destination),key=destinationKey(label)||'sin-destino';
  const group=groups.get(key)||{key,label:label||'Sin destino',orders:[],units:0,ready:0};
  const customer=byId.get(o.customer_id)??null;
  const units=(o.lines??[]).reduce((n,l)=>n+(Number(l.quantity)||0),0);
  group.orders.push({order:o,customer,units});
  group.units+=units;
  if(o.prepared_at)group.ready++;
  groups.set(key,group);
 }
 return [...groups.values()]
  .map(g=>({...g,orders:g.orders.sort((a,b)=>String(a.customer?.name??'').localeCompare(String(b.customer?.name??''),'es'))}))
  .sort((a,b)=>b.orders.length-a.orders.length||a.label.localeCompare(b.label,'es'));
}
