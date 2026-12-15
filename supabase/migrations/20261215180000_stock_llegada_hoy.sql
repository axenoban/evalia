-- «Stock ahora» en el Resumen (decisión del propietario, 15-12-2026): lo que llegó HOY se puede alistar al instante;
-- lo anterior está en tienda. El lote de stock del personal agrega «arrived_today»: prendas nuevas ingresadas hoy
-- (hora de Bolivia) con el mismo criterio que «Stock nuevo» (añadir, registrar disponibles que sube y el ajuste de
-- total heredado; corregir un error de carga no cuenta). get_model_stock no cambia, así que lo que ve un cliente
-- tampoco. Misma firma, mismo control de acceso (personal) y mismos permisos.
begin;

create or replace function public.get_evalia_stock_batch(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $function$
declare result jsonb;
 v_from timestamptz:=((now() at time zone 'America/La_Paz')::date::timestamp at time zone 'America/La_Paz');
begin
 if not public.is_evalia_staff() then raise exception 'Acceso administrativo requerido' using errcode='42501';end if;
 if p_ids is null or cardinality(p_ids)>100 or array_position(p_ids,null::uuid) is not null then raise exception 'Lote inválido' using errcode='22023';end if;
 select coalesce(jsonb_object_agg(q.id::text,public.get_model_stock(q.id)||pg_catalog.jsonb_build_object('arrived_today',
   (select coalesce(sum(e.delta_units),0) from public.inventory_events e
    where e.model_id=q.id and e.operation in ('add','set_available','set_total') and e.delta_units>0 and e.created_at>=v_from))),'{}'::jsonb)
 into result from (select distinct unnest(p_ids) id) q;
 return result;
end;$function$;
revoke all on function public.get_evalia_stock_batch(uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.get_evalia_stock_batch(uuid[]) to authenticated;

commit;
