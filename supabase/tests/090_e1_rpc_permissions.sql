begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(334);
-- Inventario cerrado: toda ampliación exige revisión explícita.
create temporary table e1_expected(sig text primary key, authenticated boolean, service boolean);
insert into e1_expected values
 ('public.adjust_model_inventory(uuid,text,integer,bigint,uuid)',true,false),
 ('public.archive_evalia_model(uuid,timestamp with time zone)',true,false),
 ('public.archive_evalia_order(uuid,text)',true,false),
 -- Archivo de completados en un paso (14-12-2026): el cuerpo exige is_evalia_admin().
 ('public.archive_evalia_completed_orders(timestamp with time zone,text)',true,false),
 ('public.can_manage_evalia_accounts()',true,false),
 ('public.client_evalia_order(text)',false,true),
 ('public.client_evalia_payment(text,numeric,text,uuid)',false,true),
 ('public.complete_evalia_order(uuid,uuid)',true,false),
 ('public.confirm_evalia_reservation(uuid,uuid)',true,false),
 ('public.create_evalia_customer(text,text,text,text,uuid,boolean)',true,false),
 ('public.create_evalia_model(text,text,numeric,uuid[],integer,uuid,text)',true,false),
 ('public.create_evalia_order_delivery(uuid,jsonb,uuid,text,text)',true,false),
 ('public.create_evalia_order(uuid,jsonb,uuid)',true,false),
 ('public.create_evalia_reservation(uuid,jsonb,uuid)',false,false),
 ('public.create_model_inventory()',false,false),
 ('public.evalia_validate_lines(jsonb)',false,false),
 ('public.evalia_validate_portions(jsonb)',false,false),
 ('public.finalize_evalia_archived_photo(text)',true,false),
 ('public.flag_stock_shortage(uuid,integer,uuid,text)',true,false),
 ('public.get_evalia_order_delivery(uuid)',true,false),
 ('public.get_evalia_order_finance(uuid)',true,false),
 ('public.get_model_stock(uuid)',true,false),
 ('public.is_evalia_admin()',true,false),
 ('public.is_evalia_owner()',true,false),
 ('public.issue_evalia_order_link(uuid,text)',true,false),
 ('public.list_evalia_admins()',true,false),
 ('public.log_evalia_recovery(uuid,uuid)',false,true),
 ('public.quick_evalia_checkout(uuid,text,uuid,text,boolean,boolean)',true,false),
 ('public.record_evalia_delivery(uuid,jsonb,uuid)',true,false),
 ('public.register_evalia_operator(uuid,uuid)',false,true),
 ('public.report_evalia_payment(uuid,uuid,numeric,uuid,text)',true,false),
 ('public.review_evalia_payment(uuid,text,uuid,text)',true,false),
 ('public.revise_evalia_order(uuid,jsonb,bigint,uuid)',true,false),
 ('public.revise_evalia_reservation(uuid,jsonb,uuid)',false,false),
 ('public.revoke_evalia_order_link(uuid)',true,false),
 ('public.set_evalia_operator_active(uuid,boolean)',true,false),
 ('public.set_evalia_order_prepared(uuid,boolean,bigint)',true,false),
 -- Preparación por talla (13-12-2026): el cuerpo exige is_evalia_staff().
 ('public.set_evalia_order_group_prepared(uuid,text,boolean,bigint)',true,false),
 ('public.update_evalia_customer_delivery(uuid,text,text,text,text,timestamp with time zone,uuid)',true,false),
 ('public.update_evalia_customer(uuid,text,text,timestamp with time zone,uuid)',true,false),
 ('public.update_evalia_model(uuid,numeric,text,timestamp with time zone,uuid)',true,false),
 ('public.update_evalia_order_delivery(uuid,text,text,uuid)',true,false),
 ('public.update_evalia_qr(text,boolean,uuid)',true,false),
 ('public.save_evalia_color(uuid,text,text,boolean,timestamp with time zone,uuid)',true,false),
 ('public.edit_evalia_product(uuid,text,text,numeric,uuid[],text,timestamp with time zone,uuid)',true,false),
 ('public.get_evalia_stock_batch(uuid[])',true,false),
 ('public.reactivate_evalia_product(uuid,integer,timestamp with time zone,uuid)',true,false),
 -- E3: lectura de estadísticas y exportación; el cuerpo exige is_evalia_owner() (propietario con MFA).
 ('public.get_evalia_owner_stats(timestamp with time zone,timestamp with time zone,text)',true,false),
 ('public.export_evalia_orders(timestamp with time zone,timestamp with time zone)',true,false),
 -- R1: roles. is_evalia_staff/get_evalia_my_role leen la propia sesión; register solo backend; cambio de rol solo propietario.
 ('public.is_evalia_staff()',true,false),
 ('public.get_evalia_my_role()',true,false),
 ('public.register_evalia_member(uuid,uuid,text)',false,true),
 ('public.set_evalia_member_role(uuid,text)',true,false),
 -- R2: enlace del cliente emitido/revocado por administradores; catálogo y portal del cliente solo vía servidor.
 ('public.issue_evalia_customer_link(uuid,text)',true,false),
 ('public.revoke_evalia_customer_link(uuid)',true,false),
 ('public.get_evalia_public_catalog()',false,true),
 ('public.client_evalia_customer_session(text)',false,true),
 ('public.client_evalia_customer_payment(text,uuid,numeric,text,uuid)',false,true),
 ('public.request_evalia_customer_link(text)',false,true),
 ('public.create_evalia_client_order(text,jsonb,uuid,text,text)',false,true),
 -- Operación diaria (15-12-2026): cobro con medio de pago y stock en lote exigen is_evalia_admin(); resumen del día
 -- también; costos por modelo exigen is_evalia_owner().
 ('public.report_evalia_payment_with_method(uuid,numeric,uuid,text,text)',true,false),
 ('public.quick_evalia_checkout_with_method(uuid,text,uuid,text,text,boolean,boolean)',true,false),
 ('public.adjust_evalia_inventory_batch(jsonb)',true,false),
 ('public.get_evalia_day_summary(date)',true,false),
 ('public.set_evalia_model_costs(jsonb)',true,false),
 -- Accesos por usuario (19-12-2026): evalia_can/get_evalia_my_access leen la propia sesión; listar y cambiar accesos
 -- exigen propietario (cambiar, además, reautenticación); costos por talla exigen vercostos (leer) o fichas (guardar).
 ('public.evalia_can(text)',true,false),
 ('public.get_evalia_my_access()',true,false),
 ('public.list_evalia_member_access()',true,false),
 ('public.set_evalia_member_access(uuid,text[])',true,false),
 ('public.get_evalia_cost_overview()',true,false),
 ('public.save_evalia_size_cost_sheet(text,jsonb,integer,uuid)',true,false),
 ('public.record_evalia_fabric_price(jsonb,uuid)',true,false),
 -- Corte y socios (19-12-2026): cortes exigen vercostos; cierre del día, conteo; gastos, gastos; cerrar cortes, anular
 -- gastos, el mes, el pago a socios y sus nombres, propietario. El cuerpo de cada función lo verifica.
 ('public.get_evalia_cuts()',true,false),
 ('public.close_evalia_cut(date,uuid,date)',true,false),
 ('public.get_evalia_day_close()',true,false),
 ('public.save_evalia_day_close(date,bigint,bigint,uuid,bigint)',true,false),
 ('public.save_evalia_production(jsonb,uuid)',true,false),
 ('public.record_evalia_salary(jsonb,uuid)',true,false),
 ('public.list_evalia_expenses(date)',true,false),
 ('public.record_evalia_expense(jsonb,uuid)',true,false),
 ('public.void_evalia_expense(uuid,text)',true,false),
 ('public.get_evalia_period_result(date)',true,false),
 ('public.close_evalia_period(date,bigint,bigint,uuid)',true,false),
 ('public.set_evalia_partner_names(text[])',true,false),
 -- Ajuste de cortes (19-12-2026): inicio de los cortes y tallas de Evalia, solo propietario (lo verifica el cuerpo).
 ('public.set_evalia_cuts_start(date)',true,false),
 ('public.set_evalia_owned_sizes(text[])',true,false);
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef),86,'Inventario de SECURITY DEFINER');
select is((select count(*)::integer from e1_expected e where to_regprocedure(e.sig) is null),0,'Todas las firmas existen');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'],false)),0,'Todas tienen search_path vacío');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where n.nspname='public' and p.prosecdef and a.grantee=0 and a.privilege_type='EXECUTE'),0,'Ninguna concede EXECUTE a PUBLIC');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE')),0,'Ninguna accesible a anon');
select ok(coalesce((select p.prosecdef from pg_proc p where p.oid=to_regprocedure(e.sig)),false),e.sig||' sigue siendo SECURITY DEFINER') from e1_expected e order by sig;
select is(has_function_privilege('authenticated',to_regprocedure(e.sig),'EXECUTE'),e.authenticated,e.sig||' grant authenticated') from e1_expected e order by sig;
select is(has_function_privilege('service_role',to_regprocedure(e.sig),'EXECUTE'),e.service,e.sig||' grant service_role') from e1_expected e order by sig;
-- Identidad sin perfil de administrador; nunca crear datos reales.
set local role authenticated;
set local request.jwt.claims='{"sub":"b1000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(public.is_evalia_admin(),false,'Sin perfil no es admin');
select is(public.is_evalia_owner(),false,'Sin perfil no es owner');
select is(public.can_manage_evalia_accounts(),false,'Sin perfil no gestiona cuentas');
select is(public.is_evalia_staff(),false,'Sin perfil no es personal');
select is(public.get_evalia_my_role(),null,'Sin perfil no tiene rol');
select is(public.evalia_can('resumen'),false,'Sin perfil no tiene permisos');
select is(public.get_evalia_my_access(),null,'Sin perfil no tiene accesos');
select throws_ok('select public.adjust_model_inventory(null::uuid,null::text,null::integer,null::bigint,null::uuid)','42501',null,'Sin perfil: adjust_model_inventory denegada');
select throws_ok('select public.archive_evalia_model(null::uuid,null::timestamp with time zone)','42501',null,'Sin perfil: archive_evalia_model denegada');
select throws_ok('select public.archive_evalia_order(null::uuid,null::text)','42501',null,'Sin perfil: archive_evalia_order denegada');
select throws_ok('select public.archive_evalia_completed_orders(null::timestamptz,null::text)','42501',null,'Sin perfil: archive_evalia_completed_orders denegada');
select throws_ok('select public.complete_evalia_order(null::uuid,null::uuid)','42501',null,'Sin perfil: complete_evalia_order denegada');
select throws_ok('select public.confirm_evalia_reservation(null::uuid,null::uuid)','42501',null,'Sin perfil: confirm_evalia_reservation denegada');
select throws_ok('select public.create_evalia_customer(null::text,null::text,null::text,null::text,null::uuid,null::boolean)','42501',null,'Sin perfil: create_evalia_customer denegada');
select throws_ok('select public.create_evalia_model(null::text,null::text,null::numeric,null::uuid[],null::integer,null::uuid,null::text)','42501',null,'Sin perfil: create_evalia_model denegada');
select throws_ok('select public.create_evalia_order_delivery(null::uuid,null::jsonb,null::uuid,null::text,null::text)','42501',null,'Sin perfil: create_evalia_order_delivery denegada');
select throws_ok('select public.create_evalia_order(null::uuid,null::jsonb,null::uuid)','42501',null,'Sin perfil: create_evalia_order denegada');
select throws_ok('select public.finalize_evalia_archived_photo(null::text)','42501',null,'Sin perfil: finalize_evalia_archived_photo denegada');
select throws_ok('select public.flag_stock_shortage(null::uuid,null::integer,null::uuid,null::text)','42501',null,'Sin perfil: flag_stock_shortage denegada');
select throws_ok('select public.get_evalia_order_delivery(null::uuid)','42501',null,'Sin perfil: get_evalia_order_delivery denegada');
select throws_ok('select public.get_evalia_order_finance(null::uuid)','42501',null,'Sin perfil: get_evalia_order_finance denegada');
select throws_ok('select public.get_model_stock(null::uuid)','42501',null,'Sin perfil: get_model_stock denegada');
select throws_ok('select public.issue_evalia_order_link(null::uuid,null::text)','42501',null,'Sin perfil: issue_evalia_order_link denegada');
select throws_ok('select public.list_evalia_admins()','42501',null,'Sin perfil: list_evalia_admins denegada');
select throws_ok('select public.quick_evalia_checkout(null::uuid,null::text,null::uuid,null::text,null::boolean,null::boolean)','42501',null,'Sin perfil: quick_evalia_checkout denegada');
select throws_ok('select public.record_evalia_delivery(null::uuid,null::jsonb,null::uuid)','42501',null,'Sin perfil: record_evalia_delivery denegada');
select throws_ok('select public.report_evalia_payment(null::uuid,null::uuid,null::numeric,null::uuid,null::text)','42501',null,'Sin perfil: report_evalia_payment denegada');
select throws_ok('select public.review_evalia_payment(null::uuid,null::text,null::uuid,null::text)','42501',null,'Sin perfil: review_evalia_payment denegada');
select throws_ok('select public.revise_evalia_order(null::uuid,null::jsonb,null::bigint,null::uuid)','42501',null,'Sin perfil: revise_evalia_order denegada');
select throws_ok('select public.revoke_evalia_order_link(null::uuid)','42501',null,'Sin perfil: revoke_evalia_order_link denegada');
select throws_ok('select public.set_evalia_operator_active(null::uuid,null::boolean)','42501',null,'Sin perfil: set_evalia_operator_active denegada');
select throws_ok('select public.set_evalia_order_prepared(null::uuid,null::boolean,null::bigint)','42501',null,'Sin perfil: set_evalia_order_prepared denegada');
select throws_ok('select public.set_evalia_order_group_prepared(null::uuid,null::text,null::boolean,null::bigint)','42501',null,'Sin perfil: set_evalia_order_group_prepared denegada');
select throws_ok('select public.update_evalia_customer_delivery(null::uuid,null::text,null::text,null::text,null::text,null::timestamp with time zone,null::uuid)','42501',null,'Sin perfil: update_evalia_customer_delivery denegada');
select throws_ok('select public.update_evalia_customer(null::uuid,null::text,null::text,null::timestamp with time zone,null::uuid)','42501',null,'Sin perfil: update_evalia_customer denegada');
select throws_ok('select public.update_evalia_model(null::uuid,null::numeric,null::text,null::timestamp with time zone,null::uuid)','42501',null,'Sin perfil: update_evalia_model denegada');
select throws_ok('select public.update_evalia_order_delivery(null::uuid,null::text,null::text,null::uuid)','42501',null,'Sin perfil: update_evalia_order_delivery denegada');
select throws_ok('select public.update_evalia_qr(null::text,null::boolean,null::uuid)','42501',null,'Sin perfil: update_evalia_qr denegada');
select throws_ok('select public.save_evalia_color(null::uuid,null::text,null::text,null::boolean,null::timestamptz,null::uuid)','42501',null,'Sin perfil: save_evalia_color denegada');
select throws_ok('select public.edit_evalia_product(null::uuid,null::text,null::text,null::numeric,null::uuid[],null::text,null::timestamptz,null::uuid)','42501',null,'Sin perfil: edit_evalia_product denegada');
select throws_ok('select public.get_evalia_stock_batch(null::uuid[])','42501',null,'Sin perfil: get_evalia_stock_batch denegada');
select throws_ok('select public.reactivate_evalia_product(null::uuid,null::integer,null::timestamptz,null::uuid)','42501',null,'Sin perfil: reactivate_evalia_product denegada');
select throws_ok('select public.get_evalia_owner_stats(null::timestamptz,null::timestamptz,null::text)','42501',null,'Sin perfil: get_evalia_owner_stats denegada');
select throws_ok('select * from public.export_evalia_orders(null::timestamptz,null::timestamptz)','42501',null,'Sin perfil: export_evalia_orders denegada');
select throws_ok('select public.set_evalia_member_role(null::uuid,null::text)','42501',null,'Sin perfil: set_evalia_member_role denegada');
select throws_ok('select public.issue_evalia_customer_link(null::uuid,null::text)','42501',null,'Sin perfil: issue_evalia_customer_link denegada');
select throws_ok('select public.revoke_evalia_customer_link(null::uuid)','42501',null,'Sin perfil: revoke_evalia_customer_link denegada');
select throws_ok('select public.report_evalia_payment_with_method(null::uuid,null::numeric,null::uuid,null::text,null::text)','42501',null,'Sin perfil: report_evalia_payment_with_method denegada');
select throws_ok('select public.quick_evalia_checkout_with_method(null::uuid,null::text,null::uuid,null::text,null::text,null::boolean,null::boolean)','42501',null,'Sin perfil: quick_evalia_checkout_with_method denegada');
select throws_ok('select public.adjust_evalia_inventory_batch(null::jsonb)','42501',null,'Sin perfil: adjust_evalia_inventory_batch denegada');
select throws_ok('select public.get_evalia_day_summary(null::date)','42501',null,'Sin perfil: get_evalia_day_summary denegada');
select throws_ok('select public.set_evalia_model_costs(null::jsonb)','42501',null,'Sin perfil: set_evalia_model_costs denegada');
select throws_ok('select * from public.list_evalia_member_access()','42501',null,'Sin perfil: list_evalia_member_access denegada');
select throws_ok('select public.set_evalia_member_access(null::uuid,null::text[])','42501',null,'Sin perfil: set_evalia_member_access denegada');
select throws_ok('select public.get_evalia_cost_overview()','42501',null,'Sin perfil: get_evalia_cost_overview denegada');
select throws_ok('select public.save_evalia_size_cost_sheet(null::text,null::jsonb,null::integer,null::uuid)','42501',null,'Sin perfil: save_evalia_size_cost_sheet denegada');
select throws_ok('select public.record_evalia_fabric_price(null::jsonb,null::uuid)','42501',null,'Sin perfil: record_evalia_fabric_price denegada');
select throws_ok('select public.get_evalia_cuts()','42501',null,'Sin perfil: get_evalia_cuts denegada');
select throws_ok('select public.close_evalia_cut(null::date,null::uuid,null::date)','42501',null,'Sin perfil: close_evalia_cut denegada');
select throws_ok('select public.get_evalia_day_close()','42501',null,'Sin perfil: get_evalia_day_close denegada');
select throws_ok('select public.save_evalia_day_close(null::date,null::bigint,null::bigint,null::uuid,null::bigint)','42501',null,'Sin perfil: save_evalia_day_close denegada');
select throws_ok('select public.save_evalia_production(null::jsonb,null::uuid)','42501',null,'Sin perfil no registra producción');
select throws_ok('select public.record_evalia_salary(null::jsonb,null::uuid)','42501',null,'Sin perfil no se anticipa sueldo');
select throws_ok('select public.list_evalia_expenses(null::date)','42501',null,'Sin perfil: list_evalia_expenses denegada');
select throws_ok('select public.record_evalia_expense(null::jsonb,null::uuid)','42501',null,'Sin perfil: record_evalia_expense denegada');
select throws_ok('select public.void_evalia_expense(null::uuid,null::text)','42501',null,'Sin perfil: void_evalia_expense denegada');
select throws_ok('select public.get_evalia_period_result(null::date)','42501',null,'Sin perfil: get_evalia_period_result denegada');
select throws_ok('select public.close_evalia_period(null::date,null::bigint,null::bigint,null::uuid)','42501',null,'Sin perfil: close_evalia_period denegada');
select throws_ok('select public.set_evalia_partner_names(null::text[])','42501',null,'Sin perfil: set_evalia_partner_names denegada');
select throws_ok('select public.set_evalia_cuts_start(null::date)','42501',null,'Sin perfil: set_evalia_cuts_start denegada');
select throws_ok('select public.set_evalia_owned_sizes(null::text[])','42501',null,'Sin perfil: set_evalia_owned_sizes denegada');
-- list_evalia_admins: pruebas de rol operador existentes y refuerzo MFA pendiente.
-- set_evalia_operator_active: pruebas de rol operador existentes y refuerzo MFA pendiente.
-- update_evalia_qr: pruebas de rol operador existentes y refuerzo MFA pendiente.
reset role;
select * from finish();
rollback;
