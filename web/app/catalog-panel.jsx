'use client';
// Sección «Productos»: modelos, stock, colores, historial y reactivación.

import {useEffect,useRef,useState} from 'react';
import {productHistory} from '../lib/api.js';
import {baseNameOptions,composeModelName,equivalentProduct,matchingModels,normalizeName,normalizePrice,normalizeSize,productPriceOptions,productSizes,QUICK_DOZENS,splitModelName,stockProjection,usedDetails} from '../lib/product-data.js';
import {ListPager,RecordListControls,useRecordList} from './record-list-controls.jsx';
import {useConfirmation} from './confirmation-dialog.jsx';
import {matchesSearch} from '../lib/search-text.js';
import {centsFromBs,formatBs} from '../lib/domain.js';
import {ColorChip,Empty,Field,ModelColors,Notice,ProductImage,QuickOptions,SectionHead,displayDate,rup,uuid} from './ui-common.jsx';
import {CatalogShare} from './catalog-share.jsx';
import {UiIcon} from './brand.jsx';
import {SheetDialog} from './sheet-dialog.jsx';
import {RenameModels} from './catalog-rename.jsx';
import {StockArrival,StockCount} from './stock-tools.jsx';
import DayClose from './day-close.jsx';

// UX-3 (U3, 19-12-2026): el ajuste se hace en la hoja reutilizable, no dentro de la tarjeta (en PC estiraba toda la
// fila de la cuadrícula). Mismas operaciones, cálculo y confirmaciones; al guardar con éxito la hoja se cierra.
const STOCK_OPERATIONS=[['add','＋ Añadir','Prendas nuevas que llegaron'],['physical_sale','− Venta física','Prendas vendidas fuera de los pedidos'],['set_available','= Registrar disponibles','Cuentas lo que queda; lo que falta se registra como vendido'],['correct_published','✎ Corregir error de carga','Corrige publicadas sin registrar ventas']];
// countOnly: con «Registrar conteo de stock» y sin «Editar productos y stock» solo se registran disponibles (el servidor
// rechaza cualquier otro movimiento).
function StockEditor({model,stock,onSave,onClose,busy,countOnly=false}){
 const {ask}=useConfirmation();
 const operations=countOnly?STOCK_OPERATIONS.filter(([v])=>v==='set_available'):STOCK_OPERATIONS,initial=operations[0][0];
 const [operation,setOperation]=useState(initial),[amount,setAmount]=useState('1'),[unit,setUnit]=useState('dozens');
 const requestId=useRef(null);
 const {units,committed,target,available,valid,change,sold,published,publishedBefore}=stockProjection(stock,operation,amount,unit);
 const zeroOk=operation==='set_available'||operation==='correct_published';
 // Cambios sin guardar: Escape o tocar fuera de la hoja preguntan antes de descartarlos.
 const dirty=operation!==initial||amount!=='1'||unit!=='dozens';
 function change_(set,value){set(value);requestId.current=null;}
 async function submit(e){e.preventDefault();if(!valid||busy)return;
  // Corregir un error de carga no cuenta como venta: se confirma aparte para no alterar las ventas por descuido.
  if(operation==='correct_published'&&!await ask({severity:'warning',title:'Corregir error de carga',message:'Las publicadas se corrigen sin registrar ventas. Usa «Registrar disponibles» si las prendas se vendieron.',facts:[{label:'Modelo',value:model.name},{label:'Publicadas',value:rup(publishedBefore)+' → '+rup(published)}],confirmLabel:'Corregir publicadas'}))return;
  if(!requestId.current)requestId.current=uuid();
  const ok=await onSave(model.id,operation,units,stock.version,requestId.current);
  if(ok){requestId.current=null;onClose();}
 }
 const label=operation==='set_available'?(unit==='dozens'?'Docenas disponibles que quedan':'Prendas disponibles que quedan'):operation==='correct_published'?(unit==='dozens'?'Publicadas correctas (docenas)':'Publicadas correctas (prendas)'):unit==='dozens'?'Cantidad en docenas':'Cantidad en prendas';
 const effect=!valid?null:operation==='set_available'?(change<0?rup(-change)+' prendas se registrarán como vendidas en físico.':change>0?rup(change)+' prendas nuevas se sumarán a publicadas.':'Sin cambios en el stock.'):operation==='correct_published'?'Publicadas '+rup(publishedBefore)+' → '+rup(published)+'. No cuenta como venta.':operation==='physical_sale'?rup(units)+' prendas se registrarán como vendidas en físico.':rup(units)+' prendas nuevas se sumarán a publicadas.';
 return <SheetDialog open onClose={onClose} onSubmit={submit} dirty={dirty} busy={busy} icon="catalog" className="ev-stock-sheet"
  title={countOnly?'Registrar disponibles':'Ajustar stock'} subtitle={model.name+' · Talla '+model.size_label} closeLabel="Cerrar ajuste de stock"
  footer={<>
   <button type="button" className="ev-filter-reset" disabled={busy} onClick={onClose}>Cancelar</button>
   <button type="submit" className="ev-filter-apply" disabled={busy||!valid}>{busy?'Guardando…':'Guardar ajuste'}</button>
  </>}>
  <div className="ev-stock-sheet-body">
   <div className="ev-stock-sheet-now" aria-label="Stock actual">
    <div><small>Publicadas</small><b>{rup(stock.published??stock.on_hand)}</b></div>
    <div><small>Comprometidas</small><b>{rup(committed)}</b></div>
    <div className="emphasized"><small>Disponibles</small><b>{rup(stock.available)}</b></div>
   </div>
   <section className="ev-filter-section" aria-label="Movimiento">
    <span className="ev-filter-section-title"><strong>Movimiento</strong></span>
    <div className="ev-filter-options" role="radiogroup" aria-label="Tipo de movimiento">
     {operations.map(([v,text,hint])=><label key={v} className={'ev-filter-option'+(operation===v?' is-checked':'')}>
      <input type="radio" name={'stock-operation-'+model.id} value={v} checked={operation===v} disabled={busy} onChange={()=>change_(setOperation,v)}/>
      <span className="ev-filter-check" aria-hidden="true"><UiIcon name="check"/></span>
      <span className="ev-filter-option-label">{text}<small>{hint}</small></span>
     </label>)}
    </div>
   </section>
   <section className="ev-filter-section" aria-label="Cantidad">
    <span className="ev-filter-section-title"><strong>Cantidad</strong></span>
    <div className="ev-segmented" role="radiogroup" aria-label="Unidad del ajuste">{[['dozens','Docenas'],['units','Prendas']].map(([v,text])=><label key={v} className={'ev-segment'+(unit===v?' is-checked':'')}>
     <input type="radio" name={'stock-unit-'+model.id} value={v} checked={unit===v} disabled={busy} onChange={()=>{if(v!==unit){change_(setUnit,v);setAmount(v==='dozens'?'1':'12');}}}/><span>{text}</span></label>)}</div>
    <div className="stock-bottom ev-stock-bottom"><div className="field"><label className="field-label" htmlFor={'stock-units-'+model.id}>{label}</label>
     <div className="ev-stock-stepper"><button type="button" className="button button-outline" aria-label="Disminuir cantidad" disabled={busy||Number(amount)<=(zeroOk?0:1)} onClick={()=>change_(setAmount,String(Math.max(zeroOk?0:1,(Number(amount)||0)-1)))}>−</button>
     <input id={'stock-units-'+model.id} type="number" name="units" required min={zeroOk?0:1} max={unit==='dozens'?178956970:2147483647} step="1" inputMode="numeric" disabled={busy} value={amount} onChange={e=>change_(setAmount,e.target.value)}/>
     <button type="button" className="button button-outline" aria-label="Aumentar cantidad" disabled={busy||Number(amount)>=(unit==='dozens'?178956970:2147483647)} onClick={()=>change_(setAmount,String(Math.min(unit==='dozens'?178956970:2147483647,(Number(amount)||0)+1)))}>＋</button></div>
     </div>
     <div className="stock-projection"><small>Disponibles para ofrecer</small><b>{Number.isSafeInteger(available)?rup(available):'—'} prendas</b><span>Publicadas {Number.isSafeInteger(published)?rup(published):'—'} · Vendidas {Number.isSafeInteger(sold)?rup(sold):'—'} · Comprometidas {rup(committed)}</span>{effect&&<span className="ev-stock-effect">{effect}</span>}</div>
    </div>
    {operation==='set_available'&&<p className="small-note">Cuenta las prendas libres que te quedan y escríbelas: lo que falta se registra como vendido en físico. Las comprometidas siguen apartadas y vuelven a disponibles si el pedido se anula.</p>}
    {Number.isSafeInteger(target)&&target<committed&&<p className="form-error" role="alert">No puedes dejar menos prendas que las comprometidas con clientes y las ya vendidas.</p>}
   </section>
  </div>
 </SheetDialog>;
}
function ProductHistory({model}){
 const [result,setResult]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;productHistory(model.id).then(r=>{if(active)setResult(r);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[model.id,model.updated_at]);
 if(error)return <p role="alert" className="form-error">{error}</p>;
 if(!result)return <p role="status">Cargando historial…</p>;
 if(!result.length)return <p className="small-note">Sin modificaciones auditadas.</p>;
 return <div className="ev-product-history">{result.map(e=><div key={e.request_id}><strong>{e.operation==='reactivate'?'Reactivación':e.operation==='archive'?'Inhabilitación':e.source==='legacy'?'Precio / fotografía':'Edición de ficha'}</strong><small>{displayDate(e.created_at)}</small>
  {e.source==='legacy'?<p>{e.old_price} → {e.new_price} Bs{e.old_image_path!==e.new_image_path?' · Foto modificada':''}</p>:<><p>{['name','size_label','price_dozen_bs'].filter(k=>e.previous_data?.[k]!==e.new_data?.[k]).map(k=>String(e.previous_data?.[k]??'—')+' → '+String(e.new_data?.[k]??'—')).join(' · ')||'Ficha actualizada'}</p>{e.operation==='reactivate'&&<p>Stock republicado: {e.new_data?.on_hand} prendas</p>}{JSON.stringify(e.previous_data?.colors)!==JSON.stringify(e.new_data?.colors)&&e.operation==='edit'&&<p>Colores actualizados</p>}{e.previous_data?.image_path!==e.new_data?.image_path&&<p>Fotografía actualizada</p>}</>}
  </div>)}</div>;
}
function ReactivateForm({model,onSave,busy}){
 const [docenas,setDocenas]=useState('0'),request=useRef(null);
 const valid=docenas.trim()!==''&&Number.isSafeInteger(Number(docenas))&&Number(docenas)>=0&&Number(docenas)<=178956970;
 return <form className="stock-editor" onSubmit={async e=>{e.preventDefault();if(!valid||busy)return;if(!request.current)request.current=uuid();await onSave({model,units:Number(docenas)*12,requestId:request.current});}}>
  <Field title="Docenas disponibles para republicar"><input required type="number" min="0" max="178956970" step="1" value={docenas} disabled={busy} onChange={e=>{setDocenas(e.target.value);request.current=null;}}/></Field>
  <p className="small-note">Confirma las existencias físicas actuales. La foto archivada no se recupera; puedes cargar otra después.</p>
  {model.image_path&&<p className="form-error" role="status">Primero completa la limpieza de la fotografía archivada con «Reintentar limpieza» en la parte superior del catálogo.</p>}
  {!valid&&<p className="form-error" role="status">Indica las docenas disponibles con un número entero (0 o más).</p>}
  <button className="button button-primary" disabled={busy||!valid||Boolean(model.image_path)}>Reactivar producto</button>
 </form>;
}
function ColorLibrary({colors,onSave,busy}){
 const [editing,setEditing]=useState(null),[name,setName]=useState(''),[hex,setHex]=useState('#9b6682'),[active,setActive]=useState(true);
 const request=useRef(null);
 function select(c){setEditing(c);setName(c?.name??'');setHex(c?.hex_code??'#9b6682');setActive(c?.is_active??true);request.current=null;}
 const duplicate=colors.some(c=>c.id!==editing?.id&&normalizeName(c.name).toLowerCase()===normalizeName(name).toLowerCase());
 return <section className="surface pad ev-register-palette"><header className="ev-register-heading"><span aria-hidden="true">◉</span><div><h2>Paleta de colores</h2><p>Biblioteca reutilizable</p></div></header>
  <form className="palette-form" onSubmit={async e=>{e.preventDefault();if(duplicate||busy)return;if(!request.current)request.current=uuid();
   const ok=await onSave({id:editing?.id??null,name:normalizeName(name),hex,active,expected:editing?.updated_at??null,requestId:request.current});if(ok)select(null);}}>
   <Field title={editing?'Corregir nombre del color':'Nombre del color'}><input value={name} required maxLength={80} disabled={busy} onChange={e=>{setName(e.target.value);request.current=null;}}/></Field>
   <Field title="Muestra de color"><div className="color-input"><input type="color" aria-label="Elegir color visual" value={hex} disabled={busy} onChange={e=>{setHex(e.target.value);request.current=null;}}/><span>{hex.toUpperCase()}</span></div></Field>
   {editing&&<label className="small-note"><input type="checkbox" checked={active} disabled={busy} onChange={e=>{setActive(e.target.checked);request.current=null;}}/> Color activo</label>}
   {duplicate&&<p className="form-error">Ya existe ese nombre de color.</p>}
   <div className="form-actions"><button type="submit" className="button button-outline" disabled={busy||duplicate||!name.trim()}>{editing?'Guardar corrección':'Guardar color'}</button>{editing&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>select(null)}>Cancelar edición</button>}</div>
  </form>
  <div className="palette-list">{colors.map(c=><button className="button button-outline ev-palette-edit" type="button" key={c.id} disabled={busy} onClick={()=>select(c)}><ColorChip color={c}/>{!c.is_active?' (inactivo)':''}<span aria-hidden="true">✎</span></button>)}</div>
 </section>;
}
function ExpandableColorLibrary({colors,onSave,busy}){
 const [open,setOpen]=useState(false);
 useEffect(()=>{setOpen(window.matchMedia('(min-width: 901px)').matches);},[]);
 return <details className="ev-color-library-disclosure" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary><span>Paleta de colores</span><span aria-hidden="true">{open?'−':'＋'}</span></summary>
  {open&&<ColorLibrary colors={colors} onSave={onSave} busy={busy}/>}
 </details>;
}
function ModelEditor({model,models,colors,onSave,busy}){
 return <ModelForm model={model} models={models} colors={colors} onCreate={onSave} busy={busy}/>;
}
// Accesos por usuario: canEdit = «Editar productos y stock» (registrar, editar, llegada, colores, fotos y ajustes);
// canCount = «Registrar conteo y cierre del día» (Conteo de feria, «Registrar disponibles» y Cierre del día). Sin ninguno,
// el catálogo es de consulta.
function Catalog({data,onSaveColor,onCreateModel,onAdjust,onAdjustBatch,onUpdateModel,onArchive,onCleanup,onReactivate,onOptimizePhotos,busy,canEdit=true,canCount=true,initialSearch='',initialArchived=false}){
 const {ask}=useConfirmation();
 const [view,setView]=useState('list'),[search,setSearch]=useState(initialSearch||''),[size,setSize]=useState('all'),[availability,setAvailability]=useState('all'),[archived,setArchived]=useState(Boolean(initialArchived)),[editing,setEditing]=useState(null),[section,setSection]=useState(''),[seed,setSeed]=useState(null);
 const pendingPhotos=[...new Set(data.models.filter(m=>!m.is_active&&m.image_path&&!data.models.some(x=>x.is_active&&x.image_path===m.image_path)).map(m=>m.image_path))];
 // Paquete 2: fotos anteriores sin miniatura liviana (el catálogo de clientes usa la foto completa hasta optimizarlas).
 const pendingThumbs=data.models.filter(m=>m.is_active&&m.image_path&&m.fullImageUrl&&!m.thumbUrl);
 const sizes=productSizes(data.models);
 // Mismos criterios de siempre; separados para mostrar cuántos modelos hay en cada opción de la hoja de filtros.
 const matchesSize=(m,value)=>value==='all'||normalizeSize(m.size_label)===value;
 const matchesAvailability=(m,value)=>value==='all'||(value==='stock'?!data.stock[m.id]?.blocked&&Number(data.stock[m.id]?.available)>0:value==='empty'?!data.stock[m.id]?.blocked&&Number(data.stock[m.id]?.available)===0:Boolean(data.stock[m.id]?.blocked));
 const searched=data.models.filter(m=>m.is_active!==archived&&matchesSearch(m.name+' '+m.size_label,search));
 const filtered=searched.filter(m=>matchesSize(m,size)&&(archived||matchesAvailability(m,availability)));
 const countWhere=test=>searched.filter(test).length;
 const filterSections=[{id:'size',icon:'size',title:'Talla',value:size,defaultValue:'all',onChange:v=>{setSize(v);reset();},
   options:[{value:'all',label:'Todas las tallas',count:countWhere(m=>archived||matchesAvailability(m,availability))},...sizes.map(v=>({value:v,label:'Talla '+v,count:countWhere(m=>matchesSize(m,v)&&(archived||matchesAvailability(m,availability)))}))]},
  ...(archived?[]:[{id:'availability',icon:'catalog',title:'Disponibilidad',value:availability,defaultValue:'all',onChange:v=>{setAvailability(v);reset();},
   options:[['all','Todos'],['stock','Con stock'],['empty','Agotados'],['blocked','En revisión']].map(([value,label])=>({value,label,count:countWhere(m=>matchesSize(m,size)&&matchesAvailability(m,value))}))}])];
 const list=useRecordList(filtered,'created_at'),{view:page}=list;
 function close(){setEditing(null);setSection('');}
 function reset(){list.setPage(1);close();}
 function toggle(id,name){if(editing===id&&section===name){close();return;}setEditing(id);setSection(name);}
 function register(model=null){setSeed(model);setView('new');close();}
 const selectedModel=data.models.find(m=>m.id===editing);
 return <>
  <SectionHead eyebrow="CATÁLOGO E INVENTARIO" title={view==='new'?'Registrar producto':view==='edit'?'Editar producto':view==='colors'?'Colores':view==='arrival'?'Cargar llegada':view==='count'?'Conteo de feria':view==='close'?'Cierre del día':'Productos'}
   actions={<div className="ev-catalog-actions">{view==='list'&&onAdjustBatch&&<>{canEdit&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>{close();setView('arrival');}}><UiIcon name="arrival"/>Cargar llegada</button>}{(canEdit||canCount)&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>{close();setView('count');}}><UiIcon name="count"/>Conteo de feria</button>}{canCount&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>{close();setView('close');}}><UiIcon name="receipt"/>Cierre del día</button>}</>}{(canEdit||view!=='list')&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>{close();setSeed(null);setView(view==='list'?'colors':'list');}}>{view==='list'?'Paleta de colores':'← Volver al catálogo'}</button>}{view==='list'&&canEdit&&<button className="button button-primary" disabled={busy} onClick={()=>register()}>＋ Registrar producto</button>}</div>}/>
  {view==='arrival'?<StockArrival data={data} onSave={onAdjustBatch} onRegisterModel={()=>register()} busy={busy}/>:
   view==='count'?<StockCount data={data} onSave={onAdjustBatch} onDayClose={canCount?()=>{close();setView('close');window.scrollTo?.(0,0);}:null} busy={busy}/>:
   view==='close'?<DayClose onCount={()=>{close();setView('count');window.scrollTo?.(0,0);}}/>:
   view==='colors'?<ColorLibrary colors={data.colors} onSave={onSaveColor} busy={busy}/>:view==='new'||view==='edit'?<div className="two-columns catalog-forms ev-product-registration">
   <section className="surface pad ev-register-main">
    {view==='edit'&&selectedModel?<ModelEditor key={selectedModel.id+'-'+selectedModel.updated_at} model={selectedModel} models={data.models} colors={data.colors} onSave={async params=>{const ok=await onUpdateModel(params);if(ok){setView('list');close();}return ok;}} busy={busy}/>:<ModelForm key={seed?.id??'new'} seed={seed} models={data.models} colors={data.colors} onCreate={async params=>{const ok=await onCreateModel(params);if(ok){setView('list');setSeed(null);reset();}return ok;}} busy={busy}/>}
   </section><ExpandableColorLibrary colors={data.colors} onSave={onSaveColor} busy={busy}/>
  </div>:<>
   <CatalogShare/>
   {/* UX-1: talla, disponibilidad, fecha y registros por página viven en la hoja «Filtros» junto a la búsqueda. */}
   <div className="toolbar ev-search-row"><label className="search"><span aria-hidden>⌕</span><input type="search" aria-label="Buscar producto" placeholder="Buscar por modelo o talla…" value={search} onChange={e=>{setSearch(e.target.value);reset();}}/></label>
    <RecordListControls list={list} dateLabel="Fecha de registro" busy={busy} onChange={close} sections={filterSections} total={page.total} noun={['modelo','modelos']}/>
    <span className="muted">{page.total} modelos</span></div>
   {canEdit&&onOptimizePhotos&&pendingThumbs.length>0&&<div className="ev-archive-pending" role="status"><span>{pendingThumbs.length} foto(s) sin versión liviana para clientes. Optimízalas para que el catálogo cargue más rápido en celular.</span><button type="button" className="button button-primary" disabled={busy} onClick={()=>onOptimizePhotos(pendingThumbs)}>Optimizar fotos para clientes</button></div>}
   {canEdit&&!archived&&onUpdateModel&&<RenameModels data={data} onSave={onUpdateModel} busy={busy}/>}
   {canEdit&&pendingPhotos.length>0&&<div className="ev-archive-pending" role="status"><span>{pendingPhotos.length} fotografía(s) de archivo pendientes de limpieza.</span><button type="button" className="button button-outline" disabled={busy} onClick={()=>onCleanup(pendingPhotos)}>Reintentar limpieza</button></div>}
   {page.total?<div className="product-grid ev-compact-product-grid">{page.items.map(m=>{const stock=data.stock[m.id]||{},opened=editing===m.id;return <article className="product-card ev-compact-product" key={m.id}>
    <div className="ev-product-main"><div className="product-cover"><ProductImage model={m} large/><span className="size-tag">TALLA {m.size_label}</span></div>
    <div className="product-card-body"><div className="product-card-header"><div><h2>{m.name}</h2><p className="price">{formatBs(centsFromBs(m.price_dozen_bs))} <small>/ docena</small></p></div>
    {canEdit&&<details className="ev-product-menu"><summary aria-label={'Acciones de '+m.name}>⋮</summary><div className="ev-product-menu-options">
     {m.is_active&&<button type="button" disabled={busy} onClick={()=>{setEditing(m.id);setView('edit');}}>Editar producto</button>}
     <button type="button" disabled={busy} onClick={()=>register(m)}>Duplicar producto</button>
     <button type="button" disabled={busy} onClick={()=>toggle(m.id,'history')}>Historial de cambios</button>
     {m.is_active?<button type="button" className="error-text" disabled={busy} onClick={async()=>{if(await ask({severity:'critical',title:'Inhabilitar producto',message:'El modelo dejará de venderse y se eliminará su fotografía. El historial permanece.',facts:[{label:'Modelo',value:m.name},{label:'Talla',value:m.size_label}],notice:'La fotografía no se recupera al reactivar el producto.',confirmLabel:'Inhabilitar'}))await onArchive(m);}}>Inhabilitar producto</button>:<button type="button" disabled={busy} onClick={()=>toggle(m.id,'reactivate')}>Reactivar producto</button>}
    </div></details>}</div>
    <span className={'availability '+(!m.is_active||stock.blocked?'bad':Number(stock.available)===0?'none':'ok')}>{!m.is_active?'Inhabilitado':stock.blocked?'Revisión':Number(stock.available)===0?'Agotado':'Disponible'}</span>
    <ModelColors model={m} colors={data.colors} compact/>
    </div></div>
    <div className="ev-product-bottom"><div className="stock-grid-mini ev-stock-grid-4"><div><small>Publicadas</small><b>{rup(stock.published??stock.on_hand)}</b></div><div><small>Vendidas</small><b>{rup(stock.sold??0)}</b></div><div><small>Comprometidas</small><b>{rup(Number(stock.reserved||0)+Number(stock.pending_delivery||0))}</b></div><div className="emphasized"><small>Disponibles</small><b>{rup(stock.available)}</b></div></div>
     {m.is_active&&(canEdit||canCount)&&<button className="button button-outline full" type="button" aria-haspopup="dialog" aria-expanded={opened&&section==='stock'} disabled={busy} onClick={()=>toggle(m.id,'stock')}>{canEdit?'▥ Ajustar stock':'▥ Registrar disponibles'}</button>}
     {opened&&section==='stock'&&<StockEditor model={m} stock={stock} onSave={onAdjust} onClose={close} busy={busy} countOnly={!canEdit}/>}
     {opened&&section==='history'&&<ProductHistory key={m.id+'-'+m.updated_at} model={m}/>}
     {opened&&section==='reactivate'&&<ReactivateForm model={m} onSave={onReactivate} busy={busy}/>}
    </div></article>})}</div>:<Empty title="No se encontraron productos" detail="Cambia los filtros o registra un modelo."/>}
   <ListPager view={page} onPage={p=>{list.setPage(p);close();}} label="Páginas de productos" busy={busy}/>
   <nav className="ev-order-archive-toolbar" aria-label="Vista de productos"><button type="button" className="button button-outline" aria-pressed={!archived} disabled={busy} onClick={()=>{setArchived(false);reset();}}>Productos activos</button><button type="button" className="button button-outline" aria-pressed={archived} disabled={busy} onClick={()=>{setArchived(true);reset();}}>Inhabilitados ({data.models.filter(m=>!m.is_active).length})</button></nav>
  </>}
 </>;
}
function ModelForm({colors,models=[],model=null,seed=null,onCreate,busy}){
 const {ask}=useConfirmation();
 const original=model??seed;
 const initialName=splitModelName(original?.name??'');
 const [base,setBase]=useState(initialName.base),[detail,setDetail]=useState(initialName.detail),[nameTouched,setNameTouched]=useState(false);
 // Al editar sin tocar el nombre se conserva tal cual (nombres antiguos); al crear o cambiarlo se arma «Modelo base · detalle».
 const name=model&&!nameTouched?original.name:composeModelName(base,detail);
 const [size,setSize]=useState(original?.size_label??''),[customSize,setCustomSize]=useState(false),[price,setPrice]=useState(original?String(original.price_dozen_bs):'');
 const [docenas,setDocenas]=useState('0'),[selected,setSelected]=useState(()=>[...(original?.colorIds??[])]);
 const [customPrice,setCustomPrice]=useState(false),[customStock,setCustomStock]=useState(false),[showPaletteCopy,setShowPaletteCopy]=useState(false);
 const [photo,setPhoto]=useState(null),[preview,setPreview]=useState(''),[localError,setLocalError]=useState('');
 const requestId=useRef(null),photoInput=useRef(null);
 const sizes=productSizes(models),baseOptions=baseNameOptions(models);
 const typedSize=normalizeName(base+' '+detail)!==normalizeName(name.replace(/·/g,' '))&&(nameTouched||!model);
 const prices=productPriceOptions(models,size,original?.price_dozen_bs);
 const activeColors=colors.filter(c=>c.is_active);
 const customPriceVisible=customPrice||prices.length===0;
 const paletteSources=models.filter(m=>m.id!==model?.id&&m.colorIds?.length);
 const validSelected=selected.filter(id=>activeColors.some(c=>c.id===id));
 const duplicates=matchingModels(models,name,size,model?.id);
 const takenDetails=duplicates.length?usedDetails(models,splitModelName(name).base,size,model?.id):[];
 const arrival='llegada '+new Intl.DateTimeFormat('es-BO',{day:'numeric',month:'short',timeZone:'America/La_Paz'}).format(new Date()).replace('.','');
 function changeName(set,value){setNameTouched(true);change(set,value);}
 const unchanged=equivalentProduct(model,{name,size,price,colorIds:selected,photo});
 function change(set,value){set(value);requestId.current=null;setLocalError('');}
 function choosePhoto(file){
  setPhoto(null);setLocalError('');requestId.current=null;
  if(file){if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size===0||file.size>5242880){setLocalError('Selecciona una foto JPG, PNG o WebP de hasta 5 MB.');return;}
   setPhoto(file);
  }
 }
 useEffect(()=>{if(!photo){setPreview('');return;}const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url);},[photo]);
 async function submit(e){
  e.preventDefault();setLocalError('');
  if(busy||unchanged)return;
  try{
   const normalized=normalizePrice(price),amount=centsFromBs(normalized);
   if(amount>999999999999n)throw Error('Precio fuera de rango.');
   const n=normalizeName(name),t=normalizeSize(size);
   if(!n||n.length>120||!t||t.length>24)throw Error('Nombre o talla inválidos.');
   if(!validSelected.length||validSelected.length!==selected.length)throw Error('Selecciona al menos un color activo; retira los inactivos.');
   if(!model&&(!docenas.trim()||!Number.isSafeInteger(Number(docenas))||Number(docenas)<0||Number(docenas)>178956970))throw Error('Registra docenas completas publicables.');
   if(!requestId.current){
    if(duplicates.length&&!await ask({severity:'warning',title:'Posible producto duplicado',message:'Ya existe un modelo activo con el mismo nombre y talla. Para no confundirlos, agrega en «Detalle» qué lo distingue.',facts:[{label:'Modelo',value:n},{label:'Talla',value:t}],confirmLabel:'Continuar registro'}))return;
    requestId.current=uuid();
   }
   const ok=await onCreate({model,name:n,size:t,price:normalized,stockDocenas:Number(docenas),colorIds:validSelected,photo,requestId:requestId.current});
   if(ok)requestId.current=null;
  }catch(err){setLocalError(err.message);}
 }
 return <form onSubmit={submit} className="model-form">
  <div className="ev-register-section-title"><b>01</b> Fotografía del producto</div>
  <div className="photo-field"><div className="photo-preview">{preview||model?.imageUrl?<img alt="Vista previa de fotografía" src={preview||model.fullImageUrl||model.imageUrl}/>:<div className="upload-placeholder"><span>▧</span><b>Fotografía del modelo</b><small>JPG · PNG · WebP</small></div>}</div>
   <label className="file-label"><span className="button button-outline">{model?'Reemplazar fotografía':'Elegir fotografía'}</span><input ref={photoInput} name="modelPhoto" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>choosePhoto(e.target.files?.[0])}/></label>
   {photo&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>{choosePhoto(null);if(photoInput.current)photoInput.current.value='';}}>Quitar selección</button>}
  </div>
  <div className="ev-register-section-title"><b>02</b> Información comercial</div>
  <div className="form-inline">
   <div className="ev-model-name-fields">
    <Field title="Modelo base"><input name="modelName" required maxLength={80} list="ev-model-names" value={base} disabled={busy} onChange={e=>changeName(setBase,e.target.value)} placeholder="Ej. Clásico, Manga, Solera…"/><datalist id="ev-model-names">{baseOptions.map(n=><option key={n} value={n}/>)}</datalist></Field>
    {baseOptions.length>0&&<div className="ev-base-chips" role="group" aria-label="Modelos base usados">{baseOptions.map(n=><button type="button" key={n} className={'pill '+(normalizeName(base).toLocaleLowerCase('es')===n.toLocaleLowerCase('es')?'active':'')} disabled={busy} onClick={()=>changeName(setBase,n)}>{n}</button>)}</div>}
    <Field title="Detalle que lo distingue (opcional)"><input name="modelDetail" maxLength={60} value={detail} disabled={busy} onChange={e=>changeName(setDetail,e.target.value)} placeholder="Ej. moño dorado, con brillo, flores…"/></Field>
    {name&&<p className="ev-name-preview" role="status">Se guardará como <b>{name}</b>{typedSize&&<small> · La talla se elige abajo; no hace falta escribirla en el nombre.</small>}</p>}
   </div>
   <QuickOptions label="Talla única del modelo" options={sizes.map(v=>({value:v,label:v}))} value={normalizeSize(size)} custom={customSize} busy={busy} onSelect={v=>{setCustomSize(false);change(setSize,v);}} customLabel="Otra talla" onCustom={()=>{setCustomSize(true);change(setSize,'');}}>
    <Field title="Nueva talla"><input name="modelSize" required maxLength={24} value={size} disabled={busy} onChange={e=>change(setSize,e.target.value)} placeholder="Ej. L"/></Field>
   </QuickOptions>
   <QuickOptions label="Precio por docena (Bs)" options={prices.map(v=>({value:v,label:v+' Bs'}))} value={Number(normalizePrice(price))>0?String(Number(normalizePrice(price))):''} custom={customPriceVisible} busy={busy} onSelect={v=>{setCustomPrice(false);change(setPrice,v);}} customLabel="Otro precio" onCustom={()=>{setCustomPrice(true);change(setPrice,'');}}>
    <Field title="Importe por docena"><input name="modelPrice" required inputMode="decimal" value={price} disabled={busy} onChange={e=>change(setPrice,e.target.value)} placeholder="Ej. 380"/></Field>
   </QuickOptions>
   {!model&&<div className="ev-docena-field"><QuickOptions label="Docenas completas publicables" options={[...QUICK_DOZENS.map(v=>({value:String(v),label:String(v)})),{value:'0',label:'Sin stock'}]} value={docenas} custom={customStock} busy={busy} quantity onSelect={v=>{setCustomStock(false);change(setDocenas,v);}} customLabel="Más" onCustom={()=>{setCustomStock(true);change(setDocenas,'');}}>
    <Field title="Otra cantidad de docenas"><input name="modelStock" type="number" step="1" min="0" max="178956970" value={docenas} disabled={busy} onChange={e=>change(setDocenas,e.target.value)} required/></Field>
   </QuickOptions><small className="field-hint">{docenas!==''&&Number.isSafeInteger(Number(docenas))&&Number(docenas)>=0?rup(Number(docenas)*12)+' prendas publicables':'Selecciona una cantidad.'}</small></div>}
  </div>
  {duplicates.length>0&&<div className="ev-duplicate-name" role="status"><p><b>Ya existe «{name}» en talla {normalizeSize(size)}.</b> Escribe en «Detalle» qué lo distingue (brillo, diseño, color…){takenDetails.length?'. Detalles ya usados: '+takenDetails.join(', '):''}.</p>
   <button type="button" className="pill" disabled={busy} onClick={()=>changeName(setDetail,normalizeName((detail?detail+' ':'')+arrival))}>＋ Usar «{arrival}»</button></div>}
  {model&&<p className="small-note">Los pedidos conservan sus datos históricos. Nombre y talla se protegen si existen compromisos pendientes; el precio nuevo solo afecta futuras ventas.</p>}
  <div className="palette-selector"><div className="ev-register-section-title"><b>03</b> Colores disponibles</div>
   <div className="palette-title"><strong>Colores que ofrece este modelo</strong><span>{selected.length} seleccionados</span></div>
   <div className="ev-color-actions"><button type="button" className="button button-outline" disabled={busy||!activeColors.length} onClick={()=>change(setSelected,activeColors.map(c=>c.id))}>Seleccionar todos</button><button type="button" className="button button-outline" disabled={busy||!selected.length} onClick={()=>change(setSelected,[])}>Limpiar</button>
   {paletteSources.length>0&&<button type="button" className="button button-outline ev-copy-palette" disabled={busy} aria-expanded={showPaletteCopy} onClick={()=>setShowPaletteCopy(v=>!v)}>{showPaletteCopy?'Cerrar paletas':'Copiar paleta de modelo'} <span aria-hidden="true">{showPaletteCopy?'⌃':'⌄'}</span></button>}</div>
   {showPaletteCopy&&paletteSources.length>0&&<div className="ev-palette-source-list" role="group" aria-label="Paletas de otros modelos">{paletteSources.map(m=><button className="button button-outline" type="button" key={m.id} disabled={busy} onClick={()=>{change(setSelected,m.colorIds.filter(id=>activeColors.some(c=>c.id===id)));setShowPaletteCopy(false);}}>{m.name} · {m.size_label}</button>)}</div>}
   {activeColors.length?<div className="color-select-grid">{activeColors.map(c=><ColorChip key={c.id} color={c} disabled={busy} selected={selected.includes(c.id)} onClick={()=>change(setSelected,selected.includes(c.id)?selected.filter(x=>x!==c.id):[...selected,c.id])}/>)}</div>:<Notice>Primero crea un color desde la paleta.</Notice>}
   {validSelected.length!==selected.length&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>change(setSelected,validSelected)}>Retirar colores inactivos</button>}
  </div>
  {unchanged&&<p className="small-note" role="status">Sin cambios por guardar. Modifica algún dato o elige otra fotografía.</p>}
  {!activeColors.length&&<p className="small-note" role="status">Crea al menos un color activo en la paleta para registrar el producto.</p>}
  {/* UX-3 (U5): el botón de guardar queda fijo abajo mientras se completa el formulario. */}
  <div className="ev-sticky-actions ev-model-form-actions">
   {localError&&<p className="form-error" role="alert">{localError}</p>}
   <button className="button button-primary full" type="submit" disabled={busy||!activeColors.length||unchanged}>{busy?'Guardando…':model?'Guardar corrección auditada':'Registrar producto e inventario'}</button>
  </div>
 </form>;
}

export {Catalog};
