// Ordenar nombres antiguos a «Modelo base · detalle» (decisión del propietario, 14-12-2026): solo sugerencias,
// el propietario guarda cada una con la edición auditada de la ficha.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {suggestModelName,nameConflict} from '../web/lib/product-data.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const catalog=[['manga princesa collar','M'],['Manga princesa flores','M'],['Manga princesa flores m','M'],['Solera lluvia','M'],['Solera lluvia mediana','M'],
 ['solera con brillo estrellas','M'],['Solera con Broche','XL'],['Clasico','M'],['Clásico · Prueba','M'],['clasico sosten xl','XL'],['clasico sosten','M'],
 ['manga con moñitos grande.','XL'],['manga con moñitos','M'],['Espalda abierta','XL'],['boca de pez grande','XL'],['boca de pez mediano','M'],['cuello V','M'],['cuello V lluvia','M']];
const models=catalog.map(([name,size_label],i)=>({id:'m'+i,name,size_label,is_active:true}));
const suggest=name=>suggestModelName(models.find(m=>m.name===name),models)?.name??null;

test('sugiere el modelo base que comparte con otros nombres y deja el resto como detalle',()=>{
 assert.equal(suggest('manga princesa collar'),'Manga princesa · collar');
 assert.equal(suggest('boca de pez grande'),'Boca de pez · grande');
 // Palabras de enlace no terminan un modelo base: «Solera con» → «Solera».
 assert.equal(suggest('solera con brillo estrellas'),'Solera · con brillo estrellas');
 assert.equal(suggest('cuello V lluvia'),'Cuello V · lluvia');
});
test('el nombre que es inicio de otros queda como modelo base; talla, punto final y tildes se corrigen',()=>{
 assert.equal(suggest('Solera lluvia'),null);
 assert.equal(suggest('Solera lluvia mediana'),'Solera lluvia · mediana');
 assert.equal(suggest('manga con moñitos'),'Manga con moñitos');
 assert.equal(suggest('manga con moñitos grande.'),'Manga con moñitos · grande');
 assert.equal(suggest('Clasico'),'Clásico');// «Clásico · Prueba» ya usa la tilde
 assert.equal(suggest('clasico sosten xl'),'Clásico · sosten');// la talla va en su campo, no en el nombre
 assert.equal(suggest('cuello V'),'Cuello V');// una sola letra mayúscula se conserva
});
test('sin familia ni corrección no hay sugerencia; nombres ya ordenados no se tocan',()=>{
 assert.equal(suggest('Espalda abierta'),null);
 assert.equal(suggest('Clásico · Prueba'),null);
 assert.equal(suggestModelName({id:'x',name:'',size_label:'M'},models),null);
});
test('dos modelos de la misma talla con el mismo nombre resultante se detectan como conflicto',()=>{
 const a=models.find(m=>m.name==='Manga princesa flores'),b=models.find(m=>m.name==='Manga princesa flores m');
 assert.equal(suggestModelName(a,models).name,suggestModelName(b,models).name);
 const renamed=models.map(m=>m===a?{...m,name:'Manga princesa · flores'}:m);
 assert.equal(nameConflict(renamed,b,'Manga Princesa · Flores')?.id,a.id);
 assert.equal(nameConflict(renamed,b,'Manga princesa · flores grandes'),null);
 assert.equal(nameConflict(renamed,{...b,size_label:'XL'},'Manga princesa · flores'),null);
});
test('Catálogo: herramienta «Ordenar nombres» usa la edición auditada sin cambiar talla, precio, colores ni foto',()=>{
 const ui=read('web/app/catalog-rename.jsx');
 assert.match(ui,/onSave\(\{model,name,size:model\.size_label,price:String\(model\.price_dozen_bs\),colorIds:activeColors,photo:null,requestId:request\.current\.id\}\)/);
 assert.match(ui,/disabled=\{busy\|\|Boolean\(blocked\)\|\|Boolean\(conflict\)\|\|unchanged\}/);
 assert.match(ui,/Tiene pedidos o reservas en curso/);
 assert.match(read('web/app/catalog-panel.jsx'),/\{canEdit&&!archived&&onUpdateModel&&<RenameModels data=\{data\} onSave=\{onUpdateModel\} busy=\{busy\}\/>\}/);
 // El servidor sigue impidiendo renombrar un modelo con pedidos activos (los pedidos guardan su propio nombre).
 assert.match(read('supabase/migrations/20261127121000_product_catalog_improvements.sql'),/Resuelve los pedidos pendientes antes de corregir nombre o talla/);
});
