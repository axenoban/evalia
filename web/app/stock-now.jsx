'use client';
// «Stock ahora» (decisión del propietario, 15-12-2026): primer bloque del Resumen.
// «Llegó hoy · para alistar ya» va resaltado arriba; lo anterior está «En tienda», por talla y lo más reciente primero.
// Vista en lista (rápida) o con fotos (para mostrar a clientes); la elección se recuerda en este navegador.
import {useCallback,useEffect,useRef,useState} from 'react';
import {UiIcon} from './brand.jsx';
import {formatAvailableDozens,formatModelDozenPrice} from '../lib/dashboard-presentation.js';
import {arrivalLabel,photoOrder,stockNow} from '../lib/stock-now.js';
import {Empty,ProductImage} from './ui-common.jsx';

const VIEW_KEY='evalia.stockNow.view';
const GROUP_PREVIEW=8;
const todayText=today=>today===null?'Llegó hoy':'Hoy llegaron '+formatAvailableDozens(today);

function DashboardProductCard({model,stock,badge,today,onOpen}){
 const blocked=Boolean(stock?.blocked);
 const available=Number(stock?.available??0);
 const exhausted=!blocked&&available===0;
 return <article className={'ev-model-card'+(blocked?' ev-model-blocked':exhausted?' ev-model-exhausted':'')+(today?' is-today':'')}>
  <div className="ev-model-photo">
   <ProductImage model={model} large/>
   {blocked&&<span className="ev-model-photo-status">En revisión</span>}
   {exhausted&&<span className="ev-model-photo-status">Sin existencias</span>}
  </div>
  <div className="ev-model-details">
   <h3 title={model.name}><button type="button" className="ev-card-stretch" onClick={()=>onOpen(model)} aria-label={(blocked||exhausted?'Ver en productos: ':'Nuevo pedido con ')+model.name}>{model.name}</button></h3>
   {today?<span className="ev-today-chip">{today}</span>:
    badge&&<span className={'ev-recent-model'+(badge==='Stock nuevo'?' ev-restocked-model':'')}>{badge}</span>}
   <span className="ev-stock-caption">Stock disponible · talla {model.size_label||'sin talla'}</span>
   <strong className="ev-stock-count">{blocked?'En revisión':formatAvailableDozens(stock?.available??0)}</strong>
   <span className="ev-model-price">{formatModelDozenPrice(model.price_dozen_bs)}</span>
  </div>
 </article>;
}

function StockRow({row,onOpen}){
 const {model,available,blocked,badge}=row;
 return <li className={'ev-sn-row'+(row.isToday?' is-today':'')+(blocked?' is-blocked':'')}>
  <span className="ev-sn-thumb" aria-hidden="true"><ProductImage model={model}/></span>
  <span className="ev-sn-main">
   <button type="button" className="ev-card-stretch ev-sn-name" onClick={()=>onOpen(model)}
    aria-label={(blocked?'Ver en productos: ':'Nuevo pedido con ')+model.name+' talla '+(model.size_label||'sin talla')}>{model.name}</button>
   <span className="ev-sn-meta">
    <span className="ev-size-chip">{model.size_label||'Sin talla'}</span>
    {row.isToday?<b className="ev-today-chip">{todayText(row.today)}</b>:<span>{arrivalLabel(row.days)}</span>}
    {!row.isToday&&badge&&<span className={'ev-recent-model'+(badge==='Stock nuevo'?' ev-restocked-model':'')}>{badge}</span>}
   </span>
  </span>
  <span className="ev-sn-qty"><strong>{blocked?'En revisión':formatAvailableDozens(available)}</strong>
   <small>libres · {formatModelDozenPrice(model.price_dozen_bs)}</small></span>
 </li>;
}

function StoreGroup({group,onOpen}){
 const [all,setAll]=useState(false);
 const rows=all?group.rows:group.rows.slice(0,GROUP_PREVIEW),rest=group.rows.length-GROUP_PREVIEW;
 const title=group.key==='SIN TALLA'?'Sin talla':'Talla '+group.label;
 return <div className="ev-sn-group">
  <h4>{title} <small>{group.rows.length} modelo(s) · {formatAvailableDozens(group.units)} libres</small></h4>
  <ul className="ev-sn-list">{rows.map(r=><StockRow key={r.model.id} row={r} onOpen={onOpen}/>)}</ul>
  {rest>0&&<button type="button" className="ev-section-link ev-sn-more" aria-expanded={all} onClick={()=>setAll(v=>!v)}>
   {all?'Ver menos':'Ver '+rest+' modelo(s) más'}</button>}
 </div>;
}

function PhotoTrack({rows,onOpen}){
 const trackRef=useRef(null);
 const [edges,setEdges]=useState({prev:false,next:false});
 const update=useCallback(()=>{
  const el=trackRef.current;
  if(!el)return;
  setEdges({prev:el.scrollLeft>2,next:el.scrollLeft+el.clientWidth<el.scrollWidth-2});
 },[]);
 useEffect(()=>{
  update();
  window.addEventListener('resize',update);
  return ()=>window.removeEventListener('resize',update);
 },[update,rows.length]);
 const shift=direction=>{
  const el=trackRef.current;
  if(el)el.scrollBy({left:direction*Math.max(220,el.clientWidth*.72),behavior:'smooth'});
 };
 return <div className="ev-photo-wrap">
  <div className="ev-carousel-buttons" aria-label="Desplazar modelos">
   <button type="button" aria-label="Ver modelos anteriores" disabled={!edges.prev} onClick={()=>shift(-1)}>‹</button>
   <button type="button" aria-label="Ver más modelos" disabled={!edges.next} onClick={()=>shift(1)}>›</button>
  </div>
  <div ref={trackRef} className="ev-model-track" role="region" tabIndex={0} aria-label="Carrusel de modelos y disponibilidad" onScroll={update}>
   {rows.map(r=><DashboardProductCard key={r.model.id} model={r.model} stock={r.stock} badge={r.badge}
    today={r.isToday?todayText(r.today):''} onOpen={onOpen}/>)}
  </div>
 </div>;
}

export function StockNow({models,stock,hasModels,onOpen,onManage}){
 const view=stockNow(models,stock);
 const [mode,setMode]=useState('list');
 useEffect(()=>{try{if(window.localStorage.getItem(VIEW_KEY)==='photos')setMode('photos');}catch{}},[]);
 const choose=next=>{setMode(next);try{window.localStorage.setItem(VIEW_KEY,next);}catch{}};
 return <section className="ev-zone ev-zone-catalog ev-stock-now" aria-labelledby="ev-stock-now-heading">
  <header className="ev-zone-header">
   <div className="ev-zone-heading"><span className="ev-zone-icon" aria-hidden="true"><UiIcon name="catalog"/></span>
    <div><h2 id="ev-stock-now-heading">Stock ahora</h2>
     {view.models>0&&<p className="ev-sn-totals"><span>{view.models} modelo(s) · {formatAvailableDozens(view.units)} libres</span>
      {view.totals.map(t=><span key={t.key} className="ev-sn-chip">{t.label} <b>{t.models}</b></span>)}</p>}
    </div>
   </div>
   <div className="ev-zone-actions">
    {view.rows.length>0&&<div className="ev-view-toggle" role="group" aria-label="Forma de ver el stock">
     <button type="button" aria-pressed={mode==='list'} onClick={()=>choose('list')}>Lista</button>
     <button type="button" aria-pressed={mode==='photos'} onClick={()=>choose('photos')}>Con fotos</button>
    </div>}
    {onManage&&<button type="button" className="ev-section-link" onClick={onManage}>Administrar productos <span aria-hidden="true">→</span></button>}
   </div>
  </header>
  {!view.rows.length?(hasModels?<Empty title="Todos los modelos están agotados" detail="Cuando cargues una llegada en Productos, el modelo aparece aquí como «Llegó hoy»."/>:
   <Empty title="Aún no hay modelos" detail="Registra un modelo y su inventario desde Productos."/>):
  mode==='photos'?<PhotoTrack rows={photoOrder(view)} onOpen={onOpen}/>:
  <div className="ev-sn-body">
   <div className={'ev-sn-today'+(view.today.length?'':' is-empty')}>
    <h3><span className="ev-head-icon" aria-hidden="true"><UiIcon name="arrival"/></span> Llegó hoy · para alistar ya
     {view.today.length>0&&<small>{view.today.length} modelo(s){!view.todayUnknown&&view.todayUnits>0?' · '+formatAvailableDozens(view.todayUnits):''}</small>}</h3>
    {view.today.length?<ul className="ev-sn-list">{view.today.map(r=><StockRow key={r.model.id} row={r} onOpen={onOpen}/>)}</ul>:
     <p className="ev-sn-empty">Hoy no se cargó mercadería nueva. Lo disponible está en tienda.</p>}
   </div>
   {view.groups.length>0&&<div className="ev-sn-store">
    <h3><span className="ev-head-icon" aria-hidden="true"><UiIcon name="store"/></span> En tienda <small>llegó antes de hoy</small></h3>
    {view.groups.map(g=><StoreGroup key={g.key} group={g} onOpen={onOpen}/>)}
   </div>}
  </div>}
 </section>;
}
