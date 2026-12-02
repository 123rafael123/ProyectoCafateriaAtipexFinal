alter table public.productos add column if not exists extras_web jsonb not null default '[]';
alter table public.pedido_items_web add column if not exists extras_web jsonb not null default '[]';
create or replace function public.web_calcular_extras(catalogo jsonb, elegidos jsonb)
returns table(extras jsonb, precio numeric) language plpgsql set search_path = '' as $$
begin
  elegidos := coalesce(elegidos, '[]'::jsonb);
  if jsonb_typeof(elegidos) <> 'array' then raise exception 'Extras inválidos'; end if;
  select coalesce(jsonb_agg(e order by e->>'id'), '[]'), coalesce(sum((e->>'precio')::numeric), 0)
  into extras, precio
  from jsonb_array_elements(catalogo) e where elegidos ? (e->>'id');
  if jsonb_array_length(extras) <> jsonb_array_length(elegidos) then raise exception 'Un extra no está disponible'; end if;
  return next;
end $$;
revoke execute on function public.web_calcular_extras(jsonb,jsonb) from public, anon, authenticated;

create or replace function public.crear_pedido_web(
  p_cliente_nombre text,
  p_cliente_telefono text,
  p_tipo_entrega text,
  p_notas text,
  p_items jsonb
) returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_item jsonb;
  v_producto record;
  v_total numeric(12,2) := 0;
  v_id text;
  v_codigo text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_cantidad integer;
  v_extras jsonb;
  v_precio numeric;
  v_total_producto bigint;
begin
  if length(trim(coalesce(p_cliente_nombre, ''))) < 2 then raise exception 'Ingresa un nombre válido'; end if;
  if length(trim(coalesce(p_cliente_telefono, ''))) < 6 then raise exception 'Ingresa un teléfono válido'; end if;
  if p_tipo_entrega is null or p_tipo_entrega not in ('recoger', 'mesa') then raise exception 'Tipo de entrega inválido'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Formato de pedido inválido'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'El pedido está vacío'; end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_cantidad := (v_item->>'cantidad')::integer;
    if v_cantidad is null or v_cantidad not between 1 and 99 then raise exception 'Cantidad inválida'; end if;
    select id, nombre, precio, stock, activo, extras_web into v_producto
    from public.productos where id::text = v_item->>'producto_id' for update;
    if not found or not v_producto.activo then raise exception 'Uno de los productos ya no está disponible'; end if;
    select sum((entry->>'cantidad')::integer) into v_total_producto
    from jsonb_array_elements(p_items) entry where entry->>'producto_id' = v_item->>'producto_id';
    if v_producto.stock < v_total_producto then raise exception 'Stock insuficiente para %', v_producto.nombre; end if;
    select extras, precio into v_extras, v_precio from public.web_calcular_extras(v_producto.extras_web, v_item->'extras');
    v_total := v_total + ((v_producto.precio + v_precio) * v_cantidad);
  end loop;

  insert into public.pedidos(codigo, cliente_nombre, cliente_telefono, notas, origen, tipo_entrega, total, estado, created_at)
  values(v_codigo, trim(p_cliente_nombre), trim(p_cliente_telefono), nullif(trim(p_notas), ''), 'web', p_tipo_entrega, v_total, 'recibido', now())
  returning id::text into v_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_cantidad := (v_item->>'cantidad')::integer;
    if v_cantidad is null or v_cantidad not between 1 and 99 then raise exception 'Cantidad inválida'; end if;
    select id, nombre, precio, extras_web into v_producto from public.productos where id::text = v_item->>'producto_id';
    select extras, precio into v_extras, v_precio from public.web_calcular_extras(v_producto.extras_web, v_item->'extras');
    insert into public.pedido_items_web(pedido_id, producto_id, nombre, precio_unitario, cantidad, extras_web)
    values(v_id, v_producto.id::text, v_producto.nombre, v_producto.precio + v_precio, v_cantidad, v_extras);
  end loop;
  return v_codigo;
end $$;

update public.productos set extras_web = case
  when id = 'b29136ec-bbc4-46e8-a4a3-b79da0b61002' then '[{"id":"azucar","nombre":"Azúcar extra","precio":1},{"id":"shot","nombre":"Shot de espresso","precio":4}]'::jsonb
  else '[{"id":"azucar","nombre":"Azúcar extra","precio":1}]'::jsonb end
where id in ('b29136ec-bbc4-46e8-a4a3-b79da0b61001','b29136ec-bbc4-46e8-a4a3-b79da0b61002') and extras_web = '[]';
notify pgrst, 'reload schema';
