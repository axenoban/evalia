-- Reparto del mes según la cascada del propietario (20-12-2026). Todos los importes son centavos.
--   Ventas cobradas de Evalia − costo de lo vendido = ganancia bruta
--   − pagos de Evalia (lo compartido solo en su mitad; el 25 % de cada socio se descuenta de lo suyo)
--   − cuota bancaria − faltante del mes anterior = ganancia a repartir
--   Socios 40 % (20 % cada uno) y Evalia 60 %; desde el mes siguiente a completar la reserva, 50/50.
-- Sin sueldo fijo previo: el 20 % es lo que gana cada socio en el mes. Sin tope por producción fabricada:
-- la protección del capital es el dinero libre de reservas que se declara al pagar o al cerrar.
-- Meta de reserva: un mes de pagos fijos (último pago de cada servicio fijo y de la cuota bancaria, parte de Evalia).

create or replace function evalia_security.reserve_goal(p_end date) returns jsonb
language sql stable set search_path='' as $$
 with fixed as (
  select e.category,e.concept,e.amount_cents,e.seq,e.spent_on,
   coalesce(e.billing_month,pg_catalog.date_trunc('month',e.spent_on::timestamp)::date) bill,
   case when e.kind='shared' then e.amount_cents-2*evalia_security.partner_share_cents(e.amount_cents) else e.amount_cents end evalia_cents
  from public.finance_expenses e
  where e.voided_at is null and e.category in ('store','home','water','power','internet','loan') and e.spent_on<=p_end),
 last as (
  -- Un pago por categoría: el más reciente de los últimos tres meses. Un servicio que ya no se paga deja de contar.
  select distinct on (f.category) f.* from fixed f
  where f.bill>=(pg_catalog.date_trunc('month',p_end::timestamp)-interval '2 months')::date
  order by f.category,f.bill desc,f.spent_on desc,f.seq desc)
 select pg_catalog.jsonb_build_object('cents',coalesce(sum(l.evalia_cents),0)::bigint,
  'items',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('category',l.category,'concept',l.concept,'billing_month',l.bill,
    'amount_cents',l.amount_cents,'evalia_cents',l.evalia_cents) order by l.evalia_cents desc,l.category),'[]'::jsonb))
 from last l;
$$;
revoke all on function evalia_security.reserve_goal(date) from public,anon,authenticated,service_role;

create or replace function evalia_security.partner_plan(p_start date,p_end date) returns jsonb
language plpgsql stable set search_path='' as $$
declare v_result jsonb:=evalia_security.period_result(p_start,p_end); v_prev public.finance_period_closes; v_names text[];
 loan bigint; purchases bigint; advances bigint[]; hist jsonb; confirmed bigint; v_goal jsonb;
 v_percent integer; v_loss bigint; v_base bigint; v_each bigint; v_carry bigint; v_rows jsonb:='[]'::jsonb; i integer;
 v_shared bigint:=(v_result#>>'{expenses,partner_share_cents}')::bigint;
begin
 select * into v_prev from public.finance_period_closes where period_end<p_start order by period_end desc limit 1;
 select s.partner_names into v_names from public.finance_settings s;
 v_percent:=coalesce(v_prev.next_percent,40);
 v_loss:=coalesce(v_prev.loss_after_cents,0);
 select coalesce(sum(amount_cents) filter(where category='loan'),0),coalesce(sum(amount_cents) filter(where category='production'),0)
 into loan,purchases from public.finance_expenses where spent_on between p_start and p_end and voided_at is null;
 select array[coalesce(sum(amount_cents) filter(where partner=1 and voided_at is null),0)::bigint,
              coalesce(sum(amount_cents) filter(where partner=2 and voided_at is null),0)::bigint],
  coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',request_id,'partner',partner,'amount_cents',amount_cents,
   'at',recorded_at,'voided',voided_at is not null,'reason',void_reason) order by recorded_at desc),'[]'::jsonb)
 into advances,hist from evalia_security.salary_advances where period_start=p_start;
 -- El margen de ferias sin cierre del día no se reparte hasta verificar lo cobrado.
 confirmed:=(v_result->>'net_cents')::bigint-(v_result#>>'{fair,open_list_cents}')::bigint+(v_result#>>'{fair,open_cost_cents}')::bigint;
 v_base:=confirmed-v_loss-loan;
 v_each:=case when v_base>0 then (v_base*v_percent)/200 else 0 end;
 v_goal:=evalia_security.reserve_goal(p_end);
 for i in 1..2 loop
  v_carry:=coalesce((v_prev.partners->(i-1)->>'carry_after_cents')::bigint,0);
  v_rows:=v_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('name',v_names[i],'share_cents',v_each,
   'advance_cents',advances[i],'shared_expenses_cents',v_shared,'carry_before_cents',v_carry,
   'due_cents',v_each-advances[i]-v_shared+v_carry));
 end loop;
 return v_result||pg_catalog.jsonb_build_object('plan',pg_catalog.jsonb_build_object(
  'confirmed_cents',confirmed,'loan_cents',loan,'production_cents',purchases,'advances',hist,
  'percent',v_percent,'loss_before_cents',v_loss,'base_cents',v_base,'partners_cents',2*v_each,
  'loss_after_cents',greatest(-v_base,0),'keep_cents',v_base-2*v_each,
  'reserve_goal_cents',(v_goal->>'cents')::bigint,'reserve_goal_items',v_goal->'items',
  'partners',v_rows,'first',v_prev.period_start is null));
end $$;

-- Pago al cerrar: lo que corresponde a cada socio hasta el dinero libre de reservas; lo que no alcanza queda pendiente
-- para el mes siguiente y lo que un socio debe (anticipos o compartidos mayores que su parte) se descuenta después.
create or replace function evalia_security.settle_payroll(p jsonb,free bigint) returns jsonb
language plpgsql immutable set search_path='' as $$
declare paid bigint[]; rows_out jsonb:='[]'::jsonb; item jsonb; i integer;
begin
 paid:=evalia_security.partner_payout(array[(p#>>'{partners,0,due_cents}')::bigint,(p#>>'{partners,1,due_cents}')::bigint],free,0);
 for i in 1..2 loop
  item:=p->'partners'->(i-1);
  rows_out:=rows_out||pg_catalog.jsonb_build_array(item||pg_catalog.jsonb_build_object('paid_cents',paid[i],
   'carry_after_cents',(item->>'due_cents')::bigint-paid[i]));
 end loop;
 return p||pg_catalog.jsonb_build_object('partners',rows_out);
end $$;
revoke all on function evalia_security.settle_payroll(jsonb,bigint) from public,anon,authenticated,service_role;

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
  reason:=pg_catalog.btrim(p_entry->>'void_reason');
  if prev.request_id is null or prev.period_start<>s or reason is null or length(reason) not between 1 and 200 then raise exception 'Revisa el anticipo y el motivo' using errcode='23514'; end if;
  update evalia_security.salary_advances set voided_at=now(),voided_by=auth.uid(),void_reason=reason where request_id=p_request_id and voided_at is null;
  return pg_catalog.jsonb_build_object('voided',true);
 end if;
 part:=(p_entry->>'partner')::integer; amt:=(p_entry->>'amount_cents')::bigint; cash:=(p_entry->>'cash_cents')::bigint; reserve:=(p_entry->>'reserve_cents')::bigint;
 if prev.request_id is not null then
  if prev.partner is distinct from part or prev.amount_cents is distinct from amt or prev.period_start is distinct from (p_entry->>'start')::date or prev.voided_at is not null then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return pg_catalog.jsonb_build_object('replayed',true);
 end if;
 if (p_entry->>'start')::date is distinct from s or evalia_security.bolivia_day(now()) not between s and e then raise exception 'Actualiza el mes abierto antes de pagar' using errcode='23514'; end if;
 if part is null or part not in (1,2) or amt is null or amt not between 1 and 350000 or cash is null or reserve is null or cash not between 0 and 10000000000 or reserve<0 or amt>cash-reserve then raise exception 'Revisa socio, monto y saldo libre de reservas' using errcode='22023'; end if;
 j:=evalia_security.partner_plan(s,e);
 if (j->>'unknown_units')::bigint>0 or amt>(j->'plan'->'partners'->(part-1)->>'due_cents')::bigint then
  raise exception 'Supera lo que le corresponde hasta hoy o faltan costos. Actualiza el mes' using errcode='23514'; end if;
 insert into evalia_security.salary_advances(request_id,period_start,partner,amount_cents,cash_cents,reserve_cents,recorded_by)
 values(p_request_id,s,part,amt,cash,reserve,auth.uid());
 return pg_catalog.jsonb_build_object('replayed',false);
end $$;
revoke all on function public.record_evalia_salary(jsonb,uuid) from public,anon,service_role;
grant execute on function public.record_evalia_salary(jsonb,uuid) to authenticated;
