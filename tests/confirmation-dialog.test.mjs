import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createConfirmationGate} from '../web/lib/confirmation-gate.js';
import {workspaceSource} from './workspace-source.mjs';
test('one pending confirmation; cancel and duplicate requests fail closed',async()=>{
 const states=[],gate=createConfirmationGate(v=>states.push(v)),config={title:'Edit'};
 const first=gate.request(config);
 assert.equal(await gate.request({title:'Duplicate'}),null);
 assert.equal(gate.cancel(),true);
 assert.equal(await first,null);
 assert.equal(gate.confirm(),false);
 assert.deepEqual(states,[config,null]);
});
test('required archive reason validates length and whitespace; confirm resolves once',async()=>{
 const gate=createConfirmationGate(()=>{}),pending=gate.request({reasonRequired:true});
 assert.equal(gate.confirm('  '),false);
 assert.equal(gate.confirm('x'.repeat(301)),false);
 assert.equal(gate.confirm('  Error de registro  '),true);
 assert.deepEqual(await pending,{confirmed:true,reason:'Error de registro'});
 assert.equal(gate.confirm('again'),false);
});
test('normal confirmation resolves explicitly and can be reused after cancellation',async()=>{
 const gate=createConfirmationGate(()=>{});
 let p=gate.request({title:'One'});gate.cancel();assert.equal(await p,null);
 p=gate.request({title:'Two'});assert.equal(gate.confirm(),true);assert.deepEqual(await p,{confirmed:true,reason:''});
});
test('all existing native operational prompts use severity-aware confirmation; security controls retained',()=>{
 const page=workspaceSource();
 const dialog=readFileSync(new URL('../web/app/confirmation-dialog.jsx',import.meta.url),'utf8');
 const css=readFileSync(new URL('../web/app/confirmation-dialog.css',import.meta.url),'utf8');
 assert.doesNotMatch(page,/\bwindow\.(?:confirm|alert|prompt)\(/);
 assert.equal((page.match(/await ask\(/g)||[]).length,17);
 // UX-2 (17-12-2026): desactivar el enlace privado para poder editar se confirma como advertencia.
 assert.match(page,/severity:'warning',title:'Desactivar enlace privado'/);
 // 15-12-2026: cargar llegada y conteo de feria se confirman con sus totales antes de guardar.
 assert.match(page,/severity:'warning',title:'Guardar llegada'/);
 assert.match(page,/severity:'warning',title:'Guardar conteo'/);
 // 14-12-2026: archivar completados en un paso (advertencia, motivo obligatorio con texto sugerido).
 assert.match(page,/severity:'warning',title:'Archivar pedidos completados'/);
 // Stock: corregir un error de carga (no es venta) se confirma aparte.
 assert.match(page,/severity:'warning',title:'Corregir error de carga'/);
 // R2: reemplazar (advertencia) y revocar (crítica) el enlace personal del cliente.
 assert.match(page,/severity:'warning',title:'Reemplazar enlace del cliente'/);
 assert.match(page,/severity:'critical',title:'Revocar enlace del cliente'/);
 assert.match(page,/title:approve\?'Aprobar pago':'Rechazar pago'/);
 assert.match(page,/severity:'critical',title:'Inhabilitar producto'/);
 assert.match(page,/severity:'warning',title:'Posible producto duplicado'/);
 assert.match(page,/severity:'normal',title:'Confirmar compra'/);
 for(const title of ['Confirmar pedido','Vaciar productos','Reemplazar borrador'])assert.ok(page.includes("title:'"+title+"'"));
 assert.match(page,/severity:'critical',title:action==='pay'/);
 assert.match(page,/severity:'warning',title:'Guardar cambios del pedido'/);
 assert.match(page,/reasonRequired:true/);
 assert.match(page,/if\(decision\?\.confirmed&&decision.reason\)await onArchiveOrder/);
 assert.match(page,/const clearAccess=useCallback\(\(\)=>\{\s*cancelConfirmation\(\)/);
 // Escrituras y actualización manual (modo bloqueante) cierran confirmaciones; el segundo plano nunca.
 assert.match(page,/const refresh=useCallback\(async\(\{background=false,light=false\}=\{\}\)=>\{\s*if\(!background\)cancelConfirmation\(\)/);
 assert.match(page,/if\(!background\)\{cancelConfirmation\(\);setData\(null\);\}/);
 assert.match(page,/const \{cancel:cancelConfirmation,isOpen:confirmationOpen\}=useConfirmation\(\)/);
 assert.match(dialog,/node.showModal\(\);cancelButton.current\?\.focus\(\)/);
 assert.match(dialog,/onCancel=\{e=>\{e.preventDefault\(\);onCancel\(\);\}\}/);
 assert.match(dialog,/previous\?\.isConnected/);
 assert.match(dialog,/role=\{severity==='critical'\?'alertdialog':'dialog'\}/);
 assert.match(dialog,/disabled=\{!valid\}/);
 assert.match(css,/\.ev-confirm-warning/);assert.match(css,/\.ev-confirm-critical/);assert.match(css,/::backdrop/);
});
