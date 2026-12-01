import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CLIENT_MARKER_COOKIE} from '../web/lib/client-order.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('catálogo público en la CDN: se regenera cada 60 s y no depende de cookies',()=>{
 const page=read('web/app/catalogo/page.jsx');
 assert.match(page,/export const revalidate=60;/);
 assert.doesNotMatch(page,/force-dynamic|customerFromCookie|cookies\(/);
 // Un error al regenerar no se cachea como «no disponible»: se conserva la última versión buena.
 assert.match(page,/if\(process\.env\.NEXT_PHASE!=='phase-production-build'\)throw e;/);
 assert.match(page,/<CatalogCta whatsapp=\{storeWhatsApp\(\)\}\/>/);
});
test('botón personal resuelto en el navegador con un indicador sin datos y una ruta sin caché',()=>{
 assert.equal(CLIENT_MARKER_COOKIE,'evalia_cliente');
 const cta=read('web/app/catalogo/catalog-cta.jsx');
 assert.match(cta,/^'use client';/);
 assert.match(cta,/document\.cookie\.split\('; '\)\.includes\(CLIENT_MARKER_COOKIE\+'=1'\)/);
 assert.match(cta,/fetch\('\/api\/cliente-estado',\{cache:'no-store',credentials:'same-origin'\}\)/);
 const api=read('web/app/api/cliente-estado/route.js');
 assert.match(api,/'Cache-Control':'private, no-store'/);
 assert.match(api,/reply\(\{active:Boolean\(await customerFromCookie\(\)\)\}\)/);
 assert.doesNotMatch(api,/session\.customer|name|whatsapp/,'no devuelve datos del cliente');
 const link=read('web/app/c/[token]/route.js');
 assert.match(link,/cookies\.set\(CLIENT_MARKER_COOKIE,'1',\{\.\.\.orderCookieOptions\(process\.env\.NODE_ENV==='production'\),httpOnly:false,maxAge:CLIENT_COOKIE_MAX_AGE\}\)/);
 assert.match(read('web/app/api/cliente-salir/route.js'),/cookies\.delete\(CLIENT_MARKER_COOKIE\)/);
});
