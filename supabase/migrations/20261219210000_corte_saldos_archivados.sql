-- El archivo conserva on_hand. Evitar que saldos históricos sin actividad entren al primer corte.
-- Usar la medianoche de Bolivia del inicio configurado. Conservar ventas y movimientos posteriores.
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
end $$;
revoke all on function evalia_security.cut_flows() from public,anon,authenticated,service_role;
