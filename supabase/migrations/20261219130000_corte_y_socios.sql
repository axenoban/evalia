-- Corte y socios (19-12-2026, reglas y maquetas aprobadas por el propietario: «Apruebo las reglas» y «Apruebo»).
--
-- Reglas (docs/80_CORTE_Y_SOCIOS_DIC_2026.md):
--  1. Un corte = un día de llegada de mercadería («Cargar llegada», alta de modelo con stock). El primer corte
--     (stock inicial) empieza el 19-12-2026 con el stock que había ese día; las llegadas de ese mismo día entran en él.
--  2. Costo fijo por prenda: el de la ficha de su talla al terminar el día de la llegada (si la talla no tenía ficha,
--     el de la primera ficha que se guarde). Cambiar la tela o la ficha después no cambia los cortes anteriores.
--  3. Las ventas (pedidos confirmados y ventas físicas del conteo) salen de la llegada más antigua de ese modelo.
--  4. Un corte se cierra solo al agotarse, o a mano desde 90 % vendido (propietario) si ya hay un corte más nuevo
--     abierto: lo que queda pasa a ese corte con su costo (sin ganancia ni pérdida hasta venderse).
--  5. El corte mide la ganancia bruta a precio de venta (pedido) o de lista (feria). El mes mide la utilidad neta con lo
--     COBRADO: pedidos según sus pagos aprobados, feria según el cierre del día, menos los gastos de Evalia.
--  6. Socios: 40 % de la utilidad neta (50 % cuando la reserva cubre 2 meses de gastos), en partes iguales; cada socio
--     paga 25 % de los gastos compartidos (se descuenta de su parte); nunca más que el dinero disponible menos la
--     reserva; lo que falta queda pendiente; una pérdida se descuenta antes del siguiente reparto.
--
-- Diseño: NINGUNA tabla operativa cambia ni recibe disparadores. La asignación por llegada se recalcula en cada lectura
-- a partir de inventory_events, pedidos y entregas (evalia_security.cut_flows). El stock inicial se reconstruye desde
-- el stock actual, así las prendas de los cortes siempre cuadran con el stock (libres + reservadas).
-- Lo nuevo que se guarda: fecha de inicio y nombres de socios, cierres de corte, cierres del día, gastos y cierres de
-- mes. Todas las tablas son solo por funciones (RLS sin políticas y sin permisos directos).
-- Accesos: «conteo» registra el cierre del día; nueva acción «gastos» (incluye Finanzas); los cortes exigen
-- «vercostos»; cerrar cortes, anular gastos, el resultado del mes y el pago a socios son del propietario.

-- 0) Acción nueva «Registrar gastos» ----------------------------------------------------------------------------
alter table public.admin_profiles drop constraint admin_profiles_permissions_check;
alter table public.admin_profiles add constraint admin_profiles_permissions_check check (
 permissions is null or (
  cardinality(permissions)<=20 and pg_catalog.array_position(permissions,null) is null
  and permissions <@ array['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin',
   'conteo','aprobar','anular','editarcli','editarprod','vercostos','fichas','gastos']::text[]));

create or replace function evalia_security.role_permissions(p_role text) returns text[]
language sql immutable set search_path='' as $$
 select case p_role
  when 'owner' then array['resumen','productos','nuevo','pedidos','pagos','clientes','stats','fin',
   'conteo','aprobar','anular','editarcli','editarprod','vercostos','fichas','gastos']::text[]
  when 'operator' then array['resumen','productos','nuevo','pedidos','pagos','clientes',
   'conteo','aprobar','anular','editarcli','editarprod']::text[]
  when 'seller' then array['resumen','nuevo','pedidos','clientes']::text[]
  else array[]::text[] end;
$$;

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
  union select 'fin' from s where k in ('vercostos','fichas','gastos'))
 select coalesce(pg_catalog.array_agg(k order by pg_catalog.array_position(evalia_security.role_permissions('owner'),k)),array[]::text[]) from x;
$$;
revoke all on function evalia_security.role_permissions(text) from public,anon,authenticated,service_role;
revoke all on function evalia_security.normalize_permissions(text[]) from public,anon,authenticated,service_role;

-- 1) Tablas ---------------------------------------------------------------------------------------------------
create table public.finance_settings (
 id boolean primary key default true check (id),
 cuts_start_date date not null,
 partner_names text[] not null default array['Socio 1','Socio 2']::text[] check (cardinality(partner_names)=2
  and pg_catalog.array_position(partner_names,null) is null),
 updated_at timestamptz not null default now(),
 updated_by uuid references public.admin_profiles(user_id) on delete restrict
);
create index finance_settings_actor_idx on public.finance_settings(updated_by);
-- Decisión del propietario: el primer corte empieza hoy, día de feria.
insert into public.finance_settings(cuts_start_date) values ('2026-12-19');

create table public.finance_cut_closures (
 cut_date date primary key,
 request_id uuid not null unique,
 sold_percent numeric(5,1) not null check (sold_percent between 0 and 100),
 snapshot jsonb not null check (pg_catalog.jsonb_typeof(snapshot)='object'),
 closed_at timestamptz not null default now(),
 closed_by uuid not null references public.admin_profiles(user_id) on delete restrict
);
create index finance_cut_closures_actor_idx on public.finance_cut_closures(closed_by);

create table public.finance_day_closes (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 fair_date date not null unique,
 total_cents bigint not null check (total_cents between 0 and 10000000000),
 qr_cents bigint not null check (qr_cents>=0 and qr_cents<=total_cents),
 covers_from timestamptz not null,
 covers_to timestamptz not null,
 units integer not null check (units>=0),
 list_cents bigint not null check (list_cents>=0),
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null references public.admin_profiles(user_id) on delete restrict,
 corrected_at timestamptz,
 corrected_by uuid references public.admin_profiles(user_id) on delete restrict,
 check (covers_to>covers_from),
 check ((corrected_at is null)=(corrected_by is null))
);
create index finance_day_closes_actor_idx on public.finance_day_closes(recorded_by);
create index finance_day_closes_corrector_idx on public.finance_day_closes(corrected_by);
create index finance_day_closes_window_idx on public.finance_day_closes(covers_to);

create table public.finance_expenses (
 id uuid primary key default gen_random_uuid(),
 seq bigint generated always as identity unique,
 request_id uuid not null unique,
 spent_on date not null,
 concept text not null check (length(concept) between 1 and 80 and concept=btrim(concept)),
 amount_cents bigint not null check (amount_cents between 1 and 10000000000),
 kind text not null check (kind in ('evalia','shared')),
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null references public.admin_profiles(user_id) on delete restrict,
 voided_at timestamptz,
 voided_by uuid references public.admin_profiles(user_id) on delete restrict,
 void_reason text check (void_reason is null or length(void_reason) between 1 and 200),
 check ((voided_at is null)=(voided_by is null) and (voided_at is null)=(void_reason is null))
);
create index finance_expenses_day_idx on public.finance_expenses(spent_on);
create index finance_expenses_actor_idx on public.finance_expenses(recorded_by);
create index finance_expenses_voider_idx on public.finance_expenses(voided_by);

create table public.finance_period_closes (
 period_start date primary key,
 period_end date not null check (period_end>=period_start),
 request_id uuid not null unique,
 payout_percent integer not null check (payout_percent in (40,50)),
 net_cents bigint not null,
 loss_before_cents bigint not null check (loss_before_cents>=0),
 base_cents bigint not null,
 partners_cents bigint not null check (partners_cents>=0),
 cash_cents bigint not null check (cash_cents>=0),
 reserve_cents bigint not null check (reserve_cents>=0 and reserve_cents<=cash_cents),
 paid_cents bigint not null check (paid_cents>=0),
 loss_after_cents bigint not null check (loss_after_cents>=0),
 reserve_after_cents bigint not null,
 reserve_goal_cents bigint not null check (reserve_goal_cents>=0),
 next_percent integer not null check (next_percent in (40,50)),
 partners jsonb not null check (pg_catalog.jsonb_typeof(partners)='array' and pg_catalog.jsonb_array_length(partners)=2),
 snapshot jsonb not null check (pg_catalog.jsonb_typeof(snapshot)='object'),
 closed_at timestamptz not null default now(),
 closed_by uuid not null references public.admin_profiles(user_id) on delete restrict
);
create index finance_period_closes_actor_idx on public.finance_period_closes(closed_by);

alter table public.finance_settings enable row level security;
alter table public.finance_cut_closures enable row level security;
alter table public.finance_day_closes enable row level security;
alter table public.finance_expenses enable row level security;
alter table public.finance_period_closes enable row level security;
revoke all on public.finance_settings,public.finance_cut_closures,public.finance_day_closes,public.finance_expenses,
 public.finance_period_closes from public,anon,authenticated,service_role;

-- 2) Funciones internas ----------------------------------------------------------------------------------------
create or replace function evalia_security.bolivia_day(p_at timestamptz) returns date
language sql immutable set search_path='' as $$ select (p_at at time zone 'America/La_Paz')::date $$;
create or replace function evalia_security.bolivia_start(p_day date) returns timestamptz
language sql immutable set search_path='' as $$ select (p_day::timestamp at time zone 'America/La_Paz') $$;

-- Costo por docena fijado para las prendas que llegaron el día p_day: ficha de la talla y precio de la tela vigentes
-- al terminar ese día; si la talla todavía no tenía ficha, el de su primera ficha guardada; si nunca tuvo, null.
create or replace function evalia_security.cut_lot_cost(p_size text, p_day date) returns bigint
language plpgsql stable set search_path='' as $$
declare v_end timestamptz:=evalia_security.bolivia_start(p_day+1); v_sheet public.finance_size_cost_sheets; v_price bigint;
begin
 select * into v_sheet from public.finance_size_cost_sheets where size_label=p_size and created_at<v_end order by version desc limit 1;
 if v_sheet.id is not null then
  select f.price_cents_per_meter into v_price from public.finance_fabric_prices f where f.applied and f.recorded_at<v_end order by f.seq desc limit 1;
  if v_price is null then return v_sheet.dozen_cost_cents; end if;
  return evalia_security.size_dozen_cost_cents(v_sheet.meters_per_color,v_sheet.units_per_color,v_sheet.colors,v_sheet.items,v_price);
 end if;
 return (select s.dozen_cost_cents from public.finance_size_cost_sheets s where s.size_label=p_size order by s.version limit 1);
end $$;

-- Corte que informa una venta de un lote: el del lote, o el siguiente si el corte se cerró antes de la venta.
create or replace function evalia_security.cut_report_date(p_cut date, p_at timestamptz, p_cuts date[], p_closed timestamptz[])
returns date language plpgsql immutable set search_path='' as $$
declare i integer:=pg_catalog.array_position(p_cuts,p_cut); n integer:=coalesce(pg_catalog.array_length(p_cuts,1),0);
begin
 if i is null then return p_cut; end if;
 while i<n and p_closed[i] is not null and p_at>=p_closed[i] loop i:=i+1; end loop;
 return p_cuts[i];
end $$;

-- Motor de cortes. Por modelo, en orden de tiempo: llegadas (nuevo lote o se suman al del mismo día), correcciones
-- (las que suben se suman al lote más nuevo; las que bajan descuentan desde el más nuevo) y ventas (salen del lote más
-- antiguo con prendas). Devuelve filas 'lot' (capacidad final, quedan ahora, costo) y 'alloc' (cada parte de una venta).
create or replace function evalia_security.cut_flows()
returns table(row_kind text, lot_no integer, model_id uuid, cut_date date, report_date date, units integer, remaining integer,
 dozen_cost_cents bigint, sale_kind text, order_id uuid, sale_ref uuid, sale_at timestamptz, revenue_cents bigint, cost_cents bigint)
language plpgsql stable set search_path='' as $$
declare
 v_start date; v_t0 timestamptz; v_cuts date[]; v_closed timestamptz[]; v_lot integer:=0; v_base integer;
 m record; e record; l_cut date[]; l_units integer[]; l_rem integer[]; l_cost bigint[]; n integer;
 v_initial bigint; v_left integer; v_rev_left bigint; v_take integer; v_piece bigint; v_day date; i integer;
begin
 select s.cuts_start_date into v_start from public.finance_settings s;
 if v_start is null then return; end if;
 v_t0:=evalia_security.bolivia_start(v_start);
 select pg_catalog.array_agg(x.d order by x.d) into v_cuts from (
  select v_start d union
  select greatest(v_start,evalia_security.bolivia_day(ev.created_at)) from public.inventory_events ev
  where ev.created_at>=v_t0 and ev.operation in ('add','set_total') and ev.delta_units>0) x;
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
  order by mo.id
 loop
  -- Stock al inicio = stock actual − movimientos desde el inicio + pedidos confirmados desde el inicio (los de prueba
  -- archivados no son ventas: restan como corrección).
  v_initial:=m.x_now
   -coalesce((select sum(ev.delta_units) from public.inventory_events ev where ev.model_id=m.id and ev.created_at>=v_t0),0)
   +coalesce((select sum(ol.quantity) from public.order_lines ol join public.orders o on o.id=ol.order_id
     where ol.model_id=m.id and o.status in ('active','completed') and o.confirmed_at>=v_t0),0);
  l_cut:=array[]::date[]; l_units:=array[]::integer[]; l_rem:=array[]::integer[]; l_cost:=array[]::bigint[]; n:=0;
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
      -- Venta sin prendas en ningún lote (diferencia de stock): costo de la talla ese día.
      v_day:=evalia_security.bolivia_day(e.t);
      row_kind:='alloc'; lot_no:=null; model_id:=m.id; cut_date:=null; report_date:=null; units:=v_left; remaining:=null;
      dozen_cost_cents:=evalia_security.cut_lot_cost(m.size_label,v_day);
      sale_kind:=case when e.ord_id is null then 'physical' else 'order' end; order_id:=e.ord_id; sale_ref:=e.ref; sale_at:=e.t;
      revenue_cents:=v_rev_left; cost_cents:=case when dozen_cost_cents is null then null else round(v_left*dozen_cost_cents/12.0)::bigint end;
      return next; exit;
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
-- entra lo que no se vendió en los anteriores; un corte cerrado pasa lo que le quedó al siguiente.
create or replace function evalia_security.cuts_summary() returns jsonb
language sql stable set search_path='' as $$
 with f as materialized (select * from evalia_security.cut_flows()),
 st as (select s.cuts_start_date d0 from public.finance_settings s),
 lots as (select * from f where f.row_kind='lot'),
 al as (select * from f where f.row_kind='alloc'),
 cut_dates as (select d0 d from st union select l.cut_date from lots l),
 steps as (
  select l.lot_no,l.model_id,l.cut_date origin,l.units cap,l.remaining rem,l.dozen_cost_cents cost,c.d step,c.d=l.report_date is_last
  from lots l join cut_dates c on c.d between l.cut_date and l.report_date),
 sold as (
  select a.lot_no,a.report_date,sum(a.units) u,sum(a.revenue_cents) rev,sum(a.cost_cents) cost,
   sum(a.units) filter (where a.cost_cents is null) unk,sum(a.revenue_cents) filter (where a.cost_cents is not null) rev_known
  from al a where a.lot_no is not null group by a.lot_no,a.report_date),
 flow as (
  select s.*,coalesce(x.u,0)::bigint u,coalesce(x.rev,0)::bigint rev,coalesce(x.cost,0)::bigint cost_sold,coalesce(x.unk,0)::bigint unk,
   coalesce(x.rev_known,0)::bigint rev_known,
   s.cap-coalesce(sum(coalesce(x.u,0)) over (partition by s.lot_no order by s.step rows between unbounded preceding and 1 preceding),0) entered
  from steps s left join sold x on x.lot_no=s.lot_no and x.report_date=s.step),
 per_model as (
  select fl.step,fl.model_id,fl.origin,max(fl.cost) cost,sum(fl.entered) entered,sum(fl.u) u,sum(fl.rev) rev,sum(fl.cost_sold) cost_sold,
   sum(fl.unk) unk,sum(fl.rev_known) rev_known,
   sum(case when fl.is_last then fl.rem else 0 end) rem,sum(case when fl.is_last then 0 else fl.entered-fl.u end) passed,
   sum(case when fl.is_last and fl.cost is not null then round(fl.rem*fl.cost/12.0) else 0 end) rem_cost
  from flow fl group by fl.step,fl.model_id,fl.origin),
 cuts as (
  select c.d,row_number() over (order by c.d) num,c.d=(select d0 from st) is_initial,cl.closed_at,cl.snapshot,cl.sold_percent,
   coalesce(sum(p.entered),0) entered,coalesce(sum(p.entered) filter (where p.origin=c.d),0) own_in,
   coalesce(sum(p.u),0) u,coalesce(sum(p.rev),0) rev,coalesce(sum(p.cost_sold),0) cost_sold,coalesce(sum(p.unk),0) unk,
   coalesce(sum(p.rev_known),0) rev_known,coalesce(sum(p.rem),0) rem,coalesce(sum(p.passed),0) passed,coalesce(sum(p.rem_cost),0) rem_cost
  from cut_dates c left join per_model p on p.step=c.d left join public.finance_cut_closures cl on cl.cut_date=c.d
  group by c.d,cl.closed_at,cl.snapshot,cl.sold_percent),
 shown as (select c.*,row_number() over (order by c.d) n from cuts c where c.entered>0 or c.is_initial),
 rated as (
  select s.*,case when s.entered>0 then round(s.u*100.0/s.entered,1) else 0 end pct,
   (select min(o.n) from shown o where o.d>s.d and o.closed_at is null and o.own_in>0) next_open
  from shown s)
 select pg_catalog.jsonb_build_object(
  'start_date',(select d0 from st),
  'today',evalia_security.bolivia_day(now()),
  'cuts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'date',r.d,'number',r.n,'kind',case when r.is_initial then 'initial' else 'arrival' end,
    'status',case when r.closed_at is not null then 'closed' when r.entered>0 and r.rem=0 then 'soldout'
     when r.pct>=90 then 'ready' else 'open' end,
    'closed_at',r.closed_at,'snapshot',r.snapshot,
    'in',r.entered,'own_in',r.own_in,'carried_in',r.entered-r.own_in,'sold',r.u,'percent',r.pct,
    'revenue_cents',r.rev,'cost_cents',r.cost_sold,'unknown_units',r.unk,'revenue_known_cents',r.rev_known,
    'gain_cents',r.rev_known-r.cost_sold,'left',r.rem,'passed',r.passed,'left_cost_cents',r.rem_cost,
    'need_for_close',greatest(0,ceil(r.entered*0.9)-r.u),
    'next_number',r.next_open,
    'closable',r.closed_at is null and r.rem>0 and r.pct>=90 and r.next_open is not null,
    'models',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'model_id',p.model_id,'name',mo.name,'size',mo.size_label,
      'from_number',case when p.origin<>r.d then (select o.n from shown o where o.d=p.origin) end,
      'in',p.entered,'sold',p.u,'left',p.rem,'passed',p.passed,'dozen_cost_cents',p.cost,
      'revenue_cents',p.rev,'cost_cents',p.cost_sold,'unknown_units',p.unk,'revenue_known_cents',p.rev_known)
      order by mo.name,mo.size_label,p.origin),'[]'::jsonb)
     from per_model p join public.models mo on mo.id=p.model_id where p.step=r.d and (p.entered>0 or p.u>0))
   ) order by r.d desc) from rated r),'[]'::jsonb),
  'sizes_without_cost',(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('size',x.size,'units',x.units) order by x.size),'[]'::jsonb)
    from (select mo.size_label size,sum(l.units) units from lots l join public.models mo on mo.id=l.model_id
     where l.dozen_cost_cents is null and l.units>0 group by mo.size_label) x),
  'unassigned',(select pg_catalog.jsonb_build_object('units',coalesce(sum(a.units),0),'revenue_cents',coalesce(sum(a.revenue_cents),0))
    from al a where a.lot_no is null));
$$;

-- Periodos de reparto: el primero va del inicio de los cortes al fin de ese mes; luego meses completos.
create or replace function evalia_security.open_period_start() returns date
language sql stable set search_path='' as $$
 select coalesce((select max(p.period_end)+1 from public.finance_period_closes p),(select s.cuts_start_date from public.finance_settings s));
$$;
create or replace function evalia_security.period_end_of(p_start date) returns date
language sql immutable set search_path='' as $$ select (pg_catalog.date_trunc('month',p_start)+interval '1 month - 1 day')::date $$;

-- Parte de cada socio de un gasto compartido (25 %, hacia abajo); Evalia paga el resto (50 % más el centavo que sobre).
create or replace function evalia_security.partner_share_cents(p_amount bigint) returns bigint
language sql immutable set search_path='' as $$ select p_amount/4 $$;

-- Resultado del periodo con lo COBRADO (pedidos: pagos aprobados en el periodo hasta su total; feria: cierres del día).
create or replace function evalia_security.period_result(p_start date,p_end date) returns jsonb
language sql stable set search_path='' as $$
 with b as (select evalia_security.bolivia_start(p_start) t_from,evalia_security.bolivia_start(p_end+1) t_to,
   evalia_security.bolivia_start((select s.cuts_start_date from public.finance_settings s)) t0),
 f as materialized (select * from evalia_security.cut_flows() x where x.row_kind='alloc'),
 ord as (
  select f.order_id,sum(f.revenue_cents) total,sum(f.cost_cents) cost,sum(f.units) units,
   sum(f.units) filter (where f.cost_cents is null) unk,min(f.sale_at) sale_at
  from f where f.sale_kind='order' group by f.order_id),
 pay as (
  select o.order_id,o.total,o.cost,o.unk,o.sale_at,
   coalesce(sum(round(p.amount_bs*100)) filter (where p.approved_at<(select t_from from b)),0)::bigint before_c,
   coalesce(sum(round(p.amount_bs*100)) filter (where p.approved_at>=(select t_from from b) and p.approved_at<(select t_to from b)),0)::bigint in_c
  from ord o join public.orders od on od.id=o.order_id
  left join public.payment_reports p on p.status='approved' and (p.order_id=od.id or (od.origin_reservation_id is not null and p.reservation_id=od.origin_reservation_id))
  group by o.order_id,o.total,o.cost,o.unk,o.sale_at),
 rec as (
  select pay.*,least(total,before_c+in_c)-least(total,before_c) rec_c from pay),
 rec2 as (select rec.*,case when total>0 and cost is not null then round(cost::numeric*rec_c/total)::bigint else 0 end rec_cost from rec),
 phys as (
  select f.*,(select d.id from public.finance_day_closes d where f.sale_at>d.covers_from and f.sale_at<=d.covers_to) close_id
  from f where f.sale_kind='physical'),
 closes as (select d.* from public.finance_day_closes d where d.fair_date between p_start and p_end),
 covered as (select p.* from phys p join closes c on c.id=p.close_id),
 open_phys as (select p.* from phys p where p.close_id is null and evalia_security.bolivia_day(p.sale_at) between p_start and p_end),
 ex as (select e.* from public.finance_expenses e where e.voided_at is null and e.spent_on between p_start and p_end),
 parts as (select
  (select coalesce(sum(rec_c),0) from rec2)::bigint orders_rev,
  (select coalesce(sum(rec_cost),0) from rec2)::bigint orders_cost,
  (select count(*) from rec2 where rec_c>0)::integer orders_n,
  (select coalesce(sum(unk),0) from rec2 where rec_c>0)::bigint orders_unk,
  (select coalesce(sum(total-least(total,before_c+in_c)),0) from rec2 where sale_at<(select t_to from b))::bigint pending_c,
  (select count(*) from rec2 where sale_at<(select t_to from b) and total>before_c+in_c)::integer pending_n,
  (select coalesce(sum(total),0) from rec2 where sale_at>=(select t_from from b) and sale_at<(select t_to from b))::bigint sold_in_period,
  (select coalesce(sum(round(p.amount_bs*100)),0) from public.payment_reports p join public.orders od
    on (p.order_id=od.id or (od.origin_reservation_id is not null and p.reservation_id=od.origin_reservation_id))
    where p.status='approved' and p.approved_at>=(select t_from from b) and p.approved_at<(select t_to from b)
     and od.confirmed_at<(select t0 from b))::bigint before_start_c,
  (select coalesce(sum(total_cents),0) from closes)::bigint fair_cash,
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
  'orders',pg_catalog.jsonb_build_object('revenue_cents',orders_rev,'cost_cents',orders_cost,'count',orders_n,'unknown_units',orders_unk,
    'pending_cents',pending_c,'pending_orders',pending_n,'sold_in_period_cents',sold_in_period,'before_start_cents',before_start_c),
  'fair',pg_catalog.jsonb_build_object('cash_cents',fair_cash,'qr_cents',fair_qr,'list_cents',fair_list,'cost_cents',fair_cost,
    'units',fair_units,'unknown_units',fair_unk,'closes',(select count(*) from closes),
    'open_list_cents',open_list,'open_cost_cents',open_cost,'open_units',open_units,'open_unknown_units',open_unk),
  'revenue_cents',orders_rev+fair_cash+open_list,
  'cost_cents',orders_cost+fair_cost+open_cost,
  'gross_cents',orders_rev+fair_cash+open_list-orders_cost-fair_cost-open_cost,
  'unknown_units',orders_unk+fair_unk+open_unk,
  'expenses',pg_catalog.jsonb_build_object('evalia_cents',ex_evalia,'shared_cents',ex_shared,'partner_share_cents',ex_partner,'count',ex_n),
  'net_cents',orders_rev+fair_cash+open_list-orders_cost-fair_cost-open_cost-ex_evalia)
 from parts;
$$;

-- Lo que toca a cada socio con el arrastre del cierre anterior (sin límite de caja: eso lo decide el cierre).
create or replace function evalia_security.partner_plan(p_start date,p_end date) returns jsonb
language plpgsql stable set search_path='' as $$
declare v_result jsonb:=evalia_security.period_result(p_start,p_end); v_prev public.finance_period_closes; v_names text[];
 v_percent integer; v_loss bigint; v_net bigint:=(v_result->>'net_cents')::bigint; v_base bigint; v_partners bigint; v_each bigint;
 v_shared bigint:=(v_result->'expenses'->>'partner_share_cents')::bigint; v_evalia_ex bigint:=(v_result->'expenses'->>'evalia_cents')::bigint;
 v_goal bigint; v_rows jsonb:='[]'::jsonb; v_carry bigint; i integer;
begin
 select * into v_prev from public.finance_period_closes where period_end<p_start order by period_end desc limit 1;
 select s.partner_names into v_names from public.finance_settings s;
 v_percent:=coalesce(v_prev.next_percent,40);
 v_loss:=coalesce(v_prev.loss_after_cents,0);
 v_base:=v_net-v_loss;
 v_each:=case when v_base>0 then (v_base*v_percent)/200 else 0 end;
 v_partners:=2*v_each;
 v_goal:=case when v_evalia_ex>0 then round(2*v_evalia_ex*30.0/(p_end-p_start+1))::bigint else 0 end;
 for i in 1..2 loop
  v_carry:=coalesce((v_prev.partners->(i-1)->>'carry_after_cents')::bigint,0);
  v_rows:=v_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('name',v_names[i],'share_cents',v_each,
   'shared_expenses_cents',v_shared,'carry_before_cents',v_carry,'due_cents',v_each-v_shared+v_carry));
 end loop;
 return v_result||pg_catalog.jsonb_build_object('plan',pg_catalog.jsonb_build_object(
  'percent',v_percent,'loss_before_cents',v_loss,'base_cents',v_base,'partners_cents',v_partners,
  'loss_after_cents',case when v_base<0 then -v_base else 0 end,'keep_cents',v_net-v_partners,
  'reserve_goal_cents',v_goal,'partners',v_rows,'first',v_prev.period_start is null));
end $$;

-- Reparto con el dinero disponible: se paga lo debido hasta (disponible − reserva), en proporción; el resto queda
-- pendiente para el mes siguiente. Igual que payoutPlan en web/lib/finance-period.js.
create or replace function evalia_security.partner_payout(p_due bigint[],p_cash bigint,p_reserve bigint) returns bigint[]
language plpgsql immutable set search_path='' as $$
declare v_pos bigint:=greatest(p_due[1],0)+greatest(p_due[2],0); v_cap bigint:=greatest(p_cash-p_reserve,0); v_pay bigint; a bigint; b bigint;
begin
 v_pay:=least(v_pos,v_cap);
 if v_pay=v_pos then return array[greatest(p_due[1],0),greatest(p_due[2],0)]; end if;
 a:=(greatest(p_due[1],0)*v_pay)/v_pos; b:=(greatest(p_due[2],0)*v_pay)/v_pos;
 return array[a,b];
end $$;

revoke all on function evalia_security.bolivia_day(timestamptz) from public,anon,authenticated,service_role;
revoke all on function evalia_security.bolivia_start(date) from public,anon,authenticated,service_role;
revoke all on function evalia_security.cut_lot_cost(text,date) from public,anon,authenticated,service_role;
revoke all on function evalia_security.cut_report_date(date,timestamptz,date[],timestamptz[]) from public,anon,authenticated,service_role;
revoke all on function evalia_security.cut_flows() from public,anon,authenticated,service_role;
revoke all on function evalia_security.cuts_summary() from public,anon,authenticated,service_role;
revoke all on function evalia_security.open_period_start() from public,anon,authenticated,service_role;
revoke all on function evalia_security.period_end_of(date) from public,anon,authenticated,service_role;
revoke all on function evalia_security.partner_share_cents(bigint) from public,anon,authenticated,service_role;
revoke all on function evalia_security.period_result(date,date) from public,anon,authenticated,service_role;
revoke all on function evalia_security.partner_plan(date,date) from public,anon,authenticated,service_role;
revoke all on function evalia_security.partner_payout(bigint[],bigint,bigint) from public,anon,authenticated,service_role;

-- 3) Funciones de la aplicación --------------------------------------------------------------------------------
-- Cortes (requiere «Ver costos y margen»).
create or replace function public.get_evalia_cuts() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.evalia_can('vercostos') then raise exception 'Acceso a costos requerido' using errcode='42501'; end if;
 return evalia_security.cuts_summary()||pg_catalog.jsonb_build_object('can_close',public.is_evalia_owner());
end $$;
revoke all on function public.get_evalia_cuts() from public,anon,service_role;
grant execute on function public.get_evalia_cuts() to authenticated;

-- Cerrar un corte a mano (propietario): desde 90 % vendido y con un corte más nuevo abierto que recibe lo que queda.
create or replace function public.close_evalia_cut(p_cut_date date,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_prior public.finance_cut_closures; v_summary jsonb; v_cut jsonb;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario cierra cortes' using errcode='42501'; end if;
 if p_cut_date is null or p_request_id is null then raise exception 'Corte inválido' using errcode='22023'; end if;
 select * into v_prior from public.finance_cut_closures where request_id=p_request_id;
 if found then
  if v_prior.cut_date<>p_cut_date then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return pg_catalog.jsonb_build_object('cut_date',v_prior.cut_date,'closed_at',v_prior.closed_at,'replayed',true);
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_cut_close'));
 if exists(select 1 from public.finance_cut_closures where cut_date=p_cut_date) then
  raise exception 'Ese corte ya está cerrado' using errcode='23505';
 end if;
 v_summary:=evalia_security.cuts_summary();
 select x.value into v_cut from pg_catalog.jsonb_array_elements(v_summary->'cuts') x where (x.value->>'date')::date=p_cut_date;
 if v_cut is null then raise exception 'Corte inexistente' using errcode='P0002'; end if;
 if not (v_cut->>'closable')::boolean then
  raise exception '%',case when (v_cut->>'left')::integer=0 then 'El corte ya está agotado: se cerró solo'
   when (v_cut->>'percent')::numeric<90 then 'Se puede cerrar desde 90 % vendido'
   else 'Se puede cerrar cuando haya un corte más nuevo abierto que reciba lo que queda' end using errcode='23514';
 end if;
 insert into public.finance_cut_closures(cut_date,request_id,sold_percent,snapshot,closed_by)
 values(p_cut_date,p_request_id,(v_cut->>'percent')::numeric,v_cut,auth.uid());
 return pg_catalog.jsonb_build_object('cut_date',p_cut_date,'passed',(v_cut->>'left')::integer,'to_number',(v_cut->>'next_number')::integer,'replayed',false);
end $$;
revoke all on function public.close_evalia_cut(date,uuid) from public,anon,service_role;
grant execute on function public.close_evalia_cut(date,uuid) to authenticated;

-- Cierre del día: lo que se vendió en ferias desde el último cierre (conteo) y el dinero cobrado.
create or replace function public.get_evalia_day_close() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_start date; v_t0 timestamptz; v_last public.finance_day_closes; v_from timestamptz; v_today date:=evalia_security.bolivia_day(now());
 v_numbers jsonb; v_period date;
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
  'today',v_today,'start_date',v_start,'is_owner',public.is_evalia_owner(),
  'min_date',greatest(v_start,coalesce(v_last.fair_date+1,v_start),v_period),
  'last',case when v_last.id is null then null else pg_catalog.jsonb_build_object('fair_date',v_last.fair_date,'total_cents',v_last.total_cents,
   'qr_cents',v_last.qr_cents,'units',v_last.units,'list_cents',v_last.list_cents,'recorded_at',v_last.recorded_at,'corrected_at',v_last.corrected_at) end,
  'pending',(select pg_catalog.jsonb_build_object('units',coalesce(sum(u),0),'list_cents',coalesce(sum(c),0),'since',v_from,
    'models',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('model_id',id,'name',name,'size',size,'units',u,'list_cents',c,
      'cuts',coalesce(v_numbers->(id::text),'[]'::jsonb)) order by name,size),'[]'::jsonb))
   from (select mo.id,mo.name,mo.size_label size,sum(-ev.delta_units) u,
     sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0))::bigint c
    from public.inventory_events ev join public.models mo on mo.id=ev.model_id
    where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>v_from and ev.created_at>=v_t0
    group by mo.id,mo.name,mo.size_label) x));
end $$;
revoke all on function public.get_evalia_day_close() from public,anon,service_role;
grant execute on function public.get_evalia_day_close() to authenticated;

create or replace function public.save_evalia_day_close(p_fair_date date,p_total_cents bigint,p_qr_cents bigint,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_prior public.finance_day_closes; v_last public.finance_day_closes; v_start date; v_t0 timestamptz; v_from timestamptz;
 v_today date:=evalia_security.bolivia_day(now()); v_units integer; v_list bigint; v_row public.finance_day_closes;
begin
 if not public.evalia_can('conteo') then raise exception 'Acceso para registrar el conteo requerido' using errcode='42501'; end if;
 if p_fair_date is null or p_request_id is null or p_total_cents is null or p_total_cents<0 or p_total_cents>10000000000
  or coalesce(p_qr_cents,0)<0 or coalesce(p_qr_cents,0)>p_total_cents then
  raise exception 'Revisa el dinero cobrado: el QR no puede ser mayor que el total' using errcode='22023';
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
  update public.finance_day_closes set total_cents=p_total_cents,qr_cents=coalesce(p_qr_cents,0),corrected_at=now(),corrected_by=auth.uid()
   where id=v_prior.id returning * into v_row;
  return pg_catalog.jsonb_build_object('fair_date',v_row.fair_date,'units',v_row.units,'corrected',true,'replayed',false);
 end if;
 select * into v_last from public.finance_day_closes order by covers_to desc limit 1;
 if v_last.id is not null and p_fair_date<=v_last.fair_date then
  raise exception 'Ya hay un cierre de una feria posterior: elige una fecha después del %',pg_catalog.to_char(v_last.fair_date,'DD-MM-YYYY') using errcode='22023';
 end if;
 v_t0:=evalia_security.bolivia_start(v_start);
 v_from:=greatest(coalesce(v_last.covers_to,v_t0),evalia_security.bolivia_start(evalia_security.open_period_start()));
 select coalesce(sum(-ev.delta_units),0),coalesce(sum(round(-ev.delta_units*coalesce(ev.price_dozen_bs,mo.price_dozen_bs)*100/12.0)),0)
  into v_units,v_list
  from public.inventory_events ev join public.models mo on mo.id=ev.model_id
  where ev.operation in ('physical_sale','set_available') and ev.delta_units<0 and ev.created_at>v_from and ev.created_at<=now();
 insert into public.finance_day_closes(request_id,fair_date,total_cents,qr_cents,covers_from,covers_to,units,list_cents,recorded_by)
 values(p_request_id,p_fair_date,p_total_cents,coalesce(p_qr_cents,0),v_from,greatest(now(),v_from+interval '1 microsecond'),v_units,v_list,auth.uid())
 returning * into v_row;
 return pg_catalog.jsonb_build_object('fair_date',v_row.fair_date,'units',v_row.units,'list_cents',v_row.list_cents,'corrected',false,'replayed',false);
end $$;
revoke all on function public.save_evalia_day_close(date,bigint,bigint,uuid) from public,anon,service_role;
grant execute on function public.save_evalia_day_close(date,bigint,bigint,uuid) to authenticated;

-- Gastos («Registrar gastos»). Lista del periodo abierto (o de uno cerrado) con sus totales.
create or replace function public.list_evalia_expenses(p_period_start date default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_open date:=evalia_security.open_period_start(); v_start date:=coalesce(p_period_start,v_open); v_end date;
 v_closed boolean;
begin
 if not public.evalia_can('gastos') then raise exception 'Acceso para registrar gastos requerido' using errcode='42501'; end if;
 v_closed:=v_start<v_open;
 v_end:=case when v_closed then (select p.period_end from public.finance_period_closes p where p.period_start=v_start)
  else greatest(evalia_security.period_end_of(v_start),evalia_security.bolivia_day(now())) end;
 if v_end is null then raise exception 'Periodo inexistente' using errcode='P0002'; end if;
 return pg_catalog.jsonb_build_object(
  'period',pg_catalog.jsonb_build_object('start',v_start,'end',evalia_security.period_end_of(v_start),'closed',v_closed,'open_start',v_open),
  'today',evalia_security.bolivia_day(now()),'can_void',public.is_evalia_owner(),
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',e.id,'spent_on',e.spent_on,'concept',e.concept,
    'amount_cents',e.amount_cents,'kind',e.kind,'evalia_cents',case when e.kind='shared' then e.amount_cents-2*evalia_security.partner_share_cents(e.amount_cents) else e.amount_cents end,
    'partner_cents',case when e.kind='shared' then evalia_security.partner_share_cents(e.amount_cents) else 0 end,
    'voided',e.voided_at is not null,'void_reason',e.void_reason,'recorded_at',e.recorded_at) order by e.spent_on desc,e.seq desc)
   from public.finance_expenses e where e.spent_on between v_start and v_end),'[]'::jsonb));
end $$;
revoke all on function public.list_evalia_expenses(date) from public,anon,service_role;
grant execute on function public.list_evalia_expenses(date) to authenticated;

-- p_entry: {"spent_on":"AAAA-MM-DD","concept":"…","amount_cents":17000,"kind":"evalia"|"shared"}.
create or replace function public.record_evalia_expense(p_entry jsonb,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_prior public.finance_expenses; v_day date; v_concept text; v_amount bigint; v_kind text; v_row public.finance_expenses;
begin
 if not public.evalia_can('gastos') then raise exception 'Acceso para registrar gastos requerido' using errcode='42501'; end if;
 if p_request_id is null or p_entry is null or pg_catalog.jsonb_typeof(p_entry)<>'object' then raise exception 'Gasto inválido' using errcode='22023'; end if;
 select * into v_prior from public.finance_expenses where request_id=p_request_id;
 if found then return pg_catalog.jsonb_build_object('id',v_prior.id,'replayed',true); end if;
 begin
  v_day:=(p_entry->>'spent_on')::date; v_concept:=pg_catalog.btrim(p_entry->>'concept');
  v_amount:=(p_entry->>'amount_cents')::bigint; v_kind:=p_entry->>'kind';
 exception when others then raise exception 'Gasto inválido' using errcode='22023';
 end;
 if v_concept is null or length(v_concept) not between 1 and 80 then raise exception 'Escribe el concepto (hasta 80 letras)' using errcode='22023'; end if;
 if v_amount is null or v_amount not between 1 and 10000000000 then raise exception 'Monto inválido' using errcode='22023'; end if;
 if v_kind is null or v_kind not in ('evalia','shared') then raise exception 'Elige si el gasto es de Evalia o compartido' using errcode='22023'; end if;
 if v_day is null or v_day>evalia_security.bolivia_day(now()) then raise exception 'Fecha inválida' using errcode='22023'; end if;
 if v_day<evalia_security.open_period_start() then
  raise exception 'Ese mes ya está cerrado: anota el gasto con una fecha desde el %',pg_catalog.to_char(evalia_security.open_period_start(),'DD-MM-YYYY') using errcode='23514';
 end if;
 insert into public.finance_expenses(request_id,spent_on,concept,amount_cents,kind,recorded_by)
 values(p_request_id,v_day,v_concept,v_amount,v_kind,auth.uid()) returning * into v_row;
 return pg_catalog.jsonb_build_object('id',v_row.id,'replayed',false);
end $$;
revoke all on function public.record_evalia_expense(jsonb,uuid) from public,anon,service_role;
grant execute on function public.record_evalia_expense(jsonb,uuid) to authenticated;

create or replace function public.void_evalia_expense(p_id uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_row public.finance_expenses; v_reason text:=nullif(pg_catalog.btrim(coalesce(p_reason,'')),'');
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario anula gastos' using errcode='42501'; end if;
 if p_id is null or v_reason is null or length(v_reason)>200 then raise exception 'Escribe el motivo (hasta 200 letras)' using errcode='22023'; end if;
 select * into v_row from public.finance_expenses where id=p_id for update;
 if not found then raise exception 'Gasto inexistente' using errcode='P0002'; end if;
 if v_row.voided_at is not null then return pg_catalog.jsonb_build_object('id',v_row.id,'replayed',true); end if;
 if v_row.spent_on<evalia_security.open_period_start() then raise exception 'Ese mes ya está cerrado' using errcode='23514'; end if;
 update public.finance_expenses set voided_at=now(),voided_by=auth.uid(),void_reason=v_reason where id=p_id;
 return pg_catalog.jsonb_build_object('id',p_id,'replayed',false);
end $$;
revoke all on function public.void_evalia_expense(uuid,text) from public,anon,service_role;
grant execute on function public.void_evalia_expense(uuid,text) to authenticated;

-- Mes y socios (propietario). Sin fecha: el periodo abierto con su cálculo; con fecha de un periodo cerrado: lo guardado.
create or replace function public.get_evalia_period_result(p_period_start date default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_open date:=evalia_security.open_period_start(); v_start date:=coalesce(p_period_start,v_open); v_closed public.finance_period_closes;
 v_result jsonb; v_history jsonb;
begin
 if not public.is_evalia_owner() then raise exception 'Resultado del mes exclusivo del propietario' using errcode='42501'; end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('start',p.period_start,'end',p.period_end,'net_cents',p.net_cents,
   'partners_cents',p.partners_cents,'paid_cents',p.paid_cents,'percent',p.payout_percent,'next_percent',p.next_percent,
   'pending_cents',(select coalesce(sum(greatest((x.value->>'carry_after_cents')::bigint,0)),0) from pg_catalog.jsonb_array_elements(p.partners) x),
   'closed_at',p.closed_at) order by p.period_start desc),'[]'::jsonb) into v_history from public.finance_period_closes p;
 select * into v_closed from public.finance_period_closes where period_start=v_start;
 if found then
  return v_closed.snapshot||pg_catalog.jsonb_build_object('closed',true,'closed_at',v_closed.closed_at,'history',v_history,
   'names',(select pg_catalog.to_jsonb(s.partner_names) from public.finance_settings s));
 end if;
 if v_start<>v_open then raise exception 'Periodo inexistente' using errcode='P0002'; end if;
 v_result:=evalia_security.partner_plan(v_start,evalia_security.period_end_of(v_start));
 return v_result||pg_catalog.jsonb_build_object('closed',false,'history',v_history,
  'names',(select pg_catalog.to_jsonb(s.partner_names) from public.finance_settings s));
end $$;
revoke all on function public.get_evalia_period_result(date) from public,anon,service_role;
grant execute on function public.get_evalia_period_result(date) to authenticated;

-- Cerrar el periodo y registrar el pago a socios (propietario). Solo el periodo abierto, ya terminado, sin prendas
-- vendidas sin costo. El resultado queda fijo; lo que se corrija después entra en el periodo siguiente.
create or replace function public.close_evalia_period(p_period_start date,p_cash_cents bigint,p_reserve_cents bigint,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_prior public.finance_period_closes; v_start date; v_end date; v_plan jsonb; p jsonb; v_due bigint[]; v_paid bigint[];
 v_rows jsonb:='[]'::jsonb; v_keep bigint; v_reserve_after bigint; v_goal bigint; v_next integer; i integer;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario cierra el mes' using errcode='42501'; end if;
 if p_request_id is null or p_period_start is null then raise exception 'Periodo inválido' using errcode='22023'; end if;
 select * into v_prior from public.finance_period_closes where request_id=p_request_id;
 if found then
  if v_prior.period_start<>p_period_start then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return pg_catalog.jsonb_build_object('period_start',v_prior.period_start,'paid_cents',v_prior.paid_cents,'replayed',true);
 end if;
 if p_cash_cents is null or p_reserve_cents is null or p_cash_cents<0 or p_reserve_cents<0 or p_reserve_cents>p_cash_cents
  or p_cash_cents>100000000000 then
  raise exception 'Revisa el dinero disponible y la reserva: la reserva no puede ser mayor que lo disponible' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_period_close'));
 v_start:=evalia_security.open_period_start();
 if p_period_start<>v_start then raise exception 'Solo se puede cerrar el periodo abierto, en orden' using errcode='23514'; end if;
 v_end:=evalia_security.period_end_of(v_start);
 if evalia_security.bolivia_day(now())<=v_end then
  raise exception 'El periodo termina el %: se cierra desde el día siguiente',pg_catalog.to_char(v_end,'DD-MM-YYYY') using errcode='23514';
 end if;
 v_plan:=evalia_security.partner_plan(v_start,v_end);
 if (v_plan->>'unknown_units')::bigint>0 then
  raise exception 'Hay prendas vendidas sin costo: carga la ficha de su talla antes de cerrar' using errcode='23514';
 end if;
 p:=v_plan->'plan';
 v_due:=array[(p->'partners'->0->>'due_cents')::bigint,(p->'partners'->1->>'due_cents')::bigint];
 v_paid:=evalia_security.partner_payout(v_due,p_cash_cents,p_reserve_cents);
 for i in 1..2 loop
  v_rows:=v_rows||pg_catalog.jsonb_build_array((p->'partners'->(i-1))||pg_catalog.jsonb_build_object('paid_cents',v_paid[i],'carry_after_cents',v_due[i]-v_paid[i]));
 end loop;
 v_keep:=(p->>'keep_cents')::bigint;
 v_reserve_after:=least(p_reserve_cents+greatest(v_keep,0),p_cash_cents-v_paid[1]-v_paid[2]);
 v_goal:=(p->>'reserve_goal_cents')::bigint;
 v_next:=case when v_goal>0 and v_reserve_after>=v_goal then 50 else 40 end;
 v_plan:=pg_catalog.jsonb_set(v_plan,'{plan,partners}',v_rows)||pg_catalog.jsonb_build_object('close',pg_catalog.jsonb_build_object(
  'cash_cents',p_cash_cents,'reserve_cents',p_reserve_cents,'paid_cents',v_paid[1]+v_paid[2],'reserve_after_cents',v_reserve_after,
  'next_percent',v_next));
 insert into public.finance_period_closes(period_start,period_end,request_id,payout_percent,net_cents,loss_before_cents,base_cents,
  partners_cents,cash_cents,reserve_cents,paid_cents,loss_after_cents,reserve_after_cents,reserve_goal_cents,next_percent,partners,snapshot,closed_by)
 values(v_start,v_end,p_request_id,(p->>'percent')::integer,(v_plan->>'net_cents')::bigint,(p->>'loss_before_cents')::bigint,
  (p->>'base_cents')::bigint,(p->>'partners_cents')::bigint,p_cash_cents,p_reserve_cents,v_paid[1]+v_paid[2],
  (p->>'loss_after_cents')::bigint,v_reserve_after,v_goal,v_next,v_rows,v_plan,auth.uid());
 return pg_catalog.jsonb_build_object('period_start',v_start,'paid_cents',v_paid[1]+v_paid[2],'next_percent',v_next,'replayed',false);
end $$;
revoke all on function public.close_evalia_period(date,bigint,bigint,uuid) from public,anon,service_role;
grant execute on function public.close_evalia_period(date,bigint,bigint,uuid) to authenticated;

create or replace function public.set_evalia_partner_names(p_names text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_names text[];
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario cambia los nombres de los socios' using errcode='42501'; end if;
 if p_names is null or cardinality(p_names)<>2 then raise exception 'Escribe los dos nombres' using errcode='22023'; end if;
 v_names:=array[pg_catalog.btrim(coalesce(p_names[1],'')),pg_catalog.btrim(coalesce(p_names[2],''))];
 if length(v_names[1]) not between 1 and 40 or length(v_names[2]) not between 1 and 40 then
  raise exception 'Cada nombre: de 1 a 40 letras' using errcode='22023';
 end if;
 update public.finance_settings set partner_names=v_names,updated_at=now(),updated_by=auth.uid();
 return pg_catalog.to_jsonb(v_names);
end $$;
revoke all on function public.set_evalia_partner_names(text[]) from public,anon,service_role;
grant execute on function public.set_evalia_partner_names(text[]) to authenticated;
