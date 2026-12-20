begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(128);
-- Corte y socios (19-12-2026). Escenario y cifras SINTÉTICAS (no son datos del negocio): inicio el 03-11-2026 para tener
-- un periodo ya terminado. Modelo A talla M (120 Bs la docena) y modelo B talla L (60 Bs la docena).
-- Índice de un solo propietario: si la base ya tiene uno, se usa este de prueba (todo se revierte al final).
update public.admin_profiles set role='operator' where role='owner';
-- Las primeras pruebas cuentan M y L como tallas de Evalia; más abajo se prueba la regla real (solo M).
update public.finance_settings set cuts_start_date='2026-11-03',evalia_sizes=array['M','L'];
insert into auth.users(id,email) values
 ('b1090000-0000-4000-8000-000000000001','c109-owner@example.invalid'),
 ('b1090000-0000-4000-8000-000000000002','c109-operator@example.invalid'),
 ('b1090000-0000-4000-8000-000000000003','c109-seller@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1090000-0000-4000-8000-000000000001','owner'),('b1090000-0000-4000-8000-000000000002','operator'),
 ('b1090000-0000-4000-8000-000000000003','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1090000-0000-4000-8000-000000000011','b1090000-0000-4000-8000-000000000001',now(),now(),'aal2'),
 ('b1090000-0000-4000-8000-000000000012','b1090000-0000-4000-8000-000000000002',now(),now(),'aal1'),
 ('b1090000-0000-4000-8000-000000000013','b1090000-0000-4000-8000-000000000003',now(),now(),'aal1');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
 values('b1090000-0000-4000-8000-000000000021','b1090000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into public.customers(id,name,whatsapp) values('b1090000-0000-4000-8000-000000000031','Cliente 109','70010901');
select is((select count(*)::integer from public.models),0,'la base de prueba empieza sin modelos');
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1090000-0000-4000-8000-0000000000a1','Blusa 109 A','M',120),
 ('b1090000-0000-4000-8000-0000000000b1','Blusa 109 B','L',60);
-- Fichas M: 84 Bs la docena desde el 01-11 y 96 Bs desde el 06-11. L: sin ficha por ahora. Sin precio de tela guardado,
-- el costo fijado es el de la ficha.
insert into public.finance_size_cost_sheets(request_id,size_label,version,meters_per_color,units_per_color,colors,models_in_cut,items,fabric_price_cents,dozen_cost_cents,created_at,created_by) values
 (gen_random_uuid(),'M',1,6.5,20,1,1,'[]',2500,8400,'2026-11-01 10:00-04','b1090000-0000-4000-8000-000000000001'),
 (gen_random_uuid(),'M',2,6.5,20,1,1,'[]',2500,9600,'2026-11-06 10:00-04','b1090000-0000-4000-8000-000000000001');
select is((select count(*)::integer from public.finance_fabric_prices),0,'sin precio de tela: el costo sale de la ficha');
-- Pedido P0 (12 de A) confirmado antes del inicio y pagado el 05-11: no entra en los cortes.
insert into public.orders(id,customer_id,status,confirmed_at) values
 ('b1090000-0000-4000-8000-0000000000f0','b1090000-0000-4000-8000-000000000031','active','2026-11-02 12:00-04');
insert into public.order_lines(order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1090000-0000-4000-8000-0000000000f0','b1090000-0000-4000-8000-0000000000a1',12,1,0,120,120);
insert into public.payment_reports(request_id,order_id,amount_bs,status,origin,approved_at,approved_by) values
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000f0',50,'approved','admin','2026-11-05 09:00-04','b1090000-0000-4000-8000-000000000002');
-- Movimientos desde el inicio. A: llegada el mismo día del inicio (corte 1), llegada el 07-11 (corte 2), feria del 08-11
-- (−30) y corrección +2 el 10-11. B: feria del 09-11 (−4).
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs) values
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000a1','b1090000-0000-4000-8000-000000000002','add',12,36,48,12,36,1,'2026-11-03 10:00-04',null),
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000a1','b1090000-0000-4000-8000-000000000002','add',24,48,72,24,48,2,'2026-11-07 09:00-04',null),
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000a1','b1090000-0000-4000-8000-000000000002','set_available',18,72,42,-30,18,3,'2026-11-08 18:00-04',120),
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000a1','b1090000-0000-4000-8000-000000000002','set_available',20,30,32,2,20,4,'2026-11-10 10:00-04',null),
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000b1','b1090000-0000-4000-8000-000000000002','set_available',6,10,6,-4,6,1,'2026-11-09 18:00-04',60);
-- Pedido P1: 12 de A el 05-11 (120 Bs), pagos de 60 Bs el 06-11 y el 02-12; entregado el 09-11.
insert into public.orders(id,customer_id,status,confirmed_at) values
 ('b1090000-0000-4000-8000-0000000000f1','b1090000-0000-4000-8000-000000000031','active','2026-11-05 12:00-04');
insert into public.order_lines(id,order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1090000-0000-4000-8000-0000000001f1','b1090000-0000-4000-8000-0000000000f1','b1090000-0000-4000-8000-0000000000a1',12,1,0,120,120);
insert into public.payment_reports(request_id,order_id,amount_bs,status,origin,approved_at,approved_by) values
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000f1',60,'approved','admin','2026-11-06 09:00-04','b1090000-0000-4000-8000-000000000002'),
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000f1',60,'approved','admin','2026-12-02 09:00-04','b1090000-0000-4000-8000-000000000002');
insert into public.deliveries(id,order_id,actor_id,delivered_at) values
 ('b1090000-0000-4000-8000-0000000002f1','b1090000-0000-4000-8000-0000000000f1','b1090000-0000-4000-8000-000000000002','2026-11-09 12:00-04');
insert into public.delivery_lines(delivery_id,order_line_id,order_id,quantity) values
 ('b1090000-0000-4000-8000-0000000002f1','b1090000-0000-4000-8000-0000000001f1','b1090000-0000-4000-8000-0000000000f1',12);
-- Pedido de prueba completado, entregado y archivado (6 de A): no es venta, resta como corrección.
insert into public.orders(id,customer_id,status,confirmed_at,completed_at,completed_by,completion_request_id,archived_at,archived_by,archive_reason) values
 ('b1090000-0000-4000-8000-0000000000f2','b1090000-0000-4000-8000-000000000031','completed','2026-11-12 12:00-04','2026-11-13 10:00-04',
  'b1090000-0000-4000-8000-000000000002','b1090000-0000-4000-8000-000000000092','2026-11-13 12:00-04','b1090000-0000-4000-8000-000000000002','Registro de prueba');
insert into public.order_lines(id,order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1090000-0000-4000-8000-0000000001f2','b1090000-0000-4000-8000-0000000000f2','b1090000-0000-4000-8000-0000000000a1',6,0,6,120,60);
insert into public.deliveries(id,order_id,actor_id,delivered_at) values
 ('b1090000-0000-4000-8000-0000000002f2','b1090000-0000-4000-8000-0000000000f2','b1090000-0000-4000-8000-000000000002','2026-11-13 10:00-04');
insert into public.delivery_lines(delivery_id,order_line_id,order_id,quantity) values
 ('b1090000-0000-4000-8000-0000000002f2','b1090000-0000-4000-8000-0000000001f2','b1090000-0000-4000-8000-0000000000f2',6);
-- Pedido anulado (6 de A): no cuenta.
insert into public.orders(id,customer_id,status,confirmed_at,archived_at,archived_by,archive_reason) values
 ('b1090000-0000-4000-8000-0000000000f3','b1090000-0000-4000-8000-000000000031','voided','2026-11-14 12:00-04','2026-11-14 13:00-04','b1090000-0000-4000-8000-000000000002','Cliente canceló');
insert into public.order_lines(order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1090000-0000-4000-8000-0000000000f3','b1090000-0000-4000-8000-0000000000a1',6,0,6,120,60);
-- En mano hoy: A 36 +12 +24 −30 −12 (P1) +2 −6 (prueba) = 26 (12 de P0 por entregar: 14 libres). B 10 −4 = 6.
update public.model_inventory set on_hand=26 where model_id='b1090000-0000-4000-8000-0000000000a1';
update public.model_inventory set on_hand=6 where model_id='b1090000-0000-4000-8000-0000000000b1';
-- Cierre del día de la feria del 08-11 (cubre la venta de A del 08-11; la de B del 09-11 queda sin cierre). Gastos de
-- noviembre: luz 170 Bs compartida y alquiler de la tienda 500 Bs (pagos fijos del mes) y uno anulado.
insert into public.finance_day_closes(request_id,fair_date,total_cents,qr_cents,covers_from,covers_to,units,list_cents,recorded_by) values
 (gen_random_uuid(),'2026-11-08',29000,10000,'2026-11-03 00:00-04','2026-11-08 20:00-04',30,30000,'b1090000-0000-4000-8000-000000000002');
insert into public.finance_expenses(request_id,spent_on,concept,amount_cents,kind,recorded_by,category,billing_month) values
 (gen_random_uuid(),'2026-11-15','Luz',17000,'shared','b1090000-0000-4000-8000-000000000001','power','2026-11-01'),
 (gen_random_uuid(),'2026-11-20','Alquiler',50000,'evalia','b1090000-0000-4000-8000-000000000001','store','2026-11-01');
insert into public.finance_expenses(request_id,spent_on,concept,amount_cents,kind,recorded_by,voided_at,voided_by,void_reason) values
 (gen_random_uuid(),'2026-11-21','Duplicado',9900,'evalia','b1090000-0000-4000-8000-000000000001',now(),'b1090000-0000-4000-8000-000000000001','Repetido');

set local role authenticated;
-- Vendedor: sin cortes, cierre del día ni gastos. Administrador: cierre del día sí; cortes, gastos y mes no.
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000003","session_id":"b1090000-0000-4000-8000-000000000013","aal":"aal1"}';
select throws_ok($q$select public.get_evalia_cuts()$q$,'42501',null,'vendedor no ve cortes');
select throws_ok($q$select public.get_evalia_day_close()$q$,'42501',null,'vendedor sin «conteo» no registra el cierre del día');
select throws_ok($q$select public.list_evalia_expenses()$q$,'42501',null,'vendedor no registra gastos');
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000002","session_id":"b1090000-0000-4000-8000-000000000012","aal":"aal1"}';
select throws_ok($q$select public.get_evalia_cuts()$q$,'42501',null,'administrador sin «Ver costos» no ve cortes');
select is((public.get_evalia_day_close()->'pending'->>'units')::integer,4,'administrador ve lo vendido desde el último cierre del día (B del 09-11)');
select throws_ok($q$select public.list_evalia_expenses()$q$,'42501',null,'administrador sin «Registrar gastos» no ve gastos');
select throws_ok($q$select public.get_evalia_period_result()$q$,'42501',null,'administrador no ve el resultado del mes');
select throws_ok($q$select public.record_evalia_expense('{"spent_on":"2026-12-05","concept":"Bolsas","amount_cents":3000,"kind":"evalia"}',gen_random_uuid())$q$,'42501',null,'administrador sin «Registrar gastos» no anota gastos');

-- Propietario: cortes con ventas FIFO, costo fijado por llegada y correcciones LIFO.
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000001","session_id":"b1090000-0000-4000-8000-000000000011","aal":"aal2"}';
create temporary table c1 as select public.get_evalia_cuts() j;
select is((select jsonb_array_length(j->'cuts') from c1),2,'dos cortes: stock inicial (03-11) y llegada del 07-11');
select is((select j->>'can_close' from c1),'true','el propietario puede cerrar cortes');
select is((select x->>'in' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'46','corte 1: 24 de A al inicio + 12 del mismo día + 10 de B');
select is((select x->>'sold' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'40','corte 1: 12 del pedido + 24 de la feria + 4 de B');
select is((select x->>'percent' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'87.0','corte 1: 87 % vendido');
select is((select x->>'revenue_cents' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'38000','corte 1: ventas a su precio');
select is((select x->>'cost_cents' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'25200','corte 1: costo de 36 prendas con la ficha del 03-11');
select is((select x->>'gain_cents' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'10800','corte 1: ganancia con lo que tiene costo');
select is((select x->>'unknown_units' from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'4','corte 1: 4 de B sin costo');
select is((select x->>'status'||'/'||(x->>'closable') from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'open/true','corte 1: abierto; el propietario puede cerrarlo cuando decida');
select is((select x->>'in'||'/'||(x->>'sold')||'/'||(x->>'left')||'/'||(x->>'gain_cents') from c1,jsonb_array_elements(j->'cuts') x where x->>'number'='2'),'20/6/14/1200',
 'corte 2: 24 + 2 de corrección − 6 del pedido de prueba; 6 de la feria con la ficha del 07-11');
select is((select (j->'cuts'->1->'models'->0->>'dozen_cost_cents') from c1),'8400','el costo de cada llegada queda fijo con la ficha de ese día');
select is((select j->'sizes_without_cost' from c1),'[{"size": "L", "units": 10}]'::jsonb,'talla sin ficha a la vista');
select is((select j->'unassigned'->>'units' from c1),'0','toda venta salió de algún corte');
select is((select sum((x->>'left')::integer)::integer from c1,jsonb_array_elements(j->'cuts') x),20,'lo que queda en los cortes cuadra con el stock (A 14 libres + B 6)');
select throws_ok(format($q$select public.close_evalia_cut('2026-11-03',gen_random_uuid(),%L)$q$,((now() at time zone 'America/La_Paz')::date+1)),'22023',null,'sin cierre con fecha futura');
select throws_ok($q$select public.close_evalia_cut('2026-11-07',gen_random_uuid(),'2026-11-05')$q$,'22023',null,'la fecha de fin no es anterior al inicio del corte');

-- Venta de 2 de B el 11-11: el corte 1 pasa el 90 % («listo para cerrar» es solo un aviso).
reset role;
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs)
 values(gen_random_uuid(),'b1090000-0000-4000-8000-0000000000b1','b1090000-0000-4000-8000-000000000002','set_available',4,6,4,-2,4,2,'2026-11-11 18:00-04',60);
update public.model_inventory set on_hand=4 where model_id='b1090000-0000-4000-8000-0000000000b1';
set local role authenticated;
select is((select x->>'percent'||'/'||(x->>'status') from jsonb_array_elements(public.get_evalia_cuts()->'cuts') x where x->>'number'='1'),'91.3/ready','corte 1: 91,3 %, aviso de listo para cerrar');
select is((select x->>'next_number' from jsonb_array_elements(public.get_evalia_cuts()->'cuts') x where x->>'number'='1'),'2','lo que quede del corte 1 pasaría al corte 2');
select is(public.close_evalia_cut('2026-11-03','b1090000-0000-4000-8000-0000000000c1','2026-11-11')-'cut_date','{"passed": 4, "end_date": "2026-11-11", "replayed": false, "to_number": 2}'::jsonb,'cerrar el corte 1 con fin el 11-11 pasa las 4 de B al corte 2');
select is(public.close_evalia_cut('2026-11-03','b1090000-0000-4000-8000-0000000000c1')->>'replayed','true','reintento con la misma solicitud');
select throws_ok($q$select public.close_evalia_cut('2026-11-03',gen_random_uuid())$q$,'23505',null,'un corte se cierra una sola vez');

-- Fin el 11-11: el cierre cuenta hasta el final de ese día. Venta de 1 de B el 25-11: informa al corte 2.
reset role;
select is((select end_date::text||' '||to_char(closed_at at time zone 'America/La_Paz','YYYY-MM-DD HH24:MI') from public.finance_cut_closures),'2026-11-11 2026-11-12 00:00','cerrado con fin el 11-11: hasta el final de ese día');
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs)
 values(gen_random_uuid(),'b1090000-0000-4000-8000-0000000000b1','b1090000-0000-4000-8000-000000000002','set_available',3,4,3,-1,3,3,'2026-11-25 18:00-04',60);
update public.model_inventory set on_hand=3 where model_id='b1090000-0000-4000-8000-0000000000b1';
set local role authenticated;
create temporary table c2 as select public.get_evalia_cuts() j;
select is((select x->>'status'||'/'||(x->>'sold')||'/'||(x->>'passed')||'/'||(x->>'left') from c2,jsonb_array_elements(j->'cuts') x where x->>'number'='1'),'closed/42/4/0','corte 1 cerrado: 42 vendidas, 4 pasaron');
select is((select x->>'in'||'/'||(x->>'carried_in')||'/'||(x->>'sold')||'/'||(x->>'left') from c2,jsonb_array_elements(j->'cuts') x where x->>'number'='2'),'24/4/7/17','corte 2 recibe 4 de B y vende 1 después del cierre');
select is((select m->>'from_number'||'/'||(m->>'sold') from c2,jsonb_array_elements(j->'cuts') x,jsonb_array_elements(x->'models') m where x->>'number'='2' and m->>'name'='Blusa 109 B'),'1/1','el modelo pasado indica su corte de origen');

-- Gastos: validaciones y reintento.
select is(public.record_evalia_expense('{"spent_on":"2026-12-05","concept":"  Bolsas ","amount_cents":3000,"kind":"evalia"}','b1090000-0000-4000-8000-0000000000e1')->>'replayed','false','gasto anotado');
select is(public.record_evalia_expense('{"spent_on":"2026-12-05","concept":"Bolsas","amount_cents":3000,"kind":"evalia"}','b1090000-0000-4000-8000-0000000000e1')->>'replayed','true','reintento del mismo gasto');
select throws_ok(format($q$select public.record_evalia_expense(%L,gen_random_uuid())$q$,jsonb_build_object('spent_on',((now() at time zone 'America/La_Paz')::date+1),'concept','Futuro','amount_cents',100,'kind','evalia')),'22023',null,'sin gastos con fecha futura');
select throws_ok($q$select public.record_evalia_expense('{"spent_on":"2026-12-05","concept":"X","amount_cents":"abc","kind":"evalia"}',gen_random_uuid())$q$,'22023',null,'monto inválido');
select throws_ok($q$select public.record_evalia_expense('{"spent_on":"2026-12-05","concept":"X","amount_cents":10,"kind":"otro"}',gen_random_uuid())$q$,'22023',null,'tipo de gasto inválido');
select throws_ok($q$select public.record_evalia_expense('{"spent_on":"2026-12-05","concept":"   ","amount_cents":10,"kind":"evalia"}',gen_random_uuid())$q$,'22023',null,'concepto obligatorio');

-- Noviembre (03 al 30): solo lo cobrado, menos costos y gastos de Evalia.
select throws_ok($q$select public.close_evalia_period('2026-11-03',100000,20000,gen_random_uuid())$q$,'23514',null,'no se cierra con prendas vendidas sin costo');
reset role;
insert into public.finance_size_cost_sheets(request_id,size_label,version,meters_per_color,units_per_color,colors,models_in_cut,items,fabric_price_cents,dozen_cost_cents,created_at,created_by)
 values(gen_random_uuid(),'L',1,3.5,20,1,1,'[]',2500,4800,'2026-11-20 10:00-04','b1090000-0000-4000-8000-000000000001');
set local role authenticated;
create temporary table p1 as select public.get_evalia_period_result() j;
select is((select j->'period'->>'start'||'/'||(j->'period'->>'end')||'/'||(j->'period'->>'ended')||'/'||(j->>'closed') from p1),'2026-11-03/2026-11-30/true/false','periodo abierto: del inicio al fin de noviembre');
select is((select j->'orders'->>'revenue_cents'||'/'||(j->'orders'->>'cost_cents')||'/'||(j->'orders'->>'pending_cents')||'/'||(j->'orders'->>'before_start_cents') from p1),'6000/4200/6000/5000',
 'pedidos: la mitad cobrada con su parte del costo; el pago de P0 queda fuera');
select is((select j->'fair'->>'cash_cents'||'/'||(j->'fair'->>'list_cents')||'/'||(j->'fair'->>'cost_cents')||'/'||(j->'fair'->>'units') from p1),'29000/30000/21600/30','feria con cierre del día: lo cobrado');
select is((select j->'fair'->>'open_units'||'/'||(j->'fair'->>'open_list_cents')||'/'||(j->'fair'->>'open_cost_cents') from p1),'7/3500/2800','feria sin cierre del día: a precio de lista, con el costo de la primera ficha de L');
select is((select j->'expenses'->>'evalia_cents'||'/'||(j->'expenses'->>'shared_cents')||'/'||(j->'expenses'->>'partner_share_cents')||'/'||(j->'expenses'->>'count') from p1),'58500/17000/4250/2',
 'gastos de Evalia: alquiler + 50 % de la luz; el anulado no cuenta');
select is((select (j->>'net_cents')::bigint from p1),-48600::bigint,'utilidad neta: pérdida');
select is((select j->'plan'->>'percent'||'/'||(j->'plan'->>'reserve_goal_cents')||'/'||(j->'plan'->'partners'->0->>'due_cents')||'/'||(j->'plan'->'partners'->1->>'due_cents') from p1),
 '40/58500/-4250/-4250','40 %, meta de reserva de un mes de pagos fijos (tienda + mitad de la luz) y cada socio debe su 25 % de la luz');
select is((select string_agg((x->>'category')||':'||(x->>'evalia_cents'),',') from p1,jsonb_array_elements(j->'plan'->'reserve_goal_items') x),
 'store:50000,power:8500','la meta lista cada pago fijo una sola vez con la parte de Evalia');
select throws_ok($q$select public.close_evalia_period('2026-12-01',100000,20000,gen_random_uuid())$q$,'23514',null,'solo se cierra el periodo abierto, en orden');
select throws_ok($q$select public.close_evalia_period('2026-11-03',100000,200000,gen_random_uuid())$q$,'22023',null,'la reserva no puede ser mayor que lo disponible');
select is(public.close_evalia_period('2026-11-03',100000,20000,'b1090000-0000-4000-8000-0000000000d1')-'period_start','{"replayed": false, "paid_cents": 0, "next_percent": 40}'::jsonb,'noviembre cerrado sin pago a socios');
select is(public.close_evalia_period('2026-11-03',100000,20000,'b1090000-0000-4000-8000-0000000000d1')->>'replayed','true','reintento del cierre del mes');
reset role;
select is((evalia_security.reserve_goal('2027-02-28')->>'cents')::bigint,0::bigint,'un pago fijo de hace más de tres meses ya no cuenta en la meta');
select is((select net_cents||'/'||loss_after_cents||'/'||reserve_after_cents||'/'||next_percent||'/'||(partners->0->>'carry_after_cents')||'/'||(partners->1->>'carry_after_cents') from public.finance_period_closes),
 '-48600/49300/20000/40/-4250/-4250','el cierre arrastra la pérdida confirmada sin los 700 de margen provisional, la reserva y lo que debe cada socio');
set local role authenticated;
select throws_ok($q$select public.record_evalia_expense('{"spent_on":"2026-11-28","concept":"Tarde","amount_cents":3000,"kind":"evalia"}',gen_random_uuid())$q$,'23514',null,'mes cerrado: no se anotan gastos');
select throws_ok($q$select public.void_evalia_expense((select (x->>'id')::uuid from jsonb_array_elements(public.list_evalia_expenses('2026-11-03')->'items') x where x->>'concept'='Luz'),'error')$q$,'23514',null,'mes cerrado: no se anulan gastos');
select throws_ok($q$select public.save_evalia_day_close('2026-11-25',1000,0,gen_random_uuid())$q$,'23514',null,'mes cerrado: no se cambia el cierre del día');
select is(public.list_evalia_expenses('2026-11-03')->'period'->>'closed','true','gastos de un periodo cerrado se ven como cerrados');

-- Cierre del día de diciembre: la ventana empieza en el periodo abierto (01-12).
reset role;
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs)
 values(gen_random_uuid(),'b1090000-0000-4000-8000-0000000000a1','b1090000-0000-4000-8000-000000000002','set_available',11,26,23,-3,11,5,now()-interval '1 hour',120);
update public.model_inventory set on_hand=23 where model_id='b1090000-0000-4000-8000-0000000000a1';
set local role authenticated;
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000002","session_id":"b1090000-0000-4000-8000-000000000012","aal":"aal1"}';
create temporary table d1 as select public.get_evalia_day_close() j;
select is((select j->'pending'->>'units'||'/'||(j->'pending'->>'list_cents')||'/'||(j->>'min_date')||'/'||(j->>'is_owner') from d1),'3/3000/2026-12-01/false','diciembre: 3 de A desde el 01-12');
select is((select ((j->'pending'->>'since')::timestamptz at time zone 'America/La_Paz')::date from d1),'2026-12-01'::date,'la ventana empieza con el periodo abierto');
select is((select j->'pending'->'models'->0->'cuts' from d1),'[2]'::jsonb,'cada venta indica su corte (sin costos)');
select throws_ok(format($q$select public.save_evalia_day_close(%L,1000,0,gen_random_uuid())$q$,((now() at time zone 'America/La_Paz')::date+1)),'22023',null,'sin cierres con fecha futura');
select throws_ok($q$select public.save_evalia_day_close('2026-12-19',3000,4000,gen_random_uuid())$q$,'22023',null,'el QR no puede ser mayor que el total');
select is(public.save_evalia_day_close('2026-12-19',3000,1000,'b1090000-0000-4000-8000-0000000000a1')-'fair_date','{"units": 3, "corrected": false, "replayed": false, "list_cents": 3000, "others_cents": 0, "others_units": 0}'::jsonb,'cierre del día guardado');
select is(public.save_evalia_day_close('2026-12-19',3000,1000,'b1090000-0000-4000-8000-0000000000a1')->>'replayed','true','reintento del cierre del día');
select throws_ok($q$select public.save_evalia_day_close('2026-12-19',3500,1000,gen_random_uuid())$q$,'42501',null,'corregir un cierre guardado es del propietario');
select throws_ok($q$select public.save_evalia_day_close('2026-12-18',3500,1000,gen_random_uuid())$q$,'22023',null,'no se anota una feria anterior al último cierre');
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000001","session_id":"b1090000-0000-4000-8000-000000000011","aal":"aal2"}';
select is(public.save_evalia_day_close('2026-12-19',3500,1000,gen_random_uuid())->>'corrected','true','el propietario corrige el dinero del cierre');
select is((public.get_evalia_day_close()->'last'->>'total_cents')::bigint,3500::bigint,'queda el monto corregido');

-- Socios y diciembre abierto: arrastra la pérdida y lo que debe cada socio.
select is(public.set_evalia_partner_names(array[' Ana ','Beto']),'["Ana", "Beto"]'::jsonb,'nombres de los socios sin espacios sobrantes');
select throws_ok($q$select public.set_evalia_partner_names(array['','Beto'])$q$,'22023',null,'cada socio necesita nombre');
create temporary table p2 as select public.get_evalia_period_result() j;
select is((select j->'period'->>'start'||'/'||(j->>'closed')||'/'||jsonb_array_length(j->'history') from p2),'2026-12-01/false/1','diciembre abierto con noviembre en el historial');
select is((select (j->>'net_cents')::bigint from p2),-100::bigint,'diciembre: pago de P1 + feria cobrada − costos − bolsas');
select is((select j->'plan'->>'loss_before_cents'||'/'||(j->'plan'->'partners'->0->>'carry_before_cents')||'/'||(j->'plan'->>'reserve_goal_cents')||'/'||(j->'plan'->'partners'->0->>'name') from p2),
 '49300/-4250/58500/Ana','arrastre de la pérdida y de lo que debe cada socio; la meta sigue con el último pago fijo de cada tipo');
select is(public.get_evalia_period_result('2026-11-03')->'close'->>'reserve_after_cents','20000','noviembre cerrado se lee tal como se guardó');
select throws_ok($q$select public.get_evalia_period_result('2026-10-01')$q$,'P0002',null,'periodo inexistente');
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000002","session_id":"b1090000-0000-4000-8000-000000000012","aal":"aal1"}';
select throws_ok($q$select public.void_evalia_expense(gen_random_uuid(),'error')$q$,'42501',null,'solo el propietario anula gastos');
select throws_ok($q$select public.close_evalia_cut('2026-11-07',gen_random_uuid())$q$,'42501',null,'solo el propietario cierra cortes');
select throws_ok($q$select public.set_evalia_partner_names(array['A','B'])$q$,'42501',null,'solo el propietario cambia los nombres');
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000001","session_id":"b1090000-0000-4000-8000-000000000011","aal":"aal2"}';
create temporary table e1 as select public.list_evalia_expenses() j;
select is((select jsonb_array_length(j->'items')||'/'||(j->>'can_void')||'/'||(j->'period'->>'open_start') from e1),'1/true/2026-12-01','gastos de diciembre');
select throws_ok(format($q$select public.void_evalia_expense(%L,'  ')$q$,(select j->'items'->0->>'id' from e1)),'22023',null,'anular exige motivo');
select is(public.void_evalia_expense((select (j->'items'->0->>'id')::uuid from e1),'Repetido')->>'replayed','false','gasto anulado');
select is(public.void_evalia_expense((select (j->'items'->0->>'id')::uuid from e1),'Repetido')->>'replayed','true','anular dos veces no cambia nada');
select is((public.get_evalia_period_result()->>'net_cents')::bigint,2900::bigint,'el gasto anulado deja de restar');
select throws_ok($q$select count(*) from public.finance_expenses$q$,'42501',null,'las tablas no se leen directamente');

-- Ajuste (19-12-2026): cerrar cuando decide el propietario, «en espera» y tallas de Evalia.
-- El corte 2 es el último: al cerrarlo con fin el 30-11, lo que queda y lo vendido en diciembre esperan la próxima llegada.
select is(public.close_evalia_cut('2026-11-07','b1090000-0000-4000-8000-0000000000c2','2026-11-30')-'cut_date','{"passed": 17, "end_date": "2026-11-30", "replayed": false, "to_number": null}'::jsonb,'cerrar el último corte: 17 prendas esperan la próxima llegada');
create temporary table c3 as select public.get_evalia_cuts() j;
select is((select x->>'status'||'/'||(x->>'sold')||'/'||(x->>'left')||'/'||(x->>'end_date') from c3,jsonb_array_elements(j->'cuts') x where x->>'number'='2'),'closed/7/0/2026-11-30','corte 2 cerrado con su fecha de fin');
select is((select j->'waiting'->>'in'||'/'||(j->'waiting'->>'sold')||'/'||(j->'waiting'->>'left') from c3),'17/3/14','en espera: 17 recibidas, 3 vendidas en diciembre, 14 quedan');
select is((select j->>'settings_lock' from c3),'Ya hay un mes cerrado','el inicio y las tallas quedan fijos con el primer cierre');
reset role;
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs)
 values(gen_random_uuid(),'b1090000-0000-4000-8000-0000000000a1','b1090000-0000-4000-8000-000000000002','add',12,23,35,12,23,6,now()-interval '30 minutes',null);
update public.model_inventory set on_hand=35 where model_id='b1090000-0000-4000-8000-0000000000a1';
set local role authenticated;
create temporary table c4 as select public.get_evalia_cuts() j;
select is((select x->>'in'||'/'||(x->>'carried_in')||'/'||(x->>'sold')||'/'||(x->>'left') from c4,jsonb_array_elements(j->'cuts') x where x->>'number'='3'),'29/17/3/26','la llegada nueva abre el corte 3 y recibe lo que esperaba');
select is((select j->'waiting'->>'left' from c4),'0','nada queda en espera');

-- Regla real: solo M es de Evalia. B (talla L) sale de cortes, cierre del día y mes.
select throws_ok($q$select public.set_evalia_owned_sizes(array['M'])$q$,'23514',null,'con cierres guardados las tallas ya no cambian');
reset role;
update public.finance_settings set evalia_sizes=array['M'];
-- Pedido mixto P2: 6 de A (60 Bs) y 6 de B (30 Bs), con un pago de 45 Bs. Feria: 1 de B después del conteo de A.
insert into public.orders(id,customer_id,status,confirmed_at) values
 ('b1090000-0000-4000-8000-0000000000f4','b1090000-0000-4000-8000-000000000031','active',now()-interval '2 hours');
insert into public.order_lines(order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1090000-0000-4000-8000-0000000000f4','b1090000-0000-4000-8000-0000000000a1',6,0,6,120,60),('b1090000-0000-4000-8000-0000000000f4','b1090000-0000-4000-8000-0000000000b1',6,0,6,60,30);
insert into public.payment_reports(request_id,order_id,amount_bs,status,origin,approved_at,approved_by) values
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000f4',45,'approved','admin',now()-interval '1 hour','b1090000-0000-4000-8000-000000000002');
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs)
 values(gen_random_uuid(),'b1090000-0000-4000-8000-0000000000b1','b1090000-0000-4000-8000-000000000002','set_available',2,3,2,-1,2,4,now()-interval '20 minutes',60);
update public.model_inventory set on_hand=2 where model_id='b1090000-0000-4000-8000-0000000000b1';
delete from public.finance_day_closes where fair_date='2026-12-19';
set local role authenticated;
create temporary table c5 as select public.get_evalia_cuts() j;
select is((select j->'owned_sizes' from c5),'["M"]'::jsonb,'solo M es de Evalia');
select is((select count(*)::integer from c5,jsonb_array_elements(j->'cuts') x,jsonb_array_elements(x->'models') m where m->>'size'<>'M'),0,'los cortes solo tienen talla M');
create temporary table d2 as select public.get_evalia_day_close() j;
select is((select j->'pending'->>'units'||'/'||(j->'others'->>'units')||'/'||(j->'others'->>'list_cents') from d2),'3/1/500','cierre del día: 3 de M para Evalia y 1 de otra talla como sugerencia');
select throws_ok($q$select public.save_evalia_day_close('2026-12-19',3500,0,gen_random_uuid(),4000)$q$,'22023',null,'lo de otras tallas no supera el total');
select is(public.save_evalia_day_close('2026-12-19',3500,1000,'b1090000-0000-4000-8000-0000000000a2',500)-'fair_date','{"units": 3, "corrected": false, "replayed": false, "list_cents": 3000, "others_cents": 500, "others_units": 1}'::jsonb,'cierre del día con la parte de otras tallas');
create temporary table p3 as select public.get_evalia_period_result() j;
select is((select j->'fair'->>'cash_cents'||'/'||(j->'fair'->>'others_cents')||'/'||(j->'fair'->>'total_cents') from p3),'3000/500/3500','para Evalia cuenta el total menos lo de otras tallas');
select is((select j->'orders'->>'revenue_cents'||'/'||(j->'orders'->>'pending_cents')||'/'||(j->'orders'->>'mixed_orders') from p3),'9000/3000/1','pedido mixto: solo la parte M y la misma proporción del pago');

-- Inicio y tallas: fijos con cierres guardados; sin cierres (se borran solo en esta prueba) los cambia el propietario.
select throws_ok($q$select public.set_evalia_cuts_start('2026-12-01')$q$,'23514',null,'con cierres guardados el inicio ya no cambia');
reset role;
delete from public.finance_cut_closures; delete from public.finance_period_closes; delete from public.finance_day_closes;
set local role authenticated;
select throws_ok(format($q$select public.set_evalia_cuts_start(%L)$q$,(now() at time zone 'America/La_Paz')::date+1),'22023',null,'sin inicio en el futuro');
select throws_ok(format($q$select public.set_evalia_cuts_start(%L)$q$,(now() at time zone 'America/La_Paz')::date-91),'22023',null,'inicio hasta 90 días atrás');
select throws_ok(format($q$select public.set_evalia_cuts_start(%L)$q$,(now() at time zone 'America/La_Paz')::date-1),'23514',null,'no deja gastos anotados antes del inicio');
reset role;
delete from public.finance_expenses;
set local role authenticated;
select is(public.set_evalia_cuts_start((now() at time zone 'America/La_Paz')::date-1)->>'start_date',((now() at time zone 'America/La_Paz')::date-1)::text,'el propietario cambia el inicio de los cortes');
select is((public.get_evalia_cuts()->>'start_date')::date,(now() at time zone 'America/La_Paz')::date-1,'los cortes empiezan en la fecha nueva');
select throws_ok($q$select public.set_evalia_owned_sizes(array['  ',null])$q$,'22023',null,'al menos una talla');
select is(public.set_evalia_owned_sizes(array[' M ','L','M']),'["L", "M"]'::jsonb,'tallas de Evalia sin espacios ni repetidas');
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000002","session_id":"b1090000-0000-4000-8000-000000000012","aal":"aal1"}';
select throws_ok($q$select public.set_evalia_owned_sizes(array['M'])$q$,'42501',null,'solo el propietario elige las tallas');
select throws_ok($q$select public.set_evalia_cuts_start('2026-12-01')$q$,'42501',null,'solo el propietario cambia el inicio');
-- Ficha corregida el mismo día: cuenta como la primera para lo que llegó antes de tener ficha.
reset role;
insert into public.finance_size_cost_sheets(request_id,size_label,version,meters_per_color,units_per_color,colors,models_in_cut,items,fabric_price_cents,dozen_cost_cents,created_at,created_by)
 values(gen_random_uuid(),'L',2,3.5,20,1,1,'[]',2500,6000,'2026-11-20 15:00-04','b1090000-0000-4000-8000-000000000001');
select is(evalia_security.cut_lot_cost('L','2026-11-03'),6000::bigint,'sin ficha ese día: la vigente al terminar el primer día con ficha');
insert into public.finance_size_cost_sheets(request_id,size_label,version,meters_per_color,units_per_color,colors,models_in_cut,items,fabric_price_cents,dozen_cost_cents,created_at,created_by)
 values(gen_random_uuid(),'L',3,3.5,20,1,1,'[]',2500,7000,'2026-11-21 10:00-04','b1090000-0000-4000-8000-000000000001');
select is(evalia_security.cut_lot_cost('L','2026-11-03'),6000::bigint,'una ficha de otro día no cambia ese costo');
select is(evalia_security.cut_lot_cost('L','2026-11-21'),7000::bigint,'desde su día rige la ficha nueva');
-- Pedido confirmado antes de cargar el stock (después «Cargar llegada» el mismo día): sale de esa llegada. Solo lo que
-- nunca tuvo stock queda sin asignar. C: 6 vendidas y llegan 12. D: 8 vendidas y llegan 6.
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1090000-0000-4000-8000-0000000000c9','Blusa 109 C','M',120),('b1090000-0000-4000-8000-0000000000d9','Blusa 109 D','M',120);
insert into public.orders(id,customer_id,status,confirmed_at) values
 ('b1090000-0000-4000-8000-0000000000f9','b1090000-0000-4000-8000-000000000031','active',now()-interval '50 minutes');
insert into public.order_lines(order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1090000-0000-4000-8000-0000000000f9','b1090000-0000-4000-8000-0000000000c9',6,0,6,120,60),
 ('b1090000-0000-4000-8000-0000000000f9','b1090000-0000-4000-8000-0000000000d9',8,0,8,120,80);
insert into public.inventory_events(request_id,model_id,actor_id,operation,input_units,before_units,after_units,delta_units,available_after,resulting_version,created_at,price_dozen_bs) values
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000c9','b1090000-0000-4000-8000-000000000002','add',12,0,12,12,12,1,now()-interval '40 minutes',null),
 (gen_random_uuid(),'b1090000-0000-4000-8000-0000000000d9','b1090000-0000-4000-8000-000000000002','add',6,0,6,6,6,1,now()-interval '40 minutes',null);
update public.model_inventory set on_hand=12 where model_id='b1090000-0000-4000-8000-0000000000c9';
update public.model_inventory set on_hand=6 where model_id='b1090000-0000-4000-8000-0000000000d9';
create temporary table fl as select * from evalia_security.cut_flows() f
 where f.model_id in ('b1090000-0000-4000-8000-0000000000c9','b1090000-0000-4000-8000-0000000000d9');
select is((select string_agg(units||'/'||(lot_no is not null)||'/'||revenue_cents,',' order by lot_no nulls last) from fl
 where model_id='b1090000-0000-4000-8000-0000000000c9' and row_kind='alloc'),'6/true/6000','venta antes de cargar el stock: sale de esa llegada');
select is((select remaining from fl where model_id='b1090000-0000-4000-8000-0000000000c9' and row_kind='lot'),6,'de la llegada quedan 6, igual que el stock');
select is((select string_agg(units||'/'||(lot_no is not null)||'/'||revenue_cents,',' order by lot_no nulls last) from fl
 where model_id='b1090000-0000-4000-8000-0000000000d9' and row_kind='alloc'),'6/true/6000,2/false/2000','lo que nunca tuvo stock queda sin asignar');
-- El saldo de un modelo archivado antes del inicio no es una llegada.
insert into public.models(id,name,size_label,price_dozen_bs,is_active,archived_at,archived_by)
select 'b1090000-0000-4000-8000-0000000000e9','Blusa 109 histórica','M',120,false,
 evalia_security.bolivia_start(cuts_start_date)-interval '1 second','b1090000-0000-4000-8000-000000000001' from public.finance_settings;
update public.model_inventory set on_hand=72 where model_id='b1090000-0000-4000-8000-0000000000e9';
select is((select count(*) from evalia_security.cut_flows() where model_id='b1090000-0000-4000-8000-0000000000e9'),0::bigint,'archivo anterior sin actividad: no hay lote ni traspaso');
update public.models set archived_at=(select evalia_security.bolivia_start(cuts_start_date) from public.finance_settings)
 where id='b1090000-0000-4000-8000-0000000000e9';
select is((select remaining from evalia_security.cut_flows() where model_id='b1090000-0000-4000-8000-0000000000e9' and row_kind='lot'),72,'archivo justo al inicio: se conserva saldo');
update public.models set is_active=false,archived_at=now(),archived_by='b1090000-0000-4000-8000-000000000001'
 where id='b1090000-0000-4000-8000-0000000000c9';
select is((select sum(units) from evalia_security.cut_flows() where model_id='b1090000-0000-4000-8000-0000000000c9' and row_kind='alloc'),6::bigint,'archivo después de la venta: conserva pedido');
update public.models set archived_at=(select evalia_security.bolivia_start(cuts_start_date)-interval '1 day' from public.finance_settings)
 where id='b1090000-0000-4000-8000-0000000000c9';
select is((select remaining from evalia_security.cut_flows() where model_id='b1090000-0000-4000-8000-0000000000c9' and row_kind='lot'),6,'actividad posterior al archivo anterior: conserva llegada y venta');
reset role;
-- Pago al cerrar (20-12-2026): lo que corresponde a cada socio hasta el dinero libre; lo demás queda pendiente.
create temporary table demo_pay as select jsonb_build_object('keep_cents',600000,'partners',jsonb_build_array(
 jsonb_build_object('share_cents',200000,'due_cents',150000),jsonb_build_object('share_cents',200000,'due_cents',-5000))) p;
select is((select evalia_security.settle_payroll(p,900000)#>>'{partners,0,paid_cents}' from demo_pay),'150000','con dinero suficiente se paga lo que corresponde');
select is((select evalia_security.settle_payroll(p,900000)#>>'{partners,1,paid_cents}'||'/'||(evalia_security.settle_payroll(p,900000)#>>'{partners,1,carry_after_cents}') from demo_pay),
 '0/-5000','lo que debe un socio se descuenta el mes siguiente');
select is((select evalia_security.settle_payroll(p,90000)#>>'{partners,0,paid_cents}'||'/'||(evalia_security.settle_payroll(p,90000)#>>'{partners,0,carry_after_cents}') from demo_pay),
 '90000/60000','sin dinero suficiente se paga lo libre y el resto queda pendiente');
select is((select evalia_security.settle_payroll(jsonb_set(p,'{partners,1,due_cents}','50000'),100000)#>>'{partners,1,paid_cents}' from demo_pay),'25000','dos socios con dinero corto: en proporción');
select is((select evalia_security.settle_payroll(p,0)->>'keep_cents' from demo_pay),'600000','lo que queda en Evalia sale del reparto, no del dinero declarado');
select is((select evalia_security.settle_payroll(p,0)#>>'{partners,0,share_cents}' from demo_pay),'200000','el 20 % de cada socio no cambia con el dinero disponible');
select * from finish();
rollback;
