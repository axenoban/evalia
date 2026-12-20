'use client';
// Cortes (19-12-2026, maqueta aprobada «Corte y socios» y ajuste del mismo día). Un corte por día de llegada de las
// tallas de Evalia; el primero es el stock que había al empezar. El SERVIDOR asigna cada venta a la llegada más antigua
// de su modelo y fija el costo de cada prenda el día que llegó (get_evalia_cuts). Ver exige «Ver costos y margen».
// Del propietario: cerrar un corte cuando decida (con fecha de fin), cambiar el inicio y elegir las tallas de Evalia
// (estos dos, hasta el primer cierre guardado). Lo que queda al cerrar pasa al corte siguiente abierto o espera la
// próxima llegada.
import {useCallback,useEffect,useRef,useState} from 'react';
import {saveProduction,closeCut,loadCuts,setCutsStart,setOwnedSizes} from '../lib/api.js';
import {parseMoney,CUT_READY_PERCENT,CUT_STATUS,boliviaDayOf,cutMargin,dayLabel,financeError,sortCuts} from '../lib/finance-period.js';
import {Kpis,MarginBar,MarginStatus,SoldProgress,money,pct,unitCost} from './finance-parts.jsx';
import {SheetDialog} from './sheet-dialog.jsx';
import {Empty,Notice,uuid} from './ui-common.jsx';

const cutTitle=c=>'Corte '+c.number+' · '+(c.kind==='initial'?'Stock inicial '+dayLabel(c.date):'Llegada '+dayLabel(c.date));
const sizesText=sizes=>(sizes??[]).join(', ')||'—';
const destination=cut=>cut.next_number?'al Corte '+cut.next_number:'a la espera de la próxima llegada';
const endOf=cut=>cut.end_date??boliviaDayOf(cut.closed_at);
const STATUS_CLASS={open:'is-open',ready:'is-ready',soldout:'is-ok',closed:'is-none'};
function StatusBadge({status}){
 return <span className={'ev-fin-badge '+(STATUS_CLASS[status]??'is-none')}>{status==='soldout'||status==='closed'?'✓ ':''}{CUT_STATUS[status]??status}</span>;
}
const ownModels=cut=>new Set(cut.models.filter(m=>!m.extra&&!m.from_number).map(m=>m.model_id)).size;
function cutHint(cut,canClose){
 if(cut.status==='closed')return 'Cerrado: cuenta hasta el '+dayLabel(endOf(cut));
 if(cut.status==='soldout')return 'Se agotó: quedó cerrado solo';
 if(cut.status==='ready')return canClose?'Llegó a '+CUT_READY_PERCENT+' %: puedes cerrarlo':'Llegó a '+CUT_READY_PERCENT+' % vendido';
 return canClose?'Puedes cerrarlo cuando decidas':'Abierto';
}

export default function FinanceCuts({onCosts}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [selected,setSelected]=useState(null),[sheet,setSheet]=useState(null);
 const reload=useCallback(async()=>{
  setLoading(true);
  try{setData(await loadCuts());setError('');}
  catch(e){setError(financeError(e,'No se pudieron consultar los cortes.'));}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{reload();},[reload]);
 const open=date=>{setSelected(date);setMessage('');window.scrollTo?.(0,0);};
 if(!data)return error?<Notice type="error">{error} <button type="button" className="button button-outline" onClick={reload}>Reintentar</button></Notice>
  :loading?<div className="ev-skeleton-list" role="status" aria-label="Cargando cortes"><span/><span/><span/></div>:null;
 const owner=Boolean(data.can_close),editable=owner&&!data.settings_lock;
 const done=async text=>{setSheet(null);setSelected(null);setMessage(text);await reload();};
 const sheets=<>
  {sheet==='sizes'&&<SizesSheet owned={data.owned_sizes??[]} all={data.all_sizes??[]} onClose={()=>setSheet(null)} onSaved={done}/>}
  {sheet==='start'&&<StartSheet startDate={data.start_date} today={data.today} minStart={data.min_start} onClose={()=>setSheet(null)} onSaved={done}/>}
 </>;
 const cuts=data.cuts??[];
 const cut=selected?cuts.find(c=>c.date===selected):null;
 if(cut)return <><CutDetail key={cut.date} cut={cut} cuts={cuts} canClose={owner} today={data.today} onStart={editable&&cut.kind==='initial'?()=>setSheet('start'):null}
  onBack={()=>open(null)} onSelect={open} onClosed={done}/>{sheets}</>;
 const list=sortCuts(cuts);
 const active=cuts.filter(c=>c.status!=='closed'&&c.status!=='soldout').length,ready=cuts.filter(c=>c.status==='ready').length;
 const gain=cuts.reduce((sum,c)=>sum+Number(c.gain_cents??0),0);
 const first=cuts.length===1&&cuts[0].kind==='initial'?cuts[0]:null;
 const waiting=data.waiting&&(Number(data.waiting.left)>0||Number(data.waiting.sold)>0)?data.waiting:null;
 return <div className="ev-fin-stack">
  {message&&<Notice onClose={()=>setMessage('')}>{message}</Notice>}
  {error&&<Notice type="error">{error} <button type="button" className="button button-outline" onClick={reload}>Reintentar</button></Notice>}
  <div className="ev-fin-toolbar"><p className="small-note">Cuenta solo las tallas de Evalia: <b>{sizesText(data.owned_sizes)}</b>. Las otras tallas no entran en cortes ni en el mes.</p>
   {editable&&<button type="button" className="button button-outline" aria-haspopup="dialog" onClick={()=>{setMessage('');setSheet('sizes');}}>Tallas de Evalia</button>}</div>
  {first&&<StartCard cut={first} startDate={data.start_date} missing={data.sizes_without_cost??[]} onCosts={onCosts} onStart={editable?()=>{setMessage('');setSheet('start');}:null}/>}
  {!first&&data.sizes_without_cost?.length>0&&<Notice type="error">Hay prendas sin costo: {data.sizes_without_cost.map(s=>'talla '+s.size+' ('+s.units+')').join(', ')}. Toman el costo de la primera ficha de su talla que se guarde.{onCosts&&<> <button type="button" className="button button-outline" onClick={onCosts}>Ir a Costos por talla</button></>}</Notice>}
  {Number(data.unassigned?.units)>0&&<Notice type="error">{data.unassigned.units} prendas vendidas no tenían stock en ningún corte (diferencia de conteo). Se cuentan en el mes con el costo de su talla, pero no en un corte.</Notice>}
  <Kpis label="Resumen de cortes" items={[['Abiertos',active],['Listos para cerrar',ready,'aviso desde '+CUT_READY_PERCENT+' % vendido'],['Ganancia bruta',money(gain),'a precio de venta']]}/>
  {waiting&&<WaitingCard waiting={waiting}/>}
  {list.length?<div className="ev-fin-cuts">{list.map(c=>{const margin=cutMargin(c.revenue_known_cents,c.cost_cents);
   return <button type="button" key={c.date} className="ev-fin-cut" onClick={()=>open(c.date)} aria-label={'Abrir '+cutTitle(c)}>
    <span className="ev-fin-cut-head"><span className="ev-fin-row-name"><b>{cutTitle(c)}</b><small>{ownModels(c)} {ownModels(c)===1?'modelo':'modelos'}{c.carried_in?' + '+c.carried_in+' prendas de cortes anteriores':''}</small></span><StatusBadge status={c.status}/></span>
    <span className="ev-fin-margin-line"><span>{c.sold} de {c.in} vendidas</span><b>{Math.floor(c.percent)} %</b></span>
    <SoldProgress percent={c.percent} sold={c.sold} total={c.in}/>
    <dl className="ev-fin-nums"><div><dt>Ventas</dt><dd>{money(c.revenue_cents)}</dd></div><div><dt>Costo</dt><dd>{money(c.cost_cents)}</dd></div><div><dt>Ganancia</dt><dd>{money(c.gain_cents)}</dd></div></dl>
    <span className="ev-fin-margin-line"><MarginStatus margin={margin} empty="Sin ventas"/><small>{cutHint(c,owner)}</small></span>
    {c.unknown_units>0&&<small className="ev-fin-warn">{c.unknown_units} vendidas sin costo: no entran en la ganancia</small>}
   </button>;})}</div>:<Empty title="Sin cortes" detail="El primer corte empieza con el stock del día de inicio."/>}
  <p className="ev-fin-explain"><b>Cómo se asignan las ventas:</b> cada venta (pedido confirmado o venta del conteo) sale de la llegada más antigua de ese modelo que todavía tenga prendas. Un pedido confirmado ya cuenta como vendido aunque el cliente lo recoja después. El costo de cada prenda queda fijo el día que llegó: si después cambia la tela o la ficha, los cortes anteriores no cambian.</p>
  {sheets}
 </div>;
}

function StartCard({cut,startDate,missing,onCosts,onStart}){
 const valued=cut.models.filter(m=>m.dozen_cost_cents!==null&&m.dozen_cost_cents!==undefined);
 const value=valued.reduce((sum,m)=>sum+Math.round(Number(m.in)*Number(m.dozen_cost_cents)/12),0);
 const noCost=cut.models.filter(m=>m.dozen_cost_cents===null||m.dozen_cost_cents===undefined).reduce((sum,m)=>sum+Number(m.in),0);
 return <section className="surface pad ev-fin-card" aria-labelledby="ev-cut-start">
  <div className="ev-fin-card-head"><h2 id="ev-cut-start">Empezar</h2><small>El primer corte empezó el {dayLabel(startDate,{weekday:true})} con el stock de ese día</small></div>
  <ol className="ev-fin-steps">
   <li className={missing.length?'':'is-done'}><span className="ev-fin-step-num" aria-hidden="true">{missing.length?'1':'✓'}</span><div><b>Costos listos</b>
    {missing.length?<><span>Sin ficha de costo: {missing.map(s=>'talla '+s.size+' ('+s.units+' prendas)').join(', ')}. Se puede seguir: esas prendas toman el costo de la primera ficha de su talla que se guarde.</span>{onCosts&&<button type="button" className="ev-section-link" onClick={onCosts}>Ir a Costos por talla</button>}</>
     :<span>Las tallas de Evalia con stock tienen ficha: el costo de cada prenda quedó fijo.</span>}</div></li>
   <li className="is-done"><span className="ev-fin-step-num" aria-hidden="true">✓</span><div><b>Corte 1 · Stock inicial abierto</b>
    <span>{cut.in} prendas · {money(value)} al costo{noCost?' + '+noCost+' sin costo':''}. Es dinero invertido en prendas: no es ganancia ni gasto; se vuelve costo a medida que se vende.</span>
    {onStart&&<button type="button" className="ev-section-link ev-fin-link" aria-haspopup="dialog" onClick={onStart}>Cambiar inicio</button>}</div></li>
   <li><span className="ev-fin-step-num" aria-hidden="true">3</span><div><b>Al final de cada feria: cierre del día</b>
    <span>En Productos → «Cierre del día»: después del conteo, el dinero cobrado (efectivo y QR) y, de eso, lo de otras tallas. Si no alcanza el tiempo, se anota al día siguiente con la fecha de la feria.</span></div></li>
   <li><span className="ev-fin-step-num" aria-hidden="true">4</span><div><b>Desde ahora</b>
    <span>Cada «Cargar llegada» de tallas de Evalia abre un corte nuevo (varias cargas del mismo día van al mismo corte). El propietario cierra cada corte cuando decide. Los gastos del negocio se anotan en Gastos; tela, costura e insumos no, porque ya están en el costo de cada prenda.</span></div></li>
  </ol>
 </section>;
}

function WaitingCard({waiting}){
 const models=waiting.models??[];
 return <section className="surface pad ev-fin-card" aria-labelledby="ev-cut-wait">
  <div className="ev-fin-card-head"><h2 id="ev-cut-wait">En espera de la próxima llegada</h2><span className="ev-fin-badge is-ready">{waiting.left} prendas</span></div>
  <p className="ev-fin-explain">Quedaron de cortes cerrados sin un corte siguiente abierto. Valen {money(waiting.left_cost_cents)} al costo y pasan, con ese costo, al corte de la próxima llegada.
   {Number(waiting.sold)>0?' Mientras esperan se vendieron '+waiting.sold+' ('+money(waiting.revenue_cents)+'): también se cuentan en ese corte.':''}</p>
  {models.length>0&&<details className="ev-fin-history"><summary>Ver modelos</summary>
   <div className="table-scroll"><table className="ev-size-table ev-fin-table"><thead><tr><th scope="col">Modelo</th><th scope="col">Del corte</th><th scope="col">Vendidas</th><th scope="col">Quedan</th></tr></thead>
    <tbody>{models.map(m=><tr key={m.model_id+':'+(m.from_number??'')}><th scope="row">{m.name} · {m.size}</th><td>{m.from_number?'Corte '+m.from_number:'—'}</td><td>{m.sold}</td><td>{m.left}</td></tr>)}</tbody></table></div>
  </details>}
 </section>;
}

// La producción se declara después de terminar las cargas del día. Nunca aumenta el catálogo.
function RealProduction({cut,today,onSaved}){
 const [form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const request=useRef(null);
 const sizes=[...new Set(cut.models.filter(m=>!m.extra&&!m.from_number).map(m=>m.size))];
 const open=(op,size,b,other={})=>{
  const models=cut.models.filter(m=>!m.extra&&!m.from_number&&m.size===size);
  const tracked=models.reduce((sum,m)=>sum+Number(m.in),0);
  request.current=uuid();setError('');
  setForm({op,size,b,tracked,made:String(tracked),published:String(tracked),price:'',qty:'',amount:'',sold_day:today,reason:'',...other});
 };
 function field(key,label,type='number'){
  return <label className="field"><span className="field-label">{label}</span><input type={type==='date'?'date':'text'} inputMode={type==='number'?'numeric':type==='money'?'decimal':undefined} min={type==='date'?cut.date:undefined} max={type==='date'?today:undefined} disabled={busy} value={form[key]} onChange={e=>{request.current=uuid();setError('');setForm({...form,[key]:e.target.value});}}/></label>;
 }
 async function save(e){
  e.preventDefault();if(busy)return;
  const {op,size,tracked,b}=form,entry={op,size,day:cut.date};
  if(op==='batch'){
   const price=parseMoney(form.price,{allowZero:false});
   if(!/^\d+$/.test(form.made)||!/^\d+$/.test(form.published)||Number(form.made)<tracked||Number(form.published)>tracked||!price)return setError('Revisa las cantidades enteras y el precio por docena.');
   Object.assign(entry,{made:Number(form.made),published:Number(form.published),price_cents:Number(price)});
  }else if(op==='sale'){
   const amount=parseMoney(form.amount,{allowZero:false});
   if(!amount||!/^\d+$/.test(form.qty)||Number(form.qty)<1||Number(form.qty)>b.made-b.tracked-b.sold||!form.sold_day)return setError('Revisa la fecha, las prendas disponibles y el importe total.');
   Object.assign(entry,{qty:Number(form.qty),sold_day:form.sold_day,amount_cents:Number(amount)});
  }else{
   if(!form.reason.trim())return setError('Escribe el motivo.');
   Object.assign(entry,{sale:form.sale,reason:form.reason.trim()});
  }
  setBusy(true);
  try{await saveProduction(entry,request.current);setForm(null);await onSaved('Corte actualizado. El stock publicado no cambió.');}
  catch(err){setError(financeError(err,'No se pudo guardar. Revisa el corte.'));}finally{setBusy(false);}
 }
 return <section className="surface pad ev-fin-card">
 <h2>Producción real y margen de seguridad</h2>
 <p className="small-note">Por talla, sin incluir prendas trasladadas de cortes anteriores. Declara el total cuando hayas terminado de cargar la llegada.</p>
 {sizes.map(size=>{
  const b=cut.production?.find(x=>x.size_label===size);
  if(!b)return <button key={size} type="button" className="button button-outline" onClick={()=>open('batch',size)}>Registrar producción · {size}</button>;
  const left=b.made-b.tracked-b.sold;
  return <div key={size} className="ev-fin-stack">
   <h3>Talla {size} · {b.made} fabricadas</h3>
   <Kpis label="Producción" items={[[ 'Publicadas al inicio',b.published,'Margen inicial · '+(b.made-b.published)],['Costo total',money(Math.round(b.made*b.cost_cents/12)),'Ficha de la talla'],['Venta potencial',money(Math.round(b.made*b.price_cents/12)),money(b.price_cents)+' por docena']]}/>
   <p className="ev-fin-explain">{b.tracked} ya contabilizadas en el sistema · {b.sold} vendidas fuera del stock · {Math.max(0,left)} disponibles fuera del stock.</p>
   {left<0&&<Notice type="error">Hay más prendas registradas que fabricadas. Revisa las últimas cargas de stock.</Notice>}
   {left>0&&<button type="button" className="button button-primary" onClick={()=>open('sale',size,b)}>Registrar venta fuera del stock</button>}
   {b.sales.length>0&&<ul className="ev-fin-exp-list">{b.sales.map(x=><li key={x.id}><span>{dayLabel(x.day)} · {x.qty} prendas {x.voided?'· anulada':''}</span><b>{money(x.amount)}</b>{!x.voided&&<button type="button" className="ev-section-link" onClick={()=>open('void',size,b,{sale:x.id,detail:dayLabel(x.day)+' · '+money(x.amount)})}>Anular</button>}</li>)}</ul>}
  </div>;
 })}
 {form&&<SheetDialog open title={form.op==='batch'?'Producción real':form.op==='sale'?'Venta fuera del stock':'Anular venta adicional'} subtitle={cutTitle(cut)+' · '+form.size} icon="receipt" onClose={()=>setForm(null)} busy={busy} dirty onSubmit={save}
 footer={<><button type="button" className="button button-outline" disabled={busy} onClick={()=>setForm(null)}>Cancelar</button><button type="submit" disabled={busy} className="button button-primary">{busy?'Guardando…':form.op==='void'?'Anular':'Guardar'}</button></>}>
 <div className="ev-fin-form">
 {form.op==='batch'?<>
 <p>El corte ya cuenta {form.tracked} prendas de esta talla. Inclúyelas en el total. Solo se admite una declaración por talla y corte.</p>
 {field('made','Total fabricado')}{field('published','Publicadas inicialmente')}{field('price','Precio por docena (Bs)','money')}
 <p className="small-note">Margen inicial · {Math.max(0,Number(form.made)-Number(form.published))||0}. Fuera del stock por registrar · {Math.max(0,Number(form.made)-form.tracked)||0}.</p>
 </>:form.op==='sale'?<>
 <p>Máximo {form.b.made-form.b.tracked-form.b.sold} prendas. No repitas ventas del conteo ni pedidos. Incluye este efectivo o QR en el cierre del día.</p>
 {field('sold_day','Fecha de venta','date')}{field('qty','Prendas vendidas')}{field('amount','Precio total de la venta (Bs)','money')}
 </>:<><p>{form.detail} · Solo se puede anular antes del cierre del día.</p>{field('reason','Motivo','text')}</>}
 {error&&<p className="form-error" role="alert">{error}</p>}
 </div></SheetDialog>}
 </section>;
}

function CutDetail({cut,cuts,canClose,today,onStart,onBack,onSelect,onClosed}){
 const [closing,setClosing]=useState(false);
 const margin=cutMargin(cut.revenue_known_cents,cut.cost_cents);
 const byNumber=[...cuts].sort((a,b)=>a.number-b.number);
 const closable=cut.closable&&canClose;
 return <div className="ev-fin-stack">
  <button type="button" className="ev-section-link ev-fin-back" onClick={onBack}><span aria-hidden="true">←</span> Cortes</button>
  <header className="ev-fin-sheet-head">
   <div><h2 className="ev-fin-title">{cutTitle(cut)}</h2>
    <p className="description"><StatusBadge status={cut.status}/> {cut.closed_at?'Cuenta hasta el '+dayLabel(endOf(cut),{year:true})+'.':'Empezó el '+dayLabel(cut.date,{year:true})+'. Costo fijado con las fichas del día de llegada.'}</p>
    {onStart&&<button type="button" className="ev-section-link ev-fin-link" aria-haspopup="dialog" onClick={onStart}>Cambiar inicio</button>}</div>
   {byNumber.length>1&&<div className="ev-fin-chips" role="group" aria-label="Elegir corte">{byNumber.map(x=><button type="button" key={x.date} className={'pill'+(x.date===cut.date?' active':'')} aria-pressed={x.date===cut.date} onClick={()=>onSelect(x.date)}>Corte {x.number}</button>)}</div>}
  </header>
  {canClose&&!cut.closed_at&&<RealProduction cut={cut} today={today} onSaved={onClosed}/>}
  <Kpis label={'Resumen del corte '+cut.number} items={[['Llegaron',cut.in,cut.carried_in?cut.carried_in+' de cortes anteriores':null],['Vendidas',cut.sold,Math.floor(cut.percent)+' %'],['Quedan',cut.left,cut.passed?cut.passed+' pasaron al corte siguiente':null]]}/>
  <div className="ev-fin-sheet-grid">
   <section className="surface pad ev-fin-card" aria-labelledby="ev-cut-models">
    <div className="ev-fin-card-head"><h2 id="ev-cut-models">Por modelo</h2><small>Vendidas = pedidos + conteo + ventas adicionales</small></div>
    {cut.models.length?<div className="table-scroll"><table className="ev-size-table ev-fin-table"><thead><tr><th>Modelo</th><th>Llegaron</th><th>Vendidas</th><th>Quedan</th><th>Costo c/u</th><th>Ganancia</th></tr></thead>
     <tbody>{cut.models.map(m=>{const known=m.dozen_cost_cents!==null&&m.dozen_cost_cents!==undefined;
      return <tr key={m.model_id+':'+(m.from_number??'own')}><td>{m.name} · {m.size}{m.from_number&&<small className="ev-fin-from">del Corte {m.from_number}</small>}</td><td>{m.in}</td><td>{m.sold}</td>
       <td>{m.passed?'0 · '+m.passed+' pasaron':m.left}</td><td>{known?unitCost(m.dozen_cost_cents):<span className="ev-fin-badge is-low">Sin costo</span>}</td><td>{known?money(Number(m.revenue_known_cents)-Number(m.cost_cents)):'—'}</td></tr>;})}</tbody></table></div>
     :<p className="small-note">Este corte no tiene prendas.</p>}
   </section>
   <aside className="surface pad ev-fin-card ev-fin-result" aria-labelledby="ev-cut-result">
    <h2 id="ev-cut-result">Resultado del corte</h2>
    <div className="ev-fin-lines"><div><span>Ventas ({cut.sold} prendas)</span><b>{money(cut.revenue_cents)}</b></div><div><span>− Costo de lo vendido</span><b>− {money(cut.cost_cents)}</b></div></div>
    {cut.unknown_units>0&&<p className="ev-fin-explain is-warn">{cut.unknown_units} prendas vendidas sin costo ({money(Number(cut.revenue_cents)-Number(cut.revenue_known_cents))}): no entran en la ganancia hasta que su talla tenga ficha.</p>}
    <div className="ev-fin-big"><span>Ganancia bruta</span><b>{money(cut.gain_cents)}</b></div>
    <div className="ev-fin-row-margin"><span className="ev-fin-margin-line"><MarginStatus margin={margin} empty="Sin ventas"/><b>{pct(margin)}</b></span>{margin!==null&&<MarginBar margin={margin}/>}</div>
    <p className="small-note">Pedidos a su precio de venta; ferias a precio de lista. Los descuentos de feria y los gastos del negocio se restan en el resultado del mes.</p>
    <span className="ev-fin-margin-line"><span>{cut.sold} de {cut.in} vendidas</span><b>{Math.floor(cut.percent)} %</b></span>
    <SoldProgress percent={cut.percent} sold={cut.sold} total={cut.in}/>
    {cut.status==='closed'?<p className="ev-fin-ok">✓ Cerrado: cuenta hasta el {dayLabel(endOf(cut))}{cut.passed?'. '+cut.passed+' prendas pasaron al corte siguiente con su costo':''}.</p>
     :cut.status==='soldout'?<p className="ev-fin-ok">✓ Agotado: quedó cerrado solo.</p>
     :closable?<><button type="button" className="button button-primary" aria-haspopup="dialog" onClick={()=>setClosing(true)}>Cerrar corte {cut.number}</button>
      <p className="small-note">Quedan {cut.left} prendas ({money(cut.left_cost_cents)} al costo). Al cerrar pasan {destination(cut)} con su costo. No hace falta esperar a que recojan los pedidos.</p></>
     :<p className="small-note">{cut.status==='ready'?'Llegó a '+CUT_READY_PERCENT+' % vendido. ':''}Lo cierra el propietario cuando decida.</p>}
   </aside>
  </div>
  {closing&&<CloseSheet cut={cut} today={today} onClose={()=>setClosing(false)} onClosed={onClosed}/>}
 </div>;
}

function CloseSheet({cut,today,onClose,onClosed}){
 const [end,setEnd]=useState(today),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(null);
 const valid=Boolean(end)&&end>=cut.date&&end<=today,past=valid&&end<today;
 async function save(e){
  e?.preventDefault?.();setError('');
  if(!valid){setError('Elige un día del '+dayLabel(cut.date)+' a hoy.');return;}
  if(!requestId.current)requestId.current=uuid();
  setBusy(true);
  try{
   const result=await closeCut(cut.date,requestId.current,end);
   requestId.current=null;
   await onClosed(result.replayed?'El corte ya estaba cerrado.':'Corte '+cut.number+' cerrado: cuenta hasta el '+dayLabel(result.end_date)+'. '
    +(result.to_number?result.passed+' prendas pasaron al Corte '+result.to_number+' con su costo.':result.passed+' prendas esperan la próxima llegada con su costo.'));
  }catch(err){setError(financeError(err,'No se pudo cerrar el corte.'));}
  finally{setBusy(false);}
 }
 return <SheetDialog open onClose={onClose} title={'Cerrar corte '+cut.number} subtitle={cutTitle(cut)} icon="check" dirty={end!==today} busy={busy} onSubmit={save}
  footer={<><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy?'Cerrando…':'Cerrar corte '+cut.number}</button></>}>
  <div className="ev-fin-form">
   <dl className="ev-fin-nums"><div><dt>Vendidas</dt><dd>{cut.sold} de {cut.in}</dd></div><div><dt>Ganancia</dt><dd>{money(cut.gain_cents)}</dd></div><div><dt>Quedan hoy</dt><dd>{cut.left}</dd></div></dl>
   <label className="field"><span className="field-label">Último día del corte</span>
    <input type="date" value={end} min={cut.date} max={today} disabled={busy} aria-invalid={!valid?true:undefined} onChange={e=>{requestId.current=null;setError('');setEnd(e.target.value);}}/>
    <small className="small-note">Del {dayLabel(cut.date)} a hoy. Si eliges hoy, cierra en este momento.</small></label>
   <p className="ev-fin-explain" aria-live="polite">{past?'Las ventas hasta el '+dayLabel(end)+' quedan en este corte. Lo que quedaba ese día y lo vendido después pasa '+destination(cut)+', con su costo.'
    :'Quedan '+cut.left+' prendas ('+money(cut.left_cost_cents)+' al costo). Pasan '+destination(cut)+' con su costo, sin ganancia ni pérdida hasta que se vendan.'}</p>
   <p className="small-note">No hace falta esperar a que recojan los pedidos: un pedido confirmado ya cuenta como vendido. Al cerrar, el resultado de este corte queda fijo.</p>
   {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
 </SheetDialog>;
}

function StartSheet({startDate,today,minStart,onClose,onSaved}){
 const [day,setDay]=useState(startDate),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const valid=Boolean(day)&&day<=today&&(!minStart||day>=minStart);
 async function save(e){
  e?.preventDefault?.();setError('');
  if(!valid){setError('Elige un día del '+dayLabel(minStart)+' a hoy.');return;}
  if(day===startDate){onClose();return;}
  setBusy(true);
  try{await setCutsStart(day);await onSaved('Los cortes empiezan el '+dayLabel(day,{weekday:true})+'.');}
  catch(err){setError(financeError(err,'No se pudo cambiar el inicio de los cortes.'));}
  finally{setBusy(false);}
 }
 return <SheetDialog open onClose={onClose} title="Inicio de los cortes" subtitle={'Ahora: '+dayLabel(startDate,{weekday:true,year:true})} icon="calendar" dirty={day!==startDate} busy={busy} onSubmit={save}
  footer={<><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy?'Guardando…':'Guardar inicio'}</button></>}>
  <div className="ev-fin-form">
   <label className="field"><span className="field-label">El Corte 1 empieza el</span>
    <input type="date" value={day??''} min={minStart??undefined} max={today} disabled={busy} aria-invalid={!valid?true:undefined} onChange={e=>{setError('');setDay(e.target.value);}}/></label>
   <p className="ev-fin-explain">El Corte 1 toma el stock que había al empezar ese día, más lo que llegó y se vendió desde entonces. El primer mes también empieza ese día.</p>
   <p className="small-note">Se puede cambiar hasta el primer cierre guardado (del día, de un corte o del mes).</p>
   {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
 </SheetDialog>;
}

function SizesSheet({owned,all,onClose,onSaved}){
 const options=[...new Set([...all,...owned])];
 const [picked,setPicked]=useState(()=>new Set(owned)),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dirty=picked.size!==owned.length||owned.some(s=>!picked.has(s));
 const toggle=size=>{setError('');setPicked(prev=>{const next=new Set(prev);if(next.has(size))next.delete(size);else next.add(size);return next;});};
 async function save(e){
  e?.preventDefault?.();setError('');
  if(!picked.size){setError('Elige al menos una talla.');return;}
  if(!dirty){onClose();return;}
  setBusy(true);
  try{const result=await setOwnedSizes([...picked]);await onSaved('Tallas de Evalia: '+sizesText(result)+'.');}
  catch(err){setError(financeError(err,'No se pudieron guardar las tallas de Evalia.'));}
  finally{setBusy(false);}
 }
 return <SheetDialog open onClose={onClose} title="Tallas de Evalia" subtitle="Las que cuentan en cortes, cierre del día y mes" icon="size" dirty={dirty} busy={busy} onSubmit={save}
  footer={<><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy?'Guardando…':'Guardar tallas'}</button></>}>
  <div className="ev-fin-form">
   <fieldset className="ev-fin-fieldset"><legend className="field-label">Son de Evalia</legend>
    {options.map(size=><label key={size} className="ev-role-option"><input type="checkbox" checked={picked.has(size)} disabled={busy} onChange={()=>toggle(size)}/><span><b>Talla {size}</b></span></label>)}
   </fieldset>
   <p className="ev-fin-explain">Las otras tallas se siguen publicando y se lleva su stock, pero no entran en cortes, cierre del día ni mes. En un pedido con varias tallas cuenta solo la parte de Evalia y la misma proporción de lo cobrado. Costos por talla sigue con todas.</p>
   <p className="small-note">Se puede cambiar hasta el primer cierre guardado (del día, de un corte o del mes).</p>
   {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
 </SheetDialog>;
}
