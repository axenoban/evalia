begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(19);
insert into auth.users(id,email) values
 ('b1040000-0000-4000-8000-000000000001','tallas-admin@example.invalid'),
 ('b1040000-0000-4000-8000-000000000002','tallas-seller@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1040000-0000-4000-8000-000000000001','operator'),('b1040000-0000-4000-8000-000000000002','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1040000-0000-4000-8000-000000000011','b1040000-0000-4000-8000-000000000001',now(),now(),'aal1'),
 ('b1040000-0000-4000-8000-000000000012','b1040000-0000-4000-8000-000000000002',now(),now(),'aal1');
insert into public.customers(id,name,whatsapp,delivery_preference) values
 ('b1040000-0000-4000-8000-000000000031','Cliente tallas','70010104','pickup');
insert into public.colors(id,name,hex_code) values('b1040000-0000-4000-8000-000000000041','Negro tallas','#000000');
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1040000-0000-4000-8000-000000000051','Clásico · pruebas','M',360),
 ('b1040000-0000-4000-8000-000000000052','Clásico · pruebas','2XL',420),
 ('b1040000-0000-4000-8000-000000000053','Agotado antiguo','M',360),
 ('b1040000-0000-4000-8000-000000000054','Agotado reciente','XL',360);
insert into public.model_colors(model_id,color_id) values
 ('b1040000-0000-4000-8000-000000000051','b1040000-0000-4000-8000-000000000041'),
 ('b1040000-0000-4000-8000-000000000052','b1040000-0000-4000-8000-000000000041');
update public.model_inventory set on_hand=48 where model_id in ('b1040000-0000-4000-8000-000000000051','b1040000-0000-4000-8000-000000000052');
update public.model_inventory set on_hand=12 where model_id='b1040000-0000-4000-8000-000000000054';
create function pg_temp.stk(id text) returns jsonb language sql as $$ select public.get_model_stock(id::uuid) $$;
create function pg_temp.ver(id text) returns bigint language sql as $$ select version from public.model_inventory where model_id=id::uuid $$;
-- El pedido se identifica por su cliente (el tercer argumento de create_evalia_order es la solicitud, no el pedido).
create function pg_temp.oid() returns uuid language sql as $$ select id from public.orders where customer_id='b1040000-0000-4000-8000-000000000031' $$;
create function pg_temp.pv() returns bigint language sql as $$ select preparation_version from public.orders where id=pg_temp.oid() $$;
create function pg_temp.ord() returns public.orders language sql as $$ select * from public.orders where id=pg_temp.oid() $$;

set local role authenticated;
set local request.jwt.claims='{"sub":"b1040000-0000-4000-8000-000000000001","session_id":"b1040000-0000-4000-8000-000000000011","aal":"aal1"}';
-- Stock nuevo: sin ingresos registrados no hay fecha; «Añadir» la marca. Corregir un error de carga no cuenta.
select is(pg_temp.stk('b1040000-0000-4000-8000-000000000051')->>'restocked_at',null,'sin ingresos no hay fecha de stock nuevo');
select lives_ok($q$select public.adjust_model_inventory('b1040000-0000-4000-8000-000000000051','add',12,pg_temp.ver('b1040000-0000-4000-8000-000000000051'),'b1040000-0000-4000-8000-000000000071')$q$,'añadir prendas a un modelo existente');
select isnt(pg_temp.stk('b1040000-0000-4000-8000-000000000051')->>'restocked_at',null,'añadir prendas registra la fecha de stock nuevo');
select is((pg_temp.stk('b1040000-0000-4000-8000-000000000051')->>'available')::int,60,'los campos de stock existentes no cambian');
select lives_ok($q$select public.adjust_model_inventory('b1040000-0000-4000-8000-000000000052','correct_published',60,pg_temp.ver('b1040000-0000-4000-8000-000000000052'),'b1040000-0000-4000-8000-000000000072')$q$,'corregir un error de carga');
select is(pg_temp.stk('b1040000-0000-4000-8000-000000000052')->>'restocked_at',null,'corregir un error de carga no cuenta como stock nuevo');

-- Avisos: un agotado sin movimiento reciente no se nombra; uno que se agotó hoy sí.
select lives_ok($q$select public.adjust_model_inventory('b1040000-0000-4000-8000-000000000054','physical_sale',12,pg_temp.ver('b1040000-0000-4000-8000-000000000054'),'b1040000-0000-4000-8000-000000000073')$q$,'vender en físico las últimas prendas');
select ok(exists(select 1 from jsonb_array_elements(public.get_evalia_alerts()->'out_of_stock_models') e where e->>'model_id'='b1040000-0000-4000-8000-000000000054'),'el modelo que se agotó hoy aparece en avisos');
select ok(not exists(select 1 from jsonb_array_elements(public.get_evalia_alerts()->'out_of_stock_models') e where e->>'model_id'='b1040000-0000-4000-8000-000000000053'),'un agotado sin movimiento en 24 horas no se repite en avisos');

-- Pedido mixto: M y 2XL (grupo XL).
select lives_ok($q$select public.create_evalia_order('b1040000-0000-4000-8000-000000000031',
 '[{"modelId":"b1040000-0000-4000-8000-000000000051","dozens":1,"extraColorIds":[],"expectedPrice":"360.00"},
   {"modelId":"b1040000-0000-4000-8000-000000000052","dozens":1,"extraColorIds":[],"expectedPrice":"420.00"}]','b1040000-0000-4000-8000-000000000061')$q$,'pedido con M y 2XL');

-- El vendedor marca cada grupo por separado; el pedido queda preparado al completar ambos.
set local request.jwt.claims='{"sub":"b1040000-0000-4000-8000-000000000002","session_id":"b1040000-0000-4000-8000-000000000012","aal":"aal1"}';
select lives_ok($q$select public.set_evalia_order_group_prepared(pg_temp.oid(),'M',true,pg_temp.pv())$q$,'el vendedor marca M preparado');
select ok((pg_temp.ord()).prepared_at is null and (pg_temp.ord()).prepared_groups ? 'M','solo M preparado: el pedido sigue pendiente');
select throws_ok($q$select public.set_evalia_order_group_prepared(pg_temp.oid(),'S',true,pg_temp.pv())$q$,'22023',null,'no acepta una talla que el pedido no tiene');
select throws_ok($q$select public.set_evalia_order_group_prepared(pg_temp.oid(),'XL',true,pg_temp.pv()-1)$q$,'40001',null,'rechaza una versión desactualizada');
select lives_ok($q$select public.set_evalia_order_group_prepared(pg_temp.oid(),'XL',true,pg_temp.pv())$q$,'el vendedor marca XL/2XL preparado');
select ok((pg_temp.ord()).prepared_at is not null,'con M y XL preparados el pedido queda preparado');
select is((select string_agg(size_group,',' order by version) from public.order_preparation_events where order_id=pg_temp.oid()),'M,XL','el historial guarda cada talla');
select throws_ok($q$select public.set_evalia_order_prepared(pg_temp.oid(),false,pg_temp.pv())$q$,'42501',null,'el vendedor no usa la marca del pedido completo');

-- Editar el pedido reinicia la preparación de todas las tallas.
reset role;
update public.orders set revision=revision+1 where id=pg_temp.oid();
select ok((pg_temp.ord()).prepared_at is null and (pg_temp.ord()).prepared_groups='{}'::jsonb,'editar el pedido reinicia todas las tallas');
select * from finish();
rollback;
