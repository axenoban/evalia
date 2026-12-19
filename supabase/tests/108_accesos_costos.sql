begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(59);
-- Índice de un solo propietario: si la base ya tiene uno, se usa este de prueba (todo se revierte al final).
update public.admin_profiles set role='operator' where role='owner';
-- Cifras sintéticas: no son precios reales del negocio.
insert into auth.users(id,email) values
 ('b8000000-0000-4000-8000-000000000001','f1-owner@example.invalid'),
 ('b8000000-0000-4000-8000-000000000002','f1-admin@example.invalid'),
 ('b8000000-0000-4000-8000-000000000003','f1-seller@example.invalid'),
 ('b8000000-0000-4000-8000-000000000004','f1-custom@example.invalid');
insert into public.admin_profiles(user_id,role) values
 ('b8000000-0000-4000-8000-000000000001','owner'),('b8000000-0000-4000-8000-000000000002','operator'),
 ('b8000000-0000-4000-8000-000000000003','seller'),('b8000000-0000-4000-8000-000000000004','seller');
insert into auth.sessions(id,user_id,created_at,updated_at,aal) values
 ('b8000000-0000-4000-8000-000000000011','b8000000-0000-4000-8000-000000000001',now(),now(),'aal2'),
 ('b8000000-0000-4000-8000-000000000012','b8000000-0000-4000-8000-000000000002',now(),now(),'aal1'),
 ('b8000000-0000-4000-8000-000000000013','b8000000-0000-4000-8000-000000000003',now(),now(),'aal1'),
 ('b8000000-0000-4000-8000-000000000014','b8000000-0000-4000-8000-000000000004',now(),now(),'aal1');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at)
 values('b8000000-0000-4000-8000-000000000021','b8000000-0000-4000-8000-000000000001','totp','verified',now(),now());
insert into public.models(id,name,size_label,price_dozen_bs) values('b8000000-0000-4000-8000-000000000041','Blusa F1','M',300);
update public.model_inventory set on_hand=72 where model_id='b8000000-0000-4000-8000-000000000041';

select is(evalia_security.normalize_permissions(array['fichas','aprobar']),array['pedidos','pagos','fin','aprobar','vercostos','fichas'],'cada acción incluye su sección');
select throws_ok($q$update public.admin_profiles set permissions=array['root'] where user_id='b8000000-0000-4000-8000-000000000004'$q$,'23514',null,'claves de acceso cerradas');

set local role authenticated;
-- Vendedor sin personalizar: exactamente lo de antes.
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000003","session_id":"b8000000-0000-4000-8000-000000000013","aal":"aal1"}';
select is(public.get_evalia_my_access()->'permissions','["resumen","nuevo","pedidos","clientes"]'::jsonb,'vendedor sin personalizar conserva sus cuatro secciones');
select is(public.evalia_can('aprobar'),false,'vendedor no aprueba pagos por defecto');
select lives_ok($q$select public.create_evalia_customer('Cliente F1','60000991','pickup',null,'b8000000-0000-4000-8000-000000000051',false)$q$,'vendedor registra clientes');
select lives_ok($q$select public.create_evalia_order_delivery((select id from public.customers where whatsapp='60000991'),'[{"modelId":"b8000000-0000-4000-8000-000000000041","dozens":1,"extraColorIds":[],"expectedPrice":"300.00"}]','b8000000-0000-4000-8000-000000000061','pickup',null)$q$,'vendedor registra pedidos');
select lives_ok($q$select public.report_evalia_payment_with_method((select id from public.orders where request_id='b8000000-0000-4000-8000-000000000061'),100,'b8000000-0000-4000-8000-000000000071','cash',null)$q$,'vendedor informa un pago eligiendo el medio');
select throws_ok($q$select public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array['resumen'])$q$,'42501',null,'vendedor no gestiona accesos');
select throws_ok($q$select public.get_evalia_cost_overview()$q$,'42501',null,'vendedor no ve costos');

-- Administrador sin personalizar: todas las acciones operativas, nada del propietario.
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000002","session_id":"b8000000-0000-4000-8000-000000000012","aal":"aal1"}';
select is(public.get_evalia_my_access()->'permissions','["resumen","productos","nuevo","pedidos","pagos","clientes","conteo","aprobar","anular","editarcli","editarprod"]'::jsonb,'administrador sin personalizar conserva todo lo operativo');
select throws_ok($q$select public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array['resumen'])$q$,'42501',null,'administrador no gestiona accesos');
select throws_ok($q$select public.get_evalia_cost_overview()$q$,'42501',null,'administrador no ve costos por defecto');
select throws_ok($q$select public.get_evalia_owner_stats(now()-interval '1 day',now())$q$,'42501',null,'administrador no ve estadísticas por defecto');
select is((select count(*)::int from public.model_costs),0,'sin «Ver costos» no se lee model_costs');

-- Propietario: sin contraseña reciente no guarda; con contraseña reciente sí.
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000001","session_id":"b8000000-0000-4000-8000-000000000011","aal":"aal2"}';
select throws_ok($q$select public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array['resumen','conteo'])$q$,'42501',null,'sin reautenticación no se guardan accesos');
select set_config('request.jwt.claims',jsonb_build_object('sub','b8000000-0000-4000-8000-000000000001','session_id','b8000000-0000-4000-8000-000000000011','aal','aal2','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',extract(epoch from now())::bigint)))::text,true);
select is(public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array['resumen','nuevo','pedidos','clientes','conteo','aprobar'])->'permissions',
 '["resumen","productos","nuevo","pedidos","pagos","clientes","conteo","aprobar"]'::jsonb,'vendedor con conteo y aprobar; sus secciones se incluyen solas');
select throws_ok($q$select public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array['root'])$q$,'22023',null,'clave desconocida rechazada');
select throws_ok($q$select public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array[]::text[])$q$,'22023',null,'sin ninguna sección se pide suspender la cuenta');
select throws_ok($q$select public.set_evalia_member_access('b8000000-0000-4000-8000-000000000001',array['resumen'])$q$,'22023',null,'el propietario no se quita accesos');
select is(public.set_evalia_member_access('b8000000-0000-4000-8000-000000000002',array['resumen','productos','nuevo','pedidos','clientes','conteo','editarcli','editarprod'])->>'custom','true','administrador sin pagos ni anular');
select is(public.set_evalia_member_access('b8000000-0000-4000-8000-000000000003',array['resumen','nuevo','pedidos','clientes'])->>'changed','false','guardar lo mismo no cambia nada');
select is((select count(*)::int from public.list_evalia_member_access() where custom),2,'la lista marca las cuentas personalizadas');
reset role;
select is((select count(*)::int from public.admin_access_events where target_id in ('b8000000-0000-4000-8000-000000000002','b8000000-0000-4000-8000-000000000003','b8000000-0000-4000-8000-000000000004')),2,'solo los cambios reales se auditan');
select ok((select before_permissions=evalia_security.role_permissions('seller') and 'aprobar'=any(after_permissions) from public.admin_access_events where target_id='b8000000-0000-4000-8000-000000000004'),'la auditoría guarda antes y después');
select is((select permissions from public.admin_profiles where user_id='b8000000-0000-4000-8000-000000000003'),null,'sin personalizar sigue usando la plantilla del rol');
set local role authenticated;

-- Vendedor personalizado: cuenta stock y aprueba pagos, pero no carga llegadas.
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000004","session_id":"b8000000-0000-4000-8000-000000000014","aal":"aal1"}';
select lives_ok($q$select public.adjust_model_inventory('b8000000-0000-4000-8000-000000000041','set_available',59,(public.get_model_stock('b8000000-0000-4000-8000-000000000041')->>'version')::bigint,'b8000000-0000-4000-8000-000000000072')$q$,'con conteo registra lo que queda');
select throws_ok($q$select public.adjust_model_inventory('b8000000-0000-4000-8000-000000000041','add',12,(public.get_model_stock('b8000000-0000-4000-8000-000000000041')->>'version')::bigint,'b8000000-0000-4000-8000-000000000073')$q$,'42501',null,'conteo no permite cargar llegadas');
select lives_ok($q$select public.review_evalia_payment((select id from public.payment_reports where request_id='b8000000-0000-4000-8000-000000000071'),'approve','b8000000-0000-4000-8000-000000000074',null)$q$,'con aprobar confirma pagos');
select is((select count(*)::int from public.payment_reviews where request_id='b8000000-0000-4000-8000-000000000074'),1,'ve las revisiones de pago');
select lives_ok($q$select public.get_evalia_day_summary()$q$,'ve el resumen del día');

-- Administrador sin pagos ni anular: el servidor lo bloquea aunque la pantalla no se oculte.
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000002","session_id":"b8000000-0000-4000-8000-000000000012","aal":"aal1"}';
select lives_ok($q$select public.report_evalia_payment(null,(select id from public.orders where request_id='b8000000-0000-4000-8000-000000000061'),50,'b8000000-0000-4000-8000-000000000075',null)$q$,'sigue informando pagos desde Pedidos');
select throws_ok($q$select public.review_evalia_payment((select id from public.payment_reports where request_id='b8000000-0000-4000-8000-000000000075'),'approve','b8000000-0000-4000-8000-000000000076',null)$q$,'42501',null,'sin aprobar no confirma pagos');
select is((select count(*)::int from public.payment_reviews where request_id='b8000000-0000-4000-8000-000000000074'),0,'sin pagos no lee revisiones');
select throws_ok($q$select public.get_evalia_day_summary()$q$,'42501',null,'sin pagos no ve lo cobrado del día');
select throws_ok($q$select public.archive_evalia_order((select id from public.orders where request_id='b8000000-0000-4000-8000-000000000061'),'Prueba')$q$,'42501',null,'sin anular no anula pedidos');
select ok(public.evalia_can('editarprod') and public.evalia_can('editarcli'),'conserva lo que no se le quitó');

-- Costos: un vendedor con «Editar fichas» y un administrador que solo ve costos.
select set_config('request.jwt.claims',jsonb_build_object('sub','b8000000-0000-4000-8000-000000000001','session_id','b8000000-0000-4000-8000-000000000011','aal','aal2','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',extract(epoch from now())::bigint)))::text,true);
select is(public.set_evalia_member_access('b8000000-0000-4000-8000-000000000004',array['resumen','nuevo','pedidos','clientes','conteo','aprobar','fichas'])->'permissions',
 '["resumen","productos","nuevo","pedidos","pagos","clientes","fin","conteo","aprobar","vercostos","fichas"]'::jsonb,'editar fichas incluye ver costos y Finanzas');
select is(public.set_evalia_member_access('b8000000-0000-4000-8000-000000000002',array['resumen','productos','nuevo','pedidos','clientes','conteo','editarcli','editarprod','vercostos'])->>'changed','true','administrador con ver costos');
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000004","session_id":"b8000000-0000-4000-8000-000000000014","aal":"aal1"}';
select throws_ok($q$select public.save_evalia_size_cost_sheet('M','{"meters_per_color":6.5,"units_per_color":20,"colors":10,"models_in_cut":2,"items":[]}',0,'b8000000-0000-4000-8000-000000000081')$q$,'22023',null,'sin precio de tela no se guarda la ficha');
select is(public.record_evalia_fabric_price('{"kind":"manual","price_cents":1500}','b8000000-0000-4000-8000-000000000082')->>'price_cents','1500','precio de tela sin compra');
select is(public.save_evalia_size_cost_sheet('M','{"meters_per_color":6.5,"units_per_color":20,"colors":10,"models_in_cut":2,"items":[{"name":"Insumo A","amount_cents":800,"per":"prenda"},{"name":"Costura","amount_cents":2400,"per":"docena"},{"name":"Corte","amount_cents":9000,"per":"corte"}]}',0,'b8000000-0000-4000-8000-000000000083')->>'cost_cents','18390','costo por docena exacto en centavos');
select is((select cost_dozen_bs from public.model_costs where model_id='b8000000-0000-4000-8000-000000000041'),183.90::numeric,'el costo de la talla llega a cada modelo');
select is(public.save_evalia_size_cost_sheet('M','{"meters_per_color":6.5,"units_per_color":20,"colors":10,"models_in_cut":2,"items":[]}',0,'b8000000-0000-4000-8000-000000000083')->>'replayed','true','reintento idempotente');
select throws_ok($q$select public.save_evalia_size_cost_sheet('M','{"meters_per_color":6.5,"units_per_color":20,"colors":10,"models_in_cut":2,"items":[]}',0,'b8000000-0000-4000-8000-000000000084')$q$,'40001',null,'ficha cambiada por otra persona');
select throws_ok($q$select public.save_evalia_size_cost_sheet('M','{"meters_per_color":6.5,"units_per_color":20,"colors":10,"models_in_cut":2,"items":[{"name":"X","amount_cents":5,"per":"mes"}]}',1,'b8000000-0000-4000-8000-000000000085')$q$,'22023',null,'unidad de costo desconocida');
select is(public.record_evalia_fabric_price('{"kind":"purchase","rolls":4,"label_meters":200,"paid_cents":360000,"loss_meters_per_roll":4,"applied":true}','b8000000-0000-4000-8000-000000000086')->>'price_cents','1957','precio por metro útil descuenta la pérdida');
select is((select s->>'current_cost_cents' from jsonb_array_elements(public.get_evalia_cost_overview()->'sheets') s where s->>'size_label'='M'),'20172','el nuevo precio cambia el costo vigente de la talla');
select is((select cost_dozen_bs from public.model_costs where model_id='b8000000-0000-4000-8000-000000000041'),201.72::numeric,'y el de cada modelo');
select is(public.record_evalia_fabric_price('{"kind":"purchase","rolls":2,"label_meters":100,"measured_meters":90,"paid_cents":180000,"applied":false}','b8000000-0000-4000-8000-000000000087')->>'price_cents','2000','con metros medidos no se usa el promedio de pérdida');
select is(public.get_evalia_cost_overview()->'fabric'->>'price_cents','1957','una compra sin aplicar no cambia el precio');
select throws_ok($q$select public.record_evalia_fabric_price('{"kind":"purchase","rolls":10,"label_meters":40,"paid_cents":1000,"loss_meters_per_roll":5,"applied":true}','b8000000-0000-4000-8000-000000000088')$q$,'22023',null,'pérdida mayor que lo comprado');
reset role;
insert into public.models(id,name,size_label,price_dozen_bs) values('b8000000-0000-4000-8000-000000000042','Blusa F2','M',300);
select is((select cost_dozen_bs from public.model_costs where model_id='b8000000-0000-4000-8000-000000000042'),201.72::numeric,'un modelo nuevo toma el costo de su talla');
update public.models set size_label='F1X' where id='b8000000-0000-4000-8000-000000000042';
select is((select count(*)::int from public.model_costs where model_id='b8000000-0000-4000-8000-000000000042'),0,'al pasar a una talla sin ficha se retira el costo anterior');
set local role authenticated;
set local request.jwt.claims='{"sub":"b8000000-0000-4000-8000-000000000002","session_id":"b8000000-0000-4000-8000-000000000012","aal":"aal1"}';
select is(public.get_evalia_cost_overview()->>'can_edit','false','ver costos sin poder editarlos');
select throws_ok($q$select public.record_evalia_fabric_price('{"kind":"manual","price_cents":1600}','b8000000-0000-4000-8000-000000000089')$q$,'42501',null,'ver costos no permite cambiar la tela');
select is((select count(*)::int from public.model_costs where model_id='b8000000-0000-4000-8000-000000000041'),1,'con ver costos lee el costo por modelo');

-- Cambiar de rol vuelve a la plantilla; sin sesión no se consultan accesos.
select set_config('request.jwt.claims',jsonb_build_object('sub','b8000000-0000-4000-8000-000000000001','session_id','b8000000-0000-4000-8000-000000000011','aal','aal2','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',extract(epoch from now())::bigint)))::text,true);
select ok(public.set_evalia_member_role('b8000000-0000-4000-8000-000000000004','operator'),'cambio de rol');
reset role;
select is((select permissions from public.admin_profiles where user_id='b8000000-0000-4000-8000-000000000004'),null,'cambiar de rol aplica la plantilla del rol nuevo');
set local role anon;
select throws_ok($q$select public.evalia_can('pagos')$q$,'42501',null,'anónimo no consulta accesos');
reset role;
select * from finish();
rollback;
