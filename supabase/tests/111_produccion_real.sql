begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(1);
update public.admin_profiles set role='operator' where role='owner';
-- Las primeras pruebas cuentan M y L como tallas de Evalia; más abajo se prueba la regla real (solo M).
update public.finance_settings set cuts_start_date=evalia_security.bolivia_day(now()),evalia_sizes=array['T111'];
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

insert into public.models(id,name,size_label,price_dozen_bs) values('b1110000-0000-4000-8000-000000000001','Producción de prueba','T111',120);
update public.model_inventory set on_hand=12 where model_id='b1110000-0000-4000-8000-000000000001';
insert into public.finance_size_cost_sheets(request_id,size_label,version,meters_per_color,units_per_color,colors,models_in_cut,items,fabric_price_cents,dozen_cost_cents,created_by)
 values(gen_random_uuid(),'T111',1,3.5,20,1,1,'[]',2500,6000,'b1090000-0000-4000-8000-000000000001');
set local role authenticated;
set local request.jwt.claims='{"sub":"b1090000-0000-4000-8000-000000000001","session_id":"b1090000-0000-4000-8000-000000000011","aal":"aal2"}';

do $test$
declare d date:=(public.get_evalia_period_result()#>>'{period,start}')::date; e jsonb; r uuid:=gen_random_uuid(); j jsonb;
begin
 e:=jsonb_build_object('day',d,'size','T111','op','batch','made',18,'published',12,'price_cents',12000);
 perform public.save_evalia_production(e,gen_random_uuid());
 e:=e||jsonb_build_object('op','sale','sold_day',d,'qty',6,'amount_cents',6000);
 perform public.save_evalia_production(e,r);
 if (public.save_evalia_production(e,r)->>'replayed')::boolean is not true then raise exception 'Reintento'; end if;
 begin perform public.save_evalia_production(e,gen_random_uuid());raise exception 'Sobreventa'; exception when check_violation then null; end;
 j:=public.get_evalia_cuts()#>'{cuts,0}';
 if j->>'in' is distinct from '18' or j->>'sold' is distinct from '6' or j->>'left' is distinct from '12' then raise exception 'Corte'; end if;
 if public.get_evalia_day_close()#>>'{pending,units}' is distinct from '6' then raise exception 'Cierre del día'; end if;
 j:=public.get_evalia_period_result();
 if j#>>'{trade,sales}' is distinct from '6000' or j#>>'{fair,open_units}' is distinct from '6' then raise exception 'Venta del periodo';end if;
 perform public.save_evalia_production(e||jsonb_build_object('op','void','sale',r,'reason','Prueba'),gen_random_uuid());
 if public.get_evalia_day_close()#>>'{pending,units}' is distinct from '0' then raise exception 'Anulación';end if;
 perform public.save_evalia_production(e,gen_random_uuid());
 perform public.save_evalia_day_close(d,6000,0,gen_random_uuid(),0);
 j:=public.get_evalia_period_result();
 if j#>>'{fair,open_units}' is distinct from '0' or j#>>'{fair,units}' is distinct from '6' or j#>>'{fair,cash_cents}' is distinct from '6000' then raise exception 'Doble cómputo';end if;
end $test$;
reset role;
select is((select on_hand::int from public.model_inventory where model_id='b1110000-0000-4000-8000-000000000001'),12,'Producción y venta fuera de stock sin cambiar inventario');
select * from finish();
rollback;
