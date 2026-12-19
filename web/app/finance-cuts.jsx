'use client';
// Cortes (19-12-2026, maqueta aprobada «Corte y socios»). Un corte por día de llegada de mercadería; el primero es el
// stock que había al empezar. El SERVIDOR asigna cada venta a la llegada más antigua de su modelo y fija el costo de cada
// prenda el día que llegó (get_evalia_cuts). Ver exige «Ver costos y margen»; cerrar a mano es del propietario.
import {useCallback,useEffect,useRef,useState} from 'react';
import {closeCut,loadCuts} from '../lib/api.js';
import {CUT_CLOSE_PERCENT,CUT_STATUS,boliviaDayOf,cutMargin,dayLabel,financeError,sortCuts} from '../lib/finance-period.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {Kpis,MarginBar,MarginStatus,SoldProgress,money,pct,unitCost} from './finance-parts.jsx';
import {Empty,Notice,uuid} from './ui-common.jsx';

const cutTitle=c=>'Corte '+c.number+' · '+(c.kind==='initial'?'Stock inicial '+dayLabel(c.date):'Llegada '+dayLabel(c.date));
const STATUS_CLASS={open:'is-open',ready:'is-ready',soldout:'is-ok',closed:'is-none'};
function StatusBadge({status}){
 return <span className={'ev-fin-badge '+(STATUS_CLASS[status]??'is-none')}>{status==='soldout'||status==='closed'?'✓ ':''}{CUT_STATUS[status]??status}</span>;
}
const ownModels=cut=>new Set(cut.models.filter(m=>!m.from_number).map(m=>m.model_id)).size;
function cutHint(cut,canClose){
 if(cut.status==='closed')return 'Cerrado el '+dayLabel(boliviaDayOf(cut.closed_at));
 if(cut.status==='soldout')return 'Se agotó: quedó cerrado solo';
 if(cut.closable)return canClose?'Puedes cerrarlo':'Listo: lo cierra el propietario';
 if(cut.status==='ready')return 'Se podrá cerrar cuando llegue mercadería nueva';
 return 'Faltan '+cut.need_for_close+' para poder cerrar';
}

export default function FinanceCuts({onCosts}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [selected,setSelected]=useState(null);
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
 const cuts=data.cuts??[];
 const cut=selected?cuts.find(c=>c.date===selected):null;
 if(cut)return <CutDetail key={cut.date} cut={cut} cuts={cuts} canClose={Boolean(data.can_close)} error={error}
  onBack={()=>open(null)} onSelect={open} onClosed={async text=>{setSelected(null);setMessage(text);await reload();}}/>;
 const list=sortCuts(cuts);
 const active=cuts.filter(c=>c.status!=='closed'&&c.status!=='soldout').length,ready=cuts.filter(c=>c.closable).length;
 const gain=cuts.reduce((sum,c)=>sum+Number(c.gain_cents??0),0);
 const first=cuts.length===1&&cuts[0].kind==='initial'?cuts[0]:null;
 return <div className="ev-fin-stack">
  {message&&<Notice onClose={()=>setMessage('')}>{message}</Notice>}
  {error&&<Notice type="error">{error} <button type="button" className="button button-outline" onClick={reload}>Reintentar</button></Notice>}
  {first&&<StartCard cut={first} startDate={data.start_date} missing={data.sizes_without_cost??[]} onCosts={onCosts}/>}
  {!first&&data.sizes_without_cost?.length>0&&<Notice type="error">Hay prendas sin costo: {data.sizes_without_cost.map(s=>'talla '+s.size+' ('+s.units+')').join(', ')}. Toman el costo de la primera ficha de su talla que se guarde.{onCosts&&<> <button type="button" className="button button-outline" onClick={onCosts}>Ir a Costos por talla</button></>}</Notice>}
  {Number(data.unassigned?.units)>0&&<Notice type="error">{data.unassigned.units} prendas vendidas no tenían stock en ningún corte (diferencia de conteo). Se cuentan en el mes con el costo de su talla, pero no en un corte.</Notice>}
  <Kpis label="Resumen de cortes" items={[['Abiertos',active],['Listos para cerrar',ready,'desde '+CUT_CLOSE_PERCENT+' % vendido'],['Ganancia bruta',money(gain),'a precio de venta']]}/>
  {list.length?<div className="ev-fin-cuts">{list.map(c=>{const margin=cutMargin(c.revenue_known_cents,c.cost_cents);
   return <button type="button" key={c.date} className="ev-fin-cut" onClick={()=>open(c.date)} aria-label={'Abrir '+cutTitle(c)}>
    <span className="ev-fin-cut-head"><span className="ev-fin-row-name"><b>{cutTitle(c)}</b><small>{ownModels(c)} {ownModels(c)===1?'modelo':'modelos'}{c.carried_in?' + '+c.carried_in+' prendas de cortes anteriores':''}</small></span><StatusBadge status={c.status}/></span>
    <span className="ev-fin-margin-line"><span>{c.sold} de {c.in} vendidas</span><b>{Math.floor(c.percent)} %</b></span>
    <SoldProgress percent={c.percent} sold={c.sold} total={c.in}/>
    <dl className="ev-fin-nums"><div><dt>Ventas</dt><dd>{money(c.revenue_cents)}</dd></div><div><dt>Costo</dt><dd>{money(c.cost_cents)}</dd></div><div><dt>Ganancia</dt><dd>{money(c.gain_cents)}</dd></div></dl>
    <span className="ev-fin-margin-line"><MarginStatus margin={margin} empty="Sin ventas"/><small>{cutHint(c,data.can_close)}</small></span>
    {c.unknown_units>0&&<small className="ev-fin-warn">{c.unknown_units} vendidas sin costo: no entran en la ganancia</small>}
   </button>;})}</div>:<Empty title="Sin cortes" detail="El primer corte empieza con el stock del día de inicio."/>}
  <p className="ev-fin-explain"><b>Cómo se asignan las ventas:</b> cada venta (pedido confirmado o venta del conteo) sale de la llegada más antigua de ese modelo que todavía tenga prendas. El costo de cada prenda queda fijo el día que llegó: si después cambia la tela o la ficha, los cortes anteriores no cambian.</p>
 </div>;
}

function StartCard({cut,startDate,missing,onCosts}){
 const valued=cut.models.filter(m=>m.dozen_cost_cents!==null&&m.dozen_cost_cents!==undefined);
 const value=valued.reduce((sum,m)=>sum+Math.round(Number(m.in)*Number(m.dozen_cost_cents)/12),0);
 const noCost=cut.models.filter(m=>m.dozen_cost_cents===null||m.dozen_cost_cents===undefined).reduce((sum,m)=>sum+Number(m.in),0);
 return <section className="surface pad ev-fin-card" aria-labelledby="ev-cut-start">
  <div className="ev-fin-card-head"><h2 id="ev-cut-start">Empezar</h2><small>El primer corte empezó el {dayLabel(startDate,{weekday:true})} con el stock de ese día</small></div>
  <ol className="ev-fin-steps">
   <li className={missing.length?'':'is-done'}><span className="ev-fin-step-num" aria-hidden="true">{missing.length?'1':'✓'}</span><div><b>Costos listos</b>
    {missing.length?<><span>Sin ficha de costo: {missing.map(s=>'talla '+s.size+' ('+s.units+' prendas)').join(', ')}. Se puede seguir: esas prendas toman el costo de la primera ficha de su talla que se guarde.</span>{onCosts&&<button type="button" className="ev-section-link" onClick={onCosts}>Ir a Costos por talla</button>}</>
     :<span>Todas las tallas con stock tienen ficha: el costo de cada prenda quedó fijo.</span>}</div></li>
   <li className="is-done"><span className="ev-fin-step-num" aria-hidden="true">✓</span><div><b>Corte 1 · Stock inicial abierto</b>
    <span>{cut.in} prendas · {money(value)} al costo{noCost?' + '+noCost+' sin costo':''}. Es dinero invertido en prendas: no es ganancia ni gasto; se vuelve costo a medida que se vende.</span></div></li>
   <li><span className="ev-fin-step-num" aria-hidden="true">3</span><div><b>Al final de cada feria: cierre del día</b>
    <span>En Productos → «Cierre del día»: después del conteo, el dinero cobrado (efectivo y QR). Si no alcanza el tiempo, se anota al día siguiente con la fecha de la feria.</span></div></li>
   <li><span className="ev-fin-step-num" aria-hidden="true">4</span><div><b>Desde ahora</b>
    <span>Cada «Cargar llegada» abre un corte nuevo (varias cargas del mismo día van al mismo corte). Los gastos del negocio se anotan en Gastos; tela, costura e insumos no, porque ya están en el costo de cada prenda.</span></div></li>
  </ol>
 </section>;
}

function CutDetail({cut,cuts,canClose,onBack,onSelect,onClosed}){
 const {ask}=useConfirmation();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(null);
 const margin=cutMargin(cut.revenue_known_cents,cut.cost_cents);
 const byNumber=[...cuts].sort((a,b)=>a.number-b.number);
 async function close(){
  setError('');
  const left=cut.models.filter(m=>m.left>0).map(m=>m.left+' '+m.name+' '+m.size).join(', ');
  if(!await ask({severity:'warning',title:'Cerrar corte '+cut.number,
   message:'Quedan '+cut.left+' prendas ('+left+'). Valen '+money(cut.left_cost_cents)+' al costo y pasan al Corte '+cut.next_number+' con ese costo, sin ganancia ni pérdida hasta que se vendan. El resultado de este corte queda fijo.',
   facts:[{label:'Vendidas',value:cut.sold+' de '+cut.in+' ('+Math.floor(cut.percent)+' %)'},{label:'Ganancia bruta',value:money(cut.gain_cents)},{label:'Margen',value:pct(margin)}],
   confirmLabel:'Cerrar corte'}))return;
  if(!requestId.current)requestId.current=uuid();
  setBusy(true);
  try{
   const result=await closeCut(cut.date,requestId.current);
   requestId.current=null;
   await onClosed(result.replayed?'El corte ya estaba cerrado.':'Corte '+cut.number+' cerrado. '+result.passed+' prendas pasaron al Corte '+result.to_number+' con su costo.');
  }catch(e){setError(financeError(e,'No se pudo cerrar el corte.'));}
  finally{setBusy(false);}
 }
 return <div className="ev-fin-stack">
  <button type="button" className="ev-section-link ev-fin-back" onClick={onBack}><span aria-hidden="true">←</span> Cortes</button>
  <header className="ev-fin-sheet-head">
   <div><h2 className="ev-fin-title">{cutTitle(cut)}</h2>
    <p className="description"><StatusBadge status={cut.status}/> {cut.closed_at?'Cerrado el '+dayLabel(boliviaDayOf(cut.closed_at),{year:true})+'.':'Costo fijado el '+dayLabel(cut.date)+' con las fichas de ese día.'}</p></div>
   {byNumber.length>1&&<div className="ev-fin-chips" role="group" aria-label="Elegir corte">{byNumber.map(x=><button type="button" key={x.date} className={'pill'+(x.date===cut.date?' active':'')} aria-pressed={x.date===cut.date} onClick={()=>onSelect(x.date)}>Corte {x.number}</button>)}</div>}
  </header>
  <Kpis label={'Resumen del corte '+cut.number} items={[['Llegaron',cut.in,cut.carried_in?cut.carried_in+' de cortes anteriores':null],['Vendidas',cut.sold,Math.floor(cut.percent)+' %'],['Quedan',cut.left,cut.passed?cut.passed+' pasaron al corte siguiente':null]]}/>
  <div className="ev-fin-sheet-grid">
   <section className="surface pad ev-fin-card" aria-labelledby="ev-cut-models">
    <div className="ev-fin-card-head"><h2 id="ev-cut-models">Por modelo</h2><small>Vendidas = pedidos confirmados + ventas del conteo</small></div>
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
    {error&&<p className="form-error" role="alert">{error}</p>}
    {cut.status==='closed'?<p className="ev-fin-ok">✓ Cerrado{cut.passed?': '+cut.passed+' prendas pasaron al corte siguiente con su costo':''}.</p>
     :cut.status==='soldout'?<p className="ev-fin-ok">✓ Agotado: quedó cerrado solo.</p>
     :cut.closable&&canClose?<><button type="button" className="button button-primary" disabled={busy} onClick={close}>{busy?'Cerrando…':'Cerrar corte '+cut.number}</button>
      <p className="small-note">Quedan {cut.left} prendas ({money(cut.left_cost_cents)} al costo). Al cerrar pasan al Corte {cut.next_number} con su costo.</p></>
     :cut.closable?<p className="small-note">Listo para cerrar: lo cierra el propietario.</p>
     :cut.status==='ready'?<p className="small-note">Llegó a {CUT_CLOSE_PERCENT} % vendido. Se podrá cerrar cuando haya una llegada nueva que reciba lo que queda; si se agota antes, se cierra solo.</p>
     :<p className="small-note">Se puede cerrar desde {CUT_CLOSE_PERCENT} % vendido: faltan {cut.need_for_close} prendas. Si se agota, se cierra solo.</p>}
   </aside>
  </div>
 </div>;
}
