-- Producción por corte y talla. El margen físico nunca modifica model_inventory.
create table evalia_security.real_batches(
 id uuid primary key, cut_day date not null, size_label text not null, made integer not null check(made between 1 and 1000000),
 published integer not null check(published between 0 and made), price_cents bigint not null check(price_cents between 1 and 100000000),
 cost_cents bigint not null check(cost_cents>=0), recorded_at timestamptz not null default now(), recorded_by uuid, source text not null default 'app',
 unique(cut_day,size_label));
create table evalia_security.extra_sales(
 id uuid primary key, batch_id uuid not null references evalia_security.real_batches(id), sold_at timestamptz not null,
 qty integer not null check(qty between 1 and 1000000), amount_cents bigint not null check(amount_cents between 1 and 10000000000),
 recorded_at timestamptz not null default now(), recorded_by uuid, source text not null default 'app',
 voided_at timestamptz, voided_by uuid, reason text);
create index extra_sales_by_batch on evalia_security.extra_sales(batch_id,sold_at);
alter table evalia_security.real_batches enable row level security;
alter table evalia_security.extra_sales enable row level security;
revoke all on evalia_security.real_batches,evalia_security.extra_sales from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION evalia_security.catalog_flows()
 RETURNS TABLE(row_kind text, lot_no integer, model_id uuid, cut_date date, report_date date, units integer, remaining integer, dozen_cost_cents bigint, sale_kind text, order_id uuid, sale_ref uuid, sale_at timestamp with time zone, revenue_cents bigint, cost_cents bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
   and (mo.archived_at is null or mo.archived_at>=v_t0
    or exists(select 1 from public.inventory_events ev
      where ev.model_id=mo.id and ev.created_at>=v_t0 and ev.delta_units<>0)
    or exists(select 1 from public.order_lines ol join public.orders o on o.id=ol.order_id
      where ol.model_id=mo.id and o.confirmed_at>=v_t0 and o.status in ('active','completed') and ol.quantity>0))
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
end $function$
;
revoke all on function evalia_security.catalog_flows() from public,anon,authenticated,service_role;

create function evalia_security.batch_balance()
returns table(id uuid,cut_day date,size_label text,made integer,published integer,price_cents bigint,cost_cents bigint,tracked integer,sold integer)
language sql stable set search_path='' as $$
 with counted as (select f.cut_date,m.size_label,sum(f.units)::int u from evalia_security.catalog_flows() f
 join public.models m on m.id=f.model_id where f.row_kind='lot' group by 1,2)
 select b.id,b.cut_day,b.size_label,b.made,b.published,b.price_cents,b.cost_cents,coalesce(c.u,0),
 coalesce((select sum(s.qty)::int from evalia_security.extra_sales s where s.batch_id=b.id and s.voided_at is null),0)
 from evalia_security.real_batches b left join counted c on c.cut_date=b.cut_day and c.size_label=b.size_label
$$;
revoke all on function evalia_security.batch_balance() from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION evalia_security.cut_flows()
 RETURNS TABLE(row_kind text, lot_no integer, model_id uuid, cut_date date, report_date date, units integer, remaining integer, dozen_cost_cents bigint, sale_kind text, order_id uuid, sale_ref uuid, sale_at timestamp with time zone, revenue_cents bigint, cost_cents bigint)
 LANGUAGE sql stable set search_path='' as $$
 with b as materialized (select t.*,-(row_number() over(order by t.id))::integer no,
 greatest(t.sold,t.made-t.tracked) cap from evalia_security.batch_balance() t),
 dates as (select array_agg(d order by d) ds,array_agg(cl.closed_at order by d) cs from (
 select cuts_start_date d from public.finance_settings union select cut_date from evalia_security.catalog_flows() where row_kind='lot') x
 left join public.finance_cut_closures cl on cl.cut_date=d)
 select * from evalia_security.catalog_flows()
 union all
 select 'lot',b.no,b.id,b.cut_day,evalia_security.cut_report_date(b.cut_day,now(),ds,cs),b.cap,b.cap-b.sold,b.cost_cents,
 null,null,null,null,null,null from b cross join dates where b.cap>0
 union all
 select 'alloc',b.no,b.id,b.cut_day,evalia_security.cut_report_date(b.cut_day,s.sold_at,ds,cs),s.qty,null,b.cost_cents,
 'physical',null,s.id,s.sold_at,s.amount_cents,round(s.qty*b.cost_cents/12.0)::bigint
 from b join evalia_security.extra_sales s on s.batch_id=b.id cross join dates where s.voided_at is null
$$;

CREATE OR REPLACE FUNCTION evalia_security.cuts_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
    'model_id',p.model_id,'name',coalesce(mo.name,'Margen fuera del stock'),'size',coalesce(mo.size_label,rb.size_label),'extra',rb.id is not null,
    'from_number',case when p.origin<>p.step then (select o.n from shown o where o.d=p.origin) end,
    'in',p.entered,'sold',p.u,'left',p.rem,'passed',p.passed,'dozen_cost_cents',p.cost,
    'revenue_cents',p.rev,'cost_cents',p.cost_sold,'unknown_units',p.unk,'revenue_known_cents',p.rev_known)
    order by mo.name,mo.size_label,p.origin) models
  from per_model p left join public.models mo on mo.id=p.model_id left join evalia_security.real_batches rb on rb.id=p.model_id where p.entered>0 or p.u>0 group by p.step)
 select pg_catalog.jsonb_build_object(
  'start_date',(select d0 from st),
  'today',evalia_security.bolivia_day(now()),
  'cuts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'production',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('sales',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'day',evalia_security.bolivia_day(s.sold_at),'qty',s.qty,'amount',s.amount_cents,'voided',s.voided_at is not null) order by s.sold_at) from evalia_security.extra_sales s where s.batch_id=b.id),'[]'::jsonb))) from evalia_security.batch_balance() b where b.cut_day=r.d),'[]'::jsonb),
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
$function$
;
CREATE OR REPLACE FUNCTION evalia_security.settings_lock()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when exists(select from evalia_security.real_batches) then 'Ya hay producción real registrada' when exists(select from evalia_security.salary_advances where voided_at is null) then 'Ya hay anticipos de sueldo' when exists(select 1 from public.finance_period_closes) then 'Ya hay un mes cerrado'
  when exists(select 1 from public.finance_cut_closures) then 'Ya hay un corte cerrado'
  when exists(select 1 from public.finance_day_closes) then 'Ya hay un cierre del día guardado' end;
$function$
;
CREATE OR REPLACE FUNCTION evalia_security.fair_window(p_from timestamp with time zone, p_to timestamp with time zone)
 RETURNS TABLE(owned boolean, units bigint, list_cents bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select mo.size_label=any(evalia_security.owned_sizes()),coalesce(sum(-ev.delta_units),0)::bigint,
  coalesce(sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0)),0)::bigint
 from public.inventory_events ev join public.models mo on mo.id=ev.model_id
 where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>p_from and ev.created_at<=p_to
 group by 1
 union all select true,sum(qty)::bigint,sum(amount_cents)::bigint from evalia_security.extra_sales
 where voided_at is null and sold_at>p_from and sold_at<=p_to having count(*)>0;
$function$
;
CREATE OR REPLACE FUNCTION public.get_evalia_day_close()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    group by mo.id,mo.name,mo.size_label
    union all select b.id,'Margen fuera del stock',b.size_label,sum(s.qty),sum(s.amount_cents)
    from evalia_security.extra_sales s join evalia_security.real_batches b on s.batch_id=b.id
    where s.voided_at is null and s.sold_at>v_from group by b.id,b.size_label) x),
  -- Otras tallas: sugerencia de la parte que no es de Evalia (a precio de lista).
  'others',(select pg_catalog.jsonb_build_object('units',coalesce(sum(u),0),'list_cents',coalesce(sum(c),0),
    'sizes',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('size',size,'units',u,'list_cents',c) order by size),'[]'::jsonb))
   from (select mo.size_label size,sum(-ev.delta_units) u,
     sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0))::bigint c
    from public.inventory_events ev join public.models mo on mo.id=ev.model_id
    where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>v_from and ev.created_at>=v_t0
     and not mo.size_label=any(v_sizes)
    group by mo.size_label) x));
end $function$
;

create function public.save_evalia_production(p_entry jsonb,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d date; sz text; op text; today date:=evalia_security.bolivia_day(now()); b record; n integer; pub integer; price bigint;
 qty integer; amount bigint; t timestamptz; last_to timestamptz; prior evalia_security.extra_sales; id_sale uuid; cost bigint;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario registra producción y margen' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext('evalia_period_close'));
 perform pg_advisory_xact_lock(hashtext('evalia_cut_close'));
 perform pg_advisory_xact_lock(hashtext('evalia_day_close'));
 d:=(p_entry->>'day')::date; sz:=trim(p_entry->>'size'); op:=p_entry->>'op';
 if p_request_id is null or d is null or sz is null or op is null or op not in ('batch','sale','void') or not(sz=any(evalia_security.owned_sizes())) then raise exception 'Datos de producción inválidos' using errcode='22023'; end if;
 if d>today or d<evalia_security.open_period_start() or exists(select from public.finance_cut_closures where cut_date=d) then raise exception 'Corte o periodo cerrado o fuera de fecha' using errcode='23514'; end if;
 select * into b from evalia_security.batch_balance() x where x.cut_day=d and x.size_label=sz;
 if op='batch' then
  n:=(p_entry->>'made')::int; pub:=(p_entry->>'published')::int; price:=(p_entry->>'price_cents')::bigint;
  if b.id is not null then
   if b.id=p_request_id and b.made=n and b.published=pub and b.price_cents=price then return jsonb_build_object('replayed',true); end if;
   raise exception 'Ya se declaró esta talla para el corte' using errcode='23505';
  end if;
  select sum(f.units)::integer into qty from evalia_security.catalog_flows() f join public.models m on m.id=f.model_id where f.row_kind='lot' and f.cut_date=d and m.size_label=sz;
  cost:=evalia_security.cut_lot_cost(sz,d);
  if cost is null or qty is null or n is null or n not between qty and 1000000 or pub is null or pub not between 0 and qty or price is null or price not between 1 and 100000000 then raise exception 'Revisa la ficha, producción y prendas ya contabilizadas' using errcode='23514'; end if;
  insert into evalia_security.real_batches(id,cut_day,size_label,made,published,price_cents,cost_cents,recorded_by)
  values(p_request_id,d,sz,n,pub,price,cost,auth.uid());
 else
  if b.id is null then raise exception 'Primero registra la producción' using errcode='23514'; end if;
  select max(covers_to) into last_to from public.finance_day_closes;
  if op='void' then
   id_sale:=(p_entry->>'sale')::uuid;
   select * into prior from evalia_security.extra_sales x where x.id=id_sale and x.batch_id=b.id;
   if not found or prior.sold_at<=last_to or coalesce(length(trim(p_entry->>'reason')),0) not between 1 and 160 then raise exception 'Venta cerrada o motivo inválido' using errcode='23514'; end if;
   update evalia_security.extra_sales set voided_at=now(),voided_by=auth.uid(),reason=trim(p_entry->>'reason') where id=id_sale and voided_at is null;
  else
   qty:=(p_entry->>'qty')::int; amount:=(p_entry->>'amount_cents')::bigint;
   t:=least(now(),evalia_security.bolivia_start((p_entry->>'sold_day')::date+1)-interval '1 microsecond');
   select * into prior from evalia_security.extra_sales x where x.id=p_request_id;
   if found then
    if prior.batch_id=b.id and prior.qty=qty and prior.amount_cents=amount and evalia_security.bolivia_day(prior.sold_at)=(p_entry->>'sold_day')::date and prior.voided_at is null then return jsonb_build_object('replayed',true); end if;
    raise exception 'Solicitud ya usada' using errcode='23505';
   end if;
   if p_entry->>'sold_day' is null or (p_entry->>'sold_day')::date not between d and today or t<=last_to
    or exists(select from public.finance_day_closes where fair_date>=(p_entry->>'sold_day')::date)
    or qty is null or qty not between 1 and b.made-b.tracked-b.sold or amount is null or amount not between 1 and 10000000000 then
    raise exception 'Revisa saldo físico, fecha abierta e importe' using errcode='23514'; end if;
   insert into evalia_security.extra_sales(id,batch_id,sold_at,qty,amount_cents,recorded_by) values(p_request_id,b.id,t,qty,amount,auth.uid());
  end if;
 end if;
 return jsonb_build_object('replayed',false);
end $$;
revoke all on function public.save_evalia_production(jsonb,uuid) from public,anon,service_role;
grant execute on function public.save_evalia_production(jsonb,uuid) to authenticated;

CREATE OR REPLACE FUNCTION evalia_security.period_result(p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with b as (select evalia_security.bolivia_start(p_start) t_from,evalia_security.bolivia_start(p_end+1) t_to,
   evalia_security.bolivia_start((select s.cuts_start_date from public.finance_settings s)) t0,evalia_security.owned_sizes() sizes),
 flows as materialized (select * from evalia_security.cut_flows()),
 f as materialized (select * from flows x where x.row_kind='alloc'),
 days as (select evalia_security.bolivia_day(sale_at) d,sum(units) units,sum(revenue_cents) sales,
 coalesce(sum(revenue_cents) filter(where sale_kind='order'),0) orders,
 coalesce(sum(revenue_cents) filter(where sale_kind='physical' and s.id is null),0) physical,
 coalesce(sum(revenue_cents) filter(where s.id is not null),0) extra,
 coalesce(sum(units) filter(where s.id is not null),0) extras,coalesce(sum(cost_cents),0) cost
 from f left join evalia_security.extra_sales s on s.id=f.sale_ref
 where evalia_security.bolivia_day(sale_at) between p_start and p_end group by 1),
 made as (select sum(units) units,sum(round(units*dozen_cost_cents/12.0)) cost,
 count(*) filter(where dozen_cost_cents is null) missing from flows where row_kind='lot' and cut_date between p_start and p_end),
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
 ex as (select e.* from public.finance_expenses e where e.voided_at is null and e.category not in ('production','loan') and e.spent_on between p_start and p_end),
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
  'trade',jsonb_build_object('days',coalesce((select jsonb_agg(to_jsonb(days) order by d) from days),'[]'::jsonb),
    'sold',coalesce((select sum(units) from days),0),'sales',coalesce((select sum(sales) from days),0),
    'sold_cost',coalesce((select sum(cost) from days),0),'made',coalesce((select units from made),0),'cost',coalesce((select cost from made),0),
    'missing',(select missing from made),'declared',exists(select from evalia_security.real_batches where cut_day between p_start and p_end)),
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
$function$
;
CREATE OR REPLACE FUNCTION evalia_security.partner_plan(p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare loan bigint; purchases bigint; advances bigint[]; salary bigint; confirmed bigint; hist jsonb; v_result jsonb:=evalia_security.period_result(p_start,p_end); v_prev public.finance_period_closes; v_names text[];
 v_percent integer; v_loss bigint; v_net bigint:=(v_result->>'net_cents')::bigint; v_base bigint; v_partners bigint; v_each bigint;
 v_shared bigint:=(v_result->'expenses'->>'partner_share_cents')::bigint; v_evalia_ex bigint:=(v_result->'expenses'->>'evalia_cents')::bigint;
 v_goal bigint; v_rows jsonb:='[]'::jsonb; v_carry bigint; i integer;
begin
 select * into v_prev from public.finance_period_closes where period_end<p_start order by period_end desc limit 1;
 select s.partner_names into v_names from public.finance_settings s;
 v_percent:=coalesce(v_prev.next_percent,40);
 v_loss:=coalesce(v_prev.loss_after_cents,0);
 select coalesce(sum(amount_cents) filter(where category='loan'),0),coalesce(sum(amount_cents) filter(where category='production'),0)
 into loan,purchases from public.finance_expenses where spent_on between p_start and p_end and voided_at is null;
 select array[coalesce(sum(amount_cents) filter(where partner=1 and voided_at is null),0)::bigint,
              coalesce(sum(amount_cents) filter(where partner=2 and voided_at is null),0)::bigint],
 coalesce(jsonb_agg(jsonb_build_object('id',request_id,'partner',partner,'amount_cents',amount_cents,
 'at',recorded_at,'voided',voided_at is not null,'reason',void_reason) order by recorded_at desc),'[]'::jsonb)
 into advances,hist from evalia_security.salary_advances where period_start=p_start;
 -- No anticipar el margen de ferias pendientes de verificación.
 confirmed:=v_net-(v_result#>>'{fair,open_list_cents}')::bigint+(v_result#>>'{fair,open_cost_cents}')::bigint;
 v_base:=confirmed-v_loss-loan;
 -- La reposición bloquea retiros, pero no crea una pérdida ficticia para el mes siguiente.
 if (v_result#>>'{trade,declared}')::boolean then
  v_base:=least(v_base,(v_result#>>'{orders,revenue_cents}')::bigint+(v_result#>>'{fair,cash_cents}')::bigint
    -(v_result#>>'{trade,cost}')::bigint-v_evalia_ex-loan-v_loss);
  if (v_result#>>'{trade,missing}')::bigint>0 then v_base:=0; end if;
 end if;
 salary:=least(350000,greatest(0,v_base/2));
 v_base:=v_base-2*salary;
 v_each:=case when v_base>0 then (v_base*v_percent)/200 else 0 end;
 v_partners:=2*(salary+v_each);
 v_goal:=case when v_evalia_ex>0 then round(2*v_evalia_ex*30.0/(p_end-p_start+1))::bigint else 0 end;
 for i in 1..2 loop
  v_carry:=coalesce((v_prev.partners->(i-1)->>'carry_after_cents')::bigint,0);
  v_rows:=v_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('name',v_names[i],'share_cents',v_each,'salary_cents',salary,'advance_cents',advances[i],
   'salary_due_cents',salary-advances[i]-v_shared+v_carry,
   'shared_expenses_cents',v_shared,'carry_before_cents',v_carry,'due_cents',salary-advances[i]+v_each-v_shared+v_carry));
 end loop;
 return v_result||pg_catalog.jsonb_build_object('plan',pg_catalog.jsonb_build_object(
  'before_salary_cents',v_base+2*salary,'salary_limit_cents',350000,'confirmed_cents',confirmed,'loan_cents',loan,'production_cents',purchases,'advances',hist,
  'percent',v_percent,'loss_before_cents',v_loss,'base_cents',v_base,'partners_cents',v_partners,
  'loss_after_cents',greatest(v_loss-confirmed,0),'keep_cents',confirmed-loan-v_partners,
  'reserve_goal_cents',v_goal,'partners',v_rows,'first',v_prev.period_start is null));
end $function$
;
