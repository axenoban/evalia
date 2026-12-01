begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(7);
insert into auth.users(id,email) values ('b1010000-0000-4000-8000-000000000001','lote-admin@example.invalid');
insert into public.admin_profiles(user_id,role) values ('b1010000-0000-4000-8000-000000000001','operator');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1010000-0000-4000-8000-000000000011','b1010000-0000-4000-8000-000000000001',now(),now(),'aal1');
insert into public.customers(id,name,whatsapp,delivery_preference) values ('b1010000-0000-4000-8000-000000000021','Cliente lote','70010101','pickup');
insert into public.colors(id,name,hex_code) values('b1010000-0000-4000-8000-000000000031','Negro lote','#000000');
insert into public.models(id,name,size_label,price_dozen_bs) values ('b1010000-0000-4000-8000-000000000041','Lote','M',360);
insert into public.model_colors(model_id,color_id) values ('b1010000-0000-4000-8000-000000000041','b1010000-0000-4000-8000-000000000031');
update public.model_inventory set on_hand=60 where model_id='b1010000-0000-4000-8000-000000000041';

select ok(not has_function_privilege('anon','public.get_evalia_orders_status(uuid[])','EXECUTE'),'anon no puede leer el estado de pedidos');
select is((select prosecdef from pg_proc where oid='public.get_evalia_orders_status(uuid[])'::regprocedure),false,'es SECURITY INVOKER (no amplía privilegios)');

set local role authenticated;
-- Sin perfil de personal: las funciones canónicas siguen negando el acceso.
set local request.jwt.claims='{"sub":"b1010000-0000-4000-8000-000000000099","aal":"aal1"}';
select throws_ok($q$select public.get_evalia_orders_status(array[gen_random_uuid()])$q$,'42501',null,'sin personal: acceso denegado');
set local request.jwt.claims='{"sub":"b1010000-0000-4000-8000-000000000001","session_id":"b1010000-0000-4000-8000-000000000011","aal":"aal1"}';
create temp table o on commit drop as
 select public.create_evalia_order('b1010000-0000-4000-8000-000000000021','[{"modelId":"b1010000-0000-4000-8000-000000000041","dozens":1,"extraColorIds":[],"expectedPrice":"360.00"}]','b1010000-0000-4000-8000-000000000051') id
 union all
 select public.create_evalia_order('b1010000-0000-4000-8000-000000000021','[{"modelId":"b1010000-0000-4000-8000-000000000041","dozens":2,"extraColorIds":[],"expectedPrice":"360.00"}]','b1010000-0000-4000-8000-000000000052');
create temp table s on commit drop as select public.get_evalia_orders_status(array(select id from o)) v;
select is((select count(*)::int from s,jsonb_object_keys(v)),2,'una sola llamada devuelve todos los pedidos de la página');
select ok((select bool_and(s.v->(o.id::text)->'finance'=public.get_evalia_order_finance(o.id)
  and s.v->(o.id::text)->'delivery'=public.get_evalia_order_delivery(o.id)) from s,o),'mismo resultado que las funciones individuales');
select throws_ok($q$select public.get_evalia_orders_status(array(select gen_random_uuid() from generate_series(1,101)))$q$,'22023',null,'máximo 100 pedidos por llamada');
select throws_ok($q$select public.get_evalia_orders_status(array[null::uuid])$q$,'22023',null,'rechaza identificadores nulos');
reset role;
select * from finish();
rollback;
