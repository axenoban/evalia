-- Rendimiento (Paquete 4, guía puntos 03/08): la página de Pedidos pedía saldo y entrega con 2 llamadas por pedido
-- (50 con 25 pedidos). Esta función devuelve ambos para toda la página en una sola llamada.
-- No duplica reglas: llama a las funciones canónicas get_evalia_order_finance/get_evalia_order_delivery, que
-- conservan su control de personal (is_evalia_staff). Es SECURITY INVOKER: no amplía permisos ni el inventario
-- de funciones privilegiadas.
create function public.get_evalia_orders_status(p_order_ids uuid[]) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
 if p_order_ids is null or cardinality(p_order_ids)>100 or array_position(p_order_ids,null::uuid) is not null then
  raise exception 'Lote de pedidos inválido' using errcode='22023';
 end if;
 return coalesce((select jsonb_object_agg(q.id::text,jsonb_build_object(
   'finance',public.get_evalia_order_finance(q.id),'delivery',public.get_evalia_order_delivery(q.id)))
  from (select distinct unnest(p_order_ids) id) q),'{}'::jsonb);
end $$;
revoke all on function public.get_evalia_orders_status(uuid[]) from public,anon,service_role;
grant execute on function public.get_evalia_orders_status(uuid[]) to authenticated;
