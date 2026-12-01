'use client';
import {useState} from 'react';

// El cliente escribe su número y EVALIA le envía su enlace personal por WhatsApp (no inicia sesión).
export default function LinkRequestForm({compact=false}){
 const [value,setValue]=useState(''),[state,setState]=useState('idle'),[error,setError]=useState('');
 async function submit(e){
  e.preventDefault();
  if(state==='sending')return;
  const digits=value.replace(/\D/g,'');
  if(digits.length<8||digits.length>15){setError('Escribe tu número de WhatsApp completo, por ejemplo 70012345.');return;}
  setState('sending');setError('');
  try{
   const res=await fetch('/api/cliente-solicitud',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',
    body:JSON.stringify({whatsapp:digits,website:new FormData(e.currentTarget).get('website')||''})});
   const result=await res.json().catch(()=>({}));
   if(!res.ok){setError(result.error||'No pudimos registrar tu solicitud.');setState('idle');return;}
   setState('done');
  }catch{setError('Sin conexión. Intenta nuevamente.');setState('idle');}
 }
 if(state==='done')return <p className="ev-store-msg ok" role="status">Listo. Si tu número está registrado en EVALIA, te enviaremos tu enlace personal por WhatsApp.</p>;
 return <form className={'ev-link-request'+(compact?' compact':'')} onSubmit={submit}>
  <label className="ev-store-field">¿Ya eres cliente? Escribe tu WhatsApp y te enviamos tu enlace para pedir
   <input inputMode="tel" autoComplete="tel" placeholder="Ej.: 70012345" value={value} onChange={e=>{setValue(e.target.value);setError('');}} maxLength={20}/></label>
  <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="ev-hp"/>
  <button className="ev-store-cta" type="submit" disabled={state==='sending'}>{state==='sending'?'Enviando…':'Pedir mi enlace'}</button>
  {error&&<p className="ev-cart-error" role="alert">{error}</p>}
 </form>;
}
