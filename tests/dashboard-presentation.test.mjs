import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatAvailableDozens,formatModelDozenPrice,countModelsWithStock} from '../web/lib/dashboard-presentation.js';
import {workspaceSource,componentSource,componentsSource} from './workspace-source.mjs';
import {sessionAccess,workspaceMenu} from '../web/lib/access.js';

test('el stock libre se expresa por docenas y unidades, sin redondear',()=>{
 assert.equal(formatAvailableDozens(0),'0 unidades');
 assert.equal(formatAvailableDozens(1),'1 unidad');
 assert.equal(formatAvailableDozens(6),'6 unidades');
 assert.equal(formatAvailableDozens(8),'8 unidades');
 assert.equal(formatAvailableDozens(12),'1 doc.');
 assert.equal(formatAvailableDozens(72),'6 doc.');
 assert.equal(formatAvailableDozens(66),'5 doc. y 6 unidades');
 assert.equal(formatAvailableDozens(25),'2 doc. y 1 unidad');
 assert.equal(formatAvailableDozens(-1),'Cantidad no disponible');
 assert.equal(formatAvailableDozens(NaN),'Cantidad no disponible');
 assert.equal(formatAvailableDozens(1.5),'Cantidad no disponible');
});

test('los precios mostrados proceden del propio modelo',()=>{
 assert.match(formatModelDozenPrice(360),/^Bs 360 \/ docena$/);
 assert.match(formatModelDozenPrice(381),/^Bs 381 \/ docena$/);
 assert.equal(formatModelDozenPrice(null),'Precio no registrado');
 assert.equal(formatModelDozenPrice(''),'Precio no registrado');
 assert.equal(formatModelDozenPrice(0),'Precio no registrado');
});

test('dashboard consume disponibilidad libre y no altera la gestión de pedidos',()=>{
 const page=workspaceSource();
 const dashboard=componentsSource('DashboardProductCard','AlertsPanel','CustomerHistory','Dashboard');
 assert.match(dashboard,/formatAvailableDozens\(stock\?\.available\?\?0\)/);
 assert.match(dashboard,/formatModelDozenPrice\(model\.price_dozen_bs\)/);
 assert.match(dashboard,/data\.orders\.filter\(o=>o\.status==='active'&&!o\.archived_at\)/);
 // 19-12-2026: el menú depende de los accesos de cada cuenta; Usuarios sigue siendo solo del propietario (D07).
 const owner=workspaceMenu(sessionAccess({role:'owner',permissions:null})).map(([id])=>id);
 assert.deepEqual(owner,['home','catalog','booking','orders','payments','customers','stats','finance','security']);
 assert.deepEqual(workspaceMenu(sessionAccess({role:'operator',permissions:null})).map(([id])=>id),['home','catalog','booking','orders','payments','customers']);
 assert.deepEqual(workspaceMenu(sessionAccess({role:'seller',permissions:null})).map(([id])=>id),['home','booking','orders','customers']);
 assert.ok(!workspaceMenu(sessionAccess({role:'operator',permissions:['resumen','stats','fin','vercostos','fichas']})).some(([id])=>id==='security'));
 assert.match(page,/const menu=workspaceMenu\(access\);/);
 // El menú móvil recibe el menú completo: 4 accesos directos y «Más» con el resto; ninguna sección queda inaccesible.
 assert.match(page,/<MobileNav menu=\{menu\} tab=\{activeTab\} onNavigate=\{navigate\}\/>/);
 assert.match(page,/const MOBILE_PRIMARY=\['home','catalog','booking','orders'\];/);
 assert.match(page,/const secondary=menu\.filter\(\(\[id\]\)=>!MOBILE_PRIMARY\.includes\(id\)\);/);
 assert.match(page,/secondary\.map\(\(\[id,label\]\)=>/);
 assert.match(page,/menu\.map\(\(\[id,label,symbol\]\)=>/);
 // Cada sección del menú tiene su pantalla en el panel.
 // (Clientes es la última rama: solo se llega a ella con «customers», la única sección restante del menú.)
 for(const id of owner.filter(id=>id!=='customers')) assert.match(page,new RegExp("activeTab==='"+id+"'\\?"));
 assert.match(page,/activeTab==='security'\?<AdminAccounts\/>:\s*<ClientPanel /);
});

test('la presentación incorpora carrusel accesible y cuadrícula móvil de dos columnas',()=>{
 const css=readFileSync(new URL('../web/app/dashboard.css',import.meta.url),'utf8');
 const layout=readFileSync(new URL('../web/app/layout.jsx',import.meta.url),'utf8');
 assert.match(css,/\.ev-model-track\{display:grid;grid-auto-flow:column/);
 assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/@media\(max-width:740px\)/);
 assert.match(layout,/import '\.\/dashboard\.css'/);
});

test('modelos con stock cuenta modelos activos distintos con disponibilidad positiva verificada',()=>{
 const models=['a','b','c','d','e','f','a'].map(id=>({id,is_active:id!=='e'}));
 const stock={a:{available:12},b:{available:0},c:{available:24,blocked:true},d:{available:'6'},e:{available:36}};
 assert.equal(countModelsWithStock(models,stock),2);
 assert.equal(countModelsWithStock([{id:'a',is_active:true}],{a:{available:-1}}),0);
 assert.equal(countModelsWithStock([{id:'a',is_active:true}],{a:{available:1.5}}),0);
 assert.equal(countModelsWithStock([],{}),0);
});
test('dashboard prioriza dos indicadores, modelos y después las acciones y secciones de apoyo',()=>{
 const page=workspaceSource();
 const dashboard=componentSource('Dashboard');
 assert.equal((dashboard.match(/<SummaryCard /g)||[]).length,2);
 assert.match(dashboard,/label="Pedidos pendientes" value=\{activeOrders.length\}/);
 assert.match(dashboard,/label="Modelos con stock" value=\{modelsWithStock\}/);
 assert.match(dashboard,/countModelsWithStock\(activeModels,data.stock\)/);
 // 15-12-2026: «Stock ahora» va justo después de los indicadores, antes del botón, los avisos y el resumen del día.
 assert.match(dashboard,/<StockNow models=\{activeModels\} stock=\{data\.stock\} hasModels=\{activeModels\.length>0\} onOpen=\{onStartOrder\}/);
 assert.doesNotMatch(dashboard,/description=|<p>Modelos recientes|<p>Compras confirmadas|<p>Declaraciones pendientes/);
 const at=text=>dashboard.indexOf(text);
 const order=['ev-overview','<StockNow ','ev-dashboard-actions','<AlertsPanel ','<DaySummary ','<CatalogShare ','ev-support-grid'].map(at);
 assert.ok(order.every((i,n)=>i>=0&&(n===0||i>order[n-1])),order.join(','));
 assert.equal(componentSource('StockNow').includes('ev-zone ev-zone-catalog ev-stock-now'),true);
 assert.match(dashboard,/onClick=\{\(\)=>setTab\('booking'\)\}/);
 assert.match(dashboard,/onManage=\{can\('productos'\)\?\(\)=>setTab\('catalog'\):null\}/);
 assert.match(dashboard,/onClick=\{\(\)=>setTab\('orders'\)\}/);
 assert.match(dashboard,/onClick=\{\(\)=>setTab\('payments'\)\}/);
 assert.match(dashboard,/<Notice type="error">/);
});
