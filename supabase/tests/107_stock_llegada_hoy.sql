begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(8);
-- «Stock ahora» (15-12-2026): el lote del personal informa las prendas que llegaron hoy (hora de Bolivia).
insert into auth.users(id,email) values
 ('b1070000-0000-4000-8000-000000000002','e107-operator@example.invalid'),
 ('b1070000-0000-4000-8000-000000000003','e107-seller@example.invalid'),
 ('b1070000-0000-4000-8000-000000000004','e107-sin-perfil@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1070000-0000-4000-8000-000000000002','operator'),('b1070000-0000-4000-8000-000000000003','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1070000-0000-4000-8000-000000000012','b1070000-0000-4000-8000-000000000002',now(),now(),'aal1'),
 ('b1070000-0000-4000-8000-000000000013','b1070000-0000-4000-8000-000000000003',now(),now(),'aal1'),
 ('b1070000-0000-4000-8000-000000000014','b1070000-0000-4000-8000-000000000004',now(),now(),'aal1');
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1070000-0000-4000-8000-000000000041','Blusa 107','M',380),
 ('b1070000-0000-4000-8000-000000000042','Vestido 107','XL',420);
update public.model_inventory set on_hand=12 where model_id='b1070000-0000-4000-8000-000000000041';

set local role authenticated;
set local request.jwt.claims='{"sub":"b1070000-0000-4000-8000-000000000002","session_id":"b1070000-0000-4000-8000-000000000012","aal":"aal1"}';
-- Blusa: tenía 12 en tienda y hoy llegan 24. Vestido: llegó ayer.
select lives_ok($q$select public.adjust_model_inventory('b1070000-0000-4000-8000-000000000041','add',24,
 (select version from public.model_inventory where model_id='b1070000-0000-4000-8000-000000000041'),'b1070000-0000-4000-8000-000000000051')$q$,'llegada de hoy');
select lives_ok($q$select public.adjust_model_inventory('b1070000-0000-4000-8000-000000000042','add',36,
 (select version from public.model_inventory where model_id='b1070000-0000-4000-8000-000000000042'),'b1070000-0000-4000-8000-000000000052')$q$,'llegada del vestido');
reset role;
update public.inventory_events set created_at=((now() at time zone 'America/La_Paz')::date::timestamp at time zone 'America/La_Paz')-interval '1 hour'
 where request_id='b1070000-0000-4000-8000-000000000052';
set local role authenticated;
-- Una venta física de hoy (registrar disponibles que baja) no es llegada.
select lives_ok($q$select public.adjust_model_inventory('b1070000-0000-4000-8000-000000000041','set_available',30,
 (select version from public.model_inventory where model_id='b1070000-0000-4000-8000-000000000041'),'b1070000-0000-4000-8000-000000000053')$q$,'venta física de hoy');
create temp table s107 on commit drop as
 select public.get_evalia_stock_batch(array['b1070000-0000-4000-8000-000000000041','b1070000-0000-4000-8000-000000000042']::uuid[]) s;
select is((select (s->'b1070000-0000-4000-8000-000000000041'->>'arrived_today')||'|'||(s->'b1070000-0000-4000-8000-000000000041'->>'available') from s107),
 '24|30','hoy llegaron 24 de los 30 libres; la venta física no cuenta como llegada');
select is((select s->'b1070000-0000-4000-8000-000000000042'->>'arrived_today' from s107),'0','lo que llegó ayer está en tienda');
select is((select (s->'b1070000-0000-4000-8000-000000000041')-'arrived_today' from s107),public.get_model_stock('b1070000-0000-4000-8000-000000000041'),
 'el resto del lote es la función canónica');

-- El vendedor también lo ve (su Resumen); sin perfil, denegado.
set local request.jwt.claims='{"sub":"b1070000-0000-4000-8000-000000000003","session_id":"b1070000-0000-4000-8000-000000000013","aal":"aal1"}';
select is((public.get_evalia_stock_batch(array['b1070000-0000-4000-8000-000000000041']::uuid[])->'b1070000-0000-4000-8000-000000000041'->>'arrived_today'),'24','el vendedor ve lo que llegó hoy');
set local request.jwt.claims='{"sub":"b1070000-0000-4000-8000-000000000004","session_id":"b1070000-0000-4000-8000-000000000014","aal":"aal1"}';
select throws_ok($q$select public.get_evalia_stock_batch(array['b1070000-0000-4000-8000-000000000041']::uuid[])$q$,'42501',null,'sin perfil, denegado');
reset role;
select * from finish();
rollback;
