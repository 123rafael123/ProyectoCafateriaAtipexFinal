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

create table public.venta_items_web (
  id bigint generated always as identity primary key,
  venta_id uuid not null references public.ventas(id),
  producto_id uuid not null references public.productos(id),
  nombre text not null,
  cantidad integer not null check (cantidad between 1 and 99),
  precio_unitario numeric(12,2) not null check (precio_unitario >= 0),
  extras_web jsonb not null default '[]'
);
create index venta_items_venta on public.venta_items_web(venta_id);
alter table public.venta_items_web enable row level security;
grant select on public.venta_items_web to authenticated;
create policy detalle_venta_equipo on public.venta_items_web for select to authenticated
using (public.web_rol() = 'admin' or (public.web_rol() = 'vendedor'
  and exists (select 1 from public.ventas v where v.id = venta_id and v.vendedor_id = auth.uid())));

create or replace function public.registrar_venta_pos(p_items jsonb, p_metodo_pago text default 'efectivo')
returns text language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  producto public.productos%rowtype;
  unidades integer;
  elegidas jsonb;
  opciones jsonb;
  recargo numeric;
  unitario numeric;
  total numeric := 0;
  detalle jsonb := '[]';
  venta uuid;
begin
  if coalesce(public.web_rol(), '') not in ('admin','vendedor') then raise exception 'Acceso no autorizado'; end if;
  if coalesce(p_metodo_pago, '') not in ('efectivo','qr','tarjeta','transferencia') then raise exception 'Método de pago inválido'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Venta inválida'; end if;
  if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Venta inválida'; end if;

  for item in select value from jsonb_array_elements(p_items) order by value->>'producto_id'
  loop
    unidades := (item->>'cantidad')::integer;
    if unidades is null or unidades not between 1 and 99 then raise exception 'Cantidad inválida'; end if;
    update public.productos set stock = stock - unidades
      where id::text = item->>'producto_id' and activo and stock >= unidades returning * into producto;
    if not found then raise exception 'Producto no disponible o stock insuficiente'; end if;
    elegidas := item->'extras';
    if elegidas is null then
      select coalesce(jsonb_agg(e->>'id'), '[]') into elegidas
      from jsonb_array_elements(producto.extras_web) e where e @> '{"predeterminado":true}';
    end if;
    select x.extras, x.precio into opciones, recargo
      from public.web_calcular_extras(producto.extras_web, elegidas) x;
    if exists (
      select 1 from jsonb_array_elements(producto.extras_web) e
      where e ? 'grupo' group by e->>'grupo'
      having count(*) filter (where elegidas ? (e->>'id')) <> 1
    ) then raise exception 'Elige una opción por cada grupo de %', producto.nombre; end if;
    unitario := producto.precio + recargo;
    total := total + unitario * unidades;
    detalle := detalle || jsonb_build_array(jsonb_build_object('producto_id',producto.id,'nombre',producto.nombre,
      'cantidad',unidades,'precio_unitario',unitario,'extras',opciones));
  end loop;
  perform public.web_consumir_ingredientes(detalle);
  insert into public.ventas(vendedor_id,total,metodo_pago,estado,fecha)
  values(auth.uid(),total,p_metodo_pago,'completada',now()) returning id into venta;
  insert into public.venta_items_web(venta_id,producto_id,nombre,cantidad,precio_unitario,extras_web)
  select venta, producto_id,nombre,cantidad,precio_unitario,extras
  from jsonb_to_recordset(detalle) as d(producto_id uuid,nombre text,cantidad integer,precio_unitario numeric,extras jsonb);
  insert into public.auditoria_web(actor_id,accion,entidad,entidad_id,detalle)
  values(auth.uid(),'venta_registrada','ventas',venta::text,
    jsonb_build_object('total',total,'metodo_pago',p_metodo_pago,'items',detalle));
  return venta::text;
end $$;
revoke execute on function public.registrar_venta_pos(jsonb,text) from public,anon;
grant execute on function public.registrar_venta_pos(jsonb,text) to authenticated;

create function public.web_disponibilidad_productos() returns table(producto_id uuid, opciones_agotadas text[])
language sql stable security definer set search_path = '' as $$
  select r.producto_id,array_agg(distinct r.extra_id)
  from public.recetas_web r
  join public.ingredientes_web i on i.id = r.ingrediente_id
  join public.productos p on p.id = r.producto_id and p.activo
  where i.stock < r.cantidad
  group by r.producto_id
$$;
revoke execute on function public.web_disponibilidad_productos() from public;
grant execute on function public.web_disponibilidad_productos() to anon,authenticated;
notify pgrst,'reload schema';
