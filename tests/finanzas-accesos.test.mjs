// Finanzas: accesos por usuario y costos por talla (19-12-2026). Todas las cifras son SINTÉTICAS: las cifras reales del
// propietario no se guardan en este repositorio público.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ACCESS_KEYS,ACCESS_SECTIONS,ACCESS_TEMPLATES,TEMPLATE_NAMES,accessChanges,hasSection,normalizePermissions,rolePermissions,
 sessionAccess,templateOf,toggleAccess,workspaceMenu} from '../web/lib/access.js';
import {COST_TARGET_MARGIN,dozenCostCents,fabricPrice,hundredthsText,marginPercent,metersToCm,parseCount,parseHundredths,
 sheetFromDraft,sheetPayload,draftFromSheet,sizeCatalog,targetPriceCents} from '../web/lib/cost-sheet.js';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const accessSql=read('supabase/migrations/20261219120000_accesos_por_usuario.sql');
const costSql=read('supabase/migrations/20261219121000_costos_por_talla.sql');
// Corte y socios (19-12-2026) redefine las plantillas con la acción nueva «gastos»: es la definición vigente.
const cutsSql=read('supabase/migrations/20261219130000_corte_y_socios.sql');
const sqlArray=(sql,role)=>{
 const m=sql.match(new RegExp("when '"+role+"' then array\\[([^\\]]+)\\]::text\\[\\]"));
 assert.ok(m,'plantilla '+role);
 return [...m[1].matchAll(/'([a-z]+)'/g)].map(x=>x[1]);
};

test('accesos: claves y plantillas idénticas al servidor; sin personalizar cada rol conserva lo de antes',()=>{
 assert.deepEqual(sqlArray(cutsSql,'owner'),[...ACCESS_KEYS]);
 assert.deepEqual(sqlArray(cutsSql,'operator'),[...ACCESS_TEMPLATES.operator]);
 assert.deepEqual(sqlArray(cutsSql,'seller'),[...ACCESS_TEMPLATES.seller]);
 // La migración anterior queda como estaba: lo mismo sin «gastos», y las plantillas de operador y vendedor no cambian.
 assert.deepEqual(sqlArray(accessSql,'owner'),ACCESS_KEYS.filter(key=>key!=='gastos'));
 assert.deepEqual(sqlArray(accessSql,'operator'),sqlArray(cutsSql,'operator'));
 assert.deepEqual(sqlArray(accessSql,'seller'),sqlArray(cutsSql,'seller'));
 assert.deepEqual(rolePermissions('owner'),[...ACCESS_KEYS]);
 assert.deepEqual(rolePermissions('nadie'),[]);
 // Administrador: todo lo operativo, sin Estadísticas, Finanzas ni costos. Vendedor: sin acciones administrativas.
 for(const key of ['stats','fin','vercostos','fichas','gastos'])assert.ok(!ACCESS_TEMPLATES.operator.includes(key),key);
 assert.deepEqual(ACCESS_TEMPLATES.seller.filter(key=>!ACCESS_SECTIONS.some(([s])=>s===key)),[]);
 assert.deepEqual(TEMPLATE_NAMES,{operator:'Administrador',seller:'Vendedor'});
 // La columna rechaza claves desconocidas.
 assert.match(accessSql,/permissions <@ array\['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin',\n   'conteo','aprobar','anular','editarcli','editarprod','vercostos','fichas'\]::text\[\]/);
 assert.match(cutsSql,/permissions <@ array\['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin',\n   'conteo','aprobar','anular','editarcli','editarprod','vercostos','fichas','gastos'\]::text\[\]/);
});

test('accesos: cada acción incluye su sección, igual que normalize_permissions del servidor',()=>{
 assert.deepEqual(normalizePermissions(['fichas']),['fin','vercostos','fichas']);
 assert.deepEqual(normalizePermissions(['aprobar']),['pedidos','pagos','aprobar']);
 assert.deepEqual(normalizePermissions(['conteo','editarcli']),['productos','clientes','conteo','editarcli']);
 assert.deepEqual(normalizePermissions(['anular','desconocida',null]),['pedidos','anular']);
 assert.deepEqual(normalizePermissions(null),[]);
 // «Registrar gastos» incluye Finanzas, pero no ver costos.
 assert.deepEqual(normalizePermissions(['gastos']),['fin','gastos']);
 assert.ok(cutsSql.includes("union select 'fin' from s where k in ('vercostos','fichas','gastos')"));
 // Mismas implicaciones en SQL.
 for(const line of ["union select 'productos' from s where k in ('conteo','editarprod')","union select 'pedidos' from s where k in ('aprobar','anular')",
  "union select 'pagos' from s where k='aprobar'","union select 'clientes' from s where k='editarcli'","union select 'vercostos' from s where k='fichas'",
  "union select 'fin' from s where k in ('vercostos','fichas')"])assert.ok(accessSql.includes(line),line);
});

test('accesos: apagar una sección quita las acciones que dependen de ella; encender suma lo que incluye',()=>{
 const operator=[...ACCESS_TEMPLATES.operator];
 assert.deepEqual(toggleAccess(operator,'pedidos',false),['resumen','productos','nuevo','pagos','clientes','conteo','editarcli','editarprod']);
 assert.deepEqual(toggleAccess(operator,'pagos',false),['resumen','productos','nuevo','pedidos','clientes','conteo','anular','editarcli','editarprod']);
 assert.deepEqual(toggleAccess(['resumen','fin','vercostos','fichas'],'fin',false),['resumen']);
 assert.deepEqual(toggleAccess(['resumen','fin','vercostos','fichas'],'vercostos',false),['resumen','fin']);
 assert.deepEqual(toggleAccess(['resumen'],'fichas',true),['resumen','fin','vercostos','fichas']);
 assert.equal(templateOf(operator),'operator');
 assert.equal(templateOf(['clientes','pedidos','nuevo','resumen']),'seller');
 assert.equal(templateOf(['resumen','stats']),'');
 assert.equal(hasSection(['conteo']),false);
 assert.equal(hasSection(['conteo','productos']),true);
 assert.deepEqual(accessChanges(ACCESS_TEMPLATES.seller,['resumen','nuevo','pedidos','clientes','stats','editarcli']),
  [{key:'stats',on:true,label:'Ve Estadísticas'},{key:'editarcli',on:true,label:'Editar clientes y enlaces'}]);
 assert.deepEqual(accessChanges(operator,toggleAccess(operator,'pagos',false)),
  [{key:'pagos',on:false,label:'Ve Pagos'},{key:'aprobar',on:false,label:'Aprobar pagos y entregas'}]);
});

test('accesos de la sesión: sin datos no permite nada; el propietario siempre todo; el menú sigue los permisos',()=>{
 for(const raw of [null,undefined,{},{role:'admin',permissions:['resumen']},{role:'',permissions:ACCESS_KEYS}]){
  const a=sessionAccess(raw);
  assert.equal(a.role,null);assert.equal(a.can('resumen'),false);assert.deepEqual(workspaceMenu(a),[]);
 }
 const owner=sessionAccess({role:'owner',permissions:[]});
 assert.ok(owner.owner&&owner.can('fichas')&&owner.can('stats'));
 assert.deepEqual(owner.permissions,[...ACCESS_KEYS]);
 const seller=sessionAccess({role:'seller',permissions:null});
 assert.deepEqual(seller.permissions,[...ACCESS_TEMPLATES.seller]);
 assert.equal(seller.can('aprobar'),false);
 const custom=sessionAccess({role:'operator',permissions:['resumen','stats','fichas','inventada'],custom:true});
 assert.deepEqual(custom.permissions,['resumen','stats','fin','vercostos','fichas']);
 assert.equal(custom.custom,true);
 assert.deepEqual(workspaceMenu(custom),[['home','Resumen'],['stats','Estadísticas'],['finance','Finanzas']]);
 assert.ok(Object.isFrozen(custom));
 // Una cuenta sin secciones ve el aviso y ninguna pantalla.
 assert.deepEqual(workspaceMenu(sessionAccess({role:'seller',permissions:[]})),[]);
});

test('accesos: el servidor protege acciones, guarda historial y exige al propietario con contraseña reciente',()=>{
 assert.match(accessSql,/create or replace function public\.evalia_can\(p_permission text\) returns boolean/);
 assert.match(accessSql,/and \(a\.role='owner' or p_permission=any\(coalesce\(a\.permissions,evalia_security\.role_permissions\(a\.role\)\)\)\)\);/);
 assert.match(accessSql,/create table public\.admin_access_events \(/);
 assert.match(accessSql,/before_permissions text\[\] not null,\n after_permissions text\[\] not null,/);
 // Ninguna función nueva queda abierta a anon ni a service_role.
 assert.doesNotMatch(accessSql+costSql,/grant [^;]* to (anon|public|service_role)/i);
 for(const fn of ['evalia_can\\(text\\)','get_evalia_my_access\\(\\)','list_evalia_member_access\\(\\)','set_evalia_member_access\\(uuid,text\\[\\]\\)'])
  assert.match(accessSql,new RegExp('revoke all on function public\\.'+fn+' from public,anon,service_role;\\ngrant execute on function public\\.'+fn+' to authenticated;'),fn);
 for(const fn of ['get_evalia_cost_overview\\(\\)','save_evalia_size_cost_sheet\\(text,jsonb,integer,uuid\\)','record_evalia_fabric_price\\(jsonb,uuid\\)'])
  assert.match(costSql,new RegExp('revoke all on function public\\.'+fn+' from public,anon,service_role;\\ngrant execute on function public\\.'+fn+' to authenticated;'),fn);
 const set=accessSql.slice(accessSql.indexOf('create or replace function public.set_evalia_member_access('));
 assert.match(set,/if not public\.can_manage_evalia_accounts\(\) then/);
 assert.match(set,/'Elige al menos una sección o suspende la cuenta'/);
 // La interfaz pide contraseña y código otra vez antes de guardar accesos.
 const ui=read('web/app/admin-accounts.jsx');
 assert.match(ui,/withOwnerReauthentication\(getSupabase\(\),password,code,db=>setMemberAccess\(db,account\.user_id,after\)\)/);
 assert.match(read('web/lib/api.js'),/rpc\('set_evalia_member_access',\{p_target:userId,p_permissions:permissions\}\)/);
});

test('costo por docena: misma fórmula que el servidor, en centavos exactos y una sola división',()=>{
 // Ficha sintética: 6,5 m por color, 20 prendas por color, 10 colores; tela Bs 15/m; costos por prenda, docena y corte.
 const items=[{name:'Costura',amount_cents:800n,per:'prenda'},{name:'Etiquetas',amount_cents:2400n,per:'docena'},{name:'Transporte',amount_cents:9000n,per:'corte'}];
 const sheet={meterCm:650n,units:20,colors:10,items};
 assert.equal(dozenCostCents({...sheet,priceCents:1500n}),18390n);
 assert.equal(dozenCostCents({...sheet,priceCents:1957n}),20172n);// 20 172,3 → 20 172
 assert.equal(dozenCostCents({...sheet,items:[],priceCents:1500n}),5850n);// 12 × 6,5 ÷ 20 × 15
 assert.equal(dozenCostCents({...sheet,priceCents:null}),null);
 assert.equal(dozenCostCents({...sheet,units:0,priceCents:1500n}),null);
 assert.equal(dozenCostCents({...sheet,items:[{name:'x',amount_cents:1n,per:'mes'}],priceCents:1500n}),null);
 // Redondeo mitad hacia arriba, como round() de PostgreSQL: 1 m, 8 prendas, 1 color, Bs 1/m → 12×100/8 = 150 centavos;
 // con 1 centavo por corte se suman 12×1/8 = 1,5 → 151,5 → 152.
 assert.equal(dozenCostCents({meterCm:100n,units:8,colors:1,items:[],priceCents:100n}),150n);
 assert.equal(dozenCostCents({meterCm:100n,units:8,colors:1,items:[{name:'x',amount_cents:1n,per:'corte'}],priceCents:100n}),152n);// 151,5 → 152
 assert.match(costSql,/select round\(\(12\*\(p_meters\*100\)\*p_price_cents\*p_colors\n  \+1200\*p_units\*p_colors\*coalesce\(sum\(\(i->>'amount_cents'\)::numeric\) filter \(where i->>'per'='prenda'\),0\)\n  \+100\*p_units\*p_colors\*coalesce\(sum\(\(i->>'amount_cents'\)::numeric\) filter \(where i->>'per'='docena'\),0\)\n  \+1200\*coalesce\(sum\(\(i->>'amount_cents'\)::numeric\) filter \(where i->>'per'='corte'\),0\)\)\n  \/\(100::numeric\*p_units\*p_colors\)\)::bigint/);
});

test('precio de la tela: lo pagado ÷ metros útiles (etiqueta − pérdida por rollo, o lo medido)',()=>{
 // Compra sintética: 4 rollos, 200 m según etiqueta, Bs 3600, pérdida 4 m por rollo → 184 m útiles → Bs 19,57/m.
 assert.deepEqual(fabricPrice({rolls:4,labelCm:20000n,paidCents:360000n,lossCm:400n}),{usefulCm:18400n,priceCents:1957n});
 assert.deepEqual(fabricPrice({rolls:4,labelCm:20000n,paidCents:360000n,measuredCm:18000n}),{usefulCm:18000n,priceCents:2000n});
 assert.deepEqual(fabricPrice({rolls:2,labelCm:1000n,paidCents:100000n,lossCm:500n}),{usefulCm:0n,priceCents:null});
 assert.equal(fabricPrice({rolls:0,labelCm:1000n,paidCents:100n,lossCm:0n}),null);
 assert.equal(fabricPrice({rolls:1,labelCm:1000n,paidCents:0n,lossCm:0n}),null);
 assert.match(costSql,/v_useful:=coalesce\(v_measured,v_label-v_rolls\*v_loss\);/);
 assert.match(costSql,/v_price:=round\(v_paid::numeric\/v_useful\)::bigint;/);
 assert.match(costSql,/raise exception 'La pérdida no puede ser mayor que los metros comprados'/);
});

test('margen y precio sugerido para la meta',()=>{
 assert.equal(COST_TARGET_MARGIN,35);
 assert.equal(marginPercent(28000n,18390n),34.32);
 assert.equal(marginPercent(0n,100n),null);
 assert.equal(marginPercent(28000n,null),null);
 assert.equal(marginPercent(10000n,12000n),-20);
 const target=targetPriceCents(18390n);
 assert.equal(target,28293n);
 assert.ok(marginPercent(target,18390n)>=35&&marginPercent(target-1n,18390n)<35);
});

test('lectura de números y ficha desde el formulario',()=>{
 assert.equal(parseHundredths('18,5'),1850n);
 assert.equal(parseHundredths(' 18.50 '),1850n);
 assert.equal(parseHundredths('7'),700n);
 for(const bad of ['','-1','1.234','1,2,3','abc','1e3','12345678901'])assert.equal(parseHundredths(bad),null,bad);
 assert.equal(parseCount('20'),20);
 assert.equal(parseCount('0'),null);
 assert.equal(parseCount('2.5'),null);
 assert.equal(parseCount('101',1,100),null);
 assert.equal(hundredthsText(650n),'6,5');
 assert.equal(hundredthsText(625),'6,25');
 assert.equal(hundredthsText(700n),'7');
 assert.equal(metersToCm('6.50'),650n);
 assert.equal(metersToCm(7),700n);
 const bad=sheetFromDraft({meters:'0',units:'',colors:'500',models:'2',items:[{name:'',amount:'x',per:'semana'}]});
 assert.equal(bad.sheet,null);
 assert.deepEqual(Object.keys(bad.errors).sort(),['amount0','colors','meters','name0','per0','units']);
 const ok=sheetFromDraft({meters:'6,5',units:'20',colors:'10',models:'3',items:[{name:' Costura ',amount:'8',per:'prenda'}]});
 assert.deepEqual(ok.errors,{});
 assert.deepEqual(ok.sheet,{meterCm:650n,units:20,colors:10,models:3,items:[{name:'Costura',amount_cents:800n,per:'prenda'}]});
 const payload=sheetPayload(ok.sheet);
 assert.deepEqual(payload,{meters_per_color:6.5,units_per_color:20,colors:10,models_in_cut:3,items:[{name:'Costura',amount_cents:800,per:'prenda'}]});
 assert.deepEqual(draftFromSheet(payload),{meters:'6,5',units:'20',colors:'10',models:'3',items:[{name:'Costura',amount:'8',per:'prenda'}]});
});

test('tallas del catálogo: solo modelos activos, precio más común y orden de tallas',()=>{
 const models=[
  {size_label:'XL',price_dozen_bs:'300.00',is_active:true},{size_label:'M',price_dozen_bs:'280.00',is_active:true},
  {size_label:'M',price_dozen_bs:'280.00',is_active:true},{size_label:'M',price_dozen_bs:'300.00',is_active:true},
  {size_label:'2XL',price_dozen_bs:'320.00',is_active:false},{size_label:' ',price_dozen_bs:'1.00',is_active:true}];
 assert.deepEqual(sizeCatalog(models),[
  {size:'M',count:3,price:'280.00',others:[{price:'300.00',count:1}]},
  {size:'XL',count:1,price:'300.00',others:[]}]);
 assert.deepEqual(sizeCatalog(null),[]);
});

test('Finanzas: una ficha por talla con versión, historial y sin cambios perdidos',()=>{
 assert.match(costSql,/create table public\.finance_size_cost_sheets \(/);
 assert.match(costSql,/raise exception 'Registra primero el precio de la tela'/);
 assert.match(costSql,/using errcode='40001'/);
 const ui=read('web/app/finance-panel.jsx');
 assert.match(ui,/saveSizeCostSheet\(\{size:row\.size,sheet:sheetPayload\(sheet\),expectedVersion:row\.sheet\?\.version\?\?0,requestId:requestId\.current\}\)/);
 assert.match(ui,/'40001'/);
 // Sin «Editar fichas» la ficha se ve pero no se guarda.
 assert.match(ui,/can_edit/);
 // Corte y socios reemplaza las pestañas deshabilitadas de Caja y Reparto: cada pestaña según su acceso.
 assert.doesNotMatch(ui,/Caja <small>|Reparto a socios <small>/);
 for(const label of ['Costos por talla','Precio de la tela','Cortes','Movimientos','Mes y socios'])assert.ok(ui.includes("'"+label+"'"),label);
 assert.match(ui,/id==='expenses'\?can\('gastos'\):id==='month'\?owner:can\('vercostos'\)/);
 // El costo por modelo se calcula en el servidor desde la talla; ya no se escribe en Cargar llegada.
 assert.match(costSql,/create or replace function evalia_security\.sync_size_model_costs\(p_size text, p_actor uuid\) returns integer/);
 assert.doesNotMatch(read('web/app/stock-tools.jsx'),/setModelCosts|loadModelCosts/);
 assert.match(read('web/app/layout.jsx'),/import '\.\/finanzas\.css';/);
});
