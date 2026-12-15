-- QA · Flujo diario completo antes de publicar (15-12-2026).
-- Ejecutar SOLO en QA (proyecto uhxelvufyukvbqajroja), después de aplicar ahí la migración del paquete.
--   pedido → preparar → cobrar y entregar con medio de pago → aviso de pago por revisar →
--   llegada y conteo en lote → resumen del día → costo, ganancia y ritmo de venta (propietario).
-- No deja datos: termina SIEMPRE con un error intencional «QA flujo diario: …» que deshace toda la
-- transacción (también si un paso falla antes). El mensaje del error es el informe:
--   «QA flujo diario: 14/14 OK» → listo para publicar; cualquier otro resultado lista los pasos fallidos.
-- Las comprobaciones del resumen son relativas a una línea base tomada al inicio: QA puede tener datos reales.
begin;
create temp table qa_flujo(k int primary key,paso text not null,ok boolean not null,detalle text) on commit drop;
create temp table qa_ids(clave text primary key,id uuid) on commit drop;
create temp table qa_base(d jsonb) on commit drop;
create function pg_temp.qa_check(p_k int,p_paso text,p_got text,p_want text) returns void language sql as $$
 insert into qa_flujo values(p_k,p_paso,p_got is not distinct from p_want,
  'obtenido '||coalesce(p_got,'(nulo)')||' · esperado '||coalesce(p_want,'(nulo)'))
$$;
create function pg_temp.qa_as(p_user uuid,p_session uuid,p_aal text) returns void language plpgsql as $$
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'session_id',p_session,'aal',p_aal)::text,true);
 execute 'set local role authenticated';
end $$;
create function pg_temp.qa_metodo(p_summary jsonb,p_method text) returns numeric language sql as $$
 select coalesce((select (e->>'amount')::numeric from jsonb_array_elements(p_summary->'payments'->'by_method') e where e->>'method'=p_method),0)
$$;

-- Preparación (como postgres): administrador temporal, propietario existente con sesión MFA temporal,
-- cliente y dos modelos con stock. Todo se deshace al final.
do $$
declare v_owner uuid;
begin
 insert into auth.users(id,email) values('9a0d0000-0000-4000-8000-000000000002','qa-flujo-operador@example.invalid');
 insert into public.admin_profiles(user_id,role) values('9a0d0000-0000-4000-8000-000000000002','operator');
 insert into auth.sessions(id,user_id,created_at,updated_at,aal)
  values('9a0d0000-0000-4000-8000-000000000012','9a0d0000-0000-4000-8000-000000000002',now(),now(),'aal1');
 select user_id into v_owner from public.admin_profiles where role='owner' order by user_id limit 1;
 if v_owner is null then
  v_owner:='9a0d0000-0000-4000-8000-000000000001';
  insert into auth.users(id,email) values(v_owner,'qa-flujo-propietario@example.invalid');
  insert into public.admin_profiles(user_id,role) values(v_owner,'owner');
 end if;
 insert into auth.sessions(id,user_id,created_at,updated_at,aal) values('9a0d0000-0000-4000-8000-000000000011',v_owner,now(),now(),'aal2');
 if not exists(select 1 from auth.mfa_factors where user_id=v_owner and status='verified') then
  insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
   values('9a0d0000-0000-4000-8000-000000000021',v_owner,'totp','verified',now(),now());
 end if;
 insert into qa_ids values('owner',v_owner);
 insert into public.customers(id,name,whatsapp) values('9a0d0000-0000-4000-8000-000000000031','QA flujo diario','69990001');
 insert into public.models(id,name,size_label,price_dozen_bs) values
  ('9a0d0000-0000-4000-8000-000000000041','QA flujo blusa','M',380),
  ('9a0d0000-0000-4000-8000-000000000042','QA flujo vestido','XL',420);
 update public.model_inventory set on_hand=60 where model_id='9a0d0000-0000-4000-8000-000000000041';
 update public.model_inventory set on_hand=30 where model_id='9a0d0000-0000-4000-8000-000000000042';
end $$;

-- 1) Administrador: línea base, dos pedidos y preparación.
do $$
declare v_base jsonb; v_a uuid; v_b uuid; v_ver bigint;
begin
 perform pg_temp.qa_as('9a0d0000-0000-4000-8000-000000000002','9a0d0000-0000-4000-8000-000000000012','aal1');
 v_base:=public.get_evalia_day_summary();
 perform public.create_evalia_order('9a0d0000-0000-4000-8000-000000000031',
  '[{"modelId":"9a0d0000-0000-4000-8000-000000000041","dozens":1,"extraColorIds":[]}]'::jsonb,'9a0d0000-0000-4000-8000-000000000051');
 perform public.create_evalia_order('9a0d0000-0000-4000-8000-000000000031',
  '[{"modelId":"9a0d0000-0000-4000-8000-000000000042","dozens":1,"extraColorIds":[]}]'::jsonb,'9a0d0000-0000-4000-8000-000000000052');
 select id into v_a from public.orders where request_id='9a0d0000-0000-4000-8000-000000000051';
 select id into v_b from public.orders where request_id='9a0d0000-0000-4000-8000-000000000052';
 select preparation_version into v_ver from public.orders where id=v_a;
 perform public.set_evalia_order_prepared(v_a,true,v_ver);
 select preparation_version into v_ver from public.orders where id=v_b;
 perform public.set_evalia_order_prepared(v_b,true,v_ver);
 execute 'reset role';
 insert into qa_ids values('a',v_a),('b',v_b);
 insert into qa_base values(v_base);
 perform pg_temp.qa_check(1,'Pedidos creados y preparados',
  (select count(*) filter (where prepared_at is not null)::text from public.orders where id in (v_a,v_b)),'2');
end $$;

-- 2) Cobro con medio de pago: sin medio se rechaza; con QR cobra y entrega; el reintento no duplica.
do $$
declare v_a uuid:=(select id from qa_ids where clave='a'); v_b uuid:=(select id from qa_ids where clave='b'); v_err text:='sin error';
begin
 perform pg_temp.qa_as('9a0d0000-0000-4000-8000-000000000002','9a0d0000-0000-4000-8000-000000000012','aal1');
 begin
  perform public.quick_evalia_checkout_with_method(v_a,'pay_deliver','9a0d0000-0000-4000-8000-000000000061',null,null,true,true);
 exception when others then v_err:=sqlstate;
 end;
 perform public.quick_evalia_checkout_with_method(v_a,'pay_deliver','9a0d0000-0000-4000-8000-000000000061','qr','QA',true,true);
 perform public.quick_evalia_checkout_with_method(v_a,'pay_deliver','9a0d0000-0000-4000-8000-000000000061','qr','QA',true,true);
 perform public.report_evalia_payment_with_method(v_b,100,'9a0d0000-0000-4000-8000-000000000063','cash','QA');
 execute 'reset role';
 perform pg_temp.qa_check(2,'Cobro sin medio rechazado',v_err,'22023');
 perform pg_temp.qa_check(3,'Cobro QR + entrega (un solo pago)',
  (select count(*)||'|'||min(method)||'|'||min(status)||'|'||min(amount_bs) from public.payment_reports where order_id=v_a),'1|qr|approved|380.00');
 perform pg_temp.qa_check(4,'Pedido A completado',(select status from public.orders where id=v_a),'completed');
 perform pg_temp.qa_check(5,'Aviso en efectivo por revisar',
  (select method||'|'||status from public.payment_reports where request_id='9a0d0000-0000-4000-8000-000000000063'),'cash|pending');
end $$;

-- 3) Stock en lote: llegada de 2 docenas M y conteo XL (de 18 libres quedan 12 → 6 vendidas en feria).
do $$
declare v_libres text;
begin
 perform pg_temp.qa_as('9a0d0000-0000-4000-8000-000000000002','9a0d0000-0000-4000-8000-000000000012','aal1');
 perform public.adjust_evalia_inventory_batch(jsonb_build_array(
  jsonb_build_object('model_id','9a0d0000-0000-4000-8000-000000000041','operation','add','units',24,
   'request_id','9a0d0000-0000-4000-8000-000000000074',
   'expected_version',(select version from public.model_inventory where model_id='9a0d0000-0000-4000-8000-000000000041')),
  jsonb_build_object('model_id','9a0d0000-0000-4000-8000-000000000042','operation','set_available','units',12,
   'request_id','9a0d0000-0000-4000-8000-000000000075',
   'expected_version',(select version from public.model_inventory where model_id='9a0d0000-0000-4000-8000-000000000042'))));
 v_libres:=(public.get_model_stock('9a0d0000-0000-4000-8000-000000000041')->>'available')||'|'||
  (public.get_model_stock('9a0d0000-0000-4000-8000-000000000042')->>'available');
 execute 'reset role';
 perform pg_temp.qa_check(6,'Llegada y conteo en un paso',v_libres,'72|12');
end $$;

-- 4) Resumen del día: diferencias contra la línea base.
do $$
declare v jsonb; b jsonb:=(select d from qa_base);
begin
 perform pg_temp.qa_as('9a0d0000-0000-4000-8000-000000000002','9a0d0000-0000-4000-8000-000000000012','aal1');
 v:=public.get_evalia_day_summary();
 execute 'reset role';
 perform pg_temp.qa_check(7,'Resumen: pedidos de hoy',
  ((v->'orders'->>'count')::int-(b->'orders'->>'count')::int)||'|'||((v->'orders'->>'units')::int-(b->'orders'->>'units')::int)||'|'||
  round((v->'orders'->>'amount')::numeric-(b->'orders'->>'amount')::numeric,2),'2|24|800.00');
 perform pg_temp.qa_check(8,'Resumen: cobros por medio',
  round(pg_temp.qa_metodo(v,'qr')-pg_temp.qa_metodo(b,'qr'),2)||'|'||round(pg_temp.qa_metodo(v,'cash')-pg_temp.qa_metodo(b,'cash'),2),'380.00|0.00');
 perform pg_temp.qa_check(9,'Resumen: por revisar, entregas y completados',
  ((v->>'payments_to_review')::int-(b->>'payments_to_review')::int)||'|'||
  ((v->'deliveries'->>'units')::int-(b->'deliveries'->>'units')::int)||'|'||((v->>'completed')::int-(b->>'completed')::int),'1|12|1');
 perform pg_temp.qa_check(10,'Resumen: venta física y llegadas',
  ((v->'physical'->>'units')::int-(b->'physical'->>'units')::int)||'|'||((v->'arrivals'->>'units')::int-(b->'arrivals'->>'units')::int),'6|24');
 perform pg_temp.qa_check(11,'Resumen: saldo pendiente y listos sin recoger',
  ((v->'pending'->>'orders')::int-(b->'pending'->>'orders')::int)||'|'||round((v->'pending'->>'amount')::numeric-(b->'pending'->>'amount')::numeric,2)||'|'||
  ((v->'ready'->>'orders')::int-(b->'ready'->>'orders')::int),'1|420.00|1');
end $$;

-- 5) Propietario: costo por docena, ganancia y ritmo de venta; el administrador no ve costos.
do $$
declare v jsonb; v_owner uuid:=(select id from qa_ids where clave='owner'); v_admin_costs int;
begin
 perform pg_temp.qa_as(v_owner,'9a0d0000-0000-4000-8000-000000000011','aal2');
 perform public.set_evalia_model_costs('[{"model_id":"9a0d0000-0000-4000-8000-000000000041","cost_dozen":240}]'::jsonb);
 v:=public.get_evalia_owner_stats(now()-interval '1 day',now()+interval '1 day');
 perform pg_temp.qa_as('9a0d0000-0000-4000-8000-000000000002','9a0d0000-0000-4000-8000-000000000012','aal1');
 select count(*) into v_admin_costs from public.model_costs;
 execute 'reset role';
 perform pg_temp.qa_check(12,'Ganancia del modelo con costo',
  (select (e->>'amount')||'|'||(e->>'cost')||'|'||(e->>'profit') from jsonb_array_elements(v->'profit'->'models') e where e->>'name'='QA flujo blusa'),
  '380.00|240.00|140.00');
 perform pg_temp.qa_check(13,'Ritmo de venta (pedidos + feria)',
  (select string_agg((e->>'name')||':'||(e->>'sold'),',' order by e->>'name') from jsonb_array_elements(v->'velocity'->'models') e where e->>'name' like 'QA flujo %'),
  'QA flujo blusa:12,QA flujo vestido:18');
 perform pg_temp.qa_check(14,'El administrador no ve costos',v_admin_costs::text,'0');
end $$;

-- Informe final y deshacer todo.
do $$
declare v_total int; v_ok int; v_fallos text;
begin
 select count(*),count(*) filter (where ok),string_agg(k||'. '||paso||' ('||detalle||')',E'\n' order by k) filter (where not ok)
  into v_total,v_ok,v_fallos from qa_flujo;
 raise exception 'QA flujo diario: %/% OK%',v_ok,v_total,coalesce(E'\nFALLAN:\n'||v_fallos,'');
end $$;
rollback;
