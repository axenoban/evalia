begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(25);
-- Propietario con MFA (aal2), administrador y vendedor sin MFA.
insert into auth.users(id,email) values
 ('b1050000-0000-4000-8000-000000000001','e105-owner@example.invalid'),
 ('b1050000-0000-4000-8000-000000000002','e105-operator@example.invalid'),
 ('b1050000-0000-4000-8000-000000000003','e105-seller@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1050000-0000-4000-8000-000000000001','owner'),('b1050000-0000-4000-8000-000000000002','operator'),
 ('b1050000-0000-4000-8000-000000000003','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1050000-0000-4000-8000-000000000011','b1050000-0000-4000-8000-000000000001',now(),now(),'aal2'),
 ('b1050000-0000-4000-8000-000000000012','b1050000-0000-4000-8000-000000000002',now(),now(),'aal1'),
 ('b1050000-0000-4000-8000-000000000013','b1050000-0000-4000-8000-000000000003',now(),now(),'aal1');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
 values('b1050000-0000-4000-8000-000000000021','b1050000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into public.customers(id,name,whatsapp) values
 ('b1050000-0000-4000-8000-000000000031','Cliente 105 Uno','70010501'),
 ('b1050000-0000-4000-8000-000000000032','Cliente 105 Dos','70010502');
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1050000-0000-4000-8000-000000000041','Blusa 105','M',380),
 ('b1050000-0000-4000-8000-000000000042','Vestido 105','XL',420),
 ('b1050000-0000-4000-8000-000000000043','Vestido 105','2XL',420);
-- XL: 18 prendas pendientes de entrega (pedidos 61 y 65) + 12 de venta física hoy; 60 en mano deja margen.
update public.model_inventory set on_hand=60 where model_id='b1050000-0000-4000-8000-000000000042';
-- Noviembre: 61 activo (M 12 + XL 6), 62 completado antiguo (2XL 12), 63 completado archivado como prueba (M 24),
-- 64 completado hoy (M 6) y 65 completado antiguo con un aviso de pago por revisar (XL 12).
insert into public.orders(id,customer_id,status,confirmed_at,completed_at,completed_by,completion_request_id,archived_at,archived_by,archive_reason) values
 ('b1050000-0000-4000-8000-000000000061','b1050000-0000-4000-8000-000000000031','active','2026-11-10T15:00:00Z',null,null,null,null,null,null),
 ('b1050000-0000-4000-8000-000000000062','b1050000-0000-4000-8000-000000000032','completed','2026-11-12T15:00:00Z','2026-11-13T15:00:00Z','b1050000-0000-4000-8000-000000000002','b1050000-0000-4000-8000-000000000091',null,null,null),
 ('b1050000-0000-4000-8000-000000000063','b1050000-0000-4000-8000-000000000031','completed','2026-11-14T15:00:00Z','2026-11-14T16:00:00Z','b1050000-0000-4000-8000-000000000002','b1050000-0000-4000-8000-000000000092','2026-11-14T17:00:00Z','b1050000-0000-4000-8000-000000000002','Registro de prueba o error'),
 ('b1050000-0000-4000-8000-000000000064','b1050000-0000-4000-8000-000000000032','completed','2026-11-15T15:00:00Z',now(),'b1050000-0000-4000-8000-000000000002','b1050000-0000-4000-8000-000000000093',null,null,null),
 ('b1050000-0000-4000-8000-000000000065','b1050000-0000-4000-8000-000000000031','completed','2026-11-16T15:00:00Z','2026-11-17T15:00:00Z','b1050000-0000-4000-8000-000000000002','b1050000-0000-4000-8000-000000000094',null,null,null);
insert into public.order_lines(order_id,model_id,quantity,dozen_count,extra_units,price_dozen_bs,subtotal_bs) values
 ('b1050000-0000-4000-8000-000000000061','b1050000-0000-4000-8000-000000000041',12,1,0,380,380),
 ('b1050000-0000-4000-8000-000000000061','b1050000-0000-4000-8000-000000000042',6,0,6,420,210),
 ('b1050000-0000-4000-8000-000000000062','b1050000-0000-4000-8000-000000000043',12,1,0,420,420),
 ('b1050000-0000-4000-8000-000000000063','b1050000-0000-4000-8000-000000000041',24,2,0,380,760),
 ('b1050000-0000-4000-8000-000000000064','b1050000-0000-4000-8000-000000000041',6,0,6,380,190),
 ('b1050000-0000-4000-8000-000000000065','b1050000-0000-4000-8000-000000000042',12,1,0,420,420);
insert into public.payment_reports(request_id,order_id,amount_bs,status,origin) values
 ('b1050000-0000-4000-8000-000000000071','b1050000-0000-4000-8000-000000000065',100,'pending','client');
insert into public.order_access_links(order_id,token_hash,issued_by) values
 ('b1050000-0000-4000-8000-000000000062',repeat('b',64),'b1050000-0000-4000-8000-000000000002');

set local role authenticated;
-- Venta física de 12 prendas XL hoy (administrador).
set local request.jwt.claims='{"sub":"b1050000-0000-4000-8000-000000000002","session_id":"b1050000-0000-4000-8000-000000000012","aal":"aal1"}';
select lives_ok($q$select public.adjust_model_inventory('b1050000-0000-4000-8000-000000000042','physical_sale',12,
 (select version from public.model_inventory where model_id='b1050000-0000-4000-8000-000000000042'),'b1050000-0000-4000-8000-000000000081')$q$,'venta física XL registrada');

-- Estadísticas (propietario).
set local request.jwt.claims='{"sub":"b1050000-0000-4000-8000-000000000001","session_id":"b1050000-0000-4000-8000-000000000011","aal":"aal2"}';
create temp table s on commit drop as select
 public.get_evalia_owner_stats('2026-11-01T04:00:00Z','2026-12-01T04:00:00Z') a,
 public.get_evalia_owner_stats('2026-11-01T04:00:00Z','2026-12-01T04:00:00Z','m') m,
 public.get_evalia_owner_stats('2026-11-01T04:00:00Z','2026-12-01T04:00:00Z','XL') x,
 public.get_evalia_owner_stats(now()-interval '1 day',now()+interval '1 day','XL') px,
 public.get_evalia_owner_stats(now()-interval '1 day',now()+interval '1 day','M') pm;
select is((select (a->'orders'->>'count')::int||'|'||(a->'orders'->>'units')||'|'||(a->'orders'->>'amount') from s),'4|48|1620.00','el pedido archivado como prueba no cuenta');
select is((select (a->>'excluded_tests')::int from s),1,'informa cuántos pedidos de prueba se excluyeron');
select is((select (m->'orders'->>'count')::int||'|'||(m->'orders'->>'units')||'|'||(m->'orders'->>'amount') from s),'2|18|570.00','filtro M: solo prendas M');
select is((select (x->'orders'->>'count')::int||'|'||(x->'orders'->>'units')||'|'||(x->'orders'->>'amount') from s),'3|30|1050.00','filtro XL incluye 2XL');
select is((select (m->'orders'->>'units')::int+(x->'orders'->>'units')::int from s),48,'M + XL/2XL suman el total de prendas');
select is((select m->'period'->>'size_group' from s),'M','el periodo informa el grupo de tallas normalizado');
select is((select string_agg(e->>'size'||':'||(e->>'group')||':'||(e->>'order_units'),',' order by e->>'size') from s,jsonb_array_elements(a->'sizes') e),
 '2XL:XL:12,M:M:18,XL:XL:18','por talla: pedidos por talla con su grupo');
select is((select e->'groups'->'M'->>'order_units'||'|'||(e->'groups'->'XL'->>'order_units') from s,jsonb_array_elements(a->'series') e where e->>'bucket'='2026-11-10'),
 '12|6','cada día separa prendas M y XL/2XL');
select is((select string_agg(e->>'name',',') from s,jsonb_array_elements(m->'models') e),'Blusa 105','ranking filtrado por talla');
select is((select (px->'physical'->>'units')::int||'|'||(pm->'physical'->>'units') from s),'12|0','ventas físicas por grupo de tallas');
select is((select e->>'physical_units' from s,jsonb_array_elements(px->'sizes') e where e->>'size'='XL'),'12','por talla incluye las ventas físicas');
select throws_ok($q$select public.get_evalia_owner_stats('2026-11-01T04:00:00Z','2026-12-01T04:00:00Z',repeat('X',21))$q$,'22023',null,'grupo de tallas inválido');
select is((select count(*)::int from public.export_evalia_orders('2026-11-01T04:00:00Z','2026-12-01T04:00:00Z')),5,'el detalle Excel excluye el pedido de prueba');

-- Archivar completados en un paso.
set local request.jwt.claims='{"sub":"b1050000-0000-4000-8000-000000000003","session_id":"b1050000-0000-4000-8000-000000000013","aal":"aal1"}';
select throws_ok($q$select public.archive_evalia_completed_orders(now(),'Completados')$q$,'42501',null,'el vendedor no archiva');
select is((select count(*)::int from public.orders where id::text like 'b1050000-%'),5,'el vendedor sigue leyendo pedidos (staff_read)');
set local request.jwt.claims='{"sub":"b1050000-0000-4000-8000-000000000002","session_id":"b1050000-0000-4000-8000-000000000012","aal":"aal1"}';
select is((select count(*)::int from public.orders where id::text like 'b1050000-%'),5,'el administrador sigue leyendo pedidos sin admin_read');
select throws_ok($q$select public.archive_evalia_completed_orders(now(),' ')$q$,'22023',null,'motivo obligatorio');
select throws_ok($q$select public.archive_evalia_completed_orders(now()+interval '1 day','Completados')$q$,'22023',null,'fecha límite futura rechazada');
select is(public.archive_evalia_completed_orders(now()-interval '1 day','Completados archivados'),1,'archiva solo completados anteriores al límite y sin pagos por revisar');
select is((select status||'|'||archive_reason||'|'||(archived_by::text) from public.orders where id='b1050000-0000-4000-8000-000000000062'),
 'completed|Completados archivados|b1050000-0000-4000-8000-000000000002','conserva el estado y registra quién y por qué');
select is((select count(*)::int from public.orders where id in ('b1050000-0000-4000-8000-000000000061','b1050000-0000-4000-8000-000000000064','b1050000-0000-4000-8000-000000000065') and archived_at is null),3,
 'activos, recientes y con pago por revisar quedan sin archivar');
select isnt((select revoked_at from public.order_access_links where order_id='b1050000-0000-4000-8000-000000000062'),null,'revoca el enlace del pedido archivado');
select is(public.archive_evalia_completed_orders(now()-interval '1 day','Completados archivados'),0,'repetir no vuelve a archivar');
reset role;
select is((select count(*)::int from pg_policies a join pg_policies b on b.schemaname=a.schemaname and b.tablename=a.tablename
 where a.schemaname='public' and a.policyname='admin_read' and b.policyname='staff_read'),0,'sin políticas de lectura duplicadas');
select * from finish();
rollback;
