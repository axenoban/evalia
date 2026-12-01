'use client';
import {useEffect,useState} from 'react';
import {CLIENT_MARKER_COOKIE} from '../../lib/client-order.js';

// Paquete 3: botón del encabezado del catálogo cacheado. Todos reciben la misma página; si este teléfono tiene
// el indicador (sin datos personales) de un enlace guardado, se consulta su estado y se ofrece «Hacer mi pedido».
export default function CatalogCta({whatsapp}){
 const [active,setActive]=useState(false);
 useEffect(()=>{
  if(!document.cookie.split('; ').includes(CLIENT_MARKER_COOKIE+'=1'))return;
  let live=true;
  fetch('/api/cliente-estado',{cache:'no-store',credentials:'same-origin'}).then(r=>r.json()).then(s=>{
   if(!live)return;
   if(s.active===true)setActive(true);
   else if(s.active===false)document.cookie=CLIENT_MARKER_COOKIE+'=; Max-Age=0; Path=/; SameSite=Lax';
  }).catch(()=>{});
  return ()=>{live=false;};
 },[]);
 if(active)return <a className="ev-store-cta" href="/cliente">Hacer mi pedido</a>;
 return whatsapp?<a className="ev-store-cta" href={'https://wa.me/'+whatsapp+'?text='+encodeURIComponent('Hola EVALIA, quiero mi enlace personal para hacer pedidos.')} rel="noopener noreferrer">Pedir mi enlace por WhatsApp</a>:null;
}
