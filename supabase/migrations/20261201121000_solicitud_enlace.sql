-- Solicitud de enlace escribiendo el número de WhatsApp (mejora pendiente de R2, decisión del propietario: implementar).
-- Escribir un número NO da acceso: solo crea una solicitud que el administrador ve en el panel y atiende enviando
-- el enlace personal por WhatsApp (la posesión del chat sigue siendo la prueba de identidad, costo cero).
-- Para no revelar qué números son clientes, el servidor responde siempre lo mismo. Límites: 3 solicitudes por número
-- cada 24 h, una pendiente por cliente y 30 de números no registrados por hora.
create table public.customer_link_requests(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid references public.customers(id) on delete cascade,
 whatsapp text not null check (whatsapp ~ '^[0-9]{8,15}$'),
 status text not null default 'pending' check (status in ('pending','sent','dismissed')),
 created_at timestamptz not null default now(),
 resolved_at timestamptz,
 resolved_by uuid references public.admin_profiles(user_id) on delete set null,
 check ((status='pending')=(resolved_at is null))
);
create index customer_link_requests_pending on public.customer_link_requests(status,created_at desc);
create index customer_link_requests_number on public.customer_link_requests(whatsapp,created_at desc);
alter table public.customer_link_requests enable row level security;
revoke all on public.customer_link_requests from public,anon,authenticated;
grant select on public.customer_link_requests to authenticated;
grant update(status,resolved_at,resolved_by) on public.customer_link_requests to authenticated;
create policy admin_read on public.customer_link_requests for select to authenticated using ((select public.is_evalia_admin()));
create policy admin_resolve on public.customer_link_requests for update to authenticated
 using ((select public.is_evalia_admin()) and status='pending')
 with check ((select public.is_evalia_admin()) and status in ('sent','dismissed') and resolved_by=(select auth.uid()) and resolved_at is not null);

create function public.request_evalia_customer_link(p_whatsapp text) returns void
language plpgsql security definer set search_path='' as $$
declare v_digits text:=pg_catalog.regexp_replace(coalesce(p_whatsapp,''),'[^0-9]','','g'); v_ids uuid[]; v_customer uuid;
begin
 if length(v_digits) not between 8 and 15 then raise exception 'Número inválido' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(740701,pg_catalog.hashtext(v_digits));
 if (select count(*) from public.customer_link_requests where whatsapp=v_digits and created_at>now()-interval '24 hours')>=3 then return; end if;
 -- Coincidencia exacta o por los últimos 8 dígitos (el cliente puede escribir sin código de país).
 select array_agg(c.id) into v_ids from public.customers c
  where pg_catalog.regexp_replace(c.whatsapp,'[^0-9]','','g')=v_digits
   or right(pg_catalog.regexp_replace(c.whatsapp,'[^0-9]','','g'),8)=right(v_digits,8);
 if coalesce(array_length(v_ids,1),0)=1 then v_customer:=v_ids[1]; end if;
 if v_customer is not null then
  if exists(select 1 from public.customer_link_requests where customer_id=v_customer and status='pending') then return; end if;
 elsif (select count(*) from public.customer_link_requests where customer_id is null and created_at>now()-interval '1 hour')>=30 then
  return;
 end if;
 insert into public.customer_link_requests(customer_id,whatsapp) values(v_customer,v_digits);
end $$;
revoke all on function public.request_evalia_customer_link(text) from public,anon,authenticated,service_role;
grant execute on function public.request_evalia_customer_link(text) to service_role;
