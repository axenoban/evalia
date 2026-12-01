-- R2b: el cliente informa su pago desde su enlace personal (decisión del propietario: implementar).
-- Mismo modelo de seguridad que el aviso de pago del portal por pedido (client_evalia_payment):
-- solo servidor (service_role), comprobante ya cargado en evalia-receipts bajo la carpeta del pedido,
-- idempotencia por solicitud y tope de 5 avisos por pedido y hora. El pago queda «pendiente» hasta que un
-- administrador lo apruebe: solo los pagos aprobados reducen el saldo.
create function public.client_evalia_customer_payment(p_token_hash text,p_order_id uuid,p_amount numeric,p_receipt_path text,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_customer public.customers%rowtype; v_order public.orders%rowtype; v_prior public.payment_reports%rowtype; v_id uuid; v_count int;
begin
 if p_order_id is null or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2)
  or p_amount>999999999999.99 or p_request_id is null then
  raise exception 'Declaración inválida' using errcode='22023';
 end if;
 v_customer:=evalia_security.customer_from_link(p_token_hash);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,0));
 select * into v_prior from public.payment_reports where request_id=p_request_id;
 if found then
  if v_prior.origin<>'client' or v_prior.order_id is distinct from p_order_id or v_prior.amount_bs<>p_amount
   or v_prior.receipt_path is distinct from p_receipt_path then
   raise exception 'Solicitud reutilizada con contenido distinto' using errcode='23505';
  end if;
  return v_prior.id;
 end if;
 select * into v_order from public.orders where id=p_order_id and customer_id=v_customer.id for update;
 if not found or v_order.status<>'active' or v_order.archived_at is not null then
  raise exception 'Pedido cerrado o ajeno' using errcode='42501';
 end if;
 if p_receipt_path is null or p_receipt_path !~ '^receipts/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|jpeg|png|webp)$'
  or split_part(p_receipt_path,'/',2)<>v_order.id::text then
  raise exception 'Comprobante ajeno a este pedido' using errcode='42501';
 end if;
 if not exists(select 1 from storage.objects where bucket_id='evalia-receipts' and name=p_receipt_path) then
  raise exception 'Comprobante no cargado' using errcode='22023';
 end if;
 select count(*) into v_count from public.payment_reports
  where order_id=v_order.id and origin='client' and created_at>now()-interval '1 hour';
 if v_count>=5 then raise exception 'Límite temporal de avisos alcanzado' using errcode='54000'; end if;
 insert into public.payment_reports(request_id,order_id,amount_bs,origin,receipt_path)
  values(p_request_id,v_order.id,p_amount,'client',p_receipt_path) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.client_evalia_customer_payment(text,uuid,numeric,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.client_evalia_customer_payment(text,uuid,numeric,text,uuid) to service_role;

-- La sesión del cliente agrega el identificador del pedido (solo lo usa el servidor para el aviso de pago)
-- y el monto ya informado que espera revisión. El resto de la respuesta no cambia.
create or replace function public.client_evalia_customer_session(p_token_hash text) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare v_customer public.customers%rowtype; v_orders jsonb;
begin
 v_customer:=evalia_security.customer_from_link(p_token_hash);
 select coalesce(jsonb_agg(x.item order by x.confirmed_at desc),'[]'::jsonb) into v_orders from (
  select o.confirmed_at,jsonb_build_object('id',o.id,'reference',substring(o.id::text,1,8),'confirmed_at',o.confirmed_at,'status',o.status,
   'prepared',o.prepared_at is not null,'method',o.fulfillment_method,'units',t.units,'total',t.total,'approved',p.paid,
   'pending',case when o.status='active' then greatest(t.total-p.paid,0) else 0 end,
   'reported',(select coalesce(sum(r.amount_bs),0) from public.payment_reports r where r.order_id=o.id and r.status in ('pending','observed'))) item
  from public.orders o
  cross join lateral (select coalesce(sum(l.quantity),0) units,coalesce(sum(l.subtotal_bs),0) total from public.order_lines l where l.order_id=o.id) t
  cross join lateral (select coalesce(sum(r.amount_bs),0) paid from public.payment_reports r where r.status='approved'
    and (r.order_id=o.id or (o.origin_reservation_id is not null and r.reservation_id=o.origin_reservation_id))) p
  where o.customer_id=v_customer.id and o.status in ('active','completed')
  order by o.confirmed_at desc limit 20) x;
 return jsonb_build_object(
  'customer',jsonb_build_object('name',v_customer.name,'delivery_preference',v_customer.delivery_preference,'shipping_destination',v_customer.shipping_destination),
  'orders',v_orders,'catalog',evalia_security.catalog_items(true));
end $$;
