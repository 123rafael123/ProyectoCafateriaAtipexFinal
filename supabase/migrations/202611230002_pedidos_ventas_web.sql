-- Atipax: flujo transaccional de pedidos web y ventas de mostrador.
-- Requiere las tablas existentes productos, pedidos y ventas del sistema Atipax.

alter table public.pedidos add column if not exists codigo text;
alter table public.pedidos add column if not exists cliente_nombre text;
alter table public.pedidos add column if not exists cliente_telefono text;
alter table public.pedidos add column if not exists notas text;
alter table public.pedidos add column if not exists origen text default 'web';
alter table public.pedidos add column if not exists tipo_entrega text default 'recoger';
alter table public.pedidos add column if not exists total numeric(12,2) default 0;
alter table public.pedidos add column if not exists estado text default 'recibido';
alter table public.pedidos add column if not exists created_at timestamptz default now();

alter table public.ventas add column if not exists total numeric(12,2) default 0;
alter table public.ventas add column if not exists metodo_pago text default 'efectivo';
alter table public.ventas add column if not exists estado text default 'completada';
alter table public.ventas add column if not exists fecha timestamptz default now();

create table if not exists public.pedido_items_web (
  id bigint generated always as identity primary key,
  pedido_id text not null,
  producto_id text not null,
  nombre text not null,
  precio_unitario numeric(12,2) not null check (precio_unitario >= 0),
  cantidad integer not null check (cantidad > 0),
  subtotal numeric(12,2) generated always as (precio_unitario * cantidad) stored,
  creado_en timestamptz not null default now()
);
create index if not exists pedido_items_web_pedido_idx on public.pedido_items_web(pedido_id);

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
begin
  if length(trim(coalesce(p_cliente_nombre, ''))) < 2 then raise exception 'Ingresa un nombre válido'; end if;
  if length(trim(coalesce(p_cliente_telefono, ''))) < 6 then raise exception 'Ingresa un teléfono válido'; end if;
  if p_tipo_entrega is null or p_tipo_entrega not in ('recoger', 'mesa') then raise exception 'Tipo de entrega inválido'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Formato de pedido inválido'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'El pedido está vacío'; end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_cantidad := greatest(1, least(99, (v_item->>'cantidad')::integer));
    select id, nombre, precio, stock, activo into v_producto
    from public.productos where id::text = v_item->>'producto_id' for update;
    if not found or not v_producto.activo then raise exception 'Uno de los productos ya no está disponible'; end if;
    if v_producto.stock < v_cantidad then raise exception 'Stock insuficiente para %', v_producto.nombre; end if;
    v_total := v_total + (v_producto.precio * v_cantidad);
  end loop;

  insert into public.pedidos(codigo, cliente_nombre, cliente_telefono, notas, origen, tipo_entrega, total, estado, created_at)
  values(v_codigo, trim(p_cliente_nombre), trim(p_cliente_telefono), nullif(trim(p_notas), ''), 'web', p_tipo_entrega, v_total, 'recibido', now())
  returning id::text into v_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_cantidad := greatest(1, least(99, (v_item->>'cantidad')::integer));
    select id, nombre, precio into v_producto from public.productos where id::text = v_item->>'producto_id';
    insert into public.pedido_items_web(pedido_id, producto_id, nombre, precio_unitario, cantidad)
    values(v_id, v_producto.id::text, v_producto.nombre, v_producto.precio, v_cantidad);
  end loop;
  return v_codigo;
end $$;

create or replace function public.registrar_venta_pos(p_items jsonb, p_metodo_pago text default 'efectivo')
returns text language plpgsql security definer set search_path = public
as $$
declare
  v_item jsonb;
  v_producto record;
  v_total numeric(12,2) := 0;
  v_id text;
  v_cantidad integer;
begin
  if auth.uid() is null or coalesce(public.web_rol(), '') not in ('vendedor', 'admin') then raise exception 'Acceso no autorizado'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Formato de venta inválido'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'La venta está vacía'; end if;
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_cantidad := greatest(1, least(99, (v_item->>'cantidad')::integer));
    select id, nombre, precio, stock, activo into v_producto from public.productos where id::text = v_item->>'producto_id' for update;
    if not found or not v_producto.activo then raise exception 'Producto no disponible'; end if;
    if v_producto.stock < v_cantidad then raise exception 'Stock insuficiente para %', v_producto.nombre; end if;
    update public.productos set stock = stock - v_cantidad where id = v_producto.id;
    v_total := v_total + (v_producto.precio * v_cantidad);
  end loop;
  insert into public.ventas(vendedor_id, total, metodo_pago, estado, fecha)
  values(auth.uid(), v_total, coalesce(nullif(p_metodo_pago, ''), 'efectivo'), 'completada', now())
  returning id::text into v_id;
  insert into public.auditoria_web(actor_id, accion, entidad, entidad_id, detalle)
  values(auth.uid(), 'venta_registrada', 'ventas', v_id, jsonb_build_object('total', v_total, 'items', p_items));
  return v_id;
end $$;

grant execute on function public.crear_pedido_web(text,text,text,text,jsonb) to anon, authenticated;
revoke execute on function public.registrar_venta_pos(jsonb,text) from public, anon;
grant execute on function public.registrar_venta_pos(jsonb,text) to authenticated;
grant select on public.pedido_items_web to authenticated;

alter table public.productos enable row level security;
alter table public.pedidos enable row level security;
alter table public.ventas enable row level security;
drop policy if exists productos_tienda_lectura on public.productos;
create policy productos_tienda_lectura on public.productos for select to anon, authenticated
using (activo or public.web_rol() in ('vendedor', 'admin'));
drop policy if exists productos_admin_gestion on public.productos;
create policy productos_admin_gestion on public.productos for all to authenticated
using (public.web_rol() = 'admin') with check (public.web_rol() = 'admin');
drop policy if exists pedidos_equipo_lectura on public.pedidos;
create policy pedidos_equipo_lectura on public.pedidos for select to authenticated
using (public.web_rol() in ('vendedor', 'admin'));
drop policy if exists pedidos_equipo_actualizar on public.pedidos;
create policy pedidos_equipo_actualizar on public.pedidos for update to authenticated
using (public.web_rol() in ('vendedor', 'admin')) with check (public.web_rol() in ('vendedor', 'admin'));
drop policy if exists ventas_equipo_lectura on public.ventas;
create policy ventas_equipo_lectura on public.ventas for select to authenticated
using (public.web_rol() in ('vendedor', 'admin'));
grant select on public.productos to anon, authenticated;
grant insert, update on public.productos to authenticated;
grant select, update on public.pedidos to authenticated;
grant select on public.ventas to authenticated;

-- La tienda crea pedidos únicamente mediante crear_pedido_web; el equipo los gestiona con RLS.
alter table public.pedido_items_web enable row level security;
drop policy if exists pedido_items_equipo_lectura on public.pedido_items_web;
create policy pedido_items_equipo_lectura on public.pedido_items_web for select to authenticated
using (public.web_rol() in ('vendedor', 'admin'));
