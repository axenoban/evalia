begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(25);
insert into auth.users(id,email) values
 ('b1020000-0000-4000-8000-000000000001','mejoras-admin@example.invalid'),
 ('b1020000-0000-4000-8000-000000000002','mejoras-seller@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1020000-0000-4000-8000-000000000001','operator'),('b1020000-0000-4000-8000-000000000002','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1020000-0000-4000-8000-000000000011','b1020000-0000-4000-8000-000000000001',now(),now(),'aal1'),
 ('b1020000-0000-4000-8000-000000000012','b1020000-0000-4000-8000-000000000002',now(),now(),'aal1');
insert into public.customers(id,name,whatsapp,delivery_preference) values
 ('b1020000-0000-4000-8000-000000000021','Cliente mejoras','70010201','pickup'),
 ('b1020000-0000-4000-8000-000000000022','Otra cliente','70010202','pickup'),
 ('b1020000-0000-4000-8000-000000000023','Sin compras','70010203','pickup');
insert into public.colors(id,name,hex_code) values('b1020000-0000-4000-8000-000000000031','Negro mejoras','#000000');
insert into public.models(id,name,size_label,price_dozen_bs) values
 ('b1020000-0000-4000-8000-000000000041','Blusa mejoras','M',360),
 ('b1020000-0000-4000-8000-000000000042','Escaso mejoras','L',360);
insert into public.model_colors(model_id,color_id) values
 ('b1020000-0000-4000-8000-000000000041','b1020000-0000-4000-8000-000000000031'),
 ('b1020000-0000-4000-8000-000000000042','b1020000-0000-4000-8000-000000000031');
update public.model_inventory set on_hand=60 where model_id='b1020000-0000-4000-8000-000000000041';
update public.model_inventory set on_hand=6 where model_id='b1020000-0000-4000-8000-000000000042';

select ok(not has_function_privilege('anon','public.client_evalia_customer_payment(text,uuid,numeric,text,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.request_evalia_customer_link(text)','EXECUTE')
 and not has_function_privilege('anon','public.get_evalia_customer_insights()','EXECUTE')
 and not has_function_privilege('anon','public.get_evalia_customer_history(uuid)','EXECUTE')
 and not has_function_privilege('anon','public.get_evalia_alerts()','EXECUTE'),'anon no ejecuta ninguna función nueva');
select ok((select bool_and(not prosecdef) from pg_proc where oid in ('public.get_evalia_customer_insights()'::regprocedure,
 'public.get_evalia_customer_history(uuid)'::regprocedure,'public.get_evalia_alerts()'::regprocedure)),'perfil, historial y alertas son SECURITY INVOKER');

set local role authenticated;
set local request.jwt.claims='{"sub":"b1020000-0000-4000-8000-000000000001","session_id":"b1020000-0000-4000-8000-000000000011","aal":"aal1"}';
select is(public.issue_evalia_customer_link('b1020000-0000-4000-8000-000000000021',repeat('c3',32)),1,'enlace personal emitido');
create temp table o(id uuid,customer uuid) on commit drop;
insert into o select public.create_evalia_order('b1020000-0000-4000-8000-000000000021','[{"modelId":"b1020000-0000-4000-8000-000000000041","dozens":1,"extraColorIds":[],"expectedPrice":"360.00"}]','b1020000-0000-4000-8000-000000000051'),'b1020000-0000-4000-8000-000000000021';
insert into o select public.create_evalia_order('b1020000-0000-4000-8000-000000000022','[{"modelId":"b1020000-0000-4000-8000-000000000041","dozens":1,"extraColorIds":[],"expectedPrice":"360.00"}]','b1020000-0000-4000-8000-000000000052'),'b1020000-0000-4000-8000-000000000022';
select throws_ok($q$select public.client_evalia_customer_payment(repeat('c3',32),gen_random_uuid(),100,'receipts/x',gen_random_uuid())$q$,'42501',null,'el panel no llama al aviso del cliente');
reset role;

-- Comprobantes ya cargados en el depósito privado (la ruta del servidor los sube antes de llamar a la base).
insert into storage.objects(bucket_id,name)
 select 'evalia-receipts','receipts/'||o.id||'/b1020000-0000-4000-8000-00000000010'||g||'.jpg' from o,generate_series(0,6) g
 where o.customer='b1020000-0000-4000-8000-000000000021';
create temp table mine on commit drop as select id from o where customer='b1020000-0000-4000-8000-000000000021';
create temp table other on commit drop as select id from o where customer='b1020000-0000-4000-8000-000000000022';
grant select on mine,other to service_role;

set local role service_role;
select throws_ok(format($q$select public.client_evalia_customer_payment(repeat('c3',32),%L,100,%L,'b1020000-0000-4000-8000-000000000199')$q$,
 (select id from mine),'receipts/'||(select id from mine)||'/b1020000-0000-4000-8000-000000000199.jpg'),'22023',null,'sin comprobante cargado no hay aviso');
select throws_ok(format($q$select public.client_evalia_customer_payment(repeat('c3',32),%L,100,%L,'b1020000-0000-4000-8000-000000000100')$q$,
 (select id from mine),'receipts/'||(select id from other)||'/b1020000-0000-4000-8000-000000000100.jpg'),'42501',null,'comprobante de otro pedido rechazado');
select throws_ok(format($q$select public.client_evalia_customer_payment(repeat('c3',32),%L,100,%L,'b1020000-0000-4000-8000-000000000100')$q$,
 (select id from other),'receipts/'||(select id from other)||'/b1020000-0000-4000-8000-000000000100.jpg'),'42501',null,'pedido de otra cliente rechazado');
create temp table p1 on commit drop as select public.client_evalia_customer_payment(repeat('c3',32),(select id from mine),100,
 'receipts/'||(select id from mine)||'/b1020000-0000-4000-8000-000000000100.jpg','b1020000-0000-4000-8000-000000000100') id;
select is((select status||'|'||origin||'|'||(amount_bs=100) from public.payment_reports where id=(select id from p1)),'pending|client|true','aviso del cliente queda por verificar');
select is(public.client_evalia_customer_payment(repeat('c3',32),(select id from mine),100,
 'receipts/'||(select id from mine)||'/b1020000-0000-4000-8000-000000000100.jpg','b1020000-0000-4000-8000-000000000100'),(select id from p1),'reintento idempotente');
select throws_ok(format($q$select public.client_evalia_customer_payment(repeat('c3',32),%L,120,%L,'b1020000-0000-4000-8000-000000000100')$q$,
 (select id from mine),'receipts/'||(select id from mine)||'/b1020000-0000-4000-8000-000000000100.jpg'),'23505',null,'solicitud reutilizada con otro monto rechazada');
select is((select (e->>'reported')::numeric(14,2) from jsonb_array_elements(public.client_evalia_customer_session(repeat('c3',32))->'orders') e),100.00::numeric(14,2),'la sesión muestra el monto en revisión');
select lives_ok($q$select public.client_evalia_customer_payment(repeat('c3',32),(select id from mine),10,
 'receipts/'||(select id from mine)||'/b1020000-0000-4000-8000-00000000010'||g||'.jpg',('b1020000-0000-4000-8000-00000000010'||g)::uuid) from generate_series(1,4) g$q$,'hasta 5 avisos por hora');
select throws_ok(format($q$select public.client_evalia_customer_payment(repeat('c3',32),%L,10,%L,'b1020000-0000-4000-8000-000000000105')$q$,
 (select id from mine),'receipts/'||(select id from mine)||'/b1020000-0000-4000-8000-000000000105.jpg'),'54000',null,'el sexto aviso en una hora se rechaza');

-- Solicitud de enlace por número.
select throws_ok($q$select public.request_evalia_customer_link('123')$q$,'22023',null,'número inválido rechazado');
select lives_ok($q$select public.request_evalia_customer_link('+591 70010201'),public.request_evalia_customer_link('70010201')$q$,'cliente registrado (con o sin código de país)');
select is((select count(*)::int from public.customer_link_requests where customer_id='b1020000-0000-4000-8000-000000000021' and status='pending'),1,'una sola solicitud pendiente por cliente');
select lives_ok($q$select public.request_evalia_customer_link('79999999') from generate_series(1,5)$q$,'número no registrado: misma respuesta');
select is((select count(*)::int from public.customer_link_requests where whatsapp='79999999' and customer_id is null),3,'máximo 3 solicitudes por número cada 24 h');
reset role;

set local role authenticated;
set local request.jwt.claims='{"sub":"b1020000-0000-4000-8000-000000000002","session_id":"b1020000-0000-4000-8000-000000000012","aal":"aal1"}';
select is((select count(*)::int from public.customer_link_requests),0,'el vendedor no ve las solicitudes de enlace');
set local request.jwt.claims='{"sub":"b1020000-0000-4000-8000-000000000001","session_id":"b1020000-0000-4000-8000-000000000011","aal":"aal1"}';
select is((select count(*)::int from public.customer_link_requests where status='pending'),4,'el administrador ve las solicitudes');
update public.customer_link_requests set status='sent',resolved_at=now(),resolved_by=auth.uid() where customer_id='b1020000-0000-4000-8000-000000000021';
select is((select count(*)::int from public.customer_link_requests where status='sent'),1,'el administrador marca la solicitud como atendida');
create temp table ins on commit drop as select public.get_evalia_customer_insights() v;
select is((select e->>'segment'||'|'||(e->>'orders')||'|'||(e->>'pending')::numeric::int from ins,jsonb_array_elements(v) e where e->>'customer_id'='b1020000-0000-4000-8000-000000000021'),
 'nuevo|1|360','perfil: un pedido reciente es cliente nueva y su saldo usa solo pagos aprobados');
select is((select e->>'segment' from ins,jsonb_array_elements(v) e where e->>'customer_id'='b1020000-0000-4000-8000-000000000023'),'sin_compras','cliente sin pedidos');
select is((select (e->>'units')::int||'|'||(e->>'from_client')||'|'||(e->>'pending')::numeric::int from jsonb_array_elements(public.get_evalia_customer_history('b1020000-0000-4000-8000-000000000021')) e),
 '12|false|360','historial con prendas, origen y saldo');
create temp table al on commit drop as select public.get_evalia_alerts() v;
select ok((select (v->>'payments_to_review')::int>=5 and (v->>'link_requests')::int>=3
 and exists(select 1 from jsonb_array_elements(v->'low_stock') e where e->>'model_id'='b1020000-0000-4000-8000-000000000042' and (e->>'available')::int=6)) from al),
 'alertas: pagos por verificar, solicitudes y stock bajo');
reset role;
select * from finish();
rollback;
