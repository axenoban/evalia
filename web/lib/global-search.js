// Búsqueda única (PC): clientes, pedidos vigentes y modelos desde la barra superior. Solo lee el espacio cargado.
import {findBookingCustomers} from './booking-review.js';
import {matchesSearch,searchKey} from './search-text.js';

export const SEARCH_LIMITS=Object.freeze({customers:5,orders:5,models:5});
export function globalSearch(data,query,{canManage=true}={}){
 const key=searchKey(query);
 if(key.length<2||!data)return {customers:[],orders:[],models:[],total:0};
 const customers=findBookingCustomers(data.customers??[],query);
 const ids=new Set(customers.map(c=>c.id)),byId=new Map((data.customers??[]).map(c=>[c.id,c]));
 const orders=(data.orders??[])
  .filter(o=>!o.archived_at&&o.status!=='voided'&&ids.has(o.customer_id))
  .sort((a,b)=>(a.status==='active'?0:1)-(b.status==='active'?0:1)||String(b.confirmed_at).localeCompare(String(a.confirmed_at)))
  .slice(0,SEARCH_LIMITS.orders)
  .map(o=>({...o,customer:byId.get(o.customer_id)}));
 const models=(data.models??[])
  .filter(m=>(canManage||m.is_active)&&matchesSearch(m.name+' '+m.size_label,query))
  .sort((a,b)=>(a.is_active===b.is_active?0:a.is_active?-1:1)||a.name.localeCompare(b.name,'es'))
  .slice(0,SEARCH_LIMITS.models);
 const shown=customers.slice(0,SEARCH_LIMITS.customers);
 return {customers:shown,orders,models,total:shown.length+orders.length+models.length,moreCustomers:Math.max(customers.length-shown.length,0)};
}
// Lista plana en el orden en que se muestran (para teclado: flechas y Enter).
export function searchEntries(result){
 return [...result.customers.map(item=>({kind:'customer',item})),...result.orders.map(item=>({kind:'order',item})),...result.models.map(item=>({kind:'model',item}))];
}
