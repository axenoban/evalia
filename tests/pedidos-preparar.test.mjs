// Paquete 14-12-2026: filtros por estado en Pedidos, lista «Qué preparar» por talla, archivo separado
// (completados, anulados, pruebas) y archivo de completados en un paso.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boardSummary,preparationList,preparationText,piecesLabel,lineParts,isTestArchive,ORDER_FILTERS,ARCHIVE_FILTERS} from '../web/lib/order-board.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

const line=(id,name,size,dozens,extras=[],quantity=null)=>({id,model_id:'m-'+name,model_name_snapshot:name,size_label_snapshot:size,dozen_count:dozens,extra_units:extras.length,
 quantity:quantity??dozens*12+extras.length,order_extra_colors:extras.map((c,i)=>({color_id:c,position:i+1,color_name_snapshot:c[0].toUpperCase()+c.slice(1),color_hex_snapshot:'#aa0000'}))});
const board={completed:12,orders:[
 // Ana: M y XL pendientes.
 {id:'o1',customer_id:'c1',confirmed_at:'2026-12-10T15:00:00Z',prepared_at:null,prepared_groups:{},lines:[line('l1','Polera · Lisa','M',2,['rojo','azul']),line('l2','Polera · Lisa','XL',1)]},
 // Bea: M lista, falta 2XL.
 {id:'o2',customer_id:'c2',confirmed_at:'2026-12-11T15:00:00Z',prepared_at:null,prepared_groups:{M:{at:'2026-12-12'}},lines:[line('l3','Polera · Lisa','M',1,['rojo']),line('l4','Blusa · Encaje','2XL',0,['rojo','verde','negro','blanco','azul','gris'])]},
 // Caro: todo listo.
 {id:'o3',customer_id:'c3',confirmed_at:'2026-12-12T15:00:00Z',prepared_at:'2026-12-13',prepared_groups:{M:{at:'2026-12-13'}},lines:[line('l5','Polera · Lisa','M',3)]},
 // Pedido anterior al desglose: solo prendas.
 {id:'o4',customer_id:'c1',confirmed_at:'2026-12-09T15:00:00Z',prepared_at:null,prepared_groups:{},lines:[{...line('l6','Polera · Lisa','m',0),dozen_count:null,extra_units:null,quantity:30,order_extra_colors:[]}]}
]};
const customers=[{id:'c1',name:'Ana'},{id:'c2',name:'Bea'},{id:'c3',name:'Caro'}];

test('conteos de filtros e IDs de pedidos a los que les falta cada talla',()=>{
 const s=boardSummary(board);
 assert.deepEqual(s.counts,{prep:3,ready:1,'missing-M':2,'missing-XL':2,completed:12});
 assert.deepEqual(s.ids,{'missing-M':['o1','o4'],'missing-XL':['o1','o2']});
 assert.deepEqual(boardSummary(null).counts,{prep:0,ready:0,'missing-M':0,'missing-XL':0,completed:0});
});

test('«Qué preparar» suma lo pendiente por modelo y talla, con sueltas por color y detalle por pedido',()=>{
 const m=preparationList(board,'M',{customers});
 assert.equal(m.orders,2);// Bea ya tiene M lista y Caro está completa.
 assert.deepEqual(m.items.map(i=>[i.name,i.size,i.dozens,i.extras,i.units]),[['Polera · Lisa','M',4,8,56]]);
 const [lisa]=m.items;
 assert.deepEqual(lisa.colors.map(c=>[c.name,c.count]),[['Azul',1],['Rojo',1]]);
 assert.equal(lisa.untinted,6);// 30 prendas antiguas = 2 docenas + 6 sin color elegido.
 assert.deepEqual(lisa.orders.map(o=>[o.customer,o.dozens,o.extras,o.legacy]),[['Ana',2,2,false],['Ana',2,6,true]]);
 assert.deepEqual(m.totals,{dozens:4,extras:8,units:56});
 const xl=preparationList(board,'XL',{customers});
 assert.deepEqual(xl.items.map(i=>[i.name,i.size,piecesLabel(i)]),[['Blusa · Encaje','2XL','6 sueltas'],['Polera · Lisa','XL','1 docena']]);
 assert.equal(xl.items[0].colors.length,6);
 assert.equal(preparationList({orders:[]},'M').items.length,0);
});

test('«Qué preparar» por cliente: una tarjeta por pedido, del más antiguo al más reciente',()=>{
 const m=preparationList(board,'M',{customers});
 // o4 (09-12) se confirmó antes que o1 (10-12); el tablero ya viene ordenado por confirmación.
 const ordered={...board,orders:[board.orders[3],board.orders[0],board.orders[1],board.orders[2]]};
 const mo=preparationList(ordered,'M',{customers});
 assert.deepEqual(mo.clients.map(c=>[c.orderId,c.customer,c.repeated]),[['o4','Ana',true],['o1','Ana',true]]);
 assert.deepEqual(m.clients.map(c=>c.orderId),['o1','o4']);
 const [ana]=m.clients;
 assert.deepEqual(ana.lines.map(l=>[l.name,l.size,l.dozens,l.extras,l.colors.map(c=>c.name).join('+')]),[['Polera · Lisa','M',2,2,'Rojo+Azul']]);
 assert.deepEqual(ana.totals,{dozens:2,extras:2,units:26});
 assert.equal(m.clients[1].lines[0].legacy,true);
 const xl=preparationList(board,'XL',{customers});
 assert.deepEqual(xl.clients.map(c=>[c.customer,c.repeated,piecesLabel(c.totals)]),[['Ana',false,'1 docena'],['Bea',false,'6 sueltas']]);
 // Varias líneas del mismo modelo y talla en un pedido se suman en una sola fila.
 const dup={orders:[{id:'d1',customer_id:'c2',confirmed_at:'2026-12-15T15:00:00Z',prepared_groups:{},lines:[line('a','Top','XL',1,['rojo']),line('b','Top','XL',2),line('c','Abrigo','2XL',1)]}]};
 const d=preparationList(dup,'XL',{customers});
 assert.deepEqual(d.clients[0].lines.map(l=>[l.name,l.size,piecesLabel(l)]),[['Abrigo','2XL','1 docena'],['Top','XL','3 docenas + 1 suelta']]);
 assert.deepEqual(d.clients[0].totals,{dozens:4,extras:1,units:49});
 assert.deepEqual(preparationList({orders:[]},'M').clients,[]);
 // «Marcar lista» desde la tarjeta: el pedido completo y la talla real del pedido (como el botón del pedido).
 assert.equal(xl.clients[0].order,board.orders[0]);
 assert.deepEqual(xl.clients.map(c=>c.label),['XL','2XL']);
 assert.equal(ana.label,'M');
});

test('texto para WhatsApp por cliente, con el total por modelo al final',()=>{
 const text=preparationText(preparationList(board,'XL',{customers}),'XL · 2XL','2026-12-14');
 assert.match(text,/^\*Qué preparar · XL · 2XL\* \(2026-12-14\)\n2 pedidos · 1 docena \+ 6 sueltas \(18 prendas\)\n\n/);
 assert.match(text,/\*1\. Ana\* — 1 docena\n {3}- Polera · Lisa · XL: 1 docena\n\n\*2\. Bea\* — 6 sueltas\n {3}- Blusa · Encaje · 2XL: 6 sueltas \(Rojo, Verde, Negro, Blanco, Azul, Gris\)/);
 assert.match(text,/\n\n\*Total por modelo\*\n• Blusa · Encaje · 2XL: 6 sueltas \(sueltas: Azul, Blanco, Gris, Negro, Rojo, Verde\)\n• Polera · Lisa · XL: 1 docena$/);
 // Un cliente con dos pedidos en la lista: se indica la fecha de cada uno.
 const m=preparationText(preparationList(board,'M',{customers}),'Talla M');
 assert.match(m,/\*1\. Ana\* \(pedido del 10\/12\) — 2 docenas \+ 2 sueltas\n {3}- Polera · Lisa · M: 2 docenas \+ 2 sueltas \(Rojo, Azul\)/);
 assert.match(m,/\*2\. Ana\* \(pedido del 09\/12\) — 2 docenas \+ 6 sueltas/);
 assert.equal(preparationText(preparationList({orders:[]},'M'),'Talla M'),'Talla M: nada pendiente.');
 assert.deepEqual(lineParts({dozen_count:null,quantity:25}),{dozens:2,extras:1,colors:[],legacy:true,units:25});
 assert.equal(piecesLabel({dozens:0,extras:0}),'0');
});

test('filtros visibles y archivo separado: completados, anulados y pruebas nunca juntos',()=>{
 assert.deepEqual(ORDER_FILTERS.map(([id])=>id),['all','prep','missing-M','missing-XL','ready','completed']);
 assert.deepEqual(ARCHIVE_FILTERS.map(([id])=>id),['completed','voided','tests']);
 assert.ok(isTestArchive(' Registro de prueba o error'));assert.ok(!isTestArchive('cliente no recogio'));
 const sql=read('supabase/migrations/20261214120000_estadisticas_tallas_archivo.sql');
 assert.match(sql,/like 'registro de prueba%'/);
});

test('Pedidos: chips, «Qué preparar», archivo de completados y una sola consulta de solo lectura',()=>{
 const orders=read('web/app/orders-panel.jsx'),panel=read('web/app/order-board-panel.jsx'),board=read('web/lib/order-board.js'),page=read('web/app/page.jsx'),api=read('web/lib/api.js');
 assert.match(orders,/<PreparationPanel board=\{prep\.board\}/);
 assert.match(orders,/<OrderFilterChips archived=\{showArchived\} value=\{filter\}/);
 assert.match(orders,/filter==='completed'&&canManage&&onArchiveCompleted&&<BulkArchiveCompleted/);
 assert.match(orders,/useState\('completed'\)/);// el archivo abre en «Completados», no mezclado con anulados
 assert.match(panel,/navigator\.clipboard\.writeText\(preparationText/);
 // 16-12-2026: la lista abre por cliente; «Por modelo» queda como segunda vista.
 assert.match(panel,/\[view,setView\]=useState\('client'\)/);
 assert.match(panel,/view==='client'\?<ol className="ev-prep-items">\{current\.clients\.map\(\(c,i\)=><PreparationClient key=\{c\.orderId\}/);
 assert.match(panel,/aria-pressed=\{view===id\}/);
 // Botón «Marcar … lista» en cada tarjeta: la misma acción del pedido (onPreparation), bloqueado mientras guarda.
 assert.match(orders,/<PreparationPanel board=\{prep\.board\} error=\{prep\.error\} colors=\{workspace\.colors\} customers=\{workspace\.customers\} onPreparation=\{onPreparation\} busy=\{busy\}\/>/);
 assert.match(panel,/disabled=\{busy\}\n {4}aria-label=\{'Marcar preparada talla '\+client\.label\+': '\+client\.customer\} onClick=\{\(\)=>onPreparation\(client\.order,group,client\.label\)\}>✓ Marcar \{client\.label\} lista<\/button>/);
 assert.match(board,/const BOARD_SELECT='id,customer_id,confirmed_at,prepared_at,prepared_groups,preparation_version,/);
 // 16-12-2026: «Qué preparar» empieza cerrado (no tapa los pedidos); se abre al tocar la cabecera.
 assert.match(panel,/return <details className="ev-prep-board">\n/);
 assert.doesNotMatch(panel,/className="ev-prep-board"[^>]*\bopen=/);
 assert.match(panel,/reasonRequired:true,defaultReason:/);
 assert.match(panel,/Se omiten los pedidos con avisos de pago por revisar/);
 assert.match(board,/\.eq\('status','active'\)\.is\('archived_at',null\)/);
 assert.doesNotMatch(board,/\.(insert|update|upsert|delete|rpc)\(/);
 assert.match(api,/rpc\('archive_evalia_completed_orders',\{p_completed_before:before,p_reason:reason\}\)/);
 assert.match(page,/onArchiveCompleted=\{archiveCompleted\}/);
 assert.match(read('web/app/record-list-controls.jsx'),/const waiting=!orderId&&String\(statusFilter\)\.startsWith\('missing-'\)&&filterIds===null;/);
 assert.match(read('web/app/confirmation-dialog.jsx'),/options\.defaultReason/);
});
