'use client';
// Pedidos: filtros por estado de preparación, lista «Qué preparar» por talla y archivo de completados en un paso.
// Todo se calcula con una consulta de solo lectura (loadPreparationBoard); las escrituras pasan por el panel.

import {useEffect,useMemo,useState} from 'react';
import {loadPreparationBoard} from '../lib/api.js';
import {ARCHIVE_FILTERS,ORDER_FILTERS,PREP_GROUPS,boardSummary,piecesLabel,preparationList,preparationText} from '../lib/order-board.js';
import {boliviaDay} from '../lib/record-date-filters.js';
import {shippingGroups} from '../lib/shipping.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {displayDate} from './ui-common.jsx';
import {UiIcon} from './brand.jsx';

// La lista se vuelve a leer con cada actualización del panel (después de marcar una talla o cobrar).
export function useOrderBoard(workspace,enabled){
 const [state,setState]=useState({board:null,error:'',workspace:null});
 useEffect(()=>{
  if(!enabled)return;
  const controller=new AbortController();let active=true;
  loadPreparationBoard(controller.signal)
   .then(board=>{if(active)setState({board,error:'',workspace});})
   .catch(e=>{if(active&&!controller.signal.aborted)setState(s=>({...s,error:e.message||'No se pudo leer la preparación.',workspace}));});
  return ()=>{active=false;controller.abort();};
 },[workspace,enabled]);
 const summary=useMemo(()=>state.board?boardSummary(state.board):null,[state.board]);
 return {board:state.board,summary,error:state.error,fresh:state.workspace===workspace};
}

export function OrderFilterChips({archived,value,onChange,counts,busy}){
 const options=archived?ARCHIVE_FILTERS:ORDER_FILTERS;
 return <div className="ev-order-filters" role="group" aria-label={archived?'Tipo de pedido archivado':'Estado del pedido'}>
  {options.map(([id,label])=>{const n=counts?.[id];return <button key={id} type="button" className={'pill'+(value===id?' active':'')} aria-pressed={value===id} disabled={busy} onClick={()=>onChange(id)}>
   {label}{Number.isInteger(n)&&<span className="ev-filter-count">{n}</span>}</button>;})}
 </div>;
}

function Swatch({hex}){const ok=/^#[\da-f]{6}$/i.test(hex||'');return <span className={'ev-prep-swatch'+(ok?'':' is-unknown')} style={ok?{background:hex}:undefined} aria-hidden="true"/>;}
function PreparationItem({item}){
 return <li className="ev-prep-item">
  <div className="ev-prep-item-head">
   <span className="ev-prep-model"><strong>{item.name}</strong><span className="ev-prep-size">Talla {item.size}</span></span>
   <span className="ev-prep-qty"><strong>{piecesLabel(item)}</strong><small>{item.units} prendas</small></span>
  </div>
  {item.colors.length>0&&<p className="ev-prep-colors"><span className="ev-prep-colors-label">Sueltas:</span>
   {item.colors.map(c=><span key={c.name} className="ev-prep-color"><Swatch hex={c.hex}/>{c.name}{c.count>1&&<b>×{c.count}</b>}</span>)}
   {item.untinted>0&&<span className="ev-prep-color">{item.untinted} sin color elegido</span>}</p>}
  <details className="ev-prep-orders"><summary>{item.orders.length===1?'1 pedido':item.orders.length+' pedidos'}</summary>
   <ul>{item.orders.map((o,i)=><li key={o.orderId+'-'+i}><span>{o.customer}<small>{displayDate(o.confirmed_at)}</small></span>
    <span>{piecesLabel(o)}{o.colors.length>0&&<small>{o.colors.map(c=>c.name).join(', ')}</small>}{o.legacy&&<small>Composición antigua</small>}</span></li>)}</ul>
  </details>
 </li>;
}
function Colors({colors}){
 return colors.map((c,i)=><span key={c.name+'-'+i} className="ev-prep-color"><Swatch hex={c.hex}/>{c.name}</span>);
}
// Un cliente (pedido): lo que va en su bolsa para esta talla. «Marcar lista» usa la misma acción que el botón
// del pedido; al confirmarse, el pedido sale de esta lista (se puede deshacer desde el pedido).
function PreparationClient({client,index,group,onPreparation,busy}){
 return <li className="ev-prep-item ev-prep-client">
  <div className="ev-prep-item-head">
   <span className="ev-prep-model"><strong><span className="ev-prep-index">{index}.</span> {client.customer}</strong>
    <span className="ev-prep-size">Pedido del {displayDate(client.confirmed_at)}{client.repeated&&' · este cliente tiene otro pedido en la lista'}</span></span>
   <span className="ev-prep-qty"><strong>{piecesLabel(client.totals)}</strong><small>{client.totals.units} prendas</small></span>
  </div>
  <ul className="ev-prep-lines">{client.lines.map(l=><li key={l.key}>
   <span className="ev-prep-line-name">{l.name} <small>{l.size}</small></span>
   <span className="ev-prep-line-qty">{piecesLabel(l)}</span>
   {l.colors.length>0&&<span className="ev-prep-colors ev-prep-line-colors"><span className="ev-prep-colors-label">Sueltas:</span><Colors colors={l.colors}/></span>}
   {l.legacy&&<small className="ev-prep-line-note">Composición antigua: sueltas sin color elegido</small>}
  </li>)}</ul>
  {onPreparation&&<div className="ev-prep-client-actions">
   <button type="button" className="button button-outline ev-prep-done" disabled={busy}
    aria-label={'Marcar preparada talla '+client.label+': '+client.customer} onClick={()=>onPreparation(client.order,group,client.label)}>✓ Marcar {client.label} lista</button>
  </div>}
 </li>;
}
const PREP_VIEWS=Object.freeze([['client','Por cliente'],['model','Por modelo']]);
// «Qué preparar»: lo pendiente por talla (M y XL·2XL los preparan personas distintas). Por cliente (cada pedido se
// arma por separado, decisión del propietario 16-12-2026); «Por modelo» suma lo que hay que sacar del depósito.
export function PreparationPanel({board,colors,customers,error,onPreparation=null,busy=false}){
 const lists=useMemo(()=>board?PREP_GROUPS.map(([group,label])=>({label,...preparationList(board,group,{colors,customers})})):null,[board,colors,customers]);
 const [tab,setTab]=useState(null),[copied,setCopied]=useState(''),[view,setView]=useState('client');
 if(error&&!board)return <p className="small-note" role="status">No se pudo armar la lista «Qué preparar»: {error}</p>;
 if(!lists)return null;
 const pending=lists.filter(l=>l.items.length);
 const current=lists.find(l=>l.group===tab)??pending[0]??lists[0];
 async function copy(){
  try{await navigator.clipboard.writeText(preparationText(current,current.label,boliviaDay(new Date())));setCopied(current.group);window.setTimeout(()=>setCopied(''),2500);}
  catch{setCopied('error');}
 }
 // Cerrado al entrar (decisión del propietario 16-12-2026): el resumen de la cabecera basta y deja ver los pedidos.
 return <details className="ev-prep-board">
  <summary><span className="ev-prep-title"><span className="ev-head-icon" aria-hidden="true"><UiIcon name="clipboard"/></span> Qué preparar</span>
   <span className="ev-prep-summary">{pending.length?lists.map(l=><span key={l.group}><b>{l.label}:</b> {l.items.length?piecesLabel(l.totals):'listo'}</span>):<span>Todo preparado</span>}</span>
   <span aria-hidden="true" className="ev-prep-chevron">⌄</span></summary>
  <div className="ev-prep-body">
   <div className="ev-prep-tabs" role="group" aria-label="Talla a preparar">
    {lists.map(l=><button key={l.group} type="button" className={'pill'+(current.group===l.group?' active':'')} aria-pressed={current.group===l.group} onClick={()=>setTab(l.group)}>
     {l.label}<span className="ev-filter-count">{l.orders}</span></button>)}
   </div>
   {current.items.length?<>
    <div className="ev-prep-totals"><p><strong>{piecesLabel(current.totals)}</strong> · {current.totals.units} prendas en {current.orders} {current.orders===1?'pedido':'pedidos'}</p>
     <div className="ev-prep-actions">
      <div className="ev-prep-view" role="group" aria-label="Ordenar la lista">
       {PREP_VIEWS.map(([id,label])=><button key={id} type="button" aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}
      </div>
      <button type="button" className="button button-outline" onClick={copy}>{copied===current.group?'✓ Copiado':'Copiar para WhatsApp'}</button>
     </div></div>
    {copied==='error'&&<p className="small-note" role="alert">No se pudo copiar en este navegador.</p>}
    {view==='client'?<ol className="ev-prep-items">{current.clients.map((c,i)=><PreparationClient key={c.orderId} client={c} index={i+1} group={current.group} onPreparation={onPreparation} busy={busy}/>)}</ol>:
     <ol className="ev-prep-items">{current.items.map(item=><PreparationItem key={item.key} item={item}/>)}</ol>}
    <p className="small-note">Solo pedidos activos con esta talla sin marcar como lista, del más antiguo al más reciente. Al marcarlo listo (aquí o en el pedido) sale de esta lista; se deshace desde el pedido. Las docenas son surtidas; las sueltas llevan el color elegido.</p>
   </>:<p className="small-note">Nada pendiente en {current.label}.</p>}
  </div>
 </details>;
}

// «Por enviar»: pedidos activos con envío agrupados por destino; etiquetas de todo un destino (o de todos) en una ventana.
export function ShippingPanel({board,customers,onPrintLabels,busy}){
 const [onlyReady,setOnlyReady]=useState(true);
 const all=useMemo(()=>board?shippingGroups(board.orders,customers):[],[board,customers]);
 if(!all.length)return null;
 const readyCount=all.reduce((n,g)=>n+g.ready,0);
 const filterReady=onlyReady&&readyCount>0;
 const groups=filterReady?all.map(g=>({...g,orders:g.orders.filter(x=>x.order.prepared_at)})).filter(g=>g.orders.length):all;
 const total=groups.reduce((n,g)=>n+g.orders.length,0),units=groups.reduce((n,g)=>n+g.orders.reduce((u,x)=>u+x.units,0),0);
 const print=items=>onPrintLabels(items.map(({order,customer})=>({order,customer})));
 return <details className="ev-prep-board ev-ship-board">
  <summary><span className="ev-prep-title"><span className="ev-head-icon" aria-hidden="true"><UiIcon name="truck"/></span> Por enviar</span>
   <span className="ev-prep-summary"><span><b>{all.reduce((n,g)=>n+g.orders.length,0)}</b> pedidos · {all.length} {all.length===1?'destino':'destinos'}</span>{readyCount>0&&<span><b>{readyCount}</b> listos</span>}</span>
   <span aria-hidden="true" className="ev-prep-chevron">⌄</span></summary>
  <div className="ev-prep-body">
   <div className="ev-prep-tabs" role="group" aria-label="Pedidos por enviar">
    <button type="button" className={'pill'+(filterReady?' active':'')} aria-pressed={filterReady} disabled={!readyCount} onClick={()=>setOnlyReady(true)}>Listos para enviar<span className="ev-filter-count">{readyCount}</span></button>
    <button type="button" className={'pill'+(!filterReady?' active':'')} aria-pressed={!filterReady} onClick={()=>setOnlyReady(false)}>Todos con envío</button>
   </div>
   <div className="ev-prep-totals"><p><strong>{total} {total===1?'pedido':'pedidos'}</strong> · {units} prendas</p>
    <button type="button" className="button button-outline" disabled={busy||!total} onClick={()=>print(groups.flatMap(g=>g.orders))}>🖨 Imprimir todas las etiquetas ({total})</button></div>
   <ol className="ev-prep-items">{groups.map(g=><li className="ev-prep-item" key={g.key}>
    <div className="ev-prep-item-head">
     <span className="ev-prep-model"><strong>{g.label}</strong><span className="ev-prep-size">{g.orders.length} {g.orders.length===1?'pedido':'pedidos'}</span></span>
     <button type="button" className="button button-outline" disabled={busy} onClick={()=>print(g.orders)}>🖨 Etiquetas ({g.orders.length})</button>
    </div>
    <ul className="ev-ship-orders">{g.orders.map(({order,customer,units:n})=><li key={order.id}>
     <span>{customer?.name||order.recipient_name||'Cliente'}</span>
     <small>{n} prendas · {order.prepared_at?'Listo '+displayDate(order.prepared_at):'En preparación'}</small></li>)}</ul>
   </li>)}</ol>
   <p className="small-note">Una etiqueta por hoja con destino, destinatario y teléfono. Para corregir un destino abre el pedido → «Impresión y destino».</p>
  </div>
 </details>;
}

const DAY=86400000;
const CUTOFFS=Object.freeze([[7,'Completados hace más de 7 días'],[30,'Completados hace más de 30 días'],[0,'Todos los completados']]);
// Archivar completados en un paso: solo los oculta; cobros, entregas y stock no cambian.
export function BulkArchiveCompleted({count,onArchive,busy}){
 const {ask}=useConfirmation();
 const [days,setDays]=useState(7);
 if(!count)return null;
 async function run(){
  const before=new Date(Date.now()-days*DAY).toISOString(),label=CUTOFFS.find(([d])=>d===days)[1];
  const decision=await ask({severity:'warning',title:'Archivar pedidos completados',
   message:'Los pedidos completados pasan al archivo («Completados»). No cambia cobros, entregas ni stock, y se pueden consultar siempre.',
   facts:[{label:'Criterio',value:label},{label:'Completados visibles',value:String(count)}],
   notice:'Se omiten los pedidos con avisos de pago por revisar. Máximo 500 por vez.',reasonRequired:true,defaultReason:'Pedido completado: pago y entrega registrados',confirmLabel:'Archivar completados'});
  if(decision?.confirmed&&decision.reason)await onArchive(before,decision.reason);
 }
 return <div className="ev-bulk-archive">
  <label className="field"><span className="field-label">Archivar en un paso</span>
   <select value={days} disabled={busy} onChange={e=>setDays(Number(e.target.value))}>{CUTOFFS.map(([d,l])=><option key={d} value={d}>{l}</option>)}</select></label>
  <button type="button" className="button button-outline" disabled={busy} onClick={run}>Archivar completados</button>
 </div>;
}
