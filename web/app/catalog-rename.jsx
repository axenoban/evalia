'use client';
// Catálogo: ordenar nombres antiguos al formato «Modelo base · detalle» (decisión del propietario, 14-12-2026).
// Cada fila sugiere un nombre; el propietario lo revisa y guarda uno por uno con la misma edición auditada de la
// ficha (talla, precio, colores y foto no cambian). Los pedidos ya registrados conservan el nombre con que se vendió.

import {useMemo,useRef,useState} from 'react';
import {baseNameOptions,composeModelName,nameConflict,normalizeName,suggestModelName} from '../lib/product-data.js';
import {searchKey} from '../lib/search-text.js';
import {uuid} from './ui-common.jsx';

function RenameRow({model,suggestion,stock,colors,models,duplicateSuggestion,onSave,busy}){
 const [base,setBase]=useState(suggestion.base),[detail,setDetail]=useState(suggestion.detail);
 const request=useRef({name:'',id:''});
 const name=composeModelName(base,detail);
 const conflict=name?nameConflict(models,model,name):null;
 const activeColors=(model.colorIds??[]).filter(id=>colors.some(c=>c.id===id&&c.is_active));
 const blocked=Number(stock?.reserved)>0||Number(stock?.pending_delivery)>0?'Tiene pedidos o reservas en curso: se podrá renombrar cuando se entreguen.':
  !activeColors.length?'Sin colores activos: edita la ficha completa.':null;
 const unchanged=!name||name===normalizeName(model.name);
 const repeated=!conflict&&duplicateSuggestion&&searchKey(name)===searchKey(suggestion.name);
 async function save(){
  if(busy||blocked||conflict||unchanged)return;
  if(request.current.name!==name)request.current={name,id:uuid()};
  await onSave({model,name,size:model.size_label,price:String(model.price_dozen_bs),colorIds:activeColors,photo:null,requestId:request.current.id});
 }
 return <li className="ev-rename-row">
  <div className="ev-rename-current"><small>Nombre actual · talla {model.size_label}</small><strong>{model.name}</strong></div>
  <div className="ev-rename-fields">
   <label className="field"><span className="field-label">Modelo base</span><input list="ev-rename-bases" value={base} maxLength={80} disabled={busy} onChange={e=>setBase(e.target.value)}/></label>
   <label className="field"><span className="field-label">Detalle</span><input value={detail} maxLength={60} placeholder="brillo, diseño, color…" disabled={busy} onChange={e=>setDetail(e.target.value)}/></label>
  </div>
  <div className="ev-rename-result">
   <p>Quedará: <strong>{name||'—'}</strong></p>
   {conflict&&<p className="form-error" role="alert">Ya existe «{conflict.name}» en talla {conflict.size_label}. Agrega un detalle que los distinga (brillo, diseño, precio).</p>}
   {repeated&&<p className="small-note">Otro modelo de la misma talla tiene la misma sugerencia: cambia el detalle de uno de los dos.</p>}
   {blocked&&<p className="small-note">{blocked}</p>}
   <button type="button" className="button button-outline" disabled={busy||Boolean(blocked)||Boolean(conflict)||unchanged} onClick={save}>Guardar nombre</button>
  </div>
 </li>;
}

export function RenameModels({data,onSave,busy}){
 const rows=useMemo(()=>{
  const list=data.models.filter(m=>m.is_active).map(m=>({model:m,suggestion:suggestModelName(m,data.models)})).filter(r=>r.suggestion);
  const counts=new Map();
  for(const r of list){const k=searchKey(r.suggestion.name)+'|'+r.model.size_label;counts.set(k,(counts.get(k)??0)+1);}
  return list.map(r=>({...r,duplicate:counts.get(searchKey(r.suggestion.name)+'|'+r.model.size_label)>1}))
   .sort((a,b)=>a.suggestion.name.localeCompare(b.suggestion.name,'es')||a.model.size_label.localeCompare(b.model.size_label,'es'));
 },[data.models]);
 const bases=useMemo(()=>baseNameOptions(data.models,30),[data.models]);
 if(!rows.length)return null;
 return <details className="ev-rename">
  <summary><span><strong>Ordenar nombres</strong> · {rows.length} {rows.length===1?'modelo':'modelos'} con nombre antiguo</span><span aria-hidden="true">⌄</span></summary>
  <div className="ev-rename-body">
   <p className="small-note">Sugerencia «Modelo base · detalle» a partir de los nombres que comparten varios modelos. Revisa y guarda cada uno; la talla, el precio, los colores y la foto no cambian, y los pedidos ya registrados conservan su nombre.</p>
   <datalist id="ev-rename-bases">{bases.map(b=><option key={b} value={b}/>)}</datalist>
   <ol className="ev-rename-list">{rows.map(r=><RenameRow key={r.model.id+'-'+r.model.updated_at} model={r.model} suggestion={r.suggestion} stock={data.stock[r.model.id]}
    colors={data.colors} models={data.models} duplicateSuggestion={r.duplicate} onSave={onSave} busy={busy}/>)}</ol>
  </div>
 </details>;
}
