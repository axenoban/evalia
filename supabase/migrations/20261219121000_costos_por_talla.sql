-- Costos por talla (19-12-2026, aprobado por el propietario con las maquetas de Finanzas).
-- Una ficha por talla vale para todos los modelos de esa talla. El costo por docena se calcula siempre
-- en el servidor, en centavos y con una sola división final (sin errores de redondeo intermedios):
--   prenda = metros por color ÷ prendas por color × precio por metro útil
--          + Σ insumos por prenda + Σ insumos por docena ÷ 12 + Σ insumos por corte ÷ (colores × prendas por color)
--   docena = 12 × prenda, redondeado al centavo.
-- El precio de la tela es por metro útil: lo pagado ÷ (metros de etiqueta − rollos × pérdida promedio),
-- o lo pagado ÷ metros medidos. Fichas y precios se guardan como historial (nunca se reescriben).
-- Compatibilidad: model_costs se mantiene sincronizado por talla para Estadísticas.

create table public.finance_fabric_prices (
 id uuid primary key default gen_random_uuid(),
 seq bigint generated always as identity unique,
 request_id uuid not null unique,
 kind text not null check (kind in ('purchase','manual')),
 rolls integer check (rolls between 1 and 1000),
 label_meters numeric(10,2) check (label_meters>0 and label_meters<=1000000),
 measured_meters numeric(10,2) check (measured_meters>0 and measured_meters<=1000000),
 loss_meters_per_roll numeric(6,2) check (loss_meters_per_roll between 0 and 1000),
 paid_cents bigint check (paid_cents between 1 and 100000000000),
 useful_meters numeric(10,2) check (useful_meters>0),
 price_cents_per_meter bigint not null check (price_cents_per_meter between 1 and 100000000),
 applied boolean not null,
 note text check (note is null or length(note) between 1 and 200),
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null references public.admin_profiles(user_id) on delete restrict,
 check ((kind='manual' and applied and rolls is null and label_meters is null and measured_meters is null and paid_cents is null)
  or (kind='purchase' and rolls is not null and label_meters is not null and paid_cents is not null and useful_meters is not null
   and (measured_meters is not null or loss_meters_per_roll is not null)))
);
create index finance_fabric_prices_actor_idx on public.finance_fabric_prices(recorded_by);

create table public.finance_size_cost_sheets (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 size_label text not null check (length(size_label) between 1 and 12 and size_label=btrim(size_label)),
 version integer not null check (version>=1),
 meters_per_color numeric(7,2) not null check (meters_per_color>0 and meters_per_color<=1000),
 units_per_color integer not null check (units_per_color between 1 and 1000),
 colors integer not null check (colors between 1 and 100),
 models_in_cut integer not null check (models_in_cut between 1 and 100),
 items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items)<=30),
 fabric_price_cents bigint not null check (fabric_price_cents>0),
 dozen_cost_cents bigint not null check (dozen_cost_cents>=0),
 created_at timestamptz not null default now(),
 created_by uuid not null references public.admin_profiles(user_id) on delete restrict,
 unique (size_label,version)
);
create index finance_size_cost_sheets_actor_idx on public.finance_size_cost_sheets(created_by);

-- Solo se accede por funciones; nadie lee ni escribe las tablas directamente.
alter table public.finance_fabric_prices enable row level security;
alter table public.finance_size_cost_sheets enable row level security;
revoke all on public.finance_fabric_prices from public,anon,authenticated,service_role;
revoke all on public.finance_size_cost_sheets from public,anon,authenticated,service_role;

create or replace function evalia_security.size_dozen_cost_cents(p_meters numeric, p_units integer, p_colors integer, p_items jsonb, p_price_cents bigint)
returns bigint language sql immutable set search_path='' as $$
 select round((12*(p_meters*100)*p_price_cents*p_colors
  +1200*p_units*p_colors*coalesce(sum((i->>'amount_cents')::numeric) filter (where i->>'per'='prenda'),0)
  +100*p_units*p_colors*coalesce(sum((i->>'amount_cents')::numeric) filter (where i->>'per'='docena'),0)
  +1200*coalesce(sum((i->>'amount_cents')::numeric) filter (where i->>'per'='corte'),0))
  /(100::numeric*p_units*p_colors))::bigint
 from pg_catalog.jsonb_array_elements(p_items) i;
$$;

create or replace function evalia_security.current_fabric_price() returns public.finance_fabric_prices
language sql stable set search_path='' as $$
 select * from public.finance_fabric_prices where applied order by seq desc limit 1;
$$;

create or replace function evalia_security.current_size_sheet(p_size text) returns public.finance_size_cost_sheets
language sql stable set search_path='' as $$
 select * from public.finance_size_cost_sheets where size_label=p_size order by version desc limit 1;
$$;

-- Costo vigente de una talla (ficha vigente con el precio de tela vigente) o null.
create or replace function evalia_security.size_current_cost_cents(p_size text) returns bigint
language sql stable set search_path='' as $$
 select evalia_security.size_dozen_cost_cents(s.meters_per_color,s.units_per_color,s.colors,s.items,f.price_cents_per_meter)
 from evalia_security.current_size_sheet(p_size) s,evalia_security.current_fabric_price() f
 where s.id is not null and f.id is not null;
$$;

-- Copia el costo vigente de la talla a cada modelo (Estadísticas usa model_costs).
create or replace function evalia_security.sync_size_model_costs(p_size text, p_actor uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare v_cost bigint:=evalia_security.size_current_cost_cents(p_size); v_count integer;
begin
 if v_cost is null then return 0; end if;
 insert into public.model_costs(model_id,cost_dozen_bs,updated_at,updated_by)
  select m.id,v_cost/100.0,now(),p_actor from public.models m where m.size_label=p_size
 on conflict (model_id) do update set cost_dozen_bs=excluded.cost_dozen_bs,updated_at=excluded.updated_at,updated_by=excluded.updated_by
  where public.model_costs.cost_dozen_bs is distinct from excluded.cost_dozen_bs;
 get diagnostics v_count=row_count;
 return v_count;
end $$;

-- Un modelo nuevo o que cambia de talla toma el costo de su talla. Si deja una talla con ficha y la nueva
-- no tiene, su costo anterior (de la otra talla) se retira para no mostrar una ganancia equivocada.
create or replace function evalia_security.model_cost_from_size() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_cost bigint; v_actor uuid;
begin
 if tg_op='UPDATE' and new.size_label is not distinct from old.size_label then return null; end if;
 v_cost:=evalia_security.size_current_cost_cents(new.size_label);
 v_actor:=coalesce((select a.user_id from public.admin_profiles a where a.user_id=auth.uid()),
  (evalia_security.current_size_sheet(new.size_label)).created_by);
 if v_cost is not null and v_actor is not null then
  insert into public.model_costs(model_id,cost_dozen_bs,updated_at,updated_by) values(new.id,v_cost/100.0,now(),v_actor)
  on conflict (model_id) do update set cost_dozen_bs=excluded.cost_dozen_bs,updated_at=excluded.updated_at,updated_by=excluded.updated_by;
 elsif tg_op='UPDATE' and (evalia_security.current_size_sheet(old.size_label)).id is not null then
  delete from public.model_costs where model_id=new.id;
 end if;
 return null;
end $$;
create trigger models_cost_from_size after insert or update of size_label on public.models
 for each row execute function evalia_security.model_cost_from_size();

revoke all on function evalia_security.size_dozen_cost_cents(numeric,integer,integer,jsonb,bigint) from public,anon,authenticated,service_role;
revoke all on function evalia_security.current_fabric_price() from public,anon,authenticated,service_role;
revoke all on function evalia_security.current_size_sheet(text) from public,anon,authenticated,service_role;
revoke all on function evalia_security.size_current_cost_cents(text) from public,anon,authenticated,service_role;
revoke all on function evalia_security.sync_size_model_costs(text,uuid) from public,anon,authenticated,service_role;
revoke all on function evalia_security.model_cost_from_size() from public,anon,authenticated,service_role;

-- Lectura completa para Finanzas · Costos (requiere «Ver costos y margen»).
create or replace function public.get_evalia_cost_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_fabric public.finance_fabric_prices;
begin
 if not public.evalia_can('vercostos') then raise exception 'Acceso a costos requerido' using errcode='42501'; end if;
 v_fabric:=evalia_security.current_fabric_price();
 return pg_catalog.jsonb_build_object(
  'can_edit',public.evalia_can('fichas'),
  'fabric',case when v_fabric.id is null then null else pg_catalog.jsonb_build_object(
   'price_cents',v_fabric.price_cents_per_meter,'since',v_fabric.recorded_at,'kind',v_fabric.kind) end,
  'last_loss_meters',(select f.loss_meters_per_roll from public.finance_fabric_prices f
   where f.loss_meters_per_roll is not null order by f.seq desc limit 1),
  'fabric_history',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',f.id,'kind',f.kind,'rolls',f.rolls,'label_meters',f.label_meters,'measured_meters',f.measured_meters,
    'loss_meters_per_roll',f.loss_meters_per_roll,'paid_cents',f.paid_cents,'useful_meters',f.useful_meters,
    'price_cents',f.price_cents_per_meter,'applied',f.applied,'note',f.note,'recorded_at',f.recorded_at) order by f.seq desc)
   from (select * from public.finance_fabric_prices order by seq desc limit 30) f),'[]'::jsonb),
  'sheets',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'size_label',s.size_label,'version',s.version,'meters_per_color',s.meters_per_color,'units_per_color',s.units_per_color,
    'colors',s.colors,'models_in_cut',s.models_in_cut,'items',s.items,'saved_cost_cents',s.dozen_cost_cents,
    'saved_fabric_price_cents',s.fabric_price_cents,'created_at',s.created_at,
    'current_cost_cents',evalia_security.size_current_cost_cents(s.size_label)) order by s.size_label)
   from (select distinct on (size_label) * from public.finance_size_cost_sheets order by size_label,version desc) s),'[]'::jsonb),
  'history',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'size_label',h.size_label,'version',h.version,'cost_cents',h.dozen_cost_cents,'fabric_price_cents',h.fabric_price_cents,
    'created_at',h.created_at) order by h.created_at desc,h.version desc)
   from (select * from public.finance_size_cost_sheets order by created_at desc,version desc limit 60) h),'[]'::jsonb));
end $$;
revoke all on function public.get_evalia_cost_overview() from public,anon,service_role;
grant execute on function public.get_evalia_cost_overview() to authenticated;

-- Guardar ficha de una talla (nueva versión). Idempotente por request_id y con control de versión.
create or replace function public.save_evalia_size_cost_sheet(p_size text, p_sheet jsonb, p_expected_version integer, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_size text:=pg_catalog.btrim(coalesce(p_size,'')); v_prior public.finance_size_cost_sheets; v_current integer;
 v_fabric public.finance_fabric_prices; v_meters numeric; v_units integer; v_colors integer; v_models integer;
 v_item jsonb; v_items jsonb:='[]'::jsonb; v_name text; v_amount bigint; v_per text; v_cost bigint; v_row public.finance_size_cost_sheets;
begin
 if not public.evalia_can('fichas') then raise exception 'Acceso para editar fichas requerido' using errcode='42501'; end if;
 if p_request_id is null or length(v_size) not between 1 and 12 or p_sheet is null or pg_catalog.jsonb_typeof(p_sheet)<>'object' then
  raise exception 'Ficha inválida' using errcode='22023';
 end if;
 select * into v_prior from public.finance_size_cost_sheets where request_id=p_request_id;
 if found then
  if v_prior.size_label<>v_size then raise exception 'Solicitud reutilizada' using errcode='23505'; end if;
  return pg_catalog.jsonb_build_object('id',v_prior.id,'version',v_prior.version,'cost_cents',v_prior.dozen_cost_cents,'replayed',true);
 end if;
 perform 1 from public.models where size_label=v_size;
 if not found then raise exception 'No hay modelos de esa talla' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('evalia_size_sheet:'||v_size));
 select coalesce(max(version),0) into v_current from public.finance_size_cost_sheets where size_label=v_size;
 if p_expected_version is distinct from v_current then
  raise exception 'La ficha cambió mientras la editabas. Actualiza y revisa antes de guardar' using errcode='40001';
 end if;
 v_fabric:=evalia_security.current_fabric_price();
 if v_fabric.id is null then raise exception 'Registra primero el precio de la tela' using errcode='22023'; end if;
 begin
  v_meters:=(p_sheet->>'meters_per_color')::numeric; v_units:=(p_sheet->>'units_per_color')::integer;
  v_colors:=(p_sheet->>'colors')::integer; v_models:=(p_sheet->>'models_in_cut')::integer;
 exception when others then raise exception 'Datos del corte inválidos' using errcode='22023';
 end;
 if v_meters is null or v_meters<=0 or v_meters>1000 or v_meters<>round(v_meters,2)
  or v_units is null or v_units not between 1 and 1000 or v_colors is null or v_colors not between 1 and 100
  or v_models is null or v_models not between 1 and 100 then
  raise exception 'Datos del corte inválidos' using errcode='22023';
 end if;
 if pg_catalog.jsonb_typeof(p_sheet->'items')<>'array' or pg_catalog.jsonb_array_length(p_sheet->'items')>30 then
  raise exception 'Lista de costos inválida' using errcode='22023';
 end if;
 for v_item in select value from pg_catalog.jsonb_array_elements(p_sheet->'items') loop
  begin
   v_name:=pg_catalog.btrim(v_item->>'name'); v_amount:=(v_item->>'amount_cents')::bigint; v_per:=v_item->>'per';
  exception when others then raise exception 'Costo inválido' using errcode='22023';
  end;
  if v_name is null or length(v_name) not between 1 and 60 or v_amount is null or v_amount not between 0 and 100000000
   or v_per is null or v_per not in ('prenda','docena','corte') then
   raise exception 'Costo inválido' using errcode='22023';
  end if;
  v_items:=v_items||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('name',v_name,'amount_cents',v_amount,'per',v_per));
 end loop;
 v_cost:=evalia_security.size_dozen_cost_cents(v_meters,v_units,v_colors,v_items,v_fabric.price_cents_per_meter);
 insert into public.finance_size_cost_sheets(request_id,size_label,version,meters_per_color,units_per_color,colors,models_in_cut,
  items,fabric_price_cents,dozen_cost_cents,created_by)
 values(p_request_id,v_size,v_current+1,v_meters,v_units,v_colors,v_models,v_items,v_fabric.price_cents_per_meter,v_cost,auth.uid())
 returning * into v_row;
 perform evalia_security.sync_size_model_costs(v_size,auth.uid());
 return pg_catalog.jsonb_build_object('id',v_row.id,'version',v_row.version,'cost_cents',v_row.dozen_cost_cents,'replayed',false);
end $$;
revoke all on function public.save_evalia_size_cost_sheet(text,jsonb,integer,uuid) from public,anon,service_role;
grant execute on function public.save_evalia_size_cost_sheet(text,jsonb,integer,uuid) to authenticated;

-- Registrar compra de tela (o precio actual sin compra). Si se aplica, cambia el costo vigente de todas las fichas.
create or replace function public.record_evalia_fabric_price(p_entry jsonb, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_prior public.finance_fabric_prices; v_kind text; v_rolls integer; v_label numeric; v_measured numeric; v_loss numeric;
 v_paid bigint; v_useful numeric; v_price bigint; v_applied boolean; v_note text; v_row public.finance_fabric_prices; v_size text;
begin
 if not public.evalia_can('fichas') then raise exception 'Acceso para editar fichas requerido' using errcode='42501'; end if;
 if p_request_id is null or p_entry is null or pg_catalog.jsonb_typeof(p_entry)<>'object' then
  raise exception 'Compra inválida' using errcode='22023';
 end if;
 select * into v_prior from public.finance_fabric_prices where request_id=p_request_id;
 if found then return pg_catalog.jsonb_build_object('id',v_prior.id,'price_cents',v_prior.price_cents_per_meter,'applied',v_prior.applied,'replayed',true); end if;
 begin
  v_kind:=p_entry->>'kind'; v_note:=nullif(pg_catalog.btrim(coalesce(p_entry->>'note','')),'');
  if v_kind='manual' then
   v_price:=(p_entry->>'price_cents')::bigint; v_applied:=true;
  elsif v_kind='purchase' then
   v_rolls:=(p_entry->>'rolls')::integer; v_label:=(p_entry->>'label_meters')::numeric; v_paid:=(p_entry->>'paid_cents')::bigint;
   v_measured:=(p_entry->>'measured_meters')::numeric; v_loss:=(p_entry->>'loss_meters_per_roll')::numeric;
   v_applied:=coalesce((p_entry->>'applied')::boolean,false);
  else raise exception 'tipo';
  end if;
 exception when others then raise exception 'Compra inválida' using errcode='22023';
 end;
 if v_note is not null and length(v_note)>200 then raise exception 'Nota demasiado larga' using errcode='22023'; end if;
 if v_kind='manual' then
  if v_price is null or v_price not between 1 and 100000000 then raise exception 'Precio inválido' using errcode='22023'; end if;
 else
  if v_rolls is null or v_rolls not between 1 and 1000 or v_label is null or v_label<=0 or v_label>1000000 or v_label<>round(v_label,2)
   or v_paid is null or v_paid not between 1 and 100000000000
   or (v_measured is null and (v_loss is null or v_loss<0 or v_loss>1000 or v_loss<>round(v_loss,2)))
   or (v_measured is not null and (v_measured<=0 or v_measured>1000000 or v_measured<>round(v_measured,2))) then
   raise exception 'Compra inválida' using errcode='22023';
  end if;
  v_useful:=coalesce(v_measured,v_label-v_rolls*v_loss);
  if v_useful<=0 then raise exception 'La pérdida no puede ser mayor que los metros comprados' using errcode='22023'; end if;
  v_price:=round(v_paid::numeric/v_useful)::bigint;
  if v_price<1 then raise exception 'Precio inválido' using errcode='22023'; end if;
 end if;
 insert into public.finance_fabric_prices(request_id,kind,rolls,label_meters,measured_meters,loss_meters_per_roll,paid_cents,
  useful_meters,price_cents_per_meter,applied,note,recorded_by)
 values(p_request_id,v_kind,v_rolls,v_label,v_measured,case when v_measured is null then v_loss end,v_paid,
  v_useful,v_price,v_applied,v_note,auth.uid())
 returning * into v_row;
 if v_applied then
  for v_size in select distinct size_label from public.finance_size_cost_sheets loop
   perform evalia_security.sync_size_model_costs(v_size,auth.uid());
  end loop;
 end if;
 return pg_catalog.jsonb_build_object('id',v_row.id,'price_cents',v_row.price_cents_per_meter,'applied',v_row.applied,'replayed',false);
end $$;
revoke all on function public.record_evalia_fabric_price(jsonb,uuid) from public,anon,service_role;
grant execute on function public.record_evalia_fabric_price(jsonb,uuid) to authenticated;
