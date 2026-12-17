'use client';
import {useEffect,useId,useRef,useState} from 'react';
import ReactPaginate from 'react-paginate';
import {loadOrdersPage} from '../lib/api.js';
import {pageOf} from '../lib/workspace-pagination.js';
import {UiIcon} from './brand.jsx';
import {dateRange,matchesDate,PAGE_SIZES} from '../lib/record-date-filters.js';

// Preferencia visual por dispositivo: solo la cantidad por página, nunca datos comerciales.
const SIZE_KEY='evalia:registros-por-pagina';
function storedSize(){try{const n=Number(window.localStorage.getItem(SIZE_KEY));return PAGE_SIZES.includes(n)?n:null;}catch{return null;}}
function rememberSize(n){try{window.localStorage.setItem(SIZE_KEY,String(n));}catch{/* almacenamiento no disponible */}}
function useRecordFilters(){
 // Las listas solo se montan tras autenticar en el navegador: se lee la preferencia sin una consulta extra.
 const [page,setPage]=useState(1),[size,setSize]=useState(()=>typeof window==='undefined'?25:storedSize()??25);
 const [preset,setPreset]=useState('all'),[from,setFrom]=useState(''),[to,setTo]=useState('');
 const range=dateRange(preset,from,to);
 function changePreset(value){setPreset(value);setPage(1);}
 function changeFrom(value){setFrom(value);setPage(1);}
 function changeTo(value){setTo(value);setPage(1);}
 function changeSize(value){if(PAGE_SIZES.includes(value)){setSize(value);setPage(1);rememberSize(value);}}
 function clear(){setPreset('all');setFrom('');setTo('');setPage(1);}
 return {page,size,preset,from,to,range,setPage,changeSize,changePreset,changeFrom,changeTo,clear};
}
export function useRecordList(rows,dateKey){
 const filters=useRecordFilters(),{page,size,range,setPage}=filters;
 const filtered=rows.filter(row=>matchesDate(row[dateKey],range));
 const view=pageOf(filtered,page,size);
 useEffect(()=>{if(page!==view.page)setPage(view.page);},[page,view.page,setPage]);
 return {...filters,view,filtered};
}
// statusFilter: filtro de estado (ver order-board.js); filterIds: IDs para «Falta M / XL» o null.
export function useServerOrderList(workspace,archived,orderId=null,customerIds=null,statusFilter=archived?'completed':'all',filterIds=null){
 const filters=useRecordFilters(),{page,size,range,setPage}=filters;
 const {from,to,valid}=range;
 const [result,setResult]=useState(null),[retry,setRetry]=useState(0);
 const idsKey=customerIds===null?null:customerIds.join(',');
 const filterKey=filterIds===null?null:filterIds.join(',');
 const key=JSON.stringify([archived,page,size,from,to,valid,retry,orderId,idsKey,statusFilter,filterKey]);
 // «Falta M / XL» espera los IDs calculados por la lista de preparación antes de consultar.
 const waiting=!orderId&&String(statusFilter).startsWith('missing-')&&filterIds===null;
 useEffect(()=>{
  if(!valid||waiting)return;
  const controller=new AbortController();
  let active=true;
  loadOrdersPage({archived,page,size,range:{from,to,valid},orderId,customerIds:idsKey===null?null:idsKey?idsKey.split(','):[],
   filter:statusFilter,orderIds:filterKey===null?null:filterKey?filterKey.split(','):[],signal:controller.signal})
   .then(value=>{
    if(!active)return;
    if(value.redirect){setPage(value.redirect);return;}
    setResult({workspace,key,value,error:''});
   }).catch(e=>{
    if(active&&!controller.signal.aborted)setResult(prev=>({workspace,key,value:prev?.key===key?prev.value:null,error:e.message||'No se pudieron cargar los pedidos.'}));
   });
  return ()=>{active=false;controller.abort();};
 },[workspace,archived,page,size,from,to,valid,key,setPage,orderId,idsKey,statusFilter,filterKey,waiting]);
 const prior=valid&&result?.key===key?result:null;
 // Actualización automática en segundo plano: la página ya verificada sigue operativa mientras se recarga;
 // tras una escritura o actualización manual (refreshKind distinto) las acciones se bloquean hasta verificar.
 // blockingSeq garantiza que no hubo una escritura desde la página verificada. Un fallo de recarga sí bloquea (error). El servidor revalida saldo, revisión y precio en cada operación.
 const background=Boolean(prior&&!prior.error&&prior.value&&workspace?.refreshKind==='background'&&prior.workspace?.blockingSeq===workspace.blockingSeq);
 const current=prior?.workspace===workspace||background?prior:null;
 const loading=valid&&!current;
 return {...filters,view:prior?.value?.view??null,details:prior?.value?.details??null,
  loading,refreshing:loading&&Boolean(prior?.value),error:current?.error??'',retry:()=>setRetry(n=>n+1)};
}
const DATE_PRESETS=[['all','Todas'],['today','Hoy'],['week','7 días'],['month','Este mes'],['custom','Rango']];
const DATE_SUMMARY={all:'Todas las fechas',today:'Hoy',week:'Últimos 7 días',month:'Este mes',custom:'Rango personalizado'};
const plural=(n,[one,many])=>n+' '+(n===1?one:many);
// Opciones como filas tocables (radio nativo: teclado con flechas y lector de pantalla sin código extra).
function FilterOptions({name,section,busy,onPick}){
 return <div className="ev-filter-options" role="radiogroup" aria-label={section.title}>
  {section.options.map(o=>{const checked=section.value===o.value;return <label key={o.value} className={'ev-filter-option'+(checked?' is-checked':'')}>
   <input type="radio" name={name} value={o.value} checked={checked} disabled={busy||o.disabled} onChange={()=>onPick(o.value)}/>
   <span className="ev-filter-check" aria-hidden="true"><UiIcon name="check"/></span>
   <span className="ev-filter-option-label">{o.label}</span>
   {Number.isInteger(o.count)&&<span className="ev-filter-option-count">{o.count}</span>}
  </label>;})}
 </div>;
}
// Control segmentado: la opción elegida queda sólida en ciruela (referencia «antes y después», 17-12-2026).
function Segmented({name,label,options,value,busy,onPick}){
 return <div className="ev-segmented" role="radiogroup" aria-label={label}>
  {options.map(([v,text])=><label key={v} className={'ev-segment'+(String(value)===String(v)?' is-checked':'')}>
   <input type="radio" name={name} value={v} checked={String(value)===String(v)} disabled={busy} onChange={()=>onPick(v)}/><span>{text}</span></label>)}
 </div>;
}
function SectionTitle({icon,title,summary}){
 return <span className="ev-filter-section-title"><span className="ev-filter-section-icon" aria-hidden="true"><UiIcon name={icon}/></span>
  <strong>{title}</strong>{summary&&<span className="ev-filter-section-summary">{summary}</span>}</span>;
}
// Hoja de filtros compartida (UX-1): en teléfono sube desde abajo; en PC se abre como panel lateral.
// sections: filtros propios de cada lista ({id,icon,title,value,defaultValue,options,onChange}).
// Los cambios se aplican al momento; «Ver N …» solo cierra y muestra el resultado ya filtrado.
export function RecordListControls({list,dateLabel,busy,onChange,sections=[],total=null,noun=['registro','registros']}){
 const id=useId().replace(/:/g,'');
 const dialog=useRef(null);
 const [open,setOpen]=useState(false);
 function change(fn){fn();onChange?.();}
 const changedSections=sections.filter(s=>s.value!==s.defaultValue);
 const active=(list.preset!=='all'?1:0)+changedSections.length;
 function clearAll(){change(()=>{changedSections.forEach(s=>s.onChange(s.defaultValue));list.clear();});}
 useEffect(()=>{
  const node=dialog.current;if(!node)return;
  if(open&&!node.open){if(typeof node.showModal==='function')node.showModal();else node.setAttribute('open','');}
  if(!open&&node.open)node.close?.();
 },[open]);
 const invalid=!list.range.valid;
 return <div className="ev-list-filters">
  <div className="ev-filter-bar">
   <button type="button" className="ev-filter-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(true)}>
    <UiIcon name="filter"/><span>Filtros</span>{active>0&&<span className="ev-filter-badge" aria-label={plural(active,['filtro activo','filtros activos'])}>{active}</span>}</button>
   {active>0&&<button type="button" className="ev-filter-clear-inline" disabled={busy} onClick={clearAll}>Quitar filtros</button>}
  </div>
  {invalid&&!open&&<p role="alert" className="form-error ev-list-filter-error">Selecciona un rango válido: la fecha inicial no puede superar la final.</p>}
  <dialog ref={dialog} id={id} className="ev-filter-sheet" aria-labelledby={id+'-title'} onClose={()=>setOpen(false)}
   onClick={e=>{if(e.target===e.currentTarget)setOpen(false);}}>
   <div className="ev-filter-sheet-inner">
    <header className="ev-filter-sheet-head">
     <span className="ev-filter-head-icon" aria-hidden="true"><UiIcon name="filter"/></span>
     <h2 id={id+'-title'}>Filtros</h2>
     <button type="button" className="ev-icon-button" aria-label="Cerrar filtros" onClick={()=>setOpen(false)}><UiIcon name="close"/></button>
    </header>
    <div className="ev-filter-sheet-body">
     {sections.map(s=><section key={s.id} className="ev-filter-section" aria-label={s.title}>
      <SectionTitle icon={s.icon||'status'} title={s.title}/>
      <FilterOptions name={id+'-'+s.id} section={s} busy={busy} onPick={v=>change(()=>s.onChange(v))}/>
     </section>)}
     <details className="ev-filter-section ev-filter-collapsible" open={list.preset!=='all'||undefined}>
      <summary><SectionTitle icon="calendar" title={dateLabel} summary={DATE_SUMMARY[list.preset]}/><span className="ev-filter-caret" aria-hidden="true"><UiIcon name="chevron"/></span></summary>
      <Segmented name={id+'-date'} label={dateLabel} options={DATE_PRESETS} value={list.preset} busy={busy} onPick={v=>change(()=>list.changePreset(v))}/>
      {list.preset==='custom'&&<div className="ev-filter-dates">
       <label className="field"><span className="field-label">Desde</span><input type="date" value={list.from} max={list.to||undefined} disabled={busy} onChange={e=>change(()=>list.changeFrom(e.target.value))}/></label>
       <label className="field"><span className="field-label">Hasta</span><input type="date" value={list.to} min={list.from||undefined} disabled={busy} onChange={e=>change(()=>list.changeTo(e.target.value))}/></label>
      </div>}
      {invalid&&<p role="alert" className="form-error ev-list-filter-error">Selecciona un rango válido: la fecha inicial no puede superar la final.</p>}
     </details>
     <section className="ev-filter-section" aria-label="Registros por página">
      <SectionTitle icon="rows" title="Registros por página"/>
      <Segmented name={id+'-size'} label="Registros por página" options={PAGE_SIZES.map(n=>[n,String(n)])} value={list.size} busy={busy} onPick={v=>change(()=>list.changeSize(Number(v)))}/>
     </section>
    </div>
    <footer className="ev-filter-sheet-foot">
     <button type="button" className="ev-filter-reset" disabled={busy||!active} onClick={clearAll}>Limpiar todo</button>
     <button type="button" className="ev-filter-apply" disabled={invalid} onClick={()=>setOpen(false)}>
      {Number.isInteger(total)?'Ver '+plural(total,noun):'Ver resultados'}<UiIcon name="chevron"/></button>
    </footer>
   </div>
  </dialog>
 </div>;
}
export function ListPager({view,onPage,label,busy}){
 return <nav aria-label={label} className="ev-list-pager" aria-disabled={busy||undefined}>
  <span className="small-note" role="status">{view.total?view.first+'–'+view.last+' de '+view.total:'0 registros'} · Página {view.page} de {view.pages}</span>
  {view.pages>1&&<ReactPaginate pageCount={view.pages} forcePage={view.page-1} disableInitialCallback
    pageRangeDisplayed={2} marginPagesDisplayed={1} previousLabel="‹" nextLabel="›"
    previousAriaLabel="Página anterior" nextAriaLabel="Página siguiente" breakLabel="…"
    breakAriaLabels={{forward:'Avanzar páginas',backward:'Retroceder páginas'}}
    ariaLabelBuilder={(page,selected)=>'Página '+page+(selected?', actual':'')}
    containerClassName="ev-page-numbers" activeClassName="ev-page-current" disabledClassName="ev-page-disabled"
    onClick={()=>busy?false:undefined} onPageChange={({selected})=>{if(!busy)onPage(selected+1);}}/>}
 </nav>;
}
