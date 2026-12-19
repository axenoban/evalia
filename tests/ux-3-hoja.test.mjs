// UX-3 (19-12-2026): hoja reutilizable (U6), «Agregar modelo» en hoja y Editar pedido compacto (U1, U2),
// «Ajustar stock» en hoja (U3) y pies fijos (U4, U5). Solo presentación: mismas operaciones y confirmaciones.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {componentSource} from './workspace-source.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const sheet=read('web/app/sheet-dialog.jsx');
const controls=read('web/app/record-list-controls.jsx');
const css={orders:read('web/app/orders.css'),ux3:read('web/app/ux-3.css'),stock:read('web/app/operacion-diaria.css')};
const editor=componentSource('OrderEditPanel'),addSheet=componentSource('AddModelSheet');
const stockEditor=componentSource('StockEditor'),catalog=componentSource('Catalog'),form=componentSource('ModelForm');
const arrival=componentSource('StockArrival'),count=componentSource('StockCount');

test('U6: hoja reutilizable con cierre seguro y la misma forma que los filtros',()=>{
 assert.match(sheet,/export function SheetDialog\(/);
 assert.match(sheet,/className=\{'ev-filter-sheet ev-sheet'/);
 // Escape no cierra sin más: pasa por la misma comprobación de cambios sin guardar.
 assert.match(sheet,/onCancel=\{e=>\{e\.preventDefault\(\);requestClose\(\);\}\}/);
 assert.match(sheet,/onClick=\{e=>\{if\(e\.target===e\.currentTarget\)requestClose\(\);\}\}/);
 assert.match(sheet,/if\(state\.dirty\)\{[\s\S]*?await ask\(\{severity:'warning',title:'Descartar cambios'/);
 assert.match(sheet,/if\(!answer\)\{reopen\(\);return;\}/);
 // Un aviso de cierre que llega con la hoja ya reabierta no la cierra (doble montaje de desarrollo).
 assert.match(sheet,/onClose=\{\(\)=>\{if\(current\.current\.open&&!dialog\.current\?\.open\)requestClose\(\);\}\}/);
 // Desmontada abierta (al guardar): se cierra antes de quitarla para devolver el foco.
 assert.match(sheet,/useLayoutEffect\(\(\)=>\{const node=dialog\.current;return \(\)=>\{if\(node\?\.open\)node\.close\?\.\(\);\};\},\[\]\);/);
 assert.match(controls,/<SheetDialog id=\{id\} open=\{open\}/);
 assert.doesNotMatch(controls,/<dialog /);
});

test('U1: «Agregar modelo» en hoja, con los mismos modelos y el mismo orden que antes',()=>{
 assert.match(editor,/<button type="button" className="ev-order-edit-add-open" aria-haspopup="dialog" aria-expanded=\{adding\}/);
 assert.match(editor,/<AddModelSheet open=\{adding\} onClose=\{closeAdd\}/);
 // Solo modelos con el mínimo libre; los agregados en esta apertura siguen en la hoja marcados «✓ Agregado».
 assert.match(editor,/\.filter\(m=>!Object\.hasOwn\(portions,m\.id\)\|\|added\.includes\(m\.id\)\)/);
 assert.match(editor,/\.filter\(\(\{model:m,count\}\)=>canAddModelToOrder\(data\.stock\[m\.id\],count\)\)/);
 assert.match(addSheet,/<SheetDialog open=\{open\} onClose=\{onClose\} title="Agregar modelo"/);
 assert.match(addSheet,/'★ Nuevos \('\+newCount\+'\)'/);
 assert.match(addSheet,/onClick=\{\(\)=>isAdded\?onRemove\(m\.id\):onAdd\(m,colors\)\}/);
 assert.match(addSheet,/\{isAdded\?'✓ Agregado':'＋ Agregar'\}/);
 assert.match(addSheet,/'Listo · '\+count\+\(count===1\?' agregado':' agregados'\)/);
 // Al cerrar, el último modelo agregado queda desplegado para ajustar docenas o colores.
 assert.match(editor,/if\(last\)\{setExpanded\(last\);setScrollTarget\(last\);\}/);
 // La lista ya no tiene desplazamiento propio.
 assert.match(css.orders,/\.ev-order-edit-add-list\{display:grid;grid-template-columns:minmax\(0,1fr\);gap:8px;margin:4px 0 8px\}/);
 assert.doesNotMatch(css.orders,/max-height:240px/);
});

test('U2: modelos del pedido plegados y pie fijo con total, Cancelar y Guardar',()=>{
 assert.match(editor,/collapsed=\{expanded!==m\.id&&valid\.has\(m\.id\)\} onToggle=\{valid\.has\(m\.id\)\?\(\)=>setExpanded\(v=>v===m\.id\?null:m\.id\):undefined\}/);
 assert.match(editor,/reviewBooking\(models,portions,effectiveStock,data\.colors\)\.rows\.filter\(r=>r\.valid\)/);
 // El guardado no cambia: misma validación, confirmación y operación.
 assert.match(editor,/checkedPortions\(models,portions,effectiveStock,data\.colors\)/);
 assert.match(editor,/expectedRevision:order\.revision/);
 assert.ok(editor.indexOf('<div className="ev-order-edit-footer">')>editor.indexOf('<AddModelSheet'),'el pie va al final del panel');
 assert.match(css.orders,/\.ev-order-edit-footer\{[^}]*position:sticky;bottom:var\(--ev-bottom-nav,0px\)/);
 // overflow:clip en la tarjeta del pedido: recorta igual que hidden pero no anula el pie fijo.
 assert.match(css.orders,/\.ev-order-accordion\{padding:0;overflow:hidden;overflow:clip;/);
 assert.match(css.orders,/\.ev-order-edit-footer \.button\{min-height:44px/);
});

test('U3: «Ajustar stock» en hoja, sin estirar la tarjeta y con aviso de cambios sin guardar',()=>{
 assert.match(stockEditor,/<SheetDialog open onClose=\{onClose\} onSubmit=\{submit\} dirty=\{dirty\} busy=\{busy\}/);
 // 19-12-2026: quien solo cuenta stock abre la hoja en «Registrar disponibles».
 assert.match(stockEditor,/const dirty=operation!==initial\|\|amount!=='1'\|\|unit!=='dozens';/);
 assert.match(stockEditor,/if\(ok\)\{requestId\.current=null;onClose\(\);\}/);
 assert.match(stockEditor,/operation==='correct_published'&&!await ask\(/);
 assert.match(stockEditor,/stockProjection\(stock,operation,amount,unit\)/);
 assert.match(stockEditor,/<input type="radio" name=\{'stock-operation-'\+model\.id\}/);
 assert.match(catalog,/aria-haspopup="dialog" aria-expanded=\{opened&&section==='stock'\} disabled=\{busy\} onClick=\{\(\)=>toggle\(m\.id,'stock'\)\}>\{canEdit\?'▥ Ajustar stock':'▥ Registrar disponibles'\}<\/button>/);
 assert.match(catalog,/<StockEditor model=\{m\} stock=\{stock\} onSave=\{onAdjust\} onClose=\{close\} busy=\{busy\} countOnly=\{!canEdit\}\/>/);
 assert.doesNotMatch(catalog,/'Cerrar ajuste'/);
});

test('U4 y U5: listas sin desplazamiento propio y pie fijo encima de la barra inferior',()=>{
 assert.match(css.stock,/\.ev-stock-rows\{display:grid;gap:6px\}/);
 assert.doesNotMatch(css.stock,/max-height:min\(60vh,640px\)/);
 for(const source of [arrival,count])assert.match(source,/<div className="ev-sticky-actions"/);
 assert.match(arrival,/severity:'warning',title:'Guardar llegada'/);
 assert.match(count,/severity:'warning',title:'Guardar conteo'/);
 assert.match(form,/<div className="ev-sticky-actions ev-model-form-actions">/);
 assert.match(css.ux3,/:root\{--ev-bottom-nav:0px\}/);
 assert.match(css.ux3,/@media\(max-width:1000px\)\{:root\{--ev-bottom-nav:calc\(56px \+ max\(8px,env\(safe-area-inset-bottom\)\)\)\}\}/);
 assert.match(css.ux3,/\.ev-sticky-actions\{position:sticky;bottom:calc\(var\(--ev-bottom-nav\) \+ 8px\)/);
 assert.match(css.ux3,/\.ev-stock-tool\.surface\{overflow:visible\}/);
 const layout=read('web/app/layout.jsx');
 assert.ok(layout.indexOf("import './ux-3.css'")>layout.indexOf("import './ux-refresh.css'"));
});
