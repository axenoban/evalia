'use client';
// Productos → «Cargar llegada» y «Conteo de feria» (15-12-2026). Una sola operación de stock para varios modelos.
// El costo por docena solo lo ve y escribe el propietario (RLS + servidor); el administrador carga sin ver costos.

import {useEffect,useMemo,useRef,useState} from 'react';
import {loadDaySummary,loadModelCosts} from '../lib/api.js';
import {arrivalPlan,arrivalText,batchItems,countPlan,dozensText,groupLabel} from '../lib/stock-batch.js';
import {formatAvailableDozens} from '../lib/dashboard-presentation.js';
import {normalizeSize,productSizes} from '../lib/product-data.js';
import {matchesSearch} from '../lib/search-text.js';
import {boliviaDay} from '../lib/record-date-filters.js';
import {centsFromBs,formatBs} from '../lib/domain.js';
import {useConfirmation} from './confirmation-dialog.jsx';
import {Field,Notice,uuid} from './ui-common.jsx';
import {UiIcon} from './brand.jsx';

const COST=/^\d{1,6}(?:[.,]\d{1,2})?$/;
const sortModels=list=>[...list].sort((a,b)=>a.name.localeCompare(b.name,'es')||String(a.size_label).localeCompare(String(b.size_label),'es'));
function Filters({sizes,size,setSize,search,setSearch,label}){
 return <div className="ev-stock-tool-filters">
  <label className="search"><span aria-hidden="true">⌕</span><input type="search" aria-label={label} placeholder="Buscar modelo…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
  <div className="ev-booking-sizes" role="group" aria-label="Talla">{['all',...sizes].map(v=><button type="button" key={v} className={'pill'+(size===v?' active':'')} aria-pressed={size===v} onClick={()=>setSize(v)}>{v==='all'?'Todas':v}</button>)}</div>
 </div>;
}
function GroupTotals({groups,units,value,extra}){
 return <div className="ev-stock-totals" role="status" aria-live="polite">
  <div className="ev-stock-total-main"><span>Total</span><strong>{dozensText(units)}</strong><small>{units} prendas{value!==undefined?' · '+formatBs(value)+' a precio de lista':''}</small></div>
  {groups.map(g=><div key={g.group}><span>{g.label}</span><strong>{dozensText(g.units)}</strong><small>{g.models} {g.models===1?'modelo':'modelos'}</small></div>)}
  {extra}
 </div>;
}

export function StockArrival({data,onSave,onRegisterModel,busy,canSeeCosts=false}){
 const {ask}=useConfirmation();
 const models=useMemo(()=>sortModels(data.models.filter(m=>m.is_active)),[data.models]);
 const sizes=useMemo(()=>productSizes(models),[models]);
 const [rows,setRows]=useState({}),[search,setSearch]=useState(''),[size,setSize]=useState('all'),[error,setError]=useState(''),[hint,setHint]=useState('');
 const [costs,setCosts]=useState(null),[costDrafts,setCostDrafts]=useState({}),[today,setToday]=useState(null);
 const requestIds=useRef(new Map());
 useEffect(()=>{let live=true;loadDaySummary().then(d=>{if(live)setToday(d?.arrivals??null);}).catch(()=>{if(live)setToday(null);});return ()=>{live=false;};},[data]);
 useEffect(()=>{
  if(!canSeeCosts)return;
  let live=true;
  loadModelCosts().then(map=>{if(live)setCosts(map);}).catch(e=>{if(live){setCosts(new Map());setError(e.message);}});
  return ()=>{live=false;};
 },[canSeeCosts,data]);
 const plan=useMemo(()=>arrivalPlan(models,data.stock,rows),[models,data.stock,rows]);
 const costChanges=useMemo(()=>{
  if(!canSeeCosts||!costs)return {items:[],errors:[]};
  const items=[],errors=[];
  for(const [id,text] of Object.entries(costDrafts)){
   const model=models.find(m=>m.id===id);if(!model)continue;
   const raw=String(text).trim(),prev=costs.get(id);
   if(!raw){if(prev!==undefined)items.push({modelId:id,costDozen:null});continue;}
   if(!COST.test(raw)){errors.push(model.name+': costo inválido (ej. 240 o 240,50).');continue;}
   const value=Number(raw.replace(',','.'));
   if(value!==prev)items.push({modelId:id,costDozen:value});
  }
  return {items,errors};
 },[canSeeCosts,costs,costDrafts,models]);
 const visible=models.filter(m=>rows[m.id]?.dozens||rows[m.id]?.units||((size==='all'||normalizeSize(m.size_label)===size)&&matchesSearch(m.name+' '+m.size_label,search)));
 const shown=search||size!=='all'?visible:visible.slice(0,60);
 function change(id,key,value){setError('');setHint('');requestIds.current.clear();setRows(r=>({...r,[id]:{...r[id],[key]:value}}));}
 async function save(){
  setError('');setHint('');
  const problems=[...plan.errors,...costChanges.errors];
  if(problems.length){setError(problems.join(' '));return;}
  if(!plan.lines.length&&!costChanges.items.length){setError('Escribe las docenas que llegaron de al menos un modelo.');return;}
  if(!await ask({severity:'warning',title:'Guardar llegada',message:'Se sumará al stock libre de cada modelo. Coteja los totales con la nota del proveedor antes de confirmar.',
   facts:[...(plan.lines.length?[{label:'Modelos',value:String(plan.lines.length)},{label:'Total',value:dozensText(plan.units)+' ('+plan.units+' prendas)'},...plan.groups.map(g=>({label:g.label,value:dozensText(g.units)}))]:[]),
    ...(costChanges.items.length?[{label:'Costos a guardar',value:String(costChanges.items.length)}]:[])],
   confirmLabel:'Guardar llegada'}))return;
  const items=batchItems(plan.lines,'add',requestIds.current,uuid);
  const ok=await onSave({items,costs:costChanges.items,success:plan.lines.length?'Llegada guardada: '+plan.units+' prendas en '+plan.lines.length+(plan.lines.length===1?' modelo.':' modelos.'):'Costos guardados.'});
  if(ok){requestIds.current.clear();setRows({});setCostDrafts({});setHint(plan.lines.length?'Llegada registrada. El total de hoy se actualizó abajo.':'Costos actualizados.');}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(arrivalText(plan,boliviaDay(new Date())));setHint('Resumen copiado.');}catch{setHint('No se pudo copiar en este navegador.');}
 }
 return <section className="surface pad ev-stock-tool" aria-label="Cargar llegada">
  <header className="ev-stock-tool-head"><div><h2><span className="ev-head-icon" aria-hidden="true"><UiIcon name="arrival"/></span> Cargar llegada</h2>
   <p className="small-note">Escribe lo que llegó de cada modelo (docenas y, si hay, prendas sueltas). Revisa los totales por talla contra la nota del proveedor y guarda todo junto.</p></div>
   {onRegisterModel&&<button type="button" className="button button-outline" disabled={busy} onClick={onRegisterModel}>＋ Modelo nuevo</button>}
  </header>
  <Filters sizes={sizes} size={size} setSize={setSize} search={search} setSearch={setSearch} label="Buscar modelo de la llegada"/>
  <div className="ev-stock-rows" role="list">
   {shown.map(m=>{const r=rows[m.id]??{},s=data.stock[m.id]??{},cost=costs?.get(m.id);
    return <div className={'ev-stock-row'+(r.dozens||r.units?' has-value':'')} role="listitem" key={m.id}>
     <span className="ev-stock-row-name"><strong>{m.name}</strong><small>Talla {m.size_label} · {formatBs(centsFromBs(m.price_dozen_bs))}/doc. · libres {formatAvailableDozens(Number(s.available??0))}</small></span>
     <span className="ev-stock-row-inputs">
      <label><span>Docenas</span><input inputMode="numeric" value={r.dozens??''} disabled={busy||s.blocked} aria-label={'Docenas que llegaron de '+m.name+' '+m.size_label} onChange={e=>change(m.id,'dozens',e.target.value.replace(/\D/g,''))}/></label>
      <label><span>Sueltas</span><input inputMode="numeric" value={r.units??''} disabled={busy||s.blocked} aria-label={'Prendas sueltas de '+m.name+' '+m.size_label} onChange={e=>change(m.id,'units',e.target.value.replace(/\D/g,''))}/></label>
      {canSeeCosts&&<label className="ev-stock-cost"><span>Costo/doc.</span><input inputMode="decimal" value={costDrafts[m.id]??(cost===undefined?'':String(cost))} disabled={busy||!costs} placeholder="Bs" aria-label={'Costo por docena de '+m.name+' '+m.size_label} onChange={e=>{setError('');setCostDrafts(d=>({...d,[m.id]:e.target.value}));}}/></label>}
     </span>
    </div>;})}
   {!shown.length&&<p className="muted">Ningún modelo coincide. Si es nuevo, regístralo con «＋ Modelo nuevo»: su stock inicial cuenta como llegada de hoy.</p>}
   {shown.length<visible.length&&<p className="small-note">Se muestran {shown.length} de {visible.length}. Busca por nombre o talla para ver el resto.</p>}
  </div>
  <GroupTotals groups={plan.groups} units={plan.units} value={plan.value}/>
  {plan.lines.length>0&&<div className="ev-stock-copy"><button type="button" className="button button-outline" onClick={copy}>Copiar resumen</button></div>}
  {hint&&<p className="small-note" role="status">{hint}</p>}
  {/* UX-3 (U4): sin lista con desplazamiento propio; el total y «Guardar» quedan fijos abajo al desplazar la página. */}
  <div className="ev-sticky-actions" aria-label="Total y guardado de la llegada">
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="ev-sticky-summary"><span>Total</span><strong>{dozensText(plan.units)}</strong><small>{plan.units} prendas{plan.value!==undefined?' · '+formatBs(plan.value):''}</small></div>
   <button type="button" className="button button-primary" disabled={busy||(!plan.lines.length&&!costChanges.items.length)} onClick={save}>{busy?'Guardando…':plan.lines.length||!costChanges.items.length?'Guardar llegada':'Guardar costos'}</button>
  </div>
  {canSeeCosts&&<p className="small-note">El costo por docena solo lo ves tú (propietario); se usa para la ganancia estimada en Estadísticas.</p>}
  {today&&today.units>0&&<div className="ev-stock-today"><strong>Llegadas registradas hoy:</strong> {dozensText(today.units)} ({today.units} prendas)
   {Object.entries(today.groups??{}).map(([g,u])=><span key={g}> · {groupLabel(g)}: {dozensText(u)}</span>)}
   <small> Incluye modelos nuevos con stock inicial y reposiciones del día.</small></div>}
 </section>;
}

export function StockCount({data,onSave,busy}){
 const {ask}=useConfirmation();
 const [includeEmpty,setIncludeEmpty]=useState(false),[counts,setCounts]=useState({}),[search,setSearch]=useState(''),[size,setSize]=useState('all'),[error,setError]=useState(''),[hint,setHint]=useState('');
 const requestIds=useRef(new Map());
 const models=useMemo(()=>sortModels(data.models.filter(m=>m.is_active&&!data.stock[m.id]?.blocked&&(includeEmpty||Number(data.stock[m.id]?.available)>0))),[data.models,data.stock,includeEmpty]);
 const sizes=useMemo(()=>productSizes(models),[models]);
 const plan=useMemo(()=>countPlan(models,data.stock,counts),[models,data.stock,counts]);
 const visible=models.filter(m=>counts[m.id]||((size==='all'||normalizeSize(m.size_label)===size)&&matchesSearch(m.name+' '+m.size_label,search)));
 const byId=new Map(plan.lines.map(l=>[l.model.id,l]));
 function change(id,value){setError('');setHint('');requestIds.current.clear();setCounts(c=>({...c,[id]:value}));}
 async function save(){
  setError('');setHint('');
  if(plan.errors.length){setError(plan.errors.join(' '));return;}
  if(!plan.lines.length){setError('Escribe cuántas prendas quedan en al menos un modelo que cambió.');return;}
  if(!await ask({severity:'warning',title:'Guardar conteo',message:'Lo que falte respecto del stock libre se registra como venta física; lo que sobre, como reposición.',
   facts:[{label:'Modelos con cambios',value:String(plan.lines.length)},{label:'Vendidas',value:plan.sold+' prendas'},{label:'Estimado',value:formatBs(plan.value)},...(plan.restocked?[{label:'Repuestas',value:plan.restocked+' prendas'}]:[])],
   confirmLabel:'Guardar conteo'}))return;
  const items=batchItems(plan.lines,'set_available',requestIds.current,uuid);
  const ok=await onSave({items,costs:[],success:'Conteo guardado: '+plan.sold+' prendas vendidas ('+formatBs(plan.value)+').'});
  if(ok){requestIds.current.clear();setCounts({});setHint('Conteo registrado. Las ventas físicas aparecen en el Resumen del día y en Estadísticas.');}
 }
 return <section className="surface pad ev-stock-tool" aria-label="Conteo de feria">
  <header className="ev-stock-tool-head"><div><h2><span className="ev-head-icon" aria-hidden="true"><UiIcon name="count"/></span> Conteo de feria</h2>
   <p className="small-note">Al volver de la feria, cuenta lo que queda de cada modelo y escríbelo en prendas. Deja vacío lo que no contaste.</p></div>
   <label className="qr-confirm"><input type="checkbox" checked={includeEmpty} onChange={e=>setIncludeEmpty(e.target.checked)}/>Incluir agotados</label>
  </header>
  <Filters sizes={sizes} size={size} setSize={setSize} search={search} setSearch={setSearch} label="Buscar modelo para contar"/>
  <div className="ev-stock-rows" role="list">
   {visible.map(m=>{const s=data.stock[m.id]??{},l=byId.get(m.id);
    return <div className={'ev-stock-row'+(l?' has-value':'')} role="listitem" key={m.id}>
     <span className="ev-stock-row-name"><strong>{m.name}</strong><small>Talla {m.size_label} · libres {formatAvailableDozens(Number(s.available??0))} ({Number(s.available??0)})</small></span>
     <span className="ev-stock-row-inputs">
      <label><span>Quedan</span><input inputMode="numeric" value={counts[m.id]??''} disabled={busy} aria-label={'Prendas que quedan de '+m.name+' '+m.size_label} onChange={e=>change(m.id,e.target.value.replace(/\D/g,''))}/></label>
      <span className="ev-stock-row-result">{l?(l.sold?'Vendidas '+l.sold+' · '+formatBs(l.value):'Repuestas +'+l.restocked):''}</span>
     </span>
    </div>;})}
   {!visible.length&&<p className="muted">No hay modelos con stock libre{search?' que coincidan':''}.</p>}
  </div>
  <div className="ev-stock-totals" role="status" aria-live="polite">
   <div className="ev-stock-total-main"><span>Vendidas</span><strong>{plan.sold} prendas</strong><small>{dozensText(plan.sold)} · {formatBs(plan.value)} estimado</small></div>
   {plan.restocked>0&&<div><span>Repuestas</span><strong>{plan.restocked} prendas</strong></div>}
   <div><span>Modelos con cambios</span><strong>{plan.lines.length}</strong></div>
  </div>
  {hint&&<p className="small-note" role="status">{hint}</p>}
  {/* UX-3 (U4): vendidas y «Guardar conteo» quedan fijos abajo al desplazar la página. */}
  <div className="ev-sticky-actions" aria-label="Total y guardado del conteo">
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="ev-sticky-summary"><span>Vendidas</span><strong>{plan.sold} prendas</strong><small>{formatBs(plan.value)} estimado</small></div>
   <button type="button" className="button button-primary" disabled={busy||!plan.lines.length} onClick={save}>{busy?'Guardando…':'Guardar conteo'}</button>
  </div>
  <Notice>El estimado usa el precio de lista por docena; los descuentos de feria no se registran aquí.</Notice>
 </section>;
}
