'use client';
// Piezas de pedido compartidas por «Nuevo pedido» y «Pedidos»: composición de prendas, enlace del pedido e historial de pagos.

import {useState} from 'react';
import {QUICK_DOZENS} from '../lib/product-data.js';
import {buildOrderWhatsAppMessage} from '../lib/order-whatsapp.js';
import {formatAvailableDozens} from '../lib/dashboard-presentation.js';
import {centsFromBs,formatBs,portionBreakdown,portionQuantity,quantityBreakdown,subtotalCents} from '../lib/domain.js';
import {ColorChip,ProductImage,QuickOptions,displayDate,paymentStatusLabels} from './ui-common.jsx';
import {paymentMethodLabel} from '../lib/payment-method.js';

function ExtraColorSummary({ids=[],colors}){
 if(!ids.length)return null;
 return <div className="extra-color-summary">
  <small>Prendas adicionales elegidas</small>
  <div className="color-row small">
   {ids.map(id=>{const color=colors.find(c=>c.id===id);
    return <span key={id} className="selected-color"><ColorChip color={color||{id,name:'Color registrado',hex_code:null}} compact/></span>;
   })}
  </div>
 </div>;
}
function PortionEditor({model,stock,colors,selection,onChange,onRemove,busy=false,collapsed=false,onToggle}){
 const dozens=Number(selection.dozens);
 const extras=selection.extraColorIds;
 const validDozens=/^(0|[1-9]\d*)$/.test(String(selection.dozens));
 const quantity=validDozens?portionQuantity(dozens,extras):0;
 const available=Number(stock.available)||0;
 const allowedColors=colors.filter(c=>model.colorIds?.includes(c.id)&&c.is_active);
 const insufficient=quantity>available;
 const noDozen=validDozens&&dozens===0;
 const validLine=validDozens&&Number.isSafeInteger(quantity)&&quantity>=6&&!insufficient&&!stock.blocked&&extras.length<=11&&new Set(extras).size===extras.length&&extras.every(id=>allowedColors.some(c=>c.id===id));
 const maximumDozens=Math.min(178956969,Math.max(0,Math.floor((available-extras.length)/12)));
 const [extrasOpen,setExtrasOpen]=useState(()=>extras.length>0||Number(selection.dozens)===0);
 const [customDozens,setCustomDozens]=useState(()=>Number(selection.dozens)>8);
 const quickDozens=[0,...QUICK_DOZENS].filter(n=>n===0||n<=maximumDozens||n===dozens).map(n=>({value:String(n),label:n===0?'Solo unidades':String(n),disabled:n>0&&(stock.blocked||n>maximumDozens)}));
 const showCustomDozens=customDozens||!validDozens||dozens>8;
 const showExtras=extrasOpen||noDozen;
 function setDozens(value){
  if(busy)return;
  if(String(value)==='0')setExtrasOpen(true);
  else if(dozens===0&&extras.length===0)setExtrasOpen(false);
  onChange({...selection,dozens:String(value)});
 }
 function toggleColor(id){
  if(busy)return;
  if(extras.includes(id))onChange({...selection,extraColorIds:extras.filter(x=>x!==id)});
  else if(extras.length<11&&quantity<available&&!stock.blocked)
   onChange({...selection,extraColorIds:[...extras,id]});
 }
 return <article className={'cart-model ev-portion-model '+(validLine?'complete':'incomplete')}>
  <div className="cart-model-head">
   <ProductImage model={model}/>
   <div className="cart-model-info"><h3>{model.name}</h3>
    <span>Talla {model.size_label} · {formatBs(centsFromBs(model.price_dozen_bs))} por docena</span>
    <small>{stock.blocked?'BLOQUEADO':formatAvailableDozens(available)+' libres'}</small>
   </div>
   <button type="button" className="remove-model" title="Quitar modelo" aria-label={'Quitar '+model.name}
    disabled={busy} onClick={onRemove}>×</button>
   {onToggle&&<button type="button" className="button button-outline ev-portion-expand" aria-expanded={!collapsed} onClick={onToggle}>{collapsed?'Editar':'Plegar'}</button>}
  </div>
  <div hidden={collapsed} className="ev-portion-fields"><div className="ev-portion-primary">
   <div className="ev-portion-dozens">
    <div className="portion-label"><b>Docenas surtidas</b><span>12 prendas por docena</span></div>
    <div className="ev-portion-quick">
     <QuickOptions label="Seleccionar docenas" options={quickDozens} value={String(selection.dozens)} custom={showCustomDozens} busy={busy}
      onSelect={value=>{setCustomDozens(false);setDozens(value);}} customLabel="Otra cantidad" onCustom={()=>setCustomDozens(true)}>
    <div className="dozen-entry">
     <button type="button" aria-label={'Quitar docena de '+model.name}
      onClick={()=>setDozens(Math.max(0,dozens-1))} disabled={busy||!validDozens||dozens<=0}>−</button>
     <input type="number" min="0" max={Math.min(maximumDozens,178956969)} step="1" inputMode="numeric"
      name={'dozens-'+model.id} aria-label={'Docenas de '+model.name} disabled={busy} value={selection.dozens}
      onChange={e=>setDozens(e.target.value)}/>
     <button type="button" aria-label={'Añadir docena a '+model.name}
      onClick={()=>setDozens(dozens+1)} disabled={busy||!validDozens||dozens>=maximumDozens||stock.blocked}>＋</button>
    </div>
    </QuickOptions></div>
   </div>
   <button type="button" className={'ev-units-toggle '+(showExtras?'expanded':'')}
    aria-expanded={showExtras} aria-controls={'extra-colors-'+model.id}
    onClick={()=>{if(!noDozen)setExtrasOpen(current=>!current);}}>
    <span className="ev-units-leading"><strong>{extras.length?extras.length+(extras.length===1?' unidad adicional':' unidades adicionales')+' · 1 por color':'＋ Agregar unidades'}</strong>
     <small>{noDozen?'Mínimo 6 colores diferentes (media docena)':'Opcional · hasta 11 unidades, una por color'}</small></span>
    <span className="ev-units-chevron" aria-hidden="true">{showExtras?'⌃':'⌄'}</span>
   </button>
  </div>
  <div id={'extra-colors-'+model.id} hidden={!showExtras} className="extra-color-panel ev-extra-colors">
   <div className="portion-instructions">
    <b>{noDozen?'Media docena o unidades: selecciona de 6 a 11 colores':'Selecciona unidades adicionales (máximo 11)'}</b>
    <p>{noDozen?'Sin docenas completas, cada unidad lleva un color diferente y el mínimo es de 6.':
     'Cada color representa exactamente una prenda adicional. Las docenas completas siguen siendo surtidas.'}</p>
   </div>
   <div className="color-select-grid extra-select-grid">
    {allowedColors.map(color=><ColorChip key={color.id} color={color}
     selected={extras.includes(color.id)} onClick={()=>toggleColor(color.id)}
     disabled={busy||(!extras.includes(color.id)&&(extras.length>=11||quantity>=available||stock.blocked))}/>)}
   </div>
   {extras.filter(id=>!allowedColors.some(c=>c.id===id)).map(id=><button type="button" key={id} disabled={busy} className="button button-outline" onClick={()=>toggleColor(id)}>Retirar color no disponible: {colors.find(c=>c.id===id)?.name||id.slice(0,8)}</button>)}
   {!allowedColors.length&&<p className="form-hint">No hay colores activos asignados a este modelo.</p>}
   {noDozen&&extras.length<6&&<p className="portion-warning" role="status">
    Selecciona {6-extras.length} {6-extras.length===1?'color más':'colores más'} para alcanzar el mínimo mayorista.
   </p>}
   {insufficient&&<p className="form-error" role="alert">Stock insuficiente: {quantity} seleccionadas, {available} disponibles.</p>}
   {stock.blocked&&<p className="form-error">Modelo con incidencia de inventario.</p>}
  </div></div>
  <div className="portion-result">
   <div><span className="portion-total-label">Subtotal del modelo</span>
    <strong>{validDozens?portionBreakdown(dozens,extras.length):'Docenas inválidas'} · {validDozens?quantity:'—'} prendas</strong>
   </div><b>{validLine?formatBs(subtotalCents(model.price_dozen_bs,quantity)):'Por completar'}</b>
  </div>
 </article>;
}
function LineComposition({line,colors,compact=false}){
 const hasBreakdown=line.dozen_count!==null&&line.dozen_count!==undefined;
 return <div className={'line-composition '+(compact?'compact':'')}>
  <span>{hasBreakdown?
    portionBreakdown(Number(line.dozen_count),Number(line.extra_units)):
    quantityBreakdown(line.quantity)+' · registro anterior sin desglose de colores'}</span>
  <ExtraColorSummary ids={line.extraColorIds||[]} colors={line.extraColorsSnapshot??colors}/>
 </div>;
}
function PaymentHistory({items=[],compact=false}){
 return items.length?<div className={'payment-history '+(compact?'compact':'')}>
  {items.map(p=><div key={p.id} className="payment-history-line">
   <span>{formatBs(centsFromBs(p.amount_bs))} · {paymentMethodLabel(p)} · {displayDate(p.created_at)}</span>
   <strong className={'pay-state pay-'+p.status}>{paymentStatusLabels[p.status]||p.status}</strong>
   {p.public_note&&<small>{p.public_note}</small>}
  </div>)}
 </div>:<p className="small-note">Todavía no hay pagos informados.</p>;
}
function OrderLinkPanel({order,data,onIssue,onRevoke,busy}){
 const [plain,setPlain]=useState(null),[draft,setDraft]=useState(''),[hint,setHint]=useState('');
 const saved=data.links.find(l=>l.order_id===order.id);
 const active=Boolean(saved&&!saved.revoked_at&&order.status==='active');
 async function issue(){
  setHint('');
  const link=await onIssue(order.id);
  if(link){
   const customer=data.customers.find(c=>c.id===order.customer_id);
   setPlain(link);
   setDraft(buildOrderWhatsAppMessage({
    order,customer,models:data.models,colors:data.colors,
    finance:data.finances[order.id],url:link
   }));
   setHint('Enlace privado creado. Revisa el mensaje y compártelo solo con el comprador. Si sales de esta pantalla necesitarás generar un enlace nuevo.');
  }
 }
 async function revoke(){
  setHint('');
  const ok=await onRevoke(order.id);
  if(ok){setPlain(null);setDraft('');setHint('Enlace revocado inmediatamente.');}
 }
 async function copy(value,success){
  try{await navigator.clipboard.writeText(value);setHint(success);}
  catch{setHint('No se pudo copiar automáticamente; selecciona el texto y cópialo manualmente.');}
 }
 return <div className="order-links">
  <h3>Confirmación por WhatsApp y enlace privado</h3>
  <p className="small-note">El enlace permite consultar únicamente este pedido e informar pagos para revisión. Cualquier persona que lo reciba podrá usarlo: envíalo solo al comprador.</p>
  {active?<span className="pay-state pay-approved">Enlace vigente (versión {saved.version})</span>:
   <span className="pay-state">{order.status==='completed'?'Desactivado por cierre':'Sin enlace activo'}</span>}
  {order.status==='active'&&<div className="form-actions">
   <button type="button" className="button button-outline" disabled={busy} onClick={issue}>
    {active?'↻ Reemplazar enlace':'＋ Crear enlace privado'}</button>
   {active&&<button type="button" className="button button-outline" disabled={busy} onClick={revoke}>Revocar</button>}
  </div>}
  {plain&&active&&<div className="whatsapp-message-composer">
    <label htmlFor={'whatsapp-message-'+order.id} className="field-label">Mensaje de confirmación para WhatsApp</label>
    <p className="small-note">Texto preparado con los datos reales del pedido. Puedes editarlo antes de copiar; no se envía automáticamente.</p>
    <textarea id={'whatsapp-message-'+order.id} className="whatsapp-message-draft"
      rows={13} value={draft} onChange={e=>setDraft(e.target.value)} spellCheck={true}/>
    <div className="form-actions">
     <button type="button" className="button button-primary" disabled={busy||!draft.trim()}
      onClick={()=>copy(draft,'Mensaje de confirmación copiado. Pégalo en el chat del comprador.')}>
      Copiar mensaje para WhatsApp</button>
     <button type="button" className="button button-outline" disabled={busy}
      onClick={()=>copy(plain,'Enlace privado copiado. Pégalo únicamente en el chat del comprador.')}>
      Copiar solo enlace</button>
    </div>
   </div>}
  {plain&&!active&&<p className="small-note">El enlace fue reemplazado o revocado. Crea uno nuevo para compartirlo.</p>}
  {hint&&<p role="status" className="small-note">{hint}</p>}
 </div>;
}

export {ExtraColorSummary,LineComposition,OrderLinkPanel,PaymentHistory,PortionEditor};
