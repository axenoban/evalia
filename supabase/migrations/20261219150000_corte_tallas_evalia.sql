-- Ajuste de Corte y socios (19-12-2026, decisiones del propietario después de cargar la ficha XL):
--  1. Tallas de Evalia: los cortes, el cierre del día y el mes cuentan SOLO las tallas de Evalia (hoy M). Las otras
--     tallas (XL, 2XL) se publican y se lleva su stock, pero no son de Evalia. Costos por talla sigue con todas.
--     Pedido mixto: cuenta solo la parte de las tallas de Evalia y, de sus pagos, la misma proporción.
--  2. El primer corte empieza el 18-12-2026 (la llegada y las ventas de ese día). El propietario puede cambiar el
--     inicio mientras no haya cierres guardados. Cada llegada empieza el día en que se carga.
--  3. Un corte se cierra cuando el propietario decide, con fecha de fin (hoy o un día anterior desde su inicio), sin
--     esperar 90 % ni que se recojan los pedidos. Lo que queda (y lo vendido después del fin) pasa al corte siguiente
--     abierto; si no hay ninguno, espera la próxima llegada. «Listo para cerrar» (90 %) queda solo como aviso.
--  4. Cierre del día: total cobrado y, de eso, la parte de otras tallas (sugerida a precio de lista, editable).
--     Para Evalia cuenta total − otras tallas.
-- Sin cambios en tablas operativas. En producción no hay cierres guardados (corte, día ni mes) al aplicar.

-- 0) Nada cerrado todavía: mover el inicio no cambia ningún resultado guardado.
do $$ begin
 if exists(select 1 from public.finance_cut_closures) or exists(select 1 from public.finance_period_closes) then
  raise exception 'Hay cortes o meses cerrados: revisar antes de mover el inicio de los cortes';
 end if;
end $$;

-- 1) Tablas -------------------------------------------------------------------------------------------------------
alter table public.finance_settings add column evalia_sizes text[] not null default array['M']::text[]
 check (cardinality(evalia_sizes) between 1 and 20 and pg_catalog.array_position(evalia_sizes,null) is null);

alter table public.finance_cut_closures add column end_date date;
update public.finance_cut_closures set end_date=(closed_at at time zone 'America/La_Paz')::date;
alter table public.finance_cut_closures alter column end_date set not null;
alter table public.finance_cut_closures add constraint finance_cut_closures_end_check check (end_date>=cut_date);

alter table public.finance_day_closes
 add column others_cents bigint not null default 0,
 add column others_units integer not null default 0 check (others_units>=0),
 add column others_list_cents bigint not null default 0 check (others_list_cents>=0),
 add constraint finance_day_closes_others_check check (others_cents>=0 and others_cents<=total_cents);

-- 2) Funciones internas -------------------------------------------------------------------------------------------
create or replace function evalia_security.owned_sizes() returns text[]
language sql stable set search_path='' as $$
 select coalesce((select s.evalia_sizes from public.finance_settings s),array[]::text[]);
$$;

-- El inicio y las tallas de Evalia quedan fijos con el primer cierre guardado (día, corte o mes).
create or replace function evalia_security.settings_lock() returns text
language sql stable set search_path='' as $$
 select case when exists(select 1 from public.finance_period_closes) then 'Ya hay un mes cerrado'
  when exists(select 1 from public.finance_cut_closures) then 'Ya hay un corte cerrado'
  when exists(select 1 from public.finance_day_closes) then 'Ya hay un cierre del día guardado' end;
$$;

-- Costo por docena fijado para las prendas que llegaron el día p_day: ficha de la talla y precio de la tela vigentes
-- al terminar ese día. Si la talla todavía no tenía ficha, el vigente al terminar el primer día en que tuvo ficha (una
-- ficha corregida ese mismo día cuenta como la primera). Si nunca tuvo, null.
create or replace function evalia_security.cut_lot_cost(p_size text, p_day date) returns bigint
language plpgsql stable set search_path='' as $$
declare v_day date:=p_day; v_end timestamptz; v_sheet public.finance_size_cost_sheets; v_price bigint;
begin
 if not exists(select 1 from public.finance_size_cost_sheets s where s.size_label=p_size and s.created_at<evalia_security.bolivia_start(p_day+1)) then
  select evalia_security.bolivia_day(min(s.created_at)) into v_day from public.finance_size_cost_sheets s where s.size_label=p_size;
  if v_day is null then return null; end if;
 end if;
 v_end:=evalia_security.bolivia_start(v_day+1);
 select * into v_sheet from public.finance_size_cost_sheets where size_label=p_size and created_at<v_end order by version desc limit 1;
 select f.price_cents_per_meter into v_price from public.finance_fabric_prices f where f.applied and f.recorded_at<v_end order by f.seq desc limit 1;
 if v_price is null then return v_sheet.dozen_cost_cents; end if;
 return evalia_security.size_dozen_cost_cents(v_sheet.meters_per_color,v_sheet.units_per_color,v_sheet.colors,v_sheet.items,v_price);
end $$;

-- Corte que informa una venta de un lote: el del lote, o el siguiente si el corte se cerró antes de la venta. Si ya no
-- hay corte siguiente, null: espera la próxima llegada.
create or replace function evalia_security.cut_report_date(p_cut date, p_at timestamptz, p_cuts date[], p_closed timestamptz[])
returns date language plpgsql immutable set search_path='' as $$
declare i integer:=pg_catalog.array_position(p_cuts,p_cut); n integer:=coalesce(pg_catalog.array_length(p_cuts,1),0);
begin
 if i is null then return p_cut; end if;
 while i<=n and p_closed[i] is not null and p_at>=p_closed[i] loop i:=i+1; end loop;
 if i>n then return null; end if;
 return p_cuts[i];
end $$;

-- Motor de cortes, solo con las tallas de Evalia. Por modelo, en orden de tiempo: llegadas (nuevo lote o se suman al
-- del mismo día), correcciones (las que suben se suman al lote más nuevo; las que bajan descuentan desde el más nuevo)
-- y ventas (salen del lote más antiguo con prendas). Una venta registrada antes de cargar su stock (pedido confirmado y
-- después «Cargar llegada») queda pendiente y sale de la próxima llegada o corrección que sube de ese modelo; solo lo
-- que nunca tuvo stock queda sin asignar. Devuelve filas 'lot' y 'alloc' (cada parte de una venta).
create or replace function evalia_security.cut_flows()
returns table(row_kind text, lot_no integer, model_id uuid, cut_date date, report_date date, units integer, remaining integer,
 dozen_cost_cents bigint, sale_kind text, order_id uuid, sale_ref uuid, sale_at timestamptz, revenue_cents bigint, cost_cents bigint)
language plpgsql stable set search_path='' as $$
declare
 v_start date; v_t0 timestamptz; v_sizes text[]; v_cuts date[]; v_closed timestamptz[]; v_lot integer:=0; v_base integer;
 m record; e record; l_cut date[]; l_units integer[]; l_rem integer[]; l_cost bigint[]; n integer;
 v_initial bigint; v_left integer; v_rev_left bigint; v_take integer; v_piece bigint; v_day date; i integer;
 p_units integer[]; p_rev bigint[]; p_ref uuid[]; p_ord uuid[]; p_at timestamptz[]; np integer; j integer;
begin
 select s.cuts_start_date,s.evalia_sizes into v_start,v_sizes from public.finance_settings s;
 if v_start is null then return; end if;
 v_t0:=evalia_security.bolivia_start(v_start);
 select pg_catalog.array_agg(x.d order by x.d) into v_cuts from (
  select v_start d union
  select greatest(v_start,evalia_security.bolivia_day(ev.created_at)) from public.inventory_events ev
  join public.models mo on mo.id=ev.model_id
  where ev.created_at>=v_t0 and ev.operation in ('add','set_total') and ev.delta_units>0 and mo.size_label=any(v_sizes)) x;
 select pg_catalog.array_agg(c.closed_at order by u.ord) into v_closed
  from pg_catalog.unnest(v_cuts) with ordinality u(d,ord) left join public.finance_cut_closures c on c.cut_date=u.d;
 for m in
  select mo.id,mo.size_label,mo.price_dozen_bs,
   mi.on_hand::bigint
   -coalesce((select sum(ol.quantity) from public.order_lines ol join public.orders o on o.id=ol.order_id
     where ol.model_id=mo.id and o.status<>'voided'),0)
   +coalesce((select sum(dl.quantity) from public.delivery_lines dl join public.order_lines ol on ol.id=dl.order_line_id
     where ol.model_id=mo.id),0) x_now
  from public.models mo join public.model_inventory mi on mi.model_id=mo.id
  where mo.size_label=any(v_sizes)
  order by mo.id
 loop
  -- Stock al inicio = stock actual − movimientos desde el inicio + pedidos confirmados desde el inicio (los de prueba
  -- archivados no son ventas: restan como corrección).
  v_initial:=m.x_now
   -coalesce((select sum(ev.delta_units) from public.inventory_events ev where ev.model_id=m.id and ev.created_at>=v_t0),0)
   +coalesce((select sum(ol.quantity) from public.order_lines ol join public.orders o on o.id=ol.order_id
     where ol.model_id=m.id and o.status in ('active','completed') and o.confirmed_at>=v_t0),0);
  l_cut:=array[]::date[]; l_units:=array[]::integer[]; l_rem:=array[]::integer[]; l_cost:=array[]::bigint[]; n:=0;
  p_units:=array[]::integer[]; p_rev:=array[]::bigint[]; p_ref:=array[]::uuid[]; p_ord:=array[]::uuid[]; p_at:=array[]::timestamptz[]; np:=0;
  v_base:=v_lot;
  if v_initial>0 then
   n:=1; l_cut[1]:=v_start; l_units[1]:=v_initial; l_rem[1]:=v_initial; l_cost[1]:=evalia_security.cut_lot_cost(m.size_label,v_start);
  end if;
  for e in
   select z.* from (
    select ev.created_at t,
     case when ev.operation in ('add','set_total') and ev.delta_units>0 then 0
          when ev.operation in ('physical_sale','set_available') and ev.delta_units<0 then 2 else 1 end k,
     ev.delta_units d,ev.request_id ref,null::uuid ord_id,
     case when ev.delta_units<0 then round(-ev.delta_units*coalesce(ev.price_dozen_bs,m.price_dozen_bs)*100/12.0)::bigint else 0 end rev
    from public.inventory_events ev where ev.model_id=m.id and ev.created_at>=v_t0 and ev.delta_units<>0
    union all
    select o.confirmed_at,case when o.archived_at is not null and evalia_security.is_test_archive(o.archive_reason) then 1 else 2 end,
     -ol.quantity,ol.id,o.id,round(ol.subtotal_bs*100)::bigint
    from public.order_lines ol join public.orders o on o.id=ol.order_id
    where ol.model_id=m.id and ol.quantity>0 and o.status in ('active','completed') and o.confirmed_at>=v_t0
   ) z order by z.t,z.k,z.ref
  loop
   if e.k=0 then
    v_day:=greatest(v_start,evalia_security.bolivia_day(e.t));
    if n>0 and l_cut[n]=v_day then l_units[n]:=l_units[n]+e.d; l_rem[n]:=l_rem[n]+e.d;
    else n:=n+1; l_cut[n]:=v_day; l_units[n]:=e.d; l_rem[n]:=e.d; l_cost[n]:=evalia_security.cut_lot_cost(m.size_label,v_day);
    end if;
   elsif e.k=1 then
    if e.d>0 then
     if n=0 then n:=1; l_cut[1]:=v_start; l_units[1]:=e.d; l_rem[1]:=e.d; l_cost[1]:=evalia_security.cut_lot_cost(m.size_label,v_start);
     else l_units[n]:=l_units[n]+e.d; l_rem[n]:=l_rem[n]+e.d; end if;
    else
     v_left:=-e.d; i:=n;
     while v_left>0 and i>=1 loop
      v_take:=least(v_left,l_rem[i]);
      if v_take>0 then l_rem[i]:=l_rem[i]-v_take; l_units[i]:=l_units[i]-v_take; v_left:=v_left-v_take; end if;
      i:=i-1;
     end loop;
    end if;
   else
    v_left:=-e.d; v_rev_left:=e.rev; i:=1;
    while v_left>0 loop
     while i<=n and l_rem[i]<=0 loop i:=i+1; end loop;
     if i>n then
      -- Sin prendas en ningún lote: queda pendiente hasta que suba el stock de este modelo.
      np:=np+1; p_units[np]:=v_left; p_rev[np]:=v_rev_left; p_ref[np]:=e.ref; p_ord[np]:=e.ord_id; p_at[np]:=e.t;
      exit;
     end if;
     v_take:=least(v_left,l_rem[i]);
     v_piece:=case when v_take=v_left then v_rev_left else round(e.rev*v_take::numeric/(-e.d))::bigint end;
     row_kind:='alloc'; lot_no:=v_base+i; model_id:=m.id; cut_date:=l_cut[i];
     report_date:=evalia_security.cut_report_date(l_cut[i],e.t,v_cuts,v_closed); units:=v_take; remaining:=null;
     dozen_cost_cents:=l_cost[i]; sale_kind:=case when e.ord_id is null then 'physical' else 'order' end; order_id:=e.ord_id;
     sale_ref:=e.ref; sale_at:=e.t; revenue_cents:=v_piece;
     cost_cents:=case when l_cost[i] is null then null else round(v_take*l_cost[i]/12.0)::bigint end;
     return next;
     l_rem[i]:=l_rem[i]-v_take; v_left:=v_left-v_take; v_rev_left:=v_rev_left-v_piece;
    end loop;
   end if;
   -- Subió el stock: las ventas pendientes salen primero de ese lote, en orden.
   if np>0 and n>0 and (e.k=0 or e.d>0) then
    j:=1;
    while j<=np and l_rem[n]>0 loop
     if p_units[j]>0 then
      v_take:=least(p_units[j],l_rem[n]);
      v_piece:=case when v_take=p_units[j] then p_rev[j] else round(p_rev[j]*v_take::numeric/p_units[j])::bigint end;
      row_kind:='alloc'; lot_no:=v_base+n; model_id:=m.id; cut_date:=l_cut[n];
      report_date:=evalia_security.cut_report_date(l_cut[n],p_at[j],v_cuts,v_closed); units:=v_take; remaining:=null;
      dozen_cost_cents:=l_cost[n]; sale_kind:=case when p_ord[j] is null then 'physical' else 'order' end; order_id:=p_ord[j];
      sale_ref:=p_ref[j]; sale_at:=p_at[j]; revenue_cents:=v_piece;
      cost_cents:=case when l_cost[n] is null then null else round(v_take*l_cost[n]/12.0)::bigint end;
      return next;
      l_rem[n]:=l_rem[n]-v_take; p_units[j]:=p_units[j]-v_take; p_rev[j]:=p_rev[j]-v_piece;
     end if;
     j:=j+1;
    end loop;
   end if;
  end loop;
  -- Ventas que nunca tuvieron stock (diferencia de conteo): sin corte, con el costo de la talla ese día.
  for j in 1..np loop
   if p_units[j]>0 then
    row_kind:='alloc'; lot_no:=null; model_id:=m.id; cut_date:=null; report_date:=null; units:=p_units[j]; remaining:=null;
    dozen_cost_cents:=evalia_security.cut_lot_cost(m.size_label,evalia_security.bolivia_day(p_at[j]));
    sale_kind:=case when p_ord[j] is null then 'physical' else 'order' end; order_id:=p_ord[j]; sale_ref:=p_ref[j]; sale_at:=p_at[j];
    revenue_cents:=p_rev[j]; cost_cents:=case when dozen_cost_cents is null then null else round(p_units[j]*dozen_cost_cents/12.0)::bigint end;
    return next;
   end if;
  end loop;
  for i in 1..n loop
   row_kind:='lot'; lot_no:=v_base+i; model_id:=m.id; cut_date:=l_cut[i];
   report_date:=evalia_security.cut_report_date(l_cut[i],now(),v_cuts,v_closed); units:=l_units[i]; remaining:=l_rem[i];
   dozen_cost_cents:=l_cost[i]; sale_kind:=null; order_id:=null; sale_ref:=null; sale_at:=null; revenue_cents:=null; cost_cents:=null;
   return next;
  end loop;
  v_lot:=v_lot+n;
 end loop;
end $$;

-- Resumen de cortes (lo usan la lectura y el cierre). Cada lote recorre los cortes desde el suyo hasta donde está hoy:
-- entra lo que no se vendió en los anteriores; un corte cerrado pasa lo que le quedó al siguiente. Lo que pasa de un
-- corte cerrado sin corte siguiente queda «en espera» (paso 'infinity') hasta la próxima llegada.
create or replace function evalia_security.cuts_summary() returns jsonb
language sql stable set search_path='' as $$
 with f as materialized (select * from evalia_security.cut_flows()),
 st as (select s.cuts_start_date d0 from public.finance_settings s),
 lots as (select f.*,coalesce(f.report_date,'infinity'::date) rd from f where f.row_kind='lot'),
 al as (select f.*,coalesce(f.report_date,'infinity'::date) rd from f where f.row_kind='alloc' and f.lot_no is not null),
 cut_dates as (select d0 d from st union select l.cut_date from lots l union select l.rd from lots l union select a.rd from al a
  union select 'infinity'::date),
 steps as (
  select l.lot_no,l.model_id,l.cut_date origin,l.units cap,l.remaining rem,l.dozen_cost_cents cost,c.d step,c.d=l.rd is_last
  from lots l join cut_dates c on c.d between l.cut_date and l.rd),
 sold as (
  select a.lot_no,a.rd,sum(a.units) u,sum(a.revenue_cents) rev,sum(a.cost_cents) cost,
   sum(a.units) filter (where a.cost_cents is null) unk,sum(a.revenue_cents) filter (where a.cost_cents is not null) rev_known
  from al a group by a.lot_no,a.rd),
 flow as (
  select s.*,coalesce(x.u,0)::bigint u,coalesce(x.rev,0)::bigint rev,coalesce(x.cost,0)::bigint cost_sold,coalesce(x.unk,0)::bigint unk,
   coalesce(x.rev_known,0)::bigint rev_known,
   s.cap-coalesce(sum(coalesce(x.u,0)) over (partition by s.lot_no order by s.step rows between unbounded preceding and 1 preceding),0) entered
  from steps s left join sold x on x.lot_no=s.lot_no and x.rd=s.step),
 per_model as (
  select fl.step,fl.model_id,fl.origin,max(fl.cost) cost,sum(fl.entered) entered,sum(fl.u) u,sum(fl.rev) rev,sum(fl.cost_sold) cost_sold,
   sum(fl.unk) unk,sum(fl.rev_known) rev_known,
   sum(case when fl.is_last then fl.rem else 0 end) rem,sum(case when fl.is_last then 0 else fl.entered-fl.u end) passed,
   sum(case when fl.is_last and fl.cost is not null then round(fl.rem*fl.cost/12.0) else 0 end) rem_cost
  from flow fl group by fl.step,fl.model_id,fl.origin),
 cuts as (
  select c.d,c.d=(select d0 from st) is_initial,cl.closed_at,cl.end_date,cl.snapshot,cl.sold_percent,
   coalesce(sum(p.entered),0) entered,coalesce(sum(p.entered) filter (where p.origin=c.d),0) own_in,
   coalesce(sum(p.u),0) u,coalesce(sum(p.rev),0) rev,coalesce(sum(p.cost_sold),0) cost_sold,coalesce(sum(p.unk),0) unk,
   coalesce(sum(p.rev_known),0) rev_known,coalesce(sum(p.rem),0) rem,coalesce(sum(p.passed),0) passed,coalesce(sum(p.rem_cost),0) rem_cost
  from cut_dates c left join per_model p on p.step=c.d left join public.finance_cut_closures cl on cl.cut_date=c.d
  where c.d<>'infinity'::date
  group by c.d,cl.closed_at,cl.end_date,cl.snapshot,cl.sold_percent),
 shown as (select c.*,row_number() over (order by c.d) n from cuts c where c.entered>0 or c.is_initial),
 rated as (
  select s.*,case when s.entered>0 then round(s.u*100.0/s.entered,1) else 0 end pct,
   (select min(o.n) from shown o where o.d>s.d and o.closed_at is null) next_open
  from shown s),
 model_rows as (
  select p.step,pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'model_id',p.model_id,'name',mo.name,'size',mo.size_label,
    'from_number',case when p.origin<>p.step then (select o.n from shown o where o.d=p.origin) end,
    'in',p.entered,'sold',p.u,'left',p.rem,'passed',p.passed,'dozen_cost_cents',p.cost,
    'revenue_cents',p.rev,'cost_cents',p.cost_sold,'unknown_units',p.unk,'revenue_known_cents',p.rev_known)
    order by mo.name,mo.size_label,p.origin) models
  from per_model p join public.models mo on mo.id=p.model_id where p.entered>0 or p.u>0 group by p.step)
 select pg_catalog.jsonb_build_object(
  'start_date',(select d0 from st),
  'today',evalia_security.bolivia_day(now()),
  'cuts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'date',r.d,'number',r.n,'kind',case when r.is_initial then 'initial' else 'arrival' end,
    'status',case when r.closed_at is not null then 'closed' when r.entered>0 and r.rem=0 then 'soldout'
     when r.pct>=90 then 'ready' else 'open' end,
    'closed_at',r.closed_at,'end_date',r.end_date,'snapshot',r.snapshot,
    'in',r.entered,'own_in',r.own_in,'carried_in',r.entered-r.own_in,'sold',r.u,'percent',r.pct,
    'revenue_cents',r.rev,'cost_cents',r.cost_sold,'unknown_units',r.unk,'revenue_known_cents',r.rev_known,
    'gain_cents',r.rev_known-r.cost_sold,'left',r.rem,'passed',r.passed,'left_cost_cents',r.rem_cost,
    'next_number',r.next_open,
    'closable',r.closed_at is null and r.rem>0,
    'models',coalesce((select m.models from model_rows m where m.step=r.d),'[]'::jsonb)
   ) order by r.d desc) from rated r),'[]'::jsonb),
  'waiting',(select pg_catalog.jsonb_build_object('in',coalesce(sum(p.entered),0),'sold',coalesce(sum(p.u),0),'left',coalesce(sum(p.rem),0),
    'left_cost_cents',coalesce(sum(p.rem_cost),0),'revenue_cents',coalesce(sum(p.rev),0),'cost_cents',coalesce(sum(p.cost_sold),0),
    'revenue_known_cents',coalesce(sum(p.rev_known),0),'unknown_units',coalesce(sum(p.unk),0),
    'models',coalesce((select m.models from model_rows m where m.step='infinity'::date),'[]'::jsonb))
   from per_model p where p.step='infinity'::date),
  'sizes_without_cost',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('size',x.size,'units',x.units) order by x.size),'[]'::jsonb)
    from (select mo.size_label size,sum(l.units) units from lots l join public.models mo on mo.id=l.model_id
     where l.dozen_cost_cents is null and l.units>0 group by mo.size_label) x),
  'unassigned',(select pg_catalog.jsonb_build_object('units',coalesce(sum(a.units),0),'revenue_cents',coalesce(sum(a.revenue_cents),0))
    from f a where a.row_kind='alloc' and a.lot_no is null));
$$;

-- Resultado del periodo con lo COBRADO, solo tallas de Evalia. Pedidos: pagos aprobados en el periodo hasta el total
-- del pedido; si el pedido tiene otras tallas, cuenta la parte de Evalia y la misma proporción de lo cobrado. Feria:
-- cierres del día menos la parte de otras tallas.
create or replace function evalia_security.period_result(p_start date,p_end date) returns jsonb
language sql stable set search_path='' as $$
 with b as (select evalia_security.bolivia_start(p_start) t_from,evalia_security.bolivia_start(p_end+1) t_to,
   evalia_security.bolivia_start((select s.cuts_start_date from public.finance_settings s)) t0,evalia_security.owned_sizes() sizes),
 f as materialized (select * from evalia_security.cut_flows() x where x.row_kind='alloc'),
 ord as (
  select f.order_id,sum(f.revenue_cents) total,sum(f.cost_cents) cost,sum(f.units) units,
   sum(f.units) filter (where f.cost_cents is null) unk,min(f.sale_at) sale_at
  from f where f.sale_kind='order' group by f.order_id),
 pay as (
  select o.order_id,o.total,o.cost,o.unk,o.sale_at,
   greatest(o.total,coalesce((select sum(round(ol.subtotal_bs*100)) from public.order_lines ol where ol.order_id=o.order_id and ol.quantity>0),0))::bigint full_c,
   coalesce(sum(round(p.amount_bs*100)) filter (where p.approved_at<(select t_from from b)),0)::bigint before_c,
   coalesce(sum(round(p.amount_bs*100)) filter (where p.approved_at>=(select t_from from b) and p.approved_at<(select t_to from b)),0)::bigint in_c
  from ord o join public.orders od on od.id=o.order_id
  left join public.payment_reports p on p.status='approved' and (p.order_id=od.id or (od.origin_reservation_id is not null and p.reservation_id=od.origin_reservation_id))
  group by o.order_id,o.total,o.cost,o.unk,o.sale_at),
 -- Parte de Evalia de lo cobrado hasta cada momento: round(cobrado × total de Evalia ÷ total del pedido). La diferencia
 -- entre antes y después del periodo suma exacto el total de Evalia a lo largo de los meses.
 rec as (
  select pay.*,
   case when full_c>0 then round(least(full_c,before_c+in_c)::numeric*total/full_c)::bigint-round(least(full_c,before_c)::numeric*total/full_c)::bigint else 0 end rec_c,
   case when full_c>0 then total-round(least(full_c,before_c+in_c)::numeric*total/full_c)::bigint else total end pend_c
  from pay),
 rec2 as (select rec.*,case when total>0 and cost is not null then round(cost::numeric*rec_c/total)::bigint else 0 end rec_cost from rec),
 phys as (
  select f.*,(select d.id from public.finance_day_closes d where f.sale_at>d.covers_from and f.sale_at<=d.covers_to) close_id
  from f where f.sale_kind='physical'),
 closes as (select d.* from public.finance_day_closes d where d.fair_date between p_start and p_end),
 covered as (select p.* from phys p join closes c on c.id=p.close_id),
 open_phys as (select p.* from phys p where p.close_id is null and evalia_security.bolivia_day(p.sale_at) between p_start and p_end),
 ex as (select e.* from public.finance_expenses e where e.voided_at is null and e.spent_on between p_start and p_end),
 old_orders as (
  select od.id,sum(round(p.amount_bs*100))::bigint paid,
   (select coalesce(sum(round(ol.subtotal_bs*100)),0) from public.order_lines ol join public.models mo on mo.id=ol.model_id
     where ol.order_id=od.id and ol.quantity>0 and mo.size_label=any((select sizes from b)::text[]))::bigint own_c,
   (select coalesce(sum(round(ol.subtotal_bs*100)),0) from public.order_lines ol where ol.order_id=od.id and ol.quantity>0)::bigint full_c
  from public.payment_reports p join public.orders od
   on (p.order_id=od.id or (od.origin_reservation_id is not null and p.reservation_id=od.origin_reservation_id))
  where p.status='approved' and p.approved_at>=(select t_from from b) and p.approved_at<(select t_to from b)
   and od.confirmed_at<(select t0 from b)
  group by od.id),
 parts as (select
  (select coalesce(sum(rec_c),0) from rec2)::bigint orders_rev,
  (select coalesce(sum(rec_cost),0) from rec2)::bigint orders_cost,
  (select count(*) from rec2 where rec_c>0)::integer orders_n,
  (select coalesce(sum(unk),0) from rec2 where rec_c>0)::bigint orders_unk,
  (select coalesce(sum(pend_c),0) from rec2 where sale_at<(select t_to from b))::bigint pending_c,
  (select count(*) from rec2 where sale_at<(select t_to from b) and full_c>before_c+in_c)::integer pending_n,
  (select count(*) from rec2 where full_c>total and (rec_c>0 or (sale_at>=(select t_from from b) and sale_at<(select t_to from b))))::integer mixed_n,
  (select coalesce(sum(total),0) from rec2 where sale_at>=(select t_from from b) and sale_at<(select t_to from b))::bigint sold_in_period,
  (select coalesce(sum(case when full_c>0 then round(paid::numeric*own_c/full_c) else 0 end),0) from old_orders)::bigint before_start_c,
  (select coalesce(sum(total_cents-others_cents),0) from closes)::bigint fair_cash,
  (select coalesce(sum(others_cents),0) from closes)::bigint fair_others,
  (select coalesce(sum(total_cents),0) from closes)::bigint fair_total,
  (select coalesce(sum(qr_cents),0) from closes)::bigint fair_qr,
  (select coalesce(sum(revenue_cents),0) from covered)::bigint fair_list,
  (select coalesce(sum(cost_cents),0) from covered)::bigint fair_cost,
  (select coalesce(sum(units),0) from covered)::bigint fair_units,
  (select coalesce(sum(units) filter (where cost_cents is null),0) from covered)::bigint fair_unk,
  (select coalesce(sum(revenue_cents),0) from open_phys)::bigint open_list,
  (select coalesce(sum(cost_cents),0) from open_phys)::bigint open_cost,
  (select coalesce(sum(units),0) from open_phys)::bigint open_units,
  (select coalesce(sum(units) filter (where cost_cents is null),0) from open_phys)::bigint open_unk,
  (select coalesce(sum(case when kind='shared' then amount_cents-2*evalia_security.partner_share_cents(amount_cents) else amount_cents end),0) from ex)::bigint ex_evalia,
  (select coalesce(sum(amount_cents) filter (where kind='shared'),0) from ex)::bigint ex_shared,
  (select coalesce(sum(evalia_security.partner_share_cents(amount_cents)) filter (where kind='shared'),0) from ex)::bigint ex_partner,
  (select count(*) from ex)::integer ex_n)
 select pg_catalog.jsonb_build_object(
  'period',pg_catalog.jsonb_build_object('start',p_start,'end',p_end,'days',p_end-p_start+1,
    'ended',evalia_security.bolivia_day(now())>p_end),
  'sizes',pg_catalog.to_jsonb((select sizes from b)),
  'orders',pg_catalog.jsonb_build_object('revenue_cents',orders_rev,'cost_cents',orders_cost,'count',orders_n,'unknown_units',orders_unk,
    'pending_cents',pending_c,'pending_orders',pending_n,'sold_in_period_cents',sold_in_period,'before_start_cents',before_start_c,
    'mixed_orders',mixed_n),
  'fair',pg_catalog.jsonb_build_object('cash_cents',fair_cash,'total_cents',fair_total,'others_cents',fair_others,'qr_cents',fair_qr,
    'list_cents',fair_list,'cost_cents',fair_cost,'units',fair_units,'unknown_units',fair_unk,'closes',(select count(*) from closes),
    'open_list_cents',open_list,'open_cost_cents',open_cost,'open_units',open_units,'open_unknown_units',open_unk),
  'revenue_cents',orders_rev+fair_cash+open_list,
  'cost_cents',orders_cost+fair_cost+open_cost,
  'gross_cents',orders_rev+fair_cash+open_list-orders_cost-fair_cost-open_cost,
  'unknown_units',orders_unk+fair_unk+open_unk,
  'expenses',pg_catalog.jsonb_build_object('evalia_cents',ex_evalia,'shared_cents',ex_shared,'partner_share_cents',ex_partner,'count',ex_n),
  'net_cents',orders_rev+fair_cash+open_list-orders_cost-fair_cost-open_cost-ex_evalia)
 from parts;
$$;

-- Ventas físicas de feria en una ventana: de las tallas de Evalia y de las otras (unidades y a precio de lista).
create or replace function evalia_security.fair_window(p_from timestamptz,p_to timestamptz)
returns table(owned boolean,units bigint,list_cents bigint)
language sql stable set search_path='' as $$
 select mo.size_label=any(evalia_security.owned_sizes()),coalesce(sum(-ev.delta_units),0)::bigint,
  coalesce(sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0)),0)::bigint
 from public.inventory_events ev join public.models mo on mo.id=ev.model_id
 where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>p_from and ev.created_at<=p_to
 group by 1;
$$;

revoke all on function evalia_security.owned_sizes() from public,anon,authenticated,service_role;
revoke all on function evalia_security.settings_lock() from public,anon,authenticated,service_role;
revoke all on function evalia_security.fair_window(timestamptz,timestamptz) from public,anon,authenticated,service_role;
revoke all on function evalia_security.cut_lot_cost(text,date) from public,anon,authenticated,service_role;
revoke all on function evalia_security.cut_report_date(date,timestamptz,date[],timestamptz[]) from public,anon,authenticated,service_role;
revoke all on function evalia_security.cut_flows() from public,anon,authenticated,service_role;
revoke all on function evalia_security.cuts_summary() from public,anon,authenticated,service_role;
revoke all on function evalia_security.period_result(date,date) from public,anon,authenticated,service_role;

-- 3) Datos: primer corte desde el 18-12-2026 (decisión del propietario) y cierres del día por talla ------------------
update public.finance_day_closes set covers_from=evalia_security.bolivia_start('2026-12-18')
 where covers_from=evalia_security.bolivia_start((select s.cuts_start_date from public.finance_settings s))
  and (select s.cuts_start_date from public.finance_settings s)>'2026-12-18';
update public.finance_settings set cuts_start_date='2026-12-18',updated_at=now()
 where cuts_start_date>'2026-12-18';
update public.finance_day_closes d set
 units=coalesce((select w.units from evalia_security.fair_window(d.covers_from,d.covers_to) w where w.owned),0),
 list_cents=coalesce((select w.list_cents from evalia_security.fair_window(d.covers_from,d.covers_to) w where w.owned),0),
 others_units=coalesce((select w.units from evalia_security.fair_window(d.covers_from,d.covers_to) w where not w.owned),0),
 others_list_cents=coalesce((select w.list_cents from evalia_security.fair_window(d.covers_from,d.covers_to) w where not w.owned),0);

-- 4) Funciones de la aplicación ------------------------------------------------------------------------------------
-- Cortes (requiere «Ver costos y margen»): además, las tallas de Evalia y si el inicio y las tallas se pueden cambiar.
create or replace function public.get_evalia_cuts() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.evalia_can('vercostos') then raise exception 'Acceso a costos requerido' using errcode='42501'; end if;
 return evalia_security.cuts_summary()||pg_catalog.jsonb_build_object('can_close',public.is_evalia_owner(),
  'owned_sizes',pg_catalog.to_jsonb(evalia_security.owned_sizes()),
  'all_sizes',coalesce((select pg_catalog.jsonb_agg(distinct mo.size_label order by mo.size_label) from public.models mo),'[]'::jsonb),
  'settings_lock',evalia_security.settings_lock(),
  'min_start',evalia_security.bolivia_day(now())-90);
end $$;
revoke all on function public.get_evalia_cuts() from public,anon,service_role;
grant execute on function public.get_evalia_cuts() to authenticated;

-- Cerrar un corte (propietario), cuando decida: fecha de fin desde el inicio del corte hasta hoy. Lo vendido después
-- del fin y lo que queda pasan al corte siguiente abierto; si no hay, esperan la próxima llegada.
drop function public.close_evalia_cut(date,uuid);
create or replace function public.close_evalia_cut(p_cut_date date,p_request_id uuid,p_end_date date default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_prior public.finance_cut_closures; v_cut jsonb; v_after jsonb; v_today date:=evalia_security.bolivia_day(now());
 v_end date:=coalesce(p_end_date,evalia_security.bolivia_day(now())); v_at timestamptz;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario cierra cortes' using errcode='42501'; end if;
 if p_cut_date is null or p_request_id is null then raise exception 'Corte inválido' using errcode='22023'; end if;
 select * into v_prior from public.finance_cut_closures where request_id=p_request_id;
 if found then
  if v_prior.cut_date<>p_cut_date then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return pg_catalog.jsonb_build_object('cut_date',v_prior.cut_date,'end_date',v_prior.end_date,'closed_at',v_prior.closed_at,'replayed',true);
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_cut_close'));
 if exists(select 1 from public.finance_cut_closures where cut_date=p_cut_date) then
  raise exception 'Ese corte ya está cerrado' using errcode='23505';
 end if;
 select x.value into v_cut from pg_catalog.jsonb_array_elements(evalia_security.cuts_summary()->'cuts') x where (x.value->>'date')::date=p_cut_date;
 if v_cut is null then raise exception 'Corte inexistente' using errcode='P0002'; end if;
 if (v_cut->>'left')::integer=0 then raise exception 'El corte ya está agotado: se cerró solo' using errcode='23514'; end if;
 if v_end>v_today or v_end<p_cut_date then
  raise exception 'La fecha de cierre va del % a hoy',pg_catalog.to_char(p_cut_date,'DD-MM-YYYY') using errcode='22023';
 end if;
 -- Cerrado hoy: desde este momento. Cerrado un día anterior: desde el final de ese día.
 v_at:=case when v_end=v_today then now() else evalia_security.bolivia_start(v_end+1) end;
 insert into public.finance_cut_closures(cut_date,request_id,sold_percent,snapshot,closed_at,closed_by,end_date)
 values(p_cut_date,p_request_id,0,'{}'::jsonb,v_at,auth.uid(),v_end);
 select x.value into v_after from pg_catalog.jsonb_array_elements(evalia_security.cuts_summary()->'cuts') x where (x.value->>'date')::date=p_cut_date;
 update public.finance_cut_closures set sold_percent=(v_after->>'percent')::numeric,snapshot=v_after where cut_date=p_cut_date;
 return pg_catalog.jsonb_build_object('cut_date',p_cut_date,'end_date',v_end,'passed',(v_after->>'passed')::integer,
  'to_number',(v_after->>'next_number')::integer,'replayed',false);
end $$;
revoke all on function public.close_evalia_cut(date,uuid,date) from public,anon,service_role;
grant execute on function public.close_evalia_cut(date,uuid,date) to authenticated;

-- Inicio de los cortes (propietario): mientras no haya cierres guardados ni gastos anteriores a la fecha nueva.
create or replace function public.set_evalia_cuts_start(p_start date) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_today date:=evalia_security.bolivia_day(now()); v_lock text;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario cambia el inicio de los cortes' using errcode='42501'; end if;
 if p_start is null or p_start>v_today or p_start<v_today-90 then
  raise exception 'Elige una fecha del % a hoy',pg_catalog.to_char(v_today-90,'DD-MM-YYYY') using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_cut_close'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_day_close'));
 v_lock:=evalia_security.settings_lock();
 if v_lock is not null then raise exception '%: el inicio de los cortes ya quedó fijo',v_lock using errcode='23514'; end if;
 if exists(select 1 from public.finance_expenses e where e.voided_at is null and e.spent_on<p_start) then
  raise exception 'Hay gastos anotados antes del %: anúlalos o elige una fecha anterior',pg_catalog.to_char(p_start,'DD-MM-YYYY') using errcode='23514';
 end if;
 update public.finance_settings set cuts_start_date=p_start,updated_at=now(),updated_by=auth.uid();
 return pg_catalog.jsonb_build_object('start_date',p_start);
end $$;
revoke all on function public.set_evalia_cuts_start(date) from public,anon,service_role;
grant execute on function public.set_evalia_cuts_start(date) to authenticated;

-- Tallas de Evalia (propietario): las que cuentan en cortes, cierre del día y mes. Mientras no haya cierres guardados.
create or replace function public.set_evalia_owned_sizes(p_sizes text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_sizes text[]; v_lock text;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario elige las tallas de Evalia' using errcode='42501'; end if;
 select pg_catalog.array_agg(distinct s.x order by s.x) into v_sizes
  from (select pg_catalog.btrim(u) x from pg_catalog.unnest(p_sizes) u) s where s.x<>'';
 if v_sizes is null or cardinality(v_sizes)>20 or exists(select 1 from pg_catalog.unnest(v_sizes) x where length(x)>12) then
  raise exception 'Elige al menos una talla' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_cut_close'));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_day_close'));
 v_lock:=evalia_security.settings_lock();
 if v_lock is not null then raise exception '%: las tallas de Evalia ya quedaron fijas',v_lock using errcode='23514'; end if;
 update public.finance_settings set evalia_sizes=v_sizes,updated_at=now(),updated_by=auth.uid();
 return pg_catalog.to_jsonb(v_sizes);
end $$;
revoke all on function public.set_evalia_owned_sizes(text[]) from public,anon,service_role;
grant execute on function public.set_evalia_owned_sizes(text[]) to authenticated;

-- Cierre del día: lo vendido en ferias desde el último cierre (conteo), de las tallas de Evalia y de las otras.
create or replace function public.get_evalia_day_close() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_start date; v_t0 timestamptz; v_last public.finance_day_closes; v_from timestamptz; v_today date:=evalia_security.bolivia_day(now());
 v_numbers jsonb; v_period date; v_sizes text[]:=evalia_security.owned_sizes();
begin
 if not public.evalia_can('conteo') then raise exception 'Acceso para registrar el conteo requerido' using errcode='42501'; end if;
 select s.cuts_start_date into v_start from public.finance_settings s;
 v_t0:=evalia_security.bolivia_start(v_start);
 select * into v_last from public.finance_day_closes order by covers_to desc limit 1;
 v_period:=evalia_security.open_period_start();
 v_from:=greatest(coalesce(v_last.covers_to,v_t0),evalia_security.bolivia_start(v_period));
 -- Corte de cada venta física pendiente (número visible, sin costos).
 with cs as (select (x.value->>'date')::date d,(x.value->>'number')::integer n from pg_catalog.jsonb_array_elements(evalia_security.cuts_summary()->'cuts') x)
 select coalesce(pg_catalog.jsonb_object_agg(x.model_id::text,x.nums),'{}'::jsonb) into v_numbers from (
  select a.model_id,pg_catalog.jsonb_agg(distinct cs.n) nums from evalia_security.cut_flows() a join cs on cs.d=a.report_date
  where a.row_kind='alloc' and a.sale_kind='physical' and a.sale_at>v_from group by a.model_id) x;
 return pg_catalog.jsonb_build_object(
  'today',v_today,'start_date',v_start,'is_owner',public.is_evalia_owner(),'owned_sizes',pg_catalog.to_jsonb(v_sizes),
  'min_date',greatest(v_start,coalesce(v_last.fair_date+1,v_start),v_period),
  'last',case when v_last.id is null then null else pg_catalog.jsonb_build_object('fair_date',v_last.fair_date,'total_cents',v_last.total_cents,
   'qr_cents',v_last.qr_cents,'others_cents',v_last.others_cents,'units',v_last.units,'list_cents',v_last.list_cents,
   'others_units',v_last.others_units,'others_list_cents',v_last.others_list_cents,'recorded_at',v_last.recorded_at,'corrected_at',v_last.corrected_at) end,
  'pending',(select pg_catalog.jsonb_build_object('units',coalesce(sum(u),0),'list_cents',coalesce(sum(c),0),'since',v_from,
    'models',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('model_id',id,'name',name,'size',size,'units',u,'list_cents',c,
      'cuts',coalesce(v_numbers->(id::text),'[]'::jsonb)) order by name,size),'[]'::jsonb))
   from (select mo.id,mo.name,mo.size_label size,sum(-ev.delta_units) u,
     sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0))::bigint c
    from public.inventory_events ev join public.models mo on mo.id=ev.model_id
    where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>v_from and ev.created_at>=v_t0
     and mo.size_label=any(v_sizes)
    group by mo.id,mo.name,mo.size_label) x),
  -- Otras tallas: sugerencia de la parte que no es de Evalia (a precio de lista).
  'others',(select pg_catalog.jsonb_build_object('units',coalesce(sum(u),0),'list_cents',coalesce(sum(c),0),
    'sizes',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('size',size,'units',u,'list_cents',c) order by size),'[]'::jsonb))
   from (select mo.size_label size,sum(-ev.delta_units) u,
     sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0))::bigint c
    from public.inventory_events ev join public.models mo on mo.id=ev.model_id
    where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>v_from and ev.created_at>=v_t0
     and not mo.size_label=any(v_sizes)
    group by mo.size_label) x));
end $$;
revoke all on function public.get_evalia_day_close() from public,anon,service_role;
grant execute on function public.get_evalia_day_close() to authenticated;

drop function public.save_evalia_day_close(date,bigint,bigint,uuid);
create or replace function public.save_evalia_day_close(p_fair_date date,p_total_cents bigint,p_qr_cents bigint,p_request_id uuid,p_others_cents bigint default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_prior public.finance_day_closes; v_last public.finance_day_closes; v_start date; v_t0 timestamptz; v_from timestamptz;
 v_to timestamptz; v_today date:=evalia_security.bolivia_day(now()); v_row public.finance_day_closes; v_others bigint:=coalesce(p_others_cents,0);
begin
 if not public.evalia_can('conteo') then raise exception 'Acceso para registrar el conteo requerido' using errcode='42501'; end if;
 if p_fair_date is null or p_request_id is null or p_total_cents is null or p_total_cents<0 or p_total_cents>10000000000
  or coalesce(p_qr_cents,0)<0 or coalesce(p_qr_cents,0)>p_total_cents then
  raise exception 'Revisa el dinero cobrado: el QR no puede ser mayor que el total' using errcode='22023';
 end if;
 if v_others<0 or v_others>p_total_cents then
  raise exception 'Revisa el dinero cobrado: lo de otras tallas no puede ser mayor que el total' using errcode='22023';
 end if;
 select * into v_prior from public.finance_day_closes where request_id=p_request_id;
 if found then
  if v_prior.fair_date<>p_fair_date then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return pg_catalog.jsonb_build_object('fair_date',v_prior.fair_date,'units',v_prior.units,'replayed',true);
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_day_close'));
 select s.cuts_start_date into v_start from public.finance_settings s;
 if p_fair_date>v_today or p_fair_date<v_start then raise exception 'Fecha de feria inválida' using errcode='22023'; end if;
 if p_fair_date<evalia_security.open_period_start() then
  raise exception 'Ese mes ya está cerrado: el cierre del día no se puede cambiar' using errcode='23514';
 end if;
 select * into v_prior from public.finance_day_closes where fair_date=p_fair_date for update;
 if found then
  if not public.is_evalia_owner() then raise exception 'Ese día ya tiene cierre: solo el propietario puede corregirlo' using errcode='42501'; end if;
  update public.finance_day_closes set total_cents=p_total_cents,qr_cents=coalesce(p_qr_cents,0),others_cents=v_others,
   corrected_at=now(),corrected_by=auth.uid()
   where id=v_prior.id returning * into v_row;
  return pg_catalog.jsonb_build_object('fair_date',v_row.fair_date,'units',v_row.units,'corrected',true,'replayed',false);
 end if;
 select * into v_last from public.finance_day_closes order by covers_to desc limit 1;
 if v_last.id is not null and p_fair_date<=v_last.fair_date then
  raise exception 'Ya hay un cierre de una feria posterior: elige una fecha después del %',pg_catalog.to_char(v_last.fair_date,'DD-MM-YYYY') using errcode='22023';
 end if;
 v_t0:=evalia_security.bolivia_start(v_start);
 v_from:=greatest(coalesce(v_last.covers_to,v_t0),evalia_security.bolivia_start(evalia_security.open_period_start()));
 v_to:=greatest(now(),v_from+interval '1 microsecond');
 insert into public.finance_day_closes(request_id,fair_date,total_cents,qr_cents,others_cents,covers_from,covers_to,units,list_cents,
  others_units,others_list_cents,recorded_by)
 select p_request_id,p_fair_date,p_total_cents,coalesce(p_qr_cents,0),v_others,v_from,v_to,
  coalesce(sum(w.units) filter (where w.owned),0),coalesce(sum(w.list_cents) filter (where w.owned),0),
  coalesce(sum(w.units) filter (where not w.owned),0),coalesce(sum(w.list_cents) filter (where not w.owned),0),auth.uid()
 from evalia_security.fair_window(v_from,v_to) w
 returning * into v_row;
 return pg_catalog.jsonb_build_object('fair_date',v_row.fair_date,'units',v_row.units,'list_cents',v_row.list_cents,
  'others_cents',v_row.others_cents,'others_units',v_row.others_units,'corrected',false,'replayed',false);
end $$;
revoke all on function public.save_evalia_day_close(date,bigint,bigint,uuid,bigint) from public,anon,service_role;
grant execute on function public.save_evalia_day_close(date,bigint,bigint,uuid,bigint) to authenticated;
