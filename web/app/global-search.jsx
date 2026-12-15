'use client';
// Barra superior (PC): una sola caja para encontrar cliente, pedido o modelo. Ctrl+K enfoca la búsqueda.

import {useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {globalSearch,searchEntries} from '../lib/global-search.js';
import {displayWhatsApp} from '../lib/customer-duplicates.js';
import {displayDate} from './ui-common.jsx';

const ORDER_STATUS={active:'En curso',completed:'Completado'};
export function GlobalSearch({data,canManage,onCustomer,onOrder,onModel}){
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const deferred=useDeferredValue(query);
 const result=useMemo(()=>globalSearch(data,deferred,{canManage}),[data,deferred,canManage]);
 const entries=searchEntries(result);
 const box=useRef(null),input=useRef(null);
 useEffect(()=>{
  const outside=e=>{if(!box.current?.contains(e.target))setOpen(false);};
  const shortcut=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();input.current?.focus();setOpen(true);}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',shortcut);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',shortcut);};
 },[]);
 useEffect(()=>setActive(0),[deferred]);
 function pick(entry){
  if(!entry)return;
  setOpen(false);setQuery('');input.current?.blur();
  if(entry.kind==='customer')onCustomer(entry.item);
  else if(entry.kind==='order')onOrder(entry.item.id);
  else onModel(entry.item);
 }
 function key(e){
  if(e.key==='Escape'){setOpen(false);return;}
  if(!entries.length)return;
  if(e.key==='ArrowDown'){e.preventDefault();setOpen(true);setActive(i=>(i+1)%entries.length);}
  else if(e.key==='ArrowUp'){e.preventDefault();setActive(i=>(i-1+entries.length)%entries.length);}
  else if(e.key==='Enter'){e.preventDefault();pick(entries[active]);}
 }
 const showing=open&&query.trim().length>=2;
 let index=-1;
 const option=(entry,content)=>{index++;const i=index;return <li key={entry.kind+entry.item.id} id={'ev-gs-'+i} role="option" aria-selected={active===i}>
  <button type="button" tabIndex={-1} className={active===i?'is-active':''} onMouseEnter={()=>setActive(i)} onClick={()=>pick(entry)}>{content}</button></li>;};
 return <div className="ev-global-search" ref={box}>
  <label className="search"><span aria-hidden="true">⌕</span>
   <input ref={input} type="search" role="combobox" aria-expanded={showing} aria-controls="ev-global-results" aria-autocomplete="list"
    aria-activedescendant={showing&&entries.length?'ev-gs-'+active:undefined} aria-label="Buscar cliente, pedido o modelo"
    placeholder="Buscar cliente, pedido o modelo…  (Ctrl+K)" value={query}
    onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);}} onKeyDown={key}/></label>
  {showing&&<div className="ev-global-results" id="ev-global-results">
   {!result.total?<p className="small-note">Sin resultados para «{query.trim()}».</p>:<ul role="listbox" aria-label="Resultados">
    {result.customers.length>0&&<li className="ev-gs-heading" role="presentation">Clientes{result.moreCustomers?' (+'+result.moreCustomers+')':''}</li>}
    {result.customers.map(c=>option({kind:'customer',item:c},<><strong>{c.name}</strong><small>{displayWhatsApp(c.whatsapp)}{c.shipping_destination?' · '+c.shipping_destination:''}</small></>))}
    {result.orders.length>0&&<li className="ev-gs-heading" role="presentation">Pedidos</li>}
    {result.orders.map(o=>option({kind:'order',item:o},<><strong>{o.customer?.name||'Cliente'}</strong><small>{ORDER_STATUS[o.status]||o.status} · {displayDate(o.confirmed_at)}</small></>))}
    {result.models.length>0&&<li className="ev-gs-heading" role="presentation">Modelos</li>}
    {result.models.map(m=>option({kind:'model',item:m},<><strong>{m.name}</strong><small>Talla {m.size_label}{m.is_active?'':' · inhabilitado'}</small></>))}
   </ul>}
  </div>}
 </div>;
}
