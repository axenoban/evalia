// UX-1 (17-12-2026): propuesta visual en vista previa. Estas pruebas fijan que el cambio es solo de
// presentación: mismos criterios de filtro, mismas acciones y sin términos técnicos para el propietario.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const page=read('web/app/page.jsx');
const layout=read('web/app/layout.jsx');
const controls=read('web/app/record-list-controls.jsx');
const catalog=read('web/app/catalog-panel.jsx');
const payments=read('web/app/payments-panel.jsx');
const orders=read('web/app/orders-panel.jsx');
const clients=read('web/app/clients-panel.jsx');
const refresh=read('web/app/ux-refresh.css');
const brand=read('web/app/brand.jsx');

test('hoja de filtros: aplica al momento, «Limpiar todo» vuelve a los valores iniciales y cuenta solo filtros reales',()=>{
 assert.match(controls,/const changedSections=sections\.filter\(s=>s\.value!==s\.defaultValue\);/);
 assert.match(controls,/const active=\(list\.preset!=='all'\?1:0\)\+changedSections\.length;/);
 assert.match(controls,/function clearAll\(\)\{change\(\(\)=>\{changedSections\.forEach\(s=>s\.onChange\(s\.defaultValue\)\);list\.clear\(\);\}\);\}/);
 // «Ver N …» solo cierra: el resultado ya está filtrado y el número es el total real de la lista.
 assert.match(controls,/onClick=\{\(\)=>setOpen\(false\)\}>\s*\{Number\.isInteger\(total\)\?'Ver '\+plural\(total,noun\):'Ver resultados'\}/);
 assert.equal((read('web/app/orders-panel.jsx')+catalog+payments+clients).match(/<RecordListControls list=\{list\}/g).length,4);
});

test('Pedidos: el estado en la hoja usa los mismos filtros y conteos que los chips',()=>{
 assert.match(orders,/options:\(showArchived\?ARCHIVE_FILTERS:ORDER_FILTERS\)\.map\(\(\[value,label\]\)=>\(\{value,label,count:showArchived\?undefined:prep\.summary\?\.counts\?\.\[value\]\}\)\),onChange:changeFilter\}/);
 assert.match(orders,/defaultValue:showArchived\?'completed':'all'/);
 assert.match(orders,/total=\{list\.loading\?null:view\?\.total\?\?null\} noun=\{\['pedido','pedidos'\]\}/);
 assert.match(orders,/<OrderFilterChips archived=\{showArchived\} value=\{filter\}/);
});

test('Productos y Pagos: mismos criterios de filtro, ahora con conteo por opción',()=>{
 assert.match(catalog,/const matchesAvailability=\(m,value\)=>value==='all'\|\|\(value==='stock'\?!data\.stock\[m\.id\]\?\.blocked&&Number\(data\.stock\[m\.id\]\?\.available\)>0:value==='empty'\?!data\.stock\[m\.id\]\?\.blocked&&Number\(data\.stock\[m\.id\]\?\.available\)===0:Boolean\(data\.stock\[m\.id\]\?\.blocked\)\);/);
 assert.match(catalog,/const filtered=searched\.filter\(m=>matchesSize\(m,size\)&&\(archived\|\|matchesAvailability\(m,availability\)\)\);/);
 assert.match(payments,/const inFilter=\(p,value\)=>value==='all'\|\|\(value==='pending'\?pending\.includes\(p\.status\):p\.status===value\);/);
 assert.match(payments,/defaultValue:'pending'/);
 assert.doesNotMatch(payments,/<select value=\{filter\}/);
});

test('barra superior y acceso sin jerga técnica; botones de icono con nombre accesible',()=>{
 assert.doesNotMatch(page,/<span className="connected-dot"\/> Supabase<\/span>/);
 assert.doesNotMatch(page,/Base de datos conectada|base de datos Supabase|registraron en Supabase/);
 assert.match(page,/aria-label="Actualizar datos"><UiIcon name="refresh"\/><span className="ev-top-label">Actualizar<\/span>/);
 assert.match(page,/aria-label="Salir del panel"><UiIcon name="logout"\/><span className="ev-top-label">Salir<\/span>/);
 assert.match(page,/const ROLE_NAMES=\{owner:'Propietario',operator:'Administrador',seller:'Vendedor'\};/);
 assert.match(refresh,/\.top-actions \.button\.ev-top-action\{width:44px;min-width:44px;height:44px/);
});

test('iconos de línea en encabezados, hoja de estilos al final y arreglos visuales',()=>{
 for(const name of ['filter','close','refresh','logout','check','chevron','calendar','arrival','store','bell','receipt','clipboard','truck','link','inbox','count'])
  assert.match(brand,new RegExp('\\n '+name+":'M"));
 assert.match(read('web/app/stock-now.jsx'),/<UiIcon name="arrival"\/><\/span> Llegó hoy · para alistar ya/);
 assert.match(read('web/app/dashboard-panel.jsx'),/<UiIcon name="bell"\/><\/span> Para atender hoy/);
 assert.match(read('web/app/order-board-panel.jsx'),/<UiIcon name="clipboard"\/><\/span> Qué preparar/);
 assert.ok(layout.indexOf("import './ux-refresh.css'")>layout.indexOf("import './stock-now.css'"));
 // «Hoy llegaron…» ya no tapa «libres · Bs … / docena» en las tarjetas de 3 columnas.
 assert.match(refresh,/\.ev-sn-row\.is-today\{grid-template-areas:"thumb name name" "thumb meta meta" "thumb qty qty"\}/);
 // Preparación por talla: misma acción y mismos textos; casilla visible en lugar del subrayado.
 assert.match(orders,/className="ev-preparation-toggle" data-prepared=\{done\}/);
 assert.match(orders,/onClick=\{e=>\{e\.preventDefault\(\);e\.stopPropagation\(\);onPreparation\(o,group,label\);\}\}/);
 assert.match(refresh,/\.ev-preparation-toggle small\{text-decoration:none/);
 assert.match(refresh,/@media\(prefers-reduced-motion|\.footer\{font-size:12px/);
});

// Propuestas 3 y 5 (17-12-2026), pedidas por el propietario tras ver el antes/después.
test('Pedidos: franja lateral por estado en vez de fondo completo, sin ocupar ancho ni depender solo del color',()=>{
 const css=read('web/app/orders.css');
 assert.match(css,/\.ev-order-accordion\[data-order-status\]>\.ev-order-summary\{background:#fff;box-shadow:inset 6px 0 0 var\(--ev-accent\)\}/);
 assert.match(css,/\.ev-order-accordion\[data-order-status\]>:not\(summary\)\{box-shadow:inset 6px 0 0 var\(--ev-accent\)\}/);
 assert.match(css,/\.ev-order-accordion\[data-order-status="active"\]\{--ev-accent:#B7801A\}/);
 assert.match(css,/\.ev-order-accordion\[data-order-status="active"\]:has\(>\.ev-order-summary \.ev-preparation-groups\[data-prepared="true"\]\)\{--ev-accent:#3F78AD\}/);
 assert.match(css,/\.ev-order-accordion\[data-order-status="completed"\]\{--ev-accent:#4E8A61\}/);
 // Sin fondos completos de color ni bordes de color por estado.
 assert.doesNotMatch(css,/linear-gradient\(118deg/);
 assert.doesNotMatch(css,/\[data-order-status="(active|completed)"\][^{]*\{[^}]*border-color/);
 // El estado sigue escrito en la tarjeta: círculo con iniciales y botón por talla con su texto.
 assert.match(css,/\.ev-order-accordion\[data-order-status="active"\] \.ev-order-avatar\{background:#F7E8BD;color:#725017\}/);
 assert.match(orders,/done\?label\+' lista':label\+' por preparar'/);
});

test('Estadísticas: botones de 44 px, texto de 12 px y periodos en una fila en teléfono',()=>{
 const css=read('web/app/owner-stats.css');
 assert.match(css,/\.ev-stats-presets \.pill\{min-height:44px;font-size:12px;padding:8px 9px\}/);
 assert.match(css,/\.ev-series-metric \.pill\{min-height:44px;font-size:12px;padding:8px 12px\}/);
 assert.match(css,/\.ev-series-table summary\{cursor:pointer;min-height:44px;/);
 // button.button fija 40 px en globals.css; esta regla es más específica.
 assert.match(css,/\.ev-owner-stats button\.ev-stats-export\{min-height:44px\}/);
 assert.match(css,/\.ev-owner-stats \.small-note\{font-size:12px;line-height:1\.5\}/);
 // Misma etiqueta que la hoja de filtros; el periodo calculado no cambia.
 assert.match(read('web/lib/owner-stats.js'),/\['week','7 días'\]/);
 assert.match(controls,/\['week','7 días'\]/);
});
