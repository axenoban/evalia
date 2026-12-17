'use client';
// Resumen → «Resumen del día» (cierre de caja). Solo lectura; se consulta al abrirlo y al cambiar de día.

import {useEffect,useState} from 'react';
import {loadDaySummary} from '../lib/api.js';
import {dayLabel,daySummaryHtml,daySummaryRows,daySummaryText} from '../lib/day-summary.js';
import {boliviaDay} from '../lib/record-date-filters.js';
import {UiIcon} from './brand.jsx';

export function DaySummary({version}){
 const today=boliviaDay(new Date());
 const [open,setOpen]=useState(false),[day,setDay]=useState(today),[state,setState]=useState({data:null,error:'',loading:false}),[hint,setHint]=useState('');
 useEffect(()=>{
  if(!open)return;
  let live=true;
  setState(s=>({...s,loading:true,error:''}));
  loadDaySummary(day===today?null:day)
   .then(data=>{if(live)setState({data,error:'',loading:false});})
   .catch(e=>{if(live)setState({data:null,error:e.message,loading:false});});
  return ()=>{live=false;};
 },[open,day,version,today]);
 const s=state.data,rows=daySummaryRows(s);
 async function copy(){
  try{await navigator.clipboard.writeText(daySummaryText(s));setHint('Resumen copiado para WhatsApp.');}
  catch{setHint('No se pudo copiar en este navegador.');}
 }
 function print(){
  const popup=window.open('','_blank','width=720,height=900');
  if(!popup){setHint('Habilita las ventanas emergentes para imprimir.');return;}
  popup.opener=null;popup.document.open();popup.document.write(daySummaryHtml(s));popup.document.close();popup.focus();popup.print();
 }
 return <details className="ev-day-summary surface" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary><span className="ev-prep-title"><span className="ev-head-icon" aria-hidden="true"><UiIcon name="receipt"/></span> Resumen del día</span><span className="muted">Cobros por medio de pago, ventas, entregas y llegadas</span><span aria-hidden="true" className="ev-prep-chevron">⌄</span></summary>
  {open&&<div className="ev-day-summary-body">
   <div className="ev-day-summary-tools">
    <label className="field"><span className="field-label">Día</span>
     <input type="date" value={day} max={today} onChange={e=>setDay(e.target.value||today)}/></label>
    <button type="button" className="button button-outline" disabled={!s} onClick={copy}>Copiar para WhatsApp</button>
    <button type="button" className="button button-outline" disabled={!s} onClick={print}>🖨 Imprimir</button>
   </div>
   {state.loading&&<p className="small-note" role="status">Calculando resumen…</p>}
   {state.error&&<p className="form-error" role="alert">{state.error}</p>}
   {s&&<><p className="ev-day-summary-date">{dayLabel(s.day)}</p>
    <dl className="ev-day-summary-grid">{rows.map(r=><div key={r.key} className={'ev-day-card ev-day-'+r.key}>
     <dt>{r.title}</dt><dd><strong>{r.value}</strong><small>{r.detail}</small>
      {r.list?.length>0&&<ul>{r.list.map(x=><li key={x}>{x}</li>)}</ul>}</dd></div>)}</dl>
    <p className="small-note">Los cobros registrados sin medio de pago aparecen como «Sin dato»; los comprobantes enviados por el cliente cuentan como QR. La venta física se estima con el precio de lista.</p></>}
   {hint&&<p className="small-note" role="status">{hint}</p>}
  </div>}
 </details>;
}
