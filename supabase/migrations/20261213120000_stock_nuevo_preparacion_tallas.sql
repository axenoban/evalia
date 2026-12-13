-- Mejoras operativas (decisión del propietario, 13-12-2026).
-- 1) Stock nuevo: un modelo antiguo que recibe prendas nuevas vuelve a mostrarse como «Nuevo» (3 días).
--    get_model_stock agrega restocked_at (último ingreso de prendas nuevas) y moved_at (último movimiento
--    que cambió lo disponible). Los campos existentes no cambian.
-- 2) Avisos: «Modelos agotados» solo nombra los que se agotaron en las últimas 24 horas.
-- 3) Preparación por talla: M y XL/2XL los preparan personas distintas. Cada grupo de tallas del pedido
--    se marca por separado; el pedido queda «Preparado» (prepared_at) cuando todos sus grupos lo están.
--    Pueden marcarlo administradores y vendedores; cada marca guarda quién y cuándo.
begin;

-- 1) Stock nuevo y último movimiento.
create or replace function public.get_model_stock(p_model_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
 v_stock public.model_inventory%rowtype;
 v_reserved bigint; v_ordered bigint; v_delivered bigint; v_pending bigint; v_physical bigint;
 v_restocked timestamptz; v_event timestamptz; v_order timestamptz; v_reservation timestamptz;
begin
 if not (public.is_evalia_staff() or evalia_security.client_order_allowed(null)) then
  raise exception 'Acceso administrativo requerido' using errcode='42501';
 end if;
 select * into v_stock from public.model_inventory where model_id=p_model_id;
 if not found then raise exception 'Modelo inexistente' using errcode='P0002'; end if;
 select coalesce(sum(rl.quantity),0),max(r.created_at) into v_reserved,v_reservation
 from public.reservation_lines rl join public.reservations r on r.id=rl.reservation_id
 where rl.model_id=p_model_id and r.status in ('saved','in_review');
 select coalesce(sum(ol.quantity),0),max(o.confirmed_at) into v_ordered,v_order
 from public.order_lines ol join public.orders o on o.id=ol.order_id where ol.model_id=p_model_id and o.status<>'voided';
 select coalesce(sum(dl.quantity),0) into v_delivered
 from public.delivery_lines dl join public.order_lines ol on ol.id=dl.order_line_id
 where ol.model_id=p_model_id;
 v_pending:=v_ordered-v_delivered;
 if v_pending<0 then raise exception 'Integridad de entregas comprometida' using errcode='23514'; end if;
 select coalesce(sum(-e.delta_units),0) into v_physical from public.inventory_events e
 where e.model_id=p_model_id and e.operation in ('physical_sale','set_available') and e.delta_units<0;
 -- Prendas nuevas: «Añadir», «Registrar disponibles» que sube y el ajuste de total heredado. Corregir un error de carga no cuenta.
 select max(e.created_at) into v_restocked from public.inventory_events e
 where e.model_id=p_model_id and e.operation in ('add','set_available','set_total') and e.delta_units>0;
 select max(e.created_at) into v_event from public.inventory_events e where e.model_id=p_model_id;
 return pg_catalog.jsonb_build_object(
  'model_id',p_model_id,'on_hand',v_stock.on_hand,'reserved',v_reserved,
  'pending_delivery',v_pending,'available',v_stock.on_hand-v_reserved-v_pending,
  'blocked',v_stock.blocked,'version',v_stock.version,
  'physical_sold',v_physical,'delivered',v_delivered,'sold',v_physical+v_delivered,
  'published',v_stock.on_hand+v_physical+v_delivered,
  'restocked_at',v_restocked,
  'moved_at',greatest(v_event,v_order,v_reservation));
end;$function$;

-- 2) Avisos: agotados recientes (últimas 24 horas). Lo demás no cambia.
create or replace function public.get_evalia_alerts() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare v_stock jsonb:='[]'::jsonb; v_out jsonb:='[]'::jsonb; v_overdue jsonb; v_unprepared int; v_payments int; v_requests int; v_risk int; m record; s jsonb;
begin
 for m in select id,name,size_label from public.models where is_active order by name loop
  s:=public.get_model_stock(m.id);
  if not coalesce((s->>'blocked')::boolean,false) then
   if (s->>'available')::int<=0 then
    if (s->>'moved_at') is not null and (s->>'moved_at')::timestamptz>=now()-interval '24 hours' then
     v_out:=v_out||jsonb_build_object('model_id',m.id,'name',m.name,'size',m.size_label,'moved_at',s->'moved_at');
    end if;
   elsif (s->>'available')::int<12 then
    v_stock:=v_stock||jsonb_build_object('model_id',m.id,'name',m.name,'size',m.size_label,'available',(s->>'available')::int);
   end if;
  end if;
 end loop;
 with ord as (
  select o.id,o.confirmed_at,c.name,
   (select coalesce(sum(l.subtotal_bs),0) from public.order_lines l where l.order_id=o.id)
   -(select coalesce(sum(p.amount_bs),0) from public.payment_reports p where p.status='approved'
     and (p.order_id=o.id or (o.origin_reservation_id is not null and p.reservation_id=o.origin_reservation_id))) pending
  from public.orders o join public.customers c on c.id=o.customer_id
  where o.status='active' and o.archived_at is null and o.confirmed_at<now()-interval '7 days'
 )
 select jsonb_build_object('count',count(*),'amount',coalesce(sum(pending),0),
  'items',coalesce((select jsonb_agg(jsonb_build_object('order_id',x.id,'reference',substring(x.id::text,1,8),'customer',x.name,'pending',x.pending,
    'days',floor(extract(epoch from now()-x.confirmed_at)/86400)::int) order by x.confirmed_at) from (select * from ord where pending>0 order by confirmed_at limit 5) x),'[]'::jsonb),
  'ids',coalesce((select jsonb_agg(x.id order by x.id) from ord x where x.pending>0),'[]'::jsonb))
  into v_overdue from ord where pending>0;
 select count(*) into v_unprepared from public.orders where status='active' and archived_at is null and prepared_at is null and confirmed_at<now()-interval '3 days';
 select count(*) into v_payments from public.payment_reports where status in ('pending','observed');
 select count(*) into v_requests from public.customer_link_requests where status='pending';
 select count(*) into v_risk from (select customer_id,max(confirmed_at) last from public.orders where status in ('active','completed') group by customer_id) q
  where now()-q.last>interval '45 days' and now()-q.last<=interval '90 days';
 return jsonb_build_object('low_stock',v_stock,'out_of_stock',jsonb_array_length(v_out),'out_of_stock_models',v_out,'overdue',v_overdue,
  'unprepared',v_unprepared,'payments_to_review',v_payments,'link_requests',v_requests,'customers_at_risk',v_risk);
end $$;
revoke all on function public.get_evalia_alerts() from public,anon,service_role;
grant execute on function public.get_evalia_alerts() to authenticated;

-- 3) Preparación por grupo de tallas.
-- Grupo: M → «M»; XL, 2XL y XXL → «XL» (los prepara la misma persona); cualquier otra talla es su propio grupo.
create or replace function evalia_security.size_group(p_size text) returns text
language sql immutable set search_path='' as $$
 select case when upper(btrim(coalesce(p_size,''))) in ('XL','2XL','XXL') then 'XL'
  when btrim(coalesce(p_size,''))='' then 'SIN TALLA'
  else upper(btrim(p_size)) end
$$;
revoke all on function evalia_security.size_group(text) from public,anon,authenticated,service_role;

-- prepared_groups: {"M":{"at":"…","by":"uuid"},"XL":{…}}. Se lee con el pedido (misma RLS), sin consultas extra.
alter table public.orders add column prepared_groups jsonb not null default '{}'::jsonb
 check (jsonb_typeof(prepared_groups)='object');
alter table public.order_preparation_events add column size_group text
 check (size_group is null or length(size_group) between 1 and 20);
-- Quien marca puede ser vendedor: los perfiles de vendedor también viven en admin_profiles (FK sin cambios).

-- Pedidos ya preparados: todos sus grupos quedan preparados con la misma hora y persona.
update public.orders o set prepared_groups=(
 select coalesce(jsonb_object_agg(g.grp,jsonb_build_object('at',o.prepared_at,'by',o.prepared_by)),'{}'::jsonb)
 from (select distinct evalia_security.size_group(l.size_label_snapshot) grp from public.order_lines l where l.order_id=o.id) g)
where o.prepared_at is not null;

-- Editar el pedido reinicia la preparación de todos los grupos (como antes con el pedido completo).
create or replace function public.reset_evalia_preparation_after_edit()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.revision is distinct from old.revision then
  new.preparation_version:=old.preparation_version+1;
  if old.prepared_at is not null or old.prepared_groups<>'{}'::jsonb then
   new.prepared_at:=null; new.prepared_by:=null; new.prepared_groups:='{}'::jsonb;
   insert into public.order_preparation_events(order_id,version,actor_id,prepared,reason)
    values(old.id,new.preparation_version,auth.uid(),false,'order_edited');
  end if;
 end if;
 return new;
end;$$;
revoke all on function public.reset_evalia_preparation_after_edit() from public,anon,authenticated,service_role;

-- Marcar o desmarcar un grupo. Devuelve la nueva versión de preparación.
create function public.set_evalia_order_group_prepared(p_order_id uuid,p_group text,p_prepared boolean,p_expected_version bigint)
returns bigint language plpgsql volatile security definer set search_path='' as $$
declare v_order public.orders%rowtype; v_version bigint; v_groups text[]; v_state jsonb; v_all boolean;
begin
 if not public.is_evalia_staff() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_order_id is null or p_group is null or p_prepared is null or p_expected_version is null or p_expected_version<0 then
  raise exception 'Datos de preparación inválidos' using errcode='22023'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 if not found or v_order.status<>'active' or v_order.archived_at is not null then
  raise exception 'Solo pedidos activos sin archivar' using errcode='23514'; end if;
 if v_order.preparation_version<>p_expected_version then
  raise exception 'El pedido cambió. Actualiza antes de modificar la preparación' using errcode='40001'; end if;
 select array_agg(distinct evalia_security.size_group(l.size_label_snapshot)) into v_groups
 from public.order_lines l where l.order_id=p_order_id;
 if v_groups is null or not (p_group=any(v_groups)) then
  raise exception 'El pedido no tiene prendas de esa talla' using errcode='22023'; end if;
 if (v_order.prepared_groups ? p_group)=p_prepared then return v_order.preparation_version; end if;
 v_state:=case when p_prepared
  then v_order.prepared_groups||jsonb_build_object(p_group,jsonb_build_object('at',clock_timestamp(),'by',auth.uid()))
  else v_order.prepared_groups-p_group end;
 select bool_and(v_state ? g) into v_all from unnest(v_groups) g;
 v_version:=v_order.preparation_version+1;
 update public.orders set prepared_groups=v_state,preparation_version=v_version,
  prepared_at=case when v_all then coalesce(v_order.prepared_at,clock_timestamp()) else null end,
  prepared_by=case when v_all then coalesce(v_order.prepared_by,auth.uid()) else null end
 where id=p_order_id;
 insert into public.order_preparation_events(order_id,version,actor_id,prepared,reason,size_group)
  values(p_order_id,v_version,auth.uid(),p_prepared,'manual',p_group);
 return v_version;
end;$$;
revoke all on function public.set_evalia_order_group_prepared(uuid,text,boolean,bigint) from public,anon,authenticated,service_role;
grant execute on function public.set_evalia_order_group_prepared(uuid,text,boolean,bigint) to authenticated;

-- La función anterior (pedido completo, solo administradores) se mantiene y ahora también marca o limpia todos los grupos.
create or replace function public.set_evalia_order_prepared(p_order_id uuid,p_prepared boolean,p_expected_version bigint)
returns bigint language plpgsql volatile security definer set search_path='' as $$
declare v_order public.orders%rowtype; v_version bigint; v_now timestamptz:=clock_timestamp();
begin
 if not public.is_evalia_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_order_id is null or p_prepared is null or p_expected_version is null or p_expected_version<0 then
  raise exception 'Datos de preparación inválidos' using errcode='22023'; end if;
 select * into v_order from public.orders where id=p_order_id for update;
 if not found or v_order.status<>'active' or v_order.archived_at is not null then
  raise exception 'Solo pedidos activos sin archivar' using errcode='23514'; end if;
 if v_order.preparation_version<>p_expected_version then
  raise exception 'El pedido cambió. Actualiza antes de modificar la preparación' using errcode='40001'; end if;
 if (v_order.prepared_at is not null)=p_prepared then return v_order.preparation_version; end if;
 v_version:=v_order.preparation_version+1;
 update public.orders set prepared_at=case when p_prepared then v_now else null end,
  prepared_by=case when p_prepared then auth.uid() else null end,preparation_version=v_version,
  prepared_groups=case when p_prepared then (
   select coalesce(jsonb_object_agg(g.grp,jsonb_build_object('at',v_now,'by',auth.uid())),'{}'::jsonb)
   from (select distinct evalia_security.size_group(l.size_label_snapshot) grp from public.order_lines l where l.order_id=p_order_id) g)
  else '{}'::jsonb end
 where id=p_order_id;
 insert into public.order_preparation_events(order_id,version,actor_id,prepared,reason)
  values(p_order_id,v_version,auth.uid(),p_prepared,'manual');
 return v_version;
end;$$;
revoke all on function public.set_evalia_order_prepared(uuid,boolean,bigint) from public,anon,authenticated,service_role;
grant execute on function public.set_evalia_order_prepared(uuid,boolean,bigint) to authenticated;

-- Historial de preparación: el vendedor también puede leerlo (marca tallas).
create policy staff_read on public.order_preparation_events for select to authenticated using ((select public.is_evalia_staff()));
commit;
