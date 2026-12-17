'use client';
// Sección «Clientes»: alta, edición, enlaces personales, solicitudes e historial.

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {customerLinkStatus,customerLinkStatuses,issueCustomerLink,loadCustomerHistory,loadCustomerInsights,loadLinkRequests,resolveLinkRequest,revokeCustomerLink} from '../lib/api.js';
import {daysLabel,segmentCounts,segmentInfo,SEGMENTS} from '../lib/customer-insights.js';
import {ListPager,RecordListControls,useRecordList} from './record-list-controls.jsx';
import {useConfirmation} from './confirmation-dialog.jsx';
import {deliveryLabel,validateDelivery} from '../lib/delivery.js';
import {displayWhatsApp,duplicatePhoneIds,matchingCustomers,normalizedWhatsApp} from '../lib/customer-duplicates.js';
import {findBookingCustomers} from '../lib/booking-review.js';
import {destinationOptions} from '../lib/shipping.js';
import {centsFromBs,formatBs} from '../lib/domain.js';
import {DeliveryPreferenceFields,Empty,Field,SectionHead,displayDate,initials,rup,statusLabels,uuid} from './ui-common.jsx';
import {UiIcon} from './brand.jsx';

function ClientForm({onCreate,busy,compact=false,customers=[],initialName='',initialPhone='',autoFocus=false}){
 const [name,setName]=useState(initialName),[phone,setPhone]=useState(initialPhone);
 const [method,setMethod]=useState(''),[destination,setDestination]=useState(''),[error,setError]=useState('');
 const [duplicateConfirmed,setDuplicateConfirmed]=useState(false);
 const [serverDuplicate,setServerDuplicate]=useState(false);
 const requestId=useRef(null),submitting=useRef(false);
 const matches=matchingCustomers(customers,phone);
 const duplicate=matches.length>0||serverDuplicate;
 const destinations=useMemo(()=>destinationOptions(customers.map(c=>c.shipping_destination).filter(Boolean)),[customers]);
 function changed(){requestId.current=null;setDuplicateConfirmed(false);setServerDuplicate(false);}

 async function submit(e){
  e.preventDefault();if(busy||submitting.current)return;submitting.current=true;setError('');
  try{
   if(!name.trim()||!phone.trim())throw new Error('Nombre y WhatsApp obligatorios.');
   if(duplicate&&!duplicateConfirmed)throw Error('Confirma que deseas registrar otra ficha con este número.');
   const delivery=validateDelivery(method,destination);
   if(!requestId.current)requestId.current=uuid();
   const ok=await onCreate({name:name.trim(),whatsapp:phone.trim(),...delivery,requestId:requestId.current,confirmDuplicate:duplicateConfirmed});
   if(ok?.state==='duplicate'){setServerDuplicate(true);setDuplicateConfirmed(false);return;}
   if(ok===true){requestId.current=null;setServerDuplicate(false);setName('');setPhone('');setMethod('');setDestination('');setDuplicateConfirmed(false);}
  }catch(e){setError(e.message);}finally{submitting.current=false;}
 }
 return <form className={'customer-form '+(compact?'mini-form':'')} onSubmit={submit}>
  <div className="form-inline">
   <Field title="Nombre del cliente"><input name="clientName" value={name} required maxLength={130} autoFocus={autoFocus&&!initialName}
    autoComplete="name" placeholder="Nombre completo…" onChange={e=>{changed();setName(e.target.value);}}/></Field>
   <Field title="WhatsApp"><input name="clientPhone" type="tel" value={phone} required maxLength={30}
    autoComplete="tel" inputMode="tel" placeholder="Número de WhatsApp…" autoFocus={autoFocus&&Boolean(initialName)&&!initialPhone} onChange={e=>{changed();setPhone(e.target.value);}}/></Field>
  </div>
  <DeliveryPreferenceFields method={method} busy={busy} setMethod={v=>{changed();setMethod(v);}} idPrefix="new-customer"
   destinations={destinations} destination={destination} setDestination={v=>{changed();setDestination(v);}}/>
  {duplicate&&<div className="surface pad" role="status"><p className="small-note">Posible cliente duplicado{matches.length?': '+matches.map(c=>c.name).join(', '):' detectado en la base de datos'}. Puedes crear otra ficha si corresponde a otra persona.</p><label className="qr-confirm"><input type="checkbox" checked={duplicateConfirmed} onChange={e=>setDuplicateConfirmed(e.target.checked)}/>Confirmo registrar otra ficha con este WhatsApp.</label></div>}
  {error&&<p className="form-error" role="alert">{error}</p>}
  <div className="form-actions"><button className="button button-primary" disabled={busy||(duplicate&&!duplicateConfirmed)} type="submit">
   {busy?'Guardando…':'Guardar cliente'}
  </button></div>
 </form>;
}
// E3-06: historial de compras del cliente, cargado solo al abrirlo.
function CustomerHistory({customer,insight,onOpenOrder}){
 const [rows,setRows]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;loadCustomerHistory(customer.id).then(r=>{if(live)setRows(r);}).catch(e=>{if(live){setRows([]);setError(e.message);}});return ()=>{live=false;};},[customer.id]);
 const seg=segmentInfo(insight?.segment);
 return <div className="ev-customer-history surface pad">
  {insight&&<dl className="ev-history-facts">
   <div><dt>Pedidos</dt><dd>{insight.orders}</dd></div>
   <div><dt>Total comprado</dt><dd>{formatBs(centsFromBs(insight.amount))}</dd></div>
   <div><dt>Saldo pendiente</dt><dd>{formatBs(centsFromBs(insight.pending))}</dd></div>
   <div><dt>Frecuencia</dt><dd>{insight.avg_days?'Cada ~'+insight.avg_days+' días':'—'}</dd></div>
  </dl>}
  {seg&&<p className="small-note"><b>{seg.label}:</b> {seg.detail}. {daysLabel(insight.days_since)}.</p>}
  {rows===null?<div className="ev-skeleton-list" role="status" aria-label="Cargando historial"><span/><span/><span/></div>:
   rows.length?<ul className="ev-history-list">{rows.map(o=><li key={o.order_id}>
    <div><strong>{displayDate(o.confirmed_at)}</strong><small>#{o.reference} · {rup(o.units)} prendas{o.from_client?' · 📱 Pedido del cliente':''}{o.archived?' · Archivado':''}</small></div>
    <div className="ev-history-end"><b>{formatBs(centsFromBs(o.total))}</b>
     {Number(o.pending)>0?<small className="ev-history-due">Saldo {formatBs(centsFromBs(o.pending))}</small>:<small>{statusLabels[o.status]||o.status}</small>}
     {onOpenOrder&&!o.archived&&<button type="button" className="ev-section-link" onClick={()=>onOpenOrder(o.order_id)}>Abrir <span aria-hidden="true">→</span></button>}</div>
   </li>)}</ul>:<p className="small-note">{error||'Este cliente todavía no tiene pedidos.'}</p>}
 </div>;
}
function ClientEditForm({customer,onSave,onCancel,busy,customers=[]}){
 const [name,setName]=useState(customer.name),[phone,setPhone]=useState(customer.whatsapp);
 const [method,setMethod]=useState(customer.delivery_preference==='unclassified'?'':customer.delivery_preference);
 const [destination,setDestination]=useState(customer.shipping_destination??'');
 const [error,setError]=useState('');
 const requestId=useRef(null);
 const [duplicateConfirmed,setDuplicateConfirmed]=useState(false);
 const matches=normalizedWhatsApp(phone)===normalizedWhatsApp(customer.whatsapp)?[]:matchingCustomers(customers,phone,customer.id);
 const destinations=useMemo(()=>destinationOptions(customers.map(c=>c.shipping_destination).filter(Boolean)),[customers]);
 async function submit(e){
  e.preventDefault();if(busy)return;setError('');
  try{
   const delivery=validateDelivery(method,destination);
   if(!name.trim()||!phone.trim())throw new Error('Nombre y WhatsApp obligatorios.');
   if(matches.length&&!duplicateConfirmed)throw Error('Confirma el uso compartido de este WhatsApp.');
   if(!requestId.current)requestId.current=uuid();
   const ok=await onSave({customer,name:name.trim(),whatsapp:phone.trim(),...delivery,requestId:requestId.current});
   if(ok){requestId.current=null;onCancel();}
  }catch(e){setError(e.message);}
 }
 const touched=name.trim()!==customer.name||phone.trim()!==customer.whatsapp||
  method!==customer.delivery_preference||((method==='shipping'?destination.trim():'')!==(customer.shipping_destination??''));
 return <form className="customer-edit" onSubmit={submit}>
  <p className="small-note">La categoría y el destino habitual se reutilizan al crear pedidos. Los pedidos anteriores conservan su destino registrado.</p>
  <div className="form-inline">
   <Field title="Nombre"><input value={name} maxLength={130} required
    onChange={e=>{setName(e.target.value);requestId.current=null;}}/></Field>
   <Field title="WhatsApp"><input value={phone} maxLength={30} type="tel" inputMode="tel" required
    onChange={e=>{setPhone(e.target.value);requestId.current=null;setDuplicateConfirmed(false);}}/></Field>
  </div>
  <DeliveryPreferenceFields method={method} busy={busy} setMethod={v=>{setMethod(v);requestId.current=null;}} idPrefix={'edit-'+customer.id}
   destinations={destinations} destination={destination} setDestination={v=>{setDestination(v);requestId.current=null;}}/>
  {matches.length>0&&<div className="surface pad" role="status"><p className="small-note">Este WhatsApp coincide con: {matches.map(c=>c.name).join(', ')}.</p><label className="qr-confirm"><input type="checkbox" checked={duplicateConfirmed} onChange={e=>setDuplicateConfirmed(e.target.checked)}/>Confirmo usar el mismo número en fichas diferentes.</label></div>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="form-actions">
   <button type="submit" disabled={busy||!touched||(matches.length>0&&!duplicateConfirmed)} className="button button-primary">Guardar ficha y destino</button>
   <button type="button" className="button button-outline" onClick={onCancel}>Cancelar</button>
  </div>
 </form>;
}
// R2: enlace personal del cliente para catálogo con precios, pedidos y seguimiento sin cuenta.
// Solo administradores; el enlace solo se muestra al crearlo (la base guarda únicamente su hash).
function CustomerLinkPanel({customer,onStatus=()=>{}}){
 const {ask}=useConfirmation();
 const [status,setStatusState]=useState(undefined),[url,setUrl]=useState(''),[draft,setDraft]=useState(''),[hint,setHint]=useState(''),[working,setWorking]=useState(false);
 // Cada cambio se informa a la lista para que la etiqueta del cliente quede al día sin otra consulta.
 function setStatus(value){setStatusState(value);onStatus(customer.id,value);}
 useEffect(()=>{let live=true;customerLinkStatus(customer.id).then(s=>{if(live){setStatusState(s);onStatus(customer.id,s);}}).catch(e=>{if(live){setStatusState(null);setHint(e.message);}});return ()=>{live=false;};},[customer.id,onStatus]);
 const active=Boolean(status&&!status.revoked_at);
 async function issue(){
  if(active&&!await ask({severity:'warning',title:'Reemplazar enlace del cliente',message:'El enlace anterior dejará de funcionar de inmediato. Envía el nuevo por WhatsApp.',facts:[{label:'Cliente',value:customer.name},{label:'WhatsApp',value:customer.whatsapp}],confirmLabel:'Crear nuevo enlace'}))return;
  setWorking(true);setHint('');
  try{
   const result=await issueCustomerLink(customer.id);
   setUrl(result.url);setStatus({version:result.version,issued_at:new Date().toISOString(),revoked_at:null});
   setDraft('Hola '+String(customer.name).split(/\s+/)[0]+', este es tu enlace personal de EVALIA para ver el catálogo con precios, hacer tus pedidos y revisar tu saldo:\n'+result.url+'\nGuárdalo y no lo compartas: es solo para ti.');
   setHint('Enlace creado. Cópialo y envíalo solo al WhatsApp '+customer.whatsapp+'. No se volverá a mostrar.');
  }catch(e){setHint(e.message);}finally{setWorking(false);}
 }
 async function revoke(){
  if(!await ask({severity:'critical',title:'Revocar enlace del cliente',message:'El cliente ya no podrá ver precios ni hacer pedidos con su enlace hasta que le envíes uno nuevo.',facts:[{label:'Cliente',value:customer.name}],confirmLabel:'Revocar enlace'}))return;
  setWorking(true);setHint('');
  try{await revokeCustomerLink(customer.id);setStatus(status?{...status,revoked_at:new Date().toISOString()}:status);setUrl('');setDraft('');setHint('Enlace revocado.');}
  catch(e){setHint(e.message);}finally{setWorking(false);}
 }
 async function copy(text,ok){try{await navigator.clipboard.writeText(text);setHint(ok);}catch{setHint('No se pudo copiar automáticamente; selecciona el texto y cópialo.');}}
 return <div className="ev-customer-link surface pad">
  <p className="small-note">El cliente abre su enlace desde WhatsApp: ve el catálogo con precios, hace pedidos (mínimo por modelo y colores distintos) y revisa su saldo, sin crear cuenta. Envíalo solo a su número registrado.</p>
  {status===undefined?<p role="status" className="small-note">Consultando enlace…</p>:
   <p className="small-note"><b>{active?'Enlace vigente (versión '+status.version+')':status?'Enlace revocado':'Sin enlace todavía'}</b></p>}
  <div className="form-actions"><button type="button" className="button button-primary" disabled={working||status===undefined} onClick={issue}>{active?'↻ Crear nuevo enlace':'＋ Crear enlace'}</button>
   {active&&<button type="button" className="button button-outline" disabled={working} onClick={revoke}>Revocar</button>}</div>
  {url&&<div className="whatsapp-message-composer"><label className="field-label" htmlFor={'customer-link-'+customer.id}>Mensaje para WhatsApp</label>
   <textarea id={'customer-link-'+customer.id} className="whatsapp-message-draft" rows={5} value={draft} onChange={e=>setDraft(e.target.value)}/>
   <div className="form-actions"><button type="button" className="button button-primary" onClick={()=>copy(draft,'Mensaje copiado. Pégalo en el chat del cliente.')}>Copiar mensaje</button>
    <button type="button" className="button button-outline" onClick={()=>copy(url,'Enlace copiado.')}>Copiar solo enlace</button></div></div>}
  {hint&&<p role="status" className="small-note">{hint}</p>}
 </div>;
}
// Solicitudes de enlace por número: el administrador envía el enlace personal o descarta (no da acceso por sí sola).
function LinkRequests({customers}){
 const [items,setItems]=useState(null),[open,setOpen]=useState(null),[hint,setHint]=useState(''),[working,setWorking]=useState(false);
 useEffect(()=>{let live=true;loadLinkRequests().then(r=>{if(live)setItems(r);}).catch(e=>{if(live){setItems([]);setHint(e.message);}});return ()=>{live=false;};},[]);
 if(!items?.length)return hint?<p role="status" className="small-note">{hint}</p>:null;
 const byId=new Map(customers.map(c=>[c.id,c]));
 async function resolve(id,status){
  setWorking(true);setHint('');
  try{await resolveLinkRequest(id,status);setItems(list=>list.filter(r=>r.id!==id));if(open?.id===id)setOpen(null);setHint(status==='sent'?'Solicitud marcada como atendida.':'Solicitud descartada.');}
  catch(e){setHint(e.message);}finally{setWorking(false);}
 }
 return <section className="surface pad ev-link-requests" aria-label="Solicitudes de enlace">
  <h2><span className="ev-head-icon" aria-hidden="true"><UiIcon name="inbox"/></span> {items.length} solicitud(es) de enlace</h2>
  <p className="small-note">Clientes que escribieron su número para recibir su enlace. Envíalo por WhatsApp y marca la solicitud como atendida.</p>
  {items.map(r=>{
   // El número se reconoce con o sin +591: si el servidor no pudo elegir (ficha repetida), se ofrecen las coincidencias.
   const linked=r.customer_id?byId.get(r.customer_id):null;
   const candidates=linked?[linked]:matchingCustomers(customers,r.whatsapp);
   const c=candidates.length===1?candidates[0]:null;
   const chosen=open?.id===r.id?candidates.find(x=>x.id===open.customer):null;
   return <div className="ev-link-request-row" key={r.id}>
   <div className="ev-link-request-info"><strong>{c?c.name:candidates.length>1?'Número en '+candidates.length+' fichas: '+candidates.map(x=>x.name).join(' · '):'Número no registrado'}</strong><small>{displayWhatsApp(r.whatsapp)} · {displayDate(r.created_at)}</small>
    {!candidates.length&&<small>Regístralo como cliente si corresponde y luego envíale su enlace.</small>}
    {candidates.length>1&&<small>⚠ Este número está repetido en varias fichas. Envía el enlace a la ficha correcta y corrige la otra.</small>}</div>
   <div className="ev-client-actions">{candidates.map(x=><button key={x.id} type="button" className="button button-primary" disabled={working} aria-expanded={chosen?.id===x.id} onClick={()=>setOpen(chosen?.id===x.id?null:{id:r.id,customer:x.id})}>{chosen?.id===x.id?'Cerrar':candidates.length>1?'🔗 Enlace a '+String(x.name).split(/\s+/)[0]:'🔗 Enviar enlace'}</button>)}
    {candidates.length>0&&<button type="button" className="button button-outline" disabled={working} onClick={()=>resolve(r.id,'sent')}>Atendida</button>}
    <button type="button" className="button button-outline" disabled={working} onClick={()=>resolve(r.id,'dismissed')}>Descartar</button></div>
   {chosen&&<CustomerLinkPanel customer={chosen}/>}
  </div>;})}
  {hint&&<p role="status" className="small-note">{hint}</p>}
 </section>;
}
function ClientPanel({data,onCreate,onUpdate,busy,canEdit=true,onOpenOrder=null,initialSearch=''}){
 const [search,setSearch]=useState(initialSearch||''),[editing,setEditing]=useState(null),[segment,setSegment]=useState('');
 // E3-05/06: perfil y frecuencia de cada cliente (una consulta; null si la base aún no tiene la función).
 const [insights,setInsights]=useState(null);
 useEffect(()=>{let live=true;loadCustomerInsights().then(m=>{if(live)setInsights(m);}).catch(()=>{if(live)setInsights(null);});return ()=>{live=false;};},[data.orders.length,data.customers.length]);
 const counts=segmentCounts(insights);
 const duplicates=useMemo(()=>duplicatePhoneIds(data.customers),[data.customers]);
 const found=findBookingCustomers(data.customers,search);
 const clients=segment&&insights?found.filter(c=>insights.get(c.id)?.segment===segment):found;
 const list=useRecordList(clients,'created_at');
 const {view}=list;
 // R2: estado del enlace personal visible en cada ficha (una consulta; solo administradores).
 const [links,setLinks]=useState(null);
 useEffect(()=>{if(!canEdit)return;let live=true;customerLinkStatuses().then(m=>{if(live)setLinks(m);}).catch(()=>{if(live)setLinks(null);});return ()=>{live=false;};},[canEdit]);
 const updateLink=useCallback((id,status)=>setLinks(prev=>{const next=new Map(prev||[]);if(status)next.set(id,status);else next.delete(id);return next;}),[]);
 const activeLinks=links?[...links.values()].filter(l=>!l.revoked_at).length:0;
 return <>
  <SectionHead eyebrow="DIRECTORIO COMERCIAL" title="Clientes"/>
  {canEdit&&<LinkRequests customers={data.customers}/>}
  <div className="two-columns customer-layout">
   <section className="surface pad"><h2>Registrar cliente</h2>
    <p className="muted">Indica si compra para retiro o para envíos. Si recibe envíos, registra siempre su destino habitual.</p>
    <ClientForm onCreate={onCreate} busy={busy} customers={data.customers}/></section>
   <section className="surface pad"><h2>{data.customers.length} fichas registradas</h2>
    {canEdit&&links&&<p className="ev-link-summary"><span className="ev-head-icon" aria-hidden="true"><UiIcon name="link"/></span> {activeLinks} de {data.customers.length} clientes tienen enlace personal para ver precios y pedir. Usa «Enviar enlace» en cada ficha.</p>}
    <label className="search"><span aria-hidden>⌕</span><input type="search" aria-label="Buscar cliente"
     value={search} placeholder="Buscar nombre o WhatsApp…" disabled={busy} onChange={e=>{setSearch(e.target.value);list.setPage(1);setEditing(null);}}/></label>
    {insights&&<div className="ev-segment-filter" role="group" aria-label="Filtrar por frecuencia de compra">
     <button type="button" className="ev-segment-chip" aria-pressed={!segment} onClick={()=>{setSegment('');list.setPage(1);setEditing(null);}}>Todos ({data.customers.length})</button>
     {SEGMENTS.filter(([key])=>counts[key]>0).map(([key,label,detail])=><button type="button" key={key} title={detail} className={'ev-segment-chip ev-seg-'+key} aria-pressed={segment===key}
      onClick={()=>{setSegment(segment===key?'':key);list.setPage(1);setEditing(null);}}>{label} ({counts[key]})</button>)}
    </div>}
    {insights&&counts.en_riesgo>0&&segment!=='en_riesgo'&&<p className="ev-risk-notice" role="status">⚠ <b>{counts.en_riesgo} cliente(s) en riesgo</b>: su último pedido fue hace 46 a 90 días, buen momento para escribirles.
     <button type="button" className="ev-section-link" onClick={()=>{setSegment('en_riesgo');setSearch('');list.setPage(1);setEditing(null);}}>Ver en riesgo <span aria-hidden="true">→</span></button></p>}
    <RecordListControls list={list} dateLabel="Fecha de registro del cliente" busy={busy} onChange={()=>setEditing(null)} total={view.total} noun={['cliente','clientes']}/>
    {view.total?<div className="client-list">{view.items.map(c=>{
      const reservations=data.reservations.filter(r=>r.customer_id===c.id).length;
      const orders=data.orders.filter(o=>o.customer_id===c.id&&!o.archived_at).length;
      const link=links?.get(c.id),linkActive=Boolean(link&&!link.revoked_at);
      const insight=insights?.get(c.id),seg=segmentInfo(insight?.segment);
      const repeated=duplicates.has(c.id);
      return <div className="client-record" key={c.id}><div className="client-row"><span className="avatar">{initials(c.name)}</span>
       <div><strong>{c.name}</strong><small>{displayWhatsApp(c.whatsapp)} · {deliveryLabel(c.delivery_preference)}{c.shipping_destination?' · '+c.shipping_destination:''}</small><span>{orders} pedidos{reservations>0?' · '+reservations+' registro(s) anterior(es)':''}</span>
        {repeated&&<span className="ev-duplicate-badge" title="Otra ficha tiene el mismo número (con o sin +591)">⚠ Número repetido en otra ficha</span>}
        {seg&&<span className={'ev-segment-badge ev-seg-'+seg.key} title={seg.detail}>{seg.label}{insight.orders>0?' · '+daysLabel(insight.days_since).toLowerCase():''}</span>}
        {canEdit&&links&&<span className={'ev-link-badge '+(linkActive?'on':'off')}>{linkActive?'🔗 Enlace activo':link?'Enlace revocado':'Sin enlace personal'}</span>}
        <button type="button" className="ev-history-toggle" aria-expanded={editing==='history:'+c.id} onClick={()=>setEditing(editing==='history:'+c.id?null:'history:'+c.id)}>{editing==='history:'+c.id?'Ocultar historial':'🕘 Ver historial'}</button></div>
       {canEdit&&<div className="ev-client-actions"><button className={'button '+(linkActive?'button-outline':'button-primary')} type="button" disabled={busy} aria-expanded={editing==='link:'+c.id}
         onClick={()=>setEditing(editing==='link:'+c.id?null:'link:'+c.id)}>{editing==='link:'+c.id?'Cerrar enlace':linkActive?'🔗 Enlace personal':'🔗 Enviar enlace'}</button>
        <button className="button button-outline" type="button" disabled={busy}
         onClick={()=>setEditing(editing===c.id?null:c.id)}>{editing===c.id?'Cerrar':'Editar'}</button></div>}</div>
       {editing===c.id&&<ClientEditForm key={c.id+'-'+c.updated_at} customer={c}
        onSave={onUpdate} onCancel={()=>setEditing(null)} busy={busy} customers={data.customers}/>}
       {canEdit&&editing==='link:'+c.id&&<CustomerLinkPanel customer={c} onStatus={updateLink}/>}
       {editing==='history:'+c.id&&<CustomerHistory customer={c} insight={insight} onOpenOrder={onOpenOrder}/>}
      </div>
    })}</div>:<Empty title="Sin clientes coincidentes" detail="Registra una ficha o cambia la búsqueda."/>}
    <ListPager view={view} onPage={p=>{list.setPage(p);setEditing(null);}} label="Páginas de clientes" busy={busy}/>
   </section>
  </div>
 </>;
}

export {ClientForm,ClientPanel};
