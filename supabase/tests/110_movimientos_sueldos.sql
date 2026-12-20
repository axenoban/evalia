begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(1);
update public.admin_profiles set role='operator' where role='owner';
-- Las primeras pruebas cuentan M y L como tallas de Evalia; más abajo se prueba la regla real (solo M).
update public.finance_settings set cuts_start_date=evalia_security.bolivia_day(now()),evalia_sizes=array['M'];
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

insert into public.finance_day_closes(request_id,fair_date,total_cents,qr_cents,covers_from,covers_to,units,list_cents,recorded_by)
values(gen_random_uuid(),evalia_security.bolivia_day(now()),1500000,0,now()-interval '10 minutes',now(),0,0,'b1090000-0000-4000-8000-000000000001');
set local role authenticated;
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000001","session_id":"b1090000-0000-4000-8000-000000000011","aal":"aal2"}';
do $test$
declare d date:=(public.get_evalia_period_result()#>>'{period,start}')::date; e jsonb; s jsonb; rid uuid:=gen_random_uuid(); j jsonb;
begin
 e:=jsonb_build_object('spent_on',d,'category','production','concept','Brillos','kind','evalia','amount_cents',100000);
 perform public.record_evalia_expense(e,gen_random_uuid());
 e:=e||'{"category":"loan","concept":"Cuota bancaria","amount_cents":50000}';
 perform public.record_evalia_expense(e,gen_random_uuid());
 begin perform public.record_evalia_expense(e,gen_random_uuid()); raise exception 'Cuota duplicada'; exception when unique_violation then null; end;
 perform public.record_evalia_expense(e||'{"category":"home","concept":"Alquiler vivienda","kind":"shared","amount_cents":40000}',gen_random_uuid());
 j:=public.get_evalia_period_result();
 -- 15 000 Bs cobrados − 200 Bs de Evalia (mitad de la vivienda) − 500 de cuota = 14 300 a repartir; 20 % = 2 860 por socio,
 -- menos su 25 % de la vivienda (100) = 2 760. Evalia: 8 580. Meta: cuota 500 + mitad de la vivienda 200 (la compra no cuenta).
 if (j#>>'{expenses,evalia_cents}')::bigint<>20000 or (j#>>'{plan,base_cents}')::bigint<>1430000 or (j#>>'{plan,partners,0,share_cents}')::bigint<>286000
  or (j#>>'{plan,partners,0,due_cents}')::bigint<>276000 or (j#>>'{plan,keep_cents}')::bigint<>858000 or (j#>>'{plan,reserve_goal_cents}')::bigint<>70000
  or (j#>>'{plan,loss_after_cents}')::bigint<>0 then raise exception 'Fallo clasificación o reparto: %',j->'plan'; end if;
 s:=jsonb_build_object('start',d,'partner',1,'amount_cents',276000,'cash_cents',400000,'reserve_cents',60000);
 perform public.record_evalia_salary(s,rid);
 if (public.record_evalia_salary(s,rid)->>'replayed')::boolean is not true then raise exception 'Reintento'; end if;
 begin perform public.record_evalia_salary(s,gen_random_uuid()); raise exception 'Superó sueldo'; exception when check_violation then null; end;
 begin perform public.record_evalia_salary(s||'{"partner":2,"cash_cents":276000}',gen_random_uuid()); raise exception 'Usó reserva'; exception when invalid_parameter_value then null; end;
 j:=public.get_evalia_period_result();
 if (j#>>'{plan,partners,0,due_cents}')::bigint<>0 or (j#>>'{plan,partners,0,advance_cents}')::bigint<>276000 or (j#>>'{plan,partners,1,due_cents}')::bigint<>276000
  or (j#>>'{plan,keep_cents}')::bigint<>858000 then raise exception 'No aisló el saldo'; end if;
 perform public.record_evalia_salary('{"void_reason":"Corrección de prueba"}',rid);
 if (public.get_evalia_period_result()#>>'{plan,partners,0,due_cents}')::bigint<>276000 then raise exception 'Anulación'; end if;
end $test$;
reset role;

select pass('Clasificación, cuota única, cascada del reparto, meta de un mes, anticipo idempotente, tope, reserva, aislamiento y anulación');
select * from finish();
rollback;
