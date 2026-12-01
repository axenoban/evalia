-- Alertas «Para atender hoy»: cada persona puede marcar un aviso como atendido (decisión del propietario, 01-12-2026).
-- Un agotado puede durar días hasta reponer stock, así que el aviso no debe quedar fijo. Se guarda una huella del
-- contenido (por ejemplo, los modelos agotados): el aviso vuelve solo si cambia (otro modelo se agota o uno repuesto
-- se vuelve a agotar). Cada usuario ve y gestiona solo sus propias marcas; no cambia ningún dato comercial.
create table public.alert_dismissals(
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 alert_key text not null check (alert_key ~ '^[a-z_]{2,20}$'),
 fingerprint text not null check (length(fingerprint) between 1 and 4000),
 dismissed_at timestamptz not null default now(),
 primary key(user_id,alert_key)
);
alter table public.alert_dismissals enable row level security;
revoke all on public.alert_dismissals from public,anon,authenticated;
grant select,insert,update,delete on public.alert_dismissals to authenticated;
create policy own_dismissals on public.alert_dismissals for all to authenticated
 using (user_id=(select auth.uid()) and (select public.is_evalia_staff()))
 with check (user_id=(select auth.uid()) and (select public.is_evalia_staff()));

-- Las alertas incluyen qué modelos están agotados (antes solo la cantidad) para nombrarlos y armar la huella.
create or replace function public.get_evalia_alerts() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare v_stock jsonb:='[]'::jsonb; v_out jsonb:='[]'::jsonb; v_overdue jsonb; v_unprepared int; v_payments int; v_requests int; v_risk int; m record; s jsonb;
begin
 for m in select id,name,size_label from public.models where is_active order by name loop
  s:=public.get_model_stock(m.id);
  if not coalesce((s->>'blocked')::boolean,false) then
   if (s->>'available')::int<=0 then
    v_out:=v_out||jsonb_build_object('model_id',m.id,'name',m.name,'size',m.size_label);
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
