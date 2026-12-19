'use client';
// Sección «Nuevo pedido»: cliente, prendas, entrega y comprobante.

import {useEffect,useMemo,useRef,useState} from 'react';
import {loadOrderById} from '../lib/api.js';
import {normalizeSize,productSizes} from '../lib/product-data.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {formatAvailableDozens,hasAvailableStock,isRecentModel,prioritizeModels,recentLabel} from '../lib/dashboard-presentation.js';
import {deliveryLabel,validateDelivery} from '../lib/delivery.js';
import {canAddModelToOrder,initialModelPortion} from '../lib/order-selection.js';
import {matchesSearch} from '../lib/search-text.js';
import {workspaceDestinations} from '../lib/shipping.js';
import {emptyBooking,findBookingCustomers,newClientSeed,recentBookingCustomers,reviewBooking} from '../lib/booking-review.js';
import {centsFromBs,checkedPortions,formatBs,portionBreakdown} from '../lib/domain.js';
import {DeliveryMethodChoices,DestinationInput,DestinationShortcut,Field,Notice,ProductImage,SectionHead,initials,uuid} from './ui-common.jsx';
import {ExtraColorSummary,OrderLinkPanel,PortionEditor} from './order-parts.jsx';
import {ClientForm} from './clients-panel.jsx';

function OrderStepHeader({number,title,state}){
 return <div className="form-section-title ev-booking-section-title"><span className="step" aria-hidden="true">{number}</span><div className="order-step-heading"><h2>{title}</h2></div>{state==='done'&&<span className="ev-section-complete" aria-label="Sección lista">✓</span>}</div>;
}
function BookingReceipt({id,data,onNew,onView,onPrint,onIssue,onRevoke,busy,canShare=true,canPrint=true}){
 const [loaded,setLoaded]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0),[share,setShare]=useState(false);
 const result=loaded?.id===id?loaded.value:null;
 const verified=loaded?.id===id&&loaded.workspace===data&&loaded.retry===retry&&!error;
 useEffect(()=>{const controller=new AbortController();setError('');
  loadOrderById(id,controller.signal).then(value=>{if(!controller.signal.aborted)setLoaded({id,workspace:data,retry,value});}).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
  return ()=>controller.abort();
 },[id,data,retry]);
 const order=result?.view.items[0],details=result?{...data,...result.details}:null;
 const customer=details?.customers.find(c=>c.id===order?.customer_id);
 return <><SectionHead eyebrow="VENTAS MAYORISTAS" title="Pedido registrado"/>
  <section className="surface pad ev-booking-receipt"><div className="ev-receipt-success"><span aria-hidden="true">✓</span><h2>Compra confirmada</h2><small>Referencia {id.slice(0,8)}</small></div>
   {error?<Notice type="error">El pedido está registrado. No se pudo cargar su detalle: {error} <button type="button" className="button button-outline" onClick={()=>setRetry(n=>n+1)}>Actualizar detalle</button></Notice>:!order?<p role="status">Consultando pedido confirmado…</p>:<>
    <h3>{customer?.name||'Cliente'}</h3><p>{order.lines.length} modelos · {order.lines.reduce((n,l)=>n+Number(l.quantity),0)} prendas · {deliveryLabel(order.fulfillment_method)}</p>
    <strong className="ev-receipt-total">{formatBs(order.lines.reduce((sum,l)=>sum+centsFromBs(l.subtotal_bs),0n))}</strong>
    {(canShare||canPrint)&&<div className="ev-receipt-actions">{canShare&&<button className="button button-primary" type="button" disabled={busy||!verified||order.status!=='active'} onClick={()=>setShare(v=>!v)}>{share?'Cerrar mensaje':'Preparar mensaje de WhatsApp'}</button>}
     {canPrint&&<button className="button button-outline" type="button" disabled={busy||!verified||order.status==='voided'||order.fulfillment_method==='legacy'} onClick={()=>onPrint(order,customer)}>{order.fulfillment_method==='shipping'?'Imprimir etiqueta':'Imprimir comprobante'}</button>}</div>}
    {canShare&&share&&<OrderLinkPanel order={order} data={details} onIssue={onIssue} onRevoke={onRevoke} busy={busy||!verified}/>}
   </>}
   <div className="ev-receipt-actions"><button className="button button-outline" type="button" disabled={busy} onClick={()=>onView(id)}>Ver pedido</button><button className="button button-primary" type="button" disabled={busy} onClick={onNew}>＋ Registrar otro pedido</button></div>
  </section></>;
}
// Accesos por usuario: el enlace privado del pedido exige «Editar clientes y enlaces» (editarcli) y la impresión,
// «Aprobar pagos y entregas» (aprobar), igual que en Pedidos.
function BookingPanel({data,draft,setDraft,onOrder,onCreateClient,onView,onPrint,onIssue,onRevoke,busy,canShare=true,canPrint=true}){
 const {ask}=useConfirmation();
 const {customerId,method,destination,portions,attempt,receipt}=draft;
 const [customerSearch,setCustomerSearch]=useState(''),[customerListOpen,setCustomerListOpen]=useState(false),[highlightedCustomer,setHighlightedCustomer]=useState(0);
 const customerPickerRef=useRef(null),submitting=useRef(false),photoDialog=useRef(null);
 const [productSearch,setProductSearch]=useState(''),[sizeFilter,setSizeFilter]=useState('all'),[showUnavailable,setShowUnavailable]=useState(false);
 const [expanded,setExpanded]=useState(null),[scrollTarget,setScrollTarget]=useState(null),[localError,setLocalError]=useState(''),[addClient,setAddClient]=useState(false),[clientSeed,setClientSeed]=useState({name:'',phone:'',key:0}),[photo,setPhoto]=useState(null),[visibleLimit,setVisibleLimit]=useState(12);
 const locked=busy||Boolean(attempt),models=data.models.filter(m=>m.is_active),stock=data.stock;
 const destinations=useMemo(()=>workspaceDestinations(data),[data.customers,data.orders]);// eslint-disable-line react-hooks/exhaustive-deps
 const chosenCustomer=data.customers.find(c=>c.id===customerId);
 const review=reviewBooking(models,portions,stock,data.colors);
 const {total:amount,units:totalItems,rows:chosen,ready:productsReady}=review;
 const clientReady=Boolean(chosenCustomer);
 const deliveryReady=(()=>{try{validateDelivery(method,destination);return true;}catch{return false;}})();
 const stage=!clientReady?1:!productsReady?2:3;
 const ready=clientReady&&productsReady&&deliveryReady;
 const matchedCustomers=findBookingCustomers(data.customers,customerSearch);
 const visibleCustomers=matchedCustomers.slice(0,8);
 const recent=recentBookingCustomers(data.customers,data.orders);
 // Modelos nuevos o con stock nuevo (3 días) primero; el filtro «Nuevos» evita buscarlos entre los antiguos.
 const pickerNow=Date.now(),isNew=m=>isRecentModel(m,pickerNow,stock[m.id]);
 const newModelCount=models.filter(m=>isNew(m)&&hasAvailableStock(m,stock[m.id])).length;
 const availableModels=prioritizeModels(models,pickerNow,stock).filter(m=>!Object.hasOwn(portions,m.id)&&(sizeFilter==='all'||(sizeFilter==='new'?isNew(m):normalizeSize(m.size_label)===sizeFilter))&&matchesSearch(m.name+' '+m.size_label,productSearch)).map(m=>{
  const activeColors=data.colors.filter(c=>m.colorIds?.includes(c.id)&&c.is_active).length;
  return {model:m,canAdd:canAddModelToOrder(stock[m.id],activeColors),activeColors};
 }).filter(x=>showUnavailable||x.canAdd);
 function change(values){setDraft(current=>current.attempt?current:{...current,...values});setLocalError('');}
 // Cliente nuevo en un toque: lo escrito en el buscador pasa a la ficha (número → WhatsApp, texto → nombre).
 function openNewClient(text=''){
  if(locked)return;
  setClientSeed(seed=>({...newClientSeed(text),key:seed.key+1}));
  setAddClient(true);setCustomerListOpen(false);setCustomerSearch('');
 }
 function selectCustomer(customer){
  if(locked)return;
  change({customerId:customer.id,method:customer.delivery_preference==='unclassified'?'':customer.delivery_preference??'',destination:customer.shipping_destination??''});
  setCustomerListOpen(false);setCustomerSearch('');setHighlightedCustomer(0);
 }
 useEffect(()=>{const dismiss=e=>{if(!customerPickerRef.current?.contains(e.target))setCustomerListOpen(false);};document.addEventListener('pointerdown',dismiss);return()=>document.removeEventListener('pointerdown',dismiss);},[]);
 useEffect(()=>{if(localError)document.getElementById('operation-error')?.focus();},[localError]);
 useEffect(()=>{if(photo&&photoDialog.current&&!photoDialog.current.open)photoDialog.current.showModal();},[photo]);
 useEffect(()=>{if(scrollTarget){document.getElementById('order-model-'+scrollTarget)?.scrollIntoView({block:'nearest'});setScrollTarget(null);}},[scrollTarget]);
 function editPortion(id,value){if(!locked)change({portions:{...portions,[id]:value}});}
 function addModel(model,activeColors){
  if(locked||Object.keys(portions).length>=100)return;
  try{editPortion(model.id,initialModelPortion(stock[model.id],activeColors));setExpanded(model.id);setScrollTarget(model.id);}catch(e){setLocalError(e.message);}
 }
 function removeModel(id){if(locked)return;const next={...portions};delete next[id];change({portions:next});}
 async function clearCart(){
  if(locked||!chosen.length)return;
  if(await ask({severity:'warning',title:'Vaciar productos',message:'Se quitarán los modelos del borrador. No se ha comprometido inventario.',confirmLabel:'Vaciar carrito'}))change({portions:{}});
 }
 async function submit(e){
  e.preventDefault();if(busy||submitting.current)return;submitting.current=true;setLocalError('');
  try{
   if(attempt){await onOrder(attempt);return;}
   if(!ready)throw Error('Completa cliente, productos y entrega.');
   const lines=checkedPortions(models,portions,stock,data.colors);
   if(lines.length!==review.lines.length)throw Error('Revisa las cantidades.');
   const delivery=validateDelivery(method,destination);
   if(!await ask({severity:'normal',title:'Confirmar pedido',message:'La compra debe estar aceptada por el cliente. Se comprometerá el inventario y se fijarán los precios.',facts:[{label:'Cliente',value:chosenCustomer.name},{label:'Entrega',value:deliveryLabel(method)+(delivery.destination?' · '+delivery.destination:'')},{label:'Prendas',value:totalItems},{label:'Total',value:formatBs(amount)}],confirmLabel:'Registrar pedido'}))return;
   await onOrder({customerId,lines:review.lines,delivery,requestId:uuid()});
  }catch(e){setLocalError(e.message);}finally{submitting.current=false;}
 }
 if(receipt)return <BookingReceipt id={receipt} data={data} onNew={()=>{setDraft(emptyBooking());setLocalError('');}} onView={onView} onPrint={onPrint} onIssue={onIssue} onRevoke={onRevoke} busy={busy} canShare={canShare} canPrint={canPrint}/>;
 return <div className="ev-booking ev-booking-v2">
  <SectionHead eyebrow="VENTAS MAYORISTAS" title="Nuevo pedido"/>
  <nav className="order-progress ev-order-progress" aria-label="Progreso del registro de pedido">
   <div className="ev-progress-bar" role="progressbar" aria-label="Secciones válidas" aria-valuemin={0} aria-valuemax={3} aria-valuenow={Number(clientReady)+Number(productsReady)+Number(deliveryReady)}><span style={{width:((Number(clientReady)+Number(productsReady)+Number(deliveryReady))*100/3)+'%'}}/></div>
   <div className="ev-progress-labels">{[['Cliente',clientReady],['Productos',productsReady],['Entrega',deliveryReady]].map(([label,done],i)=><span key={label} className={done?'done':i+1===stage?'current':'next'}><span aria-hidden="true">{done?'✓':i+1}</span>{label}</span>)}</div>
  </nav>
  {attempt&&<Notice type="error">Existe un intento de registro sin resultado confirmado. Reintenta con exactamente los mismos datos para evitar duplicados. El borrador permanece bloqueado hasta resolverlo.</Notice>}
  <div className="booking-layout">
   <div className="surface booking-form">
    <section className="form-section order-step-card">
     <OrderStepHeader number={1} title="Cliente" state={clientReady?'done':'current'}/>
     {chosenCustomer?<div className="selected-client ev-selected-client"><span className="avatar small">{initials(chosenCustomer.name)}</span><div><b>{chosenCustomer.name}</b><small>{chosenCustomer.whatsapp} · {deliveryLabel(chosenCustomer.delivery_preference)}</small></div><button type="button" className="button button-outline" disabled={locked} onClick={()=>{change({customerId:'',method:'',destination:''});setCustomerListOpen(true);}}>Cambiar</button></div>:<>
     {addClient?<div className="inline-client ev-new-client-panel">
      <div className="ev-new-client-head"><h3>Cliente nuevo</h3><button type="button" className="ev-section-link" disabled={locked} onClick={()=>setAddClient(false)}>← Buscar cliente registrado</button></div>
      <ClientForm key={clientSeed.key} compact autoFocus busy={locked} customers={data.customers} initialName={clientSeed.name} initialPhone={clientSeed.phone} onCreate={async payload=>{const result=await onCreateClient(payload,true);if(result?.state==='created'){selectCustomer({id:result.id,delivery_preference:payload.method,shipping_destination:payload.destination});setAddClient(false);return true;}return result;}}/>
     </div>:<>
     <button type="button" className="button ev-new-client ev-new-client-main" disabled={locked} onClick={()=>openNewClient()}><span aria-hidden="true">＋</span> Cliente nuevo</button>
     <p className="ev-client-or" aria-hidden="true"><span>o elige uno registrado</span></p>
     <div className="ev-client-picker-row"><div className="ev-client-field" ref={customerPickerRef}><label htmlFor="ev-client-search" className="field-label">Buscar cliente</label>
      <div className="search ev-client-search"><span aria-hidden="true">⌕</span><input id="ev-client-search" type="search" role="combobox" aria-label="Buscar y seleccionar cliente por nombre o WhatsApp" aria-autocomplete="list" aria-expanded={customerListOpen} aria-controls="ev-client-results" aria-activedescendant={customerListOpen&&visibleCustomers[highlightedCustomer]?'ev-client-option-'+visibleCustomers[highlightedCustomer].id:undefined} autoComplete="off" placeholder="Nombre o WhatsApp…" disabled={locked} value={customerSearch}
       onFocus={()=>setCustomerListOpen(true)} onChange={e=>{setCustomerSearch(e.target.value);setCustomerListOpen(true);setHighlightedCustomer(0);}}
       onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setCustomerListOpen(true);setHighlightedCustomer(i=>Math.max(0,Math.min(visibleCustomers.length-1,i+1)));}else if(e.key==='ArrowUp'){e.preventDefault();setHighlightedCustomer(i=>Math.max(0,i-1));}else if(e.key==='Enter'&&customerListOpen&&visibleCustomers.length){e.preventDefault();selectCustomer(visibleCustomers[Math.min(highlightedCustomer,visibleCustomers.length-1)]);}else if(e.key==='Escape')setCustomerListOpen(false);}}/></div>
      <div id="ev-client-results" role="listbox" aria-label="Resultados de clientes" className="ev-client-results" hidden={!customerListOpen}>{customerSearch.trim()&&<button type="button" className="ev-client-register" disabled={locked} onMouseDown={e=>e.preventDefault()} onClick={()=>openNewClient(customerSearch)}><span aria-hidden="true">＋</span> Registrar «{customerSearch.trim().slice(0,40)}» como cliente nuevo</button>}{visibleCustomers.length?visibleCustomers.map((c,index)=><button type="button" key={c.id} id={'ev-client-option-'+c.id} role="option" aria-selected={customerId===c.id} className={'ev-client-option '+(index===highlightedCustomer?'highlighted':'')} disabled={locked} onMouseDown={e=>e.preventDefault()} onClick={()=>selectCustomer(c)}><span className="avatar">{initials(c.name)}</span><span className="ev-client-meta"><strong>{c.name}</strong><small>{c.whatsapp}</small></span><span className="ev-client-type">{c.delivery_preference==='shipping'?'Envío':c.delivery_preference==='pickup'?'Retiro':'Sin clasificar'}</span></button>):<p className="ev-client-empty">Sin coincidencias.</p>}{matchedCustomers.length>visibleCustomers.length&&<p className="ev-client-more">Mostrando 8 de {matchedCustomers.length}. Escribe para filtrar.</p>}</div></div>
      </div>
     {!customerSearch&&recent.length>0&&<div className="ev-recent-buyers"><h3>Clientes recientes</h3>{recent.map(c=><button key={c.id} type="button" disabled={locked} className="ev-client-option" onClick={()=>selectCustomer(c)}><span className="avatar">{initials(c.name)}</span><span className="ev-client-meta"><strong>{c.name}</strong><small>{c.whatsapp} · {deliveryLabel(c.delivery_preference)}</small></span></button>)}</div>}
     </>}
     </>}
    </section>
    <section className="form-section order-step-card">
     <OrderStepHeader number={2} title="Productos" state={productsReady?'done':'current'}/>
     <div className="ev-booking-sizes" role="group" aria-label="Filtrar modelos por novedad o talla">{[...(newModelCount?['new']:[]),'all',...productSizes(models)].map(v=><button type="button" key={v} className={'pill '+(v==='new'?'ev-pill-new ':'')+(sizeFilter===v?'active':'')} aria-pressed={sizeFilter===v} disabled={locked} onClick={()=>{setSizeFilter(v);setVisibleLimit(12);}}>{v==='all'?'Todas':v==='new'?'★ Nuevos ('+newModelCount+')':v}</button>)}</div>
     <label className="search model-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Buscar modelos para añadir" placeholder="Buscar modelo…" disabled={locked} value={productSearch} onChange={e=>{setProductSearch(e.target.value);setVisibleLimit(12);}}/></label>
     <div className="ev-booking-picker-toolbar"><button type="button" className="button button-outline" aria-pressed={showUnavailable} disabled={locked} onClick={()=>{setShowUnavailable(v=>!v);setVisibleLimit(12);}}>{showUnavailable?'Solo disponibles':'Mostrar no disponibles'}</button><span className="muted">{availableModels.length} modelos</span></div>
     {availableModels.length?<div className="product-picker ev-booking-picker" aria-label="Productos disponibles para el pedido">{availableModels.slice(0,visibleLimit).map(({model:m,canAdd,activeColors})=><article key={m.id} className="ev-picker-card"><button type="button" className="ev-picker-photo" disabled={!m.imageUrl} onClick={()=>setPhoto(m)} aria-label={'Ampliar foto de '+m.name}><ProductImage model={m}/></button><div className="ev-picker-info"><b>{m.name}</b>{isNew(m)&&<span className="ev-recent-model">{recentLabel(m,pickerNow,stock[m.id])}</span>}<small>Talla {m.size_label} · {formatBs(centsFromBs(m.price_dozen_bs))}/doc.</small><small className={canAdd?'positive-text':'error-text'}>{canAdd?formatAvailableDozens(Number(stock[m.id]?.available))+' libres':stock[m.id]?.blocked?'Bloqueado':'Sin mínimo disponible'}</small></div><button type="button" className="button button-primary" disabled={locked||!canAdd||chosen.length>=100} aria-label={'Agregar '+m.name+' al pedido'} onClick={()=>addModel(m,activeColors)}>＋ Agregar</button></article>)}</div>:<p className="muted">No hay modelos disponibles con estos filtros.</p>}
     {availableModels.length>visibleLimit&&<button type="button" className="button button-outline full" disabled={locked} onClick={()=>setVisibleLimit(n=>n+12)}>Mostrar más modelos</button>}
     <div className="cart-subhead"><h3>Carrito ({chosen.length})</h3>{chosen.length>0&&<button type="button" className="button button-outline" disabled={locked} onClick={clearCart}>Vaciar</button>}</div>
     {chosen.length?<div className="cart-models">{chosen.map(row=>row.model?<div key={row.id} id={'order-model-'+row.id} className="order-model-anchor"><PortionEditor model={row.model} colors={data.colors} stock={stock[row.id]||{}} selection={row.selection} busy={locked} collapsed={expanded!==row.id&&row.valid} onToggle={row.valid?()=>setExpanded(v=>v===row.id?null:row.id):undefined} onChange={v=>editPortion(row.id,v)} onRemove={()=>removeModel(row.id)}/>{!row.valid&&<p role="alert" className="form-error">{row.error}</p>}</div>:<Notice key={row.id} type="error">{row.selection.previousName||'Modelo no disponible'}: inhabilitado o inexistente. <button type="button" className="button button-outline" disabled={locked} onClick={()=>removeModel(row.id)}>Retirar</button></Notice>)}</div>:<p className="muted">Selecciona un modelo.</p>}
    </section>
    <section className="form-section order-step-card"><OrderStepHeader number={3} title="Entrega" state={deliveryReady?'done':'current'}/>
     <DeliveryMethodChoices label="Modalidad" method={method} busy={locked} onChange={value=>change({method:value,destination:value==='shipping'?destination:''})}/>
     {method==='shipping'&&<><DestinationShortcut destination={destination} known={chosenCustomer?.shipping_destination} busy={locked} onSelect={value=>change({destination:value})}/><Field title="Destino del pedido"><DestinationInput id="booking" label="Destino del pedido" value={destination} options={destinations} busy={locked} onChange={value=>change({destination:value})}/></Field></>}
    </section>
    {localError&&<p className="form-error" role="alert" tabIndex={-1} id="operation-error">{localError}</p>}
   </div>
   <aside className="surface checkout" id="ev-booking-summary"><p className="eyebrow">RESUMEN</p><h2>Pedido</h2><div className="checkout-customer"><span className="label-dim">Cliente</span><strong>{chosenCustomer?.name||'Sin seleccionar'}</strong></div>
    <div className="checkout-lines">{chosen.map(row=><div className="checkout-line" key={row.id}><div><b>{row.model?.name||row.selection.previousName||'Modelo no disponible'}</b><small>{row.valid?portionBreakdown(row.line.dozens,row.line.extraColorIds.length)+' · '+row.quantity+' prendas':'Por corregir'}</small><ExtraColorSummary ids={row.selection.extraColorIds} colors={data.colors}/></div><strong>{row.valid?formatBs(row.subtotal):'—'}</strong></div>)}</div>
    <div className="checkout-total"><span>{productsReady?'Total del pedido':'Subtotal válido'}</span><strong>{formatBs(amount)}</strong></div><div className="checkout-delivery"><span>Entrega</span><strong>{deliveryLabel(method)}</strong>{method==='shipping'&&destination.trim()&&<small>{destination.trim()}</small>}</div>
    {!ready&&!attempt&&<p className="small-note">Completa las secciones pendientes antes de registrar.</p>}
    <form id="booking-submit" onSubmit={submit}><button className="button button-primary full" type="submit" disabled={busy||(!attempt&&!ready)}>{busy?'Guardando…':attempt?'Reintentar registro':'Confirmar pedido'}</button></form>
   </aside>
  </div>
  <div className="ev-booking-mobile-total"><div><small>{chosen.length} modelos · {totalItems} prendas válidas</small><strong>{formatBs(amount)}</strong></div><button type="button" className="button button-primary" disabled={busy} onClick={()=>document.getElementById('ev-booking-summary')?.scrollIntoView({block:'start'})}>Revisar</button></div>
  {photo&&<dialog ref={photoDialog} className="ev-booking-photo-dialog" onCancel={e=>{e.preventDefault();setPhoto(null);}}><button type="button" className="button button-outline" onClick={()=>setPhoto(null)}>Cerrar fotografía</button><img src={photo.fullImageUrl??photo.imageUrl} alt={'Fotografía de '+photo.name}/></dialog>}
 </div>;
}

export {BookingPanel};
