import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workspaceSource,componentSource} from './workspace-source.mjs';
const page=workspaceSource();
const api=readFileSync(new URL('../web/lib/api.js',import.meta.url),'utf8');
const style=readFileSync(new URL('../web/app/orders.css',import.meta.url),'utf8');
const toastCss=readFileSync(new URL('../web/app/toasts.css',import.meta.url),'utf8');
const orders=componentSource('Orders');
// UX-3: la lista para agregar modelos vive en la hoja AddModelSheet, que usa el panel de edición.
const editor=componentSource('OrderEditPanel')+componentSource('AddModelSheet');

test('tarjetas completadas con tratamiento suave distinto de activas y talla resumida',()=>{
 assert.match(orders,/data-order-status=\{o.status\}/);
 assert.match(orders,/new Set\(o.lines.map/);
 assert.match(orders,/sizes.length===1\?'Talla ':'Tallas '/);
 assert.match(style,/\[data-order-status="completed"\]/);
 assert.match(style,/\.ev-order-identification strong\{font-size:16px\}/);
});
test('notificaciones flotantes: el éxito se cierra solo y el error permanece hasta cerrarlo',()=>{
 assert.match(page,/function ToastNotifications\(/);
 assert.match(page,/setTimeout\(onCloseMessage,6000\)/);
 assert.doesNotMatch(page,/setTimeout\(onCloseError/);
 assert.match(page,/aria-label="Cerrar notificación de error"/);
 assert.match(page,/aria-label="Cerrar notificación de éxito"/);
 assert.match(toastCss,/position:fixed/);
 assert.match(toastCss,/env\(safe-area-inset-bottom\)/);
 assert.doesNotMatch(page,/\{message&&<Notice type="success"/);
});
test('la edición usa la RPC revisada e impide cobrar o editar un pedido cerrado desde la UI',()=>{
 assert.match(api,/export async function reviseOrder\(/);
 assert.match(api,/rpc\('revise_evalia_order'/);
 assert.match(api,/p_expected_revision:expectedRevision/);
 const orderApi=readFileSync(new URL('../web/lib/order-page.js',import.meta.url),'utf8');
 const columns=orderApi.match(/ORDER_COLUMNS='([^']+)'/)?.[1].split(',')??[];
 assert.ok(columns.includes('revision'),'the server page must select the revision');
 assert.match(orderApi,/db\.from\('orders'\)\.select\(ORDER_COLUMNS,\{count:'exact'\}\)/);
 assert.match(orderApi,/archived\?q\.not\('archived_at','is',null\):q\.is\('archived_at',null\)/);
 assert.match(orderApi,/revision:o\.revision\?\?null/);
 assert.match(orders,/useServerOrderList\(workspace,showArchived,focusOrder,customerIds,filter,filterIds\)/);
 assert.doesNotMatch(api,/revisionMap|revisionResponse/);
 assert.match(orders,/!Number\.isSafeInteger\(o.revision\)/);
 const assembly=readFileSync(new URL('../web/lib/workspace-assembly.js',import.meta.url),'utf8');
 assert.match(assembly,/revision:o\.revision\?\?null/);
 assert.match(orders,/o.status!=='active'\?'El pedido está completado'/);
 assert.match(orders,/relatedPayments.length\?'Tiene movimientos o avisos de pago'/);
 assert.match(orders,/data.links.some/);
 assert.match(orders,/onEdit\(params\)/);
 assert.match(page,/onEdit=\{editOrder\}/);
});
test('composición de edición reutiliza validación de stock y mantiene precios congelados',()=>{
 assert.match(editor,/checkedPortions\(models,portions,effectiveStock,data.colors\)/);
 assert.match(editor,/original.get\(m.id\)\?\.price_dozen_bs\?\?m.price_dozen_bs/);
 assert.match(editor,/initialModelPortion\(/);
 assert.match(editor,/<PortionEditor/);
 assert.match(editor,/expectedRevision:order.revision/);
 assert.match(editor,/if\(!await ask\(\{severity:'warning',title:'Guardar cambios del pedido'/);
 assert.match(editor,/confirmLabel:'Guardar cambios'\}\)\)return;/);
 assert.ok(editor.indexOf('await ask(')<editor.indexOf('await onSave('));
 assert.match(style,/\.ev-order-edit-panel/);
});
test('la impresión no se altera y el pedido histórico sigue visible',()=>{
 assert.match(orders,/onPrint\(o,customer\)/);
 assert.match(orders,/<LegacyCommitments/);
 assert.match(orders,/<OrderQuickActions/);
 assert.match(orders,/<OrderLinkPanel/);
});
test('editar pedido: para agregar, primero lo nuevo o con stock nuevo y nunca los modelos sin stock',()=>{
 // Decisión del propietario (19-12-2026): mismo orden que «Nuevo pedido»; los agotados no se listan aunque sean nuevos.
 assert.match(editor,/prioritizeModels\(models,now,data\.stock\)/);
 assert.match(editor,/\.filter\(\(\{model:m,count\}\)=>canAddModelToOrder\(data\.stock\[m\.id\],count\)\)/);
 assert.ok(editor.indexOf('prioritizeModels(')<editor.indexOf('canAddModelToOrder('),'ordenar y luego quitar los que no se pueden agregar');
 assert.doesNotMatch(editor,/disabled=\{busy\|\|!allowed\}/,'ya no se muestran modelos desactivados por falta de stock');
 assert.match(editor,/recentLabel\(m,now,data\.stock\[m\.id\]\)/);
 assert.match(editor,/'No hay otros modelos con stock para agregar\.'/);
 assert.match(editor,/'Ningún modelo con stock coincide con la búsqueda\.'/);
 // Los modelos que ya están en el pedido se siguen editando aunque se hayan agotado.
 assert.match(editor,/const selected=models\.filter\(m=>Object\.hasOwn\(portions,m\.id\)\)/);
 assert.match(editor,/selected\.map\(m=><PortionEditor/);
 assert.match(style,/\.ev-order-edit-add \.ev-recent-model\{/);
});
