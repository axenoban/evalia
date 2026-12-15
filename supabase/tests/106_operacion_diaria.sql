begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(40);
-- Propietario con MFA (aal2), administrador y vendedor sin MFA.
insert into auth.users(id,email) values
 ('b1060000-0000-4000-8000-000000000001','e106-owner@example.invalid'),
 ('b1060000-0000-4000-8000-000000000002','e106-operator@example.invalid'),
 ('b1060000-0000-4000-8000-000000000003','e106-seller@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1060000-0000-4000-8000-000000000001','owner'),('b1060000-0000-4000-8000-000000000002','operator'),
 ('b1060000-0000-4000-8000-000000000003','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1060000-0000-4000-8000-000000000011','b1060000-0000-4000-8000-000000000001',now(),now(),'aal2'),
 ('b1060000-0000-4000-8000-000000000012','b1060000-0000-4000-8000-000000000002',now(),now(),'aal1'),
 ('b1060000-0000-4000-8000-000000000013','b1060000-0000-4000-8000-000000000003',now(),now(),'aal1');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
 values('b1060000-0000-4000-8000-000000000021','b1060000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into public.customers(id,name,whatsapp) values('b1060000-0000-4000-8000-000000000031','Cliente 106','70010601');
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1060000-0000-4000-8000-000000000041','Blusa 106','M',380),
 ('b1060000-0000-4000-8000-000000000042','Vestido 106','XL',420);
update public.model_inventory set on_hand=60 where model_id='b1060000-0000-4000-8000-000000000041';
update public.model_inventory set on_hand=30 where model_id='b1060000-0000-4000-8000-000000000042';

set local role authenticated;
set local request.jwt.claims='{"sub":"b1060000-0000-4000-8000-000000000002","session_id":"b1060000-0000-4000-8000-000000000012","aal":"aal1"}';
-- Línea base del saldo pendiente global (la base puede traer pedidos abiertos de otros datos).
create temp table base106 on commit drop as select public.get_evalia_day_summary() d;
-- Pedido A: 1 docena M (Bs 380). Pedido B: 1 docena XL (Bs 420).
select lives_ok($q$select public.create_evalia_order('b1060000-0000-4000-8000-000000000031','[{"modelId":"b1060000-0000-4000-8000-000000000041","dozens":1,"extraColorIds":[]}]'::jsonb,'b1060000-0000-4000-8000-000000000051')$q$,'pedido A');
select lives_ok($q$select public.create_evalia_order('b1060000-0000-4000-8000-000000000031','[{"modelId":"b1060000-0000-4000-8000-000000000042","dozens":1,"extraColorIds":[]}]'::jsonb,'b1060000-0000-4000-8000-000000000052')$q$,'pedido B');
create temp table o106 on commit drop as select
 (select id from public.orders where request_id='b1060000-0000-4000-8000-000000000051') a,
 (select id from public.orders where request_id='b1060000-0000-4000-8000-000000000052') b;

-- 1) Medio de pago.
select throws_ok($q$select public.quick_evalia_checkout_with_method((select a from o106),'pay_deliver','b1060000-0000-4000-8000-000000000061',null,null,true,true)$q$,'22023',null,'cobro sin medio de pago rechazado');
select throws_ok($q$select public.quick_evalia_checkout_with_method((select a from o106),'pay_deliver','b1060000-0000-4000-8000-000000000061','tarjeta',null,true,true)$q$,'22023',null,'medio desconocido rechazado');
select throws_ok($q$select public.quick_evalia_checkout_with_method((select a from o106),'deliver','b1060000-0000-4000-8000-000000000062','cash',null,false,true)$q$,'22023',null,'la entrega sola no lleva medio');
select is((select count(*)::int from public.order_quick_actions where order_id=(select a from o106)),0,'los rechazos no dejan movimientos');
select lives_ok($q$select public.quick_evalia_checkout_with_method((select a from o106),'pay_deliver','b1060000-0000-4000-8000-000000000061','cash','Feria',true,true)$q$,'cobro y entrega en efectivo');
select is((select method||'|'||status||'|'||amount_bs from public.payment_reports where order_id=(select a from o106)),'cash|approved|380.00','el pago guarda el medio');
select lives_ok($q$select public.quick_evalia_checkout_with_method((select a from o106),'pay_deliver','b1060000-0000-4000-8000-000000000061','cash','Feria',true,true)$q$,'reintento idéntico');
select throws_ok($q$select public.quick_evalia_checkout_with_method((select a from o106),'pay_deliver','b1060000-0000-4000-8000-000000000061','qr','Feria',true,true)$q$,'23505',null,'reintento con otro medio rechazado');
select is((select count(*)::int||'|'||min(method) from public.payment_reports where order_id=(select a from o106)),'1|cash','un solo pago, medio intacto');
select throws_ok($q$select public.report_evalia_payment_with_method((select b from o106),100,'b1060000-0000-4000-8000-000000000063',null)$q$,'22023',null,'aviso sin medio rechazado');
select lives_ok($q$select public.report_evalia_payment_with_method((select b from o106),100,'b1060000-0000-4000-8000-000000000063','transfer','Banco')$q$,'aviso por transferencia');
select is((select method||'|'||status from public.payment_reports where request_id='b1060000-0000-4000-8000-000000000063'),'transfer|pending','el aviso queda por revisar con su medio');
reset role;
select is(evalia_security.payment_method_of(null,'client'),'qr','comprobante del cliente cuenta como QR');
select is(evalia_security.payment_method_of(null,'admin'),'unknown','pago anterior sin dato');
-- Pago del cliente aprobado hoy en el pedido B (sin medio: se informa como QR).
insert into public.payment_reports(request_id,order_id,amount_bs,status,origin,approved_at,approved_by)
 values('b1060000-0000-4000-8000-000000000065',(select b from o106),50,'approved','client',now(),'b1060000-0000-4000-8000-000000000002');
set local role authenticated;

-- 2) Stock en lote (todo o nada).
set local request.jwt.claims='{"sub":"b1060000-0000-4000-8000-000000000003","session_id":"b1060000-0000-4000-8000-000000000013","aal":"aal1"}';
select throws_ok($q$select public.adjust_evalia_inventory_batch('[]'::jsonb)$q$,'42501',null,'el vendedor no carga stock en lote');
select throws_ok($q$select public.get_evalia_day_summary()$q$,'42501',null,'el vendedor no ve el cierre del día');
select throws_ok($q$select public.quick_evalia_checkout_with_method((select b from o106),'pay','b1060000-0000-4000-8000-000000000066','cash',null,true,false)$q$,'42501',null,'el vendedor no cobra');
set local request.jwt.claims='{"sub":"b1060000-0000-4000-8000-000000000002","session_id":"b1060000-0000-4000-8000-000000000012","aal":"aal1"}';
select throws_ok(format($q$select public.adjust_evalia_inventory_batch('[{"model_id":"%s","operation":"add","units":12,"expected_version":0,"request_id":"b1060000-0000-4000-8000-000000000071"},{"model_id":"%s","operation":"add","units":12,"expected_version":0,"request_id":"b1060000-0000-4000-8000-000000000072"}]')$q$,
 'b1060000-0000-4000-8000-000000000041','b1060000-0000-4000-8000-000000000041'),'22023',null,'un modelo no se repite en el lote');
select throws_ok(format($q$select public.adjust_evalia_inventory_batch('[{"model_id":"%s","operation":"correct_published","units":12,"expected_version":0,"request_id":"b1060000-0000-4000-8000-000000000073"}]')$q$,
 'b1060000-0000-4000-8000-000000000041'),'22023',null,'solo añadir o registrar disponibles');
select lives_ok(format($q$select public.adjust_evalia_inventory_batch(jsonb_build_array(
 jsonb_build_object('model_id','%1$s','operation','add','units',24,'request_id','b1060000-0000-4000-8000-000000000074',
  'expected_version',(select version from public.model_inventory where model_id='%1$s')),
 jsonb_build_object('model_id','%2$s','operation','set_available','units',12,'request_id','b1060000-0000-4000-8000-000000000075',
  'expected_version',(select version from public.model_inventory where model_id='%2$s'))))$q$,
 'b1060000-0000-4000-8000-000000000041','b1060000-0000-4000-8000-000000000042'),'llegada M y conteo XL en un paso');
select is((select (public.get_model_stock('b1060000-0000-4000-8000-000000000041')->>'available')||'|'||(public.get_model_stock('b1060000-0000-4000-8000-000000000042')->>'available')),'72|12','M +24 libres; XL queda en 12 libres');
select is((select -delta_units from public.inventory_events where request_id='b1060000-0000-4000-8000-000000000075'),6,'la baja del conteo es venta física');
select throws_ok(format($q$select public.adjust_evalia_inventory_batch(jsonb_build_array(
 jsonb_build_object('model_id','%1$s','operation','add','units',12,'request_id','b1060000-0000-4000-8000-000000000076',
  'expected_version',(select version from public.model_inventory where model_id='%1$s')),
 jsonb_build_object('model_id','%2$s','operation','set_available','units',12,'request_id','b1060000-0000-4000-8000-000000000077','expected_version',0)))$q$,
 'b1060000-0000-4000-8000-000000000041','b1060000-0000-4000-8000-000000000042'),'40001',null,'una versión vieja rechaza todo el lote');
select is((public.get_model_stock('b1060000-0000-4000-8000-000000000041')->>'available'),'72','nada del lote fallido quedó guardado');

-- 3) Resumen del día (administrador).
create temp table d106 on commit drop as select public.get_evalia_day_summary() d;
select is((select (d->'orders'->>'count')||'|'||(d->'orders'->>'units')||'|'||(d->'orders'->>'amount') from d106),'2|24|800.00','pedidos de hoy');
select is((select string_agg((e->>'method')||':'||(e->>'amount'),',' order by e->>'method') from d106,jsonb_array_elements(d->'payments'->'by_method') e),
 'cash:380.00,qr:50.00','cobros aprobados por medio (cliente = QR)');
select is((select (d106.d->'deliveries'->>'orders')||'|'||(d106.d->'deliveries'->>'units')||'|'||(d106.d->>'completed')||'|'||
 ((d106.d->>'payments_to_review')::int-(base106.d->>'payments_to_review')::int) from d106,base106),'1|12|1|1','entregas, completados y pagos por revisar');
select is((select (d->'physical'->>'units')||'|'||(d->'arrivals'->>'units')||'|'||(d->'arrivals'->'groups'->>'M') from d106),'6|24|24','ventas físicas y llegadas de hoy');
select is((select ((d106.d->'pending'->>'orders')::int-(base106.d->'pending'->>'orders')::int)||'|'||
 ((d106.d->'pending'->>'amount')::numeric-(base106.d->'pending'->>'amount')::numeric) from d106,base106),'1|370.00','saldo pendiente: 420 − 50');
select throws_ok($q$select public.get_evalia_day_summary(((now() at time zone 'America/La_Paz')::date+2))$q$,'22023',null,'no hay resumen de días futuros');

-- 4) Costo por modelo: solo el propietario lo ve y lo escribe.
select throws_ok(format($q$select public.set_evalia_model_costs('[{"model_id":"%s","cost_dozen":240}]')$q$,'b1060000-0000-4000-8000-000000000041'),'42501',null,'el administrador no escribe costos');
set local request.jwt.claims='{"sub":"b1060000-0000-4000-8000-000000000001","session_id":"b1060000-0000-4000-8000-000000000011","aal":"aal2"}';
select throws_ok(format($q$select public.set_evalia_model_costs('[{"model_id":"%s","cost_dozen":-1}]')$q$,'b1060000-0000-4000-8000-000000000041'),'22023',null,'costo negativo rechazado');
select is(public.set_evalia_model_costs(format('[{"model_id":"%s","cost_dozen":240},{"model_id":"%s","cost_dozen":null}]','b1060000-0000-4000-8000-000000000041','b1060000-0000-4000-8000-000000000042')::jsonb),2,'el propietario fija y borra costos');
select is((select count(*)::int from public.model_costs where model_id::text like 'b1060000-%'),1,'el propietario lee sus costos');
set local request.jwt.claims='{"sub":"b1060000-0000-4000-8000-000000000002","session_id":"b1060000-0000-4000-8000-000000000012","aal":"aal1"}';
select is((select count(*)::int from public.model_costs),0,'el administrador no ve costos');

-- 5) Estadísticas: ganancia y ritmo de venta (propietario).
set local request.jwt.claims='{"sub":"b1060000-0000-4000-8000-000000000001","session_id":"b1060000-0000-4000-8000-000000000011","aal":"aal2"}';
create temp table s106 on commit drop as select public.get_evalia_owner_stats(now()-interval '1 day',now()+interval '1 day') s;
select is((select (s->'profit'->>'revenue')||'|'||(s->'profit'->>'cost')||'|'||(s->'profit'->>'units_without_cost')||'|'||(s->'profit'->>'models_without_cost') from s106),
 '380.00|240.00|18|1','ganancia solo con modelos que tienen costo');
select is((select string_agg((e->>'name')||':'||(e->>'sold'),',' order by e->>'name') from s106,jsonb_array_elements(s->'velocity'->'models') e where e->>'name' like '%106'),
 'Blusa 106:12,Vestido 106:18','ritmo de venta: pedidos + ventas físicas por modelo');
select is((select (e->>'days_left') from s106,jsonb_array_elements(s->'velocity'->'models') e where e->>'name'='Blusa 106'),'6','días estimados para agotar lo libre');
reset role;
select * from finish();
rollback;
