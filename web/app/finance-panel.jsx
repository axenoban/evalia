'use client';
// Finanzas (19-12-2026, maquetas aprobadas por el propietario). Costos por talla: una ficha por talla vale para todos sus
// modelos; la tela se paga por metro útil (lo pagado ÷ metros que sí se usan). El servidor calcula y guarda el costo en
// centavos con una sola división; aquí se muestra la misma cuenta mientras se escribe (lib/cost-sheet.js).
// Pestañas por acceso: Costos, Tela y Cortes con «Ver costos y margen» (guardar fichas y precios, «Editar fichas y compras
// de tela»); Gastos con «Registrar gastos»; Mes y socios solo el propietario («Corte y socios», 19-12-2026).
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {allowAll} from '../lib/access.js';
import {loadCostOverview,recordFabricPrice,saveSizeCostSheet} from '../lib/api.js';
import {ITEM_PER,MAX_SHEET_ITEMS,dozenCostCents,draftFromSheet,fabricPrice,hundredthsText,marginPercent,metersToCm,parseCount,parseHundredths,sheetFromDraft,sheetPayload,sizeCatalog,targetPriceCents,unitBreakdown} from '../lib/cost-sheet.js';
import {centsFromBs,formatBs} from '../lib/domain.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {UiIcon} from './brand.jsx';
import FinanceCuts from './finance-cuts.jsx';
import {FinanceExpenses,FinanceMonth} from './finance-month.jsx';
import {META,MarginBar,MarginStatus,pct} from './finance-parts.jsx';
import {Empty,Notice,SectionHead,displayDate,uuid} from './ui-common.jsx';

// Montos solo para explicar la cuenta (centavos con decimales): se redondean al centavo para mostrarlos.
const bsApprox=cents=>formatBs(BigInt(Math.round(cents)));
const priceCentsOf=price=>{try{return price===null||price===undefined?null:centsFromBs(String(price));}catch{return null;}};
const unitsText=n=>Number.isInteger(n)?String(n):n.toFixed(1).replace('.',',');
const metersText=value=>{const cm=metersToCm(value);return cm===null?'—':hundredthsText(cm)+' m';};
const NEW_SHEET_ITEMS=[{name:'Costura',amount:'',per:'prenda'},{name:'Brillo',amount:'',per:'prenda'}];

const TABS=[
 ['costs','Costos por talla','Una ficha por talla: vale para todos los modelos de esa talla.'],
 ['fabric','Precio de la tela','El precio por metro útil descuenta lo que se pierde de cada rollo.'],
 ['cuts','Cortes','Cada llegada de las tallas de Evalia es un corte: cuánto se vendió, a qué costo y cuánto dejó.'],
 ['expenses','Movimientos','Registra compras de producción, gastos, servicios compartidos y cuotas bancarias.'],
 ['month','Mes y socios','Lo cobrado en el mes menos costos y gastos, y lo que toca a cada socio.'],
];
function FinanceTabs({tabs,tab,onTab}){
 return <nav className="ev-fin-tabs" aria-label="Secciones de Finanzas">
  {tabs.map(([id,label])=><button key={id} type="button" className={'pill'+(tab===id?' active':'')} aria-current={tab===id?'page':undefined} onClick={()=>onTab(id)}>{label}</button>)}
 </nav>;
}

export default function FinancePanel({data,can=allowAll,owner=false}){
 const tabs=TABS.filter(([id])=>id==='expenses'?can('gastos'):id==='month'?owner:can('vercostos'));
 const [chosen,setChosen]=useState(null),[size,setSize]=useState(null);
 const tab=tabs.some(([id])=>id===chosen)?chosen:tabs[0]?.[0]??null;
 const needsCosts=tab==='costs'||tab==='fabric';
 const [overview,setOverview]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState('');
 const reload=useCallback(async()=>{
  try{setOverview(await loadCostOverview());setError('');}
  catch(e){setError(e.code==='42501'?'Tu cuenta ya no puede ver costos. Pide al propietario que revise tus accesos.':e.message);}
 },[]);
 // Los costos se consultan solo al abrir Costos o Tela (una vez; luego se recargan al guardar).
 useEffect(()=>{if(needsCosts&&!overview)reload();},[needsCosts,overview,reload]);
 const sizes=useMemo(()=>{
  const sheets=new Map((overview?.sheets??[]).map(s=>[s.size_label,s]));
  const rows=sizeCatalog(data.models).map(row=>({...row,sheet:sheets.get(row.size)??null}));
  for(const [label,sheet] of sheets)if(!rows.some(r=>r.size===label))rows.push({size:label,count:0,price:null,others:[],sheet});
  return rows;
 },[data.models,overview]);
 const canEdit=Boolean(overview?.can_edit);
 const go=next=>{setChosen(next);setSize(null);setMessage('');window.scrollTo?.(0,0);};
 async function saved(text){setMessage(text);setSize(null);await reload();}
 const selected=size&&needsCosts?sizes.find(r=>r.size===size):null;
 if(selected&&overview)return <SheetEditor key={selected.size+':'+(selected.sheet?.version??0)} row={selected} overview={overview} canEdit={canEdit}
  onBack={()=>{setSize(null);window.scrollTo?.(0,0);}} onSaved={saved} onConflict={reload}/>;
 const current=TABS.find(([id])=>id===tab);
 return <div className="ev-finance">
  <SectionHead eyebrow="FINANZAS" title={current?.[1]??'Finanzas'} description={current?.[2]}/>
  {tabs.length>1&&<FinanceTabs tabs={tabs} tab={tab} onTab={go}/>}
  {!tab&&<Notice>Tu cuenta no tiene secciones de Finanzas. Pide al propietario que revise tus accesos.</Notice>}
  {message&&<Notice onClose={()=>setMessage('')}>{message}</Notice>}
  {needsCosts&&error&&<Notice type="error">{error} <button type="button" className="button button-outline" onClick={reload}>Reintentar</button></Notice>}
  {needsCosts&&(!overview?(!error?<div className="ev-skeleton-list" role="status" aria-label="Cargando costos"><span/><span/><span/></div>:null):
   tab==='costs'?<CostList rows={sizes} overview={overview} canEdit={canEdit} onOpen={setSize} onFabric={()=>go('fabric')}/>:
   <FabricView overview={overview} rows={sizes} canEdit={canEdit} onSaved={async text=>{setMessage(text);await reload();}}/>)}
  {tab==='cuts'&&<FinanceCuts onCosts={()=>go('costs')}/>}
  {tab==='expenses'&&<FinanceExpenses owner={owner}/>}
  {tab==='month'&&<FinanceMonth onExpenses={can('gastos')?()=>go('expenses'):null}/>}
 </div>;
}

function CostList({rows,overview,canEdit,onOpen,onFabric}){
 return <>
  {!overview.fabric&&<Notice type="error">Todavía no hay precio de la tela. {canEdit?'Regístralo primero: sin él no se puede calcular ninguna ficha.':'El propietario o quien edita fichas debe registrarlo primero.'}
   {canEdit&&<> <button type="button" className="button button-outline" onClick={onFabric}>Registrar precio de la tela</button></>}</Notice>}
  {overview.fabric&&<p className="small-note ev-fin-fabric-line">Tela: <b>{formatBs(BigInt(overview.fabric.price_cents))}</b> por metro útil · desde {displayDate(overview.fabric.since)}{canEdit&&<> · <button type="button" className="ev-section-link" onClick={onFabric}>Cambiar</button></>}</p>}
  {rows.length?<div className="ev-fin-list">{rows.map(row=>{
   const price=priceCentsOf(row.price),cost=row.sheet?.current_cost_cents??null;
   const margin=cost===null?null:marginPercent(price,cost),gain=cost===null||price===null?null:price-BigInt(cost);
   const openable=Boolean(row.sheet)||(canEdit&&row.count>0);
   const body=<>
    <span className="ev-fin-row-name"><b>Talla {row.size}</b><small>{row.count} {row.count===1?'modelo activo':'modelos activos'}</small></span>
    <dl className="ev-fin-nums">
     <div><dt>Precio/doc.</dt><dd>{price===null?'—':formatBs(price)}</dd></div>
     <div><dt>Costo/doc.</dt><dd>{cost===null?'—':formatBs(BigInt(cost))}</dd></div>
     <div><dt>Ganancia/doc.</dt><dd>{gain===null?'—':formatBs(gain)}</dd></div>
    </dl>
    <span className="ev-fin-row-margin">
     <span className="ev-fin-margin-line"><MarginStatus margin={margin}/>{margin!==null?<b>{pct(margin)}</b>:openable&&canEdit?<span className="ev-fin-open">Crear ficha <UiIcon name="chevron"/></span>:null}</span>
     {margin!==null&&<MarginBar margin={margin}/>}
     {cost!==null&&row.others.map(o=><small key={o.price}>{o.count} {o.count===1?'modelo':'modelos'} a {formatBs(priceCentsOf(o.price)??0n)}: margen {pct(marginPercent(priceCentsOf(o.price),cost))}</small>)}
    </span>
   </>;
   return openable?<button type="button" key={row.size} className="ev-fin-row" onClick={()=>onOpen(row.size)} aria-label={'Talla '+row.size+': '+(row.sheet?'abrir ficha de costo':'crear ficha de costo')}>{body}</button>
    :<div key={row.size} className="ev-fin-row is-static">{body}</div>;
  })}</div>:<Empty title="Sin tallas" detail="Registra productos para crear sus fichas de costo."/>}
  <p className="small-note">Todo por docena. Margen = ganancia ÷ precio de venta. La línea oscura de cada barra es la meta de {META} %. El costo usa el precio vigente de la tela. Si algunos modelos de la talla tienen otro precio, se muestra aparte su margen.</p>
  {overview.history.length>0&&<details className="ev-fin-history"><summary>Cambios recientes de fichas</summary>
   <ul>{overview.history.map(h=><li key={h.size_label+':'+h.version}><b>Talla {h.size_label} · versión {h.version}</b> {formatBs(BigInt(h.cost_cents))} por docena con tela a {formatBs(BigInt(h.fabric_price_cents))}<small>{displayDate(h.created_at)}</small></li>)}</ul>
  </details>}
 </>;
}

function SheetEditor({row,overview,canEdit,onBack,onSaved,onConflict}){
 const {ask}=useConfirmation();
 const initial=useMemo(()=>row.sheet?draftFromSheet(row.sheet):{meters:'',units:'',colors:'',models:'',items:NEW_SHEET_ITEMS.map(i=>({...i}))},[row.sheet]);
 const [draft,setDraft]=useState(initial),[tryPrice,setTryPrice]=useState(''),[tried,setTried]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(null);
 const dirty=JSON.stringify(draft)!==JSON.stringify(initial);
 const readOnly=!canEdit;
 function update(change){requestId.current=null;setError('');setDraft(d=>({...d,...change}));}
 function updateItem(index,change){update({items:draft.items.map((item,i)=>i===index?{...item,...change}:item)});}
 const {errors,sheet}=sheetFromDraft(draft);
 const fabricCents=overview.fabric?.price_cents??null;
 const cost=sheet&&fabricCents?dozenCostCents({meterCm:sheet.meterCm,units:sheet.units,colors:sheet.colors,items:sheet.items,priceCents:fabricCents}):null;
 const price=priceCentsOf(row.price);
 const margin=cost===null?null:marginPercent(price,cost);
 const breakdown=sheet&&fabricCents?unitBreakdown(sheet,fabricCents):null;
 const perModel=breakdown?.perModel??null;
 const target=cost===null?null:targetPriceCents(cost);
 const tryCents=parseHundredths(tryPrice);
 const others=overview.sheets.filter(s=>s.size_label!==row.size);
 const history=overview.history.filter(h=>h.size_label===row.size);
 const show=(key,value)=>(tried||String(value??'').trim()!=='')&&errors[key];
 // Valores parciales para explicar la cuenta mientras se escribe.
 const cmPart=parseHundredths(draft.meters),unitsPart=parseCount(draft.units),colorsPart=parseCount(draft.colors,1,100),modelsPart=parseCount(draft.models,1,100);
 const cutUnits=unitsPart&&colorsPart?unitsPart*colorsPart:null;
 async function save(){
  setTried(true);setError('');
  if(!sheet){setError('Revisa los datos marcados.');return;}
  if(!fabricCents){setError('Registra primero el precio de la tela.');return;}
  const before=row.sheet?.current_cost_cents??null;
  if(!await ask({severity:'warning',title:'Guardar ficha de talla '+row.size,
   message:'Vale desde hoy para los '+row.count+' modelos talla '+row.size+'. Las fichas anteriores quedan en el historial y Estadísticas usará este costo.',
   facts:[{label:'Costo por docena',value:formatBs(cost)+(before!==null?' (antes '+formatBs(BigInt(before))+')':'')},{label:'Margen',value:pct(margin)}],
   confirmLabel:'Guardar ficha'}))return;
  if(!requestId.current)requestId.current=uuid();
  setBusy(true);
  try{
   const result=await saveSizeCostSheet({size:row.size,sheet:sheetPayload(sheet),expectedVersion:row.sheet?.version??0,requestId:requestId.current});
   requestId.current=null;
   await onSaved('Ficha de talla '+row.size+' guardada · '+formatBs(BigInt(result.cost_cents))+' por docena.');
  }catch(e){
   if(e.code==='40001'){setError(e.message+'. Se recargaron los datos.');await onConflict();}
   else setError(e.message);
  }finally{setBusy(false);}
 }
 async function back(){
  if(dirty&&!readOnly&&!await ask({severity:'warning',title:'Descartar cambios',message:'Lo que escribiste en esta ficha todavía no se guardó.',confirmLabel:'Descartar'}))return;
  onBack();
 }
 const inputProps=(key,label)=>({id:'ev-fin-'+key,inputMode:key==='meters'?'decimal':'numeric',value:draft[key],disabled:readOnly||busy,
  'aria-invalid':show(key,draft[key])?true:undefined,'aria-describedby':show(key,draft[key])?'ev-fin-'+key+'-error':undefined,
  onChange:e=>update({[key]:e.target.value}),'aria-label':label});
 return <div className="ev-finance ev-fin-sheet">
  <button type="button" className="ev-section-link ev-fin-back" onClick={back}><span aria-hidden="true">←</span> Costos por talla</button>
  <header className="ev-fin-sheet-head">
   <div><p className="eyebrow">FINANZAS · FICHA DE COSTO</p><h1>Talla {row.size}</h1>
    <p className="description">Vale para los <b>{row.count} modelos talla {row.size}</b>{price!==null&&<> · precio <b>{formatBs(price)} por docena</b></>}{!row.sheet&&<> · <span className="ev-fin-badge is-none">Todavía sin ficha</span></>}</p></div>
   {!readOnly&&others.length>0&&<label className="field ev-fin-copy"><span className="field-label">Copiar de otra talla</span>
    <select value="" disabled={busy} onChange={e=>{const other=others.find(s=>s.size_label===e.target.value);if(other)update(draftFromSheet(other));}}>
     <option value="">Elegir…</option>{others.map(s=><option key={s.size_label} value={s.size_label}>Talla {s.size_label}</option>)}
    </select></label>}
  </header>
  {readOnly&&<Notice>Solo lectura: para cambiar la ficha hace falta «Editar fichas y compras de tela».</Notice>}
  {!fabricCents&&<Notice type="error">Registra primero el precio de la tela en «Precio de la tela».</Notice>}
  <div className="ev-fin-sheet-grid">
   <div className="ev-fin-stack">
    <section className="surface pad ev-fin-card" aria-labelledby="ev-fin-cut">
     <div className="ev-fin-card-head"><h2 id="ev-fin-cut">Tela y corte</h2><small>El precio por metro útil ya descuenta la pérdida de cada rollo</small></div>
     <div className="ev-fin-lines"><div><span>Tela · precio por metro útil</span><b>{fabricCents?formatBs(BigInt(fabricCents)):'—'}</b></div></div>
     <div className="ev-fin-cut-grid">
      {[['meters','Metros por color','Ej. 6,5'],['units','Prendas por color','Ej. 18'],['colors','Colores en el corte','Ej. 10'],['models','Modelos en el corte','Ej. 3']].map(([key,label,placeholder])=>
       <label key={key} className="field"><span className="field-label">{label}</span><input {...inputProps(key,label)} placeholder={placeholder}/>
        {show(key,draft[key])&&<small id={'ev-fin-'+key+'-error'} className="form-error">{errors[key]}</small>}</label>)}
     </div>
     <p className="ev-fin-explain" aria-live="polite">{cmPart&&unitsPart&&fabricCents?<>{hundredthsText(cmPart)} m ÷ {unitsPart} prendas × {formatBs(BigInt(fabricCents))} = <b>{bsApprox(Number(cmPart)*fabricCents/(100*unitsPart))}</b> de tela por prenda</>:'Escribe los metros y las prendas por color.'}</p>
     {cutUnits&&modelsPart&&<p className="small-note">Este corte da {colorsPart} colores × {unitsPart} = {cutUnits} prendas: {unitsText(cutUnits/modelsPart)} de cada modelo.</p>}
    </section>
    <section className="surface pad ev-fin-card" aria-labelledby="ev-fin-items">
     <div className="ev-fin-card-head"><h2 id="ev-fin-items">Insumos y procesos</h2><small>«Por corte» se reparte entre todas las prendas del corte</small></div>
     {draft.items.map((item,i)=>{const amount=parseHundredths(item.amount);
      return <div className="ev-fin-item" key={i}>
       <label className="field ev-fin-item-name"><span className="field-label">Concepto</span><input value={item.name} maxLength={60} disabled={readOnly||busy} aria-invalid={show('name'+i,item.name)?true:undefined} onChange={e=>updateItem(i,{name:e.target.value})}/></label>
       <label className="field"><span className="field-label">Monto (Bs)</span><input inputMode="decimal" value={item.amount} disabled={readOnly||busy} aria-invalid={show('amount'+i,item.amount)?true:undefined} onChange={e=>updateItem(i,{amount:e.target.value})}/></label>
       <label className="field"><span className="field-label">Se paga</span><select value={item.per} disabled={readOnly||busy} onChange={e=>updateItem(i,{per:e.target.value})}>{ITEM_PER.map(([per,label])=><option key={per} value={per}>{label}</option>)}</select></label>
       {!readOnly&&<button type="button" className="ev-icon-button" disabled={busy} aria-label={'Quitar '+(item.name||'costo')} onClick={()=>update({items:draft.items.filter((_,k)=>k!==i)})}><UiIcon name="close"/></button>}
       <small className={'ev-fin-item-out'+(amount===null?' is-warn':'')}>{amount===null?(show('amount'+i,item.amount)?errors['amount'+i]:'Escribe el monto.'):
        item.per==='prenda'?'= '+formatBs(amount)+' por prenda':item.per==='docena'?'= '+formatBs(amount)+' ÷ 12 = '+bsApprox(Number(amount)/12)+' por prenda':
        cutUnits?'= '+formatBs(amount)+' ÷ '+cutUnits+' prendas del corte = '+bsApprox(Number(amount)/cutUnits)+' por prenda':'Completa el corte para repartir este costo.'}</small>
       {show('name'+i,item.name)&&<small className="form-error ev-fin-item-out">{errors['name'+i]}</small>}
      </div>;})}
     {!readOnly&&draft.items.length<MAX_SHEET_ITEMS&&<button type="button" className="button button-outline ev-fin-add" disabled={busy} onClick={()=>update({items:[...draft.items,{name:'',amount:'',per:'prenda'}]})}>＋ Agregar costo (estampado, bordado, transporte…)</button>}
    </section>
   </div>
   <aside className="surface pad ev-fin-card ev-fin-result" aria-labelledby="ev-fin-res">
    <h2 id="ev-fin-res">Resultado</h2>
    <div className="ev-fin-result-top">
     <div><span>Por prenda</span><b>{cost===null?'—':bsApprox(Number(cost)/12)}</b></div>
     <div><span>Por docena</span><b>{cost===null?'—':formatBs(cost)}</b></div>
     <div><span>Un modelo{perModel!==null?' ('+unitsText(perModel)+')':''}</span><b>{cost===null||perModel===null?'—':bsApprox(Number(cost)/12*perModel)}</b></div>
    </div>
    <div className="ev-fin-lines">
     <div><span>Precio de venta (docena)</span><b>{price===null?'—':formatBs(price)}</b></div>
     <div><span>− Costo (docena)</span><b>{cost===null?'—':'− '+formatBs(cost)}</b></div>
    </div>
    <div className="ev-fin-big"><span>Ganancia bruta por docena</span><b>{cost===null||price===null?'—':formatBs(price-cost)}</b></div>
    <div className="ev-fin-row-margin"><span className="ev-fin-margin-line">{cost===null?<span className="ev-fin-badge is-none">Faltan datos</span>:<MarginStatus margin={margin}/>}<b>{pct(margin)}</b></span>{margin!==null&&<MarginBar margin={margin}/>}</div>
    {cost!==null&&price!==null&&perModel!==null&&<div className="ev-fin-lines"><div><span>Ganancia por modelo ({unitsText(perModel)} prendas del corte)</span><b>{bsApprox(Number(price-cost)/12*perModel)}</b></div></div>}
    <p className="ev-fin-explain">{cost===null?'Completa los datos marcados para calcular.':price===null?'Esta talla no tiene modelos activos con precio: el margen se verá cuando los haya.':margin>=META?<>Ganas <b>{pct(margin)}</b> sobre lo que vendes. Para mantener {META} % podrías vender desde <b>{formatBs(target)}</b> por docena.</>:
     <>Para ganar {META} % habría que vender a <b>{formatBs(target)}</b> por docena o bajar el costo en <b>{formatBs(cost-(price*BigInt(100-META)/100n))}</b> por docena.</>}</p>
    {cost!==null&&row.others.length>0&&<p className="small-note">{row.others.map(o=>o.count+(o.count===1?' modelo':' modelos')+' a '+formatBs(priceCentsOf(o.price)??0n)+': margen '+pct(marginPercent(priceCentsOf(o.price),cost))).join(' · ')}</p>}
    <label className="field"><span className="field-label">Probar otro precio por docena</span><input inputMode="decimal" value={tryPrice} placeholder="Ej. 420" onChange={e=>setTryPrice(e.target.value)}/></label>
    {cost!==null&&tryCents!==null&&tryCents>0n&&<p className={'ev-fin-explain'+(marginPercent(tryCents,cost)<META?' is-warn':'')} aria-live="polite">Con {formatBs(tryCents)}: ganancia {formatBs(tryCents-cost)} por docena · margen {pct(marginPercent(tryCents,cost))}</p>}
    <p className="small-note">No incluye gastos del negocio, ayudante ni reparto a socios: eso se descuenta en el resultado del mes.</p>
   </aside>
   <section className="surface pad ev-fin-card ev-fin-hist-card" aria-labelledby="ev-fin-hist">
    <h2 id="ev-fin-hist">Historial de la ficha</h2>
    {history.length?<ul className="ev-fin-hist-list">{history.map(h=><li key={h.version}><b>Versión {h.version} · {formatBs(BigInt(h.cost_cents))} por docena</b><small>{displayDate(h.created_at)} · tela a {formatBs(BigInt(h.fabric_price_cents))}</small></li>)}</ul>:<p className="small-note">Se crea al guardar por primera vez.</p>}
    <p className="small-note">Cada versión vale desde su fecha. Si cambia el precio de la tela, el costo vigente se recalcula con el precio nuevo.</p>
   </section>
  </div>
  {!readOnly&&<div className="ev-sticky-actions ev-fin-sticky" aria-label="Resultado y guardado de la ficha">
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="ev-sticky-summary"><span>Costo/doc. <b>{cost===null?'—':formatBs(cost)}</b></span><small>Margen <b>{pct(margin)}</b></small></div>
   <button type="button" className="button button-outline" disabled={busy} onClick={back}>Cancelar</button>
   <button type="button" className="button button-primary" disabled={busy||!fabricCents||(tried&&!sheet)} onClick={save}>{busy?'Guardando…':'Guardar ficha'}</button>
  </div>}
 </div>;
}

function FabricView({overview,rows,canEdit,onSaved}){
 const {ask}=useConfirmation();
 const lastLoss=overview.last_loss_meters===null||overview.last_loss_meters===undefined?'':hundredthsText(metersToCm(overview.last_loss_meters)??0n);
 const blank={mode:'purchase',rolls:'',label:'',paid:'',loss:lastLoss,measured:false,measuredMeters:'',applied:true,manual:'',note:''};
 const [form,setForm]=useState(blank),[busy,setBusy]=useState(false),[error,setError]=useState(''),[tried,setTried]=useState(false);
 const requestId=useRef(null);
 const set=change=>{requestId.current=null;setError('');setForm(f=>({...f,...change}));};
 const current=overview.fabric?.price_cents??null;
 const purchase=form.mode==='purchase';
 const rolls=parseCount(form.rolls,1,1000),labelCm=parseHundredths(form.label),paid=parseHundredths(form.paid),lossCm=parseHundredths(form.loss),measuredCm=parseHundredths(form.measuredMeters);
 const calc=purchase?fabricPrice({rolls,labelCm,paidCents:paid,lossCm:form.measured?null:lossCm,measuredCm:form.measured?measuredCm:null}):null;
 const manual=parseHundredths(form.manual);
 const next=purchase?calc?.priceCents??null:manual&&manual>0n?manual:null;
 const applied=purchase?form.applied:true;
 const change=next!==null&&current?Number((next-BigInt(current))*10000n/BigInt(current))/100:null;
 const note=form.note.trim();
 const invalid=key=>tried||String(form[key]??'').trim()!=='';
 const problems=[];
 if(purchase){
  if(rolls===null)problems.push('Rollos: número entero desde 1.');
  if(labelCm===null||labelCm<=0n)problems.push('Metros según etiqueta: número mayor que 0.');
  if(paid===null||paid<=0n)problems.push('Total pagado en Bs.');
  if(form.measured?measuredCm===null||measuredCm<=0n:lossCm===null)problems.push(form.measured?'Metros medidos: número mayor que 0.':'Pérdida por rollo en metros (0 si no hubo).');
  if(calc&&calc.priceCents===null&&calc.usefulCm!==null)problems.push('La pérdida no puede ser mayor que los metros comprados.');
 }else if(next===null)problems.push('Precio por metro en Bs.');
 if(note.length>200)problems.push('Nota: hasta 200 letras.');
 const impact=overview.sheets.map(sheet=>{
  const row=rows.find(r=>r.size===sheet.size_label),price=priceCentsOf(row?.price);
  const items=(sheet.items??[]).map(i=>({...i,amount_cents:BigInt(i.amount_cents)}));
  const newCost=next===null?null:dozenCostCents({meterCm:metersToCm(sheet.meters_per_color),units:sheet.units_per_color,colors:sheet.colors,items,priceCents:next});
  return {size:sheet.size_label,now:marginPercent(price,sheet.current_cost_cents),then:newCost===null?null:marginPercent(price,newCost),target:newCost===null?null:targetPriceCents(newCost)};
 });
 const lowNow=impact.filter(i=>i.now!==null&&i.now<META).length,lowThen=impact.filter(i=>i.then!==null&&i.then<META).length;
 async function save(){
  setTried(true);setError('');
  if(problems.length){setError(problems.join(' '));return;}
  const facts=purchase?[{label:'Compra',value:rolls+' rollos · '+hundredthsText(labelCm)+' m de etiqueta · '+formatBs(paid)},{label:'Metros útiles',value:hundredthsText(calc.usefulCm)+' m'},{label:'Precio por metro útil',value:formatBs(next)}]:[{label:'Precio por metro útil',value:formatBs(next)}];
  if(!await ask({severity:'warning',title:purchase?'Guardar compra de tela':'Guardar precio de la tela',
   message:applied?'El precio de la tela cambia desde hoy en todas las fichas y Estadísticas usará los costos nuevos.':'Se guarda la compra sin cambiar el precio vigente de la tela.',facts,confirmLabel:'Guardar'}))return;
  if(!requestId.current)requestId.current=uuid();
  const entry=purchase?{kind:'purchase',rolls,label_meters:Number(labelCm)/100,paid_cents:Number(paid),applied,
   ...(form.measured?{measured_meters:Number(measuredCm)/100}:{loss_meters_per_roll:Number(lossCm)/100}),...(note?{note}:{})}
   :{kind:'manual',price_cents:Number(next),...(note?{note}:{})};
  setBusy(true);
  try{
   const result=await recordFabricPrice(entry,requestId.current);
   requestId.current=null;setForm({...blank,loss:form.loss||blank.loss});setTried(false);
   await onSaved(result.applied?'Nuevo precio de la tela: '+formatBs(BigInt(result.price_cents))+' por metro útil. Las fichas se recalcularon.':'Compra guardada sin cambiar el precio vigente.');
  }catch(e){setError(e.message);}
  finally{setBusy(false);}
 }
 return <>
  <div className="ev-fin-sheet-grid">
   <div className="ev-fin-stack">
    <section className="surface pad ev-fin-card" aria-labelledby="ev-fin-now">
     <div className="ev-fin-card-head"><h2 id="ev-fin-now">Tela</h2><span className="ev-fin-badge is-ok">{overview.sheets.length} {overview.sheets.length===1?'ficha la usa':'fichas la usan'}</span></div>
     <div className="ev-fin-lines">
      <div><span>Precio actual por metro útil</span><b>{current?formatBs(BigInt(current)):'Sin registrar'}</b></div>
      <div><span>Vigente desde</span><b>{overview.fabric?displayDate(overview.fabric.since):'—'}</b></div>
      <div><span>Pérdida promedio por rollo (última compra)</span><b>{lastLoss?lastLoss+' m':'—'}</b></div>
     </div>
     <p className="small-note">Los colores se acaban y se reponen en compras distintas; cada compra actualiza el precio desde su fecha. Las fichas guardadas conservan su historial.</p>
    </section>
    {canEdit?<form className="surface pad ev-fin-card" aria-labelledby="ev-fin-buy" noValidate onSubmit={e=>{e.preventDefault();save();}}>
     <h2 id="ev-fin-buy">Registrar</h2>
     <div className="ev-fin-mode" role="radiogroup" aria-label="Tipo de registro">
      {[['purchase','Compra de rollos'],['manual','Precio sin compra']].map(([mode,label])=><label key={mode} className="ev-role-option"><input type="radio" name="ev-fin-mode" checked={form.mode===mode} disabled={busy} onChange={()=>set({mode})}/><span><b>{label}</b><small>{mode==='purchase'?'Calcula el precio por metro útil con lo que pagaste.':'Escribe el precio por metro útil si no tienes la compra a mano.'}</small></span></label>)}
     </div>
     {purchase?<>
      <div className="ev-fin-cut-grid">
       <label className="field"><span className="field-label">Rollos comprados</span><input inputMode="numeric" value={form.rolls} disabled={busy} aria-invalid={invalid('rolls')&&rolls===null?true:undefined} onChange={e=>set({rolls:e.target.value})}/></label>
       <label className="field"><span className="field-label">Metros según etiqueta (suma)</span><input inputMode="decimal" value={form.label} disabled={busy} aria-invalid={invalid('label')&&labelCm===null?true:undefined} onChange={e=>set({label:e.target.value})}/></label>
       <label className="field"><span className="field-label">Total pagado (Bs)</span><input inputMode="decimal" value={form.paid} disabled={busy} aria-invalid={invalid('paid')&&paid===null?true:undefined} onChange={e=>set({paid:e.target.value})}/></label>
       <label className="field"><span className="field-label">Pérdida promedio por rollo (m)</span><input inputMode="decimal" value={form.loss} disabled={busy||form.measured} aria-invalid={!form.measured&&invalid('loss')&&lossCm===null?true:undefined} onChange={e=>set({loss:e.target.value})}/></label>
      </div>
      <label className="ev-fin-check"><input type="checkbox" checked={form.measured} disabled={busy} onChange={e=>set({measured:e.target.checked})}/><span>Medí los rollos: usar los metros reales en vez del promedio de pérdida</span></label>
      {form.measured&&<label className="field"><span className="field-label">Metros reales medidos (útiles)</span><input inputMode="decimal" value={form.measuredMeters} disabled={busy} onChange={e=>set({measuredMeters:e.target.value})}/></label>}
      <label className="ev-fin-check"><input type="checkbox" checked={form.applied} disabled={busy} onChange={e=>set({applied:e.target.checked})}/><span>Actualizar el precio de la tela desde hoy en todas las fichas</span></label>
     </>:<label className="field"><span className="field-label">Precio por metro útil (Bs)</span><input inputMode="decimal" value={form.manual} disabled={busy} onChange={e=>set({manual:e.target.value})}/></label>}
     <label className="field"><span className="field-label">Nota (opcional)</span><input value={form.note} maxLength={200} disabled={busy} placeholder="Proveedor, color…" onChange={e=>set({note:e.target.value})}/></label>
    </form>:<Notice>Solo lectura: para registrar compras de tela hace falta «Editar fichas y compras de tela».</Notice>}
   </div>
   <div className="ev-fin-stack">
    {canEdit&&<section className="surface pad ev-fin-card" aria-labelledby="ev-fin-calc">
     <h2 id="ev-fin-calc">La cuenta</h2>
     {purchase?(calc?.priceCents?<div className="ev-fin-lines">
      {form.measured?<><div><span>Metros reales medidos</span><b>{hundredthsText(measuredCm)} m útiles</b></div><div><span>Según etiqueta decían</span><b>{hundredthsText(labelCm)} m</b></div></>
       :<><div><span>Metros según etiqueta</span><b>{hundredthsText(labelCm)} m</b></div><div><span>− Pérdida: {rolls} rollos × {hundredthsText(lossCm)} m</span><b>− {hundredthsText(BigInt(rolls)*lossCm)} m</b></div><div><span>= Metros útiles</span><b>{hundredthsText(calc.usefulCm)} m</b></div></>}
      <div><span>{formatBs(paid)} ÷ {hundredthsText(calc.usefulCm)} m</span><b>{formatBs(calc.priceCents)} por metro útil</b></div>
      {current&&<div className="ev-fin-total"><span>Antes {formatBs(BigInt(current))}</span><b>{change>=0?'+':'−'}{Math.abs(change).toFixed(1).replace('.',',')} %</b></div>}
      <p className="small-note">Por etiqueta saldría {bsApprox(Number(paid)*100/Number(labelCm))} el metro; el costo real es mayor porque una parte de cada rollo no se puede usar.</p>
     </div>:<p className="small-note">Completa rollos, metros y total pagado para ver la cuenta.</p>)
     :next!==null?<div className="ev-fin-lines"><div><span>Nuevo precio por metro útil</span><b>{formatBs(next)}</b></div>{current&&<div className="ev-fin-total"><span>Antes {formatBs(BigInt(current))}</span><b>{change>=0?'+':'−'}{Math.abs(change).toFixed(1).replace('.',',')} %</b></div>}</div>:<p className="small-note">Escribe el precio por metro útil.</p>}
    </section>}
    {canEdit&&impact.length>0&&<section className="surface pad ev-fin-card" aria-labelledby="ev-fin-imp">
     <div className="ev-fin-card-head"><h2 id="ev-fin-imp">Efecto en los márgenes</h2>{next!==null&&<small>Bajo la meta: {lowNow} ahora → {lowThen} con este precio</small>}</div>
     <div className="table-scroll"><table className="ev-size-table ev-fin-table"><thead><tr><th>Talla</th><th>Ahora</th><th>Con este precio</th><th>Para {META} %</th></tr></thead>
      <tbody>{impact.map(i=><tr key={i.size}><td>Talla {i.size}</td><td>{pct(i.now)}</td><td><b className={i.then!==null&&i.then<META?'ev-fin-warn':''}>{pct(i.then)}</b></td><td>{i.target===null?'—':formatBs(i.target)}</td></tr>)}</tbody></table></div>
     {!applied&&<p className="small-note">Con «Actualizar el precio» desmarcado la compra se guarda pero los márgenes no cambian.</p>}
    </section>}
    <section className="surface pad ev-fin-card" aria-labelledby="ev-fin-prev">
     <h2 id="ev-fin-prev">Precios anteriores</h2>
     {overview.fabric_history.length?<ul className="ev-fin-hist-list">{overview.fabric_history.map(h=><li key={h.id}><b>{formatBs(BigInt(h.price_cents))} por metro útil{h.applied?'':' · no cambió el precio'}</b>
      <small>{displayDate(h.recorded_at)} · {h.kind==='manual'?'precio sin compra':h.rolls+' rollos · '+metersText(h.label_meters)+' de etiqueta · '+formatBs(BigInt(h.paid_cents))+' pagados · '+(h.measured_meters!==null&&h.measured_meters!==undefined?metersText(h.measured_meters)+' medidos':'pérdida '+metersText(h.loss_meters_per_roll)+' por rollo')}{h.note?' · '+h.note:''}</small></li>)}</ul>
      :<p className="small-note">Todavía no hay compras ni precios registrados.</p>}
    </section>
   </div>
  </div>
  {canEdit&&<div className="ev-sticky-actions ev-fin-sticky" aria-label="Precio y guardado">
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="ev-sticky-summary"><span>Precio por metro útil <b>{next===null?'—':formatBs(next)}</b></span><small>{next===null?'Faltan datos':current?'Antes '+formatBs(BigInt(current)):'Primer precio'}</small></div>
   <button type="button" className="button button-primary" disabled={busy||(tried&&problems.length>0)} onClick={save}>{busy?'Guardando…':purchase?'Guardar compra':'Guardar precio'}</button>
  </div>}
 </>;
}
