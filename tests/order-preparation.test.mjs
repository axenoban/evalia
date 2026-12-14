import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workspaceSource} from './workspace-source.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('preparación rápida por talla sin abrir acordeón y solo para pedidos activos',()=>{
 const page=workspaceSource();
 // 13-12-2026: un botón por grupo de tallas (M y XL/2XL los preparan personas distintas).
 assert.match(page,/o.status==='active'&&!o.archived_at&&prepGroups.length\?<span className="ev-preparation-groups"/);
 assert.match(page,/className="ev-preparation-toggle" data-prepared=\{done\}/);
 assert.match(page,/e.preventDefault\(\);e.stopPropagation\(\);onPreparation\(o,group,label\)/);
 assert.match(page,/setOrderGroupPrepared\(\{orderId:o.id,group,prepared:!done,expectedVersion:o.preparation_version\}\)/);
 assert.match(page,/Marcar preparado/);assert.match(page,/Deshacer/);
});
test('lectura y escritura persistentes con RPC versionada y colores separados',()=>{
 const api=read('web/lib/api.js');const css=read('web/app/orders.css');
 const pageApi=read('web/lib/order-page.js');
 const columns=pageApi.match(/ORDER_COLUMNS='([^']+)'/)?.[1].split(',')??[];
 for(const column of ['archive_reason','prepared_at','prepared_groups','preparation_version','revision'])assert.ok(columns.includes(column));
 assert.match(pageApi,/db\.from\('orders'\)\.select\(ORDER_COLUMNS,\{count:'exact'\}\)/);
 assert.match(pageApi,/archived\?q\.not\('archived_at','is',null\):q\.is\('archived_at',null\)/);
 assert.match(api,/rpc\('set_evalia_order_group_prepared'/);
 assert.match(css,/data-prepared="true"/);
 assert.match(css,/min-height:44px/);
 assert.match(css,/data-order-status="completed"/);
});
