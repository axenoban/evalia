// «Stock ahora» en el Resumen (decisión del propietario, 15-12-2026): lo que llegó HOY se resalta arriba porque se
// puede alistar al instante; lo anterior está «En tienda», por talla. La marca «Nuevo / Stock nuevo» sigue en 3 días.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arrivalLabel,arrivedToday,daysSinceArrival,photoOrder,stockNow} from '../web/lib/stock-now.js';
import {componentSource} from './workspace-source.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

// 15-12-2026 10:00 en Bolivia (UTC-4).
const NOW=Date.parse('2026-12-15T14:00:00Z');
const model=(id,size,created,extra={})=>({id,name:'Modelo '+id,size_label:size,is_active:true,created_at:created,price_dozen_bs:400,...extra});

test('días desde la llegada usan el calendario de Bolivia',()=>{
 // 15-12 00:30 en Bolivia = 04:30Z: es hoy, aunque en UTC también lo sea; 14-12 23:30 en Bolivia = 15-12 03:30Z: es ayer.
 assert.equal(daysSinceArrival(model('a','M','2026-12-15T04:30:00Z'),null,NOW),0);
 assert.equal(daysSinceArrival(model('a','M','2026-12-15T03:30:00Z'),null,NOW),1);
 assert.equal(daysSinceArrival(model('a','M','2026-11-01T12:00:00Z'),{restocked_at:'2026-12-12T15:00:00Z'},NOW),3);
 assert.equal(daysSinceArrival(model('a','M',null),null,NOW),null);
 assert.equal(arrivalLabel(0),'Llegó hoy');
 assert.equal(arrivalLabel(1),'Llegó ayer');
 assert.equal(arrivalLabel(4),'Llegó hace 4 días');
 assert.equal(arrivalLabel(null),'');
});

test('prendas de hoy: dato de la base; sin él, solo se sabe que hubo llegada',()=>{
 const m=model('a','M','2026-11-01T12:00:00Z');
 assert.equal(arrivedToday(m,{arrived_today:24},NOW),24);
 assert.equal(arrivedToday(m,{arrived_today:'36'},NOW),36);
 assert.equal(arrivedToday(m,{arrived_today:0,restocked_at:'2026-12-15T13:00:00Z'},NOW),0);
 // Base anterior (sin arrived_today): llegada de hoy sin cantidad conocida.
 assert.equal(arrivedToday(m,{restocked_at:'2026-12-15T13:00:00Z'},NOW),null);
 assert.equal(arrivedToday(m,{restocked_at:'2026-12-14T13:00:00Z'},NOW),0);
 assert.equal(arrivedToday(m,{arrived_today:1.5,restocked_at:'2026-12-10T13:00:00Z'},NOW),0);
});

test('stockNow separa «Llegó hoy» de «En tienda», agrupa por talla y ordena por llegada',()=>{
 const models=[
  model('m-old','M','2026-12-01T12:00:00Z'),
  model('m-new','M','2026-12-01T12:00:00Z'),
  model('xl-today','2XL','2026-12-15T12:00:00Z'),
  model('m-today','M','2026-12-10T12:00:00Z'),
  model('l','L','2026-12-05T12:00:00Z'),
  model('agotado','M','2026-12-15T12:00:00Z'),
  model('revision','XL','2026-12-02T12:00:00Z'),
  model('inactivo','M','2026-12-15T12:00:00Z',{is_active:false})
 ];
 const stocks={
  'm-old':{available:12,arrived_today:0},
  'm-new':{available:30,arrived_today:0,restocked_at:'2026-12-13T15:00:00Z'},
  'xl-today':{available:36,arrived_today:36},
  'm-today':{available:20,arrived_today:24,restocked_at:'2026-12-15T13:00:00Z'},
  l:{available:5,arrived_today:0},
  agotado:{available:0,arrived_today:12},
  revision:{available:24,blocked:true,arrived_today:0},
  inactivo:{available:12,arrived_today:12}
 };
 const view=stockNow(models,stocks,NOW);
 assert.deepEqual(view.today.map(r=>r.model.id),['m-today','xl-today']);
 assert.deepEqual(view.groups.map(g=>[g.key,g.label,g.rows.map(r=>r.model.id)]),[
  ['M','M',['m-new','m-old']],['XL','XL · 2XL',['revision']],['L','L',['l']]]);
 // Los modelos en revisión se listan, pero no suman (igual que «Modelos con stock»).
 assert.equal(view.models,5);
 assert.equal(view.units,12+30+36+20+5);
 assert.deepEqual(view.totals.map(t=>[t.key,t.models]),[['M',3],['XL',1],['L',1]]);
 assert.equal(view.groups.find(g=>g.key==='XL').units,0);
 assert.equal(view.todayUnits,60);
 assert.equal(view.todayUnknown,false);
 const today=view.today[0];
 assert.equal(today.today,24);
 assert.equal(today.available,20);
 assert.equal(today.days,0);
 assert.equal(today.badge,'Stock nuevo');
 assert.equal(view.groups[0].rows[0].badge,'Stock nuevo');
 assert.equal(view.groups[0].rows[1].badge,'');
 assert.equal(view.groups[0].rows[1].days,14);
 assert.deepEqual(photoOrder(view).map(r=>r.model.id),['m-today','xl-today','m-new','m-old','revision','l']);
});

test('sin datos de la base de hoy, una llegada de hoy sigue arriba y sin cantidad',()=>{
 const view=stockNow([model('a','M','2026-12-15T13:00:00Z'),model('b','XL','2026-12-14T13:00:00Z')],
  {a:{available:24},b:{available:12}},NOW);
 assert.deepEqual(view.today.map(r=>[r.model.id,r.today]),[['a',null]]);
 assert.equal(view.todayUnknown,true);
 assert.deepEqual(view.groups.map(g=>g.key),['XL']);
 assert.equal(view.groups[0].rows[0].days,1);
 const empty=stockNow([],{},NOW);
 assert.equal(empty.models,0);assert.equal(empty.rows.length,0);assert.deepEqual(empty.groups,[]);
});

test('base: «arrived_today» solo en el lote del personal; la función canónica no cambia',()=>{
 const sql=read('supabase/migrations/20261215180000_stock_llegada_hoy.sql');
 assert.match(sql,/create or replace function public\.get_evalia_stock_batch\(p_ids uuid\[\]\) returns jsonb/);
 assert.match(sql,/if not public\.is_evalia_staff\(\) then raise exception 'Acceso administrativo requerido' using errcode='42501';end if;/);
 assert.match(sql,/cardinality\(p_ids\)>100/);
 assert.match(sql,/e\.operation in \('add','set_available','set_total'\) and e\.delta_units>0 and e\.created_at>=v_from/);
 assert.match(sql,/at time zone 'America\/La_Paz'/);
 assert.match(sql,/revoke all on function public\.get_evalia_stock_batch\(uuid\[\]\) from public,anon,authenticated,service_role;/);
 assert.match(sql,/grant execute on function public\.get_evalia_stock_batch\(uuid\[\]\) to authenticated;/);
 assert.doesNotMatch(sql,/function public\.get_model_stock/);
 const pg=read('supabase/tests/107_stock_llegada_hoy.sql');
 assert.match(pg,/select plan\(8\);/);
 assert.match(read('supabase/tests/094_product_catalog.sql'),/->'e2100000-0000-4000-8000-000000000041'\)-'arrived_today',public\.get_model_stock/);
});

test('interfaz: «Stock ahora» primero, «Llegó hoy» arriba, lista o fotos y avisos compactos',()=>{
 const ui=componentSource('StockNow');
 assert.match(ui,/<h2 id="ev-stock-now-heading">Stock ahora<\/h2>/);
 assert.match(ui,/Llegó hoy · para alistar ya/);
 assert.match(ui,/En tienda <small>llegó antes de hoy<\/small>/);
 assert.match(ui,/Hoy no se cargó mercadería nueva\. Lo disponible está en tienda\./);
 assert.match(ui,/aria-pressed=\{mode==='list'\}/);
 assert.match(ui,/aria-pressed=\{mode==='photos'\}/);
 assert.match(ui,/try\{window\.localStorage\.setItem\(VIEW_KEY,next\);\}catch\{\}/);
 const row=componentSource('StockRow');
 assert.match(row,/className="ev-card-stretch ev-sn-name" onClick=\{\(\)=>onOpen\(model\)\}/);
 assert.match(row,/formatAvailableDozens\(available\)/);
 assert.match(row,/<span className="ev-sn-thumb" aria-hidden="true">/);
 const alerts=componentSource('AlertsPanel');
 assert.match(alerts,/aria-expanded=\{open\} aria-controls="ev-alerts-detail"/);
 assert.match(alerts,/className=\{'ev-alert-chip ev-alert-chip-'\+item\.tone\} onClick=\{\(\)=>setTab\(item\.tab\)\}/);
 assert.match(alerts,/\{open&&<div id="ev-alerts-detail"/);
 const css=read('web/app/stock-now.css');
 assert.match(css,/\.ev-sn-row\{position:relative;display:grid;grid-template-columns:48px minmax\(0,1fr\) auto;grid-template-areas:"thumb name name" "thumb meta qty"/);
 assert.match(css,/\.ev-sn-today\{border:2px solid #9fcdb4;background:var\(--success-bg\)/);
 assert.match(css,/@media\(max-width:740px\)/);
 // Las clases nuevas no chocan con «Cargar llegada».
 assert.doesNotMatch(css,/\.ev-stock-(row|totals|today)\b/);
 assert.match(read('web/app/layout.jsx'),/import '\.\/stock-now\.css';/);
 assert.match(read('web/lib/product-data.js'),/get_evalia_stock_batch/);
});
