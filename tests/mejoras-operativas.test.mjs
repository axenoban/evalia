import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isRecentModel,isRestockedModel,recentLabel,prioritizeModels,hasAvailableStock,RECENT_MS} from '../web/lib/dashboard-presentation.js';
import {sizeGroup,preparationGroups,isGroupPrepared} from '../web/lib/order-preparation.js';
import {composeModelName,splitModelName,stripSizeSuffix,baseNameOptions,usedDetails,matchingModels} from '../web/lib/product-data.js';
import {newClientSeed} from '../web/lib/booking-review.js';
import {alertItems} from '../web/lib/customer-insights.js';
import {workspaceSource} from './workspace-source.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const now=Date.parse('2026-12-13T20:00:00Z');

test('un modelo antiguo con stock nuevo vuelve a ser nuevo durante 3 días',()=>{
 assert.equal(RECENT_MS,3*24*60*60*1000);
 const old={id:'a',is_active:true,created_at:'2026-11-01T00:00:00Z'};
 assert.equal(isRecentModel(old,now),false);
 assert.equal(isRecentModel(old,now,{restocked_at:'2026-12-12T10:00:00Z'}),true);
 assert.equal(isRecentModel(old,now,{restocked_at:'2026-12-09T10:00:00Z'}),false,'más de 3 días deja de ser nuevo');
 assert.equal(recentLabel(old,now,{restocked_at:'2026-12-12T10:00:00Z'}),'Stock nuevo');
 const fresh={id:'b',is_active:true,created_at:'2026-12-13T10:00:00Z'};
 // El stock inicial al registrar no es «reposición».
 assert.equal(isRestockedModel(fresh,now,{restocked_at:'2026-12-13T10:00:01Z'}),false);
 assert.equal(recentLabel(fresh,now,{restocked_at:'2026-12-13T10:00:01Z'}),'Nuevo');
 assert.equal(recentLabel(old,now,null),'');
});

test('los modelos con stock nuevo se ordenan primero',()=>{
 const models=[{id:'viejo',is_active:true,created_at:'2026-10-01T00:00:00Z'},{id:'repuesto',is_active:true,created_at:'2026-09-01T00:00:00Z'},
  {id:'nuevo',is_active:true,created_at:'2026-12-12T00:00:00Z'},{id:'inactivo',is_active:false,created_at:'2026-12-13T00:00:00Z'}];
 const stock={repuesto:{restocked_at:'2026-12-13T18:00:00Z'}};
 assert.deepEqual(prioritizeModels(models,now,stock).map(m=>m.id),['repuesto','nuevo','viejo']);
});

test('el resumen oculta los agotados',()=>{
 const m={is_active:true};
 assert.equal(hasAvailableStock(m,{available:12}),true);
 assert.equal(hasAvailableStock(m,{available:0}),false);
 assert.equal(hasAvailableStock(m,undefined),false);
 assert.equal(hasAvailableStock({is_active:false},{available:5}),false);
 const page=workspaceSource();
 // «Stock ahora» (15-12-2026) arma sus filas solo con modelos que tienen prendas libres.
 assert.match(readFileSync(new URL('../web/lib/stock-now.js',import.meta.url),'utf8'),/if\(!hasAvailableStock\(model,stock\)\)continue;/);
 assert.match(page,/Todos los modelos están agotados/);
});

test('grupos de preparación: M por un lado, XL y 2XL juntos',()=>{
 assert.equal(sizeGroup('m'),'M');assert.equal(sizeGroup(' 2xl '),'XL');assert.equal(sizeGroup('XXL'),'XL');assert.equal(sizeGroup('L'),'L');assert.equal(sizeGroup(''),'SIN TALLA');
 const order={lines:[{size_label_snapshot:'2XL'},{size_label_snapshot:'M'},{size_label_snapshot:'XL'},{size_label_snapshot:'M'}]};
 assert.deepEqual(preparationGroups(order),[{group:'M',label:'M'},{group:'XL',label:'XL · 2XL'}]);
 assert.equal(isGroupPrepared({...order,prepared_groups:{M:{at:'x'}}},'M'),true);
 assert.equal(isGroupPrepared({...order,prepared_groups:{M:{at:'x'}}},'XL'),false);
 // Pedidos anteriores a la migración: el estado completo sigue valiendo.
 assert.equal(isGroupPrepared({prepared_at:'2026-12-01',prepared_groups:{}},'XL'),true);
 assert.equal(isGroupPrepared({prepared_at:null,prepared_groups:{}},'M'),false);
});

test('grupos de tallas iguales en SQL y en la interfaz',()=>{
 const sql=read('supabase/migrations/20261213120000_stock_nuevo_preparacion_tallas.sql');
 assert.match(sql,/in \('XL','2XL','XXL'\) then 'XL'/);
 assert.match(sql,/if not public\.is_evalia_staff\(\) then raise exception/);
 assert.match(sql,/now\(\)-interval '24 hours'/);
 assert.match(sql,/operation in \('add','set_available','set_total'\) and e\.delta_units>0/);
});

test('nombre del modelo: base + detalle, sin talla dentro del nombre',()=>{
 assert.equal(composeModelName('Clásico','moño dorado'),'Clásico · moño dorado');
 assert.equal(composeModelName('clasico lineas m',''),'clasico lineas');
 assert.equal(composeModelName('Manga','2XL'),'Manga','un detalle que solo es la talla se omite');
 assert.equal(composeModelName('',''),'');
 assert.equal(stripSizeSuffix('M'),'M','no deja un nombre vacío');
 assert.deepEqual(splitModelName('Clásico · moño dorado'),{base:'Clásico',detail:'moño dorado'});
 assert.deepEqual(splitModelName('Clasico moño'),{base:'Clasico moño',detail:''});
 const models=[{id:1,name:'Clasico moño',size_label:'M',is_active:true},{id:2,name:'clasico lineas m',size_label:'M',is_active:true},
  {id:3,name:'Clásico · brillo',size_label:'M',is_active:true},{id:4,name:'Manga princesa',size_label:'XL',is_active:true},{id:5,name:'Viejo',size_label:'M',is_active:false}];
 assert.deepEqual(baseNameOptions(models),['Clásico','Manga']);
 assert.deepEqual(usedDetails(models,'clasico','m'),['brillo']);
 assert.deepEqual(matchingModels(models,'CLASICO · Brillo','M').map(m=>m.id),[3],'duplicado sin distinguir tildes ni mayúsculas');
 const page=workspaceSource();
 assert.match(page,/const name=model&&!nameTouched\?original\.name:composeModelName\(base,detail\);/);
 assert.match(page,/Detalle que lo distingue \(opcional\)/);
});

test('cliente nuevo visible primero y con lo escrito en el buscador',()=>{
 assert.deepEqual(newClientSeed('Doña Rosa'),{name:'Doña Rosa',phone:''});
 assert.deepEqual(newClientSeed('+591 7123 4567'),{name:'',phone:'+591 7123 4567'});
 assert.deepEqual(newClientSeed('  '),{name:'',phone:''});
 const page=workspaceSource();
 const main=page.indexOf('ev-new-client-main'),search=page.indexOf('id="ev-client-search"');
 assert.ok(main>0&&main<search,'el botón «Cliente nuevo» va antes del buscador');
 assert.match(page,/Registrar «\{customerSearch\.trim\(\)\.slice\(0,40\)\}» como cliente nuevo/);
});

test('avisos de agotados: desde el 15-12-2026 no ocupan el Resumen (se ven en Productos)',()=>{
 const items=alertItems({out_of_stock:1,out_of_stock_models:[{model_id:'m1',name:'Clásico',size:'M'}],low_stock:[{model_id:'m2',name:'Blusa',available:6}]},{canManage:true});
 assert.equal(items.some(i=>i.key==='out'||i.key==='low'),false);
});
