import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workspaceSource,componentSource} from './workspace-source.mjs';

const page=workspaceSource();
const api=readFileSync(new URL('../web/lib/api.js',import.meta.url),'utf8');

test('El menú principal solo ofrece registrar pedidos y no ofrece reservas nuevas',()=>{
 // 19-12-2026: el menú vive en web/lib/access.js (cada sección depende de un permiso).
 const access=readFileSync(new URL('../web/lib/access.js',import.meta.url),'utf8');
 assert.match(access,/\['booking','Nuevo pedido','nuevo'\]/);
 assert.doesNotMatch(page+access,/\['reservations'/);
 assert.doesNotMatch(page,/name="operationType"/);
 assert.doesNotMatch(page,/function Reservations\(/);
});
test('La captura únicamente confirma pedidos, con cliente, cantidades y colores',()=>{
 const source=componentSource('BookingPanel');
 assert.match(source,/checkedPortions\(/);
 assert.match(source,/onOrder\(\{customerId,lines:review.lines,delivery,requestId:uuid\(\)\}\)/);
 assert.match(source,/validateDelivery\(method,destination\)/);
 assert.match(source,/Destino del pedido/);
 assert.match(source,/Confirmar pedido/);
 assert.match(source,/La compra debe estar aceptada por el cliente/);
 assert.doesNotMatch(source,/onReservation|createReservation|onUpdate|editReservation|setMode|operationType/);
});
test('API cliente no ofrece crear ni modificar reservas, pero conserva conversión histórica',()=>{
 assert.doesNotMatch(api,/create_evalia_reservation/);
 assert.doesNotMatch(api,/revise_evalia_reservation/);
 const start=api.indexOf('export async function reportPayment(');
 const end=api.indexOf('export async function reviewPayment(',start);
 assert.ok(start>=0&&end>start,'El aviso de pago de pedidos existe');
 const report=api.slice(start,end);
 assert.doesNotMatch(report,/p_reservation_id:reservationId/);
 // 15-12-2026: el aviso exige medio de pago; el envoltorio del servidor llama al aviso anterior siempre sin reserva.
 assert.match(report,/rpc\('report_evalia_payment_with_method',\{\n  p_order_id:orderId,/);
 assert.match(readFileSync(new URL('../supabase/migrations/20261215120000_operacion_diaria.sql',import.meta.url),'utf8'),/v_id:=public\.report_evalia_payment\(null,p_order_id,p_amount,p_request_id,p_note\);/);
 assert.match(api,/confirm_evalia_reservation/);
 assert.match(api,/create_evalia_order/);
});
test('Registros históricos pendientes permanecen visibles sin creación nueva',()=>{
 assert.match(page,/function LegacyCommitments\(/);
 assert.match(page,/data\.reservations\.filter\(r=>r.status===/);
 assert.match(page,/onConvertLegacy/);
 assert.match(page,/registro(s)? anterior/i);
 assert.doesNotMatch(page,/tab==='reservations'/);
});
test('Pedidos y pagos mantienen navegación y pagos aprobados',()=>{
 for(const marker of ['function Orders(','function PaymentReview(','function OrderLinkPanel(','function ClientPanel(']){
  assert.ok(page.includes(marker),marker);
 }
 assert.match(page,/onComplete=\{complete\}/);
 assert.match(page,/onSaveQr=\{saveQr\}/);
});

test('Las pantallas comerciales no vuelven a ofrecer reservas como opción',()=>{
 assert.doesNotMatch(page,/reservas y pedidos futuros/i);
 assert.doesNotMatch(page,/una reserva o pedido/i);
 assert.doesNotMatch(page,/\d+ reservas ·/);
 assert.doesNotMatch(page,/function Reservations\(/);
 assert.doesNotMatch(page,/name="operationType"/);
 assert.match(page,/buildOrderWhatsAppMessage/);
 assert.match(page,/Copiar mensaje para WhatsApp/);
});
