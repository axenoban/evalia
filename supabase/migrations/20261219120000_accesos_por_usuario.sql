-- Accesos por usuario (19-12-2026, aprobado por el propietario con las maquetas de Finanzas).
-- El propietario decide qué secciones ve y qué acciones hace cada cuenta (Administrador o Vendedor).
-- Sin personalización (permissions null) cada rol conserva EXACTAMENTE su comportamiento anterior:
--   Administrador = todas las secciones operativas y todas las acciones operativas;
--   Vendedor = Resumen, Nuevo pedido, Pedidos y Clientes, sin acciones administrativas.
-- El propietario siempre tiene todo y es el único que gestiona cuentas y accesos (con reautenticación).
--
-- Qué protege el servidor (no basta con ocultar botones):
--   * cada acción (conteo, aprobar, anular, editarcli, editarprod, vercostos, fichas) en sus funciones y políticas;
--   * secciones con datos propios: pagos (comprobantes, revisiones, QR, resumen del día), stats y fin;
--   * nuevo (crear pedidos), pedidos (informar pagos, preparar) y clientes/nuevo (crear clientes).
-- Resumen, Productos, Pedidos y Clientes comparten datos con el registro de pedidos (clientes, modelos, stock):
-- esas lecturas siguen abiertas al personal activo y la sección solo controla el menú. Queda documentado.

alter table public.admin_profiles add column permissions text[];
alter table public.admin_profiles add column permissions_updated_at timestamptz;
alter table public.admin_profiles add constraint admin_profiles_permissions_check check (
 permissions is null or (
  cardinality(permissions)<=20 and pg_catalog.array_position(permissions,null) is null
  and permissions <@ array['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin',
   'conteo','aprobar','anular','editarcli','editarprod','vercostos','fichas']::text[]));

-- Orden canónico de las claves (también es el conjunto completo del propietario).
create or replace function evalia_security.role_permissions(p_role text) returns text[]
language sql immutable set search_path='' as $$
 select case p_role
  when 'owner' then array['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin',
   'conteo','aprobar','anular','editarcli','editarprod','vercostos','fichas']::text[]
  when 'operator' then array['resumen','productos','nuevo','pedidos','pagos','clientes',
   'conteo','aprobar','anular','editarcli','editarprod']::text[]
  when 'seller' then array['resumen','nuevo','pedidos','clientes']::text[]
  else array[]::text[] end;
$$;

-- Cada acción incluye ver su sección; «Editar fichas» incluye «Ver costos» y este, Finanzas.
create or replace function evalia_security.normalize_permissions(p_permissions text[]) returns text[]
language sql immutable set search_path='' as $$
 with s as (select pg_catalog.unnest(p_permissions) k),
 x as (
  select k from s
  union select 'productos' from s where k in ('conteo','editarprod')
  union select 'pedidos' from s where k in ('aprobar','anular')
  union select 'pagos' from s where k='aprobar'
  union select 'clientes' from s where k='editarcli'
  union select 'vercostos' from s where k='fichas'
  union select 'fin' from s where k in ('vercostos','fichas'))
 select coalesce(pg_catalog.array_agg(k order by pg_catalog.array_position(evalia_security.role_permissions('owner'),k)),array[]::text[]) from x;
$$;
revoke all on function evalia_security.role_permissions(text) from public,anon,authenticated,service_role;
revoke all on function evalia_security.normalize_permissions(text[]) from public,anon,authenticated,service_role;

create or replace function public.evalia_can(p_permission text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.admin_profiles a where a.user_id=auth.uid() and a.active
  and a.role in ('owner','operator','seller') and evalia_security.session_allowed(a.role)
  and (a.role='owner' or p_permission=any(coalesce(a.permissions,evalia_security.role_permissions(a.role)))));
$$;
revoke all on function public.evalia_can(text) from public,anon,service_role;
grant execute on function public.evalia_can(text) to authenticated;

-- Accesos efectivos de la sesión actual (null si la sesión no está autorizada).
create or replace function public.get_evalia_my_access() returns jsonb
language sql stable security definer set search_path='' as $$
 select pg_catalog.jsonb_build_object('role',a.role,
  'permissions',pg_catalog.to_jsonb(case when a.role='owner' then evalia_security.role_permissions('owner')
   else coalesce(a.permissions,evalia_security.role_permissions(a.role)) end),
  'custom',a.role<>'owner' and a.permissions is not null)
 from public.admin_profiles a where a.user_id=auth.uid() and a.active
  and a.role in ('owner','operator','seller') and evalia_security.session_allowed(a.role);
$$;
revoke all on function public.get_evalia_my_access() from public,anon,service_role;
grant execute on function public.get_evalia_my_access() to authenticated;

-- Auditoría completa: antes y después de cada cambio de accesos.
create table public.admin_access_events (
 id bigint generated always as identity primary key,
 actor_id uuid not null references public.admin_profiles(user_id) on delete restrict,
 target_id uuid not null references public.admin_profiles(user_id) on delete restrict,
 before_permissions text[] not null,
 after_permissions text[] not null,
 created_at timestamptz not null default now()
);
create index admin_access_events_target_idx on public.admin_access_events(target_id,created_at desc);
create index admin_access_events_actor_idx on public.admin_access_events(actor_id);
alter table public.admin_access_events enable row level security;
revoke all on public.admin_access_events from public,anon,authenticated,service_role;
grant select on public.admin_access_events to authenticated;
create policy access_events_owner_read on public.admin_access_events for select to authenticated
 using ((select public.is_evalia_owner()));

-- Lista para la pantalla «Usuarios y accesos» (solo propietario).
create or replace function public.list_evalia_member_access()
returns table(user_id uuid, role text, permissions text[], custom boolean, updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_evalia_owner() then raise exception 'Acceso de propietario requerido' using errcode='42501'; end if;
 return query select p.user_id,p.role,
  case when p.role='owner' then evalia_security.role_permissions('owner') else coalesce(p.permissions,evalia_security.role_permissions(p.role)) end,
  p.role<>'owner' and p.permissions is not null,p.permissions_updated_at
 from public.admin_profiles p order by (p.role='owner') desc,p.created_at;
end $$;
revoke all on function public.list_evalia_member_access() from public,anon,service_role;
grant execute on function public.list_evalia_member_access() to authenticated;

-- Guardar accesos: propietario con contraseña reciente (misma regla que roles y suspensiones).
create or replace function public.set_evalia_member_access(p_target uuid, p_permissions text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_role text; v_before text[]; v_after text[]; v_template text[];
begin
 if not public.can_manage_evalia_accounts() then raise exception 'Reautenticación de propietario requerida' using errcode='42501'; end if;
 if p_target is null or p_permissions is null or cardinality(p_permissions)>20
  or pg_catalog.array_position(p_permissions,null) is not null
  or not (p_permissions <@ evalia_security.role_permissions('owner')) then
  raise exception 'Accesos inválidos' using errcode='22023';
 end if;
 select a.role,coalesce(a.permissions,evalia_security.role_permissions(a.role)) into v_role,v_before
  from public.admin_profiles a where a.user_id=p_target and a.role in ('operator','seller') and a.user_id<>auth.uid() for update;
 if not found then raise exception 'Cuenta no encontrada' using errcode='22023'; end if;
 v_after:=evalia_security.normalize_permissions(p_permissions);
 if not (v_after && array['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin']::text[]) then
  raise exception 'Elige al menos una sección o suspende la cuenta' using errcode='22023';
 end if;
 if v_after=v_before then
  return pg_catalog.jsonb_build_object('changed',false,'permissions',pg_catalog.to_jsonb(v_after));
 end if;
 v_template:=evalia_security.role_permissions(v_role);
 update public.admin_profiles set permissions=case when v_after=v_template then null else v_after end,
  permissions_updated_at=now() where user_id=p_target;
 insert into public.admin_access_events(actor_id,target_id,before_permissions,after_permissions)
  values(auth.uid(),p_target,v_before,v_after);
 return pg_catalog.jsonb_build_object('changed',true,'permissions',pg_catalog.to_jsonb(v_after),'custom',v_after<>v_template);
end $$;
revoke all on function public.set_evalia_member_access(uuid,text[]) from public,anon,service_role;
grant execute on function public.set_evalia_member_access(uuid,text[]) to authenticated;

-- Cambiar de rol aplica la plantilla del nuevo rol (se descartan los accesos personalizados).
do $$
declare v_def text; v_old text:='set role=p_role'; v_n integer;
begin
 v_def:=pg_catalog.pg_get_functiondef('public.set_evalia_member_role(uuid,text)'::regprocedure);
 v_n:=(length(v_def)-length(replace(v_def,v_old,'')))/length(v_old);
 if v_n<>1 then raise exception 'Contrato inesperado en set_evalia_member_role: %',v_n; end if;
 execute replace(v_def,v_old,'set role=p_role,permissions=null,permissions_updated_at=now()');
end $$;

-- Funciones: la verificación de rol pasa a la clave de acceso que corresponde.
-- Cada reemplazo debe coincidir exactamente una vez; si el contrato cambió, la migración se detiene.
do $$
declare r record; v_def text; v_n integer;
begin
 for r in select * from (values
  -- Aprobar pagos y entregas
  ('public.complete_evalia_order(uuid,uuid)','public.is_evalia_admin()','public.evalia_can(''aprobar'')'),
  ('public.quick_evalia_checkout(uuid,text,uuid,text,boolean,boolean)','public.is_evalia_admin()','public.evalia_can(''aprobar'')'),
  ('public.quick_evalia_checkout_with_method(uuid,text,uuid,text,text,boolean,boolean)','public.is_evalia_admin()','public.evalia_can(''aprobar'')'),
  ('public.record_evalia_delivery(uuid,jsonb,uuid)','public.is_evalia_admin()','public.evalia_can(''aprobar'')'),
  ('public.review_evalia_payment(uuid,text,uuid,text)','public.is_evalia_admin()','public.evalia_can(''aprobar'')'),
  -- Editar y anular pedidos (incluye registros anteriores sin convertir)
  ('public.archive_evalia_order(uuid,text)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  ('public.archive_evalia_completed_orders(timestamp with time zone,text)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  ('public.revise_evalia_order(uuid,jsonb,bigint,uuid)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  ('public.update_evalia_order_delivery(uuid,text,text,uuid)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  ('public.confirm_evalia_reservation(uuid,uuid)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  ('public.revise_evalia_reservation(uuid,jsonb,uuid)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  ('public.create_evalia_reservation(uuid,jsonb,uuid)','public.is_evalia_admin()','public.evalia_can(''anular'')'),
  -- Editar clientes y enlaces privados
  ('public.update_evalia_customer(uuid,text,text,timestamp with time zone,uuid)','public.is_evalia_admin()','public.evalia_can(''editarcli'')'),
  ('public.update_evalia_customer_delivery(uuid,text,text,text,text,timestamp with time zone,uuid)','public.is_evalia_admin()','public.evalia_can(''editarcli'')'),
  ('public.issue_evalia_customer_link(uuid,text)','public.is_evalia_admin()','public.evalia_can(''editarcli'')'),
  ('public.revoke_evalia_customer_link(uuid)','public.is_evalia_admin()','public.evalia_can(''editarcli'')'),
  ('public.issue_evalia_order_link(uuid,text)','public.is_evalia_admin()','public.evalia_can(''editarcli'')'),
  ('public.revoke_evalia_order_link(uuid)','public.is_evalia_admin()','public.evalia_can(''editarcli'')'),
  -- Editar productos, precios, fotos y stock
  ('public.create_evalia_model(text,text,numeric,uuid[],integer,uuid,text)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.edit_evalia_product(uuid,text,text,numeric,uuid[],text,timestamp with time zone,uuid)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.update_evalia_model(uuid,numeric,text,timestamp with time zone,uuid)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.archive_evalia_model(uuid,timestamp with time zone)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.reactivate_evalia_product(uuid,integer,timestamp with time zone,uuid)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.save_evalia_color(uuid,text,text,boolean,timestamp with time zone,uuid)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.finalize_evalia_archived_photo(text)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  ('public.flag_stock_shortage(uuid,integer,uuid,text)','public.is_evalia_admin()','public.evalia_can(''editarprod'')'),
  -- Conteo de stock: solo «quedan disponibles» (set_available); el resto de ajustes es de productos.
  ('public.adjust_model_inventory(uuid,text,integer,bigint,uuid)','public.is_evalia_admin()',
   '(public.evalia_can(''editarprod'') or (p_operation=''set_available'' and public.evalia_can(''conteo'')))'),
  ('public.adjust_evalia_inventory_batch(jsonb)','public.is_evalia_admin()','(public.evalia_can(''editarprod'') or public.evalia_can(''conteo''))'),
  -- Pagos: resumen del día con lo cobrado
  ('public.get_evalia_day_summary(date)','public.is_evalia_admin()','public.evalia_can(''pagos'')'),
  -- Pedidos: informar pagos (con o sin medio) y preparar. Antes el aviso con medio exigía administrador
  -- y el vendedor recibía un error al elegir el medio; ahora sigue la misma regla que el aviso sin medio.
  ('public.report_evalia_payment(uuid,uuid,numeric,uuid,text)','public.is_evalia_staff()','public.evalia_can(''pedidos'')'),
  ('public.report_evalia_payment_with_method(uuid,numeric,uuid,text,text)','public.is_evalia_admin()','public.evalia_can(''pedidos'')'),
  ('public.set_evalia_order_group_prepared(uuid,text,boolean,bigint)','public.is_evalia_staff()','public.evalia_can(''pedidos'')'),
  -- La marca del pedido completo sigue siendo de Administrador y propietario (el vendedor marca por talla).
  ('public.set_evalia_order_prepared(uuid,boolean,bigint)','public.is_evalia_admin()','(public.is_evalia_admin() and public.evalia_can(''pedidos''))'),
  -- Nuevo pedido y alta de clientes
  ('public.create_evalia_order(uuid,jsonb,uuid)','public.is_evalia_staff()','public.evalia_can(''nuevo'')'),
  ('public.create_evalia_order_delivery(uuid,jsonb,uuid,text,text)','public.is_evalia_staff()','public.evalia_can(''nuevo'')'),
  ('public.create_evalia_customer(text,text,text,text,uuid,boolean)','public.is_evalia_staff()','(public.evalia_can(''nuevo'') or public.evalia_can(''clientes''))'),
  -- Estadísticas (antes solo propietario) y costos
  ('public.get_evalia_owner_stats(timestamp with time zone,timestamp with time zone,text)','public.is_evalia_owner()','public.evalia_can(''stats'')'),
  ('public.get_evalia_owner_stats(timestamp with time zone,timestamp with time zone,text)',
   'left join public.model_costs c on c.model_id=s.model_id','left join public.model_costs c on c.model_id=s.model_id and public.evalia_can(''vercostos'')'),
  ('public.export_evalia_orders(timestamp with time zone,timestamp with time zone)','public.is_evalia_owner()','public.evalia_can(''stats'')'),
  ('public.set_evalia_model_costs(jsonb)','public.is_evalia_owner()','public.evalia_can(''fichas'')')
 ) t(sig,old_text,new_text) loop
  v_def:=pg_catalog.pg_get_functiondef(r.sig::regprocedure);
  v_n:=(length(v_def)-length(replace(v_def,r.old_text,'')))/length(r.old_text);
  if v_n<>1 then raise exception 'Contrato inesperado en %: % coincidencias de %',r.sig,v_n,r.old_text; end if;
  execute replace(v_def,r.old_text,r.new_text);
 end loop;
end $$;

-- Políticas: lecturas y escrituras directas siguen la misma clave que sus funciones.
alter policy catalog_event_admin_read on public.catalog_change_events using ((select public.evalia_can('editarprod')));
alter policy admin_read on public.model_catalog_revisions using ((select public.evalia_can('editarprod')));
alter policy admin_insert on public.colors with check ((select public.evalia_can('editarprod')));
alter policy admin_update on public.colors using ((select public.evalia_can('editarprod'))) with check ((select public.evalia_can('editarprod')));
alter policy admin_insert on public.models with check ((select public.evalia_can('editarprod')));
alter policy admin_update on public.models using ((select public.evalia_can('editarprod'))) with check ((select public.evalia_can('editarprod')));
alter policy admin_insert on public.model_colors with check ((select public.evalia_can('editarprod')));
alter policy admin_delete on public.model_colors using ((select public.evalia_can('editarprod')));
alter policy admin_read on public.inventory_events using (((select public.evalia_can('conteo')) or (select public.evalia_can('editarprod'))));
alter policy admin_read on public.model_inventory using (((select public.evalia_can('conteo')) or (select public.evalia_can('editarprod'))));
alter policy admin_read on public.stock_incidents using (((select public.evalia_can('conteo')) or (select public.evalia_can('editarprod'))));
alter policy admin_insert on public.customers with check ((select public.evalia_can('editarcli')));
alter policy admin_update on public.customers using ((select public.evalia_can('editarcli'))) with check ((select public.evalia_can('editarcli')));
alter policy admin_read on public.customer_access_links using ((select public.evalia_can('editarcli')));
alter policy admin_read on public.customer_contact_revisions using ((select public.evalia_can('editarcli')));
alter policy admin_read on public.customer_delivery_revisions using ((select public.evalia_can('editarcli')));
alter policy admin_read on public.customer_link_requests using ((select public.evalia_can('editarcli')));
alter policy admin_resolve on public.customer_link_requests
 using (((select public.evalia_can('editarcli')) and status='pending'))
 with check (((select public.evalia_can('editarcli')) and status in ('sent','dismissed')
  and resolved_by=(select auth.uid()) and resolved_at is not null));
alter policy admin_read on public.order_access_links using ((select public.evalia_can('editarcli')));
alter policy admin_read on public.order_revisions using ((select public.evalia_can('anular')));
alter policy admin_read on public.order_fulfillment_revisions using ((select public.evalia_can('anular')));
alter policy admin_read on public.reservations using ((select public.evalia_can('anular')));
alter policy admin_read on public.reservation_lines using ((select public.evalia_can('anular')));
alter policy admin_read on public.reservation_extra_colors using ((select public.evalia_can('anular')));
alter policy admin_read on public.reservation_revisions using ((select public.evalia_can('anular')));
alter policy admin_read on public.reservation_expiration_events using ((select public.evalia_can('anular')));
alter policy admin_read on public.order_quick_actions using ((select public.evalia_can('aprobar')));
alter policy admin_read on public.payment_reviews using ((select public.evalia_can('pagos')));
alter policy admin_read on public.payment_qr using ((select public.evalia_can('pagos')));
alter policy admin_read on public.qr_change_events using ((select public.evalia_can('pagos')));
alter policy owner_read on public.model_costs using ((select public.evalia_can('vercostos')));
alter policy evalia_model_photos_admin_select on storage.objects
 using ((bucket_id='evalia-models') and (select public.evalia_can('editarprod')));
alter policy evalia_model_photos_admin_insert on storage.objects
 with check ((bucket_id='evalia-models') and (select public.evalia_can('editarprod')));
alter policy evalia_model_photos_admin_delete on storage.objects
 using ((bucket_id='evalia-models') and (select public.evalia_can('editarprod'))
  and not exists(select 1 from public.models m where m.is_active and m.image_path=objects.name));
alter policy evalia_qr_admin_read on storage.objects using ((bucket_id='evalia-qr') and (select public.evalia_can('pagos')));
alter policy evalia_receipt_admin_read on storage.objects using ((bucket_id='evalia-receipts') and (select public.evalia_can('pagos')));
