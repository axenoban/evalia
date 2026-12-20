-- Movimientos y remuneración variable. Todos los importes son centavos.
alter table public.finance_expenses
 add column category text not null default 'operation' check(category in ('operation','production','loan','home','store','water','power','internet')),
 add column billing_month date,
 add column classification_note text;
create unique index finance_monthly_quota on public.finance_expenses(billing_month)
 where category='loan' and voided_at is null;
create table evalia_security.salary_advances(
 request_id uuid primary key, period_start date not null, partner integer not null check(partner in (1,2)),
 amount_cents bigint not null check(amount_cents between 1 and 350000),
 cash_cents bigint not null, reserve_cents bigint not null, recorded_at timestamptz not null default now(),
 recorded_by uuid not null, voided_at timestamptz, voided_by uuid, void_reason text,
 check(reserve_cents>=0 and cash_cents>=reserve_cents+amount_cents));
create index salary_period on evalia_security.salary_advances(period_start,partner);
alter table evalia_security.salary_advances enable row level security;
revoke all on evalia_security.salary_advances from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.record_evalia_expense(p_entry jsonb, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cat text:=coalesce(p_entry->>'category','operation'); bill date; v_prior public.finance_expenses; v_day date; v_concept text; v_amount bigint; v_kind text; v_row public.finance_expenses;
begin
 if not public.evalia_can('gastos') then raise exception 'Acceso para registrar gastos requerido' using errcode='42501'; end if;
 if p_request_id is null or p_entry is null or pg_catalog.jsonb_typeof(p_entry)<>'object' then raise exception 'Gasto inválido' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_period_close'));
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
 if cat in ('loan','production','store') and v_kind<>'evalia' then raise exception 'Esta categoría corresponde a Evalia' using errcode='22023'; end if;
 if cat not in ('operation','production','loan','home','store','water','power','internet') then raise exception 'Categoría inválida' using errcode='22023'; end if;
 if cat<>'production' and v_concept ~* '\m(brillos?|telas?|costura|avíos|hilos?|insumos?|estampado|bordado)\M' then
  raise exception 'Registra el insumo como compra o pago de producción' using errcode='22023'; end if;
 if cat<>'loan' and v_concept ~* '\m(banco|cuota bancaria|préstamo)\M' then raise exception 'Usa Cuota bancaria para este pago' using errcode='22023'; end if;
 bill:=date_trunc('month',v_day::timestamp)::date;
 if cat='loan' and exists(select from public.finance_expenses where category=cat and billing_month=bill and voided_at is null) then
  raise exception 'Ya registraste la cuota bancaria de este mes' using errcode='23505'; end if;
 if cat in ('home','store','water','power','internet') then
  bill:=coalesce((p_entry->>'billing_month')::date,bill);
  if extract(day from bill)<>1 then raise exception 'Mes de servicio inválido' using errcode='22023'; end if;
  if exists(select from public.finance_expenses where category=cat and billing_month=bill and voided_at is null) then
   raise exception 'Ya existe un pago para este servicio y mes. Revisa el historial' using errcode='23505'; end if;
 end if;
 insert into public.finance_expenses(request_id,spent_on,concept,amount_cents,kind,recorded_by,category,billing_month)
 values(p_request_id,v_day,v_concept,v_amount,v_kind,auth.uid(),cat,bill) returning * into v_row;
 return pg_catalog.jsonb_build_object('id',v_row.id,'replayed',false);
end $function$
;
CREATE OR REPLACE FUNCTION public.void_evalia_expense(p_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_row public.finance_expenses; v_reason text:=nullif(pg_catalog.btrim(coalesce(p_reason,'')),'');
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario anula gastos' using errcode='42501'; end if;
 if p_id is null or v_reason is null or length(v_reason)>200 then raise exception 'Escribe el motivo (hasta 200 letras)' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_period_close'));
 select * into v_row from public.finance_expenses where id=p_id for update;
 if not found then raise exception 'Gasto inexistente' using errcode='P0002'; end if;
 if v_row.voided_at is not null then return pg_catalog.jsonb_build_object('id',v_row.id,'replayed',true); end if;
 if v_row.spent_on<evalia_security.open_period_start() then raise exception 'Ese mes ya está cerrado' using errcode='23514'; end if;
 update public.finance_expenses set voided_at=now(),voided_by=auth.uid(),void_reason=v_reason where id=p_id;
 return pg_catalog.jsonb_build_object('id',p_id,'replayed',false);
end $function$
;
CREATE OR REPLACE FUNCTION public.list_evalia_expenses(p_period_start date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',e.id,'spent_on',e.spent_on,'concept',e.concept,'category',e.category,'billing_month',e.billing_month,'classification_note',e.classification_note,
    'amount_cents',e.amount_cents,'kind',e.kind,'evalia_cents',case when e.category in ('production','loan') then 0 when e.kind='shared' then e.amount_cents-2*evalia_security.partner_share_cents(e.amount_cents) else e.amount_cents end,
    'partner_cents',case when e.kind='shared' then evalia_security.partner_share_cents(e.amount_cents) else 0 end,
    'voided',e.voided_at is not null,'void_reason',e.void_reason,'recorded_at',e.recorded_at) order by e.spent_on desc,e.seq desc)
   from public.finance_expenses e where e.spent_on between v_start and v_end),'[]'::jsonb));
end $function$
;
CREATE OR REPLACE FUNCTION evalia_security.period_result(p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
  'salary_limit_cents',350000,'confirmed_cents',confirmed,'loan_cents',loan,'production_cents',purchases,'advances',hist,
  'percent',v_percent,'loss_before_cents',v_loss,'base_cents',v_base,'partners_cents',v_partners,
  'loss_after_cents',greatest(v_loss-confirmed,0),'keep_cents',confirmed-loan-v_partners,
  'reserve_goal_cents',v_goal,'partners',v_rows,'first',v_prev.period_start is null));
end $function$
;

create or replace function public.record_evalia_salary(p_entry jsonb,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare prev evalia_security.salary_advances; s date; e date; j jsonb; part integer; amt bigint; cash bigint; reserve bigint; reason text;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario registra sueldos' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_period_close'));
 s:=evalia_security.open_period_start(); e:=evalia_security.period_end_of(s);
 if p_request_id is null or p_entry is null then raise exception 'Solicitud inválida' using errcode='22023'; end if;
 select * into prev from evalia_security.salary_advances where request_id=p_request_id;
 if p_entry ? 'void_reason' then
  reason:=trim(p_entry->>'void_reason');
  if prev.request_id is null or prev.period_start<>s or reason is null or length(reason) not between 1 and 200 then raise exception 'Revisa el anticipo y el motivo' using errcode='23514'; end if;
  update evalia_security.salary_advances set voided_at=now(),voided_by=auth.uid(),void_reason=reason where request_id=p_request_id and voided_at is null;
  return jsonb_build_object('voided',true);
 end if;
 part:=(p_entry->>'partner')::integer; amt:=(p_entry->>'amount_cents')::bigint; cash:=(p_entry->>'cash_cents')::bigint; reserve:=(p_entry->>'reserve_cents')::bigint;
 if prev.request_id is not null then
  if prev.partner is distinct from part or prev.amount_cents is distinct from amt or prev.period_start is distinct from (p_entry->>'start')::date or prev.voided_at is not null then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return jsonb_build_object('replayed',true);
 end if;
 if (p_entry->>'start')::date is distinct from s or evalia_security.bolivia_day(now()) not between s and e then raise exception 'Actualiza el mes abierto antes de pagar' using errcode='23514'; end if;
 if part is null or part not in (1,2) or amt is null or amt not between 1 and 350000 or cash is null or reserve is null or cash not between 0 and 10000000000 or reserve<0 or amt>cash-reserve then raise exception 'Revisa socio, monto y saldo libre de reservas' using errcode='22023'; end if;
 j:=evalia_security.partner_plan(s,e);
 if (j->>'unknown_units')::bigint>0 or amt>(j->'plan'->'partners'->(part-1)->>'salary_due_cents')::bigint then raise exception 'Supera el sueldo disponible o faltan costos. Actualiza el mes' using errcode='23514'; end if;
 insert into evalia_security.salary_advances(request_id,period_start,partner,amount_cents,cash_cents,reserve_cents,recorded_by)
 values(p_request_id,s,part,amt,cash,reserve,auth.uid());
 return jsonb_build_object('replayed',false);
end $$;
revoke all on function public.record_evalia_salary(jsonb,uuid) from public,anon,service_role;
grant execute on function public.record_evalia_salary(jsonb,uuid) to authenticated;

create or replace function evalia_security.settle_payroll(p jsonb,free bigint) returns jsonb
language plpgsql immutable set search_path='' as $$
declare a bigint; b bigint; profit bigint; due bigint; allocated bigint[]; rows_out jsonb:='[]'; i integer; item jsonb; pay bigint; salary bigint; retained bigint;
begin
 a:=(p#>>'{partners,0,salary_due_cents}')::bigint; b:=(p#>>'{partners,1,salary_due_cents}')::bigint;
 allocated:=evalia_security.partner_payout(array[a,b],free,0);
 profit:=greatest(0,least((p->>'base_cents')::bigint,free-greatest(a,0)-greatest(b,0)))*(p->>'percent')::bigint/200;
 retained:=(p->>'confirmed_cents')::bigint-(p->>'loan_cents')::bigint;
 for i in 1..2 loop
  item:=p->'partners'->(i-1);
  due:=(item->>'salary_due_cents')::bigint;
  salary:=(item->>'salary_cents')::bigint-greatest(0,due-allocated[i]);
  pay:=allocated[i]+greatest(0,profit+least(0,due));
  retained:=retained-salary-profit;
  rows_out:=rows_out||jsonb_build_array(item||jsonb_build_object('salary_cents',salary,'share_cents',profit,
    'paid_salary_cents',allocated[i],'paid_profit_cents',pay-allocated[i],'paid_cents',pay,
    'carry_after_cents',least(0,due+profit),'due_cents',due+profit));
 end loop;
 return p||jsonb_build_object('partners',rows_out,'keep_cents',retained,
  'partners_cents',(p->>'confirmed_cents')::bigint-(p->>'loan_cents')::bigint-retained);
end $$;
revoke all on function evalia_security.settle_payroll(jsonb,bigint) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.close_evalia_period(p_period_start date, p_cash_cents bigint, p_reserve_cents bigint, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_prior public.finance_period_closes; v_start date; v_end date; v_plan jsonb; p jsonb; v_due bigint[]; v_paid bigint[];
 v_rows jsonb:='[]'::jsonb; v_keep bigint; v_reserve_after bigint; v_goal bigint; v_next integer; i integer;
begin
 if not public.is_evalia_owner() then raise exception 'Solo el propietario cierra el mes' using errcode='42501'; end if;
 if p_request_id is null or p_period_start is null then raise exception 'Periodo inválido' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_period_close'));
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
 p:=evalia_security.settle_payroll(v_plan->'plan',p_cash_cents-p_reserve_cents);
 v_rows:=p->'partners';
 v_paid:=array[(v_rows->0->>'paid_cents')::bigint,(v_rows->1->>'paid_cents')::bigint];
 v_plan:=jsonb_set(v_plan,'{plan}',p);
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
end $function$
;
CREATE OR REPLACE FUNCTION evalia_security.settings_lock()
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when exists(select from evalia_security.salary_advances where voided_at is null) then 'Ya hay anticipos de sueldo' when exists(select 1 from public.finance_period_closes) then 'Ya hay un mes cerrado'
  when exists(select 1 from public.finance_cut_closures) then 'Ya hay un corte cerrado'
  when exists(select 1 from public.finance_day_closes) then 'Ya hay un cierre del día guardado' end;
$function$
;
