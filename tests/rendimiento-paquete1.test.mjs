import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {photoLoading,EAGER_PHOTOS,PRIORITY_PHOTOS} from '../web/lib/image-priority.js';
import {clientOrderError} from '../web/lib/client-order.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('fotos: las visibles al abrir cargan de inmediato y las dos primeras con prioridad (LCP)',()=>{
 assert.equal(EAGER_PHOTOS,4);assert.equal(PRIORITY_PHOTOS,2);
 assert.deepEqual(photoLoading(0),{loading:'eager',fetchPriority:'high',decoding:'async'});
 assert.deepEqual(photoLoading(1),{loading:'eager',fetchPriority:'high',decoding:'async'});
 assert.deepEqual(photoLoading(3),{loading:'eager',fetchPriority:'auto',decoding:'async'});
 assert.deepEqual(photoLoading(4),{loading:'lazy',fetchPriority:'low',decoding:'async'});
 for(const f of ['web/app/catalogo/catalog-grid.jsx','web/app/cliente/ClientOrderForm.jsx']){
  const src=read(f);
  assert.match(src,/width=\{480\} height=\{480\} \{\.\.\.photoLoading\(i\)\}/,f);
  assert.doesNotMatch(src,/loading="lazy"/,f+': la primera foto nunca debe esperar');
 }
});
test('fuentes propias con next/font, sin la cadena de peticiones a Google',()=>{
 const layout=read('web/app/layout.jsx');
 assert.match(layout,/import \{DM_Sans,Manrope\} from 'next\/font\/google';/);
 assert.match(layout,/variable:'--font-dm-sans'/);assert.match(layout,/variable:'--font-manrope'/);
 assert.match(layout,/className=\{dmSans\.variable\+' '\+manrope\.variable\}/);
 const css=f=>readdirSync(new URL('../web/app/'+f,import.meta.url)).filter(n=>n.endsWith('.css')).map(n=>read('web/app/'+f+n)).join('\n');
 const all=css('')+css('catalogo/');
 assert.doesNotMatch(all,/fonts\.googleapis|@import url/);
 assert.doesNotMatch(all,/'DM Sans'|font-family:Manrope/);
 assert.match(all,/var\(--font-manrope\)/);
});
test('servidor: espera máxima de 8 s y falla temporal distinta de enlace inválido',()=>{
 const server=read('web/lib/server-private.js');
 assert.match(server,/export const DB_TIMEOUT_MS=8000;/);
 assert.match(server,/AbortSignal\.timeout\(DB_TIMEOUT_MS\)/);
 assert.match(server,/global:\{fetch:timedFetch\}/);
 assert.match(server,/if\(isTransient\(error\)\)throw new ServiceUnavailable\(\);\s*if\(error\|\|!data\?\.customer\)return null;/);
 assert.match(read('web/app/c/[token]/route.js'),/e instanceof ServiceUnavailable\)return new Response\('EVALIA no responde en este momento/);
 assert.match(read('web/app/cliente/page.jsx'),/Tu enlace sigue activo/);
 const route=read('web/app/api/cliente-pedido/route.js');
 assert.match(route,/if\(isTransient\(error\)\)return reply\(\{error:clientOrderError\('timeout'\),code:'timeout'\},504\);/);
 assert.match(clientOrderError('timeout'),/no se duplicará/);
});
test('medición reproducible versionada en el repositorio',()=>{
 const script=read('scripts/medir-rendimiento.cjs');
 assert.match(script,/setCPUThrottlingRate',\{rate:4\}/);
 assert.match(script,/downloadThroughput:1\.6\*1024\*1024\/8/);
 assert.match(read('docs/71_RENDIMIENTO.md'),/Línea base/);
});
