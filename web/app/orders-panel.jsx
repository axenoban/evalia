'use client';
// Sección «Pedidos»: listado, preparación por talla, cobro, entrega, edición y archivo.

import {useEffect,useMemo,useRef,useState} from 'react';
import {normalizeSize,paymentAmountOptions,productSizes} from '../lib/product-data.js';
import {ListPager,RecordListControls,useServerOrderList} from './record-list-controls.jsx';
import {useConfirmation} from './confirmation-dialog.jsx';
import {SheetDialog} from './sheet-dialog.jsx';
import {UiIcon} from './brand.jsx';
import {formatAvailableDozens,isRecentModel,prioritizeModels,recentLabel} from '../lib/dashboard-presentation.js';
import {deliveryLabel,validateDelivery} from '../lib/delivery.js';
import {canAddModelToOrder,initialModelPortion} from '../lib/order-selection.js';
import {matchesSearch} from '../lib/search-text.js';
import {CUSTOMER_FILTER_LIMIT} from '../lib/order-page.js';
import {isGroupPrepared,preparationGroups,preparedSince} from '../lib/order-preparation.js';
import {findBookingCustomers,reviewBooking} from '../lib/booking-review.js';
import {amountCents,centsFromBs,checkedPortions,formatBs,portionQuantity,subtotalCents} from '../lib/domain.js';
import {DeliveryMethodChoices,DestinationInput,DestinationShortcut,Empty,Field,Notice,PaymentMethodChoices,ProductImage,QuickOptions,Status,displayDate,initials,rup,uuid} from './ui-common.jsx';
import {paymentMethodLabel} from '../lib/payment-method.js';
import {LineComposition,OrderLinkPanel,PaymentHistory,PortionEditor} from './order-parts.jsx';
import {BulkArchiveCompleted,OrderFilterChips,PreparationPanel,ShippingPanel,useOrderBoard} from './order-board-panel.jsx';
import {READY_WARNING_DAYS,daysSince,readyLabel,readyMessage,whatsappLink} from '../lib/ready-orders.js';
import {workspaceDestinations} from '../lib/shipping.js';
import {ARCHIVE_FILTERS,BOARD_ID_LIMIT,ORDER_FILTERS} from '../lib/order-board.js';
import {allowAll} from '../lib/access.js';

const ORDER_LABELS=Object.fromEntries(ORDER_FILTERS),ARCHIVE_LABELS=Object.fromEntries(ARCHIVE_FILTERS);

function PaymentForm({targetId,onSubmit,busy,balance}){
 const [amount,setAmount]=useState(''),[note,setNote]=useState(''),[method,setMethod]=useState(''),[customAmount,setCustomAmount]=useState(false),[formError,setFormError]=useState('');
 const suggested=paymentAmountOptions(balance);
 const showCustom=customAmount||suggested.length===0||Boolean(amount&&!suggested.some(x=>x.value===amount));
 const requestId=useRef(null);
 async function submit(e){
  e.preventDefault();setFormError('');
  const parsed=amount.trim().replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(parsed)||Number(parsed)<=0){setFormError('Escribe un importe mayor a cero, con hasta 2 decimales (ej. 150,50).');return;}
  // UX-2 (D1): el medio es opcional; sin medio el aviso queda «Sin dato».
  if(!requestId.current)requestId.current=uuid();
  const ok=await onSubmit({
   orderId:targetId,
   amount:parsed,requestId:requestId.current,method:method||null,note:note.trim()||null
  });
  if(ok){requestId.current=null;setAmount('');setNote('');setMethod('');setCustomAmount(false);}
 }
 return <form className="money-form" onSubmit={submit}>
  <p className="small-note">Registrar aviso de pago externo. <strong>No reduce el saldo</strong> hasta que el administrador compruebe la recepción y lo apruebe.</p>
  <div className="form-inline">
   <QuickOptions label="Monto informado (Bs)" options={suggested} value={amount} custom={showCustom} busy={busy} onSelect={value=>{setCustomAmount(false);setAmount(value);requestId.current=null;}} customLabel="Otro importe" onCustom={()=>{setCustomAmount(true);setAmount('');requestId.current=null;}}>
    <Field title="Importe recibido"><input type="text" name={'payment-'+targetId} inputMode="decimal" placeholder="Ej. 150,50" disabled={busy}
     value={amount} onChange={e=>{setAmount(e.target.value);setFormError('');requestId.current=null;}} required/></Field>
   </QuickOptions>
   <PaymentMethodChoices label="Medio de pago (opcional)" clearable value={method} busy={busy} onChange={value=>{setMethod(value);setFormError('');requestId.current=null;}}/>
   <Field title="Referencia u observación (opcional)">
    <input type="text" maxLength={1000} name="paymentNote" placeholder="N.º de operación, banco…"
     value={note} onChange={e=>{setNote(e.target.value);requestId.current=null;}}/></Field>
  </div>
  {formError&&<p className="form-error" role="alert">{formError}</p>}
  <button className="button button-outline" type="submit" disabled={busy||!amount.trim()}>
   {busy?'Registrando…':'＋ Informar pago para revisión'}</button>
 </form>;
}
function LegacyCommitments({data,onConvert,busy}){
 const {ask}=useConfirmation();
 const active=data.reservations.filter(r=>r.status==='saved'||r.status==='in_review');
 if(!active.length)return null;
 return <details className="legacy-commitments surface">
  <summary><strong>Registros anteriores pendientes ({active.length})</strong>
   <span>Solo para resolver compromisos previos al cambio. No se pueden crear nuevos apartados.</span></summary>
  <div className="legacy-commitment-list">
   {active.map(r=>{
    const customer=data.customers.find(c=>c.id===r.customer_id);
    const payments=data.payments.filter(p=>p.reservation_id===r.id);
    const protective=payments.some(p=>p.status==='approved'&&new Date(p.approved_at)<new Date(r.expires_at));
    const canConvert=r.status==='saved'&&(new Date(r.expires_at)>new Date()||(protective&&new Date(r.review_at)>new Date()));
    return <article className="legacy-commitment" key={r.id}>
     <div className="record-head"><strong>{customer?.name||'Cliente'}</strong><Status value={r.status}/></div>
     <p className="small-note">Registro anterior · {r.lines.reduce((sum,l)=>sum+Number(l.quantity),0)} prendas · Vencimiento: {displayDate(r.expires_at)}</p>
     <div className="record-lines">{r.lines.map(l=>{
      const model=data.models.find(m=>m.id===l.model_id);
      return <div className="record-line-detail" key={l.id}>
       <span>{l.model_name_snapshot??model?.name??'Modelo'} · {l.quantity} prendas</span>
       <LineComposition line={l} colors={data.colors} compact/>
      </div>;
     })}</div>
     {payments.length>0&&<PaymentHistory items={payments} compact/>}
     {canConvert?<button type="button" className="button button-outline" disabled={busy}
       onClick={async()=>{if(await ask({severity:'normal',title:'Confirmar compra',message:'Confirma solo si el cliente aceptó comprar estas prendas. El registro pasará a pedido sin descontar stock dos veces.',facts:[{label:'Cliente',value:customer?.name||'Cliente'},{label:'Prendas',value:r.lines.reduce((sum,l)=>sum+Number(l.quantity),0)}],confirmLabel:'Convertir en pedido'}))await onConvert(r.id);}}>
       Confirmar compra y convertir en pedido</button>:
       <p className="small-note">{r.status==='in_review'?'Este registro antiguo tiene protección de depósito y requiere revisión administrativa; su cupo no se libera automáticamente.':'Su vigencia terminó. El procesador anterior liberará las prendas si no hay depósito oportuno.'}</p>}
    </article>;
   })}
  </div>
 </details>;
}
function OrderQuickActions({order,finance,delivery,payments,onQuick,onReviewPayments,busy,compact=false}){
 const {ask}=useConfirmation();
 const [note,setNote]=useState(''),[method,setMethod]=useState('');
 const attempt=useRef(null);
 const balance=amountCents(finance.pending??0);
 const excess=amountCents(finance.excess??0);
 const remaining=Number(delivery.remaining??0);
 const pendingEvidence=payments.some(p=>p.status==='pending'||p.status==='observed');
 const canPay=balance>0n&&excess===0n&&!pendingEvidence;
 const canDeliver=balance===0n&&excess===0n&&remaining>0;
 async function run(action){
  const money=action!=='deliver',goods=action!=='pay';
  // UX-2 (D1): el medio de pago es opcional; sin medio el cobro queda «Sin dato».
  const details=action==='pay'
   ?'¿Confirmas que recibiste '+formatBs(balance)+' y verificaste el ingreso? El pedido quedará pagado, pero sin retirar.'
   :action==='deliver'
   ?'¿Confirmas que entregaste físicamente las '+remaining+' prendas restantes? El pedido se cerrará como COMPLETADO.'
   :'¿Confirmas que recibiste '+formatBs(balance)+' y entregaste físicamente las '+remaining+' prendas restantes? Se cerrará el pedido COMPLETADO.';
  if(!await ask({severity:'critical',title:action==='pay'?'Confirmar cobro':action==='deliver'?'Confirmar entrega':'Confirmar cobro y entrega',message:details,facts:[...(money?[{label:'Importe recibido',value:formatBs(balance)},{label:'Medio de pago',value:method?paymentMethodLabel(method):'Sin dato'}]:[]),...(goods?[{label:'Prendas entregadas',value:remaining}]:[])],notice:'Esta operación se registra en el historial y no puede deshacerse desde el panel.',confirmLabel:action==='pay'?'Registrar cobro':action==='deliver'?'Registrar entrega':'Cobrar y entregar'}))return;
  const used=money?method||null:null;
  if(!attempt.current||attempt.current.action!==action||attempt.current.note!==note||attempt.current.method!==used)
   attempt.current={id:uuid(),action,note,method:used};
  const ok=await onQuick({orderId:order.id,action,requestId:attempt.current.id,method:used,
   note:note.trim()||null,moneyReceived:money,goodsDelivered:goods});
  if(ok){attempt.current=null;setNote('');setMethod('');}
 }
 if(order.status!=='active')return null;
 // Variante compacta: mismas condiciones canPay/canDeliver y misma confirmación crítica, sin textos largos.
 // UX-2 (D2): «Marcar pagado» es la acción principal y «Pagado y entregado» la secundaria; el medio va plegado.
 if(compact)return <div className="ev-next-step-actions" role="group" aria-label="Siguiente paso del pedido">
  {pendingEvidence&&<p className="express-warning" role="alert">Hay un aviso de pago sin revisar. Apruébalo o recházalo en Pagos antes de marcar el pago.</p>}
  {pendingEvidence&&onReviewPayments&&<button type="button" className="button express-primary" disabled={busy} onClick={onReviewPayments}>Revisar el pago</button>}
  {excess>0n&&<p className="express-warning" role="alert">Existe un exceso de dinero aprobado. Concílialo antes del cierre rápido.</p>}
  {canPay&&<button type="button" className="button express-primary" disabled={busy} onClick={()=>run('pay')}>✓ Marcar pagado · {formatBs(balance)}</button>}
  {canPay&&remaining>0&&<button type="button" className="button express-secondary" disabled={busy} onClick={()=>run('pay_deliver')}>Pagado y entregado</button>}
  {canDeliver&&<button type="button" className="button express-primary" disabled={busy} onClick={()=>run('deliver')}>✓ Entregar todo y completar</button>}
  {(canPay||canDeliver)&&<details className="ev-next-step-note"><summary>{canPay?(method?'Medio: '+paymentMethodLabel(method)+' · nota (opcional)':'Medio de pago o nota (opcional)'):'Agregar nota (opcional)'}</summary>
   {canPay&&<PaymentMethodChoices label="Medio de pago (opcional)" clearable value={method} busy={busy} onChange={value=>{setMethod(value);attempt.current=null;}}/>}
   <input type="text" maxLength={1000} value={note} aria-label="Nota o referencia de operación" placeholder="Ej. n.º de operación, banco…" onChange={e=>{setNote(e.target.value);attempt.current=null;}}/>
  </details>}
 </div>;
 return <section className="express-checkout" aria-label="Acciones rápidas del pedido">
  <div className="express-checkout-heading">
   <span className="express-icon" aria-hidden="true">✓</span>
   <div><h3>Finalizar pedido rápidamente</h3>
    <p>Registra el cobro verificado y la entrega total. Los abonos y comprobantes se consultan por separado.</p></div>
  </div>
  <div className="express-status" role="status">
   <div className={balance===0n?'complete':'pending'}><span>Pago</span><b>{balance===0n?'Total recibido':'Restan '+formatBs(balance)}</b></div>
   <div className={remaining===0?'complete':'pending'}><span>Entrega</span><b>{remaining===0?'Todo entregado':remaining+' prendas por retirar'}</b></div>
  </div>
  {pendingEvidence&&<p className="express-warning" role="alert">
    Hay un comprobante o aviso de pago sin resolver. Revísalo en Pagos antes de registrar un cobro total para evitar duplicarlo.
   </p>}
  {excess>0n&&<p className="express-warning" role="alert">Existe un exceso de dinero aprobado. Concílialo antes de usar el cierre rápido.</p>}
  {canPay&&<PaymentMethodChoices label="Medio de pago (opcional)" clearable value={method} busy={busy} onChange={value=>{setMethod(value);attempt.current=null;}}/>}
  {(canPay||canDeliver)&&<label className="express-note">
   <span>Nota o referencia de operación (opcional)</span>
   <input type="text" maxLength={1000} value={note} placeholder="Ej. n.º de operación, banco…"
    onChange={e=>{setNote(e.target.value);attempt.current=null;}}/>
   </label>}
  {(canPay||canDeliver)&&<div className="express-actions">
   {canPay&&remaining>0&&<button type="button" className="button express-primary" disabled={busy}
      onClick={()=>run('pay_deliver')}>
      ✓ Cobrar saldo y entregar todo</button>}
   {canPay&&<button type="button" className="button express-secondary" disabled={busy}
      onClick={()=>run('pay')}>Registrar pago total recibido</button>}
   {canDeliver&&<button type="button" className="button express-primary" disabled={busy}
      onClick={()=>run('deliver')}>✓ Entregar todo y completar</button>}
  </div>}
  <p className="express-disclaimer">Las acciones de cobro exigen que el dinero haya sido recibido y comprobado. Las de entrega exigen que las prendas hayan sido entregadas físicamente. Se guardan con auditoría e impiden duplicados.</p>
 </section>;
}
function OrderDeliveryEditor({order,customer,onSave,busy,destinations=[]}){
 const [method,setMethod]=useState(order.fulfillment_method==='legacy'?'':order.fulfillment_method);
 const [destination,setDestination]=useState(order.shipping_destination??customer?.shipping_destination??'');
 const [error,setError]=useState('');
 const requestId=useRef(null);
 async function save(e){
  e.preventDefault();setError('');
  try{
   const delivery=validateDelivery(method,destination);
   if(!requestId.current)requestId.current=uuid();
   const ok=await onSave({orderId:order.id,...delivery,requestId:requestId.current});
   if(ok)requestId.current=null;
  }catch(e){setError(e.message);}
 }
 return <form className="order-delivery-editor" onSubmit={save}>
  <DeliveryMethodChoices label="Modalidad de este pedido" method={method} busy={busy} onChange={value=>{setMethod(value);if(value!=='shipping')setDestination('');requestId.current=null;}}/>
  {method==='shipping'&&<DestinationShortcut destination={destination} known={customer?.shipping_destination} busy={busy} onSelect={value=>{setDestination(value);requestId.current=null;}}/>}
  {method==='shipping'&&<Field title="Destino de este pedido" hint={destinations.length?'Elige un destino ya usado para no repetirlo con otra escritura.':undefined}>
   <DestinationInput id={'order-'+order.id} label="Cambiar destino del pedido" value={destination} options={destinations} busy={busy}
    onChange={value=>{setDestination(value);requestId.current=null;}}/>
  </Field>}
  {error&&<p className="form-error" role="alert">{error}</p>}
  <button className="button button-outline" type="submit" disabled={busy}>Guardar entrega y destino</button>
  <p className="small-note">Se registra el cambio. Si ya imprimiste una etiqueta, vuelve a imprimirla tras corregir los datos.</p>
 </form>;
}
// UX-3 (U1, 19-12-2026): «＋ Agregar modelo» abre esta hoja. Filtros como en «Nuevo pedido» (★ Nuevos, Todas y
// tallas) y filas con foto; tocar un modelo lo agrega al pedido y la fila pasa a «✓ Agregado» (otro toque lo quita).
function AddModelSheet({open,onClose,available,added,portions,data,busy,error,onAdd,onRemove,onUndo}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const now=Date.now(),isNew=m=>isRecentModel(m,now,data.stock[m.id]);
 const newCount=available.filter(({model:m})=>isNew(m)).length;
 const sizes=productSizes(available.map(({model})=>model));
 const shown=available.filter(({model:m})=>(filter==='all'||(filter==='new'?isNew(m):normalizeSize(m.size_label)===filter))&&matchesSearch(m.name+' '+m.size_label,search));
 const count=added.filter(id=>Object.hasOwn(portions,id)).length;
 return <SheetDialog open={open} onClose={onClose} title="Agregar modelo" subtitle="Solo modelos con stock libre" icon="booking" closeLabel="Cerrar agregar modelo" className="ev-add-model-sheet"
  footer={<>
   <button type="button" className="ev-filter-reset" disabled={busy||!count} onClick={onUndo}>Quitar agregados</button>
   <button type="button" className="ev-filter-apply" onClick={onClose}>{count?'Listo · '+count+(count===1?' agregado':' agregados'):'Listo'}<UiIcon name="chevron"/></button>
  </>}>
  <div className="ev-add-model-tools">
   <label className="search ev-order-edit-search"><span aria-hidden="true">⌕</span>
    <input type="search" placeholder="Buscar modelo para agregar" aria-label="Buscar modelos para editar pedido"
     value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <div className="ev-booking-sizes" role="group" aria-label="Filtrar modelos por novedad o talla">{[...(newCount?['new']:[]),'all',...sizes].map(v=><button type="button" key={v}
    className={'pill '+(v==='new'?'ev-pill-new ':'')+(filter===v?'active':'')} aria-pressed={filter===v} onClick={()=>setFilter(v)}>{v==='all'?'Todas':v==='new'?'★ Nuevos ('+newCount+')':v}</button>)}</div>
  </div>
  {error&&<p className="form-error" role="alert">{error}</p>}
  {shown.length>0?<div className="ev-order-edit-add-list" role="group" aria-label="Agregar modelos con stock">
   {shown.map(({model:m,count:colors})=>{
    const badge=recentLabel(m,now,data.stock[m.id]),isAdded=Object.hasOwn(portions,m.id);
    return <button type="button" key={m.id} className={'ev-order-edit-add'+(isAdded?' is-added':'')} aria-pressed={isAdded}
     disabled={busy} onClick={()=>isAdded?onRemove(m.id):onAdd(m,colors)}>
     <ProductImage model={m}/><span><strong>{m.name}</strong>
      {badge&&<span className={'ev-recent-model'+(badge==='Stock nuevo'?' ev-restocked-model':'')}>{badge}</span>}
      <small>Talla {m.size_label} · {formatAvailableDozens(data.stock[m.id]?.available??0)} libres</small></span>
     <b>{isAdded?'✓ Agregado':'＋ Agregar'}</b>
    </button>;
   })}
  </div>:<p className="form-hint">{search.trim()||filter!=='all'?'Ningún modelo con stock coincide con la búsqueda.':'No hay otros modelos con stock para agregar.'}</p>}
 </SheetDialog>;
}
// UX-3 (U2): los modelos del pedido se ven plegados, como en «Nuevo pedido»; «Editar» despliega uno para cambiar
// docenas o unidades. El pie con el total propuesto, Cancelar y Guardar queda fijo mientras se desplaza el panel.
function OrderEditPanel({order,data,busy,onSave,onCancel}){
 const {ask}=useConfirmation();
 const requestId=useRef(null),panel=useRef(null);
 const [error,setError]=useState('');
 const [portions,setPortions]=useState(()=>Object.fromEntries(order.lines.map(l=>[
  l.model_id,{dozens:String(l.dozen_count??0),extraColorIds:[...(l.extraColorIds??[])]}
 ])));
 const [expanded,setExpanded]=useState(null),[adding,setAdding]=useState(false),[added,setAdded]=useState([]),[scrollTarget,setScrollTarget]=useState(null);
 const models=data.models.filter(m=>m.is_active);
 const original=new Map(order.lines.map(l=>[l.model_id,l]));
 const effectiveStock=Object.fromEntries(models.map(m=>{
  const s=data.stock[m.id]||{};
  return [m.id,{...s,available:Number(s.available??0)+Number(original.get(m.id)?.quantity??0)}];
 }));
 const selected=models.filter(m=>Object.hasOwn(portions,m.id));
 // Validez por modelo con las mismas reglas que al guardar: un modelo por corregir queda siempre desplegado.
 const valid=new Set(reviewBooking(models,portions,effectiveStock,data.colors).rows.filter(r=>r.valid).map(r=>r.id));
 // Para agregar (decisión del propietario, 19-12-2026): primero los modelos nuevos o con stock nuevo (3 días), luego
 // el resto; solo se listan los que tienen el mínimo libre para agregarse. Los agotados no se muestran aunque sean
 // nuevos. Los modelos que ya están en el pedido se siguen viendo abajo aunque se hayan agotado. En la hoja también
 // siguen los agregados en esta apertura, marcados «✓ Agregado».
 const now=Date.now();
 const available=prioritizeModels(models,now,data.stock)
  .filter(m=>!Object.hasOwn(portions,m.id)||added.includes(m.id))
  .map(m=>({model:m,count:data.colors.filter(c=>m.colorIds?.includes(c.id)&&c.is_active).length}))
  .filter(({model:m,count})=>canAddModelToOrder(data.stock[m.id],count));
 const addable=available.filter(({model:m})=>!Object.hasOwn(portions,m.id)).length;
 const preview=selected.reduce((sum,m)=>{
  const s=portions[m.id];
  if(!/^(0|[1-9]\d*)$/.test(String(s.dozens)))return sum;
  const quantity=portionQuantity(Number(s.dozens),s.extraColorIds);
  if(!Number.isSafeInteger(quantity)||quantity<6)return sum;
  return sum+subtotalCents(original.get(m.id)?.price_dozen_bs??m.price_dozen_bs,quantity);
 },0n);
 useEffect(()=>{
  if(!scrollTarget)return;
  const index=selected.findIndex(m=>m.id===scrollTarget);
  panel.current?.querySelectorAll('.ev-order-edit-selected > .cart-model')[index]?.scrollIntoView({block:'start'});
  setScrollTarget(null);
 },[scrollTarget,selected]);
 function change(id,value){requestId.current=null;setError('');setPortions(p=>({...p,[id]:value}));}
 function remove(id){requestId.current=null;setError('');setPortions(p=>{const next={...p};delete next[id];return next;});}
 function addModel(m,count){
  try{change(m.id,initialModelPortion(data.stock[m.id],count));setAdded(list=>list.includes(m.id)?list:[...list,m.id]);}
  catch(e){setError(e.message);}
 }
 function openAdd(){setError('');setAdded([]);setAdding(true);}
 // Al cerrar la hoja se despliega el último modelo agregado para ajustar docenas o colores.
 function closeAdd(){
  setAdding(false);
  const last=added.filter(id=>Object.hasOwn(portions,id)).at(-1);
  if(last){setExpanded(last);setScrollTarget(last);}
 }
 function undoAdded(){added.forEach(remove);setAdded([]);}
 async function save(e){
  e.preventDefault();setError('');
  try{
   const lines=checkedPortions(models,portions,effectiveStock,data.colors);
   if(!await ask({severity:'warning',title:'Guardar cambios del pedido',message:'Se actualizarán el inventario y el importe del pedido.',facts:[{label:'Total actual',value:formatBs(order.lines.reduce((sum,l)=>sum+centsFromBs(l.subtotal_bs),0n))},{label:'Nuevo total',value:formatBs(preview)}],notice:'Comunica los cambios al comprador.',confirmLabel:'Guardar cambios'}))return;
   if(!requestId.current)requestId.current=uuid();
   await onSave({orderId:order.id,lines,expectedRevision:order.revision,requestId:requestId.current});
  }catch(err){setError(err.message);}
 }
 return <form ref={panel} className="ev-order-edit-panel" onSubmit={save} aria-label="Modificar modelos y cantidades del pedido">
  <div className="ev-order-edit-heading"><h3>Editar modelos y cantidades</h3>
   <p>Los modelos existentes conservan su precio confirmado; los nuevos usan su precio vigente.
    Las docenas siguen siendo surtidas y las unidades adicionales exigen colores distintos.</p></div>
  <div className="ev-order-edit-selected">
   {selected.map(m=><PortionEditor key={m.id} model={m} colors={data.colors}
    stock={effectiveStock[m.id]} selection={portions[m.id]} busy={busy}
    collapsed={expanded!==m.id&&valid.has(m.id)} onToggle={valid.has(m.id)?()=>setExpanded(v=>v===m.id?null:m.id):undefined}
    onChange={v=>change(m.id,v)} onRemove={()=>remove(m.id)}/>)}
   {!selected.length&&<p className="form-hint">El pedido debe conservar al menos un modelo.</p>}
  </div>
  <button type="button" className="ev-order-edit-add-open" aria-haspopup="dialog" aria-expanded={adding} disabled={busy} onClick={openAdd}>
   <span className="ev-order-edit-add-plus" aria-hidden="true">＋</span>
   <span><strong>Agregar modelo</strong><small>{addable?addable+(addable===1?' modelo con stock':' modelos con stock'):'Sin otros modelos con stock'}</small></span>
   <UiIcon name="chevron"/>
  </button>
  <AddModelSheet open={adding} onClose={closeAdd} available={available} added={added} portions={portions} data={data} busy={busy} error={adding?error:''}
   onAdd={addModel} onRemove={remove} onUndo={undoAdded}/>
  <p className="small-note">Solo pedidos activos sin pagos, entregas ni enlace privado activo. No modifica cobros ya realizados ni envía mensajes automáticamente.</p>
  <div className="ev-order-edit-footer">
   {error&&<p className="form-error" role="alert">{error}</p>}
   <span>Total propuesto <strong>{formatBs(preview)}</strong></span>
   <div><button type="button" className="button button-outline" onClick={onCancel}>Cancelar</button>
    <button type="submit" className="button button-primary" disabled={busy||!selected.length}>
     {busy?'Guardando…':'Guardar cambios'}</button></div>
  </div>
 </form>;
}
function Orders({data:workspace,focusOrder,onClearFocus,onRepeat,onReport,onComplete,onQuick,onIssueLink,onRevokeLink,onConvertLegacy,onUpdateFulfillment,onPrint,onPrintLabels,onEdit,onArchiveOrder,onArchiveCompleted,onPreparation,onReviewPayments,busy,can=allowAll}){
 const {ask}=useConfirmation();
 // Accesos por usuario: aprobar (cobros, entregas, completar, imprimir y avisar), anular (editar, entrega, anular y
 // archivar) y editarcli (enlace privado). El servidor vuelve a validar cada acción.
 const canApprove=can('aprobar'),canVoid=can('anular'),canLinks=can('editarcli');
 const destinations=useMemo(()=>workspaceDestinations(workspace),[workspace.customers,workspace.orders]);// eslint-disable-line react-hooks/exhaustive-deps
 const now=Date.now();
 const [editingId,setEditingId]=useState(null),[linkOpen,setLinkOpen]=useState(null);
 const [showArchived,setShowArchived]=useState(false);
 // Filtro de estado: vigentes (Todos, Por preparar, Falta M/XL, Listos, Completados) o archivo (Completados, Anulados, Pruebas).
 const [statusFilter,setStatusFilter]=useState('all'),[archiveFilter,setArchiveFilter]=useState('completed');
 const prep=useOrderBoard(workspace,!showArchived);
 const filter=showArchived?archiveFilter:statusFilter;
 const missingIds=!showArchived&&filter.startsWith('missing-')?prep.summary?.ids[filter]??null:null;
 const tooManyMissing=Boolean(missingIds&&missingIds.length>BOARD_ID_LIMIT);
 const filterIds=tooManyMissing?null:missingIds;
 const waitingIds=!showArchived&&!focusOrder&&filter.startsWith('missing-')&&(!prep.summary||tooManyMissing);
 const [search,setSearch]=useState(''),[query,setQuery]=useState('');
 useEffect(()=>{const timer=window.setTimeout(()=>setQuery(search.trim()),300);return ()=>window.clearTimeout(timer);},[search]);
 // Búsqueda por cliente en el servidor: nombre o WhatsApp sin tildes sobre el directorio autorizado.
 const matched=query&&!focusOrder?findBookingCustomers(workspace.customers,query):null;
 const tooMany=Boolean(matched&&matched.length>CUSTOMER_FILTER_LIMIT);
 const customerIds=matched&&!tooMany?matched.map(c=>c.id):null;
 const list=useServerOrderList(workspace,showArchived,focusOrder,customerIds,filter,filterIds);
 useEffect(()=>{list.setPage(1);setEditingId(null);},[query]);// eslint-disable-line react-hooks/exhaustive-deps
 const {view}=list;
 const data=list.details?{...workspace,...list.details}:workspace;
 const pageBusy=busy||list.loading||Boolean(list.error);
 const changeArchive=archived=>{onClearFocus?.();setShowArchived(archived);list.setPage(1);setEditingId(null);};
 const changeFilter=id=>{onClearFocus?.();(showArchived?setArchiveFilter:setStatusFilter)(id);list.setPage(1);setEditingId(null);};
 const filterLabel=(showArchived?ARCHIVE_LABELS:ORDER_LABELS)[filter];
 return <><header className="ev-orders-heading"><p className="eyebrow">{showArchived?'HISTORIAL COMERCIAL':'PEDIDOS CONFIRMADOS'}</p><h1>{showArchived?'Pedidos archivados':'Pedidos'}</h1></header>
  {focusOrder&&<button type="button" className="button button-outline" onClick={()=>{onClearFocus();list.clear();}}>Ver todos los pedidos</button>}
  {canVoid&&!showArchived&&!focusOrder&&<LegacyCommitments data={workspace} onConvert={onConvertLegacy} busy={busy}/>}
  {/* UX-1: búsqueda y botón «Filtros» en una sola fila; la hoja reúne estado (con conteos), fecha y registros. */}
  <div className="ev-search-row">
   {!focusOrder&&<label className="search ev-order-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Buscar pedidos por cliente" placeholder="Buscar por cliente o WhatsApp…" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
   <RecordListControls list={list} dateLabel={showArchived?"Fecha de archivo":"Fecha de confirmación del pedido"} busy={busy} onChange={()=>setEditingId(null)}
    sections={focusOrder?[]:[{id:'status',icon:'status',title:showArchived?'Tipo de pedido archivado':'Estado del pedido',value:filter,defaultValue:showArchived?'completed':'all',
     options:(showArchived?ARCHIVE_FILTERS:ORDER_FILTERS).map(([value,label])=>({value,label,count:showArchived?undefined:prep.summary?.counts?.[value]})),onChange:changeFilter}]}
    total={list.loading?null:view?.total??null} noun={['pedido','pedidos']}/>
  </div>
  {tooMany&&<p className="small-note" role="status">{matched.length} clientes coinciden con «{query}». Escribe más letras o el número de WhatsApp para filtrar los pedidos.</p>}
  {!focusOrder&&!showArchived&&<PreparationPanel board={prep.board} error={prep.error} colors={workspace.colors} customers={workspace.customers} onPreparation={onPreparation} busy={busy}/>}
  {canApprove&&onPrintLabels&&!focusOrder&&!showArchived&&<ShippingPanel board={prep.board} customers={workspace.customers} onPrintLabels={onPrintLabels} busy={busy}/>}
  {!focusOrder&&<OrderFilterChips archived={showArchived} value={filter} onChange={changeFilter} busy={busy} counts={showArchived?null:prep.summary?.counts}/>}
  {!focusOrder&&!showArchived&&filter==='completed'&&canVoid&&onArchiveCompleted&&<BulkArchiveCompleted count={prep.summary?.counts.completed} onArchive={onArchiveCompleted} busy={busy}/>}
  {waitingIds&&<p className="small-note" role="status">{tooManyMissing?'Hay más de '+BOARD_ID_LIMIT+' pedidos con esa talla pendiente; usa «Por preparar».':prep.error?'No se pudo calcular qué falta preparar: '+prep.error:'Calculando qué falta preparar…'}</p>}
  {list.loading&&!waitingIds&&<p className="small-note" role="status">{list.refreshing?'Actualizando pedidos; las acciones quedan temporalmente desactivadas.':'Cargando página de pedidos…'}</p>}
  {list.error&&<div role="alert" className="surface pad"><p>No se pudieron actualizar los pedidos. {view?'Los datos visibles no están verificados. ':''}{list.error}</p><button type="button" className="button button-outline" disabled={busy} onClick={list.retry}>Reintentar</button></div>}
  {!list.range.valid||!view?null:view.total?<div className="record-list ev-order-accordion-list" aria-label="Lista de pedidos">
   {view.items.map(o=>{
    const customer=data.customers.find(x=>x.id===o.customer_id);
    const total=o.lines.reduce((sum,l)=>sum+centsFromBs(l.subtotal_bs),0n);
    const finance=data.finances[o.id]||{total:0,approved:0,pending:0,excess:0};
    const delivery=data.deliveryStats[o.id]||{ordered:0,delivered:0,remaining:0};
    const orderedUnits=o.lines.reduce((sum,l)=>sum+Number(l.quantity||0),0);
    const relatedPayments=data.payments.filter(p=>p.order_id===o.id||
      (o.origin_reservation_id&&p.reservation_id===o.origin_reservation_id));
    const editReason=o.status!=='active'?'El pedido está completado':
     o.origin_reservation_id?'Pedido originado en un registro histórico':
     relatedPayments.length?'Tiene movimientos o avisos de pago':
     data.deliveries.some(d=>d.order_id===o.id)||Number(delivery.delivered)>0?'Ya registra una entrega':
     data.links.some(l=>l.order_id===o.id&&!l.revoked_at)?'Tiene un enlace privado activo':
     o.lines.some(l=>l.dozen_count===null||l.dozen_count===undefined||
       !data.models.some(m=>m.id===l.model_id&&m.is_active))?'Composición antigua o modelo inactivo':
     o.lines.some(l=>data.stock[l.model_id]?.blocked)?'Modelo con inventario en revisión':
     !Number.isSafeInteger(o.revision)?'Falta habilitar la edición en Supabase':null;
    const linkBlocksEdit=editReason==='Tiene un enlace privado activo';
    const canArchive=!o.archived_at&&((o.status==='completed'&&!relatedPayments.some(p=>p.status==='pending'||p.status==='observed'))||(o.status==='active'&&!relatedPayments.length&&!data.deliveries.some(d=>d.order_id===o.id)&&Number(delivery.delivered)===0));
    const sizes=[...new Set(o.lines.map(l=>l.size_label_snapshot??data.models.find(m=>m.id===l.model_id)?.size_label).filter(Boolean))];
    const prepGroups=preparationGroups(o);
    // Listo sin recoger: preparado, activo y con prendas por entregar.
    const readyDays=o.status==='active'&&!o.archived_at&&o.prepared_at&&Number(delivery.remaining)>0?daysSince(o.prepared_at,now):null;
    return <details className="record order-record ev-order-accordion" key={o.id} name="evalia-orders" open={focusOrder===o.id?true:undefined} data-order-status={o.status}>
     <summary className="ev-order-summary">
      <span className="ev-order-summary-primary">
       <span className="avatar ev-order-avatar" aria-hidden="true">{initials(customer?.name)}</span>
       <span className="ev-order-identification">
        <strong>{customer?.name||'Cliente'}</strong>
        <small>{displayDate(o.confirmed_at)}</small>
        {o.clientOrder&&<span className="ev-client-origin" title="Registrado por el cliente con su enlace personal">📱 Pedido del cliente</span>}
       </span>
      </span>
      <span className="ev-order-summary-facts">
       <span className="ev-order-summary-count">{o.lines.length} {o.lines.length===1?'modelo':'modelos'} · {rup(orderedUnits)} prendas</span>
       {sizes.length>0&&<span className="ev-order-sizes">{sizes.length===1?'Talla ':'Tallas '}{sizes.join(' · ')}</span>}
       <span className="ev-order-summary-delivery">{deliveryLabel(o.fulfillment_method)}{o.fulfillment_method==='shipping'&&o.shipping_destination?' · '+o.shipping_destination:''}</span>
       {readyDays!==null&&<span className={'ev-ready-age'+(readyDays>=READY_WARNING_DAYS?' is-late':'')}>{readyLabel(readyDays)}</span>}
      </span>
      <span className="ev-order-summary-end">
       <strong className="ev-order-summary-total">{formatBs(total)}</strong>
       {o.status==='active'&&!o.archived_at&&prepGroups.length?<span className="ev-preparation-groups" data-prepared={Boolean(o.prepared_at)} role="group" aria-label={'Preparación por talla: '+(customer?.name||'Cliente')}>
        {prepGroups.map(({group,label})=>{const done=isGroupPrepared(o,group),since=preparedSince(o,group);return <button type="button" key={group} className="ev-preparation-toggle" data-prepared={done} disabled={pageBusy}
         title={done&&since?'Preparado '+displayDate(since):undefined}
         aria-label={(done?'Volver a en preparación talla ':'Marcar preparada talla ')+label+': '+(customer?.name||'Cliente')} onClick={e=>{e.preventDefault();e.stopPropagation();onPreparation(o,group,label);}}>
         <strong>{done?label+' lista':label+' por preparar'}</strong><small>{done?'Deshacer':'Marcar preparado'}</small></button>;})}
       </span>:<Status value={o.status}/>}
       {o.archived_at&&<span className="ev-order-archive-label">Archivado</span>}
      </span>
      <span className="ev-order-expand" aria-hidden="true">⌄</span>
     </summary>
     <div className="ev-order-expanded">
      {o.archived_at&&<p className="small-note">Archivado · {displayDate(o.archived_at)} · {o.archive_reason}{o.status==='voided'?' · Sin cobros ni entregas pendientes.':''}</p>}
      {o.status==='active'&&<div className="ev-order-finance-brief" aria-label="Situación del cobro">
       {amountCents(finance.pending)>0n?
        <span className="ev-order-balance-due"><span>Saldo por cobrar</span><strong>{formatBs(amountCents(finance.pending))}</strong></span>:
        <span className="ev-order-balance-ready">{Number(delivery.remaining)>0?'Pago verificado · entrega pendiente':'Pago y entrega registrados'}</span>}
       {amountCents(finance.pending)>0n&&amountCents(finance.approved)>0n&&
        <small>Abonos aprobados: {formatBs(amountCents(finance.approved))}</small>}
      </div>}
      {/* UX-2: el cobro primero; luego Editar, Imprimir y Avisar; los plegables siguen el orden del propietario. */}
      {canApprove&&o.status==='active'&&<div className="ev-order-next" aria-label="Acciones principales del pedido">
       <OrderQuickActions compact order={o} finance={finance} delivery={delivery}
        payments={relatedPayments} onQuick={onQuick} onReviewPayments={onReviewPayments} busy={pageBusy}/>
       {/* Solo aparece cuando ya se puede cerrar: pago total aprobado, sin exceso y todo entregado. */}
       {Number(finance.pending)===0&&Number(finance.excess)===0&&Number(delivery.remaining)===0&&<button className="button button-primary" type="button"
        disabled={pageBusy} onClick={()=>onComplete(o.id)}>✓ Marcar COMPLETADO</button>}
      </div>}
      {(canVoid||canApprove)&&<div className="ev-order-tools" role="group" aria-label="Herramientas del pedido">
       {canVoid&&o.status==='active'&&<button type="button" className="button button-outline ev-order-edit-button" disabled={pageBusy||Boolean(editReason)} aria-expanded={editingId===o.id}
        onClick={()=>setEditingId(current=>current===o.id?null:o.id)}>{editingId===o.id?'Cerrar edición':'✎ Editar pedido'}</button>}
       {canApprove&&o.status!=='voided'&&o.fulfillment_method!=='legacy'&&<button type="button" className="button button-outline" disabled={pageBusy} onClick={()=>onPrint(o,customer)}>🖨 Imprimir</button>}
       {canApprove&&readyDays!==null&&customer?.whatsapp&&<a className="button button-outline ev-ready-notify" target="_blank" rel="noopener noreferrer"
        href={whatsappLink(customer.whatsapp,readyMessage({customer,order:o,balanceCents:amountCents(finance.pending??0)}))}>💬 Avisar: pedido listo</a>}
      </div>}
      {/* D3: no se amplía la edición; el motivo queda a la vista y el enlace activo puede desactivarse para editar. */}
      {canVoid&&o.status==='active'&&editReason&&<div className="ev-edit-blocked">
       <p className="ev-edit-restriction">No se puede editar: {editReason.charAt(0).toLowerCase()+editReason.slice(1)}.</p>
       {linkBlocksEdit&&canLinks&&<button type="button" className="button button-outline" disabled={pageBusy} onClick={async()=>{
        if(!await ask({severity:'warning',title:'Desactivar enlace privado',message:'El cliente ya no podrá abrir el enlace actual. Después de editar puedes crear un enlace nuevo y enviárselo.',facts:[{label:'Cliente',value:customer?.name||'Cliente'}],confirmLabel:'Desactivar enlace'}))return;
        if(await onRevokeLink(o.id))setEditingId(o.id);
       }}>Desactivar enlace para editar</button>}
      </div>}
      {canVoid&&editingId===o.id&&!editReason&&<OrderEditPanel key={o.id+'-'+o.revision}
       order={o} data={data} busy={pageBusy} onCancel={()=>setEditingId(null)}
       onSave={async params=>{const ok=await onEdit(params);if(ok)setEditingId(null);return ok;}}/>}
      {Number(finance.excess)>0&&<Notice type="error">Existe exceso de pago para conciliación: {formatBs(amountCents(finance.excess))}. No se puede cerrar automáticamente.</Notice>}
      <section className="ev-order-model-section" aria-label="Modelos incluidos en el pedido">
       <h3>Modelos</h3>
       <div className="order-lines">
        {o.lines.map(l=>{const m=data.models.find(x=>x.id===l.model_id);
         return <div className="order-product" key={l.id||l.model_id}>
          {m?.is_active&&<ProductImage model={m}/>}
          <div className="order-product-data">
           <strong>{l.model_name_snapshot??m?.name??'Modelo'}</strong>
           <small>Talla {l.size_label_snapshot??m?.size_label??'—'}</small>
           <LineComposition line={l} colors={data.colors} compact/>
          </div>
          <div className="order-line-price">
           {Number(l.quantity)!==12&&<small>{formatBs(centsFromBs(l.price_dozen_bs))} / doc.</small>}
           <strong>{formatBs(centsFromBs(l.subtotal_bs))}</strong>
          </div>
         </div>;
        })}
       </div>
      </section>
      {/* Pago parcial en un solo nivel: historial y aviso de abono juntos. */}
      <details className="ev-order-management" aria-label="Pagos del pedido">
       <summary><span>{o.status==='active'&&amountCents(finance.pending)>0n?'Pago parcial (abono)':'Pagos registrados'}{relatedPayments.length>0&&<small> · {relatedPayments.length} {relatedPayments.length===1?'registro':'registros'}</small>}</span></summary>
       <div className="order-operations ev-order-operations">
        <PaymentHistory items={relatedPayments}/>
        {o.status==='active'&&Number(finance.pending)>0&&
         <PaymentForm targetId={o.id} onSubmit={onReport} busy={pageBusy} balance={finance.pending}/>}
        {o.status==='completed'&&<p className="small-note">Pedido completado: pago acreditado y retirada total registrados. El enlace privado queda inactivo.</p>}
       </div>
      </details>
      {canLinks&&<div id={'order-link-'+o.id}>
      <details className="ev-order-link-details" open={linkOpen===o.id} onToggle={e=>{const opened=e.currentTarget.open;setLinkOpen(current=>opened?o.id:current===o.id?null:current);}}>
       <summary><strong className="ev-link-summary-title">WhatsApp y enlace privado{o.status==='active'&&!editReason&&<small>Al activar el enlace ya no se puede editar el pedido</small>}</strong><span aria-hidden="true">⌄</span></summary>
       {!o.archived_at&&<OrderLinkPanel order={o} data={data} onIssue={onIssueLink} onRevoke={onRevokeLink} busy={pageBusy}/>}
      </details>
      </div>}
      {canVoid&&o.status==='active'&&<details className="ev-order-print-details" aria-label="Destino y modalidad del pedido">
       <summary>{o.fulfillment_method==='legacy'?'Clasificar entrega para imprimir':'Destino y modalidad'} <span aria-hidden="true">⌄</span></summary>
       <section className="order-shipping-panel ev-order-shipping" aria-label="Destino y modalidad">
        {o.fulfillment_method==='shipping'&&<p>Destino: {o.shipping_destination}</p>}
        {o.fulfillment_method==='legacy'&&<p>Pedido anterior a la clasificación de entregas. Indica cómo se entregará para habilitar la impresión.</p>}
        <OrderDeliveryEditor order={o} customer={customer} onSave={onUpdateFulfillment} busy={pageBusy} destinations={destinations}/>
       </section>
      </details>}
      <details className="ev-order-more">
       <summary>Más opciones</summary>
       <div className="ev-order-more-body">
      {can('nuevo')&&<button type="button" className="button button-outline" disabled={pageBusy||o.status==='voided'} onClick={()=>onRepeat(o)}>Repetir como nuevo pedido</button>}
      {canVoid&&!o.archived_at&&<div className="ev-order-archive-action">
        <button type="button" className="button ev-archive-button" disabled={pageBusy||!canArchive} onClick={async()=>{
         const explanation=o.status==='active'?'Anular este pedido libera las prendas comprometidas y desactiva su enlace.':'Archivar este pedido solo lo oculta. Conserva los cobros y las entregas registrados.';
         const decision=await ask({severity:o.status==='active'?'critical':'warning',title:o.status==='active'?'Anular pedido':'Archivar pedido',message:explanation,facts:[{label:'Cliente',value:customer?.name||'Cliente'},{label:'Total',value:formatBs(total)}],reasonRequired:true,confirmLabel:o.status==='active'?'Anular pedido':'Archivar pedido'});
         if(decision?.confirmed&&decision.reason)await onArchiveOrder(o.id,decision.reason);
        }}>{o.status==='active'?'Anular y ocultar pedido':'Archivar pedido'}</button>
        {!canArchive&&<span className="small-note">Resuelve primero los movimientos pendientes. No se anulan pedidos activos con pagos, avisos o entregas.</span>}
       </div>}
       </div>
      </details>
     </div>
    </details>;
   })}
  </div>:<Empty title={customerIds?"Sin pedidos de ese cliente":list.preset!=='all'?"Sin pedidos en este rango":filter!=='all'?"Sin pedidos en «"+filterLabel+"»":showArchived?"Sin pedidos archivados":"Aún no hay pedidos"} detail={customerIds?"Revisa el nombre o WhatsApp, o cambia las fechas.":list.preset!=='all'?"Cambia las fechas o quita el filtro.":filter==='prep'||filter.startsWith('missing-')?"Todo lo vigente está preparado.":filter!=='all'?"Elige otro estado para ver más pedidos.":"Registra la primera compra confirmada desde Nuevo pedido."}/>}
  {view&&<ListPager view={view} onPage={p=>{list.setPage(p);setEditingId(null);}} label="Páginas de pedidos" busy={busy||list.loading}/> }
  <nav className="ev-order-archive-toolbar" aria-label="Vista de pedidos">
   <button type="button" className="button button-outline" aria-pressed={!showArchived} disabled={busy} onClick={()=>changeArchive(false)}>Pedidos vigentes e historial</button>
   <button type="button" className="button button-outline" aria-pressed={showArchived} disabled={busy} onClick={()=>changeArchive(true)}>Archivados ({workspace.orders.filter(o=>o.archived_at).length})</button>
  </nav>
 </>;
}

export {Orders};
