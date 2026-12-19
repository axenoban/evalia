'use client';

import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {adjustStock,adjustStockBatch,adminAllowed,archiveCompletedOrders,archiveModel,archiveOrder,authUser,cleanupArchivedPhotos,cleanupReplacedPhoto,completeOrder,confirmReservation,createCustomer,createModel,createOrder,editProduct,generateMissingThumbnails,issueOrderLink,loadMyAccess,loadWorkspace,loadWorkspaceLight,quickCheckout,reactivateProduct,reportPayment,reviewPayment,reviseOrder,revokeOrderLink,saveColor,saveRealQr,setOrderGroupPrepared,signIn,signOut,updateCustomer,updateOrderDelivery,uploadPhoto} from '../lib/api.js';
import {getSupabase} from '../lib/supabase.js';
import {inspectAdminMfa,withOwnerReauthentication} from '../lib/mfa-client.js';
import MfaGate from './mfa-gate.jsx';
import {CONFIRMED_REFRESH_WARNING,writeThenRefresh} from '../lib/write-confirmation.js';
import dynamic from 'next/dynamic';
import {BrandMark,UiIcon} from './brand.jsx';
import {ConfirmationProvider,useConfirmation} from './confirmation-dialog.jsx';
import {printOrder,printShippingLabels} from '../lib/order-print.js';
import {canAddModelToOrder,initialModelPortion} from '../lib/order-selection.js';
import {isGroupPrepared,preparationGroups} from '../lib/order-preparation.js';
import {emptyBooking,hasBookingDraft,repeatBooking} from '../lib/booking-review.js';
import {Field,Notice,ToastNotifications,uuid} from './ui-common.jsx';
import {Dashboard} from './dashboard-panel.jsx';
import {Catalog} from './catalog-panel.jsx';
import {ClientPanel} from './clients-panel.jsx';
import {BookingPanel} from './booking-panel.jsx';
import {PaymentReview} from './payments-panel.jsx';
import {Orders} from './orders-panel.jsx';
import {GlobalSearch} from './global-search.jsx';
import {sessionAccess,workspaceMenu} from '../lib/access.js';

// Paquete 4 (guía, punto 22): módulos exclusivos del administrador global se descargan solo al abrirlos.
const AdminAccounts=dynamic(()=>import('./admin-accounts.jsx'),{ssr:false,loading:()=><div className="ev-skeleton-list" role="status" aria-label="Cargando usuarios"><span/><span/><span/></div>});
const OwnerStats=dynamic(()=>import('./owner-stats.jsx'),{ssr:false,loading:()=><div className="ev-skeleton-list" role="status" aria-label="Cargando estadísticas"><span/><span/><span/></div>});
const FinancePanel=dynamic(()=>import('./finance-panel.jsx'),{ssr:false,loading:()=><div className="ev-skeleton-list" role="status" aria-label="Cargando finanzas"><span/><span/><span/></div>});
// Accesos por usuario (19-12-2026): el menú y cada acción salen de los permisos de la sesión (lib/access.js).
// El propietario los define en «Usuarios y accesos»; el servidor vuelve a validar cada operación (evalia_can).
const FULL_REFRESH_MS=5*60*1000;
// Menú inferior en móvil/tablet: 4 accesos directos y «Más» con el resto (Pagos, Clientes, Finanzas, Usuarios).
// En PC se usa el menú lateral completo; esta barra solo se muestra bajo 1000 px.
const MOBILE_PRIMARY=['home','catalog','booking','orders'];
// Nombre del rol para el pie del menú lateral (sin términos técnicos).
const ROLE_NAMES={owner:'Propietario',operator:'Administrador',seller:'Vendedor'};
function MobileNav({menu,tab,onNavigate}){
 const [open,setOpen]=useState(false);
 const ref=useRef(null);
 const primary=menu.filter(([id])=>MOBILE_PRIMARY.includes(id));
 const secondary=menu.filter(([id])=>!MOBILE_PRIMARY.includes(id));
 const secondaryActive=secondary.some(([id])=>id===tab);
 useEffect(()=>{
  if(!open)return;
  const outside=e=>{if(!ref.current?.contains(e.target))setOpen(false);};
  const escape=e=>{if(e.key==='Escape')setOpen(false);};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[open]);
 function go(id){setOpen(false);onNavigate(id);}
 return <nav ref={ref} className="mobile-nav" aria-label="Navegación móvil">
  {primary.map(([id,label])=><button key={id} type="button" aria-current={tab===id?'page':undefined} onClick={()=>go(id)} className={tab===id?'active':''}>
   <span><UiIcon name={id}/></span><small>{id==='booking'?'Nuevo':label}</small></button>)}
  {secondary.length>0&&<div className="ev-mobile-more">
   <button type="button" aria-expanded={open} aria-controls="ev-mobile-more-menu" aria-current={secondaryActive?'page':undefined} className={secondaryActive||open?'active':''} onClick={()=>setOpen(v=>!v)}>
    <span><UiIcon name="more"/></span><small>{secondaryActive?secondary.find(([id])=>id===tab)?.[1]:'Más'}</small></button>
   {open&&<div id="ev-mobile-more-menu" className="ev-mobile-more-menu" role="group" aria-label="Más secciones">
    {secondary.map(([id,label])=><button key={id} type="button" aria-current={tab===id?'page':undefined} className={tab===id?'active':''} onClick={()=>go(id)}><UiIcon name={id}/><span>{label}</span></button>)}
   </div>}
  </div>}
 </nav>;
}
// booting: vista inicial (HTML estático) mientras carga la aplicación. Se ve el formulario de inmediato
// (Paquete 4: LCP del inicio) pero no se puede escribir ni enviar hasta que la app esté lista.
function Login({onLogin,onRetryLogout,logoutPending,busy,error,booting=false}){
 const [showPassword,setShowPassword]=useState(false);
 return <main className="login-screen"><section className="login-card">
  <div className="brand brand-large"><BrandMark/><div><b>EVALIA</b><small>GESTIÓN COMERCIAL</small></div></div>
  <p className="eyebrow">ACCESO ADMINISTRATIVO</p><h1>Tu catálogo, tus pedidos, tu control.</h1>
  <p className="description">Inicia sesión para trabajar con la información real de tu negocio.</p>
  {process.env.NEXT_PUBLIC_EVALIA_STATIC_PREVIEW==='1'&&<Notice>Vista administrativa en GitHub Pages. El portal privado del cliente requiere alojamiento Next.js con servidor.</Notice>}
  <form id="evalia-login" name="evalia-login" method="post" autoComplete="on" onSubmit={e=>{
    e.preventDefault();
    if(busy)return;
    const values=new FormData(e.currentTarget);
    onLogin(String(values.get('email')||'').trim(),String(values.get('password')||''));
   }}>
   <Field title="Correo del administrador"><input id="evalia-login-email" type="email" name="email" required autoComplete="username"
    autoCapitalize="none" spellCheck={false} placeholder="Correo de acceso…" readOnly={booting}/></Field>
   <Field title="Contraseña"><input id="evalia-login-password" type={showPassword?'text':'password'} name="password" required autoComplete="current-password"
    autoCapitalize="none" spellCheck={false} placeholder="Contraseña…" readOnly={booting}/></Field>
   <button className="button button-ghost" type="button" aria-controls="evalia-login-password" aria-pressed={showPassword} disabled={booting}
    onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Ocultar contraseña':'Mostrar contraseña'}</button>
   {error&&<p role="alert" className="form-error">{error}</p>}
   <button className="button button-primary full" disabled={busy||logoutPending} type="submit">{busy?'Verificando…':'Entrar al panel'}</button>
   {logoutPending&&<button className="button button-outline full" type="button" disabled={busy} onClick={onRetryLogout}>Reintentar cierre de sesión</button>}
  </form>
  <p className="small-note"><a href="/cuenta">¿Olvidaste tu contraseña?</a></p>
  <p className="small-note">En tu dispositivo personal puedes guardar la contraseña con el gestor del navegador. Cierra sesión al usar un dispositivo compartido. No existe registro público de cuentas.</p>
 </section></main>;
}
export default function HomePage(){return <ConfirmationProvider><EvaliaWorkspace/></ConfirmationProvider>;}
// Esqueleto del panel mientras llegan los datos (reemplaza «Cargando…»): misma estructura que el Resumen.
function WorkspaceSkeleton(){
 return <div className="ev-workspace-skeleton" role="status" aria-live="polite" aria-label="Cargando productos y registros">
  <span className="ev-skeleton ev-sk-title"/>
  <div className="ev-sk-metrics"><span className="ev-skeleton"/><span className="ev-skeleton"/></div>
  <div className="ev-sk-cards">{[0,1,2,3].map(i=><span key={i} className="ev-skeleton"/>)}</div>
  <div className="ev-skeleton-list"><span/><span/><span/></div>
  <span className="ev-sr-only">Cargando productos y registros…</span>
 </div>;
}
function EvaliaWorkspace(){
 const {cancel:cancelConfirmation,isOpen:confirmationOpen}=useConfirmation();
 const [tab,setTab]=useState('home'),[data,setData]=useState(null),[ready,setReady]=useState(false);
 const [bookingDraft,setBookingDraft]=useState(emptyBooking),[focusOrder,setFocusOrder]=useState(null);
 // Búsqueda única: abre Clientes o Productos con el texto buscado (la clave n vuelve a montar la sección).
 const [searchSeed,setSearchSeed]=useState({tab:'',text:'',archived:false,n:0});
 const bookingWrite=useRef(false);
 const {ask}=useConfirmation();
 const [authenticated,setAuthenticated]=useState(false),[forbidden,setForbidden]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [logoutPending,setLogoutPending]=useState(false);
 // Rol y accesos reales de la sesión (owner=administrador global, operator=administrador, seller=vendedor).
 const [access,setAccess]=useState(()=>sessionAccess(null));
 const {role,owner,can}=access;
 const [mfaGate,setMfaGate]=useState(null),pendingIdentity=useRef(null);
 const [canEnrollMfa,setCanEnrollMfa]=useState(false);
 const menu=workspaceMenu(access);
 // Una sección quitada mientras la app está abierta lleva a la primera permitida (nunca se muestra sin permiso).
 const activeTab=menu.some(([id])=>id===tab)?tab:menu[0]?.[0]??'';
 const refreshGeneration=useRef(0),authGeneration=useRef(0),authorizedUser=useRef(null);
 const blockingSeq=useRef(0),dataRef=useRef(null);
 useEffect(()=>{dataRef.current=data;},[data]);
 const db=useMemo(()=>getSupabase(),[]);
 const configured=Boolean(db);
 const clearAccess=useCallback(()=>{
  cancelConfirmation();
  authGeneration.current++;
  refreshGeneration.current++;
  setBookingDraft(emptyBooking());setFocusOrder(null);
  authorizedUser.current=null;pendingIdentity.current=null;setMfaGate(null);setCanEnrollMfa(false);
  setAccess(sessionAccess(null));
  setAuthenticated(false);setData(null);setForbidden(false);setMessage('');setTab('home');
 },[cancelConfirmation]);
 // Modos: completo y bloqueante (escrituras, manual, acceso) o automático en segundo plano (liviano cada minuto,
 // completo cada 5 min o al volver a la pestaña). El segundo plano nunca cierra una confirmación abierta.
 const refresh=useCallback(async({background=false,light=false}={})=>{
  if(!background)cancelConfirmation();
  const generation=++refreshGeneration.current;
  const expected=authorizedUser.current;
  if(!expected)return;
  try{
   const user=await authUser();
   // D9: identidad y autorización antes de consultar el espacio. Rendimiento (14-12-2026): los accesos propios se
   // consultan junto con la autorización (un viaje menos); se descartan si el acceso no está autorizado.
   const [allowed,accessResult]=user?.id===expected?await Promise.all([adminAllowed(),loadMyAccess().catch(()=>null)]):[false,null];
   const permitted=user?.id===expected&&allowed;
   if(generation!==refreshGeneration.current)return;
   if(!permitted){
    clearAccess();setError('Tu acceso ya no está autorizado. Inicia sesión nuevamente.');return;
   }
   setAccess(sessionAccess(accessResult));
   const previous=dataRef.current;
   // Las fotos firmadas hace menos de 45 min se reutilizan también en la lectura completa.
   const snapshot=light&&previous?.base?await loadWorkspaceLight(previous):await loadWorkspace(previous);
   if(generation===refreshGeneration.current){
    if(!background)cancelConfirmation();
    const seq=background?blockingSeq.current:++blockingSeq.current;
    setData({...snapshot,refreshKind:background?'background':'blocking',blockingSeq:seq});
   }
  }catch(e){
   if(generation!==refreshGeneration.current)return;
   // En segundo plano se conservan los datos visibles y se informa el error; en modo bloqueante se retiran.
   if(!background){cancelConfirmation();setData(null);}
   throw e;
  }
 },[clearAccess,db,cancelConfirmation]);
 const authorize=useCallback(async(user,generation)=>{
  if(!user||generation!==authGeneration.current)return 'cancelled';
  pendingIdentity.current=user.id;
  const state=await inspectAdminMfa(db,user.id);
  if(generation!==authGeneration.current)return 'cancelled';
  if(state.step==='enroll'||state.step==='challenge'){
   setMfaGate({identity:user.id,...state});return 'mfa';
  }
  if(state.step!=='check-server'||!await adminAllowed()){
   if(generation!==authGeneration.current)return 'cancelled';
   pendingIdentity.current=null;setMfaGate(null);return 'denied';
  }
  if(generation!==authGeneration.current)return 'cancelled';
  pendingIdentity.current=null;setMfaGate(null);setCanEnrollMfa(state.factors.length===0);authorizedUser.current=user.id;setAuthenticated(true);setForbidden(false);
  // Panel progresivo: el acceso ya está verificado, así que se muestra el panel con esqueletos de carga y los datos
  // llegan después (sin esperar la carga completa para pintar). Las guardas de generación descartan respuestas viejas.
  const identity=user.id;
  refresh().catch(()=>{if(authorizedUser.current===identity)setError('Acceso autorizado, pero no se pudieron cargar los datos. Pulsa Actualizar.');});
  return 'authorized';
 },[db,refresh]);
 useEffect(()=>{
  let active=true;
  if(!db){setReady(true);return;}
  const generation=authGeneration.current;
  authUser().then(async user=>{
    if(!active||generation!==authGeneration.current||!user)return;
    const outcome=await authorize(user,generation);
    if(active&&generation===authGeneration.current)setForbidden(outcome==='denied');
  }).catch(()=>{if(active&&generation===authGeneration.current)setError('No se pudo verificar el acceso. Inténtalo nuevamente.');})
   .finally(()=>{if(active)setReady(true);});
  const {data:listener}=db.auth.onAuthStateChange((event,session)=>{
    if(!active)return;
    if(event==='SIGNED_OUT'){clearAccess();return;}
    const expected=authorizedUser.current||pendingIdentity.current;
    if((event==='SIGNED_IN'||event==='TOKEN_REFRESHED')&&expected&&session?.user?.id!==expected){
     clearAccess();setError('La cuenta cambió en otra pestaña. Inicia sesión nuevamente.');
    }
  });
  return ()=>{active=false;refreshGeneration.current++;authGeneration.current++;listener.subscription.unsubscribe();};
 },[db,authorize,clearAccess]);
 // Con una confirmación abierta solo se verifica que la sesión siga autorizada, sin cerrarla ni recargar datos.
 const verifyAccessOnly=useCallback(async()=>{
  const expected=authorizedUser.current;
  if(!expected)return;
  const user=await authUser();
  const permitted=user?.id===expected&&await adminAllowed();
  if(authorizedUser.current!==expected)return;
  if(!permitted){clearAccess();setError('Tu acceso ya no está autorizado. Inicia sesión nuevamente.');}
 },[clearAccess]);
 useEffect(()=>{
  if(!authenticated)return;
  const run=reason=>{
   if(document.visibilityState!=='visible')return;
   const fail=()=>setError('No se pudo verificar el acceso o actualizar los datos. Pulsa Actualizar.');
   if(confirmationOpen()){verifyAccessOnly().catch(fail);return;}
   const loadedAt=dataRef.current?.fullLoadedAt??0;
   const light=reason==='timer'&&Date.now()-loadedAt<FULL_REFRESH_MS;
   refresh({background:true,light}).catch(fail);
  };
  const tick=()=>run('timer');
  const revalidate=()=>run('visible');
  const timer=setInterval(tick,60000);
  document.addEventListener('visibilitychange',revalidate);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',revalidate);};
 },[authenticated,refresh,confirmationOpen,verifyAccessOnly]);
 async function login(email,password){
  if(busy||logoutPending)return;
  setBusy(true);setError('');setForbidden(false);
  const generation=++authGeneration.current;
  try{
   const session=await signIn(email,password);
   if(generation!==authGeneration.current)return;
   const outcome=session?.user?await authorize(session.user,generation):'denied';
   if(outcome==='denied'){
    if(generation!==authGeneration.current)return;
    clearAccess();
    try{await signOut();setLogoutPending(false);setError('No se pudo iniciar sesión. Verifica tus credenciales y autorización.');}
    catch{setLogoutPending(true);setError('No se pudo cerrar la sesión no autorizada. Reintenta el cierre.');}
    return;
   }
  }catch{
   if(generation===authGeneration.current)setError('No se pudo iniciar sesión. Verifica tus credenciales y conexión.');
  }finally{setBusy(false);}
 }
 function startOptionalMfa(){
  if(busy||!canEnrollMfa||!authorizedUser.current)return;
  const identity=authorizedUser.current;
  clearAccess();pendingIdentity.current=identity;setMfaGate({identity,step:'enroll',factors:[]});
 }
 async function finishMfa(identity){
  if(pendingIdentity.current!==identity)return;
  const generation=authGeneration.current,user=await authUser();
  if(user?.id!==identity||generation!==authGeneration.current)throw Error('La sesión cambió.');
  const outcome=await authorize(user,generation);
  if(outcome!=='authorized'&&outcome!=='cancelled')throw Error('No se pudo autorizar el acceso. Cierra sesión e inténtalo nuevamente.');
 }
 async function logout(){
  if(busy)return;
  clearAccess();setError('');setBusy(true);
  try{await signOut();setLogoutPending(false);}
  catch{setLogoutPending(true);setError('No se pudo cerrar la sesión en el servidor. Reintenta antes de dejar el dispositivo.');}
  finally{setBusy(false);}
 }
 async function mutation(fn,success){
  if(busy||!authorizedUser.current)return false;
  const actor=authorizedUser.current;
  setBusy(true);setError('');setMessage('');
  try{
   const result=await writeThenRefresh(fn,refresh);
   if(!result.confirmed){
    if(authorizedUser.current===actor)setError(result.error?.message||'No se pudo confirmar la operación. Verifica el registro antes de reintentar.');
    return false;
   }
   if(authorizedUser.current===actor){
    setMessage(success);
    if(!result.refreshed)setError(CONFIRMED_REFRESH_WARNING);
   }
   return true;
  }finally{setBusy(false);}
 }
 async function refreshManually(){
  if(busy||!authorizedUser.current)return;
  const actor=authorizedUser.current;
  setBusy(true);setError('');setMessage('');
  try{await refresh();if(authorizedUser.current===actor)setMessage('Datos actualizados.');}
  catch(e){if(authorizedUser.current===actor)setError(e.message||'No se pudieron actualizar los datos.');}
  finally{setBusy(false);}
 }
 async function addModel(values){
  return mutation(async()=>{
   const req=values.requestId||uuid(),path=values.photo?await uploadPhoto(values.photo,req):null;
   await createModel({...values,imagePath:path,requestId:req});
  },'El modelo y su stock quedaron registrados.');
 }
 async function saveModelEdit(params){
  const actor=authorizedUser.current;let cleanupPending=false;
  const ok=await mutation(async()=>{
   const imagePath=params.photo?await uploadPhoto(params.photo,params.requestId):null;
   // Only clean the previous path after a confirmed write, and only when no active product references it.
   await editProduct({modelId:params.model.id,name:params.name,size:params.size,price:params.price,colorIds:params.colorIds,imagePath,expectedUpdatedAt:params.model.updated_at,requestId:params.requestId});
   if(imagePath&&params.model.image_path&&imagePath!==params.model.image_path){
    try{await cleanupReplacedPhoto(params.model.image_path);}catch{cleanupPending=true;}
   }
  },'Ficha actualizada; los pedidos históricos conservan sus datos.');
  if(ok&&cleanupPending&&authorizedUser.current===actor)setMessage('Ficha actualizada; la fotografía anterior quedó pendiente de limpieza.');
  return ok;
 }
 async function archiveProduct(model){
  const actor=authorizedUser.current;
  let cleanupPending=false;
  const ok=await mutation(async()=>{
   const result=await archiveModel(model);
   if(result?.photo_path){try{await cleanupArchivedPhotos([result.photo_path]);}catch{cleanupPending=true;}}
  },'Producto inhabilitado; el historial permanece intacto.');
  if(ok&&cleanupPending&&authorizedUser.current===actor)setMessage('Producto inhabilitado; fotografía pendiente de limpieza. Actualiza y utiliza la opción de limpieza.');
  return ok;
 }
 // Cada talla se marca por separado (M y XL/2XL los preparan personas distintas); SQL marca el pedido completo.
 const changePreparation=(o,group,label)=>{
  const done=isGroupPrepared(o,group),others=preparationGroups(o).filter(g=>g.group!==group&&!isGroupPrepared(o,g.group));
  return mutation(()=>setOrderGroupPrepared({orderId:o.id,group,prepared:!done,expectedVersion:o.preparation_version}),
   done?'Talla '+label+' nuevamente en preparación.':others.length?'Talla '+label+' preparada. Falta: '+others.map(g=>g.label).join(', ')+'.':'Talla '+label+' preparada. Pedido completo y listo.');
 };
 const archiveSelectedOrder=(orderId,reason)=>mutation(()=>archiveOrder(orderId,reason),'Pedido archivado; historial conservado.');
 async function archiveCompleted(before,reason){
  const actor=authorizedUser.current;let archived=null;
  const ok=await mutation(async()=>{archived=await archiveCompletedOrders(before,reason);},'Pedidos completados archivados.');
  if(ok&&authorizedUser.current===actor)setMessage(archived?archived+(archived===1?' pedido completado archivado':' pedidos completados archivados')+'; cobros y entregas intactos.':'No había pedidos completados para archivar con ese criterio.');
  return ok;
 }
 const cleanArchivedPhotos=(paths)=>mutation(()=>cleanupArchivedPhotos(paths),'Fotografías archivadas eliminadas.');
 const optimizePhotos=(models)=>mutation(async()=>{const r=await generateMissingThumbnails(models);if(!r.done&&r.failed)throw Error('No se pudieron optimizar las fotos. Intenta nuevamente.');return r;},'Fotos optimizadas para clientes.');
 const saveCustomerEdit=(params)=>mutation(()=>updateCustomer({
  customerId:params.customer.id,name:params.name,whatsapp:params.whatsapp,
  method:params.method,destination:params.destination,
  expectedUpdatedAt:params.customer.updated_at,requestId:params.requestId
 }),'Ficha y destino corregidos con auditoría.');
 const addColor=(params)=>mutation(()=>saveColor(params),'Color guardado.');
 const reactivate=(params)=>mutation(()=>reactivateProduct({modelId:params.model.id,units:params.units,expectedUpdatedAt:params.model.updated_at,requestId:params.requestId}),'Producto reactivado con stock confirmado.');
 async function addClient(payload,returnRecord=false){
  const actor=authorizedUser.current;
  let duplicate=null,created=null;
  const ok=await mutation(async()=>{
   const result=await createCustomer(payload);created=result;
   if(result.state==='duplicate'){duplicate=result;throw Error('Se encontró otra ficha con ese WhatsApp. Confirma antes de continuar.');}
  },'Cliente registrado con categoría de entrega.');
  return authorizedUser.current===actor?(duplicate||(ok&&returnRecord?created:ok)):false;
 }
 const updateStock=(modelId,operation,units,version,requestId)=>
  mutation(()=>adjustStock({modelId,operation,units,version,requestId:requestId||uuid()}),'Stock actualizado.');
 // Llegada o conteo: todos los modelos en una operación (el costo sale de la ficha de cada talla, en Finanzas).
 const saveStockBatch=({items,success})=>mutation(()=>adjustStockBatch(items),success);
 async function order(attempt){
  if(busy||bookingWrite.current||!authorizedUser.current)return false;
  const actor=authorizedUser.current;bookingWrite.current=true;setBusy(true);setError('');setMessage('');
  setBookingDraft(current=>({...current,attempt}));
  try{
   const result=await writeThenRefresh(()=>createOrder(attempt.customerId,attempt.lines,attempt.requestId,attempt.delivery),refresh);
   if(authorizedUser.current!==actor)return false;
   if(!result.confirmed){
    const code=result.error?.code;
    // Explicit PostgreSQL validation failure rolls the transaction back. Transport failures do not.
    if(['40001','22023','22003','23514','P0002','42501'].includes(code)){
     setBookingDraft(current=>({...current,attempt:null}));
     try{await refresh();}catch{/* Keep server rejection visible; refresh can be retried manually. */}
    }
    if(authorizedUser.current===actor)setError(result.error?.message||'Resultado no confirmado. Reintenta el mismo registro.');return false;
   }
   setBookingDraft({...emptyBooking(),receipt:result.value});
   setMessage('Pedido confirmado con destino y precios congelados.');
   if(!result.refreshed)setError(CONFIRMED_REFRESH_WARNING);
   return true;
  }finally{bookingWrite.current=false;setBusy(false);}
 }
 function navigate(id){if(id==='orders')setFocusOrder(null);setTab(id);}
 function seedSearch(target,text,archived=false){setSearchSeed(s=>({tab:target,text,archived,n:s.n+1}));setTab(target);}
 const seedFor=target=>searchSeed.tab===target?searchSeed:null;
 function viewOrder(id){setFocusOrder(id);setTab('orders');}
 // Desde el resumen: agrega el modelo al borrador sin borrar lo ya elegido; la confirmación final sigue en Nuevo pedido.
 function startOrderWithModel(model){
  const stock=data?.stock[model.id];
  const activeColors=(data?.colors??[]).filter(c=>model.colorIds?.includes(c.id)&&c.is_active).length;
  if(!canAddModelToOrder(stock,activeColors)){navigate(can('productos')?'catalog':'booking');return;}
  if(bookingDraft.attempt){setTab('booking');return;}
  try{
   const portion=initialModelPortion(stock,activeColors);
   setBookingDraft(current=>{
    const base=current.receipt?emptyBooking():current;
    return Object.hasOwn(base.portions,model.id)?base:{...base,portions:{...base.portions,[model.id]:portion}};
   });
   setTab('booking');
  }catch(e){setError(e.message);}
 }
 async function repeatOrder(previous){
  if(busy||bookingDraft.attempt)return;
  if(hasBookingDraft(bookingDraft)&&!await ask({severity:'warning',title:'Reemplazar borrador',message:'El pedido anterior sustituirá tu borrador. Se revisarán precios y stock vigentes.',confirmLabel:'Reemplazar borrador'}))return;
  setBookingDraft(repeatBooking(previous,data.models));setFocusOrder(null);setTab('booking');
 }
 const editOrder=(args)=>mutation(()=>reviseOrder(args),'Pedido actualizado con auditoría; verifica el detalle y comunica el cambio al cliente.');
 const convert=(id)=>mutation(()=>confirmReservation(id,uuid()),'Registro anterior convertido en pedido, sin descontar inventario dos veces.');
 const report=(v)=>mutation(()=>reportPayment(v),'Aviso de pago guardado; pendiente de aprobación.');
 const checkoutFast=(details)=>mutation(()=>quickCheckout(details),
  details.action==='pay'
   ?'Pago total registrado y aprobado. El pedido queda pendiente de recogida.'
   :details.action==='deliver'
    ?'Entrega física total registrada. El pedido está COMPLETADO.'
    :'Pago y entrega total registrados. El pedido está COMPLETADO.');

 const approve=(id,action,note)=>mutation(()=>reviewPayment({reportId:id,action,requestId:uuid(),note}),
  action==='approve'?'Pago aprobado después de verificar su recepción.':'Revisión registrada sin mover dinero.');
 const complete=(orderId)=>mutation(()=>completeOrder({orderId,requestId:uuid()}),
  'Pedido COMPLETADO con pago y entrega íntegros.');
 const saveQr=(file,verified,requestId,password,code)=>mutation(()=>withOwnerReauthentication(db,password,code,scoped=>saveRealQr(file,verified,requestId,scoped)),
  'QR real registrado y disponible para pedidos activos.');
 async function issueLink(orderId){
  if(busy||!authorizedUser.current)return null;
  const actor=authorizedUser.current;
  setBusy(true);setError('');setMessage('');
  try{
   const result=await writeThenRefresh(()=>issueOrderLink(orderId),refresh);
   if(authorizedUser.current!==actor)return null;
   if(!result.confirmed){
    setError(result.error?.message||'No se pudo confirmar la creación del enlace. Verifica el estado antes de reintentar.');
    return null;
   }
   if(!result.refreshed){
    setError('El enlace fue creado, pero no se pudo actualizar el pedido. Actualiza antes de compartir o reemplazar el enlace.');
    return null;
   }
   setMessage('Enlace privado creado; compártelo solo con el destinatario.');
   return result.value;
  }finally{setBusy(false);}
 }
 const revokeLink=(orderId)=>mutation(()=>revokeOrderLink(orderId),'Enlace privado revocado.');

 const updateFulfillment=(args)=>mutation(()=>updateOrderDelivery(args),'Modalidad y destino del pedido actualizados.');
 const printSelected=(order,customer)=>{
  try{return printOrder({order,customer,models:data.models,colors:data.colors},window.open.bind(window));}
  catch(e){setError(e.message);return false;}
 };
 const printLabels=items=>{
  try{const n=printShippingLabels(items,window.open.bind(window));setMessage(n+(n===1?' etiqueta lista':' etiquetas listas')+' para imprimir.');return true;}
  catch(e){setError(e.message);return false;}
 };



 if(!configured)return <main className="setup-screen"><section className="setup-card">
  <BrandMark/><h1>Configuración de EVALIA</h1>
  <p>La aplicación operativa no tiene conexión a Supabase. La base ya está inicializada. Configura <code>NEXT_PUBLIC_SUPABASE_URL</code> y <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> en <code>web/.env.local</code>, usando únicamente la clave pública de tu proyecto. Después inicia sesión como administrador autorizado.</p>
  <p>No se mostrarán datos ficticios como si fueran operaciones reales.</p>
 </section></main>;
 // Mientras se verifica la sesión: quien no tiene sesión guardada ve el formulario desde el HTML inicial;
 // quien sí la tiene ve «Verificando…» (el script de layout marca <html> antes de pintar).
 if(!ready)return <><main className="loading ev-boot-checking">Verificando acceso administrativo…</main>
  <div className="ev-boot-login"><Login booting onLogin={()=>{}} onRetryLogout={()=>{}} logoutPending={false} busy error=""/></div></>;
 if(!authenticated&&mfaGate)return <MfaGate key={mfaGate.identity+':'+mfaGate.step} db={db} identity={mfaGate.identity} step={mfaGate.step} factors={mfaGate.factors} onVerified={finishMfa} onCancel={logout}/>;
 if(!authenticated)return forbidden?<main className="setup-screen"><section className="setup-card">
  <h1>Acceso restringido</h1><p>La cuenta no figura como administradora de EVALIA.</p>
  <button className="button button-outline" onClick={()=>{setForbidden(false);setError('');}}>Volver al acceso</button>
 </section></main>:<Login onLogin={login} onRetryLogout={logout} logoutPending={logoutPending} busy={busy} error={error}/>;
 return <div className="app-shell">
  <aside className="sidebar"><div className="brand"><BrandMark/>
   <div><b>EVALIA</b><small>GESTIÓN COMERCIAL</small></div></div>
   <p className="sidebar-label">ESPACIO DE TRABAJO</p>
   <nav className="sidebar-nav" aria-label="Navegación principal">{menu.map(([id,label,symbol])=>
    <button key={id} onClick={()=>navigate(id)} aria-current={activeTab===id?'page':undefined}
      className={activeTab===id?'active':''}><span className="nav-icon"><UiIcon name={id}/></span>{label}</button>)}</nav>
   <div className="sidebar-bottom"><span className="connected-dot"/><div><strong>Conectado</strong><small>{ROLE_NAMES[role]||'Sesión activa'}</small></div></div>
  </aside>
  <div className="workspace">
   <header className="topbar"><div className="breadcrumb"><BrandMark className="ev-mobile-brand"/>EVALIA <span>/</span>
    <strong>{menu.find(x=>x[0]===activeTab)?.[1]}</strong></div>
    {data&&<GlobalSearch data={data} canManage={can('productos')}
     onCustomer={c=>seedSearch('customers',c.name)} onOrder={viewOrder}
     onModel={m=>can('productos')?seedSearch('catalog',m.name,!m.is_active):startOrderWithModel(m)}/>}
    {/* UX-1: acciones como botones de icono de 44 px; en teléfono el texto se oculta y queda como nombre accesible. */}
    <div className="top-actions"><span className="live-label" title="Datos en línea"><span className="connected-dot"/> En línea</span>
     <button className="button button-ghost ev-top-action" onClick={refreshManually} disabled={busy} aria-label="Actualizar datos"><UiIcon name="refresh"/><span className="ev-top-label">Actualizar</span></button>
     {canEnrollMfa&&<button className="button button-ghost" onClick={startOptionalMfa} disabled={busy}>Activar MFA</button>}
     <button className="button button-ghost ev-top-action" onClick={logout} disabled={busy} aria-label="Salir del panel"><UiIcon name="logout"/><span className="ev-top-label">Salir</span></button></div>
   </header>
   <main id="main" className="main-content">
    {process.env.NEXT_PUBLIC_EVALIA_STATIC_PREVIEW==='1'&&<Notice>Vista administrativa de prueba alojada en GitHub Pages y conectada a Supabase. Los enlaces privados de clientes necesitan un servidor Next.js.</Notice>}
    <ToastNotifications error={error} message={message}
      onCloseError={()=>setError('')} onCloseMessage={()=>setMessage('')}/>
    {!data?(error?<div className="loading">No se pudieron obtener los registros. Revisa el error y pulsa Actualizar.</div>:<WorkspaceSkeleton/>):
      !activeTab?<Notice type="error">Tu cuenta no tiene secciones habilitadas. Pide al propietario que revise tus accesos.</Notice>:
      activeTab==='home'?<Dashboard data={data} setTab={navigate} onStartOrder={startOrderWithModel} onOpenOrder={viewOrder} can={can}/>:
      activeTab==='catalog'?<Catalog key={'catalog-'+(seedFor('catalog')?.n??0)} initialSearch={seedFor('catalog')?.text} initialArchived={seedFor('catalog')?.archived} data={data} onSaveColor={addColor} onCreateModel={addModel} onAdjust={updateStock} onAdjustBatch={saveStockBatch} canEdit={can('editarprod')} canCount={can('conteo')} onUpdateModel={saveModelEdit} onArchive={archiveProduct} onCleanup={cleanArchivedPhotos} onReactivate={reactivate} onOptimizePhotos={optimizePhotos} busy={busy}/>: 
      activeTab==='booking'?<BookingPanel data={data} draft={bookingDraft} setDraft={setBookingDraft} onOrder={order} onCreateClient={addClient} onView={viewOrder} onPrint={printSelected} onIssue={issueLink} onRevoke={revokeLink} busy={busy} canShare={can('editarcli')} canPrint={can('aprobar')}/>: 
      activeTab==='orders'?<Orders data={data} focusOrder={focusOrder} onClearFocus={()=>setFocusOrder(null)} onRepeat={repeatOrder} onReport={report} onComplete={complete} onQuick={checkoutFast} onIssueLink={issueLink} onRevokeLink={revokeLink} onConvertLegacy={convert} onUpdateFulfillment={updateFulfillment} onPrint={printSelected} onPrintLabels={printLabels} onEdit={editOrder} onArchiveOrder={archiveSelectedOrder} onArchiveCompleted={archiveCompleted} onPreparation={changePreparation} onReviewPayments={can('pagos')?()=>navigate('payments'):null} busy={busy} can={can}/>:  
      activeTab==='payments'?<PaymentReview data={data} onReview={approve} onSaveQr={saveQr} busy={busy} canReview={can('aprobar')} canManageQr={owner}/>: 
      activeTab==='stats'?<OwnerStats canSeeCosts={can('vercostos')}/>:
      activeTab==='finance'?<FinancePanel data={data} can={can} owner={owner}/>:
      activeTab==='security'?<AdminAccounts/>:
      <ClientPanel key={'customers-'+(seedFor('customers')?.n??0)} initialSearch={seedFor('customers')?.text} data={data} onCreate={addClient} onUpdate={saveCustomerEdit} busy={busy} canEdit={can('editarcli')} onOpenOrder={viewOrder}/>}
   </main>
   <footer className="footer">EVALIA · Destaca en cada detalle <span>Panel administrativo · Moneda Bs · Zona horaria Bolivia</span></footer>
  </div>
  <MobileNav menu={menu} tab={activeTab} onNavigate={navigate}/>
 </div>;
}
