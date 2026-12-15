// Lectura del espacio de trabajo sin dependencias de red propias: recibe el cliente Supabase autorizado.
// Toda consulta usa RLS; el navegador nunca decide cupo, saldo ni permisos.
import { assembleWorkspace } from './workspace-assembly.js';
import { readAllPages } from './workspace-pagination.js';
import { loadDashboardOrderLines } from './order-page.js';
import { loadStockBatches,loadModelPhotos } from './product-data.js';
function unwrap(result,action) {
  if(result.error) throw new Error(action+': '+result.error.message);
  return result.data;
}
// Rendimiento (14-12-2026): cada lectura dependiente arranca apenas llega su dependencia (inventario y fotos tras
// los modelos; líneas del resumen tras los pedidos) en lugar de esperar las 13 consultas. Las fotos ya firmadas
// hace menos de 45 min se reutilizan (la firma dura 60 min); solo se firman las nuevas.
export async function loadFullWorkspace(db,now=Date.now(),previous=null){
  const reuse=previous&&now-(previous.photoSignedAt??0)<=PHOTO_RESIGN_MS;
  const modelsRequest=readAllPages(()=>db.from('models').select('id,name,size_label,price_dozen_bs,image_path,is_active,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'models');
  const activeOrdersRequest=readAllPages(()=>db.from('orders').select('id,customer_id,status,origin_reservation_id,confirmed_at,fulfillment_method,shipping_destination,archived_at',{count:'exact'}).is('archived_at',null).order('confirmed_at',{ascending:false}).order('id',{ascending:true}),["id"],'orders');
  const stocksRequest=modelsRequest.then(r=>r.error?[]:loadStockBatches(db,unwrap(r,'Modelos')));
  const photosRequest=modelsRequest.then(r=>r.error?null:signPhotos(db,unwrap(r,'Modelos'),reuse?previous:null));
  const linesRequest=activeOrdersRequest.then(r=>r.error?[]:loadDashboardOrderLines(db,unwrap(r,'Pedidos')));
  const [modelData,colorData,modelColorData,customerData,legacy,orderData,archivedOrderData,
    paymentData,paymentReviewData,qrData,stocks,signed,orderLines]=await Promise.all([
    modelsRequest,
    readAllPages(()=>db.from('colors').select('id,name,hex_code,is_active,updated_at',{count:'exact'}).order('name').order('id',{ascending:true}),["id"],'colors'),
    readAllPages(()=>db.from('model_colors').select('model_id,color_id',{count:'exact'}).eq('is_offered',true).order('model_id',{ascending:true}).order('color_id',{ascending:true}),["model_id","color_id"],'model_colors'),
    readAllPages(()=>db.from('customers').select('id,name,whatsapp,delivery_preference,shipping_destination,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'customers'),
    loadLegacyReservations(db),
    activeOrdersRequest,
    readAllPages(()=>db.from('orders').select('id,customer_id,status,origin_reservation_id,confirmed_at,fulfillment_method,shipping_destination,archived_at',{count:'exact'}).not('archived_at','is',null).order('archived_at',{ascending:false}).order('id',{ascending:true}),["id"],'orders'),
    readAllPages(()=>db.from('payment_reports').select('id,request_id,order_id,reservation_id,amount_bs,status,origin,method,note,public_note,receipt_path,created_at,approved_at',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'payment_reports'),
    readAllPages(()=>db.from('payment_reviews').select('id,report_id,action,note,created_at,actor_id',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'payment_reviews'),
    db.from('payment_qr').select('image_path,reusable_verified,updated_at').limit(1),
    stocksRequest,photosRequest,linesRequest
  ]);
  const models=unwrap(modelData,'Modelos'),colors=unwrap(colorData,'Colores'),
   modelColors=unwrap(modelColorData,'Colores de modelo'),customers=unwrap(customerData,'Clientes'),
   {reservations,reservationLines,reservationColors,revisions}=legacy,
   orders=[...unwrap(orderData,'Pedidos'),...unwrap(archivedOrderData,'Pedidos archivados')],
   payments=unwrap(paymentData,'Avisos de pago'),paymentReviews=unwrap(paymentReviewData,'Historial de pagos'),
   qrSettings=unwrap(qrData,'QR administrativo')?.[0]||null;
  // Cada consulta usa RLS. Refrescar después de toda escritura, sin calcular cupos desde datos del cliente.
  const images=signed.images;
  // The global workspace retains headers for exact dashboard counts and legacy/payment references.
  // Full order details are loaded only for the selected server page.
  const base={models,modelColors,colors,customers,reservations,reservationLines,reservationColors,orders,orderLines,orderColors:[],revisions,payments,paymentReviews,deliveries:[],deliveryLines:[],links:[],qrSettings,stocks,images,financeEntries:[],deliveryEntries:[]};
  return {...assembleWorkspace(base),base,photoSignedAt:signed.signedAt??now,loadedAt:now,fullLoadedAt:now};
}
// Registros anteriores (apartados): desde el 15-12-2026 ya no se crean. Una consulta de conteo decide si hace falta
// leer sus 4 tablas; sin compromisos vigentes (saved / in_review) se devuelven listas vacías.
const LEGACY_ACTIVE=['saved','in_review'];
const NO_LEGACY=Object.freeze({reservations:[],reservationLines:[],reservationColors:[],revisions:[]});
export async function loadLegacyReservations(db){
  const head=await db.from('reservations').select('id',{count:'exact',head:true}).in('status',LEGACY_ACTIVE);
  if(head.error)throw new Error('Reservas: '+head.error.message);
  if(!head.count)return NO_LEGACY;
  const [reservationData,lineData,colorData,revisionData]=await Promise.all([
    readAllPages(()=>db.from('reservations').select('id,customer_id,status,expires_at,review_at,created_at',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'reservations'),
    readAllPages(()=>db.from('reservation_lines').select('id,reservation_id,model_id,quantity,dozen_count,extra_units,model_name_snapshot,size_label_snapshot',{count:'exact'}).order('id',{ascending:true}),["id"],'reservation_lines'),
    readAllPages(()=>db.from('reservation_extra_colors').select('reservation_line_id,color_id,position,color_name_snapshot,color_hex_snapshot',{count:'exact'}).order('position').order('reservation_line_id',{ascending:true}).order('color_id',{ascending:true}),["reservation_line_id","color_id"],'reservation_extra_colors'),
    readAllPages(()=>db.from('reservation_revisions').select('id,reservation_id,created_at,actor_id',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'reservation_revisions')
  ]);
  return {reservations:unwrap(reservationData,'Reservas'),reservationLines:unwrap(lineData,'Líneas de reserva'),
   reservationColors:unwrap(colorData,'Colores de unidades reservadas'),revisions:unwrap(revisionData,'Historial de ediciones de reserva')};
}
// Firma solo las fotos que no tienen una URL vigente del snapshot anterior (misma ruta de imagen).
async function signPhotos(db,models,previous){
  const known=new Map((previous?.models??[]).filter(m=>m.imageUrl&&m.image_path).map(m=>[m.image_path,[m.imageUrl,m.fullImageUrl??m.imageUrl,m.thumbUrl??null]]));
  const missing=models.filter(m=>m.is_active&&m.image_path&&!known.has(m.image_path));
  const fresh=new Map((await loadModelPhotos(db,missing)).map(([id,...urls])=>[id,urls]));
  const images=models.map(m=>[m.id,...(m.is_active?(fresh.get(m.id)??known.get(m.image_path)??[null,null,null]):[null,null,null])]);
  // Si se reutilizó alguna firma, la próxima renovación se cuenta desde la firma más antigua.
  return {images,signedAt:known.size?previous.photoSignedAt:null};
}
// Actualización liviana (cada minuto): solo lo que cambia con la operación diaria —modelos, colores
// ofrecidos, stock, cabeceras de pedidos, avisos de pago por revisar y líneas del resumen—.
// Clientes, historial de pagos, registros anteriores y QR se reutilizan del último snapshot completo,
// que se repite cada 5 minutos, tras cada escritura y al volver a la pestaña.
export const PHOTO_RESIGN_MS=45*60*1000;
const PENDING_PAYMENT_STATES=['pending','observed'];
export async function loadLightWorkspace(db,previous,now=Date.now()){
  if(!previous?.base)return loadFullWorkspace(db,now);
  const [modelData,modelColorData,orderData,archivedOrderData,pendingPaymentData]=await Promise.all([
    readAllPages(()=>db.from('models').select('id,name,size_label,price_dozen_bs,image_path,is_active,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'models'),
    readAllPages(()=>db.from('model_colors').select('model_id,color_id',{count:'exact'}).eq('is_offered',true).order('model_id',{ascending:true}).order('color_id',{ascending:true}),["model_id","color_id"],'model_colors'),
    readAllPages(()=>db.from('orders').select('id,customer_id,status,origin_reservation_id,confirmed_at,fulfillment_method,shipping_destination,archived_at',{count:'exact'}).is('archived_at',null).order('confirmed_at',{ascending:false}).order('id',{ascending:true}),["id"],'orders'),
    readAllPages(()=>db.from('orders').select('id,customer_id,status,origin_reservation_id,confirmed_at,fulfillment_method,shipping_destination,archived_at',{count:'exact'}).not('archived_at','is',null).order('archived_at',{ascending:false}).order('id',{ascending:true}),["id"],'orders'),
    readAllPages(()=>db.from('payment_reports').select('id,request_id,order_id,reservation_id,amount_bs,status,origin,method,note,public_note,receipt_path,created_at,approved_at',{count:'exact'}).in('status',PENDING_PAYMENT_STATES).order('created_at',{ascending:false}).order('id',{ascending:true}),["id"],'payment_reports')
  ]);
  const models=unwrap(modelData,'Modelos'),modelColors=unwrap(modelColorData,'Colores de modelo'),
   orders=[...unwrap(orderData,'Pedidos'),...unwrap(archivedOrderData,'Pedidos archivados')],
   pending=unwrap(pendingPaymentData,'Avisos de pago');
  // Los avisos por revisar se reemplazan con la lectura actual; los ya resueltos se conservan del último snapshot completo.
  const pendingIds=new Set(pending.map(p=>p.id));
  const payments=[...pending,...previous.base.payments.filter(p=>!PENDING_PAYMENT_STATES.includes(p.status)&&!pendingIds.has(p.id))]
   .sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||String(a.id).localeCompare(String(b.id)));
  const resign=now-(previous.photoSignedAt??0)>PHOTO_RESIGN_MS;
  const [stocks,signed,orderLines]=await Promise.all([
    loadStockBatches(db,models),
    signPhotos(db,models,resign?null:previous),
    loadDashboardOrderLines(db,orders)
  ]);
  const base={...previous.base,models,modelColors,orders,orderLines,payments,stocks,images:signed.images};
  return {...assembleWorkspace(base),base,photoSignedAt:signed.signedAt??now,loadedAt:now,fullLoadedAt:previous.fullLoadedAt};
}
