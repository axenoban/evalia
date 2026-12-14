import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fitWithin,thumbPathFor,PHOTO_MAX,THUMB_MAX} from '../web/lib/photo-optimize.js';
import {loadModelPhotos} from '../web/lib/product-data.js';
import {assembleWorkspace} from '../web/lib/workspace-assembly.js';
import {workspaceSource} from './workspace-source.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('tamaños: la foto completa ≤ 1600 px y la miniatura ≤ 600 px, sin agrandar fotos pequeñas',()=>{
 assert.equal(PHOTO_MAX,1600);assert.equal(THUMB_MAX,600);
 assert.deepEqual(fitWithin(4000,3000,1600),{width:1600,height:1200});
 assert.deepEqual(fitWithin(3000,4000,600),{width:450,height:600});
 assert.deepEqual(fitWithin(800,600,1600),{width:800,height:600});
 assert.equal(fitWithin(0,600,600),null);
});
test('la miniatura se deriva por convención de la ruta de la foto (sin columnas nuevas)',()=>{
 assert.equal(thumbPathFor('models/abc-123.jpg'),'thumbs/abc-123.webp');
 assert.equal(thumbPathFor('models/x_y.png'),'thumbs/x_y.webp');
 for(const bad of ['thumbs/a.webp','models/../a.jpg','models/a.gif',null,''])assert.equal(thumbPathFor(bad),null);
});
test('sin miniatura se usa la foto completa; la vista ampliada usa siempre la completa',async()=>{
 const db={storage:{from:()=>({createSignedUrls:async paths=>({data:paths.map(path=>path==='thumbs/b.webp'?{path,error:'Object not found',signedUrl:null}:{path,signedUrl:'u:'+path})})})}};
 const photos=await loadModelPhotos(db,[{id:'a',is_active:true,image_path:'models/a.jpg'},{id:'b',is_active:true,image_path:'models/b.jpg'}]);
 assert.deepEqual(photos[1],['b','u:models/b.jpg','u:models/b.jpg',null]);
 const w=assembleWorkspace({models:[{id:'a'},{id:'b'}],modelColors:[],colors:[],customers:[],reservations:[],reservationLines:[],reservationColors:[],orders:[],orderLines:[],orderColors:[],revisions:[],payments:[],paymentReviews:[],deliveries:[],deliveryLines:[],links:[],qrSettings:null,stocks:[],images:photos,financeEntries:[],deliveryEntries:[]});
 assert.deepEqual([w.models[0].imageUrl,w.models[0].fullImageUrl,w.models[0].thumbUrl],['u:thumbs/a.webp','u:models/a.jpg','u:thumbs/a.webp']);
 assert.deepEqual([w.models[1].imageUrl,w.models[1].thumbUrl],['u:models/b.jpg',null]);
 const page=workspaceSource();
 assert.match(page,/<img src=\{photo\.fullImageUrl\?\?photo\.imageUrl\}/);
 assert.match(page,/src=\{preview\|\|model\.fullImageUrl\|\|model\.imageUrl\}/);
});
test('subida optimizada, miniatura no bloqueante, limpieza y botón para fotos anteriores',()=>{
 const api=read('web/lib/api.js');
 assert.ok(api.indexOf('file=await optimizePhoto(file);')<api.indexOf("crypto.subtle.digest('SHA-256',bytes)"),'se sube y se firma la versión optimizada');
 assert.match(api,/try\{await uploadThumbnail\(storage,path,await makeThumbnail\(file\)\);\}catch\{\}/);
 assert.match(api,/remove\(\[thumbPathFor\(path\)\]\)\.catch\(\(\)=>null\);\s*unwrap\(await db\.storage\.from\('evalia-models'\)\.remove\(\[path\]\)/);
 assert.match(api,/upload\(thumb,blob,\{contentType:'image\/webp',upsert:false\}\)/);
 assert.match(read('web/lib/server-private.js'),/imageUrl:image_path\?urls\.get\(thumbPathFor\(image_path\)\)\?\?urls\.get\(image_path\)\?\?null:null/);
 const page=workspaceSource();
 assert.match(page,/Optimizar fotos para clientes/);
 assert.match(page,/m\.is_active&&m\.image_path&&m\.fullImageUrl&&!m\.thumbUrl/);
});

test('paquete 4: inicio visible desde el HTML, módulos del propietario diferidos y estado de pedidos por lote',()=>{
 const page=workspaceSource();
 assert.match(page,/if\(!ready\)return <><main className="loading ev-boot-checking">Verificando acceso administrativo…<\/main>/);
 assert.match(page,/<Login booting onLogin=\{\(\)=>\{\}\} onRetryLogout=\{\(\)=>\{\}\} logoutPending=\{false\} busy error=""\/>/);
 assert.match(page,/readOnly=\{booting\}/);
 assert.match(page,/const OwnerStats=dynamic\(\(\)=>import\('\.\/owner-stats\.jsx'\)/);
 assert.match(page,/const AdminAccounts=dynamic\(\(\)=>import\('\.\/admin-accounts\.jsx'\)/);
 const layout=read('web/app/layout.jsx');
 assert.match(layout,/\/\^sb-\.\+-auth-token\$\//);
 assert.match(layout,/classList\.add\('ev-has-session'\)/);
 assert.match(read('web/app/visual-symmetry.css'),/html\.ev-has-session \.ev-boot-login\{display:none\}/);
 const sql=read('supabase/migrations/20261201100000_pedidos_estado_lote.sql');
 assert.match(sql,/security invoker/);
 assert.match(sql,/public\.get_evalia_order_finance\(q\.id\),'delivery',public\.get_evalia_order_delivery\(q\.id\)/);
 assert.match(sql,/cardinality\(p_order_ids\)>100/);
 assert.doesNotMatch(sql,/to anon/);
});
