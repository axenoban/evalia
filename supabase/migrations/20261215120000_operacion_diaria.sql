-- Paquete «operación diaria» (decisiones del propietario, 15-12-2026). Seguridad sin cambios de alcance:
-- toda función nueva es SECURITY DEFINER con search_path vacío, comprueba el rol en el cuerpo y solo se concede
-- a authenticated. Las funciones existentes de cobro NO cambian de firma (las pestañas abiertas siguen funcionando).
-- 1) Medio de pago (efectivo, QR, transferencia): columna nueva en payment_reports. Los pagos anteriores quedan
--    «sin dato»; los comprobantes del cliente se informan como QR. Las pantallas nuevas registran el cobro con
--    funciones *_with_method que exigen el medio y llaman a las funciones canónicas en la misma transacción.
-- 2) Costo por docena de cada modelo: SOLO el propietario lo ve y lo escribe (tabla con RLS de propietario).
-- 3) Carga en lote de stock: «Cargar llegada» (add) y «Conteo de feria» (set_available) se guardan todo o nada
--    reutilizando adjust_model_inventory (mismas reglas, versión e idempotencia por línea).
-- 4) Resumen del día (cierre de caja) de solo lectura para administradores.
-- 5) Estadísticas del propietario: ganancia estimada con el costo actual y ritmo de venta por modelo.
begin;

-- 1) Medio de pago -------------------------------------------------------------------------------------------
alter table public.payment_reports add column method text
 constraint payment_reports_method_check check (method is null or method in ('cash','qr','transfer'));
comment on column public.payment_reports.method is
 'Medio del cobro: cash, qr o transfer. NULL = sin dato (pagos anteriores al 15-12-2026); los avisos del cliente se cuentan como QR.';

-- Medio efectivo para informes: el del registro o QR para los comprobantes del cliente; si no, «unknown».
create function evalia_security.payment_method_of(p_method text,p_origin text) returns text
language sql immutable set search_path='' as $$
 select coalesce(p_method,case when p_origin='client' then 'qr' end,'unknown')
$$;
revoke all on function evalia_security.payment_method_of(text,text) from public,anon,authenticated,service_role;

create function evalia_security.require_payment_method(p_method text) returns void
language plpgsql immutable set search_path='' as $$
begin
 if p_method is null or p_method not in ('cash','qr','transfer') then
  raise exception 'Elige el medio de pago: efectivo, QR o transferencia' using errcode='22023';
 end if;
end;$$;
revoke all on function evalia_security.require_payment_method(text) from public,anon,authenticated,service_role;

-- Fija el medio de un pago recién creado; un reintento con otro medio se rechaza como datos distintos.
create function evalia_security.set_payment_method(p_payment_id uuid,p_method text) returns void
language plpgsql volatile set search_path='' as $$
declare v_prior text;
begin
 select method into v_prior from public.payment_reports where id=p_payment_id for update;
 if not found then raise exception 'Pago inexistente' using errcode='P0002'; end if;
 if v_prior is not null and v_prior<>p_method then
  raise exception 'Reintento de pago con datos distintos' using errcode='23505';
 end if;
 if v_prior is null then update public.payment_reports set method=p_method where id=p_payment_id; end if;
end;$$;
revoke all on function evalia_security.set_payment_method(uuid,text) from public,anon,authenticated,service_role;

create function public.report_evalia_payment_with_method(
 p_order_id uuid,p_amount numeric,p_request_id uuid,p_method text,p_note text default null
) returns uuid language plpgsql volatile security definer set search_path='' as $$
declare v_id uuid;
begin
 if not public.is_evalia_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 perform evalia_security.require_payment_method(p_method);
 v_id:=public.report_evalia_payment(null,p_order_id,p_amount,p_request_id,p_note);
 perform evalia_security.set_payment_method(v_id,p_method);
 return v_id;
end;$$;
revoke all on function public.report_evalia_payment_with_method(uuid,numeric,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.report_evalia_payment_with_method(uuid,numeric,uuid,text,text) to authenticated;

create function public.quick_evalia_checkout_with_method(
 p_order_id uuid,p_action text,p_request_id uuid,p_method text,p_note text default null,
 p_money_received boolean default false,p_goods_delivered boolean default false
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_result jsonb; v_payment uuid;
begin
 if not public.is_evalia_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_action in ('pay','pay_deliver') then
  perform evalia_security.require_payment_method(p_method);
 elsif p_method is not null then
  raise exception 'La entrega sin cobro no lleva medio de pago' using errcode='22023';
 end if;
 v_result:=public.quick_evalia_checkout(p_order_id,p_action,p_request_id,p_note,p_money_received,p_goods_delivered);
 if p_method is not null then
  select payment_report_id into v_payment from public.order_quick_actions where request_id=p_request_id;
  if v_payment is null then raise exception 'Cobro sin registro de pago' using errcode='23514'; end if;
  perform evalia_security.set_payment_method(v_payment,p_method);
 end if;
 return v_result;
end;$$;
revoke all on function public.quick_evalia_checkout_with_method(uuid,text,uuid,text,text,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.quick_evalia_checkout_with_method(uuid,text,uuid,text,text,boolean,boolean) to authenticated;

-- 2) Costo por modelo (solo propietario) ------------------------------------------------------------------------
create table public.model_costs(
 model_id uuid primary key references public.models(id) on delete cascade,
 cost_dozen_bs numeric(12,2) not null check (cost_dozen_bs>=0 and cost_dozen_bs<=999999.99),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references public.admin_profiles(user_id) on delete restrict
);
alter table public.model_costs enable row level security;
revoke all on table public.model_costs from public,anon,authenticated,service_role;
grant select on table public.model_costs to authenticated;
create policy owner_read on public.model_costs for select to authenticated using ((select public.is_evalia_owner()));

-- p_items: [{"model_id":uuid,"cost_dozen":número o null}] (null borra el costo). Máximo 300 por llamada.
create function public.set_evalia_model_costs(p_items jsonb) returns integer
language plpgsql volatile security definer set search_path='' as $$
declare v_item jsonb; v_model uuid; v_cost numeric; v_count integer:=0;
begin
 if not public.is_evalia_owner() then raise exception 'Costos exclusivos del propietario' using errcode='42501'; end if;
 if p_items is null or pg_catalog.jsonb_typeof(p_items)<>'array' or pg_catalog.jsonb_array_length(p_items) not between 1 and 300 then
  raise exception 'Lista de costos inválida' using errcode='22023';
 end if;
 for v_item in select value from pg_catalog.jsonb_array_elements(p_items) loop
  begin
   v_model:=(v_item->>'model_id')::uuid;
   v_cost:=case when v_item->'cost_dozen' is null or pg_catalog.jsonb_typeof(v_item->'cost_dozen')='null' then null
    else (v_item->>'cost_dozen')::numeric end;
  exception when others then raise exception 'Costo inválido' using errcode='22023';
  end;
  if v_model is null or (v_cost is not null and (v_cost<0 or v_cost>999999.99 or v_cost<>round(v_cost,2))) then
   raise exception 'Costo inválido' using errcode='22023';
  end if;
  perform 1 from public.models where id=v_model;
  if not found then raise exception 'Modelo inexistente' using errcode='P0002'; end if;
  if v_cost is null then
   delete from public.model_costs where model_id=v_model;
  else
   insert into public.model_costs(model_id,cost_dozen_bs,updated_at,updated_by) values(v_model,v_cost,now(),auth.uid())
   on conflict (model_id) do update set cost_dozen_bs=excluded.cost_dozen_bs,updated_at=excluded.updated_at,updated_by=excluded.updated_by
   where public.model_costs.cost_dozen_bs is distinct from excluded.cost_dozen_bs;
  end if;
  v_count:=v_count+1;
 end loop;
 return v_count;
end;$$;
revoke all on function public.set_evalia_model_costs(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.set_evalia_model_costs(jsonb) to authenticated;

-- 3) Stock en lote ------------------------------------------------------------------------------------------
-- p_items: [{"model_id","operation":"add"|"set_available","units","expected_version","request_id"}], 1 a 200 modelos
-- distintos. Una sola transacción: si una línea falla (versión cambiada, prendas comprometidas…) no se guarda nada.
create function public.adjust_evalia_inventory_batch(p_items jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_item jsonb; v_results jsonb:='[]'::jsonb; v_model uuid; v_op text; v_units integer; v_version bigint; v_request uuid;
begin
 if not public.is_evalia_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if p_items is null or pg_catalog.jsonb_typeof(p_items)<>'array' or pg_catalog.jsonb_array_length(p_items) not between 1 and 200 then
  raise exception 'Lista de stock inválida' using errcode='22023';
 end if;
 if (select count(distinct value->>'model_id') from pg_catalog.jsonb_array_elements(p_items))<>pg_catalog.jsonb_array_length(p_items) then
  raise exception 'Cada modelo puede aparecer una sola vez' using errcode='22023';
 end if;
 -- Orden fijo de bloqueo para evitar esperas cruzadas entre dos cargas simultáneas.
 for v_item in select value from pg_catalog.jsonb_array_elements(p_items) order by value->>'model_id' loop
  begin
   v_model:=(v_item->>'model_id')::uuid; v_op:=v_item->>'operation'; v_units:=(v_item->>'units')::integer;
   v_version:=(v_item->>'expected_version')::bigint; v_request:=(v_item->>'request_id')::uuid;
  exception when others then raise exception 'Línea de stock inválida' using errcode='22023';
  end;
  if v_op is null or v_op not in ('add','set_available') then
   raise exception 'Operación de lote no permitida' using errcode='22023';
  end if;
  v_results:=v_results||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('model_id',v_model,
   'result',public.adjust_model_inventory(v_model,v_op,v_units,v_version,v_request)));
 end loop;
 return v_results;
end;$$;
revoke all on function public.adjust_evalia_inventory_batch(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.adjust_evalia_inventory_batch(jsonb) to authenticated;

-- 4) Resumen del día (hora de Bolivia), solo lectura -----------------------------------------------------------
create function public.get_evalia_day_summary(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 v_today date:=(now() at time zone 'America/La_Paz')::date;
 v_day date:=coalesce(p_day,v_today);
 v_from timestamptz; v_to timestamptz; v_result jsonb;
begin
 if not public.is_evalia_admin() then raise exception 'Acceso administrativo requerido' using errcode='42501'; end if;
 if v_day>v_today or v_day<v_today-400 then raise exception 'Día inválido' using errcode='22023'; end if;
 v_from:=(v_day::timestamp at time zone 'America/La_Paz'); v_to:=v_from+interval '1 day';
 with ord as (
  select o.id from public.orders o
  where o.status in ('active','completed') and o.confirmed_at>=v_from and o.confirmed_at<v_to
   and not (o.archived_at is not null and evalia_security.is_test_archive(o.archive_reason))
 ), pay as (
  select evalia_security.payment_method_of(p.method,p.origin) method,p.amount_bs from public.payment_reports p
  where p.status='approved' and p.approved_at>=v_from and p.approved_at<v_to
 ), deliv as (
  select d.order_id,dl.quantity from public.deliveries d join public.delivery_lines dl on dl.delivery_id=d.id
  where d.delivered_at>=v_from and d.delivered_at<v_to
 ), phys as (
  select m.id model_id,m.name,m.size_label,-e.delta_units units,
   round(-e.delta_units*coalesce(e.price_dozen_bs,m.price_dozen_bs)/12.0,2) amount
  from public.inventory_events e join public.models m on m.id=e.model_id
  where e.operation in ('physical_sale','set_available') and e.delta_units<0 and e.created_at>=v_from and e.created_at<v_to
 ), arrivals as (
  -- Prendas nuevas: «Añadir», alta de modelo con stock y «Registrar disponibles» que sube (mismo criterio que «Stock nuevo»).
  select m.id model_id,m.name,m.size_label,evalia_security.size_group(m.size_label) grp,e.delta_units units,m.price_dozen_bs
  from public.inventory_events e join public.models m on m.id=e.model_id
  where e.operation in ('add','set_total','set_available') and e.delta_units>0 and e.created_at>=v_from and e.created_at<v_to
 ), open_orders as (
  select o.id,o.prepared_at,
   (select coalesce(sum(l.subtotal_bs),0) from public.order_lines l where l.order_id=o.id) total,
   (select coalesce(sum(p.amount_bs),0) from public.payment_reports p where p.status='approved'
     and (p.order_id=o.id or (o.origin_reservation_id is not null and p.reservation_id=o.origin_reservation_id))) paid,
   (select coalesce(sum(l.quantity),0) from public.order_lines l where l.order_id=o.id)
    -(select coalesce(sum(dl.quantity),0) from public.delivery_lines dl join public.deliveries d on d.id=dl.delivery_id where d.order_id=o.id) remaining
  from public.orders o where o.status='active' and o.archived_at is null
 )
 select jsonb_build_object(
  'day',v_day,
  'orders',(select jsonb_build_object('count',count(distinct ord.id),'units',coalesce(sum(l.quantity),0),'amount',coalesce(sum(l.subtotal_bs),0))
    from ord left join public.order_lines l on l.order_id=ord.id),
  'payments',jsonb_build_object('count',(select count(*) from pay),'amount',(select coalesce(sum(amount_bs),0) from pay),
    'by_method',(select coalesce(jsonb_agg(jsonb_build_object('method',x.method,'count',x.n,'amount',x.amount)
      order by array_position(array['cash','qr','transfer','unknown'],x.method)),'[]'::jsonb)
     from (select method,count(*) n,sum(amount_bs) amount from pay group by method) x)),
  'payments_to_review',(select count(*) from public.payment_reports where status in ('pending','observed')),
  'deliveries',jsonb_build_object('orders',(select count(distinct order_id) from deliv),'units',(select coalesce(sum(quantity),0) from deliv)),
  'completed',(select count(*) from public.orders o where o.status='completed' and o.completed_at>=v_from and o.completed_at<v_to),
  'physical',jsonb_build_object('units',(select coalesce(sum(units),0) from phys),'amount',(select coalesce(sum(amount),0) from phys),
    'models',(select coalesce(jsonb_agg(x order by x.units desc,x.name),'[]'::jsonb) from (
      select name,size_label size,sum(units) units,sum(amount) amount from phys group by model_id,name,size_label order by units desc,name limit 15) x)),
  'arrivals',jsonb_build_object('units',(select coalesce(sum(units),0) from arrivals),
    'amount',(select coalesce(round(sum(units*price_dozen_bs/12.0),2),0) from arrivals),
    'groups',(select coalesce(jsonb_object_agg(grp,u),'{}'::jsonb) from (select grp,sum(units) u from arrivals group by grp) g),
    'models',(select coalesce(jsonb_agg(x order by x.name,x.size),'[]'::jsonb) from (
      select name,size_label size,sum(units) units from arrivals group by model_id,name,size_label order by name,size_label limit 200) x)),
  'pending',jsonb_build_object('orders',(select count(*) from open_orders where total>paid),
    'amount',(select coalesce(sum(greatest(total-paid,0)),0) from open_orders)),
  'ready',jsonb_build_object('orders',(select count(*) from open_orders where prepared_at is not null and remaining>0),
    'oldest_days',(select coalesce(max(extract(day from now()-prepared_at))::integer,0) from open_orders where prepared_at is not null and remaining>0))
 ) into v_result;
 return v_result;
end;$$;
revoke all on function public.get_evalia_day_summary(date) from public,anon,authenticated,service_role;
grant execute on function public.get_evalia_day_summary(date) to authenticated;

-- 5) Estadísticas: misma firma y mismas cifras; se agregan «profit» (ganancia con el costo actual de cada modelo)
--    y «velocity» (ritmo de venta por modelo en el periodo). Ambas solo para el propietario, como el resto.
create or replace function public.get_evalia_owner_stats(p_from timestamptz,p_to timestamptz,p_size_group text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare v_days integer; v_bucket text; v_result jsonb;
 v_group text:=nullif(pg_catalog.upper(pg_catalog.btrim(coalesce(p_size_group,''))),'');
 v_end timestamptz:=least(now(),p_to);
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
  select l.order_id,l.model_id,l.model_name_snapshot,l.size_label_snapshot,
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
 ), sales as (
  -- Ventas del periodo por modelo: pedidos confirmados (sin pruebas) + ventas físicas a precio lista.
  select model_id,quantity units,subtotal_bs amount,o.confirmed_at at_time from lines l join ord o on o.id=l.order_id
  union all select model_id,units,amount,created_at from phys
 ), by_model as (
  select s.model_id,sum(s.units) units,sum(s.amount) amount,max(s.at_time) last_sale_at,
   c.cost_dozen_bs,round(sum(s.units)*c.cost_dozen_bs/12.0,2) cost
  from sales s left join public.model_costs c on c.model_id=s.model_id group by s.model_id,c.cost_dozen_bs
 ), velocity as (
  select m.id,m.name,m.size_label size,coalesce(b.units,0) sold,b.last_sale_at,
   greatest(p_from,m.created_at) since,
   (public.get_model_stock(m.id)->>'available')::integer available
  from public.models m left join by_model b on b.model_id=m.id
  where (v_group is null or evalia_security.size_group(m.size_label)=v_group)
   and m.created_at<=v_end and (b.units>0 or m.is_active)
 ), velocity_days as (
  select v.*,greatest(1,ceil(extract(epoch from (case when v.available<=0 and v.last_sale_at is not null then v.last_sale_at else v_end end)-v.since)/86400))::integer days
  from velocity v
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
    left join bucket_groups bg on bg.b=s.bucket),
  -- Ganancia estimada: ventas de modelos con costo menos docenas vendidas × costo actual por docena.
  'profit',(select jsonb_build_object(
     'revenue',coalesce(sum(amount) filter (where cost_dozen_bs is not null),0),
     'cost',coalesce(sum(cost) filter (where cost_dozen_bs is not null),0),
     'units',coalesce(sum(units) filter (where cost_dozen_bs is not null),0),
     'units_without_cost',coalesce(sum(units) filter (where cost_dozen_bs is null),0),
     'amount_without_cost',coalesce(sum(amount) filter (where cost_dozen_bs is null),0),
     'models_without_cost',count(*) filter (where cost_dozen_bs is null),
     'models',(select coalesce(jsonb_agg(x order by x.profit desc,x.name),'[]'::jsonb) from (
       select m.name,m.size_label size,b.units,b.amount,b.cost,b.amount-b.cost profit
       from by_model b join public.models m on m.id=b.model_id where b.cost_dozen_bs is not null
       order by b.amount-b.cost desc,m.name limit 10) x))
    from by_model),
  -- Ritmo de venta: prendas vendidas en el periodo por día desde que el modelo está a la venta (o desde el inicio
  -- del periodo). Si ya no quedan libres, los días se cuentan hasta la última venta.
  'velocity',jsonb_build_object(
    'models',(select coalesce(jsonb_agg(x order by x.per_day desc,x.sold desc,x.name),'[]'::jsonb) from (
      select name,size,sold,days,round(sold::numeric/days,1) per_day,available,since,last_sale_at,
       case when available>0 and sold>0 then ceil(available*days::numeric/sold)::integer end days_left
      from velocity_days where sold>0 order by sold::numeric/days desc,sold desc,name limit 15) x),
    'idle',(select coalesce(jsonb_agg(x order by x.available desc,x.name),'[]'::jsonb) from (
      select name,size,available,since,days from velocity_days
      where sold=0 and available>=12 and days>=3 order by available desc,name limit 10) x))
 ) into v_result;
 return v_result;
end;$function$;
commit;
