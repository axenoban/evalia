'use client';
// Enlace público del catálogo (Resumen, Productos y Clientes).

import {useState} from 'react';
import {UiIcon} from './brand.jsx';

// R2: compartir el catálogo público (/catalogo). Es información pública: cualquier miembro del personal puede enviarla.
// Pedir sigue requiriendo el enlace personal; el mensaje lo indica para que el cliente lo solicite.
function CatalogShare({onOpenCustomers=null}){
 const [open,setOpen]=useState(false),[hint,setHint]=useState('');
 const url=open&&typeof window!=='undefined'?window.location.origin+'/catalogo':'';
 const message='Hola, este es el catálogo mayorista de EVALIA con modelos, colores y precios por docena:\n'+url+'\nPara hacer tu pedido, pídenos tu enlace personal por este chat.';
 async function copy(text,ok){try{await navigator.clipboard.writeText(text);setHint(ok);}catch{setHint('No se pudo copiar automáticamente; mantén presionado el enlace para copiarlo.');}}
 async function share(){try{await navigator.share({title:'Catálogo EVALIA',text:message});}catch(e){if(e?.name!=='AbortError')setHint('No se pudo abrir el menú de compartir; usa «Enviar por WhatsApp».');}}
 return <section className="ev-share-strip surface" aria-label="Catálogo para clientes">
  <div className="ev-share-head">
   <div><strong>Catálogo para clientes</strong><small>Fotos, colores, precios y disponibilidad. Para pedir, cada cliente usa su enlace personal.</small></div>
   <div className="ev-share-actions">
    <button type="button" className="button button-primary" aria-expanded={open} onClick={()=>{setOpen(v=>!v);setHint('');}}>{open?'Cerrar':'↗ Compartir catálogo'}</button>
    {onOpenCustomers&&<button type="button" className="button button-outline" onClick={onOpenCustomers}><UiIcon name="link"/>Enlaces personales</button>}
   </div>
  </div>
  {open&&<div className="ev-share-body">
   <p className="ev-share-url"><span>{url}</span></p>
   {/* Acción principal a lo ancho; secundarias en columnas iguales (2 o 3 según el dispositivo). */}
   <a className="button button-primary ev-share-main" href={'https://wa.me/?text='+encodeURIComponent(message)} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
   <div className="ev-share-secondary">
    <button type="button" className="button button-outline" onClick={()=>copy(url,'Enlace del catálogo copiado.')}>Copiar enlace</button>
    {typeof navigator!=='undefined'&&typeof navigator.share==='function'&&<button type="button" className="button button-outline" onClick={share}>Compartir</button>}
    <a className="button button-outline" href="/catalogo" target="_blank" rel="noopener">Ver catálogo</a>
   </div>
   {hint&&<p role="status" className="small-note">{hint}</p>}
  </div>}
 </section>;
}

export {CatalogShare};
