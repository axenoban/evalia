'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {optimizePhoto} from '../../lib/photo-optimize.js';

const money=n=>new Intl.NumberFormat('es-BO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n||0))+' Bs';
// R2b: el cliente informa su pago con el comprobante. Queda «en revisión» hasta que EVALIA lo apruebe.
export default function ClientPaymentForm({orders}){
 const router=useRouter();
 const payable=(orders||[]).filter(o=>o.status==='active'&&Number(o.pending)>0);
 const [orderId,setOrderId]=useState(payable[0]?.id??''),[amount,setAmount]=useState(payable[0]?String(Number(payable[0].pending).toFixed(2)):'');
 const [file,setFile]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(null),[qrOk,setQrOk]=useState(true);
 const requestId=useRef(null);
 if(!payable.length)return <p className="ev-cart-note">No tienes saldos pendientes. ¡Gracias!</p>;
 const selected=payable.find(o=>o.id===orderId)??payable[0];
 function reset(next){requestId.current=null;setMessage(null);next?.();}
 async function submit(e){
  e.preventDefault();
  if(busy)return;
  if(!/^\d+(\.\d{1,2})?$/.test(amount.trim())||Number(amount)<=0){setMessage({type:'err',text:'Escribe el monto pagado, por ejemplo 380 o 380.50.'});return;}
  if(!file){setMessage({type:'err',text:'Adjunta la foto o captura del comprobante.'});return;}
  if(!requestId.current)requestId.current=crypto.randomUUID();
  setBusy(true);setMessage(null);
  try{
   const receipt=await optimizePhoto(file);
   if(receipt.size>2*1024*1024){setMessage({type:'err',text:'La imagen es demasiado grande. Envía una captura del comprobante.'});return;}
   const body=new FormData();
   body.set('orderId',selected.id);body.set('amount',amount.trim());body.set('requestId',requestId.current);body.set('receipt',receipt);
   const res=await fetch('/api/cliente-pago-enlace',{method:'POST',body,credentials:'same-origin',cache:'no-store'});
   const result=await res.json().catch(()=>({}));
   if(!res.ok){setMessage({type:'err',text:result.error||'No se pudo enviar el aviso.'});return;}
   requestId.current=null;setFile(null);
   setMessage({type:'ok',text:'¡Aviso enviado! EVALIA revisará tu comprobante; el saldo se actualiza cuando lo apruebe.'});
   router.refresh();
  }catch{setMessage({type:'err',text:'Sin conexión. Vuelve a tocar «Enviar aviso de pago»: no se duplicará.'});}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} className="ev-pay-form">
  {qrOk&&<div className="ev-pay-qr"><img src="/api/cliente-qr" alt="QR oficial de pago de EVALIA" width={220} height={220} onError={()=>setQrOk(false)}/>
   <a className="ev-store-cta outline" href="/api/cliente-qr?download=1">Descargar QR</a></div>}
  {payable.length>1&&<label className="ev-store-field">Pedido<select value={selected.id} disabled={busy} onChange={e=>reset(()=>{const o=payable.find(x=>x.id===e.target.value);setOrderId(o.id);setAmount(String(Number(o.pending).toFixed(2)));})}>
   {payable.map(o=><option key={o.id} value={o.id}>Pedido #{o.reference} · saldo {money(o.pending)}</option>)}</select></label>}
  {payable.length===1&&<p className="ev-cart-note">Pedido #{selected.reference} · saldo {money(selected.pending)}</p>}
  {Number(selected.reported)>0&&<p className="ev-cart-note">Ya informaste {money(selected.reported)} que EVALIA está revisando.</p>}
  <label className="ev-store-field">Monto pagado (Bs)<input inputMode="decimal" value={amount} disabled={busy} onChange={e=>reset(()=>setAmount(e.target.value))}/></label>
  <label className="ev-store-field">Foto o captura del comprobante<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>reset(()=>setFile(e.target.files?.[0]??null))}/></label>
  <button className="ev-store-cta" type="submit" disabled={busy}>{busy?'Enviando…':'Enviar aviso de pago'}</button>
  {message&&<p className={'ev-store-msg '+message.type} role={message.type==='err'?'alert':'status'}>{message.text}</p>}
 </form>;
}
