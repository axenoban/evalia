// Paquete «operación diaria» (15-12-2026): medio de pago, llegada y conteo, resumen del día, costo y ganancia,
// ritmo de venta, listos sin recoger, envíos, avisos, búsqueda única y retiro de lecturas de reservas antiguas.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PAYMENT_METHOD_OPTIONS,paymentMethodLabel,paymentMethodOf} from '../web/lib/payment-method.js';
import {destinationKey,destinationOptions,shippingGroups,snapDestination,workspaceDestinations} from '../web/lib/shipping.js';
import {daysSince,readyLabel,readyMessage,whatsappLink} from '../web/lib/ready-orders.js';
import {arrivalPlan,arrivalText,batchItems,countPlan,dozensText,unitsValueCents} from '../web/lib/stock-batch.js';
import {daySummaryHtml,daySummaryRows,daySummaryText} from '../web/lib/day-summary.js';
import {globalSearch,searchEntries} from '../web/lib/global-search.js';
import {daysLeftLabel,perDayLabel,profitSummary} from '../web/lib/owner-stats.js';
import {buildShippingLabelsHtml,printShippingLabels} from '../web/lib/order-print.js';
import {loadFullWorkspace,loadLegacyReservations} from '../web/lib/workspace-loader.js';
import {formatBs} from '../web/lib/domain.js';
import {componentSource,workspaceSource} from './workspace-source.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('supabase/migrations/20261215120000_operacion_diaria.sql');
const api=read('web/lib/api.js');

// UX-2 (D1, 17-12-2026): el propietario volvió opcional el medio de pago. La base no cambia: sus envoltorios
// siguen exigiendo un medio válido y, sin medio, el panel usa las funciones originales (el cobro queda «Sin dato»).
test('medio de pago: opcional al cobrar; sin medio queda «sin dato» y comprobantes del cliente como QR',()=>{
 assert.deepEqual(PAYMENT_METHOD_OPTIONS.map(([k])=>k),['cash','qr','transfer']);
 assert.equal(paymentMethodOf({method:'cash',origin:'admin'}),'cash');
 assert.equal(paymentMethodOf({method:null,origin:'admin'}),'unknown');
 assert.equal(paymentMethodOf({method:null,origin:'client'}),'qr');
 assert.equal(paymentMethodLabel({method:null,origin:'admin'}),'Sin dato');
 assert.equal(paymentMethodLabel({method:null,origin:'client'}),'QR / transferencia (cliente)');
 assert.equal(paymentMethodLabel('transfer'),'Transferencia');
 // La base exige el medio y no cambia las funciones anteriores (pestañas abiertas siguen funcionando).
 assert.match(sql,/check \(method is null or method in \('cash','qr','transfer'\)\)/);
 assert.match(sql,/raise exception 'Elige el medio de pago: efectivo, QR o transferencia' using errcode='22023'/);
 assert.match(sql,/raise exception 'La entrega sin cobro no lleva medio de pago' using errcode='22023'/);
 assert.match(sql,/raise exception 'Reintento de pago con datos distintos' using errcode='23505'/);
 assert.doesNotMatch(sql,/create or replace function public\.(report_evalia_payment|quick_evalia_checkout)\(/);
 assert.doesNotMatch(sql,/client_evalia_customer_payment/,'el pago del cliente no se toca');
 // Con medio, el panel usa los envoltorios que lo guardan; sin medio, las funciones originales; entregar no lo envía.
 assert.match(api,/rpc\('quick_evalia_checkout_with_method'/);
 assert.match(api,/if\(action==='deliver'\)method=null;else method=optionalMethod\(method\);/);
 assert.match(api,/if\(action!=='deliver'&&!method\)return unwrap\(await client\(\)\.rpc\('quick_evalia_checkout',\{/);
 assert.match(api,/if\(!used\)return unwrap\(await client\(\)\.rpc\('report_evalia_payment',\{\s*p_reservation_id:null,p_order_id:orderId/);
 assert.match(api,/rpc\('report_evalia_payment_with_method',\{\s*p_order_id:orderId,p_amount:amount,p_request_id:requestId,p_method:used/);
 // Un medio desconocido nunca se guarda ni se convierte en «sin dato».
 assert.match(api,/if\(!PAYMENT_METHODS\.includes\(method\)\)throw new Error\('Medio de pago desconocido/);
 const quick=componentSource('OrderQuickActions');
 assert.doesNotMatch(quick,/setMethodError|Elige cómo pagó/);
 assert.match(quick,/const used=money\?method\|\|null:null;/);
 assert.match(quick,/attempt\.current\.method!==used/,'cambiar el medio genera un intento nuevo');
 assert.match(quick,/<PaymentMethodChoices label="Medio de pago \(opcional\)" clearable/);
 assert.match(quick,/value:method\?paymentMethodLabel\(method\):'Sin dato'/,'la confirmación muestra el medio o «Sin dato»');
 const form=componentSource('PaymentForm');
 assert.doesNotMatch(form,/Elige el medio de pago/);
 assert.match(form,/method:method\|\|null/);
 assert.match(form,/disabled=\{busy\|\|!amount\.trim\(\)\}/);
 assert.match(form,/<PaymentMethodChoices label="Medio de pago \(opcional\)" clearable/);
 assert.match(componentSource('PaymentHistory'),/paymentMethodLabel\(p\)/);
 for(const file of ['web/lib/workspace-loader.js','web/lib/order-page.js'])assert.match(read(file),/status,origin,method,note/,file);
});

test('envíos: destinos sin duplicados por mayúsculas o tildes y la escritura más usada',()=>{
 assert.equal(destinationKey('  Santa   Cruz. '),'santa cruz');
 assert.equal(destinationKey('Potosí'),destinationKey('POTOSI'));
 const options=destinationOptions(['Santa Cruz','santa cruz','Santa Cruz','Potosí','potosi ','x']);
 assert.deepEqual(options.map(o=>o.label),['Santa Cruz','Potosí']);
 assert.equal(snapDestination('SANTA CRUZ',options),'Santa Cruz');
 assert.equal(snapDestination(' Oruro  terminal ',options),'Oruro terminal');
 const fromWorkspace=workspaceDestinations({customers:[{shipping_destination:'Tarija'}],orders:[{fulfillment_method:'shipping',shipping_destination:'tarija'},{fulfillment_method:'pickup',shipping_destination:'Sucre'}]});
 assert.deepEqual(fromWorkspace.map(o=>o.label),['Tarija']);
 const groups=shippingGroups([
  {id:'a',customer_id:'k1',fulfillment_method:'shipping',shipping_destination:'Santa Cruz',prepared_at:'2026-12-14',lines:[{quantity:12}]},
  {id:'b',customer_id:'k2',fulfillment_method:'shipping',shipping_destination:'santa cruz ',prepared_at:null,lines:[{quantity:6}]},
  {id:'c',customer_id:'k3',fulfillment_method:'pickup',lines:[{quantity:12}]},
  {id:'d',customer_id:'k3',fulfillment_method:'shipping',shipping_destination:'Potosí',prepared_at:'2026-12-10',lines:[{quantity:24}]}
 ],[{id:'k1',name:'Zoe'},{id:'k2',name:'Ana'},{id:'k3',name:'Eva'}]);
 assert.deepEqual(groups.map(g=>[g.label,g.orders.length,g.units,g.ready]),[['Santa Cruz',2,18,1],['Potosí',1,24,1]]);
 assert.deepEqual(groups[0].orders.map(x=>x.customer.name),['Ana','Zoe']);
 // Una sola ventana con una etiqueta por hoja; un dato faltante se informa con el nombre del cliente.
 const html=buildShippingLabelsHtml([{order:{fulfillment_method:'shipping',shipping_destination:'Potosí',recipient_name:'Eva',recipient_phone:'70000001'}},
  {order:{fulfillment_method:'shipping',shipping_destination:'Santa Cruz',recipient_name:'Ana',recipient_phone:'70000002'}},{order:{fulfillment_method:'pickup'}}]);
 assert.equal((html.match(/<main class="sheet shipping-label/g)||[]).length,2);
 assert.match(html,/main\.sheet\+main\.sheet\{break-before:page/);
 assert.throws(()=>printShippingLabels([{order:{fulfillment_method:'shipping',shipping_destination:'',recipient_name:'Ana'},customer:{name:'Ana'}}],()=>null),/Ana: Para imprimir envío faltan destino o teléfono/);
 assert.match(read('web/lib/order-board.js'),/fulfillment_method,shipping_destination,recipient_name,recipient_phone,order_lines\(/);
 assert.match(componentSource('Orders'),/<ShippingPanel board=\{prep\.board\}/);
 assert.match(read('web/app/ui-common.jsx'),/onBlur=\{\(\)=>\{const snapped=snapDestination\(value,options\);if\(snapped!==value\)onChange\(snapped\);\}\}/);
});

test('listos sin recoger: días desde que se preparó y aviso por WhatsApp con el saldo',()=>{
 const now=Date.parse('2026-12-15T12:00:00Z');
 assert.equal(daysSince('2026-12-15T08:00:00Z',now),0);
 assert.equal(daysSince('2026-12-11T11:00:00Z',now),4);
 assert.equal(readyLabel(0),'Listo hoy');
 assert.equal(readyLabel(4),'Listo hace 4 días');
 const pickup=readyMessage({customer:{name:'Ana Pérez'},order:{fulfillment_method:'pickup'},balanceCents:37000n});
 assert.match(pickup,/^Hola Ana, tu pedido de EVALIA está listo para retirar\./);
 assert.match(pickup,new RegExp('Saldo pendiente: '+formatBs(37000n).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.match(readyMessage({customer:{name:'Eva'},order:{fulfillment_method:'shipping',shipping_destination:'Potosí'},balanceCents:0n}),/listo para enviar a Potosí\.\nYa está pagado\./);
 assert.equal(whatsappLink('70012345','hola'),'https://wa.me/59170012345?text=hola');
 assert.equal(whatsappLink('+591 7001 2345','a b'),'https://wa.me/59170012345?text=a%20b');
 const orders=componentSource('Orders');
 assert.match(orders,/const readyDays=o\.status==='active'&&!o\.archived_at&&o\.prepared_at&&Number\(delivery\.remaining\)>0\?daysSince\(o\.prepared_at,now\):null;/);
 assert.match(orders,/💬 Avisar: pedido listo/);
});

test('cargar llegada: totales por talla a precio de lista y solicitudes estables para reintentos',()=>{
 const models=[{id:'m1',name:'Blusa',size_label:'M',price_dozen_bs:'380'},{id:'m2',name:'Vestido',size_label:'2XL',price_dozen_bs:'420'},{id:'m3',name:'Falda',size_label:'S',price_dozen_bs:'300'}];
 const stock={m1:{version:3,available:10},m2:{version:7,available:0},m3:{version:1,blocked:true}};
 const plan=arrivalPlan(models,stock,{m1:{dozens:'2',units:'3'},m2:{dozens:'1'},m3:{dozens:''}});
 assert.deepEqual(plan.lines.map(l=>[l.model.id,l.units,l.group]),[['m1',27,'M'],['m2',12,'XL']]);
 assert.deepEqual(plan.groups.map(g=>[g.label,g.units]),[['M',27],['XL · 2XL',12]]);
 assert.equal(plan.units,39);
 assert.equal(plan.value,unitsValueCents('380',27)+unitsValueCents('420',12));
 assert.equal(unitsValueCents('380',27),85500n);
 assert.deepEqual(arrivalPlan(models,stock,{m3:{dozens:'1'}}).errors,['Falda: inventario en revisión.']);
 assert.match(arrivalPlan(models,stock,{m1:{dozens:'1.5'}}).errors[0],/números enteros/);
 const ids=new Map();let n=0;const next=()=>'r'+(++n);
 const first=batchItems(plan.lines,'add',ids,next),again=batchItems(plan.lines,'add',ids,next);
 assert.deepEqual(first,again,'un reintento repite las mismas solicitudes');
 assert.deepEqual(first[0],{modelId:'m1',operation:'add',units:27,version:3,requestId:'r1'});
 assert.match(arrivalText(plan,'2026-12-15'),/\*Llegada de mercadería\* \(2026-12-15\)\n39 prendas \(3 docenas \+ 3 prendas\)\n• M: 2 docenas \+ 3 prendas/);
 assert.equal(dozensText(13),'1 docena + 1 prenda');
});

test('conteo de feria: lo que falta es venta física y lo que sobra reposición',()=>{
 const models=[{id:'m1',name:'Blusa',size_label:'M',price_dozen_bs:'360'},{id:'m2',name:'Top',size_label:'L',price_dozen_bs:'240'},{id:'m3',name:'Saco',size_label:'XL',price_dozen_bs:'600'}];
 const stock={m1:{version:4,available:36},m2:{version:2,available:12},m3:{version:9,available:5}};
 const plan=countPlan(models,stock,{m1:'30',m2:'14',m3:'5'});
 assert.deepEqual(plan.lines.map(l=>[l.model.id,l.sold,l.restocked,l.after]),[['m1',6,0,30],['m2',0,2,14]]);
 assert.equal(plan.sold,6);assert.equal(plan.restocked,2);
 assert.equal(plan.value,18000n);
 assert.deepEqual(batchItems(plan.lines,'set_available',new Map(),()=>'x').map(i=>[i.operation,i.units,i.version]),[['set_available',30,4],['set_available',14,2]]);
 assert.match(countPlan(models,stock,{m1:'-1'}).errors[0],/número entero/);
});

test('servidor: lote de stock todo o nada, solo añadir o registrar disponibles, un modelo una vez',()=>{
 assert.match(sql,/create function public\.adjust_evalia_inventory_batch\(p_items jsonb\) returns jsonb/);
 assert.match(sql,/not between 1 and 200/);
 assert.match(sql,/raise exception 'Cada modelo puede aparecer una sola vez' using errcode='22023'/);
 assert.match(sql,/if v_op is null or v_op not in \('add','set_available'\) then/);
 assert.match(sql,/public\.adjust_model_inventory\(v_model,v_op,v_units,v_version,v_request\)/);
 for(const fn of ['report_evalia_payment_with_method\\(uuid,numeric,uuid,text,text\\)','quick_evalia_checkout_with_method\\(uuid,text,uuid,text,text,boolean,boolean\\)','adjust_evalia_inventory_batch\\(jsonb\\)','get_evalia_day_summary\\(date\\)','set_evalia_model_costs\\(jsonb\\)']){
  assert.match(sql,new RegExp('revoke all on function public\\.'+fn+' from public,anon,authenticated,service_role;\\ngrant execute on function public\\.'+fn+' to authenticated;'),fn);
 }
 assert.doesNotMatch(sql,/to anon/);
 assert.match(sql,/security definer set search_path=''/);
 const catalog=componentSource('Catalog');
 assert.match(catalog,/view==='arrival'\?<StockArrival/);
 assert.match(catalog,/view==='count'\?<StockCount/);
 // 19-12-2026: el lote ya no escribe costos por modelo; el costo sale de la ficha por talla (Finanzas).
 assert.match(read('web/app/page.jsx'),/const saveStockBatch=\(\{items,success\}\)=>mutation\(\(\)=>adjustStockBatch\(items\),success\);/);
 assert.doesNotMatch(read('web/app/page.jsx'),/setModelCosts/);
});

test('costo por docena: solo el propietario lo ve y lo escribe; la ganancia avisa modelos sin costo',()=>{
 assert.match(sql,/create policy owner_read on public\.model_costs for select to authenticated using \(\(select public\.is_evalia_owner\(\)\)\)/);
 assert.match(sql,/revoke all on table public\.model_costs from public,anon,authenticated,service_role;\ngrant select on table public\.model_costs to authenticated;/);
 assert.match(sql,/raise exception 'Costos exclusivos del propietario' using errcode='42501'/);
 assert.doesNotMatch(sql,/grant (insert|update|delete)[^;]*model_costs/);
 // 19-12-2026: ver costos es el permiso «vercostos» (el propietario lo tiene siempre); el costo por modelo ya no se
 // escribe en Cargar llegada: lo calcula el servidor desde la ficha de su talla.
 assert.match(read('web/app/page.jsx'),/<OwnerStats canSeeCosts=\{can\('vercostos'\)\}\/>/);
 assert.doesNotMatch(read('web/app/stock-tools.jsx'),/ev-stock-cost|setModelCosts|loadModelCosts|canSeeCosts/);
 assert.match(read('web/app/owner-stats.jsx'),/\{canSeeCosts&&<ProfitCard /);
 const p=profitSummary({revenue:'1000.00',cost:'600.00',units:36,units_without_cost:12,amount_without_cost:'300.00',models_without_cost:1,models:[]});
 assert.deepEqual([p.gain,p.margin,p.missingUnits,p.missingModels],[400,40,12,1]);
 assert.equal(profitSummary(null),null);
 assert.equal(daysLeftLabel({available:0}),'Agotado');
 assert.equal(daysLeftLabel({available:20,days_left:6}),'≈ 6 días');
 assert.equal(perDayLabel(2.25),'2,3 / día');
 assert.equal(perDayLabel(12.4),'12 / día');
 // La función de estadísticas conserva su firma y suma ganancia y ritmo.
 assert.match(sql,/create or replace function public\.get_evalia_owner_stats\(p_from timestamptz,p_to timestamptz,p_size_group text default null\)/);
 assert.match(sql,/'profit',\(select jsonb_build_object\(/);
 assert.match(sql,/'velocity',jsonb_build_object\(/);
});

test('resumen del día: cobros por medio, ventas, entregas y llegadas; copiar e imprimir sin datos inventados',()=>{
 const s={day:'2026-12-15',orders:{count:2,units:24,amount:'800.00'},payments:{count:2,amount:'430.00',by_method:[{method:'cash',count:1,amount:'380.00'},{method:'qr',count:1,amount:'50.00'}]},
  payments_to_review:1,deliveries:{orders:1,units:12},completed:1,physical:{units:6,amount:'210.00',models:[{name:'Vestido <b>',size:'XL',units:6}]},
  arrivals:{units:24,amount:'760.00',groups:{M:24}},pending:{orders:1,amount:'370.00'},ready:{orders:3,oldest_days:5}};
 const rows=daySummaryRows(s);
 assert.deepEqual(rows.map(r=>r.key),['payments','orders','physical','deliveries','arrivals','pending','ready','review']);
 assert.deepEqual(rows[0].list,['Efectivo: '+formatBs(38000n)+' (1)','QR: '+formatBs(5000n)+' (1)']);
 const text=daySummaryText(s);
 assert.match(text,/^\*EVALIA · Resumen del día\*\n/);
 assert.match(text,/Llegadas: \*24 prendas\* — M: 2 docenas/);
 assert.match(text,/Listos sin recoger: \*3\* — El más antiguo: 5 días/);
 const html=daySummaryHtml(s);
 assert.ok(html.includes('Vestido &lt;b&gt;'));assert.ok(!html.includes('Vestido <b>'));
 assert.match(sql,/if v_day>v_today or v_day<v_today-400 then raise exception 'Día inválido' using errcode='22023'; end if;/);
 assert.match(sql,/order by array_position\(array\['cash','qr','transfer','unknown'\],x\.method\)/);
 assert.match(componentSource('Dashboard'),/\{can\('pagos'\)&&<DaySummary version=\{data\.loadedAt\}\/>\}/);
 // Solo se consulta al abrirlo.
 assert.match(read('web/app/day-summary.jsx'),/if\(!open\)return;/);
});

test('avisos: el Resumen muestra solo lo urgente y «clientes en riesgo» pasa a Clientes',()=>{
 const clients=componentSource('ClientPanel');
 assert.match(clients,/counts\.en_riesgo>0&&segment!=='en_riesgo'/);
 assert.match(clients,/setSegment\('en_riesgo'\)/);
 const insights=read('web/lib/customer-insights.js');
 assert.doesNotMatch(insights,/key:'(links|low|out|risk)'/);
});

test('búsqueda única: clientes, pedidos vigentes y modelos; teclado y solo en PC',()=>{
 const data={customers:[{id:'k1',name:'Ana Pérez',whatsapp:'70012345'},{id:'k2',name:'Beto',whatsapp:'71111111'}],
  orders:[{id:'o1',customer_id:'k1',status:'completed',confirmed_at:'2026-12-01'},{id:'o2',customer_id:'k1',status:'active',confirmed_at:'2026-11-01'},{id:'o3',customer_id:'k1',status:'voided',confirmed_at:'2026-12-10'},{id:'o4',customer_id:'k1',status:'active',archived_at:'x',confirmed_at:'2026-12-12'}],
  models:[{id:'m1',name:'Anaranjado blusa',size_label:'M',is_active:false},{id:'m2',name:'Anabel',size_label:'XL',is_active:true}]};
 const r=globalSearch(data,'ana');
 assert.deepEqual(r.customers.map(c=>c.id),['k1']);
 assert.deepEqual(r.orders.map(o=>o.id),['o2','o1'],'activos primero; sin anulados ni archivados');
 assert.deepEqual(r.models.map(m=>m.id),['m2','m1']);
 assert.deepEqual(globalSearch(data,'ana',{canManage:false}).models.map(m=>m.id),['m2']);
 assert.equal(globalSearch(data,'a').total,0);
 assert.deepEqual(searchEntries(r).map(e=>e.kind),['customer','order','order','model','model']);
 assert.deepEqual(globalSearch(data,'7001 2345').customers.map(c=>c.id),['k1']);
 const page=read('web/app/page.jsx');
 assert.match(page,/onCustomer=\{c=>seedSearch\('customers',c\.name\)\} onOrder=\{viewOrder\}/);
 assert.match(page,/<ClientPanel key=\{'customers-'\+\(seedFor\('customers'\)\?\.n\?\?0\)\} initialSearch=/);
 assert.match(read('web/app/global-search.jsx'),/\(e\.ctrlKey\|\|e\.metaKey\)&&e\.key\.toLowerCase\(\)==='k'/);
 assert.match(read('web/app/operacion-diaria.css'),/@media\(max-width:999px\)\{\n \.ev-global-search\{display:none\}/);
});

// Cliente simulado mínimo: filtra por in() y cuenta lecturas por tabla.
function mockDb(tables){
 const log=[];
 class Q{
  constructor(t){this.t=t;this.p=[];this.s=0;this.e=Infinity;}
  select(){return this;} order(){return this;} limit(){return this;}
  eq(k,v){this.p.push(r=>r[k]===v);return this;} is(k,v){this.p.push(r=>(r[k]??null)===v);return this;}
  not(k,_,v){this.p.push(r=>(r[k]??null)!==v);return this;} in(k,v){this.p.push(r=>v.includes(r[k]));return this;}
  range(a,b){this.s=a;this.e=b;return this;}
  then(res,rej){log.push(this.t);const rows=(tables[this.t]??[]).filter(r=>this.p.every(f=>f(r)));return Promise.resolve({data:rows.slice(this.s,this.e+1),count:rows.length,error:null}).then(res,rej);}
 }
 return {log,from:t=>new Q(t),rpc:(_n,{p_ids})=>Promise.resolve({data:Object.fromEntries((p_ids??[]).map(id=>[id,{available:0,on_hand:0,version:1}])),error:null}),
  storage:{from:()=>({createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:'https://x/'+path})),error:null})})}};
}
test('reservas antiguas: sin compromisos vigentes no se leen sus 4 tablas en cada carga',async()=>{
 const empty=mockDb({reservations:[{id:'r1',status:'converted'},{id:'r2',status:'converted'}]});
 const none=await loadLegacyReservations(empty);
 assert.deepEqual(none,{reservations:[],reservationLines:[],reservationColors:[],revisions:[]});
 assert.deepEqual(empty.log,['reservations'],'solo el conteo');
 const active=mockDb({reservations:[{id:'r1',status:'saved'},{id:'r2',status:'converted'}],reservation_lines:[{id:'l1',reservation_id:'r1'}],reservation_extra_colors:[],reservation_revisions:[]});
 const some=await loadLegacyReservations(active);
 assert.equal(some.reservations.length,2);assert.equal(some.reservationLines.length,1);
 for(const t of ['reservation_lines','reservation_extra_colors','reservation_revisions'])assert.ok(active.log.includes(t),t);
 const db=mockDb({models:[],colors:[],model_colors:[],customers:[],orders:[],payment_reports:[],payment_reviews:[],payment_qr:[],reservations:[{id:'r9',status:'expired'}]});
 const ws=await loadFullWorkspace(db,1);
 assert.deepEqual(ws.reservations,[]);
 for(const t of ['reservation_lines','reservation_extra_colors','reservation_revisions'])assert.ok(!db.log.includes(t),t);
 assert.match(read('web/lib/workspace-loader.js'),/select\('id',\{count:'exact',head:true\}\)\.in\('status',LEGACY_ACTIVE\)/);
});

test('prueba de base del paquete y guía de publicación',()=>{
 const t=read('supabase/tests/106_operacion_diaria.sql');
 assert.match(t,/select plan\(40\);/);
 assert.match(t,/reintento con otro medio rechazado/);
 assert.match(t,/el administrador no ve costos/);
 const perms=read('supabase/tests/090_e1_rpc_permissions.sql');
 // Corte y socios (19-12-2026) suma 10 funciones revisadas: 278→318 y 72→82. El ajuste de cortes suma 2: 318→326 y 82→84. Sueldos suma 1: 326→330 y 84→85. Producción suma 1: 330→334 y 85→86.
 assert.match(perms,/select plan\(334\);/);
 assert.match(perms,/p.prosecdef\),86,'Inventario de SECURITY DEFINER'/);
 assert.ok(workspaceSource().includes("function StockArrival("));
 // Prueba del flujo diario en QA antes de publicar: nunca deja datos (termina con error intencional y rollback).
 const qa=read('scripts/qa-flujo-diario.sql');
 assert.match(qa,/^-- QA · Flujo diario completo antes de publicar/);
 assert.match(qa,/raise exception 'QA flujo diario: %\/% OK%'/);
 assert.match(qa,/\nrollback;\n$/);
 assert.doesNotMatch(qa,/\bcommit;/);
 assert.equal(new Set(qa.match(/qa_check\((\d+),/g)).size,14,'14 pasos numerados sin repetir');
 assert.doesNotMatch(qa,/insert into public\.admin_profiles\(user_id,role\) values\('9a0d0000-0000-4000-8000-000000000002','owner'\)/);
});
