-- E3-05/06 (perfil y frecuencia de clientes) y E3-09/10 (historial y alertas), decisión del propietario: implementar.
-- Solo lectura y SECURITY INVOKER: cada consulta respeta las políticas RLS de quien la hace (administradores y
-- vendedores leen pedidos y clientes; las solicitudes de enlace solo las ve un administrador). No amplía permisos.
-- Definiciones (ajustables en una migración futura):
--   frecuente = 3+ pedidos y último hace ≤ 30 días · activo = último ≤ 45 días · en riesgo = 46–90 días ·
--   inactivo = más de 90 días · nuevo = 1 pedido en los últimos 45 días · sin compras = nunca pidió.
--   saldo vencido = pedido activo con saldo después de 7 días · sin preparar = pedido activo sin preparar tras 3 días ·
--   stock bajo = modelo disponible con menos de una docena libre.

create function public.get_evalia_customer_insights() returns jsonb
language sql stable security invoker set search_path='' as $$
 with ord as (
  select o.id,o.customer_id,o.confirmed_at,o.status,
   (select coalesce(sum(l.subtotal_bs),0) from public.order_lines l where l.order_id=o.id) total,
   (select coalesce(sum(p.amount_bs),0) from public.payment_reports p where p.status='approved'
     and (p.order_id=o.id or (o.origin_reservation_id is not null and p.reservation_id=o.origin_reservation_id))) paid
  from public.orders o where o.status in ('active','completed')
 ), agg as (
  select customer_id,count(*) orders,sum(total) amount,min(confirmed_at) first_order,max(confirmed_at) last_order,
   sum(case when status='active' then greatest(total-paid,0) else 0 end) pending
  from ord group by customer_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'customer_id',c.id,'orders',coalesce(a.orders,0),'amount',coalesce(a.amount,0),'pending',coalesce(a.pending,0),
   'first_order',a.first_order,'last_order',a.last_order,
   'days_since',case when a.last_order is null then null else floor(extract(epoch from now()-a.last_order)/86400)::int end,
   'avg_days',case when a.orders>1 then round(extract(epoch from a.last_order-a.first_order)/86400/(a.orders-1))::int end,
   'segment',case when a.orders is null then 'sin_compras'
     when now()-a.last_order>interval '90 days' then 'inactivo'
     when now()-a.last_order>interval '45 days' then 'en_riesgo'
     when a.orders>=3 and now()-a.last_order<=interval '30 days' then 'frecuente'
     when a.orders=1 then 'nuevo' else 'activo' end) order by c.name),'[]'::jsonb)
 from public.customers c left join agg a on a.customer_id=c.id
$$;

create function public.get_evalia_customer_history(p_customer_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(x.item order by x.confirmed_at desc),'[]'::jsonb) from (
  select o.confirmed_at,jsonb_build_object('order_id',o.id,'reference',substring(o.id::text,1,8),'confirmed_at',o.confirmed_at,
   'status',o.status,'archived',o.archived_at is not null,'units',t.units,'total',t.total,'paid',p.paid,
   'pending',case when o.status='active' then greatest(t.total-p.paid,0) else 0 end,
   'from_client',exists(select 1 from public.client_order_requests r where r.order_id=o.id)) item
  from public.orders o
  cross join lateral (select coalesce(sum(l.quantity),0) units,coalesce(sum(l.subtotal_bs),0) total from public.order_lines l where l.order_id=o.id) t
  cross join lateral (select coalesce(sum(r.amount_bs),0) paid from public.payment_reports r where r.status='approved'
    and (r.order_id=o.id or (o.origin_reservation_id is not null and r.reservation_id=o.origin_reservation_id))) p
  where o.customer_id=p_customer_id
  order by o.confirmed_at desc limit 30) x
$$;

create function public.get_evalia_alerts() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare v_stock jsonb:='[]'::jsonb; v_out int:=0; v_overdue jsonb; v_unprepared int; v_payments int; v_requests int; v_risk int; m record; s jsonb;
begin
 for m in select id,name,size_label from public.models where is_active order by name loop
  s:=public.get_model_stock(m.id);
  if not coalesce((s->>'blocked')::boolean,false) then
   if (s->>'available')::int<=0 then v_out:=v_out+1;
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
    'days',floor(extract(epoch from now()-x.confirmed_at)/86400)::int) order by x.confirmed_at) from (select * from ord where pending>0 order by confirmed_at limit 5) x),'[]'::jsonb))
  into v_overdue from ord where pending>0;
 select count(*) into v_unprepared from public.orders where status='active' and archived_at is null and prepared_at is null and confirmed_at<now()-interval '3 days';
 select count(*) into v_payments from public.payment_reports where status in ('pending','observed');
 select count(*) into v_requests from public.customer_link_requests where status='pending';
 select count(*) into v_risk from (select customer_id,max(confirmed_at) last from public.orders where status in ('active','completed') group by customer_id) q
  where now()-q.last>interval '45 days' and now()-q.last<=interval '90 days';
 return jsonb_build_object('low_stock',v_stock,'out_of_stock',v_out,'overdue',v_overdue,'unprepared',v_unprepared,
  'payments_to_review',v_payments,'link_requests',v_requests,'customers_at_risk',v_risk);
end $$;

revoke all on function public.get_evalia_customer_insights(),public.get_evalia_customer_history(uuid),public.get_evalia_alerts() from public,anon,service_role;
grant execute on function public.get_evalia_customer_insights(),public.get_evalia_customer_history(uuid),public.get_evalia_alerts() to authenticated;
