import { getSupabase } from './supabase.js';
import {optimizePhoto,makeThumbnail,thumbPathFor} from './photo-optimize.js';
import { readAllPages } from './workspace-pagination.js';
import { loadOrderPage } from './order-page.js';
import { loadOrderBoard } from './order-board.js';
import { loadFullWorkspace,loadLightWorkspace } from './workspace-loader.js';

function unwrap(result,action) {
  if(result.error) throw new Error(action+': '+result.error.message);
  return result.data;
}
const client=()=>{const db=getSupabase();if(!db)throw new Error('Configura las variables públicas de Supabase.');return db;};
export async function authUser(){
  const result=await client().auth.getUser();
  if(result.error?.name==='AuthSessionMissingError')return null;
  return unwrap(result,'Sesión')?.user??null;
}
export async function adminAllowed(){
  // R1: el acceso al panel incluye al vendedor; cada operación vuelve a validar su permiso en el servidor.
  return Boolean(unwrap(await client().rpc('is_evalia_staff'),'Autorización'));
}
export async function signIn(email,password){
  return unwrap(await client().auth.signInWithPassword({email,password}),'Acceso');
}
export async function signOut(){
  return unwrap(await client().auth.signOut(),'Cerrar sesión');
}
export const loadWorkspace=(previous=null,now=Date.now())=>loadFullWorkspace(client(),now,previous);
export const loadWorkspaceLight=(previous,now=Date.now())=>loadLightWorkspace(client(),previous,now);
export async function loadOrdersPage(params){return loadOrderPage(client(),params);}
export async function loadOrderById(id,signal){const result=await loadOrderPage(client(),{archived:false,range:{from:'',to:'',valid:true},page:1,size:10,orderId:id,signal});if(result.view?.items.length!==1||result.view.items[0].id!==id)throw Error('No se encontró el pedido vigente');return result;}
export async function saveColor({id=null,name,hex,active=true,expected=null,requestId}){
 return unwrap(await client().rpc('save_evalia_color',{p_id:id,p_name:name,p_hex:hex,p_active:active,p_expected:expected,p_request_id:requestId}),'Guardar color');
}
export async function editProduct({modelId,name,size,price,colorIds,imagePath,expectedUpdatedAt,requestId}){
 return unwrap(await client().rpc('edit_evalia_product',{p_model_id:modelId,p_name:name,p_size:size,p_price:price,p_colors:colorIds,p_image_path:imagePath,p_expected:expectedUpdatedAt,p_request_id:requestId}),'Editar producto');
}
export async function reactivateProduct({modelId,units,expectedUpdatedAt,requestId}){
 return unwrap(await client().rpc('reactivate_evalia_product',{p_id:modelId,p_units:units,p_expected:expectedUpdatedAt,p_request_id:requestId}),'Reactivar producto');
}
export async function productHistory(id){
 const db=client();
 const [events,old]=await Promise.all([readAllPages(()=>db.from('catalog_change_events').select('request_id,operation,previous_data,new_data,actor_id,created_at',{count:'exact'}).eq('entity_type','model').eq('entity_id',id).order('created_at',{ascending:false}).order('request_id'),['request_id'],'Cambios del catálogo'),readAllPages(()=>db.from('model_catalog_revisions').select('id,request_id,old_price,new_price,old_image_path,new_image_path,actor_id,created_at',{count:'exact'}).eq('model_id',id).order('created_at',{ascending:false}).order('id'),['id'],'Revisiones anteriores')]);
 const current=events.data.map(e=>({...e,source:'integral'})),seen=new Set(current.map(e=>e.request_id));
 return [...current,...old.data.filter(e=>!seen.has(e.request_id)).map(e=>({...e,operation:'price_photo',source:'legacy'}))].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
}
export async function createCustomer({name,whatsapp,method,destination,requestId,confirmDuplicate=false}){
 const result=unwrap(await client().rpc('create_evalia_customer',{
  p_name:name,p_whatsapp:whatsapp,p_method:method,p_destination:destination,
  p_request_id:requestId,p_confirm_duplicate:confirmDuplicate
 }),'Crear cliente');
 if(result?.state==='duplicate'&&Number.isInteger(result.count)&&result.count>0)return result;
 if(result?.state!=='created'||!result.id)throw Error('No se pudo confirmar el alta. Verifica antes de repetir.');
 return result;
}
export async function uploadPhoto(file,requestId=crypto.randomUUID()){
  if(!file)return null;
  const allowed=['image/png','image/jpeg','image/webp'];
  if(!allowed.includes(file.type)||file.size>5*1024*1024||file.size===0)throw new Error('La foto debe ser JPG, PNG o WebP de hasta 5 MB.');
  if(!/^[0-9a-f-]{36}$/i.test(requestId))throw Error('Identificador de carga inválido.');
  // Paquete 2: se sube la versión optimizada (≤ 1600 px, WebP) cuando resulta más liviana.
  file=await optimizePhoto(file);
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
  const bytes=await file.arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  const path='models/'+requestId+'-'+hash+'.'+ext;
  const storage=client().storage.from('evalia-models');
  const result=await storage.upload(path,file,{contentType:file.type,upsert:false});
  if(result.error){
   // No aceptar un 409 a ciegas: confirmar que los bytes existentes son los mismos.
   if(!['409','Duplicate'].includes(String(result.error.statusCode??result.error.code))&&!/already exists/i.test(result.error.message||''))unwrap(result,'Subir fotografía');
   const existing=unwrap(await storage.download(path),'Verificar fotografía del intento anterior');
   const prior=await crypto.subtle.digest('SHA-256',await existing.arrayBuffer());
   if(Array.from(new Uint8Array(prior),b=>b.toString(16).padStart(2,'0')).join('')!==hash)throw Error('La fotografía anterior no coincide; revisa antes de reintentar.');
  }
  // Miniatura para catálogo y tarjetas: si falla, se usa la foto completa (no bloquea el registro).
  try{await uploadThumbnail(storage,path,await makeThumbnail(file));}catch{}
  return path;
}
const isDuplicate=error=>['409','Duplicate'].includes(String(error?.statusCode??error?.code))||/already exists/i.test(error?.message||'');
async function uploadThumbnail(storage,path,blob){
  const thumb=thumbPathFor(path);
  if(!thumb||!blob)return false;
  const result=await storage.upload(thumb,blob,{contentType:'image/webp',upsert:false});
  if(result.error&&!isDuplicate(result.error))throw Error('Miniatura: '+result.error.message);
  return true;
}
// Crea las miniaturas que faltan a partir de la foto completa ya firmada (fotos subidas antes del Paquete 2).
export async function generateMissingThumbnails(models){
  const storage=client().storage.from('evalia-models');
  let done=0,failed=0;
  for(const m of models){
   if(!m.image_path||!m.fullImageUrl||m.thumbUrl)continue;
   try{
    const response=await fetch(m.fullImageUrl,{cache:'no-store'});
    if(!response.ok)throw Error('Descarga '+response.status);
    await uploadThumbnail(storage,m.image_path,await makeThumbnail(await response.blob()));
    done++;
   }catch{failed++;}
  }
  return {done,failed};
}
export async function createModel({name,size,price,colorIds,stockDocenas,imagePath,requestId}){
  return unwrap(await client().rpc('create_evalia_model',{
    p_name:name,p_size:size,p_price:price,p_color_ids:colorIds,
    p_initial_units:stockDocenas*12,p_request_id:requestId,p_image_path:imagePath
  }),'Registrar modelo');
}
export async function archiveModel(model){
 return unwrap(await client().rpc('archive_evalia_model',{p_model_id:model.id,p_expected_updated_at:model.updated_at}),'Inhabilitar producto');
}
export async function cleanupReplacedPhoto(path){
 if(!/^models\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path))throw Error('Ruta de foto inválida');
 const db=client();
 const refs=unwrap(await db.from('models').select('id').eq('image_path',path).eq('is_active',true).limit(1),'Comprobar referencias');
 if(refs.length)return false;
 await cleanupArchivedPhotos([path]);
 return true;
}
export async function cleanupArchivedPhotos(paths){
 const db=client();
 for(const path of new Set(paths)){
  if(!/^models\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path))throw new Error('Ruta de fotografía no válida.');
  // La miniatura se elimina junto con la foto (si no existe, no es un error).
  await db.storage.from('evalia-models').remove([thumbPathFor(path)]).catch(()=>null);
  unwrap(await db.storage.from('evalia-models').remove([path]),'Eliminar fotografía archivada');
  const removed=unwrap(await db.rpc('finalize_evalia_archived_photo',{p_image_path:path}),'Verificar eliminación');
  if(!removed)throw new Error('La fotografía aún existe o está vinculada a un modelo activo.');
 }
}
export async function setOrderGroupPrepared({orderId,group,prepared,expectedVersion}){
 return unwrap(await client().rpc('set_evalia_order_group_prepared',{p_order_id:orderId,p_group:group,p_prepared:prepared,p_expected_version:expectedVersion}),'Actualizar preparación');
}
export async function archiveOrder(orderId,reason){
 return unwrap(await client().rpc('archive_evalia_order',{p_order_id:orderId,p_reason:reason}),'Archivar pedido');
}
// Archiva en un paso los pedidos completados antes de la fecha indicada (máx. 500; omite los que tienen
// avisos de pago por revisar). Devuelve cuántos se archivaron.
export async function archiveCompletedOrders(before,reason){
 return unwrap(await client().rpc('archive_evalia_completed_orders',{p_completed_before:before,p_reason:reason}),'Archivar completados');
}
export async function loadPreparationBoard(signal){return loadOrderBoard(client(),signal);}
export async function updateCustomer({customerId,name,whatsapp,method,destination,expectedUpdatedAt,requestId}){
 return unwrap(await client().rpc('update_evalia_customer_delivery',{
  p_customer_id:customerId,p_name:name,p_whatsapp:whatsapp,
  p_preference:method,p_destination:destination,
  p_expected_updated_at:expectedUpdatedAt,p_request_id:requestId
 }),'Corregir ficha de cliente');
}

export async function adjustStock({modelId,operation,units,version,requestId}){
  return unwrap(await client().rpc('adjust_model_inventory',{
    p_model_id:modelId,p_operation:operation,p_units:units,
    p_expected_version:version,p_request_id:requestId
  }),'Ajustar stock');
}
// Llegada de mercadería o conteo de feria: varios modelos en una sola operación (todo o nada).
// items: [{modelId,operation:'add'|'set_available',units,version,requestId}]
export async function adjustStockBatch(items){
  return unwrap(await client().rpc('adjust_evalia_inventory_batch',{p_items:items.map(i=>({
    model_id:i.modelId,operation:i.operation,units:i.units,expected_version:i.version,request_id:i.requestId
  }))}),'Guardar stock');
}
export async function createOrder(customerId,lines,requestId,delivery){
 const result=await client().rpc('create_evalia_order_delivery',{
  p_customer_id:customerId,p_lines:lines,p_request_id:requestId,
  p_method:delivery.method,p_destination:delivery.destination
 });
 if(result.error){const error=new Error('Confirmar pedido: '+result.error.message);error.code=result.error.code;throw error;}
 if(typeof result.data!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.data)))throw Error('No se pudo verificar el identificador del pedido. Reintenta la misma solicitud.');
 return result.data;
}
/** Edición idempotente y auditada: solo pedido activo sin pagos/entregas/enlace. */
export async function reviseOrder({orderId,lines,expectedRevision,requestId}){
 return unwrap(await client().rpc('revise_evalia_order',{
  p_order_id:orderId,p_lines:lines,p_expected_revision:expectedRevision,p_request_id:requestId
 }),'Modificar pedido');
}
export async function updateOrderDelivery({orderId,method,destination,requestId}){
 return unwrap(await client().rpc('update_evalia_order_delivery',{
  p_order_id:orderId,p_method:method,p_destination:destination,
  p_request_id:requestId
 }),'Actualizar destino del pedido');
}
export async function confirmReservation(reservationId,requestId){
  return unwrap(await client().rpc('confirm_evalia_reservation',{
    p_reservation_id:reservationId,p_request_id:requestId
  }),'Convertir reserva');
}

export const PAYMENT_METHODS=['cash','qr','transfer'];
// UX-2 (D1, 17-12-2026): el medio de pago es opcional. Sin medio se usan las funciones originales y el cobro
// queda «Sin dato»; con medio se usan los envoltorios que lo guardan. Un medio desconocido se rechaza.
const optionalMethod=method=>{
 if(method===null||method===undefined||method==='')return null;
 if(!PAYMENT_METHODS.includes(method))throw new Error('Medio de pago desconocido: elige efectivo, QR o transferencia, o ninguno.');
 return method;
};
/** Declarar dinero informado sin aprobarlo ni modificar el saldo. El medio de pago es opcional. */
export async function reportPayment({orderId,amount,requestId,method=null,note=null}){
 if(!orderId)throw new Error('Solo se registran avisos de pago de pedidos confirmados.');
 const used=optionalMethod(method);
 if(!used)return unwrap(await client().rpc('report_evalia_payment',{
  p_reservation_id:null,p_order_id:orderId,p_amount:amount,p_request_id:requestId,p_note:note||null
 }),'Registrar declaración de pago');
 return unwrap(await client().rpc('report_evalia_payment_with_method',{
  p_order_id:orderId,p_amount:amount,p_request_id:requestId,p_method:used,p_note:note||null
 }),'Registrar declaración de pago');
}
export async function reviewPayment({reportId,action,requestId,note=null}){
 return unwrap(await client().rpc('review_evalia_payment',{
  p_report_id:reportId,p_action:action,p_request_id:requestId,p_note:note||null
 }),'Verificar pago');
}
/** Pago y/o entrega total confirmados por administrador, operación única e idempotente.
 * El medio de pago es opcional al cobrar; la entrega sola no lo lleva. */
export async function quickCheckout({orderId,action,requestId,method=null,note=null,moneyReceived=false,goodsDelivered=false}){
 if(action==='deliver')method=null;else method=optionalMethod(method);
 if(action!=='deliver'&&!method)return unwrap(await client().rpc('quick_evalia_checkout',{
  p_order_id:orderId,p_action:action,p_request_id:requestId,p_note:note||null,
  p_money_received:moneyReceived,p_goods_delivered:goodsDelivered
 }),'Registrar cobro/entrega express');
 return unwrap(await client().rpc('quick_evalia_checkout_with_method',{
  p_order_id:orderId,p_action:action,p_request_id:requestId,p_method:method,p_note:note||null,
  p_money_received:moneyReceived,p_goods_delivered:goodsDelivered
 }),'Registrar cobro/entrega express');
}
export async function completeOrder({orderId,requestId}){
 return unwrap(await client().rpc('complete_evalia_order',{
  p_order_id:orderId,p_request_id:requestId
 }),'Cerrar pedido');
}

function unwrapStorage(result,action){
 if(result.error)throw new Error(action+': '+result.error.message);
 return result.data;
}
export async function issueOrderLink(orderId){
 if(process.env.NEXT_PUBLIC_EVALIA_STATIC_PREVIEW==='1')
  throw new Error('GitHub Pages no ejecuta las rutas privadas. Para enlaces de clientes se necesita el despliegue completo de Next.js con servidor.');
 const status=await fetch('/api/portal-estado',{cache:'no-store',credentials:'same-origin'});
 const state=await status.json().catch(()=>({ready:false}));
 if(!status.ok||!state.ready)
  throw new Error('El backend privado del cliente no está configurado. Configura SUPABASE_SECRET_KEY solo en el servidor antes de emitir enlaces.');
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const raw=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const hashBytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
 const digest=Array.from(hashBytes,b=>b.toString(16).padStart(2,'0')).join('');
 await unwrap(await client().rpc('issue_evalia_order_link',{
  p_order_id:orderId,p_token_hash:digest
 }),'Emitir enlace privado');
 // El token existe únicamente en memoria de esta pestaña y en el enlace copiado.
 return window.location.origin+'/p/'+raw;
}
export async function revokeOrderLink(orderId){
 return unwrap(await client().rpc('revoke_evalia_order_link',{
  p_order_id:orderId
 }),'Revocar enlace');
}
// R2: enlace personal del cliente (solo administradores). Mismo token de 32 bytes; la base guarda solo su hash.
export async function issueCustomerLink(customerId){
 if(process.env.NEXT_PUBLIC_EVALIA_STATIC_PREVIEW==='1')
  throw new Error('GitHub Pages no ejecuta las rutas privadas del cliente.');
 const status=await fetch('/api/portal-estado',{cache:'no-store',credentials:'same-origin'});
 const state=await status.json().catch(()=>({ready:false}));
 if(!status.ok||!state.ready)
  throw new Error('El backend privado del cliente no está configurado. Configura SUPABASE_SECRET_KEY solo en el servidor antes de emitir enlaces.');
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const raw=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const hashBytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
 const digest=Array.from(hashBytes,b=>b.toString(16).padStart(2,'0')).join('');
 const version=unwrap(await client().rpc('issue_evalia_customer_link',{p_customer_id:customerId,p_token_hash:digest}),'Emitir enlace del cliente');
 // El token solo existe en esta pestaña y en el mensaje que el administrador copia.
 return {url:window.location.origin+'/c/'+raw,version};
}
export async function revokeCustomerLink(customerId){
 return unwrap(await client().rpc('revoke_evalia_customer_link',{p_customer_id:customerId}),'Revocar enlace del cliente');
}
// Solicitudes de enlace hechas por número de WhatsApp (RLS: solo administradores).
export async function loadLinkRequests(){
 const {data,error}=await client().from('customer_link_requests').select('id,customer_id,whatsapp,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(50);
 if(error)throw new Error('Solicitudes de enlace: '+error.message);
 return data||[];
}
export async function resolveLinkRequest(id,status){
 if(!['sent','dismissed'].includes(status))throw Error('Estado inválido');
 const db=client(),{data:auth}=await db.auth.getUser();
 const {data,error}=await db.from('customer_link_requests').update({status,resolved_at:new Date().toISOString(),resolved_by:auth?.user?.id}).eq('id',id).eq('status','pending').select('id');
 if(error)throw new Error('Atender solicitud: '+error.message);
 if(!data?.length)throw new Error('La solicitud ya fue atendida.');
 return true;
}
// Estado del enlace de todos los clientes en una sola consulta (RLS: solo administradores).
export async function customerLinkStatuses(){
 const {data,error}=await client().from('customer_access_links').select('customer_id,version,issued_at,revoked_at');
 if(error)throw new Error('Estado de enlaces: '+error.message);
 return new Map((data||[]).map(r=>[r.customer_id,r]));
}
export async function customerLinkStatus(customerId){
 const {data,error}=await client().from('customer_access_links').select('version,issued_at,revoked_at').eq('customer_id',customerId).maybeSingle();
 if(error)throw new Error('Estado del enlace: '+error.message);
 return data;
}
export async function getPrivateReceiptUrl(path){
 if(!path||!/^receipts\/[0-9a-f-]+\/[0-9a-f-]+\.(jpg|jpeg|png|webp)$/.test(path))
  throw new Error('Ruta de comprobante no válida.');
 return unwrapStorage(await client().storage.from('evalia-receipts')
  .createSignedUrl(path,60),'Consultar comprobante').signedUrl;
}
export async function getAdminQrUrl(path){
 if(!path)return null;
 return unwrapStorage(await client().storage.from('evalia-qr')
  .createSignedUrl(path,120),'Mostrar QR').signedUrl;
}
export async function saveRealQr(file,verified,requestId,db=client()){
 if(!verified)throw new Error('Antes de compartirlo confirma que el QR bancario es real, vigente y reutilizable.');
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880||file.size===0)
  throw new Error('El QR debe ser una imagen JPG, PNG o WebP de hasta 5 MB.');
 const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
 const path='qr/'+requestId+'.'+ext;
 const result=await db.storage.from('evalia-qr')
  .upload(path,file,{contentType:file.type,upsert:false});
 if(result.error && !String(result.error.message||'').toLowerCase().includes('already exists'))
  throw new Error('Carga del QR: '+result.error.message);
 try{
  return unwrap(await db.rpc('update_evalia_qr',{
   p_image_path:path,p_verified_reusable:true,p_request_id:requestId
  }),'Actualizar QR de EVALIA');
 }catch(err){
  // Una respuesta perdida no demuestra rollback: preservar archivo hasta conciliación segura.
  throw err;
 }
}
// E3: estadísticas y exportación exclusivas del propietario; el servidor valida rol y MFA (is_evalia_owner).
// sizeGroup: '' = todas las tallas, 'M' o 'XL' (XL·2XL·XXL); el servidor normaliza el grupo.
export async function loadOwnerStats(lower,upper,sizeGroup=''){
  return unwrap(await client().rpc('get_evalia_owner_stats',{p_from:lower,p_to:upper,...(sizeGroup?{p_size_group:sizeGroup}:{})}),'Estadísticas');
}
// Costo por docena: solo el propietario lo lee (RLS) y lo escribe (servidor). Para otros roles devuelve un mapa vacío.
export async function loadModelCosts(){
  const {data,error}=await client().from('model_costs').select('model_id,cost_dozen_bs,updated_at');
  if(error){if(['42P01','PGRST205'].includes(error.code))return new Map();throw new Error('Costos: '+error.message);}
  return new Map((data||[]).map(r=>[r.model_id,Number(r.cost_dozen_bs)]));
}
// items: [{modelId,costDozen}] — costDozen null borra el costo.
export async function setModelCosts(items){
  return unwrap(await client().rpc('set_evalia_model_costs',{p_items:items.map(i=>({model_id:i.modelId,cost_dozen:i.costDozen}))}),'Guardar costos');
}
// Accesos por usuario (19-12-2026). El servidor decide cada acción; esto solo arma el menú y la pantalla del propietario.
// Conserva el código de PostgreSQL (40001, 22023, 42501…) para que la pantalla explique el rechazo.
function rpcError(error,action){const failure=new Error(error.message||action);failure.code=error.code;return failure;}
// Accesos de la sesión. Base sin la migración de accesos: misma plantilla por rol que antes.
export async function loadMyAccess(){
 const db=client(),result=await db.rpc('get_evalia_my_access');
 if(!result.error)return result.data??null;
 if(!missingFunction(result.error))throw rpcError(result.error,'Accesos');
 const legacy=await db.rpc('get_evalia_my_role');
 if(legacy.error)throw rpcError(legacy.error,'Rol');
 return legacy.data?{role:legacy.data,permissions:null,custom:false}:null;
}
export async function listMemberAccess(){
 const {data,error}=await client().rpc('list_evalia_member_access');
 if(error)throw rpcError(error,'No se pudieron consultar los accesos.');
 return data||[];
}
// db: cliente efímero de withOwnerReauthentication (contraseña y autenticador recién confirmados).
export async function setMemberAccess(db,userId,permissions){
 const {data,error}=await db.rpc('set_evalia_member_access',{p_target:userId,p_permissions:permissions});
 if(error)throw rpcError(error,'No se pudieron guardar los accesos.');
 return data;
}
// Finanzas · Costos por talla (vercostos para leer; fichas para guardar). El costo siempre lo calcula el servidor.
export async function loadCostOverview(){
 const {data,error}=await client().rpc('get_evalia_cost_overview');
 if(error)throw rpcError(error,'No se pudieron consultar los costos.');
 return data;
}
export async function saveSizeCostSheet({size,sheet,expectedVersion,requestId}){
 const {data,error}=await client().rpc('save_evalia_size_cost_sheet',{p_size:size,p_sheet:sheet,p_expected_version:expectedVersion,p_request_id:requestId});
 if(error)throw rpcError(error,'No se pudo guardar la ficha.');
 return data;
}
export async function recordFabricPrice(entry,requestId){
 const {data,error}=await client().rpc('record_evalia_fabric_price',{p_entry:entry,p_request_id:requestId});
 if(error)throw rpcError(error,'No se pudo guardar el precio de la tela.');
 return data;
}
// Corte y socios (19-12-2026). El servidor calcula todo; aquí solo se llama y se informa el error con su código.
async function financeRpc(name,args,action){
 const {data,error}=await client().rpc(name,args);
 if(error)throw rpcError(error,action);
 return data;
}
export const loadCuts=()=>financeRpc('get_evalia_cuts',{},'No se pudieron consultar los cortes.');
export const closeCut=(cutDate,requestId,endDate=null)=>financeRpc('close_evalia_cut',
 {p_cut_date:cutDate,p_request_id:requestId,...(endDate?{p_end_date:endDate}:{})},'No se pudo cerrar el corte.');
// Ajuste de cortes (19-12-2026): inicio de los cortes y tallas de Evalia (propietario, mientras no haya cierres).
export const setCutsStart=startDate=>financeRpc('set_evalia_cuts_start',{p_start:startDate},'No se pudo cambiar el inicio de los cortes.');
export const setOwnedSizes=sizes=>financeRpc('set_evalia_owned_sizes',{p_sizes:sizes},'No se pudieron guardar las tallas de Evalia.');
export const loadDayClose=()=>financeRpc('get_evalia_day_close',{},'No se pudo consultar el cierre del día.');
export const saveDayClose=({fairDate,totalCents,qrCents,othersCents=0,requestId})=>financeRpc('save_evalia_day_close',
 {p_fair_date:fairDate,p_total_cents:totalCents,p_qr_cents:qrCents,p_others_cents:othersCents,p_request_id:requestId},'No se pudo guardar el cierre del día.');
export const listExpenses=(periodStart=null)=>financeRpc('list_evalia_expenses',periodStart?{p_period_start:periodStart}:{},'No se pudieron consultar los gastos.');
export const recordExpense=(entry,requestId)=>financeRpc('record_evalia_expense',{p_entry:entry,p_request_id:requestId},'No se pudo guardar el gasto.');
export const voidExpense=(id,reason)=>financeRpc('void_evalia_expense',{p_id:id,p_reason:reason},'No se pudo anular el gasto.');
export const loadPeriodResult=(periodStart=null)=>financeRpc('get_evalia_period_result',periodStart?{p_period_start:periodStart}:{},'No se pudo consultar el resultado del mes.');
export const closePeriod=({periodStart,cashCents,reserveCents,requestId})=>financeRpc('close_evalia_period',
 {p_period_start:periodStart,p_cash_cents:cashCents,p_reserve_cents:reserveCents,p_request_id:requestId},'No se pudo cerrar el periodo.');
export const setPartnerNames=names=>financeRpc('set_evalia_partner_names',{p_names:names},'No se pudieron guardar los nombres.');
export async function exportOwnerOrders(lower,upper){
  return unwrap(await client().rpc('evalia_excel_report',{p_from:lower,p_to:upper}),'Exportación');
}
// E3-05/06 y E3-09/10: perfil, frecuencia, historial y alertas (solo lectura, SECURITY INVOKER con RLS).
// Tolerantes a una base sin la migración 20261201122000: devuelven null y la vista simplemente no se muestra.
function missingFunction(error){return ['PGRST202','42883'].includes(error?.code);}
export async function loadCustomerInsights(){
 const {data,error}=await client().rpc('get_evalia_customer_insights');
 if(error){if(missingFunction(error))return null;throw new Error('Perfil de clientes: '+error.message);}
 return new Map((data||[]).map(r=>[r.customer_id,r]));
}
export async function loadCustomerHistory(customerId){
 const {data,error}=await client().rpc('get_evalia_customer_history',{p_customer_id:customerId});
 if(error)throw new Error('Historial del cliente: '+error.message);
 return data||[];
}
// Resumen del día (cierre de caja): solo lectura, administradores. day: 'YYYY-MM-DD' o null para hoy.
export async function loadDaySummary(day=null){
 return unwrap(await client().rpc('get_evalia_day_summary',day?{p_day:day}:{}),'Resumen del día');
}
export async function loadAlerts(){
 const {data,error}=await client().rpc('get_evalia_alerts');
 if(error){if(missingFunction(error))return null;throw new Error('Alertas: '+error.message);}
 return data;
}
// Avisos marcados como atendidos por la persona que inició sesión (RLS: solo sus propias marcas).
export async function loadAlertDismissals(){
 const {data,error}=await client().from('alert_dismissals').select('alert_key,fingerprint');
 if(error){if(['42P01','PGRST205'].includes(error.code))return null;throw new Error('Avisos atendidos: '+error.message);}
 return new Map((data||[]).map(r=>[r.alert_key,r.fingerprint]));
}
export async function dismissAlert(key,fingerprint){
 const db=client(),{data:auth}=await db.auth.getUser();
 const {error}=await db.from('alert_dismissals').upsert({user_id:auth?.user?.id,alert_key:key,fingerprint,dismissed_at:new Date().toISOString()},{onConflict:'user_id,alert_key'});
 if(error)throw new Error('No se pudo marcar como atendido: '+error.message);
}
export async function restoreAlerts(keys){
 if(!keys.length)return;
 const {error}=await client().from('alert_dismissals').delete().in('alert_key',keys);
 if(error)throw new Error('No se pudo reactivar el aviso: '+error.message);
}

export const recordSalary=(entry,id)=>financeRpc('record_evalia_salary',{p_entry:entry,p_request_id:id},'No se pudo registrar el movimiento de sueldo.');

export const saveProduction=(entry,requestId)=>financeRpc('save_evalia_production',{p_entry:entry,p_request_id:requestId},'No se pudo guardar la producción.');
