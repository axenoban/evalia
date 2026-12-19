'use client';
// Sección «Pagos»: revisión de avisos de pago y QR de cobro.

import {useRef,useState} from 'react';
import {getAdminQrUrl,getPrivateReceiptUrl} from '../lib/api.js';
import {ListPager,RecordListControls,useRecordList} from './record-list-controls.jsx';
import {useConfirmation} from './confirmation-dialog.jsx';
import {centsFromBs,formatBs} from '../lib/domain.js';
import {Empty,Field,SectionHead,displayDate,paymentStatusLabels,uuid} from './ui-common.jsx';
import {paymentMethodLabel} from '../lib/payment-method.js';

function QrAdmin({settings,onSave,busy,canManage=true}){
 const [file,setFile]=useState(null),[verified,setVerified]=useState(false);
 const [hint,setHint]=useState('');
 const req=useRef(null);
 async function show(){
  try{
   if(!settings?.image_path)return;
   const url=await getAdminQrUrl(settings.image_path);
   window.open(url,'_blank','noopener,noreferrer');
  }catch(err){setHint(err.message);}
 }
 async function submit(e){
  e.preventDefault();setHint('');
  if(!file||!verified)return;
  if(!req.current)req.current=uuid();
  const form=e.currentTarget,values=new FormData(form),password=values.get('password'),code=values.get('code');
  form.elements.password.value='';form.elements.code.value='';
  const ok=await onSave(file,verified,req.current,password,code);
  if(ok){req.current=null;setFile(null);setVerified(false);setHint('QR vigente publicado para los enlaces de pedidos activos.');}
 }
 return <section className="surface pad qr-admin">
  <h2>QR oficial de EVALIA</h2>
  <p className="small-note">Usa exclusivamente la imagen verdadera que recibiste de tu banco. No se genera un QR ficticio desde el software.</p>
  {settings?.reusable_verified?<div className="qr-status">
    <span className="pay-state pay-approved">QR verificado para reutilización</span>
    <button type="button" className="button button-outline" onClick={show}>Ver QR vigente</button>
   </div>:<p className="small-note">Todavía no hay un QR bancario vigente publicado.</p>}
  {canManage?<form onSubmit={submit} className="money-form">
   <Field title="Imagen bancaria JPG, PNG o WebP (máx. 5 MB)">
    <input type="file" accept="image/jpeg,image/png,image/webp"
     onChange={e=>{setFile(e.target.files?.[0]||null);req.current=null;}} required/></Field>
   <label className="qr-confirm"><input type="checkbox" checked={verified}
     onChange={e=>{setVerified(e.target.checked);req.current=null;}}/>
     He comprobado que esta imagen es un QR real, vigente y reutilizable para recibir pagos.</label>
   <Field title="Confirma tu contraseña"><input name="password" type="password" autoComplete="current-password" required/></Field>
   <Field title="Código del autenticador"><input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/></Field>
   <button className="button button-primary" type="submit" disabled={busy||!file||!verified}>
    {busy?'Guardando…':'Publicar QR para clientes'}</button>
  </form>:<p className="small-note">Solo el propietario puede modificar el QR bancario.</p>}
  {hint&&<p role="status" className="small-note">{hint}</p>}
 </section>;
}
const paymentReviewLabels={approve:'Aprobado',observe:'En observación',reject:'Rechazado'};
// Accesos por usuario: quien ve Pagos sin «Aprobar pagos y entregas» consulta los avisos sin poder decidirlos.
function PaymentReview({data,onReview,onSaveQr,busy,canReview=true,canManageQr}){
 const {ask}=useConfirmation();
 const [notes,setNotes]=useState({});
 // Aprobar acredita dinero y rechazar cierra el aviso: ambas piden confirmación con contexto.
 async function decide(p,customer,action){
  const note=notes[p.id]||null;
  if(action!=='observe'){
   const approve=action==='approve';
   const confirmed=await ask({severity:approve?'critical':'warning',title:approve?'Aprobar pago':'Rechazar pago',
    message:approve?'Aprueba solo si comprobaste que el dinero ingresó a tu cuenta. El importe reducirá el saldo del pedido.':'El aviso quedará rechazado y no reducirá el saldo.',
    facts:[{label:'Cliente',value:customer?.name||'Cliente'},{label:'Importe',value:formatBs(centsFromBs(p.amount_bs))},...(note?[{label:'Observación',value:note}]:[])],
    notice:approve?'La aprobación queda registrada en el historial y no puede deshacerse desde el panel.':undefined,
    confirmLabel:approve?'Aprobar pago recibido':'Rechazar aviso'});
   if(!confirmed)return;
  }
  await onReview(p.id,action,note);
 }
 const [filter,setFilter]=useState('pending');
 const pending=['pending','observed'];
 const visible=data.payments.filter(p=>!data.orders.some(o=>o.archived_at&&(o.id===p.order_id||(o.origin_reservation_id&&o.origin_reservation_id===p.reservation_id))));
 const inFilter=(p,value)=>value==='all'||(value==='pending'?pending.includes(p.status):p.status===value);
 const payments=visible.filter(p=>inFilter(p,filter));
 // UX-1: el estado se elige en la hoja «Filtros», con cuántos avisos hay en cada opción.
 const statusSection={id:'status',icon:'payments',title:'Estado del pago',value:filter,defaultValue:'pending',onChange:v=>{setFilter(v);list.setPage(1);},
  options:[['pending','Pendientes y en observación'],['approved','Aprobados'],['rejected','Rechazados'],['all','Todos']].map(([value,label])=>({value,label,count:visible.filter(p=>inFilter(p,value)).length}))};
 const list=useRecordList(payments,'created_at');
 const {view}=list;
 return <><SectionHead eyebrow="CONCILIACIÓN MANUAL" title="Pagos"/>
  <p className="small-note ev-payment-rule" role="note">Un aviso o comprobante <strong>no confirma</strong> dinero ingresado. Comprueba la recepción fuera del sistema antes de aprobar.</p>
  <QrAdmin settings={data.qrSettings} onSave={onSaveQr} busy={busy} canManage={canManageQr}/>
  <div className="toolbar ev-search-row ev-payments-toolbar">
   <RecordListControls list={list} dateLabel="Fecha de declaración del pago" busy={busy} sections={[statusSection]} total={view.total} noun={['pago','pagos']}/>
   <span className="muted">{statusSection.options.find(o=>o.value===filter)?.label} · {view.total} declaración(es)</span></div>
  <div className="record-list">{view.items.map(p=>{
   const order=data.orders.find(o=>o.id===p.order_id);
   const res=data.reservations.find(r=>r.id===p.reservation_id);
   const customer=data.customers.find(c=>c.id===(order?.customer_id||res?.customer_id));
   return <article className="record" key={p.id}>
    <header className="record-head"><div><h3>{customer?.name||'Cliente'} · {formatBs(centsFromBs(p.amount_bs))}</h3>
      <small>{order?'Pedido':'Compromiso anterior'} · {displayDate(p.created_at)} · {p.origin==='client'?'Aviso del cliente':'Registrado por administración'} · {paymentMethodLabel(p)}</small></div>
      <span className={'pay-state pay-'+p.status}>{paymentStatusLabels[p.status]||p.status}</span></header>
    <p className="small-note">{p.note||'Sin observación inicial'}</p>
    {p.receipt_path&&<button type="button" className="button button-outline" onClick={async()=>{
      try{const url=await getPrivateReceiptUrl(p.receipt_path);window.open(url,'_blank','noopener,noreferrer');}
      catch{setNotes(v=>({...v,[p.id]:'No se pudo abrir el comprobante privado.'}));}
    }}>Ver comprobante privado</button>}
    {canReview&&['pending','observed'].includes(p.status)&&<div className="payment-review-actions">
      <Field title="Observación (visible al cliente si tiene enlace)">
       <input value={notes[p.id]??''} maxLength={1000} placeholder="Detalle de revisión…"
        onChange={e=>setNotes(prev=>({...prev,[p.id]:e.target.value}))}/></Field>
      <div className="form-actions">
       <button className="button button-primary" type="button" disabled={busy}
        onClick={()=>decide(p,customer,'approve')}>✓ Aprobar solo si fue recibido</button>
       <button className="button button-outline" type="button" disabled={busy}
        onClick={()=>decide(p,customer,'observe')}>En observación</button>
       <button className="button button-outline" type="button" disabled={busy}
        onClick={()=>decide(p,customer,'reject')}>Rechazar</button>
      </div>
    </div>}
    {data.paymentReviews.filter(v=>v.report_id===p.id).map(v=><small className="small-note" key={v.id}>
      {displayDate(v.created_at)} · {paymentReviewLabels[v.action]||v.action}{v.note?' · '+v.note:''}</small>)}
   </article>;
  })}</div>
  {!view.total&&<Empty title="Sin declaraciones coincidentes" detail="Cambia el estado o las fechas para consultar otros registros."/>}
  <ListPager view={view} onPage={list.setPage} label="Páginas de pagos" busy={busy}/>
 </>;
}

export {PaymentReview};
