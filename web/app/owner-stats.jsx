'use client';
import {useEffect,useMemo,useState} from 'react';
import {loadOwnerStats,exportOwnerOrders} from '../lib/api.js';
import {STATS_PRESETS,STATS_SIZE_GROUPS,STACK_GROUPS,statsRange,previousRange,changeLabel,sizeGroupTotals,sizeGroupLabel,seriesBySizeGroup,dozensLabel,barScale,profitSummary,daysLeftLabel,perDayLabel} from '../lib/owner-stats.js';

const bs=v=>'Bs '+new Intl.NumberFormat('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)||0);
const num=v=>new Intl.NumberFormat('es-BO').format(Number(v)||0);
const bucketLabel=(bucket,kind)=>{const [y,m,d]=bucket.split('-');return kind==='month'?new Intl.DateTimeFormat('es-BO',{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(Date.UTC(+y,+m-1,1))):d+'/'+m;};
const ARROWS={up:'▲',down:'▼',flat:'='};

// Variación frente al periodo anterior: flecha + texto (nunca solo color).
function Change({current,previous,label}){
 if(previous===undefined||previous===null)return null;
 const c=changeLabel(current,previous);
 return <em className={'ev-trend is-'+c.trend} title={label?'Antes: '+label:undefined}><span aria-hidden="true">{ARROWS[c.trend]}</span> {c.text}</em>;
}
function Tile({label,value,sub,change}){return <div className="ev-stat-tile"><span>{label}</span><strong>{value}</strong>{sub&&<small>{sub}</small>}{change}</div>;}
// Barras horizontales de una sola serie (una tonalidad); el nombre y el valor siempre visibles en texto.
function RankedBars({title,rows,label,value,format}){
 const scale=barScale(rows.map(value));
 return <section className="ev-stat-card"><h2>{title}</h2>{rows.length?<ol className="ev-ranked">{rows.map((r,i)=><li key={i}>
  <span className="ev-ranked-name">{label(r)}</span>
  <span className="ev-ranked-track" aria-hidden="true"><span style={{width:(scale(value(r))*100)+'%'}}/></span>
  <span className="ev-ranked-value">{format(r)}</span></li>)}</ol>:<p className="small-note">Sin datos en este periodo.</p>}</section>;
}
const groupClass=g=>'ev-grp-'+(g==='M'||g==='XL'?g.toLowerCase():'otras');
// Ventas por talla: pedidos y ventas físicas por separado, subtotal por grupo (M y XL·2XL) y su peso en el total.
function SizeSales({sizes,previous,prevLabel}){
 const groups=sizeGroupTotals(sizes),before=new Map(sizeGroupTotals(previous||[]).map(g=>[g.group,g]));
 if(!groups.length)return <section className="ev-stat-card ev-stat-sizes"><h2>Ventas por talla</h2><p className="small-note">Sin ventas en este periodo.</p></section>;
 const rowsBySize=new Map(sizes.map(s=>[s.size,s]));
 return <section className="ev-stat-card ev-stat-sizes"><h2>Ventas por talla</h2>
  {groups.length>1&&<div className="ev-share" aria-hidden="true">{groups.map(g=><span key={g.group} className={groupClass(g.group)} style={{flexGrow:Math.max(g.units,0.0001)}}/>)}</div>}
  {groups.length>1&&<ul className="ev-share-legend">{groups.map(g=><li key={g.group}><i className={groupClass(g.group)} aria-hidden="true"/><b>{g.label}</b> {num(g.share)} % · {num(g.units)} prendas</li>)}</ul>}
  <div className="table-scroll"><table className="ev-size-table">
   <thead><tr><th>Talla</th><th>En pedidos</th><th>Ventas físicas</th><th>Total prendas</th><th>Docenas</th><th>Monto</th><th>Peso</th>{previous&&<th>Vs. antes</th>}</tr></thead>
   {groups.map(g=><tbody key={g.group}>
    <tr className="ev-size-group"><th scope="row"><i className={groupClass(g.group)} aria-hidden="true"/>{g.label}</th><td>{num(g.order_units)}</td><td>{num(g.physical_units)}</td><td>{num(g.units)}</td><td>{dozensLabel(g.units)}</td><td>{bs(g.amount)}</td><td>{num(g.share)} %</td>
     {previous&&<td><Change current={g.units} previous={before.get(g.group)?.units??0} label={prevLabel}/></td>}</tr>
    {g.sizes.length>1&&g.sizes.map(size=>{const s=rowsBySize.get(size);return <tr key={size} className="ev-size-row"><td>{size||'Sin talla'}</td><td>{num(s.order_units)}</td><td>{num(s.physical_units)}</td><td>{num(s.units)}</td><td>{dozensLabel(s.units)}</td><td>{bs(s.amount)}</td><td/>{previous&&<td/>}</tr>;})}
   </tbody>)}
  </table></div>
  <p className="small-note">Monto = pedidos confirmados + ventas físicas estimadas a precio lista. Prendas = docenas × 12 + sueltas.</p>
 </section>;
}
function SeriesChart({series,kind,sizeGroup}){
 const [hover,setHover]=useState(null),[metric,setMetric]=useState('amount');
 const stacks=useMemo(()=>seriesBySizeGroup(series),[series]);
 const units=metric==='units';
 const visible=STACK_GROUPS.filter(([g])=>stacks.some(s=>s[g]>0));
 const scale=barScale(units?stacks.map(s=>s.total):series.map(s=>s.orders_amount));
 const active=hover===null?null:series[hover],activeStack=hover===null?null:stacks[hover];
 const unit=kind==='month'?'mes':'día';
 const readout=!active?'Toca o pasa el cursor sobre una barra para ver el detalle.':units
  ?bucketLabel(active.bucket,kind)+' · '+visible.map(([g,l])=>l+' '+num(activeStack[g])).join(' · ')+' · total '+num(activeStack.total)+' prendas'
  :bucketLabel(active.bucket,kind)+' · '+bs(active.orders_amount)+' · '+num(active.orders)+' pedido(s) · cobros '+bs(active.payments_amount);
 return <section className="ev-stat-card ev-stat-series">
  <div className="ev-series-head"><h2>{units?'Prendas vendidas por '+unit+(sizeGroup?'':' y talla'):'Ventas confirmadas por '+unit}</h2>
   <div className="ev-series-metric" role="group" aria-label="Qué mostrar en el gráfico">
    <button type="button" className={'pill'+(!units?' active':'')} aria-pressed={!units} onClick={()=>setMetric('amount')}>Monto</button>
    <button type="button" className={'pill'+(units?' active':'')} aria-pressed={units} onClick={()=>setMetric('units')}>Prendas por talla</button>
   </div></div>
  {units&&visible.length>0&&<ul className="ev-share-legend">{visible.map(([g,l])=><li key={g}><i className={groupClass(g)} aria-hidden="true"/>{l}</li>)}<li className="small-note">Pedidos + ventas físicas</li></ul>}
  <p className="ev-series-readout" aria-live="polite">{readout}</p>
  <div className="ev-series-bars" role="img" aria-label={(units?'Prendas vendidas por talla':'Monto de pedidos confirmados')+' por '+unit+'; detalle en la tabla.'} onMouseLeave={()=>setHover(null)}>
   {series.map((s,i)=>{const st=stacks[i];return <button type="button" key={s.bucket} className={'ev-series-bar'+(hover===i?' is-active':'')} onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onClick={()=>setHover(i)}
     aria-label={bucketLabel(s.bucket,kind)+': '+(units?num(st.total)+' prendas':bs(s.orders_amount))}>
     {units?<span className="ev-stack" style={{height:Math.max(scale(st.total)*100,st.total>0?2:0)+'%'}}>{visible.filter(([g])=>st[g]>0).map(([g])=><span key={g} className={groupClass(g)} style={{flexGrow:st[g]}}/>)}</span>
      :<span className="ev-bar-fill" style={{height:Math.max(scale(s.orders_amount)*100,s.orders_amount>0?2:0)+'%'}}/>}</button>;})}
  </div>
  <div className="ev-series-axis" aria-hidden="true"><span>{series[0]&&bucketLabel(series[0].bucket,kind)}</span><span>{series.length>1&&bucketLabel(series[series.length-1].bucket,kind)}</span></div>
  <details className="ev-series-table"><summary>Ver tabla</summary><div className="table-scroll"><table><thead><tr><th>{kind==='month'?'Mes':'Día'}</th><th>Pedidos</th><th>Monto confirmado</th><th>Cobros aprobados</th>
   {STACK_GROUPS.filter(([g])=>visible.some(([v])=>v===g)).map(([g,l])=><th key={g}>Prendas {l}</th>)}<th>Ventas físicas</th></tr></thead>
   <tbody>{series.map((s,i)=><tr key={s.bucket}><td>{bucketLabel(s.bucket,kind)}</td><td>{num(s.orders)}</td><td>{bs(s.orders_amount)}</td><td>{bs(s.payments_amount)}</td>
    {visible.map(([g])=><td key={g}>{num(stacks[i][g])}</td>)}<td>{num(s.physical_units)}</td></tr>)}</tbody></table></div></details>
 </section>;
}
// Ganancia estimada con el costo por docena de la ficha de cada talla (Finanzas · Costos por talla).
function ProfitCard({profit}){
 const p=profitSummary(profit);
 if(!p)return null;
 return <section className="ev-stat-card ev-stat-profit"><h2>Ganancia estimada</h2>
  {p.units>0?<><p className="ev-stat-big">{bs(p.gain)}</p>
   <p className="small-note">Ventas {bs(p.revenue)} − costo {bs(p.cost)}{p.margin!==null?' · margen '+num(p.margin)+' %':''} · {num(p.units)} prendas con costo cargado.</p>
   {p.models.length>0&&<div className="table-scroll"><table className="ev-size-table"><thead><tr><th>Modelo</th><th>Prendas</th><th>Ventas</th><th>Costo</th><th>Ganancia</th></tr></thead>
    <tbody>{p.models.map((m,i)=><tr key={i}><td>{m.name} · {m.size}</td><td>{num(m.units)}</td><td>{bs(m.amount)}</td><td>{bs(m.cost)}</td><td><b>{bs(m.profit)}</b></td></tr>)}</tbody></table></div>}</>
   :<p className="small-note">Aún no hay ventas de modelos con costo cargado en este periodo.</p>}
  {p.missingUnits>0&&<p className="small-note ev-stat-missing">⚠ {num(p.missingUnits)} prendas ({bs(p.missingAmount)}) de {num(p.missingModels)} modelo(s) sin costo no se incluyen. Crea la ficha de su talla en Finanzas → «Costos por talla».</p>}
 </section>;
}
// Ritmo de venta por modelo (pedidos + ventas físicas) y modelos con stock que no se mueven.
function VelocityCard({velocity}){
 const rows=velocity?.models??[],idle=velocity?.idle??[];
 if(!rows.length&&!idle.length)return null;
 return <section className="ev-stat-card ev-stat-velocity"><h2>Ritmo de venta</h2>
  {rows.length>0?<div className="table-scroll"><table className="ev-size-table"><thead><tr><th>Modelo</th><th>Vendidas</th><th>Ritmo</th><th>Libres</th><th>Se agota</th></tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}><td>{r.name} · {r.size}</td><td>{num(r.sold)}<small> en {num(r.days)} d</small></td><td>{perDayLabel(r.per_day)}</td><td>{num(r.available)}</td><td>{daysLeftLabel(r)}</td></tr>)}</tbody></table></div>
   :<p className="small-note">Sin ventas en este periodo.</p>}
  {idle.length>0&&<><h3>Con stock y sin ventas</h3><ul className="ev-idle-list">{idle.map((r,i)=><li key={i}><b>{r.name} · {r.size}</b> {num(r.available)} libres · {num(r.days)} días sin venta en el periodo</li>)}</ul></>}
  <p className="small-note">Ritmo = prendas vendidas (pedidos + físicas) ÷ días a la venta dentro del periodo. «Se agota» proyecta lo libre con ese ritmo.</p>
 </section>;
}
// Accesos por usuario: la ganancia solo se muestra con «Ver costos y margen» (el servidor tampoco la calcula sin ese acceso).
export default function OwnerStats({canSeeCosts=true}){
 const [preset,setPreset]=useState('month'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[sizeGroup,setSizeGroup]=useState('');
 const [state,setState]=useState({loading:false,error:'',data:null,previous:null,key:''}),[exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
 const range=useMemo(()=>statsRange(preset,from,to),[preset,from,to]);
 const before=useMemo(()=>previousRange(preset,range),[preset,range]);
 const key=range.valid?range.lower+'|'+range.upper+'|'+sizeGroup:'';
 useEffect(()=>{
  if(!range.valid)return;
  let active=true;setState(s=>({...s,loading:true,error:''}));
  // El periodo anterior se pide en paralelo; si falla, solo se omite la comparación.
  Promise.all([loadOwnerStats(range.lower,range.upper,sizeGroup),before?loadOwnerStats(before.lower,before.upper,sizeGroup).catch(()=>null):null])
   .then(([data,previous])=>{if(active)setState({loading:false,error:'',data,previous,key});})
   .catch(e=>{if(active)setState({loading:false,error:e.message||'No se pudieron cargar las estadísticas.',data:null,previous:null,key});});
  return ()=>{active=false;};
 },[key]);// eslint-disable-line react-hooks/exhaustive-deps
 async function download(){
  if(!range.valid||exporting)return;
  setExporting(true);setExportError('');
  try{
   const [report,{excelWorkbook}]=await Promise.all([exportOwnerOrders(range.lower,range.upper),import('../lib/excel-workbook.js')]);
   const url=URL.createObjectURL(new Blob([excelWorkbook(report,range)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
   const a=document.createElement('a');a.href=url;a.download=`Evalia_pedidos_${range.from}_${range.to}.xlsx`;document.body.appendChild(a);a.click();a.remove();
   window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setExportError(e.message||'No se pudo exportar.');}
  finally{setExporting(false);}
 }
 const data=state.key===key?state.data:null,prev=state.key===key?state.previous:null;
 const vs=prev&&before?' frente a '+before.label:'';
 const allSizes=!sizeGroup;
 return <div className="ev-owner-stats">
  <header className="ev-orders-heading"><p className="eyebrow">INTELIGENCIA COMERCIAL · SOLO PROPIETARIO</p><h1>Estadísticas</h1></header>
  <div className="ev-stats-filters">
   <div className="ev-stats-presets" role="group" aria-label="Periodo de las estadísticas">{STATS_PRESETS.map(([id,label])=><button key={id} type="button" className={'pill'+(preset===id?' active':'')} aria-pressed={preset===id} onClick={()=>setPreset(id)}>{label}</button>)}</div>
   <div className="ev-stats-presets ev-stats-sizes" role="group" aria-label="Talla"><span className="ev-stats-label">Talla</span>{STATS_SIZE_GROUPS.map(([id,label])=><button key={id||'all'} type="button" className={'pill'+(sizeGroup===id?' active':'')} aria-pressed={sizeGroup===id} onClick={()=>setSizeGroup(id)}>{label}</button>)}</div>
   {preset==='custom'&&<div className="ev-stats-custom"><label className="field"><span className="field-label">Desde</span><input type="date" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
    <label className="field"><span className="field-label">Hasta</span><input type="date" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label></div>}
   <button type="button" className="button button-outline ev-stats-export" disabled={!range.valid||exporting} onClick={download} title="El informe incluye todas las tallas">{exporting?'Preparando archivo…':'⭳ Descargar informe Excel (.xlsx)'}</button>
  </div>
  {!range.valid&&<p className="form-error" role="alert">{range.error}</p>}
  {exportError&&<p className="form-error" role="alert">{exportError}</p>}
  {range.valid&&<p className="small-note">Periodo {range.from===range.to?range.from:range.from+' a '+range.to}{before?' · se compara con '+before.label:''} (hora de Bolivia){allSizes?'':' · solo talla '+sizeGroupLabel(sizeGroup)}. Pedidos por fecha de confirmación; cobros por fecha de aprobación; ventas físicas por la fecha en que se registraron en stock (monto estimado a precio lista, no cobro verificado). La ganancia se estima con el costo por docena actual de cada modelo.</p>}
  {state.loading&&!data&&<p role="status" className="small-note">Calculando estadísticas…</p>}
  {state.error&&state.key===key&&<div className="surface pad" role="alert"><p>{state.error}</p></div>}
  {data&&<>
   <div className="ev-stat-tiles">
    <Tile label={allSizes?'Pedidos confirmados':'Pedidos con talla '+sizeGroupLabel(sizeGroup)} value={num(data.orders.count)} sub={num(data.orders.buyers)+' cliente(s)'} change={prev&&<Change current={data.orders.count} previous={prev.orders.count} label={before.label}/>}/>
    <Tile label={allSizes?'Monto de pedidos':'Monto talla '+sizeGroupLabel(sizeGroup)} value={bs(data.orders.amount)} sub={num(data.orders.units)+' prendas · '+dozensLabel(data.orders.units)} change={prev&&<Change current={data.orders.amount} previous={prev.orders.amount} label={before.label}/>}/>
    {data.physical&&<Tile label="Ventas físicas (estimado)" value={bs(data.physical.amount)} sub={num(data.physical.units)+' prendas · precio lista'} change={prev?.physical&&<Change current={data.physical.amount} previous={prev.physical.amount} label={before.label}/>}/>}
    <Tile label="Cobros aprobados" value={bs(data.payments.amount)} sub={num(data.payments.count)+' pago(s)'+(allSizes?'':' · todas las tallas')} change={prev&&<Change current={data.payments.amount} previous={prev.payments.amount} label={before.label}/>}/>
    <Tile label="Saldo por cobrar hoy" value={bs(data.pending.amount)} sub={num(data.pending.orders)+' pedido(s) activos'+(allSizes?'':' · todas las tallas')}/>
   </div>
   {vs&&<p className="small-note ev-stats-vs">▲▼ Variación{vs}. «Saldo por cobrar» es una foto de hoy y no se compara.</p>}
   {data.excluded_tests>0&&<p className="small-note">No se cuentan {num(data.excluded_tests)} pedido(s) archivados como «Registro de prueba o error».</p>}
   <SizeSales sizes={data.sizes} previous={prev?.sizes} prevLabel={before?.label}/>
   <SeriesChart series={data.series} kind={data.period.bucket} sizeGroup={sizeGroup}/>
   <div className="ev-stat-grid ev-stat-grid-wide">
    {canSeeCosts&&<ProfitCard profit={data.profit}/>}
    <VelocityCard velocity={data.velocity}/>
   </div>
   <div className="ev-stat-grid">
    <RankedBars title="Modelos más pedidos" rows={data.models} label={r=>r.name+' · '+r.size} value={r=>r.units} format={r=>num(r.units)+' pr. · '+bs(r.amount)}/>
    {data.physical?.models?.length>0&&<RankedBars title="Ventas físicas por modelo" rows={data.physical.models} label={r=>r.name+' · '+r.size} value={r=>r.units} format={r=>num(r.units)+' pr. · '+bs(r.amount)+' est.'}/>}
    <RankedBars title="Clientes con más compras" rows={data.customers} label={r=>r.name} value={r=>r.amount} format={r=>bs(r.amount)+' · '+num(r.orders)+' ped.'}/>
    <section className="ev-stat-card"><h2>Clientes nuevos</h2><p className="ev-stat-big">{num(data.new_customers)}</p><p className="small-note">Fichas registradas en el periodo (todas las tallas).</p>
     {prev&&<Change current={data.new_customers} previous={prev.new_customers} label={before.label}/>}</section>
   </div>
  </>}
 </div>;
}
