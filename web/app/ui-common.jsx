'use client';
// Componentes y utilidades de interfaz compartidos por todas las secciones del panel.

import {useEffect} from 'react';
import {BrandMark,UiIcon} from './brand.jsx';
import {PAYMENT_METHOD_OPTIONS} from '../lib/payment-method.js';
import {snapDestination} from '../lib/shipping.js';

const uuid=()=>crypto.randomUUID();
const displayDate=iso=>iso?new Intl.DateTimeFormat('es-BO',{
  timeZone:'America/La_Paz',day:'2-digit',month:'short',year:'numeric',
  hour:'2-digit',minute:'2-digit',hour12:false
}).format(new Date(iso)):'—';
const initials=name=>String(name||'EV').trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('');
const rup=number=>new Intl.NumberFormat('es-BO').format(Number(number)||0);
const statusLabels={saved:'Compromiso anterior',in_review:'Revisión histórica',expired:'Histórico vencido',converted:'Convertido a pedido',active:'En preparación',completed:'Completado',voided:'Anulado',draft:'Borrador'};
function ColorChip({color,selected=false,onClick,compact=false,disabled=false}){
 const colorValid=/^#[\da-f]{6}$/i.test(color?.hex_code||'');
 const circle=<span className={'color-circle '+(colorValid?'':'color-unknown')}
    style={colorValid?{background:color.hex_code}:undefined}>
    {selected&&<span className="tick">✓</span>}
    {!colorValid&&<span className="color-question">?</span>}
  </span>;
 if(onClick)return <button type="button" aria-pressed={selected}
  aria-label={color?.name+' '+(selected?'seleccionado':'no seleccionado')}
  className={'color-choice '+(selected?'is-selected':'')} onClick={onClick} disabled={disabled}>
    {circle}<span>{color?.name}</span>
  </button>;
 return <span className={'color-item '+(compact?'compact':'')} title={color?.name} aria-label={color?.name}>
   {circle}<span>{color?.name}</span>
 </span>;
}
function ModelColors({model,colors,compact=false}){
 const selected=colors.filter(c=>model.colorIds?.includes(c.id));
 return selected.length?<div className={'color-row '+(compact?'small':'')}>
  {selected.map(c=><ColorChip key={c.id} color={c} compact={compact}/>)}
 </div>:<span className="muted">Sin colores registrados</span>;
}
function ProductImage({model,large=false}){
 return model.is_active&&model.imageUrl?<img className={'product-image '+(large?'large':'')} src={model.imageUrl}
   alt={'Fotografía del producto '+model.name} loading="lazy"/>:
  <div className={'product-image product-fallback '+(large?'large':'')}>
    <BrandMark className="ev-product-mark"/><span>{model.is_active?'Fotografía pendiente':'Modelo archivado'}</span>
  </div>;
}
function Status({value}){return <span className={'status status-'+value}>{statusLabels[value]||value}</span>;}
function Empty({title,detail}){return <div className="empty"><span className="empty-glyph">◇</span><strong>{title}</strong><p>{detail}</p></div>;}
function SectionHead({eyebrow,title,description,actions}){return <header className="section-head">
 <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description&&<p className="description">{description}</p>}</div>
 {actions&&<div className="head-actions">{actions}</div>}
 </header>;}
function Field({title,hint,children,wide=false}){return <label className={'field '+(wide?'wide':'')}>
 <span className="field-label">{title}</span>{children}{hint&&<small className="field-hint">{hint}</small>}
 </label>;}
function Notice({type='info',children,onClose}){return <div className={'alert alert-'+type} role={type==='error'?'alert':'status'}>
 <span>{children}</span>{onClose&&<button aria-label="Cerrar mensaje" type="button" onClick={onClose}>×</button>}
 </div>;}
function ToastNotifications({error,message,onCloseError,onCloseMessage}){
 useEffect(()=>{
  if(!message)return;
  const timer=window.setTimeout(onCloseMessage,6000);
  return ()=>window.clearTimeout(timer);
 },[message]);
 // Los errores permanecen visibles hasta cerrarlos o iniciar otra operación: no se pierden mientras se atiende.
 if(!error&&!message)return null;
 return <div className="ev-toast-stack" aria-label="Notificaciones del sistema">
  {error&&<div className="ev-toast ev-toast-error" role="alert">
   <span className="ev-toast-glyph" aria-hidden="true">!</span>
   <div><strong>Revisa esta operación</strong><p>{error}</p></div>
   <button type="button" onClick={onCloseError} aria-label="Cerrar notificación de error">×</button>
  </div>}
  {message&&<div className="ev-toast ev-toast-success" role="status">
   <span className="ev-toast-glyph" aria-hidden="true">✓</span>
   <div><strong>Operación realizada</strong><p>{message}</p></div>
   <button type="button" onClick={onCloseMessage} aria-label="Cerrar notificación de éxito">×</button>
  </div>}
 </div>;
}
function SummaryCard({label,value,sub,kind='',symbol}){return <div className={'metric '+kind}>
  <div className="ev-metric-heading">{symbol&&<span className="ev-metric-icon" aria-hidden="true"><UiIcon name={symbol}/></span>}
   <span className="metric-label">{label}</span></div>
  <strong>{value}</strong>{sub&&<small>{sub}</small>}
 </div>;}
function DeliveryMethodChoices({label,method,onChange,busy=false}){
 return <fieldset className="ev-quick-options ev-delivery-options">
  <legend className="field-label">{label}</legend>
  <div className="ev-fixed-grid" role="group" aria-label={label}>
   {[['pickup','Retiro local'],['shipping','Envío nacional / interdepartamental']].map(([value,text])=><button type="button" key={value} className={'pill ev-quick-choice '+(method===value?'active':'')} aria-pressed={method===value} disabled={busy} onClick={()=>onChange(value)}>{text}</button>)}
  </div>
 </fieldset>;
}
function DestinationShortcut({destination,known,onSelect,busy}){
 if(!known?.trim()||known===destination)return null;
 return <button type="button" className="button button-outline ev-destination-shortcut" disabled={busy} onClick={()=>onSelect(known)}>Usar destino habitual: {known}</button>;
}
// Destino con lista de destinos ya usados: al salir del campo, si coincide con uno conocido (sin mirar
// mayúsculas, tildes ni espacios) se usa la escritura existente para no duplicar «Santa Cruz» / «santa cruz».
function DestinationInput({id,label,value,onChange,options=[],busy=false,placeholder}){
 const listId=options.length?id+'-options':undefined;
 return <><input aria-label={label} value={value} required minLength={2} maxLength={200} list={listId}
   placeholder={placeholder} disabled={busy} onChange={e=>onChange(e.target.value)}
   onBlur={()=>{const snapped=snapDestination(value,options);if(snapped!==value)onChange(snapped);}}/>
  {listId&&<datalist id={listId}>{options.map(o=><option key={o.key} value={o.label}/>)}</datalist>}</>;
}
function DeliveryPreferenceFields({method,setMethod,destination,setDestination,busy=false,destinations=[],idPrefix='customer'}) {
 return <div className="delivery-preference-fields">
  <DeliveryMethodChoices label="Modalidad habitual de entrega" method={method} busy={busy} onChange={value=>{setMethod(value);if(value!=='shipping')setDestination('');}}/>
  {method==='shipping'&&<Field title="Destino habitual del envío (obligatorio)">
   <DestinationInput id={idPrefix+'-destination'} label="Destino habitual" value={destination} options={destinations}
    placeholder="Ciudad, departamento y agencia de envío" busy={busy} onChange={setDestination}/>
  </Field>}
 </div>;
}
function QuickOptions({label,options,value,onSelect,busy,custom,onCustom,customLabel,children,quantity=false}){
 return <fieldset className={'ev-quick-options '+(quantity?'ev-quick-quantity':'')}>
  <legend className="field-label">{label}</legend>
  <div className="ev-quick-grid" role="group" aria-label={label}>
   {options.map(option=><button type="button" className={'pill ev-quick-choice '+(!custom&&String(value)===String(option.value)?'active':'')} key={option.value} aria-pressed={!custom&&String(value)===String(option.value)} disabled={busy||option.disabled} onClick={()=>onSelect(option.value)}>{option.label}</button>)}
   <button type="button" className={'pill ev-quick-choice ev-quick-custom '+(custom?'active':'')} aria-pressed={custom} disabled={busy} onClick={onCustom}>＋ {customLabel}</button>
  </div>
  {custom&&<div className="ev-quick-input">{children}</div>}
 </fieldset>;
}
const paymentStatusLabels={pending:'Pendiente',observed:'En observación',rejected:'Rechazado',approved:'Aprobado'};
// Medio de pago al cobrar: efectivo, QR o transferencia (opcional desde el 17-12-2026).
// UX-2 (D1): con «clearable», volver a tocar el medio elegido lo quita (el medio es opcional).
function PaymentMethodChoices({value,onChange,busy=false,label='Medio de pago',clearable=false}){
 return <fieldset className="ev-quick-options ev-payment-method">
  <legend className="field-label">{label}</legend>
  <div className="ev-fixed-grid" role="group" aria-label={label}>
   {PAYMENT_METHOD_OPTIONS.map(([key,text])=><button type="button" key={key} className={'pill ev-quick-choice '+(value===key?'active':'')} aria-pressed={value===key} disabled={busy} onClick={()=>onChange(clearable&&value===key?'':key)}>{text}</button>)}
  </div>
 </fieldset>;
}

export {ColorChip,DeliveryMethodChoices,PaymentMethodChoices,DeliveryPreferenceFields,DestinationInput,DestinationShortcut,Empty,Field,ModelColors,Notice,ProductImage,QuickOptions,SectionHead,Status,SummaryCard,ToastNotifications,displayDate,initials,paymentStatusLabels,rup,statusLabels,uuid};
