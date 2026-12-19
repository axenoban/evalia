// UX-2 (17-12-2026): pedido abierto reordenado según la prioridad del propietario (docs/77).
// D1 medio de pago opcional · D2 «Marcar pagado» principal · D3 edición sin ampliar, con motivo visible · D5 impresión elegible.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {componentSource,workspaceSource} from './workspace-source.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const orders=componentSource('Orders'),quick=componentSource('OrderQuickActions');
const compact=quick.slice(quick.indexOf('if(compact)'),quick.indexOf('return <section className="express-checkout"'));
const css=read('web/app/orders.css'),print=read('web/lib/order-print.js'),page=workspaceSource();

test('D2: «Marcar pagado» es la acción principal y «Pagado y entregado» la secundaria',()=>{
 const pay=compact.indexOf("run('pay')"),payDeliver=compact.indexOf("run('pay_deliver')");
 assert.ok(pay>0&&pay<payDeliver,'«Marcar pagado» va primero');
 assert.match(compact,/canPay&&<button type="button" className="button express-primary" disabled=\{busy\} onClick=\{\(\)=>run\('pay'\)\}>✓ Marcar pagado · \{formatBs\(balance\)\}<\/button>/);
 assert.match(compact,/canPay&&remaining>0&&<button type="button" className="button express-secondary" disabled=\{busy\} onClick=\{\(\)=>run\('pay_deliver'\)\}>Pagado y entregado<\/button>/);
 // El medio de pago va plegado junto a la nota; ya no es un paso previo obligatorio.
 const note=compact.indexOf('<details className="ev-next-step-note">'),method=compact.indexOf('<PaymentMethodChoices');
 assert.ok(note>0&&note<method,'el medio está dentro del plegable');
 assert.match(compact,/'Medio de pago o nota \(opcional\)'/);
 // Sigue siendo una única ruta de escritura con confirmación crítica.
 assert.equal((quick.match(/onQuick\(/g)||[]).length,1);
 assert.match(quick,/severity:'critical'/);
});

test('aviso de pago sin revisar: botón «Revisar el pago» que abre Pagos',()=>{
 assert.match(compact,/pendingEvidence&&onReviewPayments&&<button type="button" className="button express-primary" disabled=\{busy\} onClick=\{onReviewPayments\}>Revisar el pago<\/button>/);
 assert.match(orders,/onReviewPayments=\{onReviewPayments\}/);
 assert.match(page,/onReviewPayments=\{can\('pagos'\)\?\(\)=>navigate\('payments'\):null\}/);
});

test('D3: editar a la vista, motivo visible y enlace desactivable sin ampliar la regla de edición',()=>{
 // La regla no cambia: los mismos motivos de docs/54 bloquean la edición.
 for(const reason of ['Tiene movimientos o avisos de pago','Ya registra una entrega','Tiene un enlace privado activo','Composición antigua o modelo inactivo','Modelo con inventario en revisión'])
  assert.ok(orders.includes("'"+reason+"'"),reason);
 assert.match(orders,/disabled=\{pageBusy\|\|Boolean\(editReason\)\}/);
 assert.match(orders,/No se puede editar: \{editReason\.charAt\(0\)\.toLowerCase\(\)\+editReason\.slice\(1\)\}\./);
 // Desactivar el enlace usa la revocación existente, con confirmación, y luego abre la edición.
 assert.match(orders,/const linkBlocksEdit=editReason==='Tiene un enlace privado activo';/);
 assert.match(orders,/linkBlocksEdit&&canLinks&&<button type="button" className="button button-outline" disabled=\{pageBusy\}/);
 assert.match(orders,/severity:'warning',title:'Desactivar enlace privado'/);
 assert.match(orders,/if\(await onRevokeLink\(o\.id\)\)setEditingId\(o\.id\);/);
 assert.match(orders,/canVoid&&editingId===o\.id&&!editReason&&<OrderEditPanel/);
 // El enlace avisa que bloquea la edición solo mientras todavía se puede editar.
 assert.match(orders,/o\.status==='active'&&!editReason&&<small>Al activar el enlace ya no se puede editar el pedido<\/small>/);
});

test('herramientas de 44 px y secciones sin duplicados',()=>{
 assert.match(css,/\.ev-order-tools>\.button\{flex:1 1 150px;min-height:44px/);
 assert.match(css,/\.ev-edit-blocked>\.button\{min-height:44px/);
 assert.match(css,/\.ev-next-step-note summary\{min-height:44px\}/);
 // El enlace ya no se repite como botón en la caja de cobro, ni «Marcar COMPLETADO» queda desactivado sin motivo.
 assert.doesNotMatch(orders,/>WhatsApp y enlace<\/button>/);
 assert.equal((orders.match(/✓ Marcar COMPLETADO/g)||[]).length,1);
 assert.doesNotMatch(orders,/'Cobro y cierre'|Abonos y comprobantes|Más acciones/);
});

test('D5: la ventana de impresión elige el documento, con comprobante predefinido',()=>{
 const printOrder=print.slice(print.indexOf('export function printOrder('),print.indexOf('/** Varias etiquetas de envío'));
 assert.match(printOrder,/const initial=render\(data\);/,'el primer render es el comprobante');
 assert.match(printOrder,/value="receipt" checked>Comprobante<\/label><label><input type="radio" name="print-doc" value="label">Etiqueta/);
 assert.match(printOrder,/let doc='receipt';/);
 assert.match(printOrder,/doc=input\.value;size\.value=defaultFormat\(doc\);show\(\);/);
 assert.match(printOrder,/no lo pegues en el paquete/);
 // Las etiquetas en lote de «Por enviar» siguen siendo etiquetas de envío.
 assert.match(print,/const body=list\.map\(i=>render\(i,key,'label'\)\.body\)\.join\(''\);/);
 assert.match(print,/\.print-controls \.doc-options label\{display:flex;align-items:center;justify-content:center;min-height:44px/);
});
