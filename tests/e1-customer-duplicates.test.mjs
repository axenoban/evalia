import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizedWhatsApp,matchingCustomers} from '../web/lib/customer-duplicates.js';
import {workspaceSource,componentSource} from './workspace-source.mjs';
test('normaliza formato y prefijo boliviano sin truncar otros números',()=>{
 for(const n of ['70000109','+591 7000-0109','00591 70000109'])assert.equal(normalizedWhatsApp(n),'70000109');
 assert.equal(normalizedWhatsApp('+55 70000109'),'5570000109');
 assert.equal(normalizedWhatsApp('5911234567'),'5911234567');
});
test('no confunde ficha propia ni teléfonos sin dígitos',()=>{
 const clients=[{id:'a',whatsapp:'70000109'},{id:'b',whatsapp:'+59170000109'},{id:'c',whatsapp:'x'}];
 assert.deepEqual(matchingCustomers(clients,'0059170000109','a').map(c=>c.id),['b']);
 assert.deepEqual(matchingCustomers(clients,'x'),[]);
});
test('alta conserva request en reintento y exige confirmación de coincidencia',()=>{
 const page=workspaceSource();
 const form=componentSource('ClientForm');
 assert.match(form,/if\(!requestId\.current\)requestId\.current=uuid\(\)/);
 assert.match(form,/confirmDuplicate:duplicateConfirmed/);
 assert.match(form,/ok\?\.state==='duplicate'/);
 assert.match(form,/if\(ok===true\)/);
});
test('edición de foto no elimina carga con resultado incierto',()=>{
 const page=workspaceSource();
 const edit=page.slice(page.indexOf('async function saveModelEdit('),page.indexOf('async function archiveProduct('));
 assert.match(edit,/uploadPhoto\(params\.photo,params\.requestId\)/);
 assert.doesNotMatch(edit,/removePhoto/);
 const commit=edit.indexOf('await editProduct('),cleanup=edit.indexOf('await cleanupReplacedPhoto(params.model.image_path)');
 assert.ok(commit>=0&&cleanup>commit,'only clean previous photo after confirmed update');
 assert.match(edit,/imagePath!==params.model.image_path/);
});
