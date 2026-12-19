'use client';
// Hoja reutilizable (UX-3, 19-12-2026). Es la misma de los filtros de UX-1, separada para usarla en otras tareas
// cortas: en teléfono sube desde abajo y desde 700 px es un panel lateral. Cabecera con icono, título y cierre;
// cuerpo con desplazamiento propio; pie fijo con las acciones. Con cambios sin guardar (dirty), Escape o tocar
// fuera de la hoja preguntan antes de descartarlos; la «×» y «Cancelar» cierran porque son explícitos.
import {useEffect,useId,useLayoutEffect,useRef} from 'react';
import {UiIcon} from './brand.jsx';
import {useConfirmation} from './confirmation-dialog.jsx';

export function SheetDialog({open,onClose,title,subtitle,icon='filter',closeLabel='Cerrar',footer,children,dirty=false,busy=false,onSubmit,className='',id:givenId}){
 const autoId=useId().replace(/:/g,''),id=givenId||autoId;
 const dialog=useRef(null);
 const {ask}=useConfirmation();
 // Valores actuales para los eventos del diálogo, que pueden llegar mientras se espera la confirmación.
 const current=useRef({});
 Object.assign(current.current,{open,dirty,busy,onClose});
 useEffect(()=>{
  const node=dialog.current;if(!node)return;
  if(open&&!node.open){if(typeof node.showModal==='function')node.showModal();else node.setAttribute('open','');}
  if(!open&&node.open)node.close?.();
 },[open]);
 // Si la hoja se desmonta abierta (por ejemplo, al guardar), se cierra antes de quitarla: el foco vuelve al botón que
 // la abrió.
 useLayoutEffect(()=>{const node=dialog.current;return ()=>{if(node?.open)node.close?.();};},[]);
 function reopen(){const node=dialog.current;if(node&&current.current.open&&!node.open&&typeof node.showModal==='function')node.showModal();}
 // Cierre accidental: Escape, tocar fuera o el navegador cerrando la hoja por su cuenta. Un aviso de cierre que llega
 // cuando la hoja ya se volvió a abrir (por ejemplo, tras el doble montaje de desarrollo) se ignora.
 async function requestClose(){
  const state=current.current;
  if(state.asking)return;
  if(state.busy){reopen();return;}
  if(state.dirty){
   state.asking=true;
   const answer=await ask({severity:'warning',title:'Descartar cambios',message:'Lo que escribiste en esta ventana todavía no se guardó.',confirmLabel:'Descartar'});
   state.asking=false;
   if(!answer){reopen();return;}
  }
  current.current.onClose();
 }
 const Inner=onSubmit?'form':'div';
 return <dialog ref={dialog} id={id} className={'ev-filter-sheet ev-sheet'+(className?' '+className:'')} aria-labelledby={id+'-title'}
  onCancel={e=>{e.preventDefault();requestClose();}}
  onClose={()=>{if(current.current.open&&!dialog.current?.open)requestClose();}}
  onClick={e=>{if(e.target===e.currentTarget)requestClose();}}>
  <Inner className="ev-filter-sheet-inner" onSubmit={onSubmit}>
   <header className="ev-filter-sheet-head">
    <span className="ev-filter-head-icon" aria-hidden="true"><UiIcon name={icon}/></span>
    <div className="ev-sheet-title"><h2 id={id+'-title'}>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>
    <button type="button" className="ev-icon-button" aria-label={closeLabel} onClick={onClose}><UiIcon name="close"/></button>
   </header>
   <div className="ev-filter-sheet-body">{children}</div>
   {footer&&<footer className="ev-filter-sheet-foot">{footer}</footer>}
  </Inner>
 </dialog>;
}
