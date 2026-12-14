// Paquete 14-12-2026: estadísticas por talla (con ventas físicas), comparación con el periodo anterior,
// hojas «Por talla» y «Por día» del Excel, y archivo masivo de completados en el servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {statsRange,previousRange,changeLabel,sizeGroupTotals,seriesBySizeGroup,dozensLabel,STATS_SIZE_GROUPS,sizeGroupLabel,excelSizeRows,excelSeriesRows} from '../web/lib/owner-stats.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const migration=read('supabase/migrations/20261214120000_estadisticas_tallas_archivo.sql');

test('periodo anterior: mismo tramo del mes o año anterior, ayer, o el mismo largo justo antes',()=>{
 const now=new Date('2026-12-14T15:00:00Z');
 const month=previousRange('month',statsRange('month','','',now));
 assert.deepEqual([month.from,month.to,month.label],['2026-11-01','2026-11-14','1–14 nov']);
 assert.equal(month.lower,'2026-11-01T04:00:00.000Z');assert.equal(month.upper,'2026-11-15T04:00:00.000Z');
 const jan=previousRange('month',statsRange('month','','',new Date('2027-01-10T15:00:00Z')));
 assert.deepEqual([jan.from,jan.to],['2026-12-01','2026-12-10']);
 const march=previousRange('month',statsRange('month','','',new Date('2027-03-31T15:00:00Z')));
 assert.deepEqual([march.from,march.to,march.label],['2027-02-01','2027-02-28','1–28 feb']);
 const year=previousRange('year',statsRange('year','','',now));
 assert.deepEqual([year.from,year.to,year.label],['2025-01-01','2025-12-14','mismo tramo de 2025']);
 const today=previousRange('today',statsRange('today','','',now));
 assert.deepEqual([today.from,today.to,today.label],['2026-12-13','2026-12-13','ayer']);
 const week=previousRange('week',statsRange('week','','',now));
 assert.deepEqual([week.from,week.to,week.label],['2026-12-01','2026-12-07','los 7 días anteriores']);
 const custom=previousRange('custom',statsRange('custom','2026-12-10','2026-12-12',now));
 assert.deepEqual([custom.from,custom.to,custom.label],['2026-12-07','2026-12-09','7 dic – 9 dic']);
 assert.equal(previousRange('custom',statsRange('custom','2026-12-12','2026-12-10',now)),null);
});

test('variación porcentual con flecha y texto, sin dividir entre cero',()=>{
 assert.deepEqual(changeLabel(118,100),{text:'+18 %',trend:'up'});
 assert.deepEqual(changeLabel(75,100),{text:'−25 %',trend:'down'});
 assert.deepEqual(changeLabel(100,100),{text:'igual',trend:'flat'});
 assert.deepEqual(changeLabel(0,0),{text:'sin cambios',trend:'flat'});
 assert.deepEqual(changeLabel(5,0),{text:'sin ventas antes',trend:'up'});
});

test('totales por grupo de tallas: XL y 2XL juntos, físicas incluidas y peso en el total',()=>{
 const sizes=[
  {size:'M',group:'M',orders:4,order_units:768,order_amount:24000,physical_units:1125,physical_amount:31000,units:1893,amount:55000},
  {size:'XL',group:'XL',orders:3,order_units:678,order_amount:22000,physical_units:206,physical_amount:6000,units:884,amount:28000},
  {size:'2XL',group:'XL',orders:1,order_units:36,order_amount:1200,physical_units:0,physical_amount:0,units:36,amount:1200}
 ];
 const [m,xl]=sizeGroupTotals(sizes);
 assert.deepEqual([m.group,m.units,m.physical_units,m.share],['M',1893,1125,67.3]);
 assert.deepEqual([xl.group,xl.label,xl.sizes,xl.units,xl.order_units,xl.amount,xl.share],['XL','XL · 2XL',['XL','2XL'],920,714,29200,32.7]);
 assert.deepEqual(sizeGroupTotals([]),[]);
 assert.equal(dozensLabel(1893),'157 doc. + 9');assert.equal(dozensLabel(24),'2 doc.');
 assert.deepEqual(STATS_SIZE_GROUPS.map(([id])=>id),['','M','XL']);
 assert.equal(sizeGroupLabel('SIN TALLA'),'Sin talla');
});

test('serie por día apilada por talla: pedidos + físicas; tallas raras en «Otras»',()=>{
 const [day]=seriesBySizeGroup([{bucket:'2026-12-11',groups:{M:{order_units:150,physical_units:36},XL:{order_units:264,physical_units:0},L:{order_units:12,physical_units:0}}}]);
 assert.deepEqual(day,{bucket:'2026-12-11',M:186,XL:264,OTRAS:12,total:462});
 assert.deepEqual(seriesBySizeGroup([{bucket:'2026-12-12'}])[0],{bucket:'2026-12-12',M:0,XL:0,OTRAS:0,total:0});
});

test('Excel con hojas «Por talla» y «Por día»: subtotales por grupo y prendas por talla',()=>{
 const stats={period:{bucket:'day'},
  sizes:[{size:'XL',group:'XL',orders:1,order_units:18,order_amount:630,physical_units:12,physical_amount:420,units:30,amount:1050},
   {size:'2XL',group:'XL',orders:1,order_units:12,order_amount:420,physical_units:0,physical_amount:0,units:12,amount:420}],
  series:[{bucket:'2026-11-10',orders:1,orders_amount:1050,payments_amount:0,physical_units:12,groups:{XL:{order_units:30,physical_units:12}}}]};
 assert.deepEqual(excelSizeRows(stats),[
  ['XL · 2XL','XL',1,18,630,12,420,30,1050],['XL · 2XL','2XL',1,12,420,0,0,12,420],
  ['Subtotal XL · 2XL','100 % de las prendas','',30,1050,12,420,42,1470]]);
 assert.deepEqual(excelSeriesRows(stats),[['2026-11-10',1,1050,0,0,42,0,12]]);
 assert.deepEqual(excelSizeRows({}),[]);
 const book=read('web/lib/excel-workbook.js');
 assert.match(book,/const names=\['Resumen','Por talla','Por '\+bucketName\.toLowerCase\(\),'Modelos','Detalle'\];/);
 assert.match(book,/excelSizeRows\(stats\),sizeFormats,false\)/);assert.match(book,/excelSeriesRows\(stats\)/);
 assert.match(book,/Excluye anulados y pedidos archivados como registro de prueba\./);
 // El libro sigue comprobando que el detalle y el resumen cuadran antes de generar el archivo.
 assert.match(book,/El detalle y el resumen no coinciden/);
});

test('panel de estadísticas: filtro de talla, periodo anterior en paralelo y tabla por talla',()=>{
 const ui=read('web/app/owner-stats.jsx'),api=read('web/lib/api.js');
 assert.match(api,/loadOwnerStats\(lower,upper,sizeGroup=''\)/);
 assert.match(api,/p_size_group:sizeGroup/);
 assert.match(ui,/STATS_SIZE_GROUPS\.map/);
 assert.match(ui,/Promise\.all\(\[loadOwnerStats\(range\.lower,range\.upper,sizeGroup\),before\?loadOwnerStats\(before\.lower,before\.upper,sizeGroup\)\.catch\(\(\)=>null\):null\]\)/);
 assert.match(ui,/function SizeSales\(/);assert.match(ui,/<th>En pedidos<\/th><th>Ventas físicas<\/th><th>Total prendas<\/th>/);
 assert.match(ui,/Prendas por talla/);assert.match(ui,/todas las tallas/);
 assert.match(ui,/Registro de prueba o error/);
 // Identidad nunca solo por color: leyenda con nombre y variación con flecha + texto.
 assert.match(ui,/ev-share-legend/);assert.match(ui,/ARROWS\[c\.trend\]/);
 assert.match(read('web/app/owner-stats.css'),/--ev-grp-xl:#d0812a/);
});

test('migración: filtro por talla opcional, pruebas excluidas, archivo masivo y políticas duplicadas',()=>{
 assert.match(migration,/create function public\.get_evalia_owner_stats\(p_from timestamptz,p_to timestamptz,p_size_group text default null\)/);
 assert.match(migration,/returns jsonb language plpgsql stable security definer set search_path=''/);
 assert.match(migration,/not \(o\.archived_at is not null and evalia_security\.is_test_archive\(o\.archive_reason\)\)/);
 assert.match(migration,/revoke all on function evalia_security\.is_test_archive\(text\) from public,anon,authenticated,service_role;/);
 assert.match(migration,/revoke all on function public\.get_evalia_owner_stats\(timestamptz,timestamptz,text\) from public,anon,service_role;/);
 assert.match(migration,/create function public\.archive_evalia_completed_orders\(p_completed_before timestamptz,p_reason text\)/);
 assert.match(migration,/if not public\.is_evalia_admin\(\) then raise exception/);
 assert.match(migration,/p\.status in \('pending','observed'\)/);
 assert.match(migration,/update public\.order_access_links set revoked_at=/);
 assert.match(migration,/revoke all on function public\.archive_evalia_completed_orders\(timestamptz,text\) from public,anon,authenticated,service_role;\ngrant execute on function public\.archive_evalia_completed_orders\(timestamptz,text\) to authenticated;/);
 assert.equal((migration.match(/^drop policy admin_read on public\./gm)||[]).length,11);
 assert.doesNotMatch(migration,/drop policy staff_read/);
 assert.match(read('supabase/tests/105_estadisticas_tallas_archivo.sql'),/select plan\(25\);/);
});
