'use client';
// Sección «Resumen»: indicadores, «Stock ahora» (primero, 15-12-2026), avisos compactos y secciones de apoyo.

import {useEffect,useState} from 'react';
import {dismissAlert,loadAlertDismissals,loadAlerts,restoreAlerts} from '../lib/api.js';
import {alertItems,splitDismissed} from '../lib/customer-insights.js';
import {UiIcon} from './brand.jsx';
import {countModelsWithStock,prioritizeModels} from '../lib/dashboard-presentation.js';
import {deliveryLabel} from '../lib/delivery.js';
import {inventoryTotals} from '../lib/domain.js';
import {Empty,Notice,SectionHead,SummaryCard,displayDate,rup} from './ui-common.jsx';
import {CatalogShare} from './catalog-share.jsx';
import {DaySummary} from './day-summary.jsx';
import {StockNow} from './stock-now.jsx';
import {allowAll} from '../lib/access.js';

// E3-09/10: alertas operativas calculadas en la base (una consulta). Si no hay nada que atender no ocupa espacio.
// 15-12-2026: franja con contadores que se despliega, para que «Stock ahora» quede a la vista.
function AlertsPanel({version,setTab,onOpenOrder,canManage}){
 const [alerts,setAlerts]=useState(null),[dismissals,setDismissals]=useState(null),[showHidden,setShowHidden]=useState(false),[working,setWorking]=useState(false),[hint,setHint]=useState('');
 const [open,setOpen]=useState(false);
 useEffect(()=>{let live=true;Promise.all([loadAlerts(),loadAlertDismissals().catch(()=>null)]).then(([a,d])=>{if(live){setAlerts(a);setDismissals(d);}}).catch(()=>{if(live)setAlerts(null);});return ()=>{live=false;};},[version]);
 const items=alertItems(alerts,{canManage});
 const {visible,hidden,stale,shrink}=splitDismissed(items,dismissals);
 // Si el aviso desapareció se borra la marca; si mejoró (p. ej. un modelo repuesto) se guarda la huella reducida.
 // Así vuelve a avisar solo cuando aparece algo nuevo.
 const pendingSync=stale.join(',')+'|'+shrink.map(x=>x.join(':')).join(',');
 useEffect(()=>{
  if(!alerts||!dismissals||pendingSync==='|')return;
  Promise.all([restoreAlerts(stale),...shrink.map(([key,fp])=>dismissAlert(key,fp))]).then(()=>setDismissals(m=>{const n=new Map(m);stale.forEach(k=>n.delete(k));shrink.forEach(([k,fp])=>n.set(k,fp));return n;})).catch(()=>{});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[alerts,dismissals,pendingSync]);
 async function dismiss(item){
  setWorking(true);setHint('');
  try{await dismissAlert(item.key,item.fingerprint);setDismissals(m=>new Map(m||[]).set(item.key,item.fingerprint));}
  catch(e){setHint(e.message);}finally{setWorking(false);}
 }
 async function restore(item){
  setWorking(true);setHint('');
  try{await restoreAlerts([item.key]);setDismissals(m=>{const n=new Map(m||[]);n.delete(item.key);return n;});}
  catch(e){setHint(e.message);}finally{setWorking(false);}
 }
 if(!visible.length&&!hidden.length)return null;
 const row=(item,done)=><li key={item.key} className={'ev-alert ev-alert-'+(done?'done':item.tone)}>
   <div className="ev-alert-text"><strong>{item.title}</strong><small>{item.detail}</small>
    {!done&&item.orders?.length>0&&<div className="ev-alert-orders">{item.orders.map(o=><button type="button" key={o.order_id} className="ev-alert-order" onClick={()=>onOpenOrder(o.order_id)}>
     {o.customer} · {o.days} días · Bs {rup(o.pending)}</button>)}</div>}</div>
   <div className="ev-alert-actions">
    <button type="button" className="ev-section-link" onClick={()=>setTab(item.tab)}>Ver <span aria-hidden="true">→</span></button>
    {dismissals&&(done?<button type="button" className="ev-alert-dismiss" disabled={working} onClick={()=>restore(item)}>Volver a mostrar</button>:
     <button type="button" className="ev-alert-dismiss" disabled={working} onClick={()=>dismiss(item)} title="Ocultar hasta que el aviso cambie">✓ Atendido</button>)}
   </div>
  </li>;
 return <section className={'ev-alerts ev-alerts-compact'+(open?' is-open':'')} aria-labelledby="ev-alerts-heading">
  <div className="ev-alerts-bar">
   <h2 id="ev-alerts-heading"><span className="ev-head-icon" aria-hidden="true"><UiIcon name="bell"/></span> Para atender hoy</h2>
   {visible.length?<ul className="ev-alert-chips">{visible.map(item=><li key={item.key}>
     <button type="button" className={'ev-alert-chip ev-alert-chip-'+item.tone} onClick={()=>setTab(item.tab)}>{item.title}</button></li>)}</ul>:
    <span className="small-note">Todo atendido por ahora.</span>}
   <button type="button" className="ev-section-link ev-alerts-toggle" aria-expanded={open} aria-controls="ev-alerts-detail" onClick={()=>setOpen(v=>!v)}>
    {open?'Ocultar detalle':'Ver detalle'} <span aria-hidden="true">{open?'▴':'▾'}</span></button>
  </div>
  {open&&<div id="ev-alerts-detail" className="ev-alerts-detail">
   {visible.length>0&&<ul className="ev-alert-list">{visible.map(item=>row(item,false))}</ul>}
   {hidden.length>0&&<button type="button" className="ev-alert-hidden-toggle" aria-expanded={showHidden} onClick={()=>setShowHidden(v=>!v)}>
    {showHidden?'Ocultar atendidos':'Ver '+hidden.length+' aviso(s) atendido(s)'}</button>}
   {showHidden&&hidden.length>0&&<ul className="ev-alert-list">{hidden.map(item=>row(item,true))}</ul>}
  </div>}
  {hint&&<p role="status" className="small-note">{hint}</p>}
 </section>;
}
// Accesos por usuario: cada atajo aparece solo si la persona puede abrir esa sección (pagos, productos, clientes…).
function Dashboard({data,setTab,onStartOrder,onOpenOrder,can=allowAll}){
 const activeModels=prioritizeModels(data.models,Date.now(),data.stock);
 const totals=inventoryTotals(data.stock);
 const modelsWithStock=countModelsWithStock(activeModels,data.stock);
 const activeOrders=data.orders.filter(o=>o.status==='active'&&!o.archived_at)
  .sort((a,b)=>Date.parse(b.confirmed_at||0)-Date.parse(a.confirmed_at||0));
 const activeLegacy=data.reservations.filter(r=>r.status==='saved'||r.status==='in_review');
 const pendingPayments=data.payments.filter(p=>(p.status==='pending'||p.status==='observed')&&!data.orders.some(o=>o.archived_at&&(o.id===p.order_id||(o.origin_reservation_id&&o.origin_reservation_id===p.reservation_id))));
 const blocked=activeModels.filter(m=>data.stock[m.id]?.blocked);
 const customerById=new Map(data.customers.map(c=>[c.id,c]));
 const ordersById=new Map(data.orders.map(o=>[o.id,o]));
 const legacyById=new Map(data.reservations.map(r=>[r.id,r]));
 return <div className="ev-dashboard">
  <SectionHead eyebrow="GESTIÓN COMERCIAL" title="Resumen"/>
  <div className="metrics-grid ev-overview" aria-label="Indicadores prioritarios">
   <SummaryCard symbol="⌑" label="Pedidos pendientes" value={activeOrders.length} kind="primary"/>
   <SummaryCard symbol="▧" label="Modelos con stock" value={modelsWithStock}/>
  </div>
  {blocked.length>0&&<Notice type="error">{blocked.length} modelo(s) están en revisión y no admiten nuevos pedidos.</Notice>}
  {/* «Stock ahora» va primero: lo que llegó hoy se puede alistar al instante (el resto está en tienda). */}
  <StockNow models={activeModels} stock={data.stock} hasModels={activeModels.length>0} onOpen={onStartOrder}
   onManage={can('productos')?()=>setTab('catalog'):null}/>
  {can('nuevo')&&<div className="ev-dashboard-actions"><button className="button button-primary" onClick={()=>setTab('booking')}>＋ Nuevo pedido</button></div>}
  <AlertsPanel version={data.loadedAt||data.orders.length+':'+data.payments.length} setTab={setTab} onOpenOrder={onOpenOrder} canManage={can('pagos')}/>
  {can('pagos')&&<DaySummary version={data.loadedAt}/>}
  <CatalogShare onOpenCustomers={can('clientes')?()=>setTab('customers'):null}/>

  {activeLegacy.length>0&&<div className="legacy-alert" role="status">
    <strong>Compromisos anteriores pendientes: {activeLegacy.length}</strong>
    <span>{rup(totals.reserved)} prendas siguen apartadas por registros antiguos. No se crean más apartados. Consulta esos casos en Pedidos.</span>
    {can('pedidos')&&<button className="button button-outline" onClick={()=>setTab('orders')}>Ver compromisos anteriores</button>}
   </div>}
  <div className="ev-support-grid">
   <section className="ev-zone ev-zone-orders" aria-labelledby="ev-orders-heading">
    <header className="ev-zone-header">
     <div className="ev-zone-heading"><span className="ev-zone-icon" aria-hidden="true"><UiIcon name="orders"/></span>
      <div><h2 id="ev-orders-heading">Pedidos pendientes</h2></div>
     </div>
     {can('pedidos')&&<button type="button" className="ev-section-link" onClick={()=>setTab('orders')}>Ver pedidos <span aria-hidden="true">→</span></button>}
    </header>
    {activeOrders.length?<div className="ev-order-list">
     {activeOrders.slice(0,5).map(o=>{
      const customer=customerById.get(o.customer_id);
      const total=Array.isArray(o.lines)?o.lines.reduce((sum,line)=>sum+Number(line.quantity||0),0):null;
      return <div className="ev-order-row" key={o.id}>
       <div className="ev-order-person"><strong><button type="button" className="ev-card-stretch" onClick={()=>onOpenOrder(o.id)} aria-label={'Abrir pedido de '+(customer?.name||'Cliente')}>{customer?.name||'Cliente'}</button></strong>
        <span>{displayDate(o.confirmed_at)}</span></div>
       <span className="ev-delivery-type">{deliveryLabel(o.fulfillment_method)}</span>
       <div className="ev-order-end">{total!==null&&<b>{rup(total)} prendas</b>}
        <span className="ev-active-tag">Activo</span></div>
      </div>;
     })}
    </div>:<Empty title="Sin pedidos pendientes" detail="Los pedidos confirmados activos aparecerán aquí."/>}
   </section>
   <section className="ev-zone ev-zone-payments" aria-labelledby="ev-payments-heading">
    <header className="ev-zone-header">
     <div className="ev-zone-heading"><span className="ev-zone-icon" aria-hidden="true"><UiIcon name="payments"/></span>
      <div><h2 id="ev-payments-heading">Pagos por verificar</h2></div>
     </div>
     {can('pagos')&&<button type="button" className="ev-section-link" onClick={()=>setTab('payments')}>Ver pagos <span aria-hidden="true">→</span></button>}
    </header>
    {pendingPayments.length?<div className="ev-payment-list">
     {pendingPayments.slice(0,4).map(p=>{
      const order=ordersById.get(p.order_id);
      const legacy=legacyById.get(p.reservation_id);
      const customer=customerById.get(order?.customer_id||legacy?.customer_id);
      const amount=Number(p.amount_bs);
      const amountLabel=Number.isFinite(amount)&&amount>=0?'Bs '+new Intl.NumberFormat('es-BO',{maximumFractionDigits:2}).format(amount):'Importe pendiente';
      return <div className="ev-payment-row" key={p.id}>
       <span className="ev-payment-icon" aria-hidden="true"><UiIcon name="payments"/></span>
       <div><strong>{customer?.name||'Pago informado'}</strong><small>{amountLabel}</small></div>
       <span className={'ev-payment-tag '+(p.status==='observed'?'ev-payment-observed':'')}>{p.status==='observed'?'En observación':'Por verificar'}</span>
      </div>;
     })}
    </div>:<Empty title="Sin pagos por verificar" detail="Los comprobantes informados que requieran revisión aparecerán aquí."/>}
   </section>
  </div>
 </div>;
}

export {Dashboard};
