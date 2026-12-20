'use client';
// Movimientos y liquidación. Los saldos se validan de nuevo en el servidor.






import {useCallback,useEffect,useRef,useState} from 'react';
import {recordSalary,closePeriod,listExpenses,loadPeriodResult,recordExpense,setPartnerNames,voidExpense} from '../lib/api.js';
import {PAYOUT_PERCENT_HIGH,addDays,boliviaDayOf,closePreview,dayLabel,financeError,parseMoney,salaryPreview,periodLabel,sharedSplit} from '../lib/finance-period.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {Kpis,money,pct} from './finance-parts.jsx';
import {SheetDialog} from './sheet-dialog.jsx';
import {Empty,Notice,uuid} from './ui-common.jsx';

const categories={operation:'Gasto operativo',production:'Compra o pago de producción',loan:'Cuota bancaria',home:'Alquiler de vivienda',store:'Alquiler de tienda',water:'Agua',power:'Luz',internet:'Internet'};
const defaults={home:'Alquiler vivienda',store:'Alquiler tienda',loan:'Cuota bancaria',water:'Agua',power:'Luz',internet:'Internet'};
const shareable=['home','water','power','internet'];
const productionWords=/\b(brillos?|telas?|costura|avíos|hilos?|insumos?|estampado|bordado)\b/i;
const SUGGESTIONS=['Tela','Costura','Brillos','Etiquetas','Insumos','Ayudante','Puesto de feria','Transporte','Bolsas para la feria','Publicidad','Luz','Agua','Internet','Alquiler','Reparación'];
const kindText=item=>[categories[item.category],item.billing_month&&defaults[item.category]?item.billing_month.slice(0,7):'',item.kind==='shared'?'Compartido · Evalia '+money(item.evalia_cents)+', cada socio '+money(item.partner_cents):''].filter(Boolean).join(' · ');

function Loading({label}){return <div className="ev-skeleton-list" role="status" aria-label={label}><span/><span/><span/></div>;}
function LoadError({error,onRetry}){return <Notice type="error">{error} <button type="button" className="button button-outline" onClick={onRetry}>Reintentar</button></Notice>;}

// ---------------------------------------------------------------- Gastos
export function FinanceExpenses({owner}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [form,setForm]=useState(null),[voiding,setVoiding]=useState(null);
 const reload=useCallback(async()=>{
  setLoading(true);
  try{setData(await listExpenses());setError('');}
  catch(e){setError(financeError(e,'No se pudieron consultar los gastos.'));}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{reload();},[reload]);
 if(!data)return error?<LoadError error={error} onRetry={reload}/>:loading?<Loading label="Cargando gastos"/>:null;
 const items=data.items??[],live=items.filter(i=>!i.voided);
 const evalia=live.reduce((s,i)=>s+Number(i.evalia_cents),0),shared=live.filter(i=>i.kind==='shared').reduce((s,i)=>s+Number(i.amount_cents),0);
 const each=live.reduce((s,i)=>s+Number(i.partner_cents),0);
 const total=category=>live.filter(i=>i.category===category).reduce((s,i)=>s+Number(i.amount_cents),0);
 async function done(text){setForm(null);setVoiding(null);setMessage(text);await reload();}
 return <div className="ev-fin-stack">
  <div className="ev-fin-toolbar"><p className="small-note">Periodo <b>{periodLabel(data.period.start,data.period.end)}</b>{data.period.closed?' · cerrado':''}.{owner?'':' Los totales del mes los ve el propietario.'}</p>
   {!data.period.closed&&<button type="button" className="button button-primary" aria-haspopup="dialog" onClick={()=>{setMessage('');setForm({});}}>＋ Registrar movimiento</button>}</div>
  {message&&<Notice onClose={()=>setMessage('')}>{message}</Notice>}
  {error&&<LoadError error={error} onRetry={reload}/>}
  {owner&&<Kpis label="Totales del periodo" items={[['Gastos de Evalia',money(evalia),'incluye su 50 % de compartidos'],['Compartidos',money(shared),'50 % Evalia · 25 % cada socio'],['Cada socio',money(each),'se descuenta de su pago']]}/>}
  {owner&&<Kpis label="Otras salidas" items={[[ 'Producción',money(total('production')),'ya incluida en la ficha por talla'],['Cuota bancaria',money(total('loan')),'reduce lo repartible'],['Salidas registradas',money(live.reduce((s,i)=>s+Number(i.amount_cents),0)),'incluye partes personales, sin anticipos']]}/>}
  <div className="ev-fin-sheet-grid">
   <section className="surface pad ev-fin-card" aria-labelledby="ev-exp-list">
    <h2 id="ev-exp-list">Del periodo</h2>
    {items.length?<ul className="ev-fin-exp-list">{items.map(item=><li key={item.id} className={item.voided?'is-void':''}>
     <span><b>{item.concept}</b><small>{dayLabel(item.spent_on)} · {kindText(item)}{item.classification_note&&" · Reclasificado"}{item.voided?' · anulado: '+item.void_reason:''}</small></span>
     <b>{money(item.amount_cents)}</b>
     {data.can_void&&!item.voided&&!data.period.closed&&<button type="button" className="ev-section-link" aria-haspopup="dialog" onClick={()=>{setMessage('');setVoiding(item);}}>Anular</button>}
    </li>)}</ul>:<Empty title="Sin movimientos" detail="Todavía no hay movimientos anotados en este periodo."/>}
   </section>
   <section className="surface pad ev-fin-card" aria-labelledby="ev-exp-rules">
    <h2 id="ev-exp-rules">Qué se anota aquí</h2>
    <ul className="ev-fin-rules">
     <li><b>De Evalia:</b> ayudante, puesto de feria, transporte, bolsas, publicidad, reparaciones.</li>
     <li><b>Compartido:</b> luz, agua, internet, alquiler. Evalia paga su 50 % y cada socio su 25 %; si Evalia pagó todo, el 25 % de cada socio se descuenta de su pago del mes.</li>
     <li><b>Producción</b> · Tela, brillo, costura e insumos salen de caja. No vuelven a restar de la ganancia. Revisa la ficha de costos por talla.</li><li><b>Banco</b> · Una cuota por mes de pago. Se separa del resultado operativo.</li>
    </ul>
   </section>
  </div>
  {form&&<ExpenseSheet period={data.period} today={data.today} onClose={()=>setForm(null)} onSaved={done}/>}
  {voiding&&<VoidSheet item={voiding} onClose={()=>setVoiding(null)} onSaved={done}/>}
 </div>;
}

function ExpenseSheet({period,today,onClose,onSaved}){
 const [draft,setDraft]=useState({category:'operation',billing:'',spent_on:today,concept:'',amount:'',kind:'evalia'}),[tried,setTried]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(null);
 const set=change=>{requestId.current=null;setError('');setDraft(d=>({...d,...change}));};
 const cents=parseMoney(draft.amount,{allowZero:false}),concept=draft.concept.trim();
 const minDate=period.open_start,dateOk=Boolean(draft.spent_on)&&draft.spent_on>=minDate&&draft.spent_on<=today;
 const split=cents===null?null:sharedSplit(cents);
 const suggested=productionWords.test(concept)?'production':/\b(banco|cuota bancaria|préstamo)\b/i.test(concept)?'loan':/vivienda/i.test(concept)?'home':/tienda/i.test(concept)?'store':/internet/i.test(concept)?'internet':/\bluz\b/i.test(concept)?'power':/\bagua\b/i.test(concept)?'water':null;
 const recurring=shareable.includes(draft.category)||draft.category==='store';
 const forced=['store','production','loan'].includes(draft.category);
 const misclassified=draft.category!=='production'&&productionWords.test(concept);
 function changeCategory(category){
  const preset=defaults[category]||'';
  set({category,kind:shareable.includes(category)?'shared':'evalia',concept:!concept||Object.values(defaults).includes(concept)?preset:concept,amount:category==='loan'?(draft.amount||'1700'):draft.category==='loan'&&draft.amount==='1700'?'':draft.amount});
 }
 const dirty=Boolean(concept||draft.amount);
 async function save(e){
  e?.preventDefault?.();
  setTried(true);setError('');
  if(misclassified){setError('Elige Compra o pago de producción para evitar duplicarlo.');return;}
  if(!concept||concept.length>80||cents===null||!dateOk){setError('Revisa los datos marcados.');return;}
  if(!requestId.current)requestId.current=uuid();
  setBusy(true);
  try{
   const result=await recordExpense({spent_on:draft.spent_on,concept,amount_cents:Number(cents),kind:draft.kind,category:draft.category,billing_month:recurring?(draft.billing||draft.spent_on.slice(0,7))+'-01':null},requestId.current);
   requestId.current=null;
   await onSaved(result.replayed?'Ese movimiento ya estaba guardado.':'Movimiento guardado: '+concept+' · '+money(cents)+'.');
  }catch(err){setError(financeError(err,'No se pudo guardar el movimiento.'));}
  finally{setBusy(false);}
 }
 return <SheetDialog open onClose={onClose} title="Registrar movimiento" subtitle={'Periodo '+periodLabel(period.start,period.end)} icon="receipt" dirty={dirty} busy={busy} onSubmit={save}
  footer={<><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy?'Guardando…':'Guardar movimiento'}</button></>}>
  <div className="ev-fin-form">
   <label className="field"><span className="field-label">Tipo de movimiento</span><select value={draft.category} disabled={busy} onChange={e=>changeCategory(e.target.value)}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   {recurring&&<label className="field"><span className="field-label">Mes del servicio · solo para identificar la factura</span><input type="month" disabled={busy} value={draft.billing||draft.spent_on.slice(0,7)} onChange={e=>set({billing:e.target.value})}/></label>}
   <label className="field"><span className="field-label">Fecha de pago</span><input type="date" value={draft.spent_on} min={minDate} max={today} disabled={busy} aria-invalid={tried&&!dateOk?true:undefined} onChange={e=>set({spent_on:e.target.value})}/>
    {tried&&!dateOk&&<small className="form-error">Desde el {dayLabel(minDate,{year:true})} hasta hoy.</small>}</label>
   <label className="field"><span className="field-label">Concepto</span><input value={draft.concept} list="ev-exp-suggestions" maxLength={80} placeholder="Ej. Luz de diciembre" disabled={busy} aria-invalid={tried&&!concept?true:undefined} onChange={e=>set({concept:e.target.value})}/>
    {tried&&!concept&&<small className="form-error">Escribe el concepto.</small>}</label>
   <datalist id="ev-exp-suggestions">{SUGGESTIONS.map(s=><option key={s} value={s}/>)}</datalist>
   {suggested&&suggested!==draft.category&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>changeCategory(suggested)}>Usar categoría · {categories[suggested]}</button>}
   {draft.category==='operation'&&<p className="small-note">Para vivienda, tienda, luz, agua, internet o banco elige su categoría arriba.</p>}
   <label className="field"><span className="field-label">Monto (Bs)</span><input inputMode="decimal" value={draft.amount} placeholder="Ej. 170" disabled={busy} aria-invalid={tried&&cents===null?true:undefined} onChange={e=>set({amount:e.target.value})}/>
    {tried&&cents===null&&<small className="form-error">Monto mayor que 0, con hasta 2 decimales.</small>}</label>
   {!forced&&<fieldset className="ev-fin-fieldset"><legend className="field-label">¿De quién es el gasto?</legend>
    {[['evalia','De Evalia','Solo del negocio. Resta completo de la utilidad.'],['shared','Compartido','50 % Evalia, 25 % cada socio.']].map(([kind,label,hint])=>
     <label key={kind} className="ev-role-option"><input type="radio" name="ev-exp-kind" checked={draft.kind===kind} disabled={busy} onChange={()=>set({kind})}/><span><b>{label}</b><small>{hint}</small></span></label>)}
   </fieldset>}
   <p className={'ev-fin-explain'+(split?'':' is-warn')} aria-live="polite">{draft.category==='production'?'Salida de caja sin duplicar el costo de las prendas.':draft.category==='loan'?'Una cuota por mes. Reserva el pago completo antes de repartir.':!split?'Escribe el monto.':draft.kind==='shared'?'Evalia '+money(split.evalia)+' · cada socio '+money(split.each)+' (se descuenta de su pago del mes)':'Resta '+money(cents)+' de la utilidad de Evalia.'}</p>
   {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
 </SheetDialog>;
}

function VoidSheet({item,onClose,onSaved}){
 const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(e){
  e?.preventDefault?.();
  const text=reason.trim();
  if(!text){setError('Escribe el motivo.');return;}
  setBusy(true);setError('');
  try{await voidExpense(item.id,text);await onSaved('Gasto anulado: '+item.concept+'.');}
  catch(err){setError(financeError(err,'No se pudo anular el gasto.'));}
  finally{setBusy(false);}
 }
 return <SheetDialog open onClose={onClose} title="Anular movimiento" subtitle={item.concept+' · '+money(item.amount_cents)} icon="close" dirty={Boolean(reason.trim())} busy={busy} onSubmit={save}
  footer={<><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary" disabled={busy}>{busy?'Anulando…':'Anular movimiento'}</button></>}>
  <div className="ev-fin-form">
   <p className="small-note">El movimiento queda en la lista como anulado y se excluye del cálculo. Solo se puede anular mientras el mes está abierto.</p>
   <label className="field"><span className="field-label">Motivo</span><input value={reason} maxLength={200} placeholder="Ej. Anotado dos veces" disabled={busy} onChange={e=>{setReason(e.target.value);setError('');}}/></label>
   {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
 </SheetDialog>;
}

// ---------------------------------------------------------------- Mes y socios
export function FinanceMonth({onExpenses}){
 const [start,setStart]=useState(null),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
 const reload=useCallback(async(periodStart=start)=>{
  setLoading(true);
  try{setData(await loadPeriodResult(periodStart));setError('');}
  catch(e){setError(financeError(e,'No se pudo consultar el resultado del mes.'));}
  finally{setLoading(false);}
 },[start]);
 useEffect(()=>{reload(start);},[reload,start]);
 if(!data)return error?<LoadError error={error} onRetry={()=>reload(start)}/>:loading?<Loading label="Cargando el resultado del mes"/>:null;
 const view=periodStart=>{setMessage('');setData(null);setStart(periodStart);window.scrollTo?.(0,0);};
 return <div className="ev-fin-stack">
  {message&&<Notice onClose={()=>setMessage('')}>{message}</Notice>}
  {error&&<LoadError error={error} onRetry={()=>reload(start)}/>}
  <MonthBody key={data.period.start+(data.closed?':c':':o')} data={data} onExpenses={onExpenses}
   onClosed={async text=>{setMessage(text);setStart(null);await reload(null);}} onNames={async text=>{setMessage(text);await reload(start);}}/>
  {data.history?.length>0&&<section className="surface pad ev-fin-card" aria-labelledby="ev-month-hist">
   <div className="ev-fin-card-head"><h2 id="ev-month-hist">Periodos cerrados</h2>{start&&<button type="button" className="ev-section-link" onClick={()=>view(null)}>Ver el periodo abierto</button>}</div>
   <ul className="ev-fin-exp-list">{data.history.map(h=><li key={h.start}>
    <span><b>{periodLabel(h.start,h.end)}</b><small>Resultado operativo {money(h.net_cents)} · socios {h.percent} % · pagado {money(h.paid_cents)}{Number(h.pending_cents)>0?' · pendiente '+money(h.pending_cents):''}</small></span>
    <button type="button" className="ev-section-link" aria-current={data.closed&&data.period.start===h.start?'page':undefined} onClick={()=>view(h.start)}>Ver</button></li>)}</ul>
  </section>}
 </div>;
}

function SalarySheet({item,start,onClose,onSaved}){
 const [draft,setDraft]=useState({amount:'',cash:'',reserve:'',reason:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const request=useRef(null);
 const amount=parseMoney(draft.amount,{allowZero:false}),cash=parseMoney(draft.cash),reserve=parseMoney(draft.reserve);
 const correct=item.id!=null;
 const max=BigInt(item.limit??0);
 const valid=correct?draft.reason.trim().length>0:amount!==null&&cash!==null&&reserve!==null&&amount<=max&&amount<=cash-reserve;
 function field(key,label){
  return <label className="field"><span className="field-label">{label}</span><input inputMode={key==='reason'?'text':'decimal'} maxLength={key==='reason'?200:16} disabled={busy} value={draft[key]} onChange={e=>{request.current=null;setError('');setDraft({...draft,[key]:e.target.value});}}/></label>;
 }
 async function save(e){
  e?.preventDefault?.();
  if(!valid||busy)return;
  request.current??=item.id??uuid();
  setBusy(true);
  try{
   await recordSalary(correct?{void_reason:draft.reason.trim()}:{start,partner:item.partner,amount_cents:Number(amount),cash_cents:Number(cash),reserve_cents:Number(reserve)},request.current);
   await onSaved(correct?'Anticipo anulado.':'Pago registrado y descontado del sueldo.');
  }catch(err){setError(financeError(err,'Revisa el pago.'));}finally{setBusy(false);}
 }
 return <SheetDialog open title={correct?'Anular anticipo':'Registrar pago de sueldo'} subtitle={item.name} icon="receipt" busy={busy} dirty={Object.values(draft).some(Boolean)} onClose={onClose} onSubmit={save}
 footer={<><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="button button-primary" disabled={!valid||busy}>{busy?'Guardando…':correct?'Anular anticipo':'Registrar pago'}</button></>}>
 <div className="ev-fin-form">{correct?<><p>Se anulará el registro de {money(item.amount_cents)}. No mueve dinero.</p>{field('reason','Motivo')}</>:<>
 <p>Saldo salarial máximo {money(max)}. Registra solo pagos reales. No se envía dinero.</p>
 {field('cash','Caja y bancos antes del pago (Bs)')}{field('reserve','Reservado para producción y obligaciones (Bs)')}{field('amount','Importe entregado (Bs)')}
 <p className="small-note">El pago debe caber en el saldo salarial y la caja libre. Si no hay reserva, escribe 0.</p>
 {amount!==null&&<p role="status">{valid?'Quedará de sueldo hasta '+money(max-amount):'Revisa el monto, la caja y la reserva.'}</p>}</>}
 {error&&<p className="form-error" role="alert">{error}</p>}</div></SheetDialog>;
}

function FairSummary({data}){
 const t=data.trade;
 if(!t)return null;
 const cost=Number(t.cost),sales=Number(t.sales),expenses=Number(data.expenses.evalia_cents),loan=Number(data.plan.loan_cents);
 const confirmed=Number(data.orders.revenue_cents)+Number(data.fair.cash_cents);
 const other=expenses+loan+Number(data.plan.loss_before_cents);
 return <section className="surface pad ev-fin-card">
  <h2>Ventas del periodo · pedidos y feria</h2>
  <p className="small-note">Por fecha de registro en Bolivia. Los pedidos cuentan al confirmarse, aunque falte cobrar. El conteo físico usa precio de lista y las ventas adicionales usan su importe registrado.</p>
  {t.days.map(d=><details key={d.d} className="ev-trade-day"><summary>{dayLabel(d.d)} · {d.units} prendas · {money(d.sales)}</summary>
   <div className="ev-fin-lines"><div><span>Pedidos</span><b>{money(d.orders)}</b></div><div><span>Venta física del conteo</span><b>{money(d.physical)}</b></div><div><span>Fuera del stock ({d.extras})</span><b>{money(d.extra)}</b></div></div></details>)}
  <div className="ev-fin-lines ev-fin-formula">
   <div className="ev-fin-total"><span>Total vendido estimado · {t.sold} prendas</span><b>{money(sales)}</b></div>
   <div><span>− Producción del periodo · {t.made} prendas</span><b>{t.missing?'Falta ficha':money(cost)}</b></div>
   {!t.missing&&<><div><span>Tras recuperar producción</span><b>{money(sales-cost)}</b></div>
   <div><span>− Gastos de Evalia</span><b>{money(expenses)}</b></div>
   <div><span>− Banco</span><b>{money(loan)}</b></div>
   {data.plan.loss_before_cents>0&&<div><span>− Pérdida previa</span><b>{money(data.plan.loss_before_cents)}</b></div>}
   <div className="ev-fin-total"><span>Saldo proyectado antes de socios</span><b>{money(sales-cost-other)}</b></div></>}
   <div><span>Por cobrar en pedidos</span><b>{money(data.orders.pending_cents)}</b></div>
   <div><span>Feria pendiente de cierre</span><b>{money(data.fair.open_list_cents)}</b></div>
   <div><span>Cobros confirmados</span><b>{money(confirmed)}</b></div>
   {!t.missing&&<div className="ev-fin-total"><span>Saldo con cobros confirmados tras cubrir producción y obligaciones</span><b>{money(confirmed-cost-other)}</b></div>}
  </div>
  <p className="small-note">El saldo proyectado supone cobrar todas las ventas. Incluye el costo de la producción del periodo, incluso lo que quede en stock. Los gastos y el banco se descuentan una vez en el mes. No sumes esta vista al resultado por cobros de abajo.</p>
  {!t.declared&&<p className="small-note">Hasta declarar producción en Cortes, se usan las entradas de inventario.</p>}
 </section>;
}

function MonthBody({data,onExpenses,onClosed,onNames}){
 const {ask}=useConfirmation();
 const plan=data.plan,closed=Boolean(data.closed),saved=data.close??null;
 const names=data.names??plan.partners.map(p=>p.name);
 const [cash,setCash]=useState(''),[reserve,setReserve]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [salary,setSalary]=useState(null);
 const requestId=useRef(null);
 const cashCents=closed?BigInt(saved?.cash_cents??0):parseMoney(cash),reserveCents=closed?BigInt(saved?.reserve_cents??0):parseMoney(reserve===''?'0':reserve);
 const inputsOk=cashCents!==null&&reserveCents!==null&&reserveCents<=cashCents;
 const due=plan.partners.map(p=>p.due_cents);
 const payout=inputsOk&&!closed?salaryPreview(plan,cashCents,reserveCents):null;
 const preview=payout?closePreview({keepCents:payout.keep,cashCents,reserveCents,goalCents:plan.reserve_goal_cents,paidCents:payout.total}):null;
 const net=Number(data.net_cents),revenue=Number(data.revenue_cents);
 const netMargin=revenue>0?Math.round(net*1000/revenue)/10:null;
 const ended=Boolean(data.period.ended),unknown=Number(data.unknown_units)>0;
 const closable=!closed&&ended&&!unknown&&inputsOk;
 const openFrom=addDays(data.period.end,1);
 const totalDue=due.reduce((s,v)=>s+Math.max(Number(v),0),0);
 async function close(){
  setError('');
  if(!closable||!payout)return;
  const facts=[{label:'Resultado operativo',value:money(data.net_cents)},{label:'Pago a socios',value:money(payout.total)+(payout.short>0n?' ahora · '+money(payout.short)+' de sueldo sin arrastre':'')},
   ...plan.partners.map((p,i)=>({label:names[i]??p.name,value:money(payout.paid[i])+(payout.carry[i]<0n?' · debe '+money(-payout.carry[i]):payout.carry[i]>0n?' · pendiente '+money(payout.carry[i]):'')})),
   {label:'Reserva después',value:money(preview.reserveAfter)},{label:'Próximo mes',value:preview.nextPercent+' % para socios'}];
  if(!await ask({severity:'warning',title:'Cerrar '+periodLabel(data.period.start,data.period.end),
   message:'Confirma que los importes coinciden con lo entregado. El resultado queda fijo y se registran los pagos. Si después se corrige un gasto o una venta, entra en el mes siguiente.',facts,confirmLabel:'Cerrar y registrar pagos'}))return;
  if(!requestId.current)requestId.current=uuid();
  setBusy(true);
  try{
   const result=await closePeriod({periodStart:data.period.start,cashCents:Number(cashCents),reserveCents:Number(reserveCents),requestId:requestId.current});
   requestId.current=null;
   await onClosed(result.replayed?'Ese periodo ya estaba cerrado.':'Periodo cerrado. Pagos registrados: '+money(result.paid_cents)+'.');
  }catch(e){setError(financeError(e,'No se pudo cerrar el periodo.'));}
  finally{setBusy(false);}
 }
 const fair=data.fair,orders=data.orders,ex=data.expenses;
 const sizes=Array.isArray(data.sizes)&&data.sizes.length?data.sizes.join(', '):null;
 return <>
  <div className="ev-fin-toolbar"><p className="small-note">Periodo <b>{periodLabel(data.period.start,data.period.end)}</b>{closed?' · cerrado el '+dayLabel(boliviaDayOf(data.closed_at),{year:true}):ended?' · terminó: ya se puede cerrar':' · se cierra desde el '+dayLabel(openFrom,{year:true})}.{sizes?' Cuenta solo las tallas de Evalia: '+sizes+'.':''}</p></div>
  <div className="ev-fin-sheet-grid">
   <div className="ev-fin-stack">
    <FairSummary data={data}/>
    <section className="surface pad ev-fin-card" aria-labelledby="ev-month-result">
     <h2 id="ev-month-result">Detalle por cobros y estimación de feria</h2>
     <div className="ev-fin-lines ev-fin-formula">
      <div><span>Pedidos cobrados ({orders.count})</span><b>{money(orders.revenue_cents)}</b></div>
      {Number(orders.pending_cents)>0&&<p className="small-note">Aún por cobrar: {money(orders.pending_cents)} de {orders.pending_orders} {orders.pending_orders===1?'pedido':'pedidos'}. Entran el mes en que se cobren.</p>}
      {Number(orders.mixed_orders)>0&&<p className="small-note">{orders.mixed_orders} {Number(orders.mixed_orders)===1?'pedido tiene':'pedidos tienen'} también otras tallas: cuenta solo la parte de Evalia y la misma proporción de lo cobrado.</p>}
      <div><span>Ferias cobradas para Evalia ({fair.closes} {fair.closes===1?'cierre del día':'cierres del día'})</span><b>{money(fair.cash_cents)}</b></div>
      {Number(fair.others_cents)>0&&<p className="small-note">Total cobrado {money(fair.total_cents)} − otras tallas {money(fair.others_cents)}.</p>}
      {Number(fair.units)>0&&<p className="small-note">{fair.units} prendas a precio de lista {money(fair.list_cents)} · diferencia {money(Number(fair.cash_cents)-Number(fair.list_cents))} (descuentos o conteo).</p>}
      {Number(fair.open_units)>0&&<><div><span>Ventas de feria sin cierre del día ({fair.open_units} prendas, a precio de lista)</span><b>{money(fair.open_list_cents)}</b></div>
       <p className="small-note">Falta anotar el dinero cobrado en «Cierre del día»; mientras tanto se cuentan a precio de lista.</p></>}
      <div className="ev-fin-total"><span>= {fair.open_units?'Ventas con estimación de feria':'Ventas cobradas'}</span><b>{money(data.revenue_cents)}</b></div>
      <div><span>− Costo de lo vendido y cobrado</span><b>− {money(data.cost_cents)}</b></div>
      <div className="ev-fin-total"><span>= Ganancia bruta</span><b>{money(data.gross_cents)}</b></div>
      <div><span>− Gastos de Evalia ({ex.count})</span><b>− {money(ex.evalia_cents)}</b></div>
      <p className="small-note">Incluye el 50 % de los compartidos ({money(ex.shared_cents)}). {onExpenses&&!closed&&<button type="button" className="ev-section-link" onClick={onExpenses}>Ver movimientos</button>}</p>
      <div className="ev-fin-total"><span>= Resultado operativo</span><b className={net<0?'ev-fin-warn':''}>{money(data.net_cents)}</b></div>
      <div><span>Margen operativo</span><b>{pct(netMargin)}</b></div>
      <div><span>Resultado con cobros confirmados</span><b>{money(plan.confirmed_cents)}</b></div>
      <div><span>− Cuota bancaria</span><b>− {money(plan.loan_cents)}</b></div>
      <div><span>− Pérdida anterior</span><b>− {money(plan.loss_before_cents)}</b></div>
      <div className="ev-fin-total"><span>Antes de sueldos con reposición protegida</span><b>{money(plan.before_salary_cents??(plan.confirmed_cents-plan.loan_cents-plan.loss_before_cents))}</b></div>
      <p className="small-note">Compras de producción {money(plan.production_cents)}. Ya se aplica el costo por talla. La cuota se descuenta completa para calcular el dinero repartible.</p>
     </div>
     {unknown&&<p className="ev-fin-explain is-warn">{data.unknown_units} prendas vendidas sin costo: carga la ficha de su talla en «Costos por talla». El mes no se puede cerrar mientras falte.</p>}
     {Number(orders.before_start_cents)>0&&<p className="small-note">Cobros de pedidos confirmados antes del inicio de los cortes: {money(orders.before_start_cents)}. No entran en este resultado.</p>}
    </section>
    <NamesCard names={names} disabled={closed} onSaved={onNames}/>
   </div>
   <div className="ev-fin-stack">
    <section className="surface pad ev-fin-card" aria-labelledby="ev-month-partners">
     <div className="ev-fin-card-head"><h2 id="ev-month-partners">Para los socios</h2><span className="ev-fin-badge is-open">{plan.percent} % del excedente</span></div>
     <p className="ev-fin-explain">Hasta {money(plan.salary_limit_cents)} por socio al mes, según cobros confirmados. Las utilidades se pagan solo al cierre sobre el excedente después de sueldos y reserva.</p>
     {plan.advances?.length>0&&<><h3>Historial de anticipos</h3><ul className="ev-fin-exp-list">{plan.advances.map(x=><li key={x.id}><span>{plan.partners[x.partner-1].name} · {dayLabel(boliviaDayOf(x.at))}{x.voided&&<small>Anulado · {x.reason}</small>}</span><b>{money(x.amount_cents)}</b>
     {!closed&&!x.voided&&<button type="button" className="ev-section-link" onClick={()=>setSalary({...x,name:names[x.partner-1]})}>Anular</button>}</li>)}</ul></>}
     {salary&&<SalarySheet item={salary} start={data.period.start} onClose={()=>setSalary(null)} onSaved={async msg=>{setSalary(null);setCash('');setReserve('');requestId.current=null;await onNames(msg);}}/>}

     <div className="ev-fin-pays">{plan.partners.map((p,i)=>{const pay=Number(p.salary_due_cents);
      return <div key={i} className="ev-fin-pay"><h3>{closed?p.name:names[i]??p.name}</h3>
       <div className="ev-fin-lines"><div><span>Sueldo según resultado</span><b>{money(p.salary_cents)}</b></div>
        <div><span>− Anticipos</span><b>− {money(p.advance_cents)}</b></div>
        <div><span>− 25 % de compartidos</span><b>− {money(p.shared_expenses_cents)}</b></div>
        {Number(p.carry_before_cents)!==0&&<div><span>{Number(p.carry_before_cents)>0?'+ Pendiente del mes anterior':'− Debía del mes anterior'}</span><b>{money(Math.abs(Number(p.carry_before_cents)))}</b></div>}</div>
       {!closed&&<><div className="ev-fin-big"><span>{pay>=0?'Saldo salarial máximo':'Saldo a favor de Evalia'}</span><b>{money(Math.abs(pay))}</b></div>
       {!ended&&<button type="button" className="button button-outline" disabled={busy||unknown||pay<=0} onClick={()=>setSalary({partner:i+1,name:names[i],limit:pay})}>{pay<=0?'Sin saldo salarial':'Registrar anticipo'}</button>}</>}
       <div className="ev-fin-lines"><div><span>{closed?'Utilidad asignada':'Utilidad estimada al cierre'}</span><b>{money(payout?.share??p.share_cents)}</b></div>
       {payout&&<div><span>Pago al cerrar con esta caja</span><b>{money(payout.paid[i])}</b></div>}
       {closed&&<div><span>Al cierre · sueldo / utilidad pagada</span><b>{money(p.paid_salary_cents)} / {money(p.paid_profit_cents)}</b></div>}</div>
       {closed&&p.paid_cents!==undefined&&<p className="small-note">Pagado {money(p.paid_cents)}{Number(p.carry_after_cents)>0?' · pendiente '+money(p.carry_after_cents):Number(p.carry_after_cents)<0?' · debe '+money(-Number(p.carry_after_cents)):''}</p>}
      </div>;})}</div>
     <div className="ev-fin-big"><span>{'Saldo del resultado tras reparto'}</span><b>{money(payout?.keep??plan.keep_cents)}</b></div>
    </section>
    <section className="surface pad ev-fin-card" aria-labelledby="ev-month-cash">
     <h2 id="ev-month-cash">¿Alcanza el dinero?</h2>
     {closed?<div className="ev-fin-lines"><div><span>Dinero disponible al cerrar</span><b>{money(saved?.cash_cents)}</b></div><div><span>Reserva guardada</span><b>{money(saved?.reserve_cents)}</b></div>
       <div><span>Pagado a socios</span><b>{money(saved?.paid_cents)}</b></div><div><span>Reserva después del cierre</span><b>{money(saved?.reserve_after_cents)}</b></div>
       <div><span>Mes siguiente</span><b>{saved?.next_percent} % para socios</b></div></div>
      :<>
       <div className="ev-fin-cut-grid">
        <label className="field"><span className="field-label">Dinero disponible hoy (caja + cuentas, Bs)</span><input inputMode="decimal" value={cash} placeholder="Ej. 5000" disabled={busy} aria-invalid={cash!==''&&cashCents===null?true:undefined} onChange={e=>{requestId.current=null;setError('');setCash(e.target.value);}}/></label>
        <label className="field"><span className="field-label">De eso, reserva de capital y obligaciones (Bs)</span><input inputMode="decimal" value={reserve} placeholder="0" disabled={busy} aria-invalid={reserve!==''&&(reserveCents===null||(cashCents!==null&&reserveCents>cashCents))?true:undefined} onChange={e=>{requestId.current=null;setError('');setReserve(e.target.value);}}/></label>
       </div>
       <p className={'ev-fin-explain'+(payout&&payout.short===0n?'':' is-warn')} aria-live="polite">{cash===''?'Escribe el dinero disponible para ver cuánto se puede pagar.':!inputsOk?'Revisa los montos: la reserva no puede ser mayor que lo disponible.':totalDue===0?'No hay pago a socios este periodo.'
        :payout.short>0n?'Hay '+money(payout.free)+' libres (disponible menos reserva). Se pagan '+money(payout.total)+' ahora y '+money(payout.short)+' de sueldo no se arrastran.'
        :'Alcanza: se pagan '+money(payout.total)+' y quedan '+money(payout.free-payout.total)+' libres además de la reserva.'}</p>
      </>}
     {Number(plan.reserve_goal_cents)>0&&<div className="ev-fin-row-margin">
      <span className="ev-fin-margin-line"><span>Reserva después del cierre: {money(closed?saved?.reserve_after_cents:preview?.reserveAfter??null)} de {money(plan.reserve_goal_cents)}</span><b>{closed?'':preview?Math.floor(preview.goalPercent)+' %':'—'}</b></span>
     </div>}
     <p className="small-note">Meta de reserva: 2 meses de gastos de Evalia. Cuando se cumple, el reparto sube a {PAYOUT_PERCENT_HIGH} % desde el mes siguiente.</p>
    </section>
    {!closed&&<div className="ev-fin-card">
     {error&&<p className="form-error" role="alert">{error}</p>}
     <button type="button" className="button button-primary" disabled={busy||!closable} onClick={close}>{busy?'Cerrando…':'Cerrar el periodo y registrar pagos'}</button>
     <p className="small-note">{!ended?'Se habilita desde el '+dayLabel(openFrom,{year:true})+', cuando termina el periodo.':unknown?'Primero carga las fichas que faltan.':!inputsOk?'Escribe el dinero disponible y la reserva.':'Al cerrar, el resultado queda fijo; lo que se corrija después entra en el mes siguiente.'}</p>
    </div>}
    <section className="surface pad ev-fin-card" aria-labelledby="ev-month-rules">
     <h2 id="ev-month-rules">Reglas</h2>
     <ul className="ev-fin-rules">
      <li>Cuenta solo las <b>tallas de Evalia</b>{sizes?' ('+sizes+')':''}; las otras tallas no entran en el resultado.</li>
      <li>Los anticipos se descuentan en el momento. El sueldo sin cubrir termina con el mes.</li>
      <li>Cuenta solo lo <b>cobrado</b>: un pedido entregado sin pagar entra el mes en que se cobra; la feria, con el cierre del día.</li>
      <li>Si el mes da <b>pérdida, no hay reparto</b>; la pérdida se descuenta antes del siguiente.</li>
      <li>Nunca se paga más que el <b>dinero disponible menos la reserva</b>. La reserva debe incluir la reposición de materiales.</li>
      <li>Cada socio paga su <b>25 % de los compartidos</b>; si los pagó Evalia, se descuenta de su parte (si no alcanza, queda debiendo).</li>
     </ul>
    </section>
   </div>
  </div>
 </>;
}

function NamesCard({names,disabled,onSaved}){
 const [draft,setDraft]=useState(names),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dirty=draft[0]!==names[0]||draft[1]!==names[1];
 async function save(e){
  e.preventDefault();setError('');
  const clean=draft.map(n=>n.trim());
  if(clean.some(n=>n.length<1||n.length>40)){setError('Cada nombre: de 1 a 40 letras.');return;}
  setBusy(true);
  try{await setPartnerNames(clean);await onSaved('Nombres de los socios guardados.');}
  catch(err){setError(financeError(err,'No se pudieron guardar los nombres.'));}
  finally{setBusy(false);}
 }
 return <details className="ev-fin-history">
  <summary>Nombres de los socios</summary>
  <form className="ev-fin-form" onSubmit={save} noValidate>
   <div className="ev-fin-cut-grid">{[0,1].map(i=><label key={i} className="field"><span className="field-label">Socio {i+1}</span><input value={draft[i]??''} maxLength={40} disabled={busy||disabled} onChange={e=>{setError('');setDraft(d=>d.map((n,k)=>k===i?e.target.value:n));}}/></label>)}</div>
   {error&&<p className="form-error" role="alert">{error}</p>}
   <button type="submit" className="button button-outline" disabled={busy||disabled||!dirty}>{busy?'Guardando…':'Guardar nombres'}</button>
   <p className="small-note">Solo los ves tú. Se usan en el reparto y en el historial.</p>
  </form>
 </details>;
}
