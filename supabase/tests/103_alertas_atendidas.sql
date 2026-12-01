begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(7);
insert into auth.users(id,email) values
 ('b1030000-0000-4000-8000-000000000001','alertas-admin@example.invalid'),
 ('b1030000-0000-4000-8000-000000000002','alertas-seller@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b1030000-0000-4000-8000-000000000001','operator'),('b1030000-0000-4000-8000-000000000002','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b1030000-0000-4000-8000-000000000011','b1030000-0000-4000-8000-000000000001',now(),now(),'aal1'),
 ('b1030000-0000-4000-8000-000000000012','b1030000-0000-4000-8000-000000000002',now(),now(),'aal1');
insert into public.models(id,name,size_label,price_dozen_bs) values ('b1030000-0000-4000-8000-000000000041','Agotado alertas','M',360);

select ok(not has_table_privilege('anon','public.alert_dismissals','SELECT'),'anon no lee avisos atendidos');
set local role authenticated;
set local request.jwt.claims='{"sub":"b1030000-0000-4000-8000-000000000001","session_id":"b1030000-0000-4000-8000-000000000011","aal":"aal1"}';
select ok(exists(select 1 from jsonb_array_elements(public.get_evalia_alerts()->'out_of_stock_models') e where e->>'model_id'='b1030000-0000-4000-8000-000000000041'),'las alertas nombran los modelos agotados');
select lives_ok($q$insert into public.alert_dismissals(alert_key,fingerprint) values('out','b1030000-0000-4000-8000-000000000041')$q$,'el administrador marca un aviso como atendido');
select throws_ok($q$insert into public.alert_dismissals(user_id,alert_key,fingerprint) values('b1030000-0000-4000-8000-000000000002','out','x')$q$,'42501',null,'no puede marcar avisos de otra persona');
set local request.jwt.claims='{"sub":"b1030000-0000-4000-8000-000000000002","session_id":"b1030000-0000-4000-8000-000000000012","aal":"aal1"}';
select is((select count(*)::int from public.alert_dismissals),0,'el vendedor no ve las marcas de otros');
select lives_ok($q$insert into public.alert_dismissals(alert_key,fingerprint) values('low','n1')$q$,'el vendedor gestiona sus propias marcas');
set local request.jwt.claims='{"sub":"b1030000-0000-4000-8000-000000000099","aal":"aal1"}';
select throws_ok($q$insert into public.alert_dismissals(alert_key,fingerprint) values('out','x')$q$,'42501',null,'sin perfil de personal no hay acceso');
reset role;
select * from finish();
rollback;
