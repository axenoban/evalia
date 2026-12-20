// Corte y socios (19-12-2026). Todas las cifras son SINTÉTICAS: las cifras reales del propietario no se guardan en este
// repositorio público. La vista previa del navegador repite las cuentas del servidor; estas pruebas fijan que coincidan.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ACCESS_ACTIONS,ACCESS_KEYS,normalizePermissions} from '../web/lib/access.js';
import {CUT_READY_PERCENT,PAYOUT_PERCENT,PAYOUT_PERCENT_HIGH,addDays,boliviaDayOf,closePreview,cutMargin,dayLabel,fairDateChoices,
 fairReference,settlePreview,financeError,parseMoney,payoutPlan,periodLabel,sharedSplit,sortCuts} from '../web/lib/finance-period.js';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=read('supabase/migrations/20261219130000_corte_y_socios.sql');
// Ajuste del mismo día: tallas de Evalia, inicio 18-12, cierre con fecha de fin y lo de otras tallas en la feria.
const fix=read('supabase/migrations/20261219150000_corte_tallas_evalia.sql');

test('gasto compartido: 25 % por socio hacia abajo y Evalia el resto, igual que partner_share_cents',()=>{
 assert.deepEqual(sharedSplit(17000n),{evalia:8500n,each:4250n});
 assert.deepEqual(sharedSplit(17003),{evalia:8503n,each:4250n});
 assert.deepEqual(sharedSplit(1),{evalia:1n,each:0n});
 assert.match(sql,/create or replace function evalia_security\.partner_share_cents\(p_amount bigint\) returns bigint\nlanguage sql immutable set search_path='' as \$\$ select p_amount\/4 \$\$;/);
 assert.match(sql,/amount_cents-2\*evalia_security\.partner_share_cents\(amount_cents\)/);
});

test('pago a socios: lo debido hasta disponible − reserva, en proporción y hacia abajo (partner_payout)',()=>{
 // Alcanza: se paga todo y no queda pendiente.
 assert.deepEqual(payoutPlan([30000,30000],100000n,20000n),{paid:[30000n,30000n],total:60000n,free:80000n,carry:[0n,0n],short:0n});
 // No alcanza: 50 000 libres para 60 000 debidos, en proporción; el resto queda pendiente.
 const short=payoutPlan([40000,20000],70000n,20000n);
 assert.deepEqual(short.paid,[33333n,16666n]);
 assert.deepEqual(short.carry,[6667n,3334n]);
 assert.equal(short.short,10000n);
 // Socio con saldo negativo (debe a Evalia): no recibe nada y su deuda pasa al mes siguiente.
 assert.deepEqual(payoutPlan([-4250,10000],5000n,0n).paid,[0n,5000n]);
 assert.deepEqual(payoutPlan([-4250,10000],5000n,0n).carry,[-4250n,5000n]);
 // Reserva mayor que lo disponible o sin dinero: no se paga.
 assert.deepEqual(payoutPlan([10000,10000],0n,0n).paid,[0n,0n]);
 // Misma regla en el servidor.
 assert.match(sql,/v_cap bigint:=greatest\(p_cash-p_reserve,0\)/);
 assert.match(sql,/a:=\(greatest\(p_due\[1\],0\)\*v_pay\)\/v_pos; b:=\(greatest\(p_due\[2\],0\)\*v_pay\)\/v_pos;/);
});

test('cierre del mes: reserva después y porcentaje del mes siguiente, igual que close_evalia_period',()=>{
 // La reserva crece con lo que queda en Evalia, sin pasar del dinero que sobra después de pagar.
 assert.deepEqual(closePreview({keepCents:90000,cashCents:200000,reserveCents:20000,goalCents:100000,paidCents:60000}),
  {reserveAfter:110000n,nextPercent:PAYOUT_PERCENT_HIGH,goalPercent:100});
 assert.deepEqual(closePreview({keepCents:90000,cashCents:100000,reserveCents:20000,goalCents:200000,paidCents:60000}),
  {reserveAfter:40000n,nextPercent:PAYOUT_PERCENT,goalPercent:20});
 // Pérdida: la reserva no crece; sin gastos no hay meta y sigue 40 %.
 assert.equal(closePreview({keepCents:-5000,cashCents:50000,reserveCents:20000,goalCents:0,paidCents:0}).reserveAfter,20000n);
 assert.equal(closePreview({keepCents:-5000,cashCents:50000,reserveCents:20000,goalCents:0,paidCents:0}).nextPercent,PAYOUT_PERCENT);
 assert.match(sql,/v_reserve_after:=least\(p_reserve_cents\+greatest\(v_keep,0\),p_cash_cents-v_paid\[1\]-v_paid\[2\]\);/);
 assert.match(sql,/v_next:=case when v_goal>0 and v_reserve_after>=v_goal then 50 else 40 end;/);
 // 40 % (50 % con la reserva completa) de la utilidad menos la pérdida anterior, mitad para cada socio.
 assert.match(sql,/v_percent:=coalesce\(v_prev\.next_percent,40\);/);
 assert.match(sql,/v_each:=case when v_base>0 then \(v_base\*v_percent\)\/200 else 0 end;/);
 assert.match(sql,/'due_cents',v_each-v_shared\+v_carry/);
 // Meta de reserva: dos meses de gastos de Evalia (proporcional a los días del periodo).
 assert.match(sql,/v_goal:=case when v_evalia_ex>0 then round\(2\*v_evalia_ex\*30\.0\/\(p_end-p_start\+1\)\)::bigint else 0 end;/);
});

test('fechas: etiquetas del día sin zona del navegador, periodos y día de Bolivia',()=>{
 assert.equal(dayLabel('2026-12-19'),'19-dic');
 assert.equal(dayLabel('2026-12-19',{year:true}),'19-dic-2026');
 assert.equal(dayLabel('2026-12-19',{weekday:true}),'sáb 19-dic');
 assert.equal(dayLabel(null),'—');
 assert.equal(addDays('2026-12-31',1),'2027-01-01');
 assert.equal(addDays('2027-03-01',-1),'2027-02-28');
 assert.equal(periodLabel('2026-12-19','2026-12-31'),'19 al 31-dic-2026');
 assert.equal(periodLabel('2026-12-28','2027-01-03'),'28-dic al 3-ene-2027');
 // 23:30 en Bolivia (UTC−4) sigue siendo el mismo día aunque en UTC ya sea el siguiente.
 assert.equal(boliviaDayOf('2026-12-20T03:30:00Z'),'2026-12-19');
 assert.equal(boliviaDayOf('2026-12-20T04:00:00Z'),'2026-12-20');
 assert.equal(boliviaDayOf(null),null);
 assert.match(sql,/at time zone 'America\/La_Paz'/);
});

test('cierre del día: se ofrecen hoy y ayer desde la fecha mínima; dinero con hasta dos decimales',()=>{
 assert.deepEqual(fairDateChoices('2026-12-20','2026-12-19').map(([d])=>d),['2026-12-20','2026-12-19']);
 assert.deepEqual(fairDateChoices('2026-12-19','2026-12-19').map(([d])=>d),['2026-12-19']);
 assert.deepEqual(fairDateChoices('2026-12-20','2026-12-21'),[]);
 assert.equal(fairDateChoices('2026-12-20',null)[0][1],'Hoy · dom 20-dic');
 assert.equal(parseMoney('170'),17000n);
 assert.equal(parseMoney('170,5'),17050n);
 assert.equal(parseMoney('0'),0n);
 assert.equal(parseMoney('0',{allowZero:false}),null);
 assert.equal(parseMoney('-3'),null);
 assert.equal(parseMoney('1,234'),null);
 assert.equal(parseMoney('100000001'),null);
 // Uno por día de feria; corregir uno guardado es solo del propietario y nunca en un mes cerrado.
 assert.match(sql,/fair_date date not null unique/);
 assert.match(sql,/raise exception 'Ese día ya tiene cierre: solo el propietario puede corregirlo' using errcode='42501'/);
 assert.match(sql,/raise exception 'Ese mes ya está cerrado: el cierre del día no se puede cambiar'/);
});

test('cortes: orden de la lista, margen con lo que tiene costo y aviso de listo desde 90 %',()=>{
 const cuts=[{number:1,status:'closed'},{number:2,status:'ready'},{number:3,status:'open'},{number:4,status:'open'},{number:5,status:'soldout'}];
 assert.deepEqual(sortCuts(cuts).map(c=>c.number),[2,4,3,5,1]);
 assert.deepEqual(sortCuts(null),[]);
 assert.equal(cutMargin(38000,25200),33.6);
 assert.equal(cutMargin(0,0),null);
 assert.equal(cutMargin(null,100),null);
 assert.equal(CUT_READY_PERCENT,90);
 // El 90 % es solo un aviso: el propietario puede cerrar cualquier corte abierto con prendas.
 assert.match(fix,/when r\.pct>=90 then 'ready' else 'open' end/);
 assert.match(fix,/'closable',r\.closed_at is null and r\.rem>0,/);
 // Ventas FIFO por modelo; correcciones LIFO; el costo de cada llegada queda fijo con la ficha de ese día.
 assert.match(sql,/create or replace function evalia_security\.cut_lot_cost\(p_size text, p_day date\)/);
});

test('accesos: «Registrar gastos» nueva; cortes con ver costos; mes, socios y anular solo propietario',()=>{
 assert.ok(ACCESS_KEYS.includes('gastos'));
 assert.deepEqual(ACCESS_ACTIONS.find(([key])=>key==='gastos').slice(0,2),['gastos','Registrar gastos']);
 assert.deepEqual(ACCESS_ACTIONS.find(([key])=>key==='conteo').slice(0,2),['conteo','Registrar conteo y cierre del día']);
 assert.deepEqual(normalizePermissions(['gastos','conteo']),['productos','fin','conteo','gastos']);
 const guard=(fn,check)=>assert.match(sql,new RegExp('function public\\.'+fn+'\\([^)]*\\)[\\s\\S]{0,600}?'+check),fn);
 guard('get_evalia_cuts',"if not public\\.evalia_can\\('vercostos'\\)");
 guard('close_evalia_cut','if not public\\.is_evalia_owner\\(\\)');
 guard('get_evalia_day_close',"if not public\\.evalia_can\\('conteo'\\)");
 guard('save_evalia_day_close',"if not public\\.evalia_can\\('conteo'\\)");
 guard('list_evalia_expenses',"if not public\\.evalia_can\\('gastos'\\)");
 guard('record_evalia_expense',"if not public\\.evalia_can\\('gastos'\\)");
 guard('void_evalia_expense','if not public\\.is_evalia_owner\\(\\)');
 guard('get_evalia_period_result','if not public\\.is_evalia_owner\\(\\)');
 guard('close_evalia_period','if not public\\.is_evalia_owner\\(\\)');
 guard('set_evalia_partner_names','if not public\\.is_evalia_owner\\(\\)');
 // Las 10 funciones nuevas: solo usuarios con sesión; tablas solo por funciones.
 const fns=[...sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)].map(m=>m[1]);
 assert.equal(fns.length,10);
 for(const fn of fns){
  assert.match(sql,new RegExp('revoke all on function public\\.'+fn+'\\([^)]*\\) from public,anon,service_role;'),fn);
  assert.match(sql,new RegExp('grant execute on function public\\.'+fn+'\\([^)]*\\) to authenticated;'),fn);
 }
 for(const table of ['finance_settings','finance_cut_closures','finance_day_closes','finance_expenses','finance_period_closes']){
  assert.match(sql,new RegExp('alter table public\\.'+table+' enable row level security;'),table);
 }
 assert.match(sql,/revoke all on public\.finance_settings,public\.finance_cut_closures,public\.finance_day_closes,public\.finance_expenses,\n public\.finance_period_closes from public,anon,authenticated,service_role;/);
 assert.equal(financeError({code:'42501',message:'x'},'y'),'Tu cuenta no tiene este acceso. Pide al propietario que revise tus accesos.');
 assert.equal(financeError({code:'22023',message:'La fecha de cierre va del 18-12-2026 a hoy'},'y'),'La fecha de cierre va del 18-12-2026 a hoy');
});

test('interfaz: pestañas por acceso, cierre del día en Productos y la vista previa no decide el cierre',()=>{
 const api=read('web/lib/api.js');
 for(const fn of ['get_evalia_cuts','close_evalia_cut','get_evalia_day_close','save_evalia_day_close','list_evalia_expenses',
  'record_evalia_expense','void_evalia_expense','get_evalia_period_result','close_evalia_period','set_evalia_partner_names',
  'set_evalia_cuts_start','set_evalia_owned_sizes'])
  assert.ok(api.includes("'"+fn+"'"),fn);
 const catalog=read('web/app/catalog-panel.jsx');
 assert.match(catalog,/import DayClose from '\.\/day-close\.jsx';/);
 assert.match(catalog,/\{canCount&&<button[^>]*>.*Cierre del día<\/button>\}/);
 const month=read('web/app/finance-month.jsx');
 // El cierre envía solo el dinero y la reserva; el reparto lo calcula el servidor.
 assert.match(month,/closePeriod\(\{periodStart:data\.period\.start,cashCents:Number\(cashCents\),reserveCents:Number\(reserveCents\),requestId:requestId\.current\}\)/);
 assert.match(month,/const closable=!closed&&ended&&!unknown&&inputsOk;/);
 assert.match(read('web/app/day-close.jsx'),/\{owner&&<section[^>]*aria-labelledby="ev-day-owner"/);
 assert.match(read('web/app/stock-tools.jsx'),/Cada día con llegada de tallas de Evalia abre un corte nuevo en Finanzas/);
});

test('ajuste de cortes: solo tallas de Evalia, inicio el 18-12 y cierre cuando decide el propietario',()=>{
 // Decisiones del propietario: hoy solo M es de Evalia; el primer corte empieza el 18-12-2026.
 assert.match(fix,/add column evalia_sizes text\[\] not null default array\['M'\]::text\[\]/);
 assert.match(fix,/update public\.finance_settings set cuts_start_date='2026-12-18'/);
 // El motor de cortes y las llegadas que abren cortes solo miran las tallas de Evalia.
 assert.equal([...fix.matchAll(/mo\.size_label=any\(v_sizes\)/g)].length,4);
 // Pedido mixto: la parte de Evalia de lo cobrado, acumulada para que sume exacto a lo largo de los meses.
 assert.match(fix,/round\(least\(full_c,before_c\+in_c\)::numeric\*total\/full_c\)::bigint-round\(least\(full_c,before_c\)::numeric\*total\/full_c\)::bigint/);
 // Feria: para Evalia cuenta el total menos lo de otras tallas.
 assert.match(fix,/sum\(total_cents-others_cents\)/);
 assert.match(fix,/check \(others_cents>=0 and others_cents<=total_cents\)/);
 // Sin corte siguiente, lo que queda espera la próxima llegada.
 assert.match(fix,/if i>n then return null; end if;/);
 // Venta antes de cargar el stock: queda pendiente y sale de la próxima subida de stock de ese modelo.
 assert.match(fix,/np:=np\+1; p_units\[np\]:=v_left;/);
 assert.match(fix,/if np>0 and n>0 and \(e\.k=0 or e\.d>0\) then/);
 // Cerrar con fecha de fin: hoy cierra en ese momento; un día anterior, al final de ese día.
 assert.match(fix,/v_at:=case when v_end=v_today then now\(\) else evalia_security\.bolivia_start\(v_end\+1\) end;/);
 // El inicio y las tallas quedan fijos con el primer cierre guardado; solo el propietario los cambia.
 const guard=(fn,check)=>assert.match(fix,new RegExp('function public\\.'+fn+'\\([^)]*\\)[\\s\\S]{0,600}?'+check),fn);
 guard('get_evalia_cuts',"if not public\\.evalia_can\\('vercostos'\\)");
 guard('close_evalia_cut','if not public\\.is_evalia_owner\\(\\)');
 guard('set_evalia_cuts_start','if not public\\.is_evalia_owner\\(\\)');
 guard('set_evalia_owned_sizes','if not public\\.is_evalia_owner\\(\\)');
 guard('get_evalia_day_close',"if not public\\.evalia_can\\('conteo'\\)");
 guard('save_evalia_day_close',"if not public\\.evalia_can\\('conteo'\\)");
 assert.equal([...fix.matchAll(/v_lock:=evalia_security\.settings_lock\(\);/g)].length,2);
 const fns=[...fix.matchAll(/create or replace function public\.([a-z_]+)\(/g)].map(m=>m[1]);
 assert.deepEqual(fns,['get_evalia_cuts','close_evalia_cut','set_evalia_cuts_start','set_evalia_owned_sizes','get_evalia_day_close','save_evalia_day_close']);
 for(const fn of fns){
  assert.match(fix,new RegExp('revoke all on function public\\.'+fn+'\\([^)]*\\) from public,anon,service_role;'),fn);
  assert.match(fix,new RegExp('grant execute on function public\\.'+fn+'\\([^)]*\\) to authenticated;'),fn);
 }
 assert.match(fix,/alter table public\.finance_day_closes\n add column others_cents/);
 // Interfaz: el cierre envía la fecha de fin y el cierre del día la parte de otras tallas.
 assert.match(read('web/app/finance-cuts.jsx'),/closeCut\(cut\.date,requestId\.current,end\)/);
 assert.match(read('web/app/day-close.jsx'),/othersCents:Number\(otherCents\)/);
 assert.match(read('web/lib/api.js'),/p_others_cents:othersCents/);
});

test('reparto (20-12-2026): cascada del propietario, 20 % por socio, faltante y meta de un mes de pagos fijos',()=>{
 const rep=read('supabase/migrations/20261220120000_reparto_socios.sql');
 // Ventas cobradas − costo de lo vendido − pagos de Evalia = confirmado; − faltante − cuota = a repartir.
 assert.match(rep,/confirmed:=\(v_result->>'net_cents'\)::bigint-\(v_result#>>'\{fair,open_list_cents\}'\)::bigint\+\(v_result#>>'\{fair,open_cost_cents\}'\)::bigint;/);
 assert.match(rep,/v_base:=confirmed-v_loss-loan;\n v_each:=case when v_base>0 then \(v_base\*v_percent\)\/200 else 0 end;/);
 // Sin sueldo fijo previo ni tope por producción fabricada.
 assert.doesNotMatch(rep,/350000,greatest|trade,cost|salary_due_cents/);
 assert.match(rep,/'due_cents',v_each-advances\[i\]-v_shared\+v_carry/);
 assert.match(rep,/'loss_after_cents',greatest\(-v_base,0\),'keep_cents',v_base-2\*v_each/);
 // Meta: último pago de cada servicio fijo y de la cuota (parte de Evalia), de los últimos tres meses.
 assert.match(rep,/e\.category in \('store','home','water','power','internet','loan'\)/);
 assert.match(rep,/interval '2 months'/);
 assert.match(rep,/revoke all on function evalia_security\.reserve_goal\(date\) from public,anon,authenticated,service_role;/);
 // Anticipos: hasta lo que le corresponde hoy; al cerrar, lo que no alcanza queda pendiente.
 assert.match(rep,/amt>\(j->'plan'->'partners'->\(part-1\)->>'due_cents'\)::bigint/);
 assert.match(rep,/'carry_after_cents',\(item->>'due_cents'\)::bigint-paid\[i\]/);
 assert.doesNotMatch(rep,/function public\.close_evalia_period/);
 // Vista previa del navegador: igual que settle_payroll.
 const plan={keep_cents:600000,partners:[{due_cents:150000},{due_cents:-5000}]};
 const full=settlePreview(plan,1000000n,100000n);
 assert.deepEqual(full.paid,[150000n,0n]);
 assert.deepEqual(full.carry,[0n,-5000n]);
 assert.equal(full.keep,600000n);
 const short=settlePreview({...plan,partners:[{due_cents:150000},{due_cents:50000}]},300000n,200000n);
 assert.deepEqual(short.paid,[75000n,25000n]);
 assert.deepEqual(short.carry,[75000n,25000n]);
 assert.equal(short.short,100000n);
 assert.equal(settlePreview(plan,600000n,600000n).total,0n);
 // La pantalla muestra la cascada, el aviso de feria sin cierre y la meta de un mes.
 const ui=read('web/app/finance-month.jsx');
 assert.match(ui,/settlePreview\(plan,cashCents,reserveCents\)/);
 assert.match(ui,/Ganancia a repartir/);
 assert.match(ui,/Meta de reserva: un mes de pagos fijos/);
 assert.match(ui,/No entra en el reparto hasta guardar su «Cierre del día»/);
 assert.doesNotMatch(ui,/salary_due_cents|salary_cents|2 meses/);
});

test('cierre de feria: referencia física sin pedidos, sin sumar dos veces los adicionales ni mezclar cierres',()=>{
 const data={pending:{units:15,list_cents:18000,models:[{units:3,list_cents:3600}]},
  others:{units:4,list_cents:8000},orders:{revenue_cents:90000},
  last:{units:8,list_cents:11000,others_units:2,others_list_cents:3000,total_cents:13500}};
 assert.deepEqual(fairReference(data),{units:15,otherUnits:4,list:18000,otherList:8000,totalUnits:19,totalList:26000});
 assert.deepEqual(fairReference(data,true),{units:8,otherUnits:2,list:11000,otherList:3000,totalUnits:10,totalList:14000});
 assert.equal(fairReference({pending:data.pending}).totalList,18000);
 assert.equal(fairReference({others:data.others}).totalUnits,4);
 const ui=read('web/app/day-close.jsx');
 assert.match(ui,/owner&&totalUnits>0/);
 assert.match(ui,/totalCents:Number\(totalCents\)/);
});
