'use client';
// Usuarios y accesos (solo propietario). Invitar, recuperar, cambiar de rol o suspender (D9/R1) y, desde 19-12-2026,
// definir qué secciones ve y qué acciones hace cada cuenta. Todo cambio pide contraseña y autenticador del propietario
// (withOwnerReauthentication) y el servidor lo valida y lo registra (set_evalia_member_access, admin_access_events).
import {useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase.js';
import {validEmail} from '../lib/admin-account-contract.js';
import {withOwnerReauthentication} from '../lib/mfa-client.js';
import {listMemberAccess,setMemberAccess} from '../lib/api.js';
import {ACCESS_ACTIONS,ACCESS_GROUPS,ACCESS_SECTIONS,ACCESS_TEMPLATES,TEMPLATE_NAMES,accessChanges,hasSection,normalizePermissions,rolePermissions,templateOf,toggleAccess} from '../lib/access.js';
import {SheetDialog} from './sheet-dialog.jsx';
import {displayDate} from './ui-common.jsx';
import {UiIcon} from './brand.jsx';

const ROLE_LABELS={owner:'Administrador global',operator:'Administrador',seller:'Vendedor'};
const ROLE_HELP={operator:'Productos, pedidos, cobros y entregas.',seller:'Registra clientes y pedidos, informa pagos y consulta pedidos.'};
const shortName=email=>String(email||'Usuario').split('@')[0];
function templateLabel(account){
 const t=templateOf(account.permissions);
 return t?TEMPLATE_NAMES[t]:'Personalizado (base '+(TEMPLATE_NAMES[account.role]??account.role)+')';
}
function Pills({keys,empty}){
 return keys.length?<div className="ev-acc-pills">{keys.map(([key,label])=><span key={key} className={'ev-acc-pill'+(key==='fin'||key==='stats'||key==='vercostos'||key==='fichas'?' is-strong':'')}>{label}</span>)}</div>:<p className="small-note">{empty}</p>;
}
function AccessEditor({account,onClose,onSaved}){
 const [after,setAfter]=useState(account.permissions),[step,setStep]=useState('edit'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const changes=accessChanges(account.permissions,after);
 const template=templateOf(after),valid=hasSection(after);
 const gainsFinance=changes.some(c=>c.on&&c.key==='fin');
 function toggle(key,on){setError('');setAfter(list=>toggleAccess(list,key,on));}
 async function confirm(e){
  e.preventDefault();if(busy)return;
  const form=e.currentTarget,values=new FormData(form),password=values.get('password'),code=values.get('code');
  form.reset();setBusy(true);setError('');
  try{
   const result=await withOwnerReauthentication(getSupabase(),password,code,db=>setMemberAccess(db,account.user_id,after));
   onSaved(result?.changed===false?'Sin cambios: los accesos ya eran esos.':'Accesos de '+account.email+' guardados. Se aplican en su próxima acción.');
  }catch(err){setError(err.message||'No se pudieron guardar los accesos.');}
  finally{setBusy(false);}
 }
 const sw=([key,label,description])=>{const on=after.includes(key);
  return <label key={key} className={'ev-acc-switch'+(on?' is-on':'')}><input type="checkbox" role="switch" checked={on} disabled={busy} onChange={e=>toggle(key,e.target.checked)}/>
   <span><b>{label}</b><small>{description}</small>{key==='fin'&&on&&<small className="ev-acc-warn">⚠ Verá costos y márgenes del negocio (y, desde enero, la caja).</small>}</span></label>;};
 return <SheetDialog open onClose={onClose} dirty={changes.length>0} busy={busy} icon="key" className="ev-acc-sheet"
  title={step==='edit'?'Accesos de '+shortName(account.email):'Confirmar cambios'} subtitle={account.email}
  closeLabel="Cerrar accesos" onSubmit={step==='confirm'?confirm:undefined}
  footer={step==='edit'?<>
   <span className="ev-acc-count" role="status">{!valid?'Elige al menos una sección':changes.length?changes.length+(changes.length===1?' cambio sin guardar':' cambios sin guardar'):'Sin cambios'}</span>
   <button type="button" className="ev-filter-reset" disabled={busy} onClick={onClose}>Cancelar</button>
   <button type="button" className="ev-filter-apply" disabled={busy||!changes.length||!valid} onClick={()=>{setError('');setStep('confirm');}}>Guardar accesos</button>
  </>:<>
   <button type="button" className="ev-filter-reset" disabled={busy} onClick={()=>{setError('');setStep('edit');}}>Volver</button>
   <button type="submit" className="ev-filter-apply" disabled={busy}>{busy?'Guardando…':'Confirmar'}</button>
  </>}>
  {step==='edit'?<div className="ev-acc-body">
   <section className="ev-acc-group"><h3>Empezar desde</h3>
    <div className="ev-acc-templates" role="group" aria-label="Plantilla">
     {Object.keys(ACCESS_TEMPLATES).map(role=><button key={role} type="button" className={'pill'+(template===role?' active':'')} aria-pressed={template===role} disabled={busy} onClick={()=>{setError('');setAfter(normalizePermissions(ACCESS_TEMPLATES[role]));}}>{TEMPLATE_NAMES[role]}</button>)}
     <span className={'pill'+(template?'':' active')} aria-hidden={template?true:undefined}>{template?'Personalizado':'Personalizado ✓'}</span>
    </div>
    <p className="small-note">La plantilla no cambia el rol ({ROLE_LABELS[account.role]}); solo marca los accesos.</p>
   </section>
   <section className="ev-acc-group"><h3>Ve estas secciones</h3>{ACCESS_SECTIONS.map(sw)}</section>
   {ACCESS_GROUPS.map(([group,label])=><section key={group} className="ev-acc-group"><h3>{label}</h3>{ACCESS_ACTIONS.filter(a=>a[3]===group).map(sw)}</section>)}
   <p className="ev-acc-lock"><span aria-hidden="true">🔒</span> Usuarios y accesos: solo el propietario.</p>
   <p className="small-note">Cada acción incluye ver su sección: al marcarla se enciende la sección y al apagar una sección se apagan sus acciones.</p>
  </div>:<div className="ev-acc-body">
   <ul className="ev-acc-changes">{changes.map(c=><li key={c.key} className={c.on?'is-on':'is-off'}><b aria-hidden="true">{c.on?'+':'−'}</b><span>{changeText(c)}</span></li>)}</ul>
   {gainsFinance&&<p className="ev-acc-warn" role="note">⚠ Verá costos y márgenes del negocio.</p>}
   <label className="field"><span className="field-label">Tu contraseña de propietario</span><input name="password" type="password" autoComplete="current-password" required/></label>
   <label className="field"><span className="field-label">Código del autenticador</span><input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/></label>
   <p className="small-note">Se aplica en su próxima acción, aunque tenga la app abierta. Queda registrado quién cambió qué y cuándo.</p>
  </div>}
  {error&&<p className="form-error" role="alert">{error}</p>}
 </SheetDialog>;
}
// «Ahora ve Finanzas» / «Ya no puede: aprobar pagos y entregas».
function changeText(c){
 const section=ACCESS_SECTIONS.some(([key])=>key===c.key),name=section?c.label.slice(3):c.label;
 return (c.on?'Ahora ':'Ya no ')+(section?'ve ':'puede: ')+(section?name:name.charAt(0).toLowerCase()+name.slice(1));
}
function AccessMatrix({members,onOpen,disabled}){
 const row=(label,test,owner=true)=><tr key={label}><th scope="row">{label}</th>
  {[owner,...members.map(test)].map((yes,i)=><td key={i} className={yes?'is-yes':'is-no'}>{yes?<><span aria-hidden="true">✓</span><span className="ev-sr-only">Sí</span></>:<><span aria-hidden="true">—</span><span className="ev-sr-only">No</span></>}</td>)}</tr>;
 const head=label=><tr key={'grupo-'+label} className="ev-acc-gh"><th colSpan={members.length+2} scope="colgroup">{label}</th></tr>;
 return <section className="surface pad ev-acc-matrix" aria-labelledby="ev-acc-mtx">
  <div className="ev-fin-card-head"><h2 id="ev-acc-mtx">Quién puede qué</h2><small>Toca un nombre para cambiar sus accesos</small></div>
  <div className="table-scroll"><table className="ev-acc-table"><thead><tr><th scope="col">Acceso</th><th scope="col">Tú</th>
   {members.map(m=><th scope="col" key={m.user_id}><button type="button" className="ev-section-link" disabled={disabled} onClick={()=>onOpen(m)} aria-haspopup="dialog" title={m.email}>{shortName(m.email)}</button></th>)}</tr></thead>
   <tbody>
    {head('Ve estas secciones')}{ACCESS_SECTIONS.map(([key,label])=>row(label,m=>m.permissions.includes(key)))}
    {ACCESS_GROUPS.map(([group,label])=>[head(label),...ACCESS_ACTIONS.filter(a=>a[3]===group).map(([key,name])=>row(name,m=>m.permissions.includes(key)))])}
    {head('Administración')}{row('Usuarios y accesos',()=>false)}
   </tbody></table></div>
  <p className="small-note">El servidor revisa cada acceso: si quitas uno, esa acción queda bloqueada aunque la persona tenga la app abierta.</p>
 </section>;
}
export default function AdminAccounts(){
 const [accounts,setAccounts]=useState([]),[access,setAccess]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [action,setAction]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[editing,setEditing]=useState(null);
 async function reload(){
  const [{data,error},rows]=await Promise.all([getSupabase().rpc('list_evalia_admins'),listMemberAccess().catch(()=>null)]);
  if(error)throw Error('No se pudieron consultar las cuentas administrativas.');
  setAccounts(data||[]);
  setAccess(rows?new Map(rows.map(r=>[r.user_id,r])):null);
 }
 useEffect(()=>{reload().catch(e=>setError(e.message)).finally(()=>setLoading(false));},[]);
 // Accesos efectivos de cada cuenta (sin la migración de accesos: la plantilla de su rol, solo lectura).
 const withAccess=accounts.map(a=>({...a,permissions:normalizePermissions(access?.get(a.user_id)?.permissions??rolePermissions(a.role)),updated:access?.get(a.user_id)?.updated_at??null}));
 const members=withAccess.filter(a=>a.role==='operator'||a.role==='seller');
 function prepare(e){
  e.preventDefault();const values=new FormData(e.currentTarget),email=validEmail(values.get('email')),role=values.get('role')==='seller'?'seller':'operator';
  if(email){setError('');setMessage('');setAction({action:'invite',email,role});e.currentTarget.reset();}
 }
 async function execute(e){
  e.preventDefault();if(busy||!action)return;
  const form=e.currentTarget,values=new FormData(form),password=values.get('password'),code=values.get('code');
  form.reset();
  setBusy(true);setError('');setMessage('');
  try{
   await withOwnerReauthentication(getSupabase(),password,code,async(db,accessToken)=>{
    if(action.action==='role'){
     const {error}=await db.rpc('set_evalia_member_role',{p_target:action.userId,p_role:action.role});
     if(error)throw Error('No se pudo cambiar el rol.');
     setMessage('Rol actualizado a '+ROLE_LABELS[action.role]+'; sus accesos vuelven a la plantilla del rol. Aplica en su próxima actualización de datos.');
    }else if(action.action==='state'){
     const {error}=await db.rpc('set_evalia_operator_active',{p_target:action.userId,p_active:action.active});
     if(error)throw Error('No se pudo cambiar el acceso.');
     setMessage(action.active?'Acceso reactivado.':'Acceso suspendido.');
    }else{
     const body=action.action==='invite'?{action:'invite',email:action.email,role:action.role}:{action:'recovery',userId:action.userId};
     const res=await fetch('/api/admin-cuentas',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+accessToken},body:JSON.stringify(body),cache:'no-store'});
     const result=await res.json();
     if(!res.ok)throw Error(result.message||'No se pudo realizar la operación.');
     setMessage(result.message);
    }
   });
   setAction(null);await reload();
  }catch(e){setError(e.message||'No se pudo realizar la operación.');}
  finally{form.reset();setBusy(false);}
 }
 const open=account=>{if(access){setError('');setMessage('');setEditing(account);}};
 return <section className="surface pad ev-accounts">
  <h1>Usuarios y accesos</h1>
  <p className="small-note">Solo tú revisas y cambias qué ve y qué puede hacer cada persona. Los cambios piden tu contraseña y tu autenticador, y quedan registrados. Cada usuario recibe sus enlaces en su correo personal; no se muestran contraseñas ni enlaces de recuperación.</p>
  {error&&<p className="form-error" role="alert">{error}</p>}{message&&<p role="status" className="small-note ev-acc-message">{message}</p>}
  {!loading&&!access&&<p className="small-note" role="status">Los accesos por usuario todavía no están disponibles en esta base: cada cuenta usa la plantilla de su rol.</p>}
  <h2>Usuarios del panel</h2>{loading&&<p role="status">Consultando cuentas…</p>}
  <div className="ev-acc-cards">{withAccess.map(a=>{
   const sections=ACCESS_SECTIONS.filter(([key])=>a.permissions.includes(key)),actions=ACCESS_ACTIONS.filter(([key])=>a.permissions.includes(key));
   const member=a.role==='operator'||a.role==='seller';
   return <article className="record ev-acc-card" key={a.user_id}>
    <header className="record-head"><div><h3>{a.email}</h3><small>{ROLE_LABELS[a.role]??a.role} · {a.active?(a.confirmed?'Activo':'Invitación pendiente'):'Suspendido'}{member?' · '+templateLabel(a):''}</small></div></header>
    {member?<>
     <div><p className="ev-acc-label">Ve</p><Pills keys={sections} empty="Ninguna sección"/></div>
     <div><p className="ev-acc-label">Puede</p><Pills keys={actions} empty="Solo registrar y consultar"/></div>
     {a.updated&&<p className="small-note">Último cambio de accesos: {displayDate(a.updated)}</p>}
    </>:<p className="ev-acc-lock"><span aria-hidden="true">🔒</span> Acceso total. No se puede quitar ni cambiar.</p>}
    <div className="form-actions">
     {member&&access&&<button className="button button-primary" type="button" aria-haspopup="dialog" disabled={busy||!!action} onClick={()=>open(a)}><UiIcon name="key"/>Revisar accesos</button>}
     {a.active&&<button className="button button-outline" type="button" disabled={busy||!!action} onClick={()=>setAction({action:'recovery',userId:a.user_id,email:a.email})}>Enviar enlace de recuperación</button>}
     {member&&a.active&&<button className="button button-outline" type="button" disabled={busy||!!action} onClick={()=>setAction({action:'role',userId:a.user_id,role:a.role==='operator'?'seller':'operator',email:a.email})}>{a.role==='operator'?'Cambiar a Vendedor':'Cambiar a Administrador'}</button>}
     {member&&<button className="button button-outline" type="button" disabled={busy||!!action} onClick={()=>setAction({action:'state',userId:a.user_id,active:!a.active,email:a.email})}>{a.active?'Suspender acceso':'Reactivar acceso'}</button>}
    </div>
   </article>;})}</div>
  {action&&<form method="post" onSubmit={execute} className="surface pad">
   <h3>Confirma tu identidad</h3>
   <p className="small-note">{action.action==='invite'?'Invitar a '+action.email+' como '+ROLE_LABELS[action.role]:action.action==='role'?'Cambiar a '+action.email+' al rol '+ROLE_LABELS[action.role]+' (sus accesos vuelven a la plantilla del rol)':action.action==='recovery'?'Enviar recuperación al correo de '+action.email:(action.active?'Reactivar ':'Suspender ')+action.email}</p>
   <label className="field"><span className="field-label">Tu contraseña de propietario</span><input name="password" type="password" autoComplete="current-password" required/></label>
   <label className="field"><span className="field-label">Código del autenticador</span><input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/></label>
   <div className="form-actions"><button className="button button-primary" disabled={busy} type="submit">Confirmar operación</button>
   <button className="button button-outline" disabled={busy} type="button" onClick={()=>{setAction(null);setError('');}}>Cancelar</button></div>
  </form>}
  {access&&members.length>0&&<AccessMatrix members={members} onOpen={open} disabled={busy||!!action}/>}
  <form onSubmit={prepare} method="post" className="money-form">
   <h2>Invitar usuario</h2>
   <fieldset className="ev-role-choice"><legend className="field-label">Rol</legend>{['operator','seller'].map(r=><label key={r} className="ev-role-option"><input type="radio" name="role" value={r} defaultChecked={r==='operator'}/><span><b>{ROLE_LABELS[r]}</b><small>{ROLE_HELP[r]}</small></span></label>)}</fieldset>
   <label className="field"><span className="field-label">Correo del nuevo usuario</span><input name="email" type="email" autoComplete="off" required maxLength={254} placeholder="correo@ejemplo.com"/></label>
   <button className="button button-primary" disabled={busy||!!action} type="submit">Enviar invitación privada</button>
   <p className="small-note">Empieza con la plantilla de su rol; después puedes ajustar sus accesos.</p>
  </form>
  {editing&&<AccessEditor key={editing.user_id} account={editing} onClose={()=>setEditing(null)}
   onSaved={async text=>{setEditing(null);setMessage(text);try{await reload();}catch(e){setError(e.message);}}}/>}
 </section>;
}
