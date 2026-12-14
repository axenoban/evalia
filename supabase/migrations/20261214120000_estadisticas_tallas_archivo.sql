-- Paquete de mejoras (decisión del propietario, 14-12-2026).
-- 1) Estadísticas por talla: filtro opcional por grupo de tallas (M, XL = XL·2XL·XXL), ventas físicas por talla,
--    prendas por grupo en cada día/mes. Los pedidos archivados como «Registro de prueba o error» ya no cuentan.
--    La comparación con el periodo anterior la arma el panel llamando dos veces a la misma función.
-- 2) Pedidos: archivar en un paso los completados (no toca dinero ni entregas; mismo control que archivar uno).
-- 3) Limpieza: la lectura de 11 tablas tenía dos políticas iguales (admin_read y staff_read). staff_read ya
--    incluye a los administradores (is_evalia_staff = propietario, administrador o vendedor con sesión válida),
--    así que se retira admin_read: nadie gana ni pierde acceso y cada consulta evalúa una política menos.
begin;

-- Pedido de prueba: archivado con el motivo predefinido del diálogo de archivo.
create or replace function evalia_security.is_test_archive(p_reason text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(pg_catalog.lower(pg_catalog.btrim(p_reason)) like 'registro de prueba%',false)
$$;
revoke all on function evalia_security.is_test_archive(text) from public,anon,authenticated,service_role;

-- 1) Estadísticas. La firma cambia (tercer parámetro opcional), por eso se reemplaza la función.
drop function public.get_evalia_owner_stats(timestamptz,timestamptz);
create function public.get_evalia_owner_stats(p_from timestamptz,p_to timestamptz,p_size_group text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare v_days integer; v_bucket text; v_result jsonb;
 v_group text:=nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_size_group,''))),'');
begin
 if not public.is_evalia_owner() then
  raise exception 'Estadísticas exclusivas del propietario' using errcode='42501';
 end if;
 if p_from is null or p_to is null or p_from>=p_to or p_to-p_from>interval '1830 days' then
  raise exception 'Periodo inválido' using errcode='22023';
 end if;
 if v_group is not null and pg_catalog.length(v_group)>20 then
  raise exception 'Talla inválida' using errcode='22023';
 end if;
 v_days:=ceil(extract(epoch from (p_to-p_from))/86400)::integer;
 v_bucket:=case when v_days<=62 then 'day' else 'month' end;
 with ord_all as (
  select o.id,o.customer_id,o.confirmed_at from public.orders o
  where o.status in ('active','completed') and o.confirmed_at>=p_from and o.confirmed_at<p_to
   and not (o.archived_at is not null and evalia_security.is_test_archive(o.archive_reason))
 ), lines as (
  select l.order_id,l.model_name_snapshot,l.size_label_snapshot,
   pg_catalog.upper(pg_catalog.btrim(coalesce(l.size_label_snapshot,''))) size_key,
   evalia_security.size_group(l.size_label_snapshot) grp,l.quantity,l.subtotal_bs
  from public.order_lines l join ord_all on ord_all.id=l.order_id
  where v_group is null or evalia_security.size_group(l.size_label_snapshot)=v_group
 ), ord as (
  select a.* from ord_all a where exists(select 1 from lines l where l.order_id=a.id)
 ), pay as (
  select p.amount_bs,p.approved_at from public.payment_reports p
  where p.status='approved' and p.approved_at>=p_from and p.approved_at<p_to
 ), open_orders as (
  select o.id,
   (select coalesce(sum(l.subtotal_bs),0) from public.order_lines l where l.order_id=o.id) total,
   (select coalesce(sum(p.amount_bs),0) from public.payment_reports p where p.status='approved'
     and (p.order_id=o.id or (o.origin_reservation_id is not null and p.reservation_id=o.origin_reservation_id))) paid
  from public.orders o where o.status='active' and o.archived_at is null
 ), phys as (
  select e.model_id,m.name,m.size_label,e.created_at,
   pg_catalog.upper(pg_catalog.btrim(coalesce(m.size_label,''))) size_key,evalia_security.size_group(m.size_label) grp,
   -e.delta_units units,round(-e.delta_units*coalesce(e.price_dozen_bs,m.price_dozen_bs)/12.0,2) amount
  from public.inventory_events e join public.models m on m.id=e.model_id
  where e.operation in ('physical_sale','set_available') and e.delta_units<0 and e.created_at>=p_from and e.created_at<p_to
   and (v_group is null or evalia_security.size_group(m.size_label)=v_group)
 ), series as (
  select date_trunc(v_bucket,(g at time zone 'America/La_Paz')) bucket
  from generate_series(p_from,p_to-interval '1 second',('1 '||v_bucket)::interval) g
  group by 1
 ), size_rows as (
  select coalesce(a.size_key,b.size_key) size_key,coalesce(a.ou,0) ou,coalesce(a.oa,0) oa,coalesce(a.oc,0) oc,
   coalesce(b.pu,0) pu,coalesce(b.pa,0) pa
  from (select size_key,sum(quantity) ou,sum(subtotal_bs) oa,count(distinct order_id) oc from lines group by 1) a
  full join (select size_key,sum(units) pu,sum(amount) pa from phys group by 1) b on b.size_key=a.size_key
 ), bucket_groups as (
  select z.b,jsonb_object_agg(z.grp,jsonb_build_object('order_units',z.ou,'physical_units',z.pu)) groups from (
   select coalesce(x.b,y.b) b,coalesce(x.grp,y.grp) grp,coalesce(x.u,0) ou,coalesce(y.u,0) pu
   from (select date_trunc(v_bucket,(o.confirmed_at at time zone 'America/La_Paz')) b,l.grp,sum(l.quantity) u
     from ord o join lines l on l.order_id=o.id group by 1,2) x
   full join (select date_trunc(v_bucket,(created_at at time zone 'America/La_Paz')) b,grp,sum(units) u from phys group by 1,2) y
    on y.b=x.b and y.grp=x.grp) z
  group by z.b
 )
 select jsonb_build_object(
  'period',jsonb_build_object('from',p_from,'to',p_to,'bucket',v_bucket,'size_group',v_group),
  'orders',jsonb_build_object('count',(select count(*) from ord),
    'units',(select coalesce(sum(quantity),0) from lines),
    'amount',(select coalesce(sum(subtotal_bs),0) from lines),
    'buyers',(select count(distinct customer_id) from ord)),
  'excluded_tests',(select count(*) from public.orders o where o.status in ('active','completed')
    and o.confirmed_at>=p_from and o.confirmed_at<p_to and o.archived_at is not null and evalia_security.is_test_archive(o.archive_reason)),
  'payments',jsonb_build_object('count',(select count(*) from pay),'amount',(select coalesce(sum(amount_bs),0) from pay)),
  'pending',jsonb_build_object('orders',(select count(*) from open_orders where total>paid),
    'amount',(select coalesce(sum(greatest(total-paid,0)),0) from open_orders)),
  'physical',jsonb_build_object('units',(select coalesce(sum(units),0) from phys),'amount',(select coalesce(sum(amount),0) from phys),
    'models',(select coalesce(jsonb_agg(x order by x.units desc,x.name,x.size),'[]'::jsonb) from (
     select name,size_label size,sum(units) units,sum(amount) amount from phys group by model_id,name,size_label order by units desc,name,size limit 10) x)),
  'new_customers',(select count(*) from public.customers c where c.created_at>=p_from and c.created_at<p_to),
  'models',(select coalesce(jsonb_agg(m order by m.units desc,m.name,m.size),'[]'::jsonb) from (
    select model_name_snapshot name,size_label_snapshot size,sum(quantity) units,sum(subtotal_bs) amount,count(distinct order_id) orders
    from lines group by 1,2 order by units desc,name,size limit 10) m),
  -- Por talla: pedidos y ventas físicas por separado y su total (las físicas son monto estimado a precio lista).
  'sizes',(select coalesce(jsonb_agg(jsonb_build_object('size',s.size_key,'group',evalia_security.size_group(s.size_key),
     'orders',s.oc,'order_units',s.ou,'order_amount',s.oa,'physical_units',s.pu,'physical_amount',s.pa,
     'units',s.ou+s.pu,'amount',s.oa+s.pa) order by s.ou+s.pu desc,s.size_key),'[]'::jsonb) from size_rows s),
  'customers',(select coalesce(jsonb_agg(c order by c.amount desc,c.name),'[]'::jsonb) from (
    select cu.name,count(distinct o.id) orders,sum(l.quantity) units,sum(l.subtotal_bs) amount
    from ord o join public.customers cu on cu.id=o.customer_id join lines l on l.order_id=o.id
    group by cu.id,cu.name order by amount desc,cu.name limit 5) c),
  'series',(select coalesce(jsonb_agg(jsonb_build_object('bucket',to_char(s.bucket,'YYYY-MM-DD'),
     'orders_amount',coalesce(oa.amount,0),'orders',coalesce(oa.n,0),'units',coalesce(oa.units,0),
     'payments_amount',coalesce(pa.amount,0),
     'physical_units',coalesce(ph.units,0),'physical_amount',coalesce(ph.amount,0),
     'groups',coalesce(bg.groups,'{}'::jsonb)) order by s.bucket),'[]'::jsonb)
    from series s
    left join (select date_trunc(v_bucket,(o.confirmed_at at time zone 'America/La_Paz')) b,count(distinct o.id) n,
      sum(l.subtotal_bs) amount,sum(l.quantity) units
      from ord o join lines l on l.order_id=o.id group by 1) oa on oa.b=s.bucket
    left join (select date_trunc(v_bucket,(approved_at at time zone 'America/La_Paz')) b,sum(amount_bs) amount from pay group by 1) pa on pa.b=s.bucket
    left join (select date_trunc(v_bucket,(created_at at time zone 'America/La_Paz')) b,sum(units) units,sum(amount) amount from phys group by 1) ph on ph.b=s.bucket
    left join bucket_groups bg on bg.b=s.bucket)
 ) into v_result;
 return v_result;
end;$function$;
revoke all on function public.get_evalia_owner_stats(timestamptz,timestamptz,text) from public,anon,service_role;
grant execute on function public.get_evalia_owner_stats(timestamptz,timestamptz,text) to authenticated;

-- El detalle del informe Excel excluye los mismos pedidos de prueba (el libro verifica que detalle y resumen coincidan).
create or replace function public.export_evalia_orders(p_from timestamptz,p_to timestamptz)
returns table(reference text,confirmed_at timestamptz,status text,customer text,whatsapp text,fulfillment text,destination text,
 model text,size text,dozens integer,extra_units integer,units integer,price_dozen_bs numeric,subtotal_bs numeric)
language plpgsql stable security definer set search_path='' as $function$
begin
 if not public.is_evalia_owner() then
  raise exception 'Exportación exclusiva del propietario' using errcode='42501';
 end if;
 if p_from is null or p_to is null or p_from>=p_to or p_to-p_from>interval '1830 days' then
  raise exception 'Periodo inválido' using errcode='22023';
 end if;
 if (select count(*) from public.order_lines l join public.orders o on o.id=l.order_id
     where o.status in ('active','completed') and o.confirmed_at>=p_from and o.confirmed_at<p_to
      and not (o.archived_at is not null and evalia_security.is_test_archive(o.archive_reason)))>20000 then
  raise exception 'Demasiadas filas; reduce el periodo' using errcode='54000';
 end if;
 return query
  select substring(o.id::text,1,8),o.confirmed_at,o.status,c.name,c.whatsapp,o.fulfillment_method,o.shipping_destination,
   l.model_name_snapshot,l.size_label_snapshot,l.dozen_count,l.extra_units,l.quantity,l.price_dozen_bs,l.subtotal_bs
  from public.orders o join public.customers c on c.id=o.customer_id join public.order_lines l on l.order_id=o.id
  where o.status in ('active','completed') and o.confirmed_at>=p_from and o.confirmed_at<p_to
   and not (o.archived_at is not null and evalia_security.is_test_archive(o.archive_reason))
  order by o.confirmed_at,o.id,l.model_name_snapshot,l.id;
end;$function$;

-- 2) Archivar completados en un paso. Mismas reglas que archive_evalia_order para un pedido completado:
-- solo administradores, motivo obligatorio, no archiva si hay avisos de pago por revisar y revoca su enlace.
-- No cambia estado, dinero, entregas ni stock. Máximo 500 por llamada.
create function public.archive_evalia_completed_orders(p_completed_before timestamptz,p_reason text)
returns integer language plpgsql volatile security definer set search_path='' as $$
declare v_reason text:=pg_catalog.btrim(coalesce(p_reason,'')); v_ids uuid[]; v_count integer;
begin
 if not public.is_evalia_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_completed_before is null or p_completed_before>now()+interval '5 minutes' or pg_catalog.length(v_reason) not between 1 and 300 then
  raise exception 'Fecha límite y motivo de archivo obligatorios' using errcode='22023';
 end if;
 with picked as (
  select o.id from public.orders o
  where o.status='completed' and o.archived_at is null and coalesce(o.completed_at,o.confirmed_at)<p_completed_before
   and not exists(select 1 from public.payment_reports p where (p.order_id=o.id
     or (o.origin_reservation_id is not null and p.reservation_id=o.origin_reservation_id)) and p.status in ('pending','observed'))
  order by o.id limit 500
  for update of o
 ), done as (
  update public.orders o set archived_at=clock_timestamp(),archived_by=auth.uid(),archive_reason=v_reason
  from picked where o.id=picked.id returning o.id
 ) select count(*)::integer,coalesce(array_agg(id),'{}') into v_count,v_ids from done;
 update public.order_access_links set revoked_at=coalesce(revoked_at,clock_timestamp()) where order_id=any(v_ids);
 return v_count;
end;$$;
revoke all on function public.archive_evalia_completed_orders(timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.archive_evalia_completed_orders(timestamptz,text) to authenticated;

-- 3) Políticas duplicadas de lectura.
drop policy admin_read on public.colors;
drop policy admin_read on public.customers;
drop policy admin_read on public.deliveries;
drop policy admin_read on public.delivery_lines;
drop policy admin_read on public.model_colors;
drop policy admin_read on public.models;
drop policy admin_read on public.order_extra_colors;
drop policy admin_read on public.order_lines;
drop policy admin_read on public.order_preparation_events;
drop policy admin_read on public.orders;
drop policy admin_read on public.payment_reports;
commit;
