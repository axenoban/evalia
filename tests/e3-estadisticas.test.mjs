import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {statsRange,barScale,boliviaStamp,MAX_STATS_DAYS} from '../web/lib/owner-stats.js';
import {workspaceSource} from './workspace-source.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('periodos en días de Bolivia con límites semiabiertos y validación',()=>{
 const now=new Date('2026-11-28T02:30:00Z'); // 27-11 22:30 en Bolivia
 assert.deepEqual(statsRange('today','','',now).from,'2026-11-27');
 const month=statsRange('month','','',now);
 assert.equal(month.from,'2026-11-01');assert.equal(month.lower,'2026-11-01T04:00:00.000Z');assert.equal(month.upper,'2026-11-28T04:00:00.000Z');
 assert.equal(statsRange('year','','',now).from,'2026-01-01');
 assert.equal(statsRange('week','','',now).from,'2026-11-21');
 assert.equal(statsRange('custom','2026-11-10','2026-11-01',now).valid,false);
 assert.equal(statsRange('custom','','2026-11-01',now).valid,false);
 assert.equal(statsRange('custom','2020-01-01','2026-11-01',now).valid,false);
 assert.equal(MAX_STATS_DAYS,1830);
});
test('hora de Bolivia para el libro Excel',()=>{
 assert.equal(boliviaStamp('2026-11-28T03:59:00Z'),'2026-11-27 23:59');
});
test('escala de barras de una serie sin dividir por cero',()=>{
 assert.equal(barScale([0,0])(0),0);
 const s=barScale([50,200]);assert.equal(s(200),1);assert.equal(s(50),0.25);
});
test('E3 solo propietario: servidor, menú y ruta; lectura sin escrituras',()=>{
 const sql=read('supabase/migrations/20261128100000_e3_owner_stats.sql');
 assert.equal((sql.match(/if not public\.is_evalia_owner\(\) then/g)||[]).length,2);
 assert.match(sql,/revoke all on function public\.get_evalia_owner_stats\(timestamptz,timestamptz\) from public,anon,service_role;/);
 assert.match(sql,/revoke all on function public\.export_evalia_orders\(timestamptz,timestamptz\) from public,anon,service_role;/);
 assert.doesNotMatch(sql,/\b(insert into|update public|delete from)\b/i);
 assert.match(sql,/o\.status in \('active','completed'\)/);
 assert.match(sql,/p\.status='approved' and p\.approved_at>=p_from/);
 const page=workspaceSource();
 // 19-12-2026: Estadísticas es la sección «stats»: el propietario la tiene siempre y puede habilitarla a otra cuenta;
 // el servidor pide el mismo permiso (20261219120000_accesos_por_usuario.sql).
 assert.match(page,/activeTab==='stats'\?<OwnerStats canSeeCosts=\{can\('vercostos'\)\}\/>:/);
 assert.match(read('web/lib/access.js'),/\['stats','Estadísticas','stats'\]/);
 assert.match(read('supabase/migrations/20261219120000_accesos_por_usuario.sql'),/'public\.get_evalia_owner_stats\(timestamp with time zone,timestamp with time zone,text\)','public\.is_evalia_owner\(\)','public\.evalia_can\(''stats''\)'/);
 const ui=read('web/app/owner-stats.jsx');
 // Decisión del propietario (28-11-2026): ventas físicas registradas en stock, estimadas a precio lista.
 assert.match(ui,/ventas físicas por la fecha en que se registraron en stock \(monto estimado a precio lista, no cobro verificado\)\. La ganancia se estima con el costo por docena actual de cada modelo\./);
 assert.match(ui,/<details className="ev-series-table">/);
 assert.match(read('web/app/layout.jsx'),/import '\.\/owner-stats\.css';/);
 assert.match(read('supabase/tests/096_e3_owner_stats.sql'),/operator cannot read statistics/);
});
