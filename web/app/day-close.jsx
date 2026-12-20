'use client';
// Cierre del día de feria (19-12-2026, maqueta aprobada «Corte y socios» y ajuste del mismo día): después del conteo se
// anota el dinero cobrado (total y, de eso, QR y lo de otras tallas). Solo las tallas de Evalia cuentan para Evalia; lo
// de otras tallas se sugiere a precio de lista y se puede cambiar. Uno por día de feria; si se anota al día siguiente se
// elige el día de la feria. Corregir un cierre guardado es solo del propietario. El propietario ve además lo vendido a
// precio de lista y la diferencia.
import {useCallback,useEffect,useRef,useState} from 'react';
import {loadDayClose,saveDayClose} from '../lib/api.js';
import {fairReference,boliviaDayOf,dayLabel,fairDateChoices,financeError,parseMoney} from '../lib/finance-period.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {money} from './finance-parts.jsx';
import {Notice,displayDate,uuid} from './ui-common.jsx';

const plural=(n,one,many)=>n+' '+(n===1?one:many);
const bsText=cents=>String(Number(cents)/100);
const sizesList=sizes=>(sizes??[]).map(s=>'talla '+s.size+' ('+s.units+')').join(', ');

export default function DayClose({onCount}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
 const reload=useCallback(async()=>{
  setLoading(true);
  try{setData(await loadDayClose());setError('');}
  catch(e){setError(financeError(e,'No se pudo consultar el cierre del día.'));}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{reload();},[reload]);
 if(!data)return error?<Notice type="error">{error} <button type="button" className="button button-outline" onClick={reload}>Reintentar</button></Notice>
  :loading?<div className="ev-skeleton-list" role="status" aria-label="Cargando el cierre del día"><span/><span/><span/></div>:null;
 return <DayCloseForm key={(data.last?.fair_date??'')+':'+(data.last?.corrected_at??data.last?.recorded_at??'')} data={data} message={message} setMessage={setMessage} onCount={onCount}
  onSaved={async text=>{setMessage(text);await reload();}}/>;
}

function DayCloseForm({data,message,setMessage,onCount,onSaved}){
 const {ask}=useConfirmation();
 const owner=Boolean(data.is_owner),last=data.last,pending=data.pending??{units:0,list_cents:0,models:[]};
 const others=data.others??{units:0,list_cents:0,sizes:[]},owned=(data.owned_sizes??[]).join(', ')||'—';
 const suggested=Number(others.list_cents)>0?bsText(others.list_cents):'';
 const choices=fairDateChoices(data.today,data.min_date);
 // El propietario puede corregir el último cierre guardado (mismo día de feria, mismas ventas; cambia el dinero).
 const correctable=owner&&last?[[last.fair_date,'Corregir '+dayLabel(last.fair_date,{weekday:true})]]:[];
 const options=[...choices,...correctable.filter(([day])=>!choices.some(([d])=>d===day))];
 const [fairDate,setFairDate]=useState(options[0]?.[0]??null);
 const correcting=Boolean(last&&fairDate===last.fair_date);
 const [total,setTotal]=useState(correcting?bsText(last.total_cents):''),[qr,setQr]=useState(correcting?bsText(last.qr_cents):'');
 const [other,setOther]=useState(correcting?(Number(last.others_cents)>0?bsText(last.others_cents):''):suggested);
 const [tried,setTried]=useState(false),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 const requestId=useRef(null);
 const totalCents=parseMoney(total),qrCents=parseMoney(qr===''?'0':qr);
 const otherCents=parseMoney(other===''?'0':other);
 const qrOk=qrCents!==null&&(totalCents===null||qrCents<=totalCents);
 const otherOk=otherCents!==null&&(totalCents===null||otherCents<=totalCents);
 const valid=fairDate&&totalCents!==null&&qrOk&&otherOk;
 const {units,otherUnits,list,otherList,totalUnits,totalList}=fairReference(data,correcting);
 // El campo de otras tallas aparece si hubo ventas de otras tallas o si ya tiene un monto.
 const showOther=otherUnits>0||other!=='';
 const evalia=totalCents!==null&&otherOk?Number(totalCents)-Number(otherCents):null;
 const diff=evalia===null?null:evalia-list;
 const change=fn=>value=>{requestId.current=null;setFormError('');setMessage('');fn(value);};
 function pick(day){
  change(setFairDate)(day);
  if(last&&day===last.fair_date){setTotal(bsText(last.total_cents));setQr(bsText(last.qr_cents));setOther(Number(last.others_cents)>0?bsText(last.others_cents):'');}
  else if(correcting){setTotal('');setQr('');setOther(suggested);}
 }
 async function save(e){
  e.preventDefault();setTried(true);setFormError('');
  if(!valid){setFormError('Revisa los datos marcados.');return;}
  const cash=totalCents-qrCents;
  if(!await ask({severity:correcting?'warning':'info',title:(correcting?'Corregir':'Guardar')+' el cierre de la feria del '+dayLabel(fairDate,{weekday:true}),
   message:correcting?'Se reemplaza el dinero anotado para ese día. Las prendas vendidas no cambian.':'Después solo el propietario puede corregirlo.',
   facts:[{label:'Prendas de todas las tallas',value:String(totalUnits)},{label:'Total cobrado',value:money(totalCents)},{label:'Efectivo',value:money(cash)},{label:'QR',value:money(qrCents)},
    ...(Number(otherCents)>0?[{label:'De otras tallas',value:money(otherCents)},{label:'Para Evalia',value:money(evalia)}]:[])],
   confirmLabel:correcting?'Corregir cierre':'Guardar cierre'}))return;
  if(!requestId.current)requestId.current=uuid();
  setBusy(true);
  try{
   const result=await saveDayClose({fairDate,totalCents:Number(totalCents),qrCents:Number(qrCents),othersCents:Number(otherCents),requestId:requestId.current});
   requestId.current=null;
   await onSaved(result.replayed?'Ese cierre ya estaba guardado.':result.corrected?'Cierre del '+dayLabel(fairDate)+' corregido.'
    :'Cierre del día guardado para la feria del '+dayLabel(fairDate,{weekday:true})+': '+plural(Number(result.units),'prenda de Evalia','prendas de Evalia')+' · total de todas las tallas '+money(totalCents)+'.');
  }catch(err){setFormError(financeError(err,'No se pudo guardar el cierre del día.'));}
  finally{setBusy(false);}
 }
 const todayDone=last?.fair_date===data.today;
 return <div className="ev-fin-stack">
  {message&&<Notice onClose={()=>setMessage('')}>{message}</Notice>}
  <div className={owner?'ev-fin-sheet-grid':'ev-fin-stack ev-day-narrow'}>
   <form className="surface pad ev-fin-card ev-fin-form" onSubmit={save} noValidate aria-labelledby="ev-day-title">
    <h2 id="ev-day-title" className="ev-fin-title">Dinero cobrado en la feria</h2>
    {!options.length?<p className="ev-fin-explain">{todayDone?'El cierre de hoy ya está guardado'+(last?' ('+money(last.total_cents)+')':'')+'. Si hay que corregirlo, avisa al propietario.':'No hay un día de feria disponible para cerrar.'}</p>:<>
     <fieldset className="ev-fin-fieldset"><legend className="field-label">¿De qué feria es?</legend>
      <div className="ev-fin-chips" role="group">{options.map(([day,label])=><button key={day} type="button" className={'pill'+(fairDate===day?' active':'')} aria-pressed={fairDate===day} disabled={busy} onClick={()=>pick(day)}>{label}</button>)}</div>
      <p className="small-note">Elige la fecha de la feria. Un nuevo cierre incluye todo el conteo pendiente desde el cierre anterior, aunque abarque varios días.</p>
     </fieldset>
     <div className="field"><span className="field-label">1. Conteo</span>
      {correcting?<p className="ev-fin-explain">Ese cierre tiene <b>{plural(units,'prenda vendida','prendas vendidas')}</b> de las tallas de Evalia{otherUnits>0?' y '+plural(otherUnits,'prenda','prendas')+' de otras tallas':''}. Al corregir solo cambia el dinero.</p>
       :units>0||otherUnits>0?<p className="ev-fin-explain">Incluye las ventas fuera del stock. Desde {displayDate(pending.since)}: <b>{plural(units,'prenda vendida','prendas vendidas')}</b> de las tallas de Evalia ({owned}){otherUnits>0?<> y <b>{plural(otherUnits,'prenda','prendas')}</b> de otras tallas ({sizesList(others.sizes)})</>:''}.</p>
       :<p className="ev-fin-explain is-warn">No hay ventas registradas desde el último cierre. Primero haz el «Conteo de feria».</p>}
      {!correcting&&onCount&&<button type="button" className="ev-section-link ev-fin-count-link" onClick={onCount}>{units>0?'Revisar conteo':'Ir al conteo'}</button>}
     </div>
     {owner&&totalUnits>0&&<section aria-label="Referencia de ventas físicas" className="ev-fin-stack">
      <h3>Venta física estimada</h3>
      <div className="ev-fin-lines">
       <div><span>Evalia · {owned} ({units})</span><b>{money(list)}</b></div>
       {otherUnits>0&&<div><span>Otras tallas ({otherUnits})</span><b>{money(otherList)}</b></div>}
       <div className="ev-fin-total"><span>Total · {plural(totalUnits,'prenda','prendas')}</span><b>{money(totalList)}</b></div>
      </div>
      <p className="small-note">El conteo usa el precio de lista e incluye las ventas fuera del stock por su importe registrado. Comprueba la recaudación real antes de guardar.</p>
     </section>}
     <div className="field"><span className="field-label">2. Dinero cobrado</span>
      <p className="small-note">Suma el efectivo y el QR de las ventas físicas de todas las tallas. Excluye los pagos de pedidos, incluso si se cobraron en la feria.</p>
      <div className="ev-fin-cut-grid">
       <label className="field"><span className="field-label">Total físico de todas las tallas (Bs)</span><input inputMode="decimal" value={total} placeholder="Ej. 1250" disabled={busy} aria-invalid={tried&&totalCents===null?true:undefined} onChange={e=>change(setTotal)(e.target.value)}/>
        {tried&&totalCents===null&&<small className="form-error">Escribe el total, con hasta 2 decimales.</small>}</label>
       <label className="field"><span className="field-label">De eso, por QR (Bs)</span><input inputMode="decimal" value={qr} placeholder="0" disabled={busy} aria-invalid={!qrOk&&(tried||qr!=='')?true:undefined} onChange={e=>change(setQr)(e.target.value)}/>
        {!qrOk&&(tried||qr!=='')&&<small className="form-error">El QR no puede ser mayor que el total.</small>}</label>
      </div>
      {showOther&&<label className="field"><span className="field-label">De eso, de otras tallas (Bs)</span><input inputMode="decimal" value={other} placeholder="0" disabled={busy} aria-invalid={!otherOk?true:undefined} onChange={e=>change(setOther)(e.target.value)}/>
       {!otherOk?<small className="form-error">No puede ser mayor que el total, con hasta 2 decimales.</small>
        :<small className="small-note">{!correcting&&Number(others.list_cents)>0?'Sugerido a precio de lista: '+money(others.list_cents)+'. Cámbialo si cobraste otro monto. ':''}No entra en las cuentas de Evalia.</small>}</label>}
      <p className="small-note" aria-live="polite">{totalCents!==null&&qrOk?'Efectivo '+money(totalCents-qrCents)+' · QR '+money(qrCents)+(evalia!==null&&Number(otherCents)>0?' · para Evalia '+money(evalia):''):'Total = efectivo + QR.'}</p>
     </div>
     {formError&&<p className="form-error" role="alert">{formError}</p>}
     <button type="submit" className="button button-primary" disabled={busy||!fairDate}>{busy?'Guardando…':correcting?'Corregir cierre del día':'Guardar cierre del día'}</button>
    </>}
    {last&&<p className="small-note">Último cierre: feria del {dayLabel(last.fair_date,{weekday:true})} · {plural(Number(last.units),'prenda','prendas')} de Evalia · total de todas las tallas {money(last.total_cents)}{Number(last.others_cents)>0?' (otras tallas '+money(last.others_cents)+')':''}{last.corrected_at?' · corregido el '+dayLabel(boliviaDayOf(last.corrected_at)):''}.</p>}
   </form>
   {owner&&<section className="surface pad ev-fin-card" aria-labelledby="ev-day-owner">
    <h2 id="ev-day-owner" className="ev-fin-title">Detalle de Evalia</h2>
    {!correcting&&pending.models.length>0&&<div className="table-scroll"><table className="ev-size-table ev-fin-table" aria-label="Ventas de feria desde el último cierre">
     <thead><tr><th scope="col">Modelo</th><th scope="col">Vendidas</th><th scope="col">Referencia</th><th scope="col">Corte</th></tr></thead>
     <tbody>{pending.models.map(m=><tr key={m.model_id}><th scope="row">{m.name} <small>T. {m.size}</small></th><td>{m.units}</td><td>{money(m.list_cents)}</td>
      <td>{m.cuts?.length?m.cuts.map(n=>'Corte '+n).join(', '):'—'}</td></tr>)}</tbody></table></div>}
    <div className="ev-fin-lines">
     <div><span>Venta física estimada de Evalia ({units})</span><b>{money(list)}</b></div>
     <div><span>Cobrado para Evalia</span><b>{money(evalia)}</b></div>
     <div className="ev-fin-total"><span>Diferencia</span><b className={diff!==null&&diff<0?'ev-fin-warn':''}>{diff===null?'—':(diff>0?'+ ':diff<0?'− ':'')+money(Math.abs(diff))}</b></div>
    </div>
    <p className="small-note">La diferencia es descuento, regateo o un error de conteo. El corte usa el precio de lista del conteo y el importe de las ventas adicionales; el <b>resultado del mes usa lo cobrado para Evalia</b> (total menos otras tallas).</p>
   </section>}
  </div>
 </div>;
}
